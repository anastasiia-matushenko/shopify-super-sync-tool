import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, type Transaction } from '../db';
import {
  runs,
  shopifyCatalogResources,
  shopifyCatalogSettings,
} from '../schema';
import { fingerprint } from './fingerprint';

const settingsId = 'catalog';
type Settings = Omit<typeof shopifyCatalogSettings.$inferInsert, 'id'>;
export type ShopifySettings = typeof shopifyCatalogSettings.$inferSelect;
type Resource = typeof shopifyCatalogResources.$inferInsert;

export function catalogTarget(
  settings: Pick<
    ShopifySettings,
    | 'shop'
    | 'clientId'
    | 'profileId'
    | 'groupId'
    | 'visibility'
    | 'publicationId'
  >,
) {
  const { shop, clientId, profileId, groupId, visibility, publicationId } =
    settings;

  return fingerprint({
    shop,
    clientId,
    profileId,
    groupId,
    visibility,
    publicationId,
  });
}

export async function getShopifyCatalogSettings(
  database: ReturnType<typeof db> | Transaction = db(),
) {
  const [settings] = await database
    .select()
    .from(shopifyCatalogSettings)
    .where(eq(shopifyCatalogSettings.id, settingsId));

  return settings;
}

export async function saveShopifyCatalogSettings(settings: Settings) {
  return db().transaction(async (tx) => {
    await lockShopifyCatalog(tx);
    const active = await tx.query.runs.findFirst({
      where: and(
        eq(runs.importer, 'shopify-catalog'),
        inArray(runs.status, ['queued', 'running']),
      ),
    });
    if (active) {
      return false;
    }

    await tx
      .insert(shopifyCatalogSettings)
      .values({ id: settingsId, ...settings })
      .onConflictDoUpdate({ target: shopifyCatalogSettings.id, set: settings });

    return true;
  });
}

export async function lockShopifyCatalog(tx: Transaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(75283036)`);
}

export function shopifyResources(shop: string, kind: Resource['kind']) {
  return db()
    .select()
    .from(shopifyCatalogResources)
    .where(
      and(
        eq(shopifyCatalogResources.shop, shop),
        eq(shopifyCatalogResources.kind, kind),
      ),
    );
}

export async function recordShopifyResource(resource: Resource) {
  const { remoteId, fingerprint, details } = resource;
  await db()
    .insert(shopifyCatalogResources)
    .values(resource)
    .onConflictDoUpdate({
      target: [
        shopifyCatalogResources.shop,
        shopifyCatalogResources.kind,
        shopifyCatalogResources.sourceId,
      ],
      set: { remoteId, fingerprint, details },
    });
}
