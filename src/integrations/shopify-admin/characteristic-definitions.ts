import { z } from 'zod';
import {
  mappedMetafieldType,
  type MappedType,
  type MetafieldTarget,
} from '../../domain/characteristic-mapping';
import { ProviderError } from '../http';
import { checkMutation, userErrors, type GraphqlRequest } from './client';
import { pageInfo } from './store';

const definition = z.object({
  namespace: z.string(),
  key: z.string(),
  name: z.string(),
  type: z.object({ name: z.string() }),
});
const fields = 'namespace key name type { name }';
const listSchema = z.object({
  metafieldDefinitions: z.object({ nodes: z.array(definition), pageInfo }),
});
export type ShopifyMetafieldDefinition = z.output<typeof definition>;

export async function listProductMetafieldDefinitions(request: GraphqlRequest) {
  const found: ShopifyMetafieldDefinition[] = [];
  let after: string | null = null;
  while (true) {
    const response: z.output<typeof listSchema> = await request(
      `query SyncConsoleProductDefinitions($after: String) {
        metafieldDefinitions(ownerType: PRODUCT, first: 100, after: $after) {
          nodes { ${fields} }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { after },
      listSchema,
    );
    const { nodes, pageInfo: page } = response.metafieldDefinitions;
    found.push(
      ...nodes.filter(
        ({ namespace, type }) =>
          !namespace.startsWith('app--') &&
          !namespace.startsWith('$app') &&
          mappedMetafieldType.safeParse(type.name).success,
      ),
    );
    if (!page.hasNextPage) {
      return found.sort(
        (a, b) =>
          a.name.localeCompare(b.name) ||
          a.namespace.localeCompare(b.namespace) ||
          a.key.localeCompare(b.key),
      );
    }

    if (!page.endCursor || page.endCursor === after) {
      throw new ProviderError(
        'Shopify metafield definition pagination did not advance.',
        false,
      );
    }

    after = page.endCursor;
  }
}

export async function createProductMetafieldDefinition(
  request: GraphqlRequest,
  input: MetafieldTarget & { name: string; type: MappedType; pin: boolean },
) {
  const schema = z.object({
    result: z.object({ createdDefinition: definition.nullable(), userErrors }),
  });
  const { result } = await request(
    `mutation SyncConsoleCreateProductDefinition($definition: MetafieldDefinitionInput!) {
      result: metafieldDefinitionCreate(definition: $definition) {
        createdDefinition { ${fields} }
        userErrors { message code }
      }
    }`,
    { definition: { ...input, ownerType: 'PRODUCT' } },
    schema,
  );
  checkMutation(result.userErrors, 'metafield definition');
  if (!result.createdDefinition) {
    throw new ProviderError(
      'Shopify did not return the new metafield definition.',
      true,
    );
  }

  return result.createdDefinition;
}
