import { skuKey } from '../domain/catalog';
import { OrderBlocked } from '../domain/orders';
import type { ShopifyOrder } from './shopify-order';

const decimalScale = 1_000_000;

function moneyUnits(value: string) {
  const [whole = '0', fraction = ''] = value.split('.');

  return BigInt(whole) * BigInt(decimalScale) + BigInt(fraction.padEnd(6, '0'));
}

function asAmount(units: bigint) {
  return Number(units) / decimalScale;
}

export function navkoloOrderName(shopifyName: string) {
  return `Shopify ${shopifyName}`;
}

export function toNavOrder(
  order: ShopifyOrder,
  paid: boolean,
  cashOnDelivery: boolean,
  productIds: ReadonlyMap<string, string>,
) {
  const shipping = order.shipping_address;
  const buyer = shipping ?? order.billing_address;
  const firstName =
    buyer?.first_name ||
    order.customer?.first_name ||
    order.billing_address?.first_name;
  if (!firstName?.trim()) {
    throw new OrderBlocked(
      'Shopify did not supply the buyer name. Check customer data access.',
    );
  }

  const lines = order.line_items.filter(
    (item) => (item.current_quantity ?? item.quantity) > 0,
  );
  if (!lines.length) {
    throw new OrderBlocked('No active line items to forward.');
  }

  const shippingCost = order.total_shipping_price_set?.shop_money.amount;
  const deliveryCost =
    shippingCost === undefined
      ? asAmount(
          (order.shipping_lines ?? []).reduce(
            (total, item) =>
              total + moneyUnits(item.discounted_price ?? item.price),
            0n,
          ),
        )
      : Number(shippingCost);

  return {
    id: order.id,
    name: navkoloOrderName(order.name),
    createdAt: Math.floor(Date.parse(order.created_at) / 1000),
    price: Number(order.current_total_price ?? order.total_price),
    discount: Number(
      order.current_total_discounts ?? order.total_discounts ?? 0,
    ),
    currency: order.currency,
    buyer: {
      firstName,
      lastName: buyer?.last_name || order.customer?.last_name || '',
      phone: buyer?.phone || order.phone || order.customer?.phone || '',
      email: order.email || order.customer?.email || '',
    },
    address: {
      line1: shipping?.address1 ?? '',
      city: shipping?.city ?? '',
      deliveryCost,
      detail: [
        shipping?.address2,
        shipping?.zip,
        shipping?.province,
        shipping?.country,
      ]
        .filter(Boolean)
        .join(', '),
    },
    paid,
    cashOnDelivery,
    comment: order.note ?? '',
    items: lines.map((item) => {
      const sku = skuKey(item.sku ?? '');
      const localProductId = productIds.get(sku);
      if (!localProductId) {
        throw new OrderBlocked(
          sku
            ? `No unique active Navkolo match for SKU ${sku}.`
            : 'A Shopify line item is missing its SKU.',
        );
      }

      const quantity = item.current_quantity ?? item.quantity;

      return {
        id: item.id,
        name: item.title,
        product_id: item.variant_id ?? null,
        local_product_id: Number(localProductId),
        sku,
        quantity,
        price: Number(item.price),
        total: asAmount(moneyUnits(item.price) * BigInt(quantity)),
        is_paid: paid,
      };
    }),
  };
}

export type NavkoloOrder = ReturnType<typeof toNavOrder>;

export function orderFields(order: NavkoloOrder) {
  return {
    order_id: order.id,
    price: order.price,
    discount: order.discount,
    currency: order.currency,
    first_name: order.buyer.firstName,
    last_name: order.buyer.lastName,
    phone: order.buyer.phone,
    email: order.buyer.email,
    address_2: order.address.detail,
  };
}

export function orderAddress({ address }: NavkoloOrder) {
  return {
    address_1: address.line1,
    city: address.city,
    delivery_cost: address.deliveryCost,
  };
}
