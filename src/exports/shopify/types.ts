import type { ExportProfileSettings } from '../../domain/catalog';
import type { CatalogVariant } from '../../server/schema';

export interface StockObservation {
  variantId: string;
  warehouseId: string;
  available: string;
  observedAt: Date;
}

export interface ShopifyExportInput {
  variants: CatalogVariant[];
  inventory: StockObservation[];
  settings: ExportProfileSettings;
  oldestStock: Date;
}

export interface ShopifyVariant {
  id: string;
  sku: string;
  handle: string;
  title: string;
  optionName: string;
  optionValue: string;
}

export type ExportIssue = [
  variantId: string,
  sku: string,
  issue: string,
  details: string,
];

export function recordIssue(
  issues: ExportIssue[],
  item: Pick<ShopifyVariant, 'id' | 'sku'>,
  issue: string,
  details: string,
) {
  issues.push([item.id, item.sku, issue, details]);
}
