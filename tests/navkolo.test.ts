import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navkolo } from '../src/integrations/navkolo';
import { toNavOrder } from '../src/integrations/navkolo-order';
import { shopifyOrder } from '../src/integrations/shopify-order';

const sample = shopifyOrder.parse({
  id: '9007199254740993',
  name: '#101',
  created_at: '2026-12-22T13:00:00+02:00',
  currency: 'UAH',
  total_price: '40.00',
  shipping_address: {
    first_name: 'Buyer',
    address1: 'First street',
    city: 'Kyiv',
  },
  line_items: [
    {
      id: '9007199254740994',
      title: 'Shirt',
      sku: '001',
      quantity: 2,
      price: '20.00',
    },
  ],
});
const productIds = new Map([['001', '25']]);

await test('V2 imports available stock and paginates using the resource limit', async (context) => {
  const offsets: string[] = [];
  context.mock.method(globalThis, 'fetch', (input: URL, init: RequestInit) => {
    assert.equal(input.origin, 'https://crm.navkolo.one');
    assert.equal(
      new Headers(init.headers).get('authorization'),
      'hp_live_fixture',
    );
    assert.equal(input.pathname, '/bapi-v2/products');
    const offset = Number(input.searchParams.get('offset'));
    offsets.push(String(offset));
    const data =
      offset < 2
        ? [
            {
              id: offset + 1,
              name: 'Shirt',
              sku: '001',
              stock: [{ warehouse_id: 8, in_stock: 3, quantity: 9, sku: null }],
            },
          ]
        : [];

    return Promise.resolve(
      Response.json({ success: true, data, meta: { limit: 1, offset } }),
    );
  });

  const client = navkolo('hp_live_fixture');
  const products = await client.products();
  assert.equal(client.version, 'v2');
  assert.deepEqual(offsets, ['0', '1', '2']);
  assert.deepEqual(
    products.map(({ id, stock }) => [id, stock]),
    [
      ['1', [{ warehouseId: '8', available: 3, sku: '' }]],
      ['2', [{ warehouseId: '8', available: 3, sku: '' }]],
    ],
  );
});

await test('V2 imports selected parents and descendants without importing unrelated products', async (context) => {
  const categories = [
    { id: 8, name: 'Clothing', parent_id: null },
    { id: 9, name: 'Shirts', parent_id: 8 },
    { id: 10, name: 'Short sleeves', parent_id: 9 },
    { id: 11, name: 'Accessories', parent_id: null },
  ];
  const filters: (string | null)[] = [];
  context.mock.method(globalThis, 'fetch', (input: URL) => {
    if (input.pathname === '/bapi-v2/categories') {
      assert.equal(input.searchParams.get('all'), '1');

      return Promise.resolve(
        Response.json({
          success: true,
          data: categories,
          meta: { limit: null, offset: 0 },
        }),
      );
    }

    assert.equal(input.pathname, '/bapi-v2/products');
    const category = input.searchParams.get('category_id');
    filters.push(category);
    const offset = Number(input.searchParams.get('offset'));
    const data =
      category === '8' && offset === 0
        ? [
            { id: 15, category_id: 8, name: 'Coat', stock: [] },
            { id: 16, category_id: 11, name: 'Belt', stock: [] },
          ]
        : category === '9'
          ? [{ id: 17, category_id: 9, name: 'Shirt', stock: [] }]
          : category === '10'
            ? [{ id: 18, category_id: 10, name: 'T-shirt', stock: [] }]
            : [];

    return Promise.resolve(
      Response.json({ success: true, data, meta: { limit: 2, offset } }),
    );
  });

  const client = navkolo('hp_live_fixture');
  assert.deepEqual(await client.categories?.(), [
    { id: '8', name: 'Clothing', parentId: null },
    { id: '9', name: 'Shirts', parentId: '8' },
    { id: '10', name: 'Short sleeves', parentId: '9' },
    { id: '11', name: 'Accessories', parentId: null },
  ]);
  assert.deepEqual(
    (await client.products(['8', '9', '8'])).map(({ id }) => id),
    ['15', '17', '18'],
  );
  assert.deepEqual(filters, ['8', '8', '9', '10']);
  await assert.rejects(client.products(['42']), /unavailable/);
  assert.deepEqual(filters, ['8', '8', '9', '10']);
});

await test('V2 rejects a scoped response if product category data is missing', async (context) => {
  context.mock.method(globalThis, 'fetch', (input: URL) =>
    Promise.resolve(
      Response.json({
        success: true,
        data:
          input.pathname === '/bapi-v2/categories'
            ? [{ id: 8, name: 'Clothing', parent_id: null }]
            : [{ id: 15, name: 'Coat', stock: [] }],
      }),
    ),
  );
  await assert.rejects(
    navkolo('hp_live_fixture').products(['8']),
    /category_id/,
  );
});

