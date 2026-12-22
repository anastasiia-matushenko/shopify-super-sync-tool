import { and, asc, eq, lte, sql } from 'drizzle-orm';
import { db } from '../db';
import { orders, type OrderRecord } from '../schema';

export const orderIdentity = (shop: string, id: string) =>
  and(eq(orders.shop, shop), eq(orders.id, id));

const canDispatch = () => sql`(${orders.paid} or ${orders.cashOnDelivery})`;

export async function retryOrder(shop: string, id: string) {
  return db()
    .update(orders)
    .set({
      status: 'queued',
      error: null,
      attempts: 0,
      eligibleAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        orderIdentity(shop, id),
        eq(orders.status, 'blocked'),
        eq(orders.cancelled, false),
        canDispatch(),
      ),
    )
    .returning({ id: orders.id });
}

export async function claimOrder(shop: string) {
  return db().transaction(async (tx) => {
    const [next] = await tx
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.shop, shop),
          eq(orders.status, 'queued'),
          eq(orders.cancelled, false),
          lte(orders.eligibleAt, new Date()),
          canDispatch(),
        ),
      )
      .orderBy(asc(orders.eligibleAt), asc(orders.createdAt))
      .limit(1)
      .for('update', { skipLocked: true });
    if (!next) {
      return undefined;
    }

    const [claimed] = await tx
      .update(orders)
      .set({
        status: 'sending',
        attempts: next.attempts + 1,
        startedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(orderIdentity(shop, next.id))
      .returning();

    return claimed;
  });
}

type OrderKey = Pick<OrderRecord, 'shop' | 'id'>;

export type DeliveryUpdate = Pick<OrderRecord, 'status'> &
  Partial<
    Pick<
      OrderRecord,
      'payload' | 'navOrderId' | 'sentAt' | 'error' | 'eligibleAt'
    >
  >;

export function getOrder({ shop, id }: OrderKey) {
  return db().query.orders.findFirst({ where: orderIdentity(shop, id) });
}

export async function isOrderCancelled({ shop, id }: OrderKey) {
  const [order] = await db()
    .select({ cancelled: orders.cancelled })
    .from(orders)
    .where(orderIdentity(shop, id));

  return order?.cancelled ?? false;
}

export async function finishOrder(order: OrderKey, update: DeliveryUpdate) {
  await db()
    .update(orders)
    .set({ ...update, updatedAt: new Date() })
    .where(
      and(orderIdentity(order.shop, order.id), eq(orders.status, 'sending')),
    );
}
