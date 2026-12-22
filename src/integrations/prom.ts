import { z } from 'zod';
import { promProduct } from '../domain/catalog';
import type { CatalogVariant } from '../server/schema';
import { endpoint, fetchJson, ProviderError } from './http';

const page = z.object({ products: z.array(promProduct) });
const apiDate = (date: Date) => date.toISOString().slice(0, 19);

export function normalizeProm(
  product: z.infer<typeof promProduct>,
  observedAt: Date,
): CatalogVariant {
  const images = [
    product.main_image,
    ...(product.images ?? []).map((image) => image.url),
  ];

  return {
    id: product.id,
    baseId: product.variation_base_id ?? null,
    groupId: product.variation_group_id ?? null,
    isVariation: product.is_variation ?? false,
    sku: product.sku.normalize('NFC'),
    name: product.name,
    names: product.name_multilang ?? {},
    description: product.description,
    descriptions: product.description_multilang ?? {},
    price: product.price?.toString() ?? null,
    currency: product.currency.toUpperCase(),
    status: product.status,
    category: product.category?.caption ?? '',
    categoryId: product.category?.id ?? null,
    promGroup: product.group?.name ?? '',
    promGroupId: product.group?.id ?? null,
    images: [...new Set(images.filter((url) => /^https:\/\//i.test(url)))],
    sourceDetails: {
      externalId: product.external_id || undefined,
      keywords: product.keywords || undefined,
      measureUnit: product.measure_unit || undefined,
      minimumOrderQuantity:
        product.minimum_order_quantity == null
          ? undefined
          : String(product.minimum_order_quantity),
      sellingType: product.selling_type || undefined,
    },
    promCharacteristics: null,
    requiresShipping: product.selling_type !== 'service',
    active: product.status === 'on_display',
    lastSeen: observedAt,
  };
}

export async function readPromCatalog(
  base: string,
  token: string,
  locale: string,
  since: Date | null,
  until: Date,
) {
  const variants = new Map<string, CatalogVariant>();
  const params = new URLSearchParams({ limit: '100' });
  if (since) {
    params.set('last_modified_from', apiDate(since));
    params.set('last_modified_to', apiDate(until));
  }

  let lastId: bigint | null = null;
  while (true) {
    const response = await fetchJson(
      'Prom',
      endpoint(base, 'products/list', params),
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-LANGUAGE': locale,
          Accept: 'application/json',
        },
      },
      page,
    );
    if (!response.products.length) {
      break;
    }

    let lowest = BigInt(response.products[0]?.id ?? '0');
    for (const product of response.products) {
      variants.set(product.id, normalizeProm(product, until));
      const id = BigInt(product.id);
      if (id < lowest) {
        lowest = id;
      }
    }

    if (lowest <= 1n) {
      break;
    }

    const next = lowest - 1n;
    if (lastId !== null && next >= lastId) {
      throw new ProviderError(
        'Prom product pagination did not advance.',
        false,
      );
    }

    lastId = next;
    params.set('last_id', next.toString());
  }

  return [...variants.values()];
}
