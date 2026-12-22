import {
  orderTopics,
  shopifyOrder,
  type OrderTopic,
} from '@/integrations/shopify-order';
import { parseJson } from '@/integrations/http';
import { validShopifySignature } from '@/integrations/shopify';
import { shopifyWebhookSettings } from '@/server/connections';
import { ingestOrder } from '@/server/orders/ingest';

const bodyLimit = 8_000_000;

async function readBody(request: Request) {
  if (
    Number(request.headers.get('content-length')) > bodyLimit ||
    !request.body
  ) {
    return null;
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        return Buffer.concat(chunks, bytes);
      }

      bytes += value.byteLength;
      if (bytes > bodyLimit) {
        await reader.cancel();

        return null;
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const config = await shopifyWebhookSettings();
  if (!config.secret || !config.shop) {
    return new Response('Shopify webhooks are not configured.', {
      status: 503,
    });
  }

  const shop = request.headers.get('x-shopify-shop-domain')?.toLowerCase();
  if (shop !== config.shop) {
    return new Response('Unexpected shop.', { status: 403 });
  }

  const body = await readBody(request);
  if (!body) {
    return new Response('Unsupported webhook body.', { status: 413 });
  }

  if (
    !validShopifySignature(
      body,
      request.headers.get('x-shopify-hmac-sha256'),
      config.secret,
    )
  ) {
    return new Response('Invalid signature.', { status: 401 });
  }

  const topic = orderTopics.find(
    (value) => value === request.headers.get('x-shopify-topic'),
  );
  if (!topic) {
    return new Response(null, { status: 204 });
  }

  const deliveryId = request.headers.get('x-shopify-webhook-id');
  if (!deliveryId || deliveryId.length > 200) {
    return new Response('Missing or invalid delivery ID.', { status: 400 });
  }

  return persist(topic, body, shop, deliveryId, config.gateways);
}

async function persist(
  topic: OrderTopic,
  body: Buffer,
  shop: string,
  deliveryId: string,
  gateways: string[],
) {
  let raw: unknown;
  try {
    raw = parseJson(body.toString('utf8'));
  } catch {
    return new Response('Invalid JSON.', { status: 400 });
  }

  const parsed = shopifyOrder.safeParse(raw);
  if (!parsed.success) {
    return new Response('Unexpected Shopify order payload.', { status: 422 });
  }

  try {
    await ingestOrder(shop, deliveryId, topic, parsed.data, gateways);
  } catch {
    console.error('Shopify webhook could not be persisted.');

    return new Response('Order storage unavailable.', { status: 503 });
  }

  return new Response(null, { status: 204 });
}
