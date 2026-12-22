import { z } from 'zod';
import { externalId } from '../../domain/catalog';
import { ProviderError } from '../http';
import { orderAddress, orderFields, type NavkoloOrder } from '../navkolo-order';
import {
  findMatchingOrder,
  navkoloTransport,
  productFields,
  warehouse,
  type NavkoloClient,
} from './client';

const legacyProduct = z.object({
  ...productFields,
  stock: z.array(
    z
      .object({ mid: externalId, instock: z.number(), sku: productFields.sku })
      .transform(({ mid, instock, sku }) => ({
        warehouseId: mid,
        available: instock,
        sku,
      })),
  ),
});
const orderLookup = z.object({
  success: z.literal(true),
  response: z.array(
    z
      .object({ id: externalId, order_id: externalId, order_name: z.string() })
      .transform(({ id, order_id, order_name }) => ({
        id,
        orderId: order_id,
        name: order_name,
      })),
  ),
});
const orderCreated = z.object({
  success: z.literal(true),
  reservedProducts: z.array(z.tuple([externalId, externalId])).optional(),
});

export function navkoloV1(base: string, key: string): NavkoloClient {
  const transport = navkoloTransport(base, key, 'v1');

  async function findOrder(id: string, expectedName: string) {
    const response = await transport.request('remote_orders', orderLookup, {
      params: new URLSearchParams({ order_id: id }),
    });
    const order = findMatchingOrder(response.response, id, expectedName);

    return order && { id: order.id, reservationIncomplete: false };
  }

  return {
    version: 'v1',
    warehouses: () => transport.list('warehouses', warehouse),
    products: (categoryIds) => {
      if (categoryIds?.length) {
        return Promise.reject(
          new ProviderError('Category filtering requires Navkolo V2.', false),
        );
      }

      return transport.list('products', legacyProduct);
    },
    findOrder,
    async createOrder(order: NavkoloOrder) {
      const paymentType = order.cashOnDelivery ? 'Cash on delivery' : 'Prepaid';
      const body = {
        data: {
          ...orderFields(order),
          order_name: order.name,
          order_created: order.createdAt,
          address_1: orderAddress(order),
          info: {
            is_paid: order.paid,
            payment_type: paymentType,
            comment: order.comment,
          },
          order_data: order.items.map((item) => ({
            ...item,
            payment_type: paymentType,
          })),
        },
      };
      const created = await transport.request('remote_orders', orderCreated, {
        body,
      });
      const recorded = await findOrder(order.id, order.name);
      if (!recorded) {
        throw new ProviderError(
          'Navkolo accepted the order and its record is not visible yet.',
          true,
        );
      }

      const reserved = new Set(
        created.reservedProducts?.map(([itemId]) => itemId),
      );

      return {
        id: recorded.id,
        reservationIncomplete: order.items.some(
          (item) => !reserved.has(String(item.local_product_id)),
        ),
      };
    },
  };
}
