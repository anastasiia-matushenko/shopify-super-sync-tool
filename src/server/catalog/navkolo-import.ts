import { and, eq, sql } from 'drizzle-orm';
import { skuKey } from '../../domain/catalog';
import { ProviderError } from '../../integrations/http';
import { db } from '../db';
import { navItems, runs, stock, warehouses } from '../schema';
import { matchVariants } from './matching';
import { navkoloCatalogClient } from './navkolo-client';
import { getNavkoloCatalogSettings } from './navkolo-settings';
import { batches, lockCatalog, saveImportState } from './persistence';

export async function importStock(runId: string) {
  const scope = await getNavkoloCatalogSettings();
  if (scope.paused) {
    throw new ProviderError('Navkolo stock imports are paused.', false);
  }

  const remote = await navkoloCatalogClient();
  const now = new Date();
  const [availableWarehouses, products] = await Promise.all([
    remote.warehouses(),
    remote.products(scope.categoryIds),
  ]);
  const knownWarehouses = new Set(
    availableWarehouses.map((warehouse) => warehouse.id),
  );
  const itemRows = products.map(({ id, name, sku, stock: levels }) => ({
    id,
    name,
    active: true,
    skus: [
      ...new Set(
        [sku, ...levels.map((level) => level.sku)].map(skuKey).filter(Boolean),
      ),
    ],
  }));
  const stockRows = new Map<string, typeof stock.$inferInsert>();
  for (const product of products) {
    for (const level of product.stock) {
      if (!knownWarehouses.has(level.warehouseId)) {
        continue;
      }

      const id = `${product.id}:${level.warehouseId}`;
      if (stockRows.has(id)) {
        throw new Error(
          'Navkolo reported multiple stock records for the same item and warehouse.',
        );
      }

      stockRows.set(id, {
        itemId: product.id,
        warehouseId: level.warehouseId,
        available: String(level.available),
        observedAt: now,
      });
    }
  }

  await db().transaction(async (tx) => {
    await lockCatalog(tx);
    const [activeRun] = await tx
      .select({ id: runs.id })
      .from(runs)
      .where(and(eq(runs.id, runId), eq(runs.status, 'running')));
    if (!activeRun) {
      return;
    }

    await tx
      .update(warehouses)
      .set({ active: false })
      .where(eq(warehouses.active, true));
    await tx
      .update(navItems)
      .set({ active: false })
      .where(eq(navItems.active, true));
    for (const batch of batches(availableWarehouses)) {
      await tx
        .insert(warehouses)
        .values(batch)
        .onConflictDoUpdate({
          target: warehouses.id,
          set: { name: sql`excluded.name`, active: true },
        });
    }

    for (const batch of batches(itemRows)) {
      await tx
        .insert(navItems)
        .values(batch)
        .onConflictDoUpdate({
          target: navItems.id,
          set: {
            name: sql`excluded.name`,
            skus: sql`excluded.skus`,
            active: true,
          },
        });
    }

    await tx.delete(stock);
    for (const batch of batches([...stockRows.values()])) {
      await tx.insert(stock).values(batch);
    }

    await matchVariants(tx);
    await saveImportState(tx, 'navkolo-stock', now, true);
  });

  return stockRows.size;
}
