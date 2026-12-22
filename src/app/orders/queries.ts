import { and, count, desc, eq } from 'drizzle-orm';
import { db } from '@/server/db';
import { orders, type OrderRecord } from '@/server/schema';

export async function listOrders({
  shop,
  selected,
  page,
  limit,
}: {
  shop: string;
  selected: OrderRecord['status'] | undefined;
  page: number;
  limit: number;
}) {
  const filter = and(
    eq(orders.shop, shop),
    selected ? eq(orders.status, selected) : undefined,
  );
  const database = db();
  const [rows, [total]] = await Promise.all([
    database
      .select({
        id: orders.id,
        name: orders.name,
        status: orders.status,
        paid: orders.paid,
        cashOnDelivery: orders.cashOnDelivery,
        cancelled: orders.cancelled,
        placedAt: orders.placedAt,
        error: orders.error,
        attempts: orders.attempts,
        navOrderId: orders.navOrderId,
      })
      .from(orders)
      .where(filter)
      .orderBy(desc(orders.placedAt), desc(orders.id))
      .limit(limit)
      .offset((page - 1) * limit),
    database.select({ count: count() }).from(orders).where(filter),
  ]);

  return { rows, total: total?.count ?? 0 };
}
