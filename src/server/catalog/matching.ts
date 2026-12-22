import { and, eq, inArray, ne } from 'drizzle-orm';
import { skuKey } from '../../domain/catalog';
import { db, type Transaction } from '../db';
import { catalog, links, navItems } from '../schema';
import { batches, lockCatalog } from './persistence';

function indexSku(map: Map<string, Set<string>>, key: string, id: string) {
  if (!key) {
    return;
  }

  const list = map.get(key) ?? new Set<string>();
  list.add(id);
  map.set(key, list);
}

export async function matchVariants(tx: Transaction) {
  const variants = await tx
    .select({ id: catalog.id, sku: catalog.sku })
    .from(catalog)
    .where(eq(catalog.active, true));
  const items = await tx
    .select({ id: navItems.id, skus: navItems.skus })
    .from(navItems)
    .where(eq(navItems.active, true));
  const current = await tx.select().from(links);
  const promBySku = new Map<string, Set<string>>();
  const navBySku = new Map<string, Set<string>>();
  for (const variant of variants) {
    indexSku(promBySku, skuKey(variant.sku), variant.id);
  }

  for (const item of items) {
    for (const sku of item.skus) {
      indexSku(navBySku, sku, item.id);
    }
  }

  const assignedVariants = new Set(current.map((link) => link.variantId));
  const assignedItems = new Set(current.map((link) => link.itemId));
  const candidates = new Map<string, string[]>();
  for (const variant of variants) {
    if (assignedVariants.has(variant.id)) {
      continue;
    }

    const sku = skuKey(variant.sku);
    const itemsForSku = navBySku.get(sku);
    if (promBySku.get(sku)?.size !== 1 || itemsForSku?.size !== 1) {
      continue;
    }

    const [item] = itemsForSku;
    if (!item || assignedItems.has(item)) {
      continue;
    }

    candidates.set(item, [...(candidates.get(item) ?? []), variant.id]);
  }

  const unique = [...candidates].flatMap(([itemId, matches]) => {
    const [variantId] = matches;

    return variantId && matches.length === 1
      ? [{ itemId, variantId, manual: false }]
      : [];
  });
  for (const batch of batches(unique)) {
    await tx.insert(links).values(batch).onConflictDoNothing();
  }
}

export async function linkedItemsForSkus(skus: string[]) {
  const keys = [...new Set(skus.map(skuKey).filter(Boolean))];
  if (!keys.length) {
    return new Map<string, string>();
  }

  const results = await db()
    .select({ sku: catalog.sku, itemId: navItems.id })
    .from(catalog)
    .leftJoin(links, eq(links.variantId, catalog.id))
    .leftJoin(
      navItems,
      and(eq(navItems.id, links.itemId), eq(navItems.active, true)),
    )
    .where(and(eq(catalog.active, true), inArray(catalog.sku, keys)));
  const counts = new Map<string, number>();
  for (const result of results) {
    counts.set(result.sku, (counts.get(result.sku) ?? 0) + 1);
  }

  return new Map(
    results.flatMap(({ sku, itemId }) =>
      itemId && counts.get(sku) === 1 ? [[sku, itemId] as const] : [],
    ),
  );
}

export async function updateVariantLink(variantId: string, itemId: string) {
  return db().transaction(async (tx) => {
    await lockCatalog(tx);
    const [variant] = await tx
      .select({ id: catalog.id })
      .from(catalog)
      .where(and(eq(catalog.id, variantId), eq(catalog.active, true)));
    if (!variant) {
      return 'That Prom variant is no longer active.';
    }

    if (!itemId) {
      await tx.delete(links).where(eq(links.variantId, variantId));

      return;
    }

    const [item] = await tx
      .select()
      .from(navItems)
      .where(and(eq(navItems.id, itemId), eq(navItems.active, true)));
    if (!item) {
      return 'That Navkolo item is no longer available.';
    }

    const [existing] = await tx
      .select()
      .from(links)
      .where(and(eq(links.itemId, itemId), ne(links.variantId, variantId)));
    if (existing) {
      return 'That Navkolo item is already linked to another Prom variant.';
    }

    await tx
      .insert(links)
      .values({ variantId, itemId, manual: true })
      .onConflictDoUpdate({
        target: links.variantId,
        set: { itemId, manual: true },
      });
  });
}
