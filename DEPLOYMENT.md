# Deploy Sync Console

Sync Console runs on a Docker host with a public HTTPS domain. Shopify Admin opens it from **Apps → Sync Console**, where staff sign in with the Sync Console credentials. Shopify app releases configure the launch URL, permissions and order subscriptions. [Shopify CLI deployment guide](https://shopify.dev/docs/api/shopify-cli/app/app-deploy)

## 1. Prepare the host

1. Use a host with Docker Engine and the Docker Compose plugin. Point a DNS record, such as `sync.your-domain.com`, to the host. Open inbound TCP ports 80 and 443 for HTTPS.
2. Transfer the project source to the host. Keep `.env.local`, database backups and local build files out of the source transfer.
3. In the project directory on the host, create `.env.production` with these settings. Use the same long random hexadecimal value in both database settings. Use a separate strong password for the console.

   ```dotenv
   SYNC_DOMAIN=sync.your-domain.com
   POSTGRES_PASSWORD=replace_with_random_hex
   DATABASE_URL=postgres://sync_service:replace_with_random_hex@postgres:5432/sync_service
   ADMIN_USERNAME=admin
   ADMIN_PASSWORD=replace_with_console_password
   CREDENTIALS_ENCRYPTION_KEY=replace_with_existing_encryption_key
   PROM_YML_STOREFRONT_HOSTS=
   APP_TIME_ZONE=Europe/Tallinn
   NAVKOLO_FORWARD_ORDERS=false
   ```

   Run `chmod 600 .env.production`. When moving an existing database, copy its exact `CREDENTIALS_ENCRYPTION_KEY` through your secret manager. It decrypts the saved credentials and the Prom YML link. For a fresh database, generate a new key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` and enter the connections through the panel. Set `PROM_YML_STOREFRONT_HOSTS` to the exact hostname if your feed uses a custom domain.

## 2. Bring over the existing setup

Restore the existing database to retain linked Shopify products, the catalog branch, export profile, inventory and characteristics mappings, polling schedules and sync history. This also keeps local records of order deliveries for deduplication.

1. In the existing dashboard, pause Navkolo order forwarding in **Connections** and the Shopify catalog schedule in **Manage Shopify catalog sync** if either is enabled. Confirm active runs have finished, then stop the existing worker before taking the final backup.
2. Create and privately transfer the backup to the host. This command assumes the existing database was started with this project's local Compose file.

   ```sh
   umask 077
   docker compose exec -T postgres pg_dump -U sync_service -d sync_service \
     --no-owner --no-acl -Fc > sync-console.dump
   ```

3. On the host, start PostgreSQL and restore the backup into the empty database. For a fresh setup, skip the restore and continue to **Start the dashboard and worker**.

   ```sh
   docker compose --env-file .env.production -f compose.production.yaml up -d --wait postgres
   docker compose --env-file .env.production -f compose.production.yaml exec -T postgres \
     pg_restore -U sync_service -d sync_service --no-owner --no-acl --exit-on-error \
     < sync-console.dump
   ```

## 3. Start the dashboard and worker

```sh
docker compose --env-file .env.production -f compose.production.yaml up -d --build
docker compose --env-file .env.production -f compose.production.yaml ps -a
docker compose --env-file .env.production -f compose.production.yaml logs migrate web worker proxy
```

Look for `Database migrations applied.` and `Sync worker ready.`. Open the HTTPS domain and sign in. Check that your Shopify store, saved Prom branch and Navkolo warehouses appear in **Connections**. Keep the old worker stopped after this cutover so the hosted worker owns scheduled syncs.

## 4. Release the existing app in Shopify

1. Open your existing app in Shopify Dev Dashboard. Copy its public client ID into the `client_id` field of [`shopify.app.toml`](shopify.app.toml), and set `application_url` to the new HTTPS origin. The supplied configuration names the app **Sync Console** at release. Keep `embedded = false` for the standalone dashboard entry from Shopify Admin.
2. With the [Shopify CLI installed](https://shopify.dev/docs/api/shopify-cli) and access to the app's organization, run `shopify app deploy` in the project directory. Verify the app and store organization before confirming the release. The released version requests `read_publications` and `write_publications`, and subscribes to `orders/create`, `orders/paid`, and `orders/cancelled` at `/api/shopify/webhooks`. [Shopify app configuration reference](https://shopify.dev/docs/apps/build/cli-for-apps/app-configuration)
3. In Shopify Admin, go to **Settings → Apps**, find the app, and choose **⋯ → Open app**. Approve the updated permissions when prompted. Confirm the app opens at the hosted URL. Confirm protected customer data access for the order details Navkolo needs. [Shopify protected customer data requirements](https://shopify.dev/docs/apps/launch/protected-customer-data)

## 5. Verify the first catalog sync

1. Run Prom products and Navkolo stock in **Overview** and wait for both to finish.
2. In **Connections → Manage Shopify catalog sync**, select a small Prom branch. Choose **Follow Prom visibility** and **Online Store**. Save the settings, open **Preview saved sync**, verify the store and publishing channel, then queue one run.
3. Check a product from the branch in Shopify Admin. Verify its status, Online Store availability, collection membership, inventory at the mapped location and characteristics. A hidden Prom product should move to Draft. A grouped Shopify product stays in Draft while one of its Prom variants is hidden, since Shopify publication applies to the whole product.
4. Preview the generated **Prom Catalog · Sync Console** menu before assigning it to the storefront theme. Enable the Shopify catalog schedule once the first run looks right.
5. Before enabling Navkolo order forwarding, place test orders and check **Connections** for accepted webhook deliveries. Confirm a prepaid order becomes eligible when paid and a COD order becomes eligible at placement. Enable forwarding only after confirming SKU coverage and the Navkolo reservation warehouse.
