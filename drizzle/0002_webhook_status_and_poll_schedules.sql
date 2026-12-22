CREATE TABLE "poll_schedules" (
	"importer" "importer" PRIMARY KEY NOT NULL,
	"cron" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shopify_receipts" ADD COLUMN "topic" text;--> statement-breakpoint
CREATE INDEX "shopify_receipts_topic_idx" ON "shopify_receipts" USING btree ("shop","topic","received_at" DESC NULLS LAST);