import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { db } from '@/server/db';
import { catalog, exports, profiles, warehouses } from '@/server/schema';

export async function getExportPageData() {
  const database = db();
  const [outputs, availableWarehouses, groupRows, history] = await Promise.all([
    database.select().from(profiles).orderBy(asc(profiles.name)),
    database
      .select()
      .from(warehouses)
      .where(eq(warehouses.active, true))
      .orderBy(asc(warehouses.name)),
    database
      .select({
        id: catalog.promGroupId,
        name: sql<string>`max(${catalog.promGroup})`,
      })
      .from(catalog)
      .where(and(eq(catalog.active, true), isNotNull(catalog.promGroupId)))
      .groupBy(catalog.promGroupId)
      .orderBy(sql`max(${catalog.promGroup})`),
    database
      .select({
        id: exports.id,
        name: profiles.name,
        createdAt: exports.createdAt,
        productCount: exports.productCount,
        inventoryCount: exports.inventoryCount,
        issueCount: exports.issueCount,
        hasInventory: sql<boolean>`${exports.inventoryCsv} is not null`,
      })
      .from(exports)
      .innerJoin(profiles, eq(exports.profileId, profiles.id))
      .orderBy(desc(exports.createdAt))
      .limit(30),
  ]);

  return { outputs, availableWarehouses, groupRows, history };
}
