import {
  and,
  asc,
  count,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { getNavkoloCatalogSettings } from '@/server/catalog/navkolo-settings';
import { env } from '@/server/config';
import { db } from '@/server/db';
import { catalog, links, navItems, stock, warehouses } from '@/server/schema';

export async function listVariants({
  search,
  unmatched,
  page,
  limit,
}: {
  search: string;
  unmatched: boolean;
  page: number;
  limit: number;
}) {
  const database = db();
  const matched = and(eq(navItems.id, links.itemId), eq(navItems.active, true));
  const criteria = and(
    eq(catalog.active, true),
    search
      ? or(
          ilike(catalog.name, `%${search}%`),
          ilike(catalog.sku, `%${search}%`),
        )
      : undefined,
    unmatched ? isNull(navItems.id) : undefined,
  );
  const stockMaxAge = env().STOCK_MAX_AGE_MINUTES;
  const { warehouseIds } = await getNavkoloCatalogSettings(database);
  const availableStock = database
    .select({ amount: sql`sum(${stock.available})` })
    .from(stock)
    .innerJoin(
      warehouses,
      and(eq(warehouses.id, stock.warehouseId), eq(warehouses.active, true)),
    )
    .where(
      and(
        eq(stock.itemId, navItems.id),
        gte(
          stock.observedAt,
          sql`now() - (${stockMaxAge} * interval '1 minute')`,
        ),
        warehouseIds.length
          ? inArray(stock.warehouseId, warehouseIds)
          : undefined,
      ),
    );
  const [rows, [total]] = await Promise.all([
    database
      .select({
        id: catalog.id,
        sku: catalog.sku,
        title: catalog.name,
        group: catalog.promGroup,
        category: catalog.category,
        match: navItems.name,
        matchedManually: links.manual,
        available: sql<string | null>`(${availableStock})`,
      })
      .from(catalog)
      .leftJoin(links, eq(links.variantId, catalog.id))
      .leftJoin(navItems, matched)
      .where(criteria)
      .orderBy(asc(catalog.name), asc(catalog.id))
      .offset((page - 1) * limit)
      .limit(limit),
    database
      .select({ count: count() })
      .from(catalog)
      .leftJoin(links, eq(links.variantId, catalog.id))
      .leftJoin(navItems, matched)
      .where(criteria),
  ]);

  return { rows, total: total?.count ?? 0 };
}
