ALTER TYPE "public"."importer" ADD VALUE 'prom-characteristics' BEFORE 'navkolo-stock';--> statement-breakpoint
ALTER TABLE "catalog_variants" ADD COLUMN "prom_characteristics" jsonb;--> statement-breakpoint
ALTER TABLE "integration_connections" ADD COLUMN "prom_yml_url_ciphertext" text;--> statement-breakpoint
ALTER TABLE "integration_connections" ADD COLUMN "prom_yml_automatic" boolean DEFAULT false NOT NULL;