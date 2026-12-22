import { and, eq, inArray } from 'drizzle-orm';
import { getNavkoloCatalogSettings } from './catalog/navkolo-settings';
import { env } from './config';
import type { Transaction } from './db';
import {
  catalog,
  links,
  navItems,
  profiles,
  stock,
  warehouses,
} from './schema';

export async function exportSnapshot(tx: Transaction, profileId: string) {
  const [profile] = await tx
    .select()
    .from(profiles)
    .where(eq(profiles.id, profileId));
  if (!profile) {
    return undefined;
  }

  const variants = await tx
    .select()
    .from(catalog)
    .where(eq(catalog.active, true))
    .orderBy(catalog.id);
  const { warehouseIds } = await getNavkoloCatalogSettings(tx);
  const allowed = new Set(warehouseIds);
  const locations = profile.settings.locations.filter(
    ({ warehouseId }) => !allowed.size || allowed.has(warehouseId),
  );
  const inventory = locations.length
    ? await tx
        .select({
          variantId: links.variantId,
          warehouseId: stock.warehouseId,
          available: stock.available,
          observedAt: stock.observedAt,
        })
        .from(links)
        .innerJoin(
          navItems,
          and(eq(links.itemId, navItems.id), eq(navItems.active, true)),
        )
        .innerJoin(stock, eq(stock.itemId, navItems.id))
        .innerJoin(
          warehouses,
          and(
            eq(stock.warehouseId, warehouses.id),
            eq(warehouses.active, true),
          ),
        )
        .where(
          inArray(
            stock.warehouseId,
            locations.map(({ warehouseId }) => warehouseId),
          ),
        )
    : [];

  return {
    profile,
    variants,
    inventory,
    settings: { ...profile.settings, locations },
    oldestStock: new Date(Date.now() - env().STOCK_MAX_AGE_MINUTES * 60000),
  };
}
