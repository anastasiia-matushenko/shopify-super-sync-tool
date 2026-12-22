import { groupWarehouses } from '../../exports/shopify/inventory';
import type { ShopifyExportInput } from '../../exports/shopify/types';
import { ProviderError } from '../../integrations/http';
import type { GraphqlRequest } from '../../integrations/shopify-admin/client';
import { setAvailableStock } from '../../integrations/shopify-admin/inventory';
import { env } from '../config';
import { recordShopifyResource, shopifyResources } from './settings';

export function resolveStockLocations(
  mappings: ShopifyExportInput['settings']['locations'],
  locations: { id: string; name: string }[],
) {
  const grouped = groupWarehouses(mappings);

  return [...grouped].map(([name, warehouseIds]) => {
    const matches = locations.filter(
      (location) => location.name.toLowerCase() === name.toLowerCase(),
    );
    const [location] = matches;
    if (!location || matches.length !== 1) {
      throw new ProviderError(
        `Match Shopify location "${name}" in the export profile.`,
        false,
      );
    }

    return { ...location, warehouseIds };
  });
}

export async function makeStockWriter(
  request: GraphqlRequest,
  shop: string,
  runId: string,
  snapshot: ShopifyExportInput,
  locations: ReturnType<typeof resolveStockLocations>,
) {
  const inventory = new Map(
    snapshot.inventory.map((row) => [
      `${row.variantId}:${row.warehouseId}`,
      row,
    ]),
  );
  const previous = new Map(
    (await shopifyResources(shop, 'inventory')).map((row) => [
      row.sourceId,
      row,
    ]),
  );
  const maxAge = env().STOCK_MAX_AGE_MINUTES * 60000;

  return async (variants: { sourceId: string; inventoryItemId: string }[]) => {
    let updated = 0;
    let skipped = 0;
    for (const { sourceId, inventoryItemId } of variants) {
      for (const location of locations) {
        const oldest = Math.max(
          snapshot.oldestStock.getTime(),
          Date.now() - maxAge,
        );
        const observations = location.warehouseIds.map((id) =>
          inventory.get(`${sourceId}:${id}`),
        );
        if (
          observations.some((row) => !row || row.observedAt.getTime() < oldest)
        ) {
          skipped++;
          continue;
        }

        const total = observations.reduce(
          (sum, row) => sum + Number(row?.available),
          0,
        );
        const quantity = Math.max(0, Math.floor(total));
        if (!Number.isSafeInteger(quantity) || quantity > 2147483647) {
          skipped++;
          continue;
        }

        const key = `${sourceId}:${location.id}`;
        const last = previous.get(key);
        if (
          last?.remoteId === inventoryItemId &&
          last.fingerprint === String(quantity)
        ) {
          continue;
        }

        await setAvailableStock(
          request,
          inventoryItemId,
          location.id,
          quantity,
          `${runId}:${key}`,
        );
        await recordShopifyResource({
          shop,
          kind: 'inventory',
          sourceId: key,
          remoteId: inventoryItemId,
          fingerprint: String(quantity),
        });
        updated++;
      }
    }

    return { updated, skipped };
  };
}
