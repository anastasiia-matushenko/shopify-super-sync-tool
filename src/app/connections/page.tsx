import Link from 'next/link';
import { Select } from '@/components/select';
import { listActiveWarehouses } from '@/server/catalog/warehouses';
import { Header, Notice, Section, Status, type Search } from '@/components/ui';
import { env } from '@/server/config';
import { connectionOverview } from '@/server/connections';
import { getOrderWebhookDeliveries } from '@/server/orders/webhook-status';
import { getPollingSchedules } from '@/server/polling';
import { saveConnectionAction } from './actions';
import { PollingSchedules } from './polling-schedules';
import { PromYmlSettings } from './prom-yml-settings';
import { WebhookStatus } from './webhook-status';

export const metadata = { title: 'Connections' };

export default async function Connections({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const config = env();
  const [settings, query, schedules, warehouses] = await Promise.all([
    connectionOverview(),
    searchParams,
    getPollingSchedules(config),
    listActiveWarehouses(),
  ]);
  const deliveries = await getOrderWebhookDeliveries(settings.shopDomain);
  const entries = [
    { id: 'prom', name: 'Prom.ua', field: 'API token', source: settings.prom },
    {
      id: 'navkolo',
      name: 'Navkolo',
      field: 'API key',
      source: settings.navkolo,
    },
    {
      id: 'shopify',
      name: 'Shopify',
      field: 'Webhook signing secret',
      source: settings.shopify,
    },
  ] as const;

  return (
    <>
      <Header
        title="Connections"
        description="Configure the credentials used for catalog imports, stock reads, and order webhooks."
      />
      <Notice query={query} />
      {!settings.canStoreKeys && (
        <div className="notice notice-error" role="status">
          Set <code>CREDENTIALS_ENCRYPTION_KEY</code> on the app and worker
          before storing keys in the panel.
        </div>
      )}
      {entries.map((entry) => (
        <Section
          key={entry.id}
          title={entry.name}
          actions={
            <Status tone={entry.source === 'Missing' ? 'muted' : 'good'}>
              {entry.source}
            </Status>
          }
        >
          <form
            key={settings.revisions[entry.id]}
            className="panel-body stack"
            action={saveConnectionAction}
          >
            <input type="hidden" name="provider" value={entry.id} />
            <label className="input-label">
              {entry.field}
              <input
                className="input max-w-lg"
                type="password"
                name="key"
                maxLength={2048}
                disabled={!settings.canStoreKeys}
                autoComplete="new-password"
                placeholder={
                  entry.source === 'Missing'
                    ? `Enter ${entry.field.toLowerCase()}`
                    : 'Enter a replacement to update'
                }
              />
            </label>
            {entry.source === 'Stored' && (
              <label className="check">
                <input type="checkbox" name="clear" />
                Remove stored credential
              </label>
            )}
            {entry.id === 'shopify' && (
              <>
                <label className="input-label">
                  Shop domain
                  <input
                    className="input max-w-lg"
                    name="shopDomain"
                    placeholder="your-store.myshopify.com"
                    defaultValue={settings.shopDomain}
                  />
                </label>
                <p className="subtle">
                  For app-managed webhooks, use the client secret of the
                  installed Shopify app.
                </p>
              </>
            )}
            {entry.id === 'navkolo' && (
              <>
                <label className="input-label max-w-lg">
                  Order reservation warehouse
                  <Select
                    name="reservationWarehouseId"
                    defaultValue={settings.reservationWarehouseId}
                  >
                    <option value="">Use the only available warehouse</option>
                    {settings.reservationWarehouseId &&
                      !warehouses.some(
                        (warehouse) =>
                          warehouse.id === settings.reservationWarehouseId,
                      ) && (
                        <option value={settings.reservationWarehouseId}>
                          Previously selected warehouse (unavailable)
                        </option>
                      )}
                    {warehouses.map(({ id, name }) => (
                      <option value={id} key={id}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </label>
                <p className="subtle">
                  For Navkolo V2, sync stock first and choose where Shopify
                  orders should reserve inventory.
                </p>
                <label className="check">
                  <input
                    type="checkbox"
                    name="forwardOrders"
                    defaultChecked={settings.forwardOrders}
                  />
                  <span>
                    Forward eligible Shopify orders to Navkolo
                    <span className="subtle block">
                      Prepaid orders after payment. Cash-on-delivery orders when
                      placed.
                    </span>
                  </span>
                </label>
              </>
            )}
            <div className="button-row">
              <button className="btn btn-primary" type="submit">
                Save {entry.name}
              </button>
              {entry.id === 'navkolo' && (
                <Link
                  className="btn btn-secondary"
                  href="/connections/navkolo-catalog"
                  prefetch={false}
                >
                  Manage Navkolo catalog
                </Link>
              )}
              {entry.id === 'shopify' && (
                <Link
                  className="btn btn-secondary"
                  href="/connections/shopify-catalog"
                  prefetch={false}
                >
                  Manage Shopify catalog sync
                </Link>
              )}
            </div>
          </form>
          {entry.id === 'shopify' && (
            <WebhookStatus
              configured={
                Boolean(settings.shopDomain) && settings.shopify !== 'Missing'
              }
              deliveries={deliveries}
            />
          )}
        </Section>
      ))}
      <PromYmlSettings
        stored={settings.promYmlStored}
        automatic={settings.promYmlAutomatic}
        canStore={settings.canStoreKeys}
      />
      <PollingSchedules schedules={schedules} timeZone={config.APP_TIME_ZONE} />
    </>
  );
}
