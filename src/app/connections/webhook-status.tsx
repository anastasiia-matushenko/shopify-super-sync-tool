import { formatDate, Status } from '@/components/ui';
import { orderTopics, type OrderTopic } from '@/integrations/shopify-order';
import type { getOrderWebhookDeliveries } from '@/server/orders/webhook-status';

const labels = {
  'orders/create': 'Order placed',
  'orders/paid': 'Order paid',
  'orders/cancelled': 'Order cancelled',
} satisfies Record<OrderTopic, string>;

export function WebhookStatus({
  configured,
  deliveries,
}: {
  configured: boolean;
  deliveries: Awaited<ReturnType<typeof getOrderWebhookDeliveries>>;
}) {
  const received = new Map(
    deliveries.map(({ topic, lastReceivedAt }) => [topic, lastReceivedAt]),
  );

  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Shopify order webhook</th>
            <th>Status</th>
            <th>Last verified delivery</th>
          </tr>
        </thead>
        <tbody>
          {orderTopics.map((topic) => {
            const lastReceivedAt = received.get(topic);
            let status = 'Waiting for first delivery';
            if (!configured) {
              status = 'Needs setup';
            } else if (lastReceivedAt) {
              status = 'Received';
            }

            return (
              <tr key={topic}>
                <td>{labels[topic]}</td>
                <td>
                  <Status
                    tone={configured && lastReceivedAt ? 'good' : 'muted'}
                  >
                    {status}
                  </Status>
                </td>
                <td className="whitespace-nowrap">
                  {formatDate(lastReceivedAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
