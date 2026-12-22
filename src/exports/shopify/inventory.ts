import type { ExportProfileSettings } from '../../domain/catalog';
import {
  recordIssue,
  type ExportIssue,
  type ShopifyVariant,
  type StockObservation,
} from './types';

const identityColumns = [
  'Handle',
  'Title',
  'Option1 Name',
  'Option1 Value',
  'SKU',
];
const reservedColumns = new Set([
  ...identityColumns.map((column) => column.toLowerCase()),
  'location',
  'available',
  'on hand',
  'on hand (new)',
  'on hand (current)',
]);

export function isShopifyLocationName(name: string) {
  return (
    name.length > 0 &&
    name.length <= 120 &&
    !reservedColumns.has(name.toLowerCase())
  );
}

export function groupWarehouses(locations: ExportProfileSettings['locations']) {
  const byLocation = new Map<string, string[]>();
  const locationNames = new Map<string, string>();
  for (const { warehouseId, shopifyLocation } of locations) {
    const key = shopifyLocation.toLowerCase();
    const name = locationNames.get(key) ?? shopifyLocation;
    locationNames.set(key, name);
    byLocation.set(name, [...(byLocation.get(name) ?? []), warehouseId]);
  }

  return byLocation;
}

export function prepareInventory(
  observations: StockObservation[],
  locations: ExportProfileSettings['locations'],
  oldestStock: Date,
) {
  const byLocation = groupWarehouses(locations);
  const stock = new Map(
    observations.map((row) => [`${row.variantId}:${row.warehouseId}`, row]),
  );

  return {
    enabled: byLocation.size > 0,
    columns: [...identityColumns, ...byLocation.keys()],
    rowFor(variant: ShopifyVariant, issues: ExportIssue[]) {
      const amounts: number[] = [];
      const unknown: string[] = [];
      let fractional = false;
      for (const [location, ids] of byLocation) {
        const source = ids.map((id) => stock.get(`${variant.id}:${id}`));
        if (source.some((row) => !row || row.observedAt < oldestStock)) {
          unknown.push(location);
          continue;
        }

        const sum = source.reduce(
          (total, row) => total + Number(row?.available ?? 0),
          0,
        );
        if (!Number.isSafeInteger(Math.floor(sum))) {
          unknown.push(location);
          continue;
        }

        if (sum % 1 !== 0) {
          fractional = true;
        }

        amounts.push(Math.max(0, Math.floor(sum)));
      }

      if (unknown.length) {
        recordIssue(
          issues,
          variant,
          'Inventory skipped',
          `Missing, stale, or unsupported stock for ${unknown.join(', ')}.`,
        );

        return undefined;
      }

      if (fractional) {
        recordIssue(
          issues,
          variant,
          'Inventory rounded down',
          'Shopify requires whole units.',
        );
      }

      const { handle, title, optionName, optionValue, sku } = variant;

      return [handle, title, optionName, optionValue, sku, ...amounts];
    },
  };
}
