import { and, eq, inArray } from 'drizzle-orm';
import type { ExportProfileSettings } from '../domain/catalog';
import { isShopifyLocationName } from '../exports/shopify/inventory';
import { db } from './db';
import { profiles, warehouses } from './schema';

export class ExportProfileError extends Error {}

export async function persistExportProfile(
  id: string,
  name: string,
  settings: ExportProfileSettings,
) {
  const warehouseIds = settings.locations.map(({ warehouseId }) => warehouseId);
  if (warehouseIds.length) {
    const active = await db()
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(
        and(eq(warehouses.active, true), inArray(warehouses.id, warehouseIds)),
      );
    if (active.length !== warehouseIds.length) {
      throw new ExportProfileError(
        'A selected warehouse is no longer available. Reload the profile and try again.',
      );
    }
  }

  if (
    settings.locations.some(
      ({ shopifyLocation }) => !isShopifyLocationName(shopifyLocation),
    )
  ) {
    throw new ExportProfileError(
      'Enter a valid Shopify location name for each selected warehouse.',
    );
  }

  if (!id) {
    await db().insert(profiles).values({ name, settings });

    return;
  }

  const [updated] = await db()
    .update(profiles)
    .set({ name, settings, updatedAt: new Date() })
    .where(eq(profiles.id, id))
    .returning({ id: profiles.id });
  if (!updated) {
    throw new ExportProfileError('Export profile not found.');
  }
}
