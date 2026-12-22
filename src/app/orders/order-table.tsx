import { formatDate, Status } from '@/components/ui';
import { retryOrderAction } from './actions';
import type { listOrders } from './queries';
import type { OrderRecord } from '@/server/schema';

export const orderStatus = {
  awaiting_payment: { label: 'Awaiting payment', tone: 'muted' },
  queued: { label: 'Queued', tone: 'warn' },
  sending: { label: 'Sending', tone: 'warn' },
  sent: { label: 'Sent', tone: 'good' },
  blocked: { label: 'Blocked', tone: 'bad' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
} as const satisfies Record<
  OrderRecord['status'],
  { label: string; tone: 'muted' | 'warn' | 'good' | 'bad' }
>;

type OrderRow = Awaited<ReturnType<typeof listOrders>>['rows'][number];

export function OrderTable({ rows }: { rows: OrderRow[] }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Payment</th>
            <th>Status</th>
            <th>Navkolo</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((order) => (
            <tr key={order.id}>
              <td>
                <p className="box-title">{order.name}</p>
                <p className="subtle whitespace-nowrap">
                  {formatDate(order.placedAt)}
                </p>
              </td>
              <td>
                {order.cashOnDelivery
                  ? 'Cash on delivery'
                  : order.paid
                    ? 'Paid'
                    : 'Unpaid'}
              </td>
              <td>
                <Status tone={orderStatus[order.status].tone}>
                  {orderStatus[order.status].label}
                </Status>
              </td>
              <td className="code">{order.navOrderId ?? '—'}</td>
              <td>
                {order.error && <p className="subtle mb-2">{order.error}</p>}
                {order.status === 'sent' && order.cancelled && (
                  <p className="subtle">
                    Cancelled in Shopify after forwarding.
                  </p>
                )}
                {order.status === 'blocked' && !order.cancelled && (
                  <form action={retryOrderAction}>
                    <input type="hidden" name="id" value={order.id} />
                    <button
                      type="submit"
                      className="btn btn-secondary btn-small"
                    >
                      Retry order
                    </button>
                  </form>
                )}
                {!order.error && order.attempts > 0 && (
                  <span className="subtle">
                    {order.attempts}{' '}
                    {order.attempts === 1 ? 'attempt' : 'attempts'}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
