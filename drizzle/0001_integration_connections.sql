CREATE TABLE "integration_connections" (
	"provider" text PRIMARY KEY NOT NULL,
	"secret_ciphertext" text,
	"shop_domain" text,
	"forward_orders" boolean,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
