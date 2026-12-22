import { z } from 'zod';

export const externalId = z
  .union([z.number().int().positive(), z.string().regex(/^[1-9]\d*$/)])
  .transform(String);
const text = z
  .string()
  .nullish()
  .transform((value) => value?.trim() ?? '');
const localized = z.record(z.string(), z.string().nullish()).nullish();
const namedGroup = z.object({ id: externalId, name: text });

export const promProduct = z.object({
  id: externalId,
  external_id: text,
  name: z.string().trim().min(1),
  name_multilang: localized,
  description: text,
  description_multilang: localized,
  sku: text,
  keywords: text,
  measure_unit: text,
  minimum_order_quantity: z.union([z.number(), z.string()]).nullish(),
  price: z.number().nonnegative().nullish(),
  currency: text,
  group: namedGroup.nullish(),
  category: z.object({ id: externalId, caption: text }).nullish(),
  status: z.string(),
  selling_type: text,
  main_image: text,
  images: z.array(z.object({ url: text })).nullish(),
  is_variation: z.boolean().nullish(),
  variation_base_id: externalId.nullish(),
  variation_group_id: externalId.nullish(),
});

export interface PromProductDetails {
  externalId?: string | undefined;
  keywords?: string | undefined;
  measureUnit?: string | undefined;
  minimumOrderQuantity?: string | undefined;
  sellingType?: string | undefined;
}

export function skuKey(sku: string) {
  return sku.trim().normalize('NFC');
}

export interface ExportProfileSettings {
  locale: 'uk' | 'ru';
  currency: string;
  groupIds: string[];
  locations: { warehouseId: string; shopifyLocation: string }[];
}
