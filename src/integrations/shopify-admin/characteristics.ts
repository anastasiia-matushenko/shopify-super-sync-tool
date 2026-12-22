import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { MetafieldTarget } from '../../domain/characteristic-mapping';
import { parseJson } from '../http';
import { checkMutation, userErrors, type GraphqlRequest } from './client';

export const characteristicsNamespace = 'prom_sync';
interface Field extends MetafieldTarget {
  type: string;
  value: string;
}
const resultSchema = z.object({ result: z.object({ userErrors }) });
const measurementValue = z.object({
  value: z.number(),
  unit: z.string().transform((unit) => unit.toLowerCase()),
});

export function matchesShopifyCharacteristic(
  actual: Field | undefined,
  expected: Field,
) {
  if (!actual || actual.type !== expected.type) {
    return false;
  }

  if (expected.type === 'weight' || expected.type === 'volume') {
    const saved = measurementValue.safeParse(parseJson(actual.value));
    const source = measurementValue.safeParse(parseJson(expected.value));

    return (
      saved.success &&
      source.success &&
      isDeepStrictEqual(saved.data, source.data)
    );
  }

  return expected.type === 'json' ||
    expected.type === 'list.single_line_text_field'
    ? isDeepStrictEqual(parseJson(actual.value), parseJson(expected.value))
    : actual.value === expected.value;
}

export async function writeProductCharacteristics(
  request: GraphqlRequest,
  ownerId: string,
  vendor: string | null,
  fields: Field[],
  removed: MetafieldTarget[],
) {
  if (vendor) {
    const { result } = await request(
      `mutation SyncConsoleVendor($product: ProductUpdateInput!) {
      result: productUpdate(product: $product) { userErrors { message } }
    }`,
      { product: { id: ownerId, vendor } },
      resultSchema,
    );
    checkMutation(result.userErrors, 'product vendor');
  }

  for (let offset = 0; offset < fields.length; offset += 25) {
    const { result } = await request(
      `mutation SyncConsoleCharacteristics($metafields: [MetafieldsSetInput!]!) {
      result: metafieldsSet(metafields: $metafields) { userErrors { message code } }
    }`,
      {
        metafields: fields.slice(offset, offset + 25).map((field) => ({
          ownerId,
          ...field,
        })),
      },
      resultSchema,
    );
    checkMutation(result.userErrors, 'product characteristics');
  }

  for (let offset = 0; offset < removed.length; offset += 25) {
    const { result } = await request(
      `mutation SyncConsoleRemoveCharacteristics($metafields: [MetafieldIdentifierInput!]!) {
      result: metafieldsDelete(metafields: $metafields) { userErrors { message } }
    }`,
      {
        metafields: removed.slice(offset, offset + 25).map((field) => ({
          ownerId,
          ...field,
        })),
      },
      resultSchema,
    );
    checkMutation(result.userErrors, 'old product characteristics');
  }
}

export async function readProductCharacteristics(
  request: GraphqlRequest,
  id: string,
  fields: MetafieldTarget[],
) {
  const metafield = z.object({
    namespace: z.string(),
    key: z.string(),
    type: z.string(),
    value: z.string(),
  });
  const schema = z.object({
    product: z
      .object({ vendor: z.string() })
      .catchall(metafield.nullable())
      .nullable(),
  });
  let vendor = '';
  const found: Field[] = [];
  for (let offset = 0; offset < Math.max(fields.length, 1); offset += 25) {
    const selections = fields
      .slice(offset, offset + 25)
      .map(
        ({ namespace, key }, index) =>
          `field${index}: metafield(namespace: ${JSON.stringify(namespace)}, key: ${JSON.stringify(key)}) { namespace key type value }`,
      );
    const { product } = await request(
      `query SyncConsoleCharacteristicsCheck($id: ID!) { product(id: $id) { vendor ${selections.join(' ')} } }`,
      { id },
      schema,
    );
    if (!product) {
      return null;
    }

    vendor = product.vendor;
    for (const value of Object.values(product)) {
      if (value && typeof value === 'object') {
        found.push(value);
      }
    }
  }

  return { vendor, metafields: found };
}
