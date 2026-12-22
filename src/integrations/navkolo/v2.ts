import { z } from 'zod';
import { externalId } from '../../domain/catalog';
import { OrderBlocked } from '../../domain/orders';
import { ProviderError } from '../http';
import { orderAddress, orderFields, type NavkoloOrder } from '../navkolo-order';
import { descendantCategoryIds } from './category-tree';
import {
  category,
  findMatchingOrder,
  navkoloTransport,
  productFields,
  warehouse,
  type NavkoloClient,
  type NavkoloProduct,
} from './client';

const product = z.object({
  ...productFields,
  stock: z.array(
    z
      .object({
        warehouse_id: externalId,
        in_stock: z.number(),
        sku: productFields.sku,
      })
      .transform(({ warehouse_id, in_stock, sku }) => ({
        warehouseId: warehouse_id,
        available: in_stock,
        sku,
      })),
  ),
});
const categorizedProduct = product.extend({
  category_id: externalId.nullable(),
});
const maxCategoryQueries = 25;
const order = z
  .object({
    id: externalId,
    order_id: externalId,
    name: z.string(),
    is_linked: z.boolean().optional(),
    items: z
      .array(
        z.object({
          local_product_id: externalId.nullish(),
          is_reserved: z.boolean().nullish(),
        }),
      )
      .optional(),
  })
  .transform(({ order_id, ...row }) => ({ ...row, orderId: order_id }));
const orderCreated = z.object({
  success: z.literal(true),
  data: z.object({ id: externalId, order_id: externalId }),
  meta: z
    .object({
      reserved: z.array(z.tuple([externalId, externalId])).optional(),
      not_reserved: z.array(externalId).optional(),
    })
    .optional(),
});

export function navkoloV2(base: string, key: string): NavkoloClient {
  const transport = navkoloTransport(base, key, 'v2');
  const categories = () =>
    transport.list('categories', category, new URLSearchParams({ all: '1' }));

  async function products(categoryIds: readonly string[] = []) {
    if (!categoryIds.length) {
      return transport.list('products', product);
    }

    const tree = await categories();
    const available = new Set(tree.map(({ id }) => id));
    if (categoryIds.some((id) => !available.has(id))) {
      throw new ProviderError(
        'Some selected Navkolo categories are unavailable. Update the selection in Connections.',
        false,
      );
    }

    const included = descendantCategoryIds(tree, categoryIds);
    const items = new Map<string, NavkoloProduct>();
    function collect(rows: z.output<typeof categorizedProduct>[]) {
      for (const { category_id, ...row } of rows) {
        if (category_id && included.has(category_id)) {
          items.set(row.id, row);
        }
      }
    }

    // Keep broad selections within the API request budget by filtering the paged catalog in memory.
    if (included.size > maxCategoryQueries) {
      collect(await transport.list('products', categorizedProduct));

      return [...items.values()];
    }

    for (const id of included) {
      const rows = await transport.list(
        'products',
        categorizedProduct,
        new URLSearchParams({ category_id: id }),
      );
      collect(rows);
    }

    return [...items.values()];
  }

  return {
    version: 'v2',
    warehouses: () => transport.list('warehouses', warehouse),
    categories,
    products,
    async findOrder(id, expectedName) {
      const matches = await transport.list(
        'orders',
        order,
        new URLSearchParams({ order_id: id, linked: 'all' }),
      );
      const existing = findMatchingOrder(matches, id, expectedName);
      if (!existing) {
        return null;
      }

      const reservationIncomplete =
        !existing.is_linked &&
        Boolean(
          existing.items?.some(
            (item) => item.local_product_id && item.is_reserved === false,
          ),
        );

      return { id: existing.id, reservationIncomplete };
    },
    async createOrder(order: NavkoloOrder, warehouseId) {
      if (!warehouseId) {
        throw new OrderBlocked(
          'Select a Navkolo reservation warehouse in Connections.',
        );
      }

      const body = {
        ...orderFields(order),
        warehouse_id: Number(warehouseId),
        name: order.name,
        created_at: order.createdAt,
        address: orderAddress(order),
        info: {
          is_paid: order.paid,
          comment: order.comment,
          ...(order.cashOnDelivery ? { payment_type: 'cod' } : {}),
        },
        items: order.items,
      };
      const created = await transport.request('orders', orderCreated, { body });
      if (created.data.order_id !== order.id) {
        throw new ProviderError(
          'Navkolo returned an unexpected external order ID. Review before retrying.',
          false,
        );
      }

      const reserved = new Set(
        created.meta?.reserved?.map(([itemId]) => itemId),
      );
      const reservationIncomplete =
        Boolean(created.meta?.not_reserved?.length) ||
        order.items.some(
          (item) => !reserved.has(String(item.local_product_id)),
        );

      return { id: created.data.id, reservationIncomplete };
    },
  };
}
