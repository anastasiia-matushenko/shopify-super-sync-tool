import { Boxes, CircleAlert, Layers3, Link2, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { Header, Notice, formatNumber, type Search } from '@/components/ui';
import { DataSources } from './overview/data-sources';
import { getOverview } from './overview/queries';
import { SyncActivity } from './overview/sync-activity';

export default async function Overview({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const [query, { counts, settings, states, activity, navkoloStockPaused }] =
    await Promise.all([searchParams, getOverview()]);
  const { blocked } = counts;
  const metrics = [
    { icon: Boxes, label: 'Catalog variants', value: counts.variants },
    { icon: Link2, label: 'Matched variants', value: counts.matches },
    { icon: Layers3, label: 'Warehouses', value: counts.warehouses },
    {
      icon: ShoppingBag,
      label: 'Shopify orders',
      value: counts.orders,
    },
  ];

  return (
    <>
      <Header
        title="Sync overview"
        description="Monitor your catalog imports, warehouse stock, and Shopify order forwarding."
      >
        <Link className="btn btn-primary" href="/connections">
          <Link2 size={16} aria-hidden /> Manage connections
        </Link>
      </Header>
      <Notice query={query} />
      {blocked > 0 && (
        <div className="notice notice-error flex items-center gap-2">
          <CircleAlert size={16} aria-hidden />
          <Link className="text-link" href="/orders?status=blocked">
            Review {blocked} blocked {blocked === 1 ? 'order' : 'orders'}
          </Link>
        </div>
      )}
      <div className="metrics">
        {metrics.map(({ icon: Icon, label, value }) => (
          <div className="metric" key={label}>
            <Icon aria-hidden />
            <span className="value">{formatNumber(value)}</span>
            <span className="label">{label}</span>
          </div>
        ))}
      </div>
      <DataSources
        settings={settings}
        states={states}
        navkoloStockPaused={navkoloStockPaused}
      />
      <SyncActivity activity={activity} />
    </>
  );
}
