import { stringify } from 'csv-stringify/sync';
import { prepareInventory } from './shopify/inventory';
import {
  groupVariants,
  prepareProduct,
  productColumns,
} from './shopify/products';
import type { ExportIssue, ShopifyExportInput } from './shopify/types';

const MAX_CSV_BYTES = 15_000_000;

export class ShopifyExportSizeError extends Error {
  constructor() {
    super('The Shopify CSV exceeds 15 MB. Export fewer Prom groups.');
  }
}

export function shopifyCsv({
  variants,
  inventory,
  settings,
  oldestStock,
}: ShopifyExportInput) {
  const products = [];
  const levels: (string | number)[][] = [];
  const issues: ExportIssue[] = [];
  const inventoryExport = prepareInventory(
    inventory,
    settings.locations,
    oldestStock,
  );
  const selectedGroups = new Set(settings.groupIds);
  for (const [handle, items] of groupVariants(variants)) {
    if (
      selectedGroups.size &&
      !items.some(
        ({ promGroupId }) => promGroupId && selectedGroups.has(promGroupId),
      )
    ) {
      continue;
    }

    const product = prepareProduct(handle, items, settings, issues);
    if (!product) {
      continue;
    }

    products.push(product);
    if (inventoryExport.enabled) {
      for (const variant of product.variants) {
        const row = inventoryExport.rowFor(variant, issues);
        if (row) {
          levels.push(row);
        }
      }
    }
  }

  const productCsv = stringify(
    products.flatMap(({ rows }) => rows),
    { columns: [...productColumns], header: true },
  );
  const inventoryCsv = inventoryExport.enabled
    ? stringify(levels, { columns: inventoryExport.columns, header: true })
    : null;
  if (
    Buffer.byteLength(productCsv) > MAX_CSV_BYTES ||
    (inventoryCsv && Buffer.byteLength(inventoryCsv) > MAX_CSV_BYTES)
  ) {
    throw new ShopifyExportSizeError();
  }

  return {
    productCsv,
    inventoryCsv,
    reportCsv: stringify(issues, {
      columns: ['Prom variant ID', 'SKU', 'Issue', 'Details'],
      header: true,
    }),
    productCount: products.length,
    inventoryCount: levels.length,
    issueCount: issues.length,
  };
}
