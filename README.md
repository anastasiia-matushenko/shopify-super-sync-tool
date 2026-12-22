# Sync Console

An internal Next.js application and PostgreSQL-backed worker. Prom owns product information, Navkolo owns available inventory, and Shopify supplies orders. The admin panel opens from Shopify Admin at its own URL. See the [production deployment guide](DEPLOYMENT.md) for hosting, migrating the database and releasing the Shopify app configuration.

## Run locally

Requires Node.js 22.22+, pnpm, and a PostgreSQL database. The Compose file provides a local PostgreSQL 17 instance. An existing PostgreSQL server works too when `DATABASE_URL` points to it.

```sh
pnpm install --frozen-lockfile
pnpm setup:local
docker compose up -d --wait postgres
pnpm db:migrate
pnpm dev
```

Run `pnpm worker` in a second terminal. Open `http://localhost:3000` and sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD` from `.env.local`. The panel, test suite, and database run without a Shopify install or live provider credentials.

`pnpm setup:local` generates the admin password and credential encryption key when it creates `.env.local`. Keep `CREDENTIALS_ENCRYPTION_KEY` available to both processes and back it up separately from the database. Use HTTPS for a remotely accessible console. Each database is intended for one Prom account, one Navkolo account, and one Shopify store. Use the same accounts when rotating credentials.

## Connect providers

1. In **Connections**, paste the Prom API token and Navkolo API key. The panel encrypts credentials before storage and displays their configuration status. Environment variables in `.env.example` provide fallback values for unattended setup. For a Navkolo V2 key, grant `products:read` and `warehouses:read` for stock sync, plus `orders:read` and `orders:write` for order forwarding.
2. In **Overview**, run the Prom product and Navkolo stock imports. The worker polls both connections automatically. Prom uses a full import initially and at least weekly, with overlapping change windows in between. Navkolo stock uses complete snapshots and the available quantity after reservations (`in_stock` on V2 and `instock` on V1). Correct missing or ambiguous SKU links in **Catalog**. The first auto-match requires one item on each side. The chosen link persists by source IDs.
3. In **Exports**, create a Shopify CSV profile. Set the store's currency, choose product groups if needed, and check warehouses to include. Enter the exact Shopify location name for each checked warehouse. Multiple warehouses assigned to the same location are summed. The export produces a product CSV, an available-inventory CSV when warehouses are selected, and an issue report. Import products before inventory. Product rows are created as drafts. This also applies if you choose to overwrite matching handles. Prom variation titles and IDs are persisted, and Shopify's `Variant` option uses SKUs because Prom's product feed does not document option names. Review omissions and warnings in the report before importing.
4. Install the Shopify app with the order subscriptions described below. Save the store’s `myshopify.com` domain and the app’s client secret in **Connections** so Sync Console can verify deliveries. For COD recognition, set `SHOPIFY_COD_GATEWAYS` to the exact store payment names if the defaults differ. A single recognized COD gateway is eligible at placement. Prepaid orders require payment.
5. Enable Navkolo order forwarding in **Connections** after successfully reading stock. For V2, choose the order reservation warehouse in Connections. The worker uses the only available warehouse automatically when there is exactly one. V1 uses the reservation warehouse from the Navkolo API integration. The worker sends item IDs from catalog links. It looks up each Shopify ID in Navkolo before posting and records the returned Navkolo ID. It releases stored buyer payloads after successful delivery. **Orders** shows blocked deliveries, changes in cancellation status, and retry actions.

The Webhook handler acknowledges only persisted events and deduplicates delivery IDs. Post-payment and order-creation deliveries can arrive in either order. The worker uses one instance per database, recovers in-progress operations on restart, and retries transient failures. Shopify cancellation blocks pending forwarding and is visible in the order list after delivery. This MVP creates Navkolo orders and surfaces later cancellation in the console for follow-up.

To test the app with local fixtures, `pnpm test` covers webhook signatures, the prepaid/COD decision, order payloads, and Shopify CSV behavior. A live Shopify webhook requires an HTTPS tunnel or deployed endpoint. Keep forwarding paused while confirming live payloads and SKU coverage.

## Shopify catalog sync

The direct sync uses Shopify Admin GraphQL 2026-07. Install the Dev Dashboard app in a development store in the same Shopify organization. Grant `write_products`, `write_inventory`, `read_locations`, and `write_online_store_navigation`. Save the store domain and app client secret in **Connections**. The app exchanges its credentials for an Admin API token on the server.

1. Create an export profile with the Shopify store currency and map the Navkolo warehouses to the exact Shopify location names.
2. Open **Connections → Manage Shopify catalog sync**. Save the Shopify app client ID, export profile and a Prom branch. The branch controls the direct sync scope. The profile's Prom group checkboxes apply to CSV downloads. Preview the saved settings to validate the Shopify connection, store, currency and locations before confirming a write.
3. Choose **Product visibility**. **Manage in Shopify** keeps existing status and starts new products as drafts. **Keep as drafts** sets managed products in scope to Draft. **Follow Prom visibility** uses Prom's display status and publishes public products and their managed collections on the chosen sales channel. Add `read_publications` and `write_publications` before using a channel. Groups with hidden variants stay in Draft. Verify status, collections, **Prom Catalog · Sync Console** navigation and stock in Shopify Admin.
4. Enable scheduled sync for the reviewed scope. The default cadence is every fifteen minutes and can be changed in **Connections → Polling schedules**. To expand the scope, save the new branch and review another preview.

The sync keeps its Shopify IDs by Prom source ID, updates managed products, and preserves merchant tags. Missing or stale Navkolo observations are skipped. The CSV export is also available.

## Prom YML characteristics

Generate a YML export in Prom and paste its link in **Connections → Prom YML characteristics**. Prom hosts are accepted by default. To use a custom storefront domain, add its exact hostname to the comma-separated `PROM_YML_STOREFRONT_HOSTS` setting and restart the app and worker.

Open **Map characteristics** and refresh the discovered fields. Choose a Prom source and an existing Shopify product metafield or the built-in Vendor field. You can also create a typed Shopify definition there. Each destination has one saved mapping, so saving another mapping to that destination replaces the original. Removing a mapping stops future updates to that destination.

Use **Test a SKU** to compare raw Prom values with the projected Shopify values and update a single linked product. Automatic sync refreshes the scoped feed every six hours by default and sends only saved mappings to Shopify products already linked by the catalog sync. The schedule can be changed under **Connections → Polling schedules**. Each product uses its own Prom offer.

## Shopify app webhooks

1. In `shopify.app.toml`, set `client_id` to the public client ID of your app from the Shopify Dev Dashboard. Set `application_url` to the console’s public HTTPS origin. A reachable HTTPS tunnel works for local testing.
2. Release the app configuration with `shopify app deploy` and install the app on your store. The config subscribes to order creation, payment, and cancellation through `/api/shopify/webhooks`. Grant protected customer data access for the buyer details sent to Navkolo. The app config uses `read_orders` and opens the console on its own URL.
3. Check Shopify’s webhook logs and **Connections** after a test order. Connections reports the last accepted, signature-verified event for each topic. You can see the released subscriptions under **Versions** in the Shopify Dev Dashboard.

## Polling and stock freshness

In **Connections**, enter a five-field cron expression for Prom products or Navkolo stock. The default expressions are `*/30 * * * *` for Prom and `*/5 * * * *` for Navkolo. Schedules use `APP_TIME_ZONE`, which defaults to `Europe/Tallinn`. The first import is queued once credentials are available. Later runs follow the schedule. The worker coalesces missed slots into one run. Clear a saved expression to return to the default. Existing `PROM_POLL_MINUTES` and `NAVKOLO_POLL_MINUTES` settings are used as fallback intervals for deployments that set them.

`STOCK_MAX_AGE_MINUTES` defaults to 20 minutes. It determines how long a Navkolo stock observation can be used in a Shopify inventory export. If any selected warehouse has stale or missing stock for a variant, the service omits that variant’s inventory row and records the reason in the export report. Product information still exports. Set the polling schedule with enough time for stock syncs to complete within this window.

## Development

`pnpm lint:fix` applies the repository’s ESLint fixes, including block braces and blank lines before returns. Run `pnpm format` for Prettier formatting.

```sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
```

The web process uses `pnpm start` in production and the worker uses `pnpm worker`. Generate migration files with `pnpm db:generate` after schema changes. The worker reads Prom's public API and supports Navkolo V2 (`/bapi-v2`) and legacy V1 (`/bapi`). Keys beginning with the V2 `hp_<env>_` prefix select V2 automatically. Set `NAVKOLO_API_VERSION` to `v2` or `v1` for an explicit override. `NAVKOLO_RESERVATION_WAREHOUSE_ID` can provide the V2 warehouse when it is managed outside the panel. Import progress is tracked per resource, so additional Prom importers can reuse the connection and job infrastructure with their own schemas and cursors. Code-defined export formats are registered in `src/server/exports.ts`.

Provider references are the [Prom public API](https://public-api.docs.prom.ua/), [Navkolo V2 documentation](https://api-doc.h-profit.com/v2/) and [Navkolo V1 documentation](https://api-doc.h-profit.com/api_documentation/), and [Shopify webhook documentation](https://shopify.dev/docs/api/webhooks/latest).
