import {
  eventFlags,
  type OrderTopic,
  type ShopifyOrder,
} from '../../integrations/shopify-order';
import { db } from '../db';
import { orders, receipts, type OrderRecord } from '../schema';
import { orderIdentity } from './queue';

export async function ingestOrder(
  shop: string,
  deliveryId: string,
  topic: OrderTopic,
  payload: ShopifyOrder,
  gateways: string[],
) {
  const flags = eventFlags(topic, payload, gateways);
  const payloadAt = new Date(payload.updated_at ?? payload.created_at);

  return db().transaction(async (tx) => {
    const [receipt] = await tx
      .insert(receipts)
      .values({ shop, deliveryId, topic })
      .onConflictDoNothing()
      .returning();
    if (!receipt) {
      return false;
    }

    await tx
      .insert(orders)
      .values({
        shop,
        id: payload.id,
        name: payload.name,
        payload: flags.cancelled ? null : payload,
        payloadAt,
        placedAt: new Date(payload.created_at),
        ...flags,
        status: nextWebhookStatus('awaiting_payment', flags),
      })
      .onConflictDoNothing();
    const [previous] = await tx
      .select()
      .from(orders)
      .where(orderIdentity(shop, payload.id))
      .for('update');
    if (!previous) {
      throw new Error('Shopify order could not be persisted.');
    }

    const paid = previous.paid || flags.paid;
    const cancelled = previous.cancelled || flags.cancelled;
    const newer = payloadAt >= previous.payloadAt;
    const cashOnDelivery =
      newer && payload.payment_gateway_names?.length
        ? flags.cashOnDelivery
        : previous.cashOnDelivery;
    const status = nextWebhookStatus(previous.status, {
      paid,
      cancelled,
      cashOnDelivery,
    });

    await tx
      .update(orders)
      .set({
        paid,
        cancelled,
        cashOnDelivery,
        status,
        updatedAt: new Date(),
        ...(newer && previous.status !== 'sent' && !cancelled
          ? { payload, payloadAt, name: payload.name }
          : {}),
        ...(status === 'cancelled' ? { payload: null } : {}),
      })
      .where(orderIdentity(shop, payload.id));

    return true;
  });
}

function nextWebhookStatus(
  status: OrderRecord['status'],
  { paid, cancelled, cashOnDelivery }: ReturnType<typeof eventFlags>,
): OrderRecord['status'] {
  if (status === 'sending' || status === 'sent' || status === 'cancelled') {
    return status;
  }

  if (cancelled) {
    return 'cancelled';
  }

  if (status === 'blocked') {
    return status;
  }

  return paid || cashOnDelivery ? 'queued' : 'awaiting_payment';
}
