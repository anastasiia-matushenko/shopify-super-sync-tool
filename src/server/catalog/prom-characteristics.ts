import { and, eq, sql } from 'drizzle-orm';
import { skuKey } from '../../domain/catalog';
import { discoverCharacteristicSources } from '../../domain/characteristic-mapping';
import type { PromCharacteristics } from '../../domain/prom-characteristics';
import { ProviderError } from '../../integrations/http';
import { readPromYml, type PromYmlOffer } from '../../integrations/prom-yml';
import { connectionSettings } from '../connections';
import { db, type Transaction } from '../db';
import { catalog, promCharacteristicSources } from '../schema';
import { batches, lockCatalog } from './persistence';

type Item = { id: string; sku: string };
export type CharacteristicsMatch = Item & {
  characteristics: PromCharacteristics;
};

export function matchPromOffers(items: Item[], offers: PromYmlOffer[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const bySku = new Map<string, Item[]>();
  for (const item of items) {
    const sku = skuKey(item.sku);
    if (sku) {
      const current = bySku.get(sku) ?? [];
      current.push(item);
      bySku.set(sku, current);
    }
  }

  const matches = new Map<string, CharacteristicsMatch>();
  const conflicts = new Set<string>();
  let unmatched = 0;
  for (const {
    sku: feedSku,
    offerId,
    productId,
    ...characteristics
  } of offers) {
    const sku = skuKey(feedSku);
    const candidates = bySku.get(sku);
    const idMatch = byId.get(offerId);
    const item = productId
      ? byId.get(productId)
      : idMatch && sku && sku === skuKey(idMatch.sku)
        ? idMatch
        : candidates?.length === 1
          ? candidates[0]
          : undefined;
    if (!item || (sku && skuKey(item.sku) !== sku)) {
      unmatched++;
      continue;
    }

    if (conflicts.has(item.id) || matches.has(item.id)) {
      matches.delete(item.id);
      conflicts.add(item.id);
      continue;
    }

    matches.set(item.id, { ...item, characteristics });
  }

  return { matches, unmatched, conflicts: conflicts.size };
}

async function catalogItems() {
  return db()
    .select({ id: catalog.id, sku: catalog.sku })
    .from(catalog)
    .where(eq(catalog.active, true));
}

async function loadOffers() {
  const settings = await connectionSettings();
  if (!settings.PROM_YML_FEED_URL) {
    throw new ProviderError(
      'Save a Prom YML export link in Connections.',
      false,
    );
  }

  return readPromYml(
    settings.PROM_YML_FEED_URL,
    settings.PROM_YML_STOREFRONT_HOSTS,
  );
}

async function saveSources(tx: Transaction, offers: PromYmlOffer[]) {
  const fields = discoverCharacteristicSources(offers);
  await tx.delete(promCharacteristicSources);
  for (const batch of batches(fields)) {
    await tx.insert(promCharacteristicSources).values(batch);
  }

  return fields.length;
}

export async function refreshPromCharacteristicSources() {
  const offers = await loadOffers();

  return db().transaction(async (tx) => {
    await lockCatalog(tx);

    return saveSources(tx, offers);
  });
}

export async function previewPromCharacteristics(sku: string) {
  const items = await catalogItems();
  const candidates = items.filter((item) => skuKey(item.sku) === skuKey(sku));
  const [product] = candidates;
  if (!product || candidates.length !== 1) {
    throw new ProviderError(
      'The SKU must identify exactly one active Prom product.',
      false,
    );
  }

  const { matches } = matchPromOffers(items, await loadOffers());
  const match = matches.get(product.id);
  if (!match) {
    throw new ProviderError(
      `The YML feed has no unambiguous offer for ${sku}.`,
      false,
    );
  }

  return match;
}

export async function savePromCharacteristics(match: CharacteristicsMatch) {
  await db().transaction(async (tx) => {
    await lockCatalog(tx);
    const [updated] = await tx
      .update(catalog)
      .set({ promCharacteristics: match.characteristics })
      .where(
        and(
          eq(catalog.id, match.id),
          eq(catalog.sku, match.sku),
          eq(catalog.active, true),
        ),
      )
      .returning({ id: catalog.id });
    if (!updated) {
      throw new ProviderError(
        'The Prom product changed. Preview the SKU again.',
        false,
      );
    }
  });
}

export async function importPromCharacteristics() {
  const offers = await loadOffers();

  return db().transaction(async (tx) => {
    await lockCatalog(tx);
    const items = await tx
      .select({ id: catalog.id, sku: catalog.sku })
      .from(catalog)
      .where(eq(catalog.active, true));
    const { matches, unmatched, conflicts } = matchPromOffers(items, offers);
    const rows = [...matches.values()];
    if (!rows.length) {
      throw new ProviderError(
        'No YML offers could be matched to the local Prom catalog.',
        false,
      );
    }

    // A feed missing all characteristics could be the wrong export.
    if (
      !rows.some(
        ({ characteristics }) =>
          characteristics.vendor ||
          characteristics.country ||
          characteristics.attributes.length,
      )
    ) {
      throw new ProviderError(
        'No matched YML offers contained product characteristics.',
        false,
      );
    }

    await saveSources(tx, offers);

    for (const batch of batches(rows)) {
      const values = sql.join(
        batch.map(
          ({ id, characteristics }) =>
            sql`(${id}::text, ${JSON.stringify(characteristics)}::jsonb)`,
        ),
        sql`, `,
      );
      await tx.execute(sql`
        update ${catalog} set prom_characteristics = feed.characteristics
        from (values ${values}) as feed(id, characteristics)
        where ${catalog.id} = feed.id
          and ${catalog.promCharacteristics} is distinct from feed.characteristics
      `);
    }

    return {
      count: matches.size,
      sourceIds: new Set(matches.keys()),
      note: `${unmatched} unmatched offers, ${conflicts} ambiguous products.`,
    };
  });
}
