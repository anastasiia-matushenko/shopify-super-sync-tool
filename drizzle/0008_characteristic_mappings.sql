CREATE TABLE "shopify_characteristic_mappings" (
	"shop" text NOT NULL,
	"namespace" text NOT NULL,
	"key" text NOT NULL,
	"source_key" text NOT NULL,
	"source_label" text NOT NULL,
	"type" text NOT NULL,
	"default_unit" text,
	CONSTRAINT "shopify_characteristic_mappings_shop_namespace_key_pk" PRIMARY KEY("shop","namespace","key")
);
--> statement-breakpoint
CREATE TABLE "prom_characteristic_sources" (
	"key" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"examples" jsonb NOT NULL,
	"offer_count" integer NOT NULL
);
--> statement-breakpoint
INSERT INTO "shopify_characteristic_mappings" ("shop", "namespace", "key", "source_key", "source_label", "type")
SELECT DISTINCT resources.shop, legacy.namespace, legacy.key, legacy.source_key, legacy.source_label, 'single_line_text_field'
FROM "shopify_catalog_resources" AS resources
CROSS JOIN (VALUES
	('', 'vendor', 'vendor', 'Виробник'),
	('prom_sync', 'country_of_origin', 'country', 'Країна виробник'),
	('prom_sync', 'application_area', 'param:область застосування', 'Область застосування')
) AS legacy(namespace, key, source_key, source_label)
WHERE resources.kind = 'characteristics'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "shopify_characteristic_mappings" ("shop", "namespace", "key", "source_key", "source_label", "type")
SELECT DISTINCT resources.shop, 'prom_sync', 'net_weight', 'param:вага', 'Вага', 'weight'
FROM "shopify_catalog_resources" AS resources
WHERE resources.kind = 'characteristics'
ON CONFLICT DO NOTHING;
