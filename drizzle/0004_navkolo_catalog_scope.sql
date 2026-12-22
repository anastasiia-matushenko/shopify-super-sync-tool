CREATE TABLE "navkolo_catalog_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"category_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"paused" boolean DEFAULT false NOT NULL
);
