import { and, eq, inArray } from 'drizzle-orm';
import { db, type Transaction } from '../db';
import {
  links,
  navItems,
  navkoloCatalogSettings,
  runs,
  stock,
  syncState,
} from '../schema';
import { lockCatalog } from './persistence';

const settingsId = 'catalog';
const importer = 'navkolo-stock';

export async function getNavkoloCatalogSettings(
  database: ReturnType<typeof db> | Transaction = db(),
) {
  const [settings] = await database
    .select({
      categoryIds: navkoloCatalogSettings.categoryIds,
      warehouseIds: navkoloCatalogSettings.warehouseIds,
      paused: navkoloCatalogSettings.paused,
    })
    .from(navkoloCatalogSettings)
    .where(eq(navkoloCatalogSettings.id, settingsId));

  return settings ?? { categoryIds: [], warehouseIds: [], paused: false };
}

export async function saveStockWarehouses(warehouseIds: string[]) {
  await db()
    .insert(navkoloCatalogSettings)
    .values({ id: settingsId, warehouseIds })
    .onConflictDoUpdate({
      target: navkoloCatalogSettings.id,
      set: { warehouseIds },
    });
}

async function cancelOpenImports(tx: Transaction, reason: string) {
  const now = new Date();
  await tx
    .update(runs)
    .set({
      status: 'cancelled',
      error: reason,
      finishedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(runs.importer, importer),
        inArray(runs.status, ['queued', 'running']),
      ),
    );
}

export async function queueNavkoloCatalogImport(categoryIds: string[]) {
  await db().transaction(async (tx) => {
    await lockCatalog(tx);
    await cancelOpenImports(
      tx,
      'Replaced by a catalog import with updated settings.',
    );
    const settings = { categoryIds, paused: false };
    await tx
      .insert(navkoloCatalogSettings)
      .values({ id: settingsId, ...settings })
      .onConflictDoUpdate({ target: navkoloCatalogSettings.id, set: settings });
    await tx.insert(runs).values({ importer, full: true });
  });
}

export async function clearLocalNavkoloCatalog(allowManualLinks: boolean) {
  return db().transaction(async (tx) => {
    await lockCatalog(tx);
    if (!allowManualLinks) {
      const [manualLink] = await tx
        .select({ id: links.variantId })
        .from(links)
        .where(eq(links.manual, true))
        .limit(1);
      if (manualLink) {
        return false;
      }
    }

    await cancelOpenImports(tx, 'Local Navkolo catalog cleared.');
    await tx
      .insert(navkoloCatalogSettings)
      .values({ id: settingsId, paused: true })
      .onConflictDoUpdate({
        target: navkoloCatalogSettings.id,
        set: { paused: true },
      });
    await tx.delete(links);
    await tx.delete(stock);
    await tx.delete(navItems);
    await tx.delete(syncState).where(eq(syncState.importer, importer));

    return true;
  });
}
