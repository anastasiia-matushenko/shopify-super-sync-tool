import { eq } from 'drizzle-orm';
import {
  targetKey,
  type CharacteristicMapping,
} from '../../domain/characteristic-mapping';
import { ProviderError } from '../../integrations/http';
import {
  characteristicsNamespace,
  writeProductCharacteristics,
} from '../../integrations/shopify-admin/characteristics';
import {
  shopifyAdmin,
  type GraphqlRequest,
} from '../../integrations/shopify-admin/client';
import { connectionSettings } from '../connections';
import { db } from '../db';
import { catalog } from '../schema';
import {
  characteristicsFields,
  type ProductCharacteristics,
} from './characteristics-fields';
import { fingerprint } from './fingerprint';
import { listCharacteristicMappings } from './characteristic-mappings';
import {
  getShopifyCatalogSettings,
  recordShopifyResource,
  shopifyResources,
} from './settings';

export type ShopifyResource = Awaited<
  ReturnType<typeof shopifyResources>
>[number];

export async function pushProductCharacteristics(
  request: GraphqlRequest,
  shop: string,
  handle: string,
  remoteId: string,
  projection: ReturnType<typeof characteristicsFields>,
  mappings: CharacteristicMapping[],
  saved?: ShopifyResource,
) {
  const { vendor, fields } = projection;
  const active = new Set(
    mappings.filter(({ namespace }) => namespace).map(targetKey),
  );
  const digest = fingerprint({ vendor, fields, targets: [...active] });
  if (saved?.remoteId === remoteId && saved.fingerprint === digest) {
    return false;
  }

  const published = fields.map(({ namespace, key }) => ({ namespace, key }));
  const keys = new Set(published.map(targetKey));
  const old =
    saved?.remoteId === remoteId
      ? (saved.details?.characteristicTargets ??
        (saved.details?.metafieldKeys ?? []).map((key) => ({
          namespace: characteristicsNamespace,
          key,
        })))
      : [];
  const removed = old.filter(
    (field) => active.has(targetKey(field)) && !keys.has(targetKey(field)),
  );
  const inactive = old.filter((field) => !active.has(targetKey(field)));
  await writeProductCharacteristics(request, remoteId, vendor, fields, removed);
  await recordShopifyResource({
    shop,
    kind: 'characteristics',
    sourceId: handle,
    remoteId,
    fingerprint: digest,
    details: { characteristicTargets: [...published, ...inactive] },
  });

  return Boolean(vendor || fields.length || removed.length);
}

export async function characteristicShopifyTarget() {
  const [source, target] = await Promise.all([
    connectionSettings(),
    getShopifyCatalogSettings(),
  ]);
  const secret = source.SHOPIFY_WEBHOOK_SECRET;
  if (!target || source.SHOPIFY_SHOP_DOMAIN !== target.shop || !secret) {
    return undefined;
  }

  return {
    shop: target.shop,
    request: () => shopifyAdmin(target.shop, target.clientId, secret),
  };
}

async function characteristicsSources() {
  const variants = await db()
    .select({
      id: catalog.id,
      sku: catalog.sku,
      characteristics: catalog.promCharacteristics,
    })
    .from(catalog)
    .where(eq(catalog.active, true));

  return new Map(variants.map(({ id, ...variant }) => [id, variant]));
}

export function linkedCharacteristics(
  product: ShopifyResource,
  sources: ReadonlyMap<string, ProductCharacteristics>,
) {
  return (product.details?.variants ?? []).map(
    ({ sourceId }) =>
      sources.get(sourceId) ?? { sku: '', characteristics: null },
  );
}

export async function pushLinkedPromCharacteristics(
  selection: string | ReadonlySet<string>,
) {
  const sourceId = typeof selection === 'string' ? selection : null;
  const target = await characteristicShopifyTarget();
  if (!target) {
    if (sourceId) {
      throw new ProviderError(
        'Configure Shopify catalog sync before sending the pilot product.',
        false,
      );
    }

    return {
      updated: 0,
      failed: 0,
      remoteId: null,
      request: null,
      expected: null,
    };
  }

  const [products, previous, sources, mappings] = await Promise.all([
    shopifyResources(target.shop, 'product'),
    shopifyResources(target.shop, 'characteristics'),
    characteristicsSources(),
    listCharacteristicMappings(target.shop),
  ]);
  if (!mappings.length && sourceId) {
    throw new ProviderError(
      'Add a characteristic mapping before syncing this SKU.',
      false,
    );
  }

  const saved = new Map(previous.map((row) => [row.sourceId, row]));
  const selectedIds =
    typeof selection === 'string' ? new Set([selection]) : selection;
  const matched = products.filter((product) =>
    product.details?.variants?.some((variant) =>
      selectedIds.has(variant.sourceId),
    ),
  );
  if (sourceId && matched.length !== 1) {
    throw new ProviderError(
      'Sync this SKU as a Shopify catalog product before sending its characteristics.',
      false,
    );
  }

  let request: GraphqlRequest | null = null;
  let expected: ReturnType<typeof characteristicsFields> | null = null;
  let updated = 0;
  let failed = 0;
  for (const product of matched) {
    const items = linkedCharacteristics(product, sources);
    if (!items.some(({ characteristics }) => characteristics)) {
      continue;
    }

    if (!mappings.length) {
      break;
    }

    const projection = characteristicsFields(items, mappings);
    if (sourceId) {
      if (!projection.vendor && !projection.fields.length) {
        throw new ProviderError(
          'This SKU has no values for the current Shopify mappings.',
          false,
        );
      }

      expected = projection;
    }

    request ??= await target.request();
    try {
      const changed = await pushProductCharacteristics(
        request,
        target.shop,
        product.sourceId,
        product.remoteId,
        projection,
        mappings,
        saved.get(product.sourceId),
      );
      updated += Number(changed);
    } catch (error) {
      if (sourceId || !(error instanceof ProviderError) || error.retryable) {
        throw error;
      }

      failed++;
    }
  }

  return {
    updated,
    failed,
    remoteId: sourceId ? (matched[0]?.remoteId ?? null) : null,
    request,
    expected,
  };
}
