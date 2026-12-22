import { z } from 'zod';
import { ProviderError } from '../http';
import type { GraphqlRequest } from './client';

export const pageInfo = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});
export const remoteId = z.object({ id: z.string().min(1) });
export const requiredShopifyScopes = [
  'write_products',
  'write_inventory',
  'read_locations',
  'write_online_store_navigation',
] as const;
export const requiredPublicationScopes = [
  'read_publications',
  'write_publications',
] as const;

const storeSchema = z.object({
  shop: z.object({
    name: z.string(),
    myshopifyDomain: z.string(),
    currencyCode: z.string(),
  }),
  currentAppInstallation: z.object({
    accessScopes: z.array(z.object({ handle: z.string() })),
  }),
});
const locationsSchema = z.object({
  locations: z.object({
    nodes: z.array(remoteId.extend({ name: z.string() })),
    pageInfo,
  }),
});

export async function inspectShopifyStore(
  request: GraphqlRequest,
  expectedShop: string,
  requirePublications = false,
) {
  const { shop, currentAppInstallation } = await request(
    `query SyncConsoleStore {
      shop { name myshopifyDomain currencyCode }
      currentAppInstallation { accessScopes { handle } }
    }`,
    {},
    storeSchema,
  );
  if (shop.myshopifyDomain.toLowerCase() !== expectedShop) {
    throw new ProviderError(
      'Shopify returned a different store domain.',
      false,
    );
  }

  const available = new Set(
    currentAppInstallation.accessScopes.map(({ handle }) => handle),
  );
  const required = requirePublications
    ? [...requiredShopifyScopes, ...requiredPublicationScopes]
    : requiredShopifyScopes;
  const missing = required.filter((scope) => !available.has(scope));
  if (missing.length) {
    throw new ProviderError(
      `Grant Shopify app scopes: ${missing.join(', ')}.`,
      false,
    );
  }

  return shop;
}

export async function shopifyLocations(request: GraphqlRequest) {
  const results: { id: string; name: string }[] = [];
  let after: string | null = null;
  while (true) {
    const response: z.output<typeof locationsSchema> = await request(
      `query SyncConsoleLocations($after: String) {
      locations(first: 100, after: $after) { nodes { id name } pageInfo { hasNextPage endCursor } }
    }`,
      { after },
      locationsSchema,
    );
    const { locations } = response;
    results.push(...locations.nodes);
    if (!locations.pageInfo.hasNextPage) {
      return results;
    }

    if (
      !locations.pageInfo.endCursor ||
      locations.pageInfo.endCursor === after
    ) {
      throw new ProviderError(
        'Shopify location pagination did not advance.',
        false,
      );
    }

    after = locations.pageInfo.endCursor;
  }
}
