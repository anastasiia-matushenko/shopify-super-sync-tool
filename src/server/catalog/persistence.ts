import { sql } from 'drizzle-orm';
import type { Transaction } from '../db';
import { syncState, type Importer } from '../schema';

export function batches<T>(items: T[], size = 200) {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

export async function lockCatalog(tx: Transaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(75283034)`);
}

export async function saveImportState(
  tx: Transaction,
  importer: Importer,
  now: Date,
  full: boolean,
) {
  await tx
    .insert(syncState)
    .values({
      importer,
      cursor: now,
      syncedAt: now,
      fullSyncAt: full ? now : null,
    })
    .onConflictDoUpdate({
      target: syncState.importer,
      set: { cursor: now, syncedAt: now, ...(full ? { fullSyncAt: now } : {}) },
    });
}
