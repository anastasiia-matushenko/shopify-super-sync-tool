ALTER TYPE "public"."importer" ADD VALUE 'shopify-catalog';--> statement-breakpoint
CREATE TABLE "shopify_catalog_resources" (
	"shop" text NOT NULL,
	"kind" text NOT NULL,
	"source_id" text NOT NULL,
	"remote_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"details" jsonb,
	CONSTRAINT "shopify_catalog_resources_shop_kind_source_id_pk" PRIMARY KEY("shop","kind","source_id")
);
--> statement-breakpoint
CREATE TABLE "shopify_catalog_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"shop" text NOT NULL,
	"client_id" text NOT NULL,
	"profile_id" uuid NOT NULL,
	"group_id" text,
	"scheduled" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalog_variants" ADD COLUMN "source_details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shopify_catalog_settings" ADD CONSTRAINT "shopify_catalog_settings_profile_id_export_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."export_profiles"("id") ON DELETE no action ON UPDATE no action;