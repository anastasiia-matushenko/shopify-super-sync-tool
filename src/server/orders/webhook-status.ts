import { and, eq, isNotNull, max } from 'drizzle-orm';
import { db } from '../db';
import { receipts } from '../schema';

export async function getOrderWebhookDeliveries(shop: string) {
  if (!shop) {
    return [];
  }

  return db()
    .select({ topic: receipts.topic, lastReceivedAt: max(receipts.receivedAt) })
    .from(receipts)
    .where(and(eq(receipts.shop, shop), isNotNull(receipts.topic)))
    .groupBy(receipts.topic);
}
