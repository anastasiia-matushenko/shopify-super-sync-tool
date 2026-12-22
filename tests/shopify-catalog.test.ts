import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promProduct } from '../src/domain/catalog';
import { normalizeProm } from '../src/integrations/prom';
import { shopifyAdmin } from '../src/integrations/shopify-admin/client';
import type { GraphqlRequest } from '../src/integrations/shopify-admin/client';
import { setAvailableStock } from '../src/integrations/shopify-admin/inventory';
import { planShopifyCatalog } from '../src/server/shopify-catalog/plan';
import {
  hiddenFamilyMembers,
  reconcileShopifyVisibility,
  type SourceVisibility,
} from '../src/server/shopify-catalog/visibility';

await test('Prom branch sync omits the root wrapper and keeps the selected group and its ancestors', () => {
  const now = new Date();
  const groups = [
    { id: '1', parentId: null, name: 'Коренева група' },
    { id: '2', parentId: '1', name: 'Догляд за обличчям' },
    { id: '3', parentId: '2', name: 'Догляд за губами' },
    { id: '4', parentId: '2', name: 'Догляд за шкірою навколо очей' },
  ].map((group) => ({ ...group, description: '', image: null }));
  const variants = [3, 4].map((id) =>
    normalizeProm(
      promProduct.parse({
        id,
        sku: id === 3 ? 'LIP-001' : 'Other',
        name: 'Test product',
        price: 250,
        currency: 'UAH',
        status: 'on_display',
        group: { id, name: 'Group' },
      }),
      now,
    ),
  );
  const plan = planShopifyCatalog(
    {
      variants,
      inventory: [],
      oldestStock: now,
      settings: {
        currency: 'UAH',
        locale: 'uk',
        groupIds: ['4'],
        locations: [],
      },
    },
    groups,
    '3',
  );

  assert.deepEqual(
    plan.groups.map(({ id, parentId }) => [id, parentId]),
    [
      ['2', null],
      ['3', '2'],
    ],
  );
  assert.deepEqual(
    plan.products.map(({ handle, groupIds }) => [handle, groupIds]),
    [['prom-3', ['2', '3']]],
  );
});

await test('A hidden Prom variant suppresses its Shopify product family', () => {
  const product: SourceVisibility = {
    id: '1',
    baseId: null,
    groupId: '4',
    promGroupId: '3',
    active: true,
    status: 'on_display',
  };
  const variant = { ...product, id: '2', baseId: '1' };
  const unrelated = { ...product, id: '3', groupId: null };
  assert.deepEqual(
    hiddenFamilyMembers([product, variant, unrelated]),
    new Set(),
  );
  assert.deepEqual(
    hiddenFamilyMembers([product, { ...variant, status: 'draft' }, unrelated]),
    new Set(['1', '2']),
  );
  assert.deepEqual(
    hiddenFamilyMembers([product, { ...variant, active: false }, unrelated]),
    new Set(['1', '2']),
  );
});

await test('Shopify visibility reconciles product status and publication idempotently', async () => {
  const calls: string[] = [];
  const channel = 'gid://shopify/Publication/1';
  const product = { id: 'gid://shopify/Product/1', sourceId: 'prom-1' };
  let status = 'DRAFT';
  let published = false;
  const request: GraphqlRequest = (query, variables, schema) => {
    if (query.includes('query SyncConsoleVisibility')) {
      assert.deepEqual(variables, {
        ids: [product.id],
        publicationId: channel,
      });

      return Promise.resolve(
        schema.parse({
          nodes: [
            {
              id: product.id,
              __typename: 'Product',
              source: { value: product.sourceId },
              status,
              publishedOnPublication: published,
            },
          ],
        }),
      );
    }

    if (query.includes('mutation SyncConsoleProductStatus')) {
      status = status === 'DRAFT' ? 'ACTIVE' : 'DRAFT';
      assert.deepEqual(variables, { product: { id: product.id, status } });
      calls.push(status);

      return Promise.resolve(
        schema.parse({
          productUpdate: { product: { status }, userErrors: [] },
        }),
      );
    }

    assert.deepEqual(variables, { id: product.id, publicationId: channel });
    assert.match(
      query,
      published ? /publishableUnpublish/ : /publishablePublish/,
    );
    published = !published;
    calls.push(published ? 'publish' : 'unpublish');

    return Promise.resolve(
      schema.parse({
        result: {
          publishable: { publishedOnPublication: published },
          userErrors: [],
        },
      }),
    );
  };

  assert.equal(
    await reconcileShopifyVisibility(request, channel, [product], 'public'),
    1,
  );
  assert.equal(
    await reconcileShopifyVisibility(request, channel, [product], 'public'),
    0,
  );
  assert.equal(
    await reconcileShopifyVisibility(request, channel, [product], 'draft'),
    1,
  );
  assert.equal(
    await reconcileShopifyVisibility(request, channel, [product], 'draft'),
    0,
  );
  assert.deepEqual(calls, ['ACTIVE', 'publish', 'DRAFT', 'unpublish']);

  await assert.rejects(
    reconcileShopifyVisibility(
      request,
      channel,
      [{ ...product, sourceId: 'prom-other' }],
      'public',
    ),
    /Could not verify the Shopify resource/,
  );
});

await test('Shopify 2026-07 inventory writes compare the available quantity and pass an idempotency key', async (context) => {
  const calls: string[] = [];
  context.mock.method(globalThis, 'fetch', (input: URL, init: RequestInit) => {
    calls.push(input.pathname);
    if (input.pathname === '/admin/oauth/access_token') {
      assert.equal(init.redirect, 'error');
      assert.ok(init.body instanceof URLSearchParams);
      assert.equal(init.body.get('grant_type'), 'client_credentials');

      return Promise.resolve(Response.json({ access_token: 'fixture-token' }));
    }

    assert.equal(
      new Headers(init.headers).get('X-Shopify-Access-Token'),
      'fixture-token',
    );
    assert.equal(typeof init.body, 'string');
    const requestBody = typeof init.body === 'string' ? init.body : '';
    const body: unknown = JSON.parse(requestBody);
    if (calls.length === 2) {
      return Promise.resolve(
        Response.json({
          data: {
            inventoryItem: {
              inventoryLevel: {
                quantities: [{ name: 'available', quantity: 3 }],
              },
            },
          },
        }),
      );
    }

    assert.deepEqual(
      typeof body === 'object' && body && 'variables' in body
        ? body.variables
        : null,
      {
        input: {
          name: 'available',
          reason: 'correction',
          quantities: [
            {
              inventoryItemId: 'item',
              locationId: 'location',
              quantity: 8,
              changeFromQuantity: 3,
            },
          ],
        },
        key: 'run:item:location:set:3:8',
      },
    );
    assert.match(requestBody, /@idempotent/);

    return Promise.resolve(
      Response.json({ data: { result: { userErrors: [] } } }),
    );
  });
  const request = await shopifyAdmin(
    'test-store.myshopify.com',
    'client-id',
    'secret',
  );
  await setAvailableStock(request, 'item', 'location', 8, 'run:item:location');
  assert.deepEqual(calls, [
    '/admin/oauth/access_token',
    '/admin/api/2026-07/graphql.json',
    '/admin/api/2026-07/graphql.json',
  ]);
});
