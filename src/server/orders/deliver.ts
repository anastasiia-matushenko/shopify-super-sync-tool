import { OrderBlocked } from '../../domain/orders';
import { navkoloOrderName, toNavOrder } from '../../integrations/navkolo-order';
import { ProviderError } from '../../integrations/http';
import { navkolo } from '../../integrations/navkolo';
import { linkedItemsForSkus } from '../catalog/matching';
import { resolveReservationWarehouse } from '../catalog/warehouses';
import type {
  NavkoloClient,
  NavkoloOrderResult,
} from '../../integrations/navkolo/client';
import { connectionSettings } from '../connections';
import { retryDelay } from '../retry';
import type { OrderRecord } from '../schema';
import {
  claimOrder,
  finishOrder,
  getOrder,
  isOrderCancelled,
  type DeliveryUpdate,
} from './queue';

const MAX_ATTEMPTS = 6;
const cancelled = { status: 'cancelled', payload: null, error: null } as const;

export async function deliverOrder() {
  const config = await connectionSettings();
  if (
    !config.NAVKOLO_FORWARD_ORDERS ||
    !config.NAVKOLO_API_KEY ||
    !config.SHOPIFY_SHOP_DOMAIN
  ) {
    return false;
  }

  const claimed = await claimOrder(config.SHOPIFY_SHOP_DOMAIN);
  if (!claimed) {
    return false;
  }

  try {
    const client = navkolo(
      config.NAVKOLO_API_KEY,
      config.NAVKOLO_API_VERSION,
      config.NAVKOLO_API_BASE_URL,
    );
    const update = await forwardOrder(
      claimed,
      client,
      config.NAVKOLO_RESERVATION_WAREHOUSE_ID,
    );
    await finishOrder(claimed, update);
  } catch (error) {
    await recordFailure(claimed, error);
  }

  return true;
}

async function forwardOrder(
  claimed: OrderRecord,
  client: NavkoloClient,
  reservationWarehouseId: string | undefined,
): Promise<DeliveryUpdate> {
  const expectedName = navkoloOrderName(claimed.name);
  const existing = await client.findOrder(claimed.id, expectedName);
  if (existing) {
    return sent(existing);
  }

  const current = await getOrder(claimed);
  if (!current) {
    throw new Error('Order state could not be loaded.');
  }

  if (current.cancelled) {
    return cancelled;
  }

  if (!current.paid && !current.cashOnDelivery) {
    return { status: 'awaiting_payment', error: null };
  }

  if (!current.payload) {
    throw new OrderBlocked('Shopify order details are missing.');
  }

  const skus = current.payload.line_items.map((item) => item.sku ?? '');
  const productIds = await linkedItemsForSkus(skus);
  const order = toNavOrder(
    current.payload,
    current.paid,
    current.cashOnDelivery,
    productIds,
  );
  const warehouseId =
    client.version === 'v2'
      ? await resolveReservationWarehouse(reservationWarehouseId)
      : null;
  if (await isOrderCancelled(claimed)) {
    return cancelled;
  }

  return sent(await client.createOrder(order, warehouseId));
}

function sent({
  id,
  reservationIncomplete,
}: NavkoloOrderResult): DeliveryUpdate {
  return {
    status: 'sent',
    navOrderId: id,
    sentAt: new Date(),
    payload: null,
    error: reservationIncomplete
      ? 'Navkolo accepted the order but did not confirm reservation for every item.'
      : null,
  };
}

async function recordFailure(claimed: OrderRecord, error: unknown) {
  const wasCancelled = await isOrderCancelled(claimed);
  const isKnownError =
    error instanceof ProviderError || error instanceof OrderBlocked;
  if (!isKnownError) {
    console.error('Unexpected order worker failure.');
  }

  const canRetry =
    claimed.attempts < MAX_ATTEMPTS &&
    (error instanceof ProviderError
      ? error.retryable
      : !(error instanceof OrderBlocked));
  const message = isKnownError
    ? error.message
    : 'Order forwarding failed. Review worker logs and retry.';
  let status: DeliveryUpdate['status'] = 'blocked';
  if (wasCancelled && claimed.attempts === 1 && error instanceof OrderBlocked) {
    status = 'cancelled';
  } else if (canRetry && !wasCancelled) {
    status = 'queued';
  }

  await finishOrder(claimed, {
    status,
    error: message,
    eligibleAt: new Date(Date.now() + retryDelay(claimed.attempts, error)),
    ...(status === 'cancelled' ? { payload: null } : {}),
  });
}
