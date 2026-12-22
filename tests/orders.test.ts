import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { OrderBlocked } from '../src/domain/orders';
import { toNavOrder } from '../src/integrations/navkolo-order';
import { eventFlags, shopifyOrder } from '../src/integrations/shopify-order';
import { parseJson } from '../src/integrations/http';
import { validShopifySignature } from '../src/integrations/shopify';

const cod = ['Cash on Delivery (COD)'];
const order = shopifyOrder.parse({
  id: '9007199254740993',
  name: '#1001',
  created_at: '2026-12-22T13:00:00+02:00',
  currency: 'UAH',
  total_price: '27.90',
  total_discounts: '1.00',
  financial_status: 'pending',
  payment_gateway_names: ['card'],
  shipping_address: { first_name: 'Test', address1: 'Example 1', city: 'Kyiv' },
  total_shipping_price_set: { shop_money: { amount: '5.00' } },
  line_items: [
    {
      id: 21,
      variant_id: 61,
      title: 'Variant',
      sku: '0012',
      quantity: 3,
      price: '7.97',
    },
  ],
});

await test('prepaid orders wait for payment and confirmed COD is eligible at creation', () => {
  assert.deepEqual(eventFlags('orders/create', order, cod), {
    paid: false,
    cashOnDelivery: false,
    cancelled: false,
  });
  assert.equal(eventFlags('orders/paid', order, cod).paid, true);
  assert.equal(
    eventFlags(
      'orders/create',
      { ...order, payment_gateway_names: ['cash on delivery (cod)'] },
      cod,
    ).cashOnDelivery,
    true,
  );
  assert.equal(
    eventFlags(
      'orders/create',
      { ...order, payment_gateway_names: ['cash on delivery (cod)', 'card'] },
      cod,
    ).cashOnDelivery,
    false,
  );
  assert.equal(eventFlags('orders/cancelled', order, cod).cancelled, true);
});

await test('uses Navkolo item IDs, preserves numeric external IDs, and sends exact line totals', () => {
  const mapped = toNavOrder(order, true, false, new Map([['0012', '17']]));
  assert.equal(mapped.id, '9007199254740993');
  assert.equal(mapped.items[0]?.local_product_id, 17);
  assert.equal(mapped.items[0]?.total, 23.91);
  assert.equal(mapped.address.deliveryCost, 5);
  assert.equal(mapped.paid, true);
  assert.throws(() => toNavOrder(order, false, true, new Map()), OrderBlocked);
  assert.equal(
    JSON.stringify(parseJson('{"id":9007199254740993}')),
    '{"id":"9007199254740993"}',
  );
});

await test('verifies Shopify signatures over the unchanged request body', () => {
  const body = Buffer.from('{"id":1}');
  const signed = createHmac('sha256', 'fixture-secret')
    .update(body)
    .digest('base64');
  assert.equal(validShopifySignature(body, signed, 'fixture-secret'), true);
  assert.equal(
    validShopifySignature(Buffer.from('{ "id":1}'), signed, 'fixture-secret'),
    false,
  );
  assert.equal(
    validShopifySignature(body, 'malformed', 'fixture-secret'),
    false,
  );
});
