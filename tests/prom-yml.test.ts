import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  paramSourceKey,
  type CharacteristicMapping,
  type MappedType,
} from '../src/domain/characteristic-mapping';
import { promYmlUrl, readPromYml } from '../src/integrations/prom-yml';
import { matchesShopifyCharacteristic } from '../src/integrations/shopify-admin/characteristics';
import { matchPromOffers } from '../src/server/catalog/prom-characteristics';
import { characteristicsFields } from '../src/server/shopify-catalog/characteristics-fields';

await test('reads Prom YML offer characteristics and projects Shopify typed values', async (context) => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <!DOCTYPE yml_catalog SYSTEM "shops.dtd">
    <yml_catalog><shop><offers><offer id="1234567890">
      <vendor>Test Cosmetics</vendor><vendorCode>LIP-001</vendorCode>
      <country_of_origin>Україна</country_of_origin>
      <param name="Область застосування">Губы</param><param name="Вага" unit="г">30</param>
      <param name="Призначення і результат"><![CDATA[Защита]]></param>
    </offer></offers></shop></yml_catalog>`;
  const bytes = new TextEncoder().encode(xml);
  context.mock.method(globalThis, 'fetch', () =>
    Promise.resolve(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(bytes.subarray(0, 257));
            controller.enqueue(bytes.subarray(257));
            controller.close();
          },
        }),
      ),
    ),
  );
  const offers = await readPromYml(
    'https://store.example.com/products_feed.xml',
    ['store.example.com'],
  );
  const { matches } = matchPromOffers(
    [{ id: '1234567890', sku: 'LIP-001' }],
    offers,
  );
  const match = matches.get('1234567890');
  assert.ok(match);
  assert.equal(match.characteristics.country, 'Україна');
  assert.equal(match.characteristics.attributes.length, 3);
  const { vendor, fields } = characteristicsFields(
    [match],
    [
      mapping('vendor', '', 'vendor', 'single_line_text_field'),
      mapping('country', 'prom_sync', 'origin', 'single_line_text_field'),
      mapping(paramSourceKey('Вага'), 'prom_sync', 'weight', 'weight'),
    ],
  );
  assert.equal(vendor, 'Test Cosmetics');
  assert.deepEqual(fields, [
    {
      namespace: 'prom_sync',
      key: 'origin',
      type: 'single_line_text_field',
      value: 'Україна',
    },
    {
      namespace: 'prom_sync',
      key: 'weight',
      type: 'weight',
      value: '{"value":30,"unit":"grams"}',
    },
  ]);
});

function mapping(
  sourceKey: string,
  namespace: string,
  key: string,
  type: MappedType,
): CharacteristicMapping {
  return {
    sourceKey,
    namespace,
    key,
    type,
    defaultUnit: null,
    sourceLabel: sourceKey,
  };
}

await test('syncs only saved mappings and keeps missing values SKU-specific', () => {
  const values = [
    { name: 'Фактор захисту', value: 'SPF 15', unit: null },
    { name: 'Водостійкість', value: 'Ні', unit: null },
    { name: 'Гіпоалергенний', value: 'Так', unit: null },
    { name: 'Область застосування', value: 'Губы|Лицо|Губы', unit: null },
    { name: 'Об`єм', value: '10', unit: 'мл' },
  ];
  const base = { vendor: 'Example Cosmetics', country: 'Швеція' };
  const maps = [
    mapping(
      paramSourceKey('Водостійкість'),
      'custom',
      'water_check',
      'boolean',
    ),
    mapping(paramSourceKey('Гіпоалергенний'), 'extra', 'hypo', 'boolean'),
    mapping(
      paramSourceKey('Область застосування'),
      'custom',
      'areas',
      'list.single_line_text_field',
    ),
    mapping(paramSourceKey('Об’єм'), 'custom', 'retail_volume', 'volume'),
  ];
  const full = {
    sku: 'LIP-002',
    characteristics: { ...base, attributes: values },
  };
  const fewer = {
    sku: 'LIP-003',
    characteristics: {
      ...base,
      attributes: values
        .slice(2)
        .filter(({ name }) => name !== 'Область застосування'),
    },
  };
  assert.deepEqual(characteristicsFields([full], []), {
    vendor: null,
    fields: [],
  });
  assert.deepEqual(characteristicsFields([full], maps), {
    vendor: null,
    fields: [
      {
        namespace: 'custom',
        key: 'water_check',
        type: 'boolean',
        value: 'false',
      },
      { namespace: 'extra', key: 'hypo', type: 'boolean', value: 'true' },
      {
        namespace: 'custom',
        key: 'areas',
        type: 'list.single_line_text_field',
        value: '["Губы","Лицо"]',
      },
      {
        namespace: 'custom',
        key: 'retail_volume',
        type: 'volume',
        value: '{"value":10,"unit":"milliliters"}',
      },
    ],
  });
  const selected = characteristicsFields([fewer], maps);
  assert.deepEqual(
    selected.fields.map(({ key }) => key),
    ['hypo', 'retail_volume'],
  );
  assert.deepEqual(characteristicsFields([full, fewer], maps), selected);
});

await test('requires a verified ID or unique exact SKU for feed enrichment', () => {
  const items = [
    { id: '10', sku: '001' },
    { id: '20', sku: '001' },
    { id: '30', sku: '1' },
  ];
  const source = {
    offerId: 'external-id',
    sku: '001',
    productId: null,
    vendor: 'Brand',
    country: null,
    attributes: [],
  };
  assert.equal(matchPromOffers(items, [source]).matches.size, 0);
  assert.equal(
    matchPromOffers(items, [{ ...source, productId: '30' }]).matches.size,
    0,
  );
  assert.deepEqual(
    [
      ...matchPromOffers(items, [
        { ...source, productId: '20' },
      ]).matches.keys(),
    ],
    ['20'],
  );
  assert.deepEqual(
    [...matchPromOffers(items, [{ ...source, sku: '1' }]).matches.keys()],
    ['30'],
  );
  assert.equal(
    matchPromOffers(items, [
      { ...source, productId: '10' },
      { ...source, productId: '10' },
    ]).conflicts,
    1,
  );
});

await test('limits Prom YML links to trusted HTTPS hosts', () => {
  assert.ok(promYmlUrl('https://my.prom.ua/export.xml'));
  assert.ok(
    promYmlUrl('https://store.example.com/products_feed.xml', [
      'store.example.com',
    ]),
  );
  assert.equal(promYmlUrl('https://store.example.com/products_feed.xml'), null);
  assert.equal(promYmlUrl('http://my.prom.ua/export.xml'), null);
  assert.equal(promYmlUrl('https://my.prom.ua@localhost/feed'), null);
});

await test('accepts Shopify’s uppercase weight unit on readback', () => {
  const expected = {
    namespace: 'prom_sync',
    key: 'net_weight',
    type: 'weight',
    value: '{"value":30,"unit":"grams"}',
  };
  assert.equal(
    matchesShopifyCharacteristic(
      { ...expected, value: '{"value":30.0,"unit":"GRAMS"}' },
      expected,
    ),
    true,
  );
  assert.equal(
    matchesShopifyCharacteristic(
      { ...expected, value: '{"value":30.0,"unit":"KILOGRAMS"}' },
      expected,
    ),
    false,
  );
});
