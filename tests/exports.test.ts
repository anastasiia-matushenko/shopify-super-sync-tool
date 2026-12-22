import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promProduct, type ExportProfileSettings } from '../src/domain/catalog';
import { normalizeProm } from '../src/integrations/prom';
import { shopifyCsv } from '../src/exports/shopify';

const stamp = new Date('2026-12-22T12:00:00Z');
const source = {
  name: 'Чашка',
  price: 250.5,
  currency: 'UAH',
  category: { id: 4, caption: 'Tableware' },
  group: { id: 5, name: 'Home' },
  status: 'on_display',
  description: 'With "lid", 350 ml',
  images: [{ url: 'https://example.com/image.jpg' }],
};
const red = normalizeProm(
  promProduct.parse({ ...source, id: 100, sku: '001', variation_group_id: 75 }),
  stamp,
);
const blue = normalizeProm(
  promProduct.parse({
    ...source,
    id: 101,
    sku: '002',
    variation_base_id: 100,
    variation_group_id: 75,
  }),
  stamp,
);
const settings: ExportProfileSettings = {
  currency: 'UAH',
  locale: 'uk',
  groupIds: ['5'],
  locations: [
    { warehouseId: '10', shopifyLocation: 'Main location' },
    { warehouseId: '20', shopifyLocation: 'Main location' },
  ],
};

function stock(
  variantId: string,
  warehouseId: string,
  available: string,
  observedAt = stamp,
) {
  return { variantId, warehouseId, available, observedAt };
}

await test('creates stable variant handles and uses summed available stock, including explicit zero', () => {
  const excluded = normalizeProm(
    promProduct.parse({
      ...source,
      id: 105,
      sku: '003',
      group: { id: 99, name: 'Other group' },
    }),
    stamp,
  );
  const result = shopifyCsv({
    variants: [blue, red, excluded],
    settings,
    oldestStock: stamp,
    inventory: [
      stock('100', '10', '7'),
      stock('100', '20', '5'),
      stock('101', '10', '0'),
      stock('101', '20', '0'),
    ],
  });
  assert.equal(result.productCount, 1);
  assert.match(
    result.productCsv,
    /Чашка,prom-100,"With ""lid"", 350 ml",Tableware,draft,001/,
  );
  assert.match(result.inventoryCsv ?? '', /prom-100,Чашка,Variant,001,001,12/);
  assert.match(result.inventoryCsv ?? '', /prom-100,Чашка,Variant,002,002,0/);
});

await test('keeps stale and missing inventory out of the CSV without dropping valid product rows', () => {
  const result = shopifyCsv({
    variants: [red, blue],
    settings,
    oldestStock: stamp,
    inventory: [
      stock('100', '10', '7', new Date(0)),
      stock('100', '20', '5'),
      stock('101', '20', '0'),
    ],
  });
  assert.equal(result.productCount, 1);
  assert.equal(result.inventoryCount, 0);
  assert.match(result.reportCsv, /100,001,Inventory skipped/);
  assert.match(result.reportCsv, /101,002,Inventory skipped/);
});

await test('omits a whole product family when a variant has a different currency', () => {
  const result = shopifyCsv({
    variants: [red, { ...blue, currency: 'USD' }],
    settings,
    oldestStock: stamp,
    inventory: [],
  });
  assert.equal(result.productCount, 0);
  assert.match(result.reportCsv, /101,002,Product skipped/);
});