await test('V2 filters broad category trees without fetching each category separately', async (context) => {
  context.mock.method(globalThis, 'fetch', (input: URL) => {
    if (input.pathname === '/bapi-v2/categories') {
      return Promise.resolve(
        Response.json({
          success: true,
          data: [
            { id: 1, name: 'Root', parent_id: null },
            { id: 2, name: 'Other root', parent_id: null },
            ...Array.from({ length: 25 }, (_, index) => ({
              id: index + 3,
              name: 'Child category',
              parent_id: 1,
            })),
          ],
        }),
      );
    }

    assert.equal(input.pathname, '/bapi-v2/products');
    assert.equal(input.searchParams.has('category_id'), false);

    return Promise.resolve(
      Response.json({
        success: true,
        data: [
          { id: 101, name: 'Retained', category_id: 27, stock: [] },
          { id: 102, name: 'Outside scope', category_id: 2, stock: [] },
          { id: 103, name: 'Uncategorised', category_id: null, stock: [] },
        ],
      }),
    );
  });

  assert.deepEqual(
    (await navkolo('hp_live_fixture').products(['1'])).map(({ id }) => id),
    ['101'],
  );
});

await test('V1 rejects a category scope without requesting products', async (context) => {
  const fetch = context.mock.method(globalThis, 'fetch');
  await assert.rejects(
    navkolo('legacy_fixture').products(['8']),
    /requires Navkolo V2/,
  );
  assert.equal(fetch.mock.callCount(), 0);
});

await test('V2 reserves in the selected warehouse and reports unreserved order lines', async (context) => {
  context.mock.method(globalThis, 'fetch', (input: URL, init: RequestInit) => {
    assert.equal(input.pathname, '/bapi-v2/orders');
    assert.equal(init.method, 'POST');
    const raw: unknown = JSON.parse(
      typeof init.body === 'string' ? init.body : 'null',
    );
    assert.deepEqual(raw, {
      order_id: sample.id,
      name: 'Shopify #101',
      warehouse_id: 8,
      created_at: 1797937200,
      price: 40,
      discount: 0,
      currency: 'UAH',
      first_name: 'Buyer',
      last_name: '',
      phone: '',
      email: '',
      address_2: '',
      address: { address_1: 'First street', city: 'Kyiv', delivery_cost: 0 },
      info: { is_paid: false, payment_type: 'cod', comment: '' },
      items: [
        {
          id: sample.line_items[0]?.id,
          name: 'Shirt',
          product_id: null,
          local_product_id: 25,
          sku: '001',
          quantity: 2,
          price: 20,
          total: 40,
          is_paid: false,
        },
      ],
    });

    return Promise.resolve(
      Response.json(
        {
          success: true,
          data: { id: 11, order_id: sample.id },
          meta: { reserved: [], not_reserved: [sample.line_items[0]?.id] },
        },
        { status: 201 },
      ),
    );
  });

  const order = toNavOrder(sample, false, true, productIds);
  const client = navkolo('hp_live_fixture');
  await assert.rejects(
    client.createOrder(order, null),
    /reservation warehouse/,
  );
  assert.deepEqual(await client.createOrder(order, '8'), {
    id: '11',
    reservationIncomplete: true,
  });
});

await test('V2 looks up already linked orders by the original Shopify ID', async (context) => {
  context.mock.method(globalThis, 'fetch', (input: URL) => {
    assert.equal(input.pathname, '/bapi-v2/orders');
    assert.equal(input.searchParams.get('order_id'), sample.id);
    assert.equal(input.searchParams.get('linked'), 'all');

    return Promise.resolve(
      Response.json({
        success: true,
        data: [
          {
            id: 11,
            order_id: sample.id,
            name: 'Shopify #101',
            is_linked: true,
            items: [{ local_product_id: 25, is_reserved: false }],
          },
        ],
      }),
    );
  });

  assert.deepEqual(
    await navkolo('hp_live_fixture').findOrder(sample.id, 'Shopify #101'),
    { id: '11', reservationIncomplete: false },
  );
});

await test('legacy keys retain V1 stock normalization and the V1 path', async (context) => {
  context.mock.method(globalThis, 'fetch', (input: URL) => {
    assert.equal(input.pathname, '/bapi/products');

    return Promise.resolve(
      Response.json({
        success: true,
        data: [
          {
            id: 4,
            name: 'Shirt',
            sku: '001',
            stock: [{ mid: 8, instock: 2, quantity: 9, sku: '001' }],
          },
        ],
      }),
    );
  });

  assert.deepEqual(await navkolo('legacy-fixture').products(), [
    {
      id: '4',
      name: 'Shirt',
      sku: '001',
      stock: [{ warehouseId: '8', available: 2, sku: '001' }],
    },
  ]);
});
