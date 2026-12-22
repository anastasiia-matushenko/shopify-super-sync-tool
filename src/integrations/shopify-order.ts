import { z } from 'zod';
import { externalId } from '../domain/catalog';
import { isCashOnDelivery } from '../domain/orders';

export const orderTopics = [
  'orders/create',
  'orders/paid',
  'orders/cancelled',
] as const;
export type OrderTopic = (typeof orderTopics)[number];
const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/);
const date = z.iso.datetime({ offset: true });
const contact = z.string().nullish();
const address = z.object({
  first_name: contact,
  last_name: contact,
  address1: contact,
  address2: contact,
  city: contact,
  province: contact,
  zip: contact,
  country: contact,
  phone: contact,
});
const line = z.object({
  id: externalId,
  variant_id: externalId.nullish(),
  title: z.string().min(1),
  sku: contact,
  quantity: z.number().int().nonnegative().max(1000000),
  current_quantity: z.number().int().nonnegative().max(1000000).optional(),
  price: amount,
});
export const shopifyOrder = z.object({
  id: externalId,
  name: z.string().min(1),
  financial_status: contact,
  payment_gateway_names: z.array(z.string()).nullish(),
  cancelled_at: date.nullish(),
  created_at: date,
  updated_at: date.optional(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  total_price: amount,
  current_total_price: amount.optional(),
  total_discounts: amount.optional(),
  current_total_discounts: amount.optional(),
  total_shipping_price_set: z
    .object({ shop_money: z.object({ amount }) })
    .optional(),
  shipping_lines: z
    .array(z.object({ price: amount, discounted_price: amount.optional() }))
    .optional(),
  shipping_address: address.nullish(),
  billing_address: address.nullish(),
  customer: z
    .object({
      first_name: contact,
      last_name: contact,
      email: contact,
      phone: contact,
    })
    .nullish(),
  email: contact,
  phone: contact,
  note: contact,
  line_items: z.array(line),
});
export type ShopifyOrder = z.infer<typeof shopifyOrder>;

export function eventFlags(
  topic: OrderTopic,
  order: ShopifyOrder,
  gateways: string[],
) {
  return {
    paid: topic === 'orders/paid' || order.financial_status === 'paid',
    cashOnDelivery: isCashOnDelivery(order.payment_gateway_names, gateways),
    cancelled: topic === 'orders/cancelled' || Boolean(order.cancelled_at),
  };
}
