import { RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { formatDate, Section, Status } from '@/components/ui';
import { startSync } from './actions';
import type { getOverview } from './queries';

type Overview = Awaited<ReturnType<typeof getOverview>>;

export function DataSources({
  settings,
  states,
  navkoloStockPaused,
}: Pick<Overview, 'settings' | 'states' | 'navkoloStockPaused'>) {
  const sources = [
    {
      key: 'prom-products',
      title: 'Prom.ua',
      desc: 'Catalog and product information',
      ready: settings.prom !== 'Missing',
      paused: false,
    },
    {
      key: 'navkolo-stock',
      title: 'Navkolo',
      desc: 'Warehouse stock and order delivery',
      ready: settings.navkolo !== 'Missing',
      paused: navkoloStockPaused,
    },
  ];
  const shopReady = Boolean(
    settings.shopDomain && settings.shopify !== 'Missing',
  );

  return (
    <Section title="Data sources">
      {sources.map((source) => (
        <div className="connector" key={source.key}>
          <div>
            <p className="source-name">{source.title}</p>
            <p className="subtle">{source.desc}</p>
          </div>
          <div>
            <Status
              tone={source.paused ? 'warn' : source.ready ? 'good' : 'muted'}
            >
              {source.paused
                ? 'Polling paused'
                : source.ready
                  ? 'Configured'
                  : 'Needs setup'}
            </Status>
          </div>
          <div>
            <p className="subtle">Last successful sync</p>
            {formatDate(
              states.find((state) => state.importer === source.key)?.syncedAt,
            )}
          </div>
          {source.paused ? (
            <div className="button-row justify-start lg:justify-end">
              <Link
                href="/connections/navkolo-catalog"
                prefetch={false}
                className="btn btn-secondary btn-small"
              >
                Choose categories
              </Link>
            </div>
          ) : (
            <form
              action={startSync}
              className="button-row justify-start lg:justify-end"
            >
              <input type="hidden" name="importer" value={source.key} />
              <button
                type="submit"
                disabled={!source.ready}
                className="btn btn-secondary btn-small"
              >
                <RefreshCw size={14} aria-hidden /> Sync now
              </button>
              {source.key === 'prom-products' && (
                <button
                  type="submit"
                  disabled={!source.ready}
                  name="full"
                  value="true"
                  className="btn btn-secondary btn-small"
                >
                  Full import
                </button>
              )}
            </form>
          )}
        </div>
      ))}
      <div className="connector">
        <div>
          <p className="source-name">Shopify</p>
          <p className="subtle">Order webhooks</p>
        </div>
        <div>
          <Status tone={shopReady ? 'good' : 'muted'}>
            {shopReady ? 'Configured' : 'Needs setup'}
          </Status>
        </div>
        <div>
          <p className="subtle">Forwarding</p>
          {settings.forwardOrders ? 'Enabled' : 'Paused'}
        </div>
        <div className="button-row justify-start lg:justify-end">
          <Link href="/orders" className="btn btn-secondary btn-small">
            View orders
          </Link>
        </div>
      </div>
    </Section>
  );
}
