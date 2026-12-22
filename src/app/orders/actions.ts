'use server';

import { connectionOverview } from '@/server/connections';
import { retryOrder } from '@/server/orders/queue';
import { providerId, redirectWithMessage, requireAdmin } from '../form-actions';

export async function retryOrderAction(data: FormData) {
  await requireAdmin();
  const id = providerId.safeParse(data.get('id'));
  const { shopDomain: shop } = await connectionOverview();
  if (!id.success || !shop) {
    redirectWithMessage(
      '/orders',
      'Invalid order or missing Shopify shop configuration.',
      true,
    );
  }

  const [updated] = await retryOrder(shop, id.data);
  redirectWithMessage(
    '/orders',
    updated
      ? 'Order queued for retry.'
      : 'This order is no longer eligible for retry.',
    !updated,
  );
}
