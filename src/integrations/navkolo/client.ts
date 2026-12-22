import { z } from 'zod';
import { externalId } from '../../domain/catalog';
import { endpoint, fetchJson, ProviderError } from '../http';
import type { NavkoloOrder } from '../navkolo-order';

export type NavkoloApiVersion = 'v1' | 'v2';
export const warehouse = z.object({
  id: externalId,
  name: z.string().trim().min(1),
});
export const category = z
  .object({
    id: externalId,
    name: z.string().trim().min(1),
    parent_id: externalId.nullable(),
  })
  .transform(({ id, name, parent_id }) => ({ id, name, parentId: parent_id }));
export type NavkoloCategory = z.output<typeof category>;
export const productFields = {
  id: externalId,
  name: z.string(),
  sku: z
    .string()
    .nullish()
    .transform((value) => value?.trim() ?? ''),
};

export interface NavkoloProduct extends z.output<
  z.ZodObject<typeof productFields>
> {
  stock: { warehouseId: string; available: number; sku: string }[];
}

export interface NavkoloOrderResult {
  id: string;
  reservationIncomplete: boolean;
}

export interface NavkoloClient {
  version: NavkoloApiVersion;
  warehouses(): Promise<z.output<typeof warehouse>[]>;
  products(categoryIds?: readonly string[]): Promise<NavkoloProduct[]>;
  categories?(): Promise<NavkoloCategory[]>;
  findOrder(
    id: string,
    expectedName: string,
  ): Promise<NavkoloOrderResult | null>;
  createOrder(
    order: NavkoloOrder,
    warehouseId: string | null,
  ): Promise<NavkoloOrderResult>;
}

export function navkoloTransport(
  base: string,
  key: string,
  version: NavkoloApiVersion,
) {
  const headers = {
    Authorization: key,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const pageSize = version === 'v2' ? 100 : 500;

  function request<T>(
    path: string,
    schema: z.ZodType<T>,
    options: { params?: URLSearchParams; body?: object } = {},
  ) {
    const { body, params } = options;

    return fetchJson(
      'Navkolo',
      endpoint(base, path, params),
      {
        headers,
        ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      },
      schema,
    );
  }

  async function list<T extends { id: string }>(
    path: string,
    schema: z.ZodType<T>,
    filters = new URLSearchParams(),
  ) {
    const page = z.object({
      success: z.literal(true),
      data: z.array(schema),
      meta: z
        .object({
          limit: z.number().int().positive().nullable(),
          offset: z.number().int().nonnegative(),
        })
        .optional(),
    });
    const items = new Map<string, T>();
    const params = new URLSearchParams(filters);
    params.set('limit', String(pageSize));
    let offset = 0;
    while (true) {
      params.set('offset', String(offset));
      const response = await request(path, page, { params });
      const before = items.size;
      for (const item of response.data) {
        items.set(item.id, item);
      }

      const limit = response.meta?.limit ?? pageSize;
      if (response.meta?.limit === null || response.data.length < limit) {
        return [...items.values()];
      }

      if (before === items.size) {
        throw new ProviderError(
          `Navkolo ${path} pagination did not advance.`,
          false,
        );
      }

      offset += limit;
    }
  }

  return { request, list };
}

export function findMatchingOrder<T extends { orderId: string; name: string }>(
  orders: T[],
  id: string,
  expectedName: string,
) {
  const matches = orders.filter((order) => order.orderId === id);
  const [match] = matches;
  if (matches.length > 1 || (match && match.name !== expectedName)) {
    throw new ProviderError(
      'External order ID matches an unexpected Navkolo order. Review before retrying.',
      false,
    );
  }

  return match ?? null;
}
