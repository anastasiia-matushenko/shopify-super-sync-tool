import { and, count, desc, eq } from 'drizzle-orm';
import { getNavkoloCatalogSettings } from '@/server/catalog/navkolo-settings';
import { connectionOverview } from '@/server/connections';
import { db } from '@/server/db';
import {
  catalog,
  links,
  navItems,
  orders,
  runs,
  syncState,
  warehouses,
} from '@/server/schema';

export async function getOverview() {
  const database = db();
  const settings = await connectionOverview();
  const [
    [variantCount],
    [matchCount],
    [warehouseCount],
    [orderCount],
    [blockedCount],
    states,
    activity,
    navkoloCatalog,
  ] = await Promise.all([
    database
      .select({ total: count() })
      .from(catalog)
      .where(eq(catalog.active, true)),
    database
      .select({ total: count() })
      .from(links)
      .innerJoin(
        catalog,
        and(eq(catalog.id, links.variantId), eq(catalog.active, true)),
      )
      .innerJoin(
        navItems,
        and(eq(navItems.id, links.itemId), eq(navItems.active, true)),
      ),
    database
      .select({ total: count() })
      .from(warehouses)
      .where(eq(warehouses.active, true)),
    database
      .select({ total: count() })
      .from(orders)
      .where(eq(orders.shop, settings.shopDomain)),
    database
      .select({ total: count() })
      .from(orders)
      .where(
        and(eq(orders.shop, settings.shopDomain), eq(orders.status, 'blocked')),
      ),
    database.select().from(syncState),
    database.select().from(runs).orderBy(desc(runs.createdAt)).limit(12),
    getNavkoloCatalogSettings(),
  ]);

  return {
    counts: {
      variants: variantCount?.total ?? 0,
      matches: matchCount?.total ?? 0,
      warehouses: warehouseCount?.total ?? 0,
      orders: orderCount?.total ?? 0,
      blocked: blockedCount?.total ?? 0,
    },
    settings,
    states,
    activity,
    navkoloStockPaused: navkoloCatalog.paused,
  };
}
