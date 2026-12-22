import { eq } from 'drizzle-orm';
import { CompactEncrypt, compactDecrypt } from 'jose';
import { env } from './config';
import { db } from './db';
import { connections, type Provider } from './schema';

function encryptionKey() {
  const encoded = process.env.CREDENTIALS_ENCRYPTION_KEY ?? '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(encoded)) {
    return null;
  }

  const key = Buffer.from(encoded, 'base64url');

  return key.length === 32 ? key : null;
}

type Credential = Provider | 'prom-yml';

async function encrypt(credential: Credential, value: string, key: Buffer) {
  return new CompactEncrypt(new TextEncoder().encode(value))
    .setProtectedHeader({
      alg: 'dir',
      enc: 'A256GCM',
      typ: `sync-credential/${credential}`,
    })
    .encrypt(key);
}

async function decrypt(
  provider: Credential,
  ciphertext: string | null | undefined,
) {
  if (!ciphertext) {
    return undefined;
  }

  const key = encryptionKey();
  if (!key) {
    throw new Error(
      'Set CREDENTIALS_ENCRYPTION_KEY to read stored connection keys.',
    );
  }

  const result = await compactDecrypt(ciphertext, key, {
    keyManagementAlgorithms: ['dir'],
    contentEncryptionAlgorithms: ['A256GCM'],
  });
  if (result.protectedHeader.typ !== `sync-credential/${provider}`) {
    throw new Error('Stored credential has an unexpected provider.');
  }

  return new TextDecoder().decode(result.plaintext);
}

export async function connectionSettings() {
  const defaults = env();
  const rows = new Map(
    (await db().select().from(connections)).map((row) => [row.provider, row]),
  );
  const prom = rows.get('prom');
  const nav = rows.get('navkolo');
  const shop = rows.get('shopify');

  return {
    ...defaults,
    PROM_API_TOKEN:
      (await decrypt('prom', prom?.secret)) ?? defaults.PROM_API_TOKEN,
    PROM_YML_FEED_URL: await decrypt('prom-yml', prom?.promYmlSecret),
    PROM_YML_AUTOMATIC: prom?.promYmlAutomatic ?? false,
    NAVKOLO_API_KEY:
      (await decrypt('navkolo', nav?.secret)) ?? defaults.NAVKOLO_API_KEY,
    NAVKOLO_FORWARD_ORDERS:
      nav?.forwardOrders ?? defaults.NAVKOLO_FORWARD_ORDERS,
    NAVKOLO_RESERVATION_WAREHOUSE_ID:
      nav?.reservationWarehouseId ?? defaults.NAVKOLO_RESERVATION_WAREHOUSE_ID,
    SHOPIFY_WEBHOOK_SECRET:
      (await decrypt('shopify', shop?.secret)) ??
      defaults.SHOPIFY_WEBHOOK_SECRET,
    SHOPIFY_SHOP_DOMAIN: shop?.shopDomain ?? defaults.SHOPIFY_SHOP_DOMAIN,
  };
}

export async function connectionOverview() {
  const defaults = env();
  const rows = new Map(
    (await db().select().from(connections)).map((row) => [row.provider, row]),
  );
  const source = (provider: Provider, fallback: string | undefined) =>
    rows.get(provider)?.secret
      ? 'Stored'
      : fallback
        ? 'Environment'
        : 'Missing';
  const prom = source('prom', defaults.PROM_API_TOKEN);
  const navkolo = source('navkolo', defaults.NAVKOLO_API_KEY);
  const shopify = source('shopify', defaults.SHOPIFY_WEBHOOK_SECRET);
  const shopDomain =
    rows.get('shopify')?.shopDomain ?? defaults.SHOPIFY_SHOP_DOMAIN ?? '';
  const forwardOrders =
    rows.get('navkolo')?.forwardOrders ?? defaults.NAVKOLO_FORWARD_ORDERS;

  return {
    prom,
    promYmlStored: Boolean(rows.get('prom')?.promYmlSecret),
    promYmlAutomatic: rows.get('prom')?.promYmlAutomatic ?? false,
    navkolo,
    shopify,
    shopDomain,
    forwardOrders,
    reservationWarehouseId:
      rows.get('navkolo')?.reservationWarehouseId ??
      defaults.NAVKOLO_RESERVATION_WAREHOUSE_ID ??
      '',
    canStoreKeys: Boolean(encryptionKey()),
    revisions: {
      prom: rows.get('prom')?.updatedAt.toISOString(),
      navkolo: rows.get('navkolo')?.updatedAt.toISOString(),
      shopify: rows.get('shopify')?.updatedAt.toISOString(),
    },
  };
}

export async function saveConnection(
  provider: Provider,
  values: {
    key: string;
    clear: boolean;
    shopDomain: string;
    forwardOrders: boolean;
    reservationWarehouseId: string;
  },
) {
  const key = encryptionKey();
  if (values.key && !key) {
    return 'Set CREDENTIALS_ENCRYPTION_KEY before saving API credentials.';
  }

  const secret =
    values.key && key ? await encrypt(provider, values.key, key) : null;
  const update = {
    ...(values.key || values.clear ? { secret } : {}),
    ...(provider === 'shopify'
      ? { shopDomain: values.shopDomain || null }
      : {}),
    ...(provider === 'navkolo'
      ? {
          forwardOrders: values.forwardOrders,
          reservationWarehouseId: values.reservationWarehouseId || null,
        }
      : {}),
    updatedAt: new Date(),
  };
  await db()
    .insert(connections)
    .values({ provider, ...update })
    .onConflictDoUpdate({ target: connections.provider, set: update });
}

export async function savePromYmlConnection(values: {
  url: string;
  clear: boolean;
  automatic: boolean;
}) {
  const key = encryptionKey();
  if (values.url && !key) {
    return 'Set CREDENTIALS_ENCRYPTION_KEY before saving the Prom YML link.';
  }

  const [current] = await db()
    .select({ secret: connections.promYmlSecret })
    .from(connections)
    .where(eq(connections.provider, 'prom'));
  if (values.automatic && (values.clear || (!values.url && !current?.secret))) {
    return 'Save a Prom YML link before enabling automatic characteristics sync.';
  }

  const secret =
    values.url && key ? await encrypt('prom-yml', values.url, key) : null;
  const update = {
    ...(values.url || values.clear ? { promYmlSecret: secret } : {}),
    promYmlAutomatic: values.automatic,
    updatedAt: new Date(),
  };
  await db()
    .insert(connections)
    .values({ provider: 'prom', ...update })
    .onConflictDoUpdate({ target: connections.provider, set: update });
}

export async function shopifyWebhookSettings() {
  const defaults = env();
  const [row] = await db()
    .select()
    .from(connections)
    .where(eq(connections.provider, 'shopify'));

  return {
    shop: row?.shopDomain ?? defaults.SHOPIFY_SHOP_DOMAIN,
    secret:
      (await decrypt('shopify', row?.secret)) ??
      defaults.SHOPIFY_WEBHOOK_SECRET,
    gateways: defaults.SHOPIFY_COD_GATEWAYS,
  };
}
