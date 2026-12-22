import { z } from 'zod';
import { ProviderError } from '../http';
import { checkMutation, userErrors, type GraphqlRequest } from './client';
import { pageInfo, remoteId } from './store';

export const namespace = '$app:sync-console';
export const ownerKey = 'prom_source';
export const sourceField = (value: string) => ({
  namespace,
  key: ownerKey,
  type: 'single_line_text_field',
  value,
});
export const sourceMarker = `source: metafield(namespace: "${namespace}", key: "${ownerKey}") { value }`;
export const sourceMetafield = z.object({ value: z.string() }).nullable();
const marker = sourceMarker;
const metafield = sourceMetafield;
const collection = remoteId.extend({ source: metafield });
const variant = remoteId.extend({ source: metafield, inventoryItem: remoteId });
const product = remoteId.extend({
  source: metafield,
  tags: z.array(z.string()),
  variants: z.object({ nodes: z.array(variant), pageInfo }),
});
export type RemoteProduct = z.output<typeof product>;
const productFields = `id tags ${marker}
  variants(first: $variantLimit) { nodes { id ${marker} inventoryItem { id } } pageInfo { hasNextPage endCursor } }`;

export async function findShopifyCollection(
  request: GraphqlRequest,
  identifier: { id: string } | { handle: string },
) {
  return (
    await request(
      `query SyncConsoleCollection($identifier: CollectionIdentifierInput!) {
    collection: collectionByIdentifier(identifier: $identifier) { id ${marker} }
  }`,
      { identifier },
      z.object({ collection: collection.nullable() }),
    )
  ).collection;
}

export async function findShopifyProduct(
  request: GraphqlRequest,
  identifier: { id: string } | { handle: string },
  variantLimit: number,
) {
  return (
    await request(
      `query SyncConsoleProduct($identifier: ProductIdentifierInput!, $variantLimit: Int!) {
    product: productByIdentifier(identifier: $identifier) { ${productFields} }
  }`,
      { identifier, variantLimit },
      z.object({ product: product.nullable() }),
    )
  ).product;
}

export async function writeShopifyCollection(
  request: GraphqlRequest,
  input: Record<string, unknown>,
  id?: string,
) {
  const operation = id ? 'collectionUpdate' : 'collectionCreate';
  const type = id ? 'CollectionUpdateInput' : 'CollectionCreateInput';
  const response = await request(
    `mutation SyncConsoleCollectionWrite($collection: ${type}!) {
    result: ${operation}(collection: $collection) { collection { id } userErrors { message } }
  }`,
    { collection: id ? { ...input, id } : input },
    z.object({
      result: z.object({ collection: remoteId.nullable(), userErrors }),
    }),
  );
  checkMutation(response.result.userErrors, operation);
  if (!response.result.collection) {
    throw new ProviderError('Shopify did not return a collection ID.', true);
  }

  return response.result.collection.id;
}

export async function writeShopifyProduct(
  request: GraphqlRequest,
  input: Record<string, unknown>,
  variantLimit: number,
  id?: string,
) {
  const { result } = await request(
    `mutation SyncConsoleProductSet($input: ProductSetInput!, $identifier: ProductSetIdentifiers, $variantLimit: Int!) {
    result: productSet(input: $input, identifier: $identifier, synchronous: true) {
      product { ${productFields} }
      userErrors { message code }
    }
  }`,
    { input, identifier: id ? { id } : null, variantLimit },
    z.object({
      result: z.object({ product: product.nullable(), userErrors }),
    }),
  );
  checkMutation(result.userErrors, 'productSet');
  if (!result.product) {
    throw new ProviderError('Shopify did not return a product ID.', true);
  }

  return result.product;
}

export async function removeShopifyTags(
  request: GraphqlRequest,
  id: string,
  tags: string[],
) {
  const { result } = await request(
    `mutation SyncConsoleRemoveTags($id: ID!, $tags: [String!]!) {
    result: tagsRemove(id: $id, tags: $tags) { userErrors { message } }
  }`,
    { id, tags },
    z.object({ result: z.object({ userErrors }) }),
  );
  checkMutation(result.userErrors, 'tagsRemove');
}

export async function syncShopifySourceDetails(
  request: GraphqlRequest,
  ownerId: string,
  value: string,
) {
  const { result } = await request(
    `mutation SyncConsoleSourceDetails($metafields: [MetafieldsSetInput!]!) {
    result: metafieldsSet(metafields: $metafields) { userErrors { message code } }
  }`,
    {
      metafields: [
        { ownerId, namespace, key: 'prom_details', type: 'json', value },
      ],
    },
    z.object({
      result: z.object({ userErrors }),
    }),
  );
  checkMutation(result.userErrors, 'metafieldsSet');
}
