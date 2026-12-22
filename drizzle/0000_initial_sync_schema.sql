CREATE TYPE "public"."importer" AS ENUM('prom-products', 'navkolo-stock');--> statement-breakpoint
CREATE TABLE "catalog_variants" (
	"prom_variant_id" text PRIMARY KEY NOT NULL,
	"prom_base_id" text,
	"prom_variation_group_id" text,
	"is_variation" boolean NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"names" jsonb NOT NULL,
	"description" text NOT NULL,
	"descriptions" jsonb NOT NULL,
	"price" numeric,
	"currency" text NOT NULL,
	"source_status" text NOT NULL,
	"category" text NOT NULL,
	"category_id" text,
	"prom_group" text NOT NULL,
	"prom_group_id" text,
	"images" jsonb NOT NULL,
	"requires_shipping" boolean NOT NULL,
	"active" boolean NOT NULL,
	"last_seen" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "export_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"product_csv" text NOT NULL,
	"inventory_csv" text,
	"report_csv" text NOT NULL,
	"product_count" integer NOT NULL,
	"inventory_count" integer NOT NULL,
	"issue_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "variant_links" (
	"variant_id" text PRIMARY KEY NOT NULL,
	"item_id" text NOT NULL,
	"manual" boolean NOT NULL,
	CONSTRAINT "variant_links_item_id_unique" UNIQUE("item_id")
);
--> statement-breakpoint
CREATE TABLE "navkolo_items" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"skus" jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopify_orders" (
	"shop" text NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"payload" jsonb,
	"payload_at" timestamp with time zone NOT NULL,
	"placed_at" timestamp with time zone NOT NULL,
	"paid" boolean NOT NULL,
	"cash_on_delivery" boolean NOT NULL,
	"cancelled" boolean NOT NULL,
	"status" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"nav_order_id" text,
	"eligible_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shopify_orders_shop_id_pk" PRIMARY KEY("shop","id")
);
--> statement-breakpoint
CREATE TABLE "export_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"format" text DEFAULT 'shopify-v1' NOT NULL,
	"settings" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopify_receipts" (
	"shop" text NOT NULL,
	"delivery_id" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shopify_receipts_shop_delivery_id_pk" PRIMARY KEY("shop","delivery_id")
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"importer" "importer" NOT NULL,
	"full" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"eligible_at" timestamp with time zone DEFAULT now() NOT NULL,
	"count" integer,
	"error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "warehouse_stock" (
	"item_id" text NOT NULL,
	"warehouse_id" text NOT NULL,
	"available" numeric NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "warehouse_stock_item_id_warehouse_id_pk" PRIMARY KEY("item_id","warehouse_id")
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"importer" "importer" PRIMARY KEY NOT NULL,
	"cursor" timestamp with time zone,
	"full_sync_at" timestamp with time zone,
	"synced_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "navkolo_warehouses" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "export_runs" ADD CONSTRAINT "export_runs_profile_id_export_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."export_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variant_links" ADD CONSTRAINT "variant_links_variant_id_catalog_variants_prom_variant_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."catalog_variants"("prom_variant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variant_links" ADD CONSTRAINT "variant_links_item_id_navkolo_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."navkolo_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_item_id_navkolo_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."navkolo_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_warehouse_id_navkolo_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."navkolo_warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_sku_idx" ON "catalog_variants" USING btree ("sku");--> statement-breakpoint
CREATE INDEX "orders_queue_idx" ON "shopify_orders" USING btree ("status","eligible_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_open_sync_per_importer" ON "sync_runs" USING btree ("importer") WHERE "sync_runs"."status" in ('queued', 'running');