import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createProductMetafieldDefinition,
  listProductMetafieldDefinitions,
} from '../src/integrations/shopify-admin/characteristic-definitions';
import type { GraphqlRequest } from '../src/integrations/shopify-admin/client';

await test('lists supported Shopify destinations and creates only an explicitly requested definition', async () => {
  const field = {
    namespace: 'custom',
    key: 'size_ml',
    name: 'Volume',
    type: { name: 'volume' },
  };
  const requested = {
    namespace: field.namespace,
    key: field.key,
    name: field.name,
    type: 'volume',
    pin: true,
  } as const;
  const query: GraphqlRequest = (operation, variables, schema) => {
    if (operation.includes('metafieldDefinitions(')) {
      return Promise.resolve(
        schema.parse({
          metafieldDefinitions: {
            nodes: [
              field,
              { ...field, namespace: 'app--other' },
              { ...field, type: { name: 'unsupported' } },
            ],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        }),
      );
    }

    assert.deepEqual(variables.definition, {
      ...requested,
      ownerType: 'PRODUCT',
    });

    return Promise.resolve(
      schema.parse({ result: { createdDefinition: field, userErrors: [] } }),
    );
  };

  assert.deepEqual(await listProductMetafieldDefinitions(query), [field]);
  assert.deepEqual(
    await createProductMetafieldDefinition(query, requested),
    field,
  );
});
