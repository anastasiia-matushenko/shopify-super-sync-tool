ALTER TABLE "shopify_catalog_settings" ADD COLUMN "visibility" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "shopify_catalog_settings" ADD COLUMN "publication_id" text;