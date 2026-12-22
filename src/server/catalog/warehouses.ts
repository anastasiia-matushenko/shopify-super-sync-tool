import { and, asc, eq } from 'drizzle-orm';
import { OrderBlocked } from '../../domain/orders';
import { db } from '../db';
import { warehouses } from '../schema';

export function listActiveWarehouses() {
  return db()
    .select()
    .from(warehouses)
    .where(eq(warehouses.active, true))
    .orderBy(asc(warehouses.name));
}

export async function resolveReservationWarehouse(
  selected: string | undefined,
) {
  const active = eq(warehouses.active, true);
  const candidates = await db()
    .select({ id: warehouses.id })
    .from(warehouses)
    .where(selected ? and(active, eq(warehouses.id, selected)) : active)
    .limit(2);
  const [warehouse] = candidates;
  if (!warehouse || candidates.length !== 1) {
    throw new OrderBlocked(
      'Sync Navkolo stock and select a reservation warehouse in Connections.',
    );
  }

  return warehouse.id;
}
