import { shopifyCsv } from '../exports/shopify';
import { db } from './db';
import { exportSnapshot } from './export-snapshot';
import { exports } from './schema';

export const exportFormats = {
  'shopify-v1': { title: 'Shopify CSV', generate: shopifyCsv },
};

export async function makeExport(profileId: string) {
  return db().transaction(
    async (tx) => {
      const snapshot = await exportSnapshot(tx, profileId);
      if (!snapshot) {
        return undefined;
      }

      const result = exportFormats[snapshot.profile.format].generate(snapshot);
      const [run] = await tx
        .insert(exports)
        .values({ profileId, ...result })
        .returning({ id: exports.id });

      return run;
    },
    { isolationLevel: 'repeatable read' },
  );
}
