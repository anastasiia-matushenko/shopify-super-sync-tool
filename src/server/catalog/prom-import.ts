import { eq, sql } from 'drizzle-orm';
import { readPromCatalog } from '../../integrations/prom';
import { connectionSettings } from '../connections';
import { db } from '../db';
import { catalog, syncState } from '../schema';
import { matchVariants } from './matching';
import { batches, lockCatalog, saveImportState } from './persistence';

const FULL_IMPORT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const CHANGE_WINDOW_OVERLAP_MS = 60 * 1000;

export async function importProm(fullRequested: boolean) {
  const settings = await connectionSettings();
  if (!settings.PROM_API_TOKEN) {
    throw new Error('Set PROM_API_TOKEN to import the Prom catalog.');
  }

  const [state] = await db()
    .select()
    .from(syncState)
    .where(eq(syncState.importer, 'prom-products'));
  const now = new Date();
  const full =
    fullRequested ||
    !state?.fullSyncAt ||
    now.getTime() - state.fullSyncAt.getTime() >= FULL_IMPORT_INTERVAL_MS;
  const since =
    !full && state?.cursor
      ? new Date(state.cursor.getTime() - CHANGE_WINDOW_OVERLAP_MS)
      : null;
  const variants = await readPromCatalog(
    settings.PROM_API_BASE_URL,
    settings.PROM_API_TOKEN,
    settings.PROM_LOCALE,
    since,
    now,
  );
  await db().transaction(async (tx) => {
    await lockCatalog(tx);
    if (full) {
      await tx
        .update(catalog)
        .set({ active: false })
        .where(eq(catalog.active, true));
    }

    for (const batch of batches(variants)) {
      await tx
        .insert(catalog)
        .values(batch)
        .onConflictDoUpdate({
          target: catalog.id,
          set: {
            baseId: sql`excluded.prom_base_id`,
            groupId: sql`excluded.prom_variation_group_id`,
            isVariation: sql`excluded.is_variation`,
            sku: sql`excluded.sku`,
            name: sql`excluded.name`,
            names: sql`excluded.names`,
            description: sql`excluded.description`,
            descriptions: sql`excluded.descriptions`,
            price: sql`excluded.price`,
            currency: sql`excluded.currency`,
            status: sql`excluded.source_status`,
            category: sql`excluded.category`,
            categoryId: sql`excluded.category_id`,
            promGroup: sql`excluded.prom_group`,
            promGroupId: sql`excluded.prom_group_id`,
            images: sql`excluded.images`,
            sourceDetails: sql`excluded.source_details`,
            requiresShipping: sql`excluded.requires_shipping`,
            active: sql`excluded.active`,
            lastSeen: now,
          },
        });
    }

    await matchVariants(tx);
    await saveImportState(tx, 'prom-products', now, full);
  });

  return variants.length;
}
