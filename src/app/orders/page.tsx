import { Select } from '@/components/select';
import {
  Empty,
  field,
  Header,
  Notice,
  formatNumber,
  pageNumber,
  Pagination,
  Section,
  Status,
  type Search,
} from '@/components/ui';
import { connectionOverview } from '@/server/connections';
import { orderStatuses } from '@/server/schema';
import { OrderTable, orderStatus } from './order-table';
import { listOrders } from './queries';

export const metadata = { title: 'Orders' };
const limit = 25;

export default async function Orders({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const [query, settings] = await Promise.all([
    searchParams,
    connectionOverview(),
  ]);
  const selected = orderStatuses.find(
    (status) => status === field(query.status),
  );
  const page = pageNumber(field(query.page));
  const { rows, total } = await listOrders({
    shop: settings.shopDomain,
    selected,
    page,
    limit,
  });

  return (
    <>
      <Header
        title="Shopify orders"
        description="Track payment eligibility and delivery to Navkolo."
      >
        <Status tone={settings.forwardOrders ? 'good' : 'warn'}>
          {settings.forwardOrders ? 'Forwarding enabled' : 'Forwarding paused'}
        </Status>
      </Header>
      <Notice query={query} />
      <Section
        title="Order activity"
        actions={<span className="subtle">{formatNumber(total)} orders</span>}
      >
        <form className="filters panel-body">
          <label className="input-label">
            Status
            <Select name="status" defaultValue={selected ?? ''}>
              <option value="">All statuses</option>
              {orderStatuses.map((status) => (
                <option value={status} key={status}>
                  {orderStatus[status].label}
                </option>
              ))}
            </Select>
          </label>
          <button type="submit" className="btn btn-secondary">
            Apply filter
          </button>
        </form>
        {!rows.length ? (
          <Empty>
            {selected
              ? 'No orders have this status.'
              : 'Orders appear here after Shopify sends a signed webhook.'}
          </Empty>
        ) : (
          <OrderTable rows={rows} />
        )}
        <Pagination
          path="/orders"
          page={page}
          size={limit}
          total={total}
          query={{ status: selected ?? '' }}
        />
      </Section>
    </>
  );
}
