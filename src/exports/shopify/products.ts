import type { ExportProfileSettings } from '../../domain/catalog';
import type { CatalogVariant } from '../../server/schema';
import { recordIssue, type ExportIssue, type ShopifyVariant } from './types';

export const productColumns = [
  'Title',
  'URL handle',
  'Description',
  'Type',
  'Status',
  'SKU',
  'Option1 name',
  'Option1 value',
  'Price',
  'Inventory tracker',
  'Continue selling when out of stock',
  'Fulfillment service',
  'Requires shipping',
  'Product image URL',
  'Image position',
  'Variant image URL',
] as const;

type ProductRow = Partial<
  Record<(typeof productColumns)[number], string | number>
>;

export function groupVariants<
  T extends Pick<CatalogVariant, 'id' | 'baseId' | 'groupId'>,
>(variants: T[]) {
  const baseByGroup = new Map(
    variants.flatMap(({ baseId, groupId }) =>
      baseId && groupId ? [[groupId, baseId] as const] : [],
    ),
  );
  const baseIds = new Set(
    variants.flatMap(({ baseId }) => (baseId ? [baseId] : [])),
  );
  const groups = new Map<string, T[]>();
  for (const variant of variants) {
    const baseId =
      variant.baseId ??
      (variant.groupId ? baseByGroup.get(variant.groupId) : undefined);
    const handle =
      baseId || baseIds.has(variant.id) || !variant.groupId
        ? `prom-${baseId ?? variant.id}`
        : `prom-group-${variant.groupId}`;
    const members = groups.get(handle) ?? [];
    members.push(variant);
    groups.set(handle, members);
  }

  return groups;
}

export function prepareProduct(
  handle: string,
  items: CatalogVariant[],
  settings: Pick<ExportProfileSettings, 'currency' | 'locale'>,
  issues: ExportIssue[],
) {
  const first = items.find((item) => handle === `prom-${item.id}`) ?? items[0];
  if (!first) {
    return undefined;
  }

  const members = [first, ...items.filter((item) => item !== first)];
  const invalid = members.filter(
    (item) => item.price === null || item.currency !== settings.currency,
  );
  if (invalid.length) {
    for (const item of invalid) {
      recordIssue(
        issues,
        item,
        'Product skipped',
        `The product family has a missing price or a currency other than ${settings.currency}.`,
      );
    }

    return undefined;
  }

  const hasVariants =
    members.length > 1 || first.isVariation || first.groupId !== null;
  const optionName = hasVariants ? 'Variant' : 'Title';
  const title = first.names[settings.locale] || first.name;
  const variants = members.map(({ id, sku }): ShopifyVariant => ({
    id,
    sku,
    handle,
    title,
    optionName,
    optionValue: hasVariants ? sku || `Prom ${id}` : 'Default Title',
  }));
  if (
    new Set(variants.map(({ optionValue }) => optionValue.toLowerCase()))
      .size !== variants.length
  ) {
    recordIssue(
      issues,
      first,
      'Product skipped',
      'Multiple variants share the same SKU option. Correct the SKUs in Prom.',
    );

    return undefined;
  }

  if (hasVariants) {
    recordIssue(
      issues,
      first,
      'Variant options',
      'Prom does not provide option names in this feed. The export uses variant SKUs as option values.',
    );
  }

  const images = [...new Set(members.flatMap((item) => item.images))];
  const rows = members.map((item, index): ProductRow => ({
    'URL handle': handle,
    SKU: item.sku,
    'Option1 name': optionName,
    'Option1 value': variants[index]?.optionValue ?? 'Default Title',
    Price: item.price ?? '',
    'Inventory tracker': 'shopify',
    'Continue selling when out of stock': 'deny',
    'Fulfillment service': 'manual',
    'Requires shipping': item.requiresShipping ? 'true' : 'false',
    'Variant image URL': hasVariants ? (item.images[0] ?? '') : '',
    ...(index === 0
      ? {
          Title: title,
          Description: first.descriptions[settings.locale] || first.description,
          Type: first.category || first.promGroup,
          Status: 'draft',
          'Product image URL': images[0] ?? '',
          'Image position': images.length ? 1 : '',
        }
      : {}),
  }));
  for (const [index, image] of images.slice(1).entries()) {
    rows.push({
      'URL handle': handle,
      'Product image URL': image,
      'Image position': index + 2,
    });
  }

  return { rows, variants };
}
