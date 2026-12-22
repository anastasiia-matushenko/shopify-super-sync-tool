import { z } from 'zod';
import { ProviderError } from '../http';
import { sourceMarker, sourceMetafield } from './catalog';
import { checkMutation, userErrors, type GraphqlRequest } from './client';
import { pageInfo, remoteId } from './store';

export const publicationIdField = z
  .string()
  .regex(/^gid:\/\/shopify\/Publication\/[1-9]\d{0,30}$/);

const publication = remoteId.extend({ name: z.string() });
const publicationsResponse = z.object({
  publications: z.object({ nodes: z.array(publication), pageInfo }),
});
const status = z.enum(['ACTIVE', 'DRAFT', 'ARCHIVED', 'UNLISTED']);
type ManagedStatus = 'ACTIVE' | 'DRAFT';

const publishable = remoteId.extend({
  source: sourceMetafield,
  publishedOnPublication: z.boolean().optional(),
});
const catalogNodes = z.object({
  nodes: z.array(
    z
      .discriminatedUnion('__typename', [
        publishable.extend({ __typename: z.literal('Product'), status }),
        publishable.extend({ __typename: z.literal('Collection') }),
      ])
      .nullable(),
  ),
});

export async function listShopifyPublications(request: GraphqlRequest) {
  const options: z.output<typeof publication>[] = [];
  let after: string | null = null;
  while (true) {
    const response: z.output<typeof publicationsResponse> = await request(
      `query SyncConsolePublications($after: String) {
        publications(first: 50, after: $after) {
          nodes { id name }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { after },
      publicationsResponse,
    );
    const { nodes, pageInfo: page } = response.publications;
    options.push(...nodes);
    if (!page.hasNextPage) {
      return options;
    }

    if (!page.endCursor || after === page.endCursor) {
      throw new ProviderError(
        'Shopify publication pagination did not advance.',
        false,
      );
    }

    after = page.endCursor;
  }
}

export async function getShopifyPublication(
  request: GraphqlRequest,
  id: string,
) {
  const result = await request(
    `query SyncConsolePublication($id: ID!) { publication(id: $id) { id name } }`,
    { id },
    z.object({ publication: publication.nullable() }),
  );
  if (!result.publication) {
    throw new ProviderError(
      'Choose an available Shopify sales channel.',
      false,
    );
  }

  return result.publication;
}

export async function readShopifyVisibility(
  request: GraphqlRequest,
  ids: string[],
  publicationId: string | null,
) {
  const publicationArg = publicationId ? ', $publicationId: ID!' : '';
  const publicationField = publicationId
    ? 'publishedOnPublication(publicationId: $publicationId)'
    : '';
  const { nodes } = await request(
    `query SyncConsoleVisibility($ids: [ID!]!${publicationArg}) {
      nodes(ids: $ids) {
        id
        __typename
        ... on Product { status ${sourceMarker} ${publicationField} }
        ... on Collection { ${sourceMarker} ${publicationField} }
      }
    }`,
    publicationId ? { ids, publicationId } : { ids },
    catalogNodes,
  );

  return nodes.flatMap((node) => (node ? [[node.id, node] as const] : []));
}

export async function updateShopifyStatus(
  request: GraphqlRequest,
  id: string,
  nextStatus: ManagedStatus,
) {
  const { productUpdate: result } = await request(
    `mutation SyncConsoleProductStatus($product: ProductUpdateInput!) {
      productUpdate(product: $product) {
        product { status }
        userErrors { message }
      }
    }`,
    { product: { id, status: nextStatus } },
    z.object({
      productUpdate: z.object({
        product: z.object({ status }).nullable(),
        userErrors,
      }),
    }),
  );
  checkMutation(result.userErrors, 'product status');
  if (result.product?.status !== nextStatus) {
    throw new ProviderError(
      'Shopify did not confirm the requested product status.',
      true,
    );
  }
}

export async function setShopifyPublication(
  request: GraphqlRequest,
  id: string,
  publicationId: string,
  publish: boolean,
) {
  const operation = publish ? 'publishablePublish' : 'publishableUnpublish';
  const { result } = await request(
    `mutation SyncConsolePublish($id: ID!, $publicationId: ID!) {
      result: ${operation}(id: $id, input: { publicationId: $publicationId }) {
        publishable { publishedOnPublication(publicationId: $publicationId) }
        userErrors { message }
      }
    }`,
    { id, publicationId },
    z.object({
      result: z.object({
        publishable: z
          .object({ publishedOnPublication: z.boolean() })
          .nullable(),
        userErrors,
      }),
    }),
  );
  checkMutation(result.userErrors, operation);
  if (result.publishable?.publishedOnPublication !== publish) {
    throw new ProviderError(
      'Shopify did not confirm the requested channel visibility.',
      true,
    );
  }
}
