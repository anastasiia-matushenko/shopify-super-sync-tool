import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  ExportProfileSettings,
  PromProductDetails,
} from '../domain/catalog';
import type { PromCharacteristics } from '../domain/prom-characteristics';
import { visibilityPolicies } from '../domain/shopify-visibility';
import type {
  MappedType,
  MetafieldTarget,
} from '../domain/characteristic-mapping';
import type { OrderTopic, ShopifyOrder } from '../integrations/shopify-order';

const time = (name: string) =>
  timestamp(name, { withTimezone: true, mode: 'date' });
const key = (name: string) => text(name).primaryKey();
const dates = () => ({
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow(),
});

export const catalog = pgTable(
  'catalog_variants',
  {
    id: key('prom_variant_id'),
    baseId: text('prom_base_id'),
    groupId: text('prom_variation_group_id'),
    isVariation: boolean('is_variation').notNull(),
    sku: text('sku').notNull(),
    name: text('name').notNull(),
    names: jsonb('names')
      .$type<Record<string, string | null | undefined>>()
      .notNull(),
    description: text('description').notNull(),
    descriptions: jsonb('descriptions')
      .$type<Record<string, string | null | undefined>>()
      .notNull(),
    price: numeric('price'),
    currency: text('currency').notNull(),
    status: text('source_status').notNull(),
    category: text('category').notNull(),
    categoryId: text('category_id'),
    promGroup: text('prom_group').notNull(),
    promGroupId: text('prom_group_id'),
    images: jsonb('images').$type<string[]>().notNull(),
    sourceDetails: jsonb('source_details')
      .$type<PromProductDetails>()
      .notNull()
      .default({}),
    promCharacteristics: jsonb(
      'prom_characteristics',
    ).$type<PromCharacteristics>(),
    requiresShipping: boolean('requires_shipping').notNull(),
    active: boolean('active').notNull(),
    lastSeen: time('last_seen').notNull(),
  },
  (t) => [index('catalog_sku_idx').on(t.sku)],
);
export type CatalogVariant = typeof catalog.$inferSelect;

export const warehouses = pgTable('navkolo_warehouses', {
  id: key('id'),
  name: text('name').notNull(),
  active: boolean('active').notNull().default(true),
});
export const navItems = pgTable('navkolo_items', {
  id: key('id'),
  name: text('name').notNull(),
  skus: jsonb('skus').$type<string[]>().notNull(),
  active: boolean('active').notNull().default(true),
});
export const stock = pgTable(
  'warehouse_stock',
  {
    itemId: text('item_id')
      .references(() => navItems.id)
      .notNull(),
    warehouseId: text('warehouse_id')
      .references(() => warehouses.id)
      .notNull(),
    available: numeric('available').notNull(),
    observedAt: time('observed_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.warehouseId] })],
);
export const links = pgTable('variant_links', {
  variantId: text('variant_id')
    .references(() => catalog.id)
    .primaryKey(),
  itemId: text('item_id')
    .references(() => navItems.id)
    .notNull()
    .unique(),
  manual: boolean('manual').notNull(),
});

export const importer = pgEnum('importer', [
  'prom-products',
  'prom-characteristics',
  'navkolo-stock',
  'shopify-catalog',
]);
export const runs = pgTable(
  'sync_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    importer: importer('importer').notNull(),
    full: boolean('full').notNull().default(false),
    status: text('status', {
      enum: ['queued', 'running', 'completed', 'failed', 'cancelled'],
    })
      .notNull()
      .default('queued'),
    attempts: integer('attempts').notNull().default(0),
    eligibleAt: time('eligible_at').notNull().defaultNow(),
    count: integer('count'),
    error: text('error'),
    startedAt: time('started_at'),
    finishedAt: time('finished_at'),
    ...dates(),
  },
  (t) => [
    uniqueIndex('one_open_sync_per_importer')
      .on(t.importer)
      .where(sql`${t.status} in ('queued', 'running')`),
  ],
);
export type Importer = (typeof importer.enumValues)[number];
export const syncState = pgTable('sync_state', {
  importer: importer('importer').primaryKey(),
  cursor: time('cursor'),
  fullSyncAt: time('full_sync_at'),
  syncedAt: time('synced_at').notNull(),
});

export const pollSchedules = pgTable('poll_schedules', {
  importer: importer('importer').primaryKey(),
  cron: text('cron').notNull(),
  updatedAt: time('updated_at').notNull().defaultNow(),
});

export const navkoloCatalogSettings = pgTable('navkolo_catalog_settings', {
  id: key('id'),
  categoryIds: jsonb('category_ids').$type<string[]>().notNull().default([]),
  warehouseIds: jsonb('warehouse_ids').$type<string[]>().notNull().default([]),
  paused: boolean('paused').notNull().default(false),
});

export const profiles = pgTable('export_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  format: text('format', { enum: ['shopify-v1'] })
    .notNull()
    .default('shopify-v1'),
  settings: jsonb('settings').$type<ExportProfileSettings>().notNull(),
  ...dates(),
});

export const shopifyCatalogSettings = pgTable('shopify_catalog_settings', {
  id: key('id'),
  shop: text('shop').notNull(),
  clientId: text('client_id').notNull(),
  profileId: uuid('profile_id')
    .notNull()
    .references(() => profiles.id),
  groupId: text('group_id'),
  visibility: text('visibility', { enum: visibilityPolicies })
    .notNull()
    .default('manual'),
  publicationId: text('publication_id'),
  scheduled: boolean('scheduled').notNull().default(false),
});

export const shopifyCatalogResources = pgTable(
  'shopify_catalog_resources',
  {
    shop: text('shop').notNull(),
    kind: text('kind', {
      enum: ['collection', 'product', 'menu', 'inventory', 'characteristics'],
    }).notNull(),
    sourceId: text('source_id').notNull(),
    remoteId: text('remote_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    details: jsonb('details').$type<{
      variants?: { sourceId: string; inventoryItemId: string }[];
      images?: string;
      groupIds?: string[];
      metafieldKeys?: string[];
      characteristicTargets?: MetafieldTarget[];
    }>(),
  },
  (table) => [
    primaryKey({ columns: [table.shop, table.kind, table.sourceId] }),
  ],
);
export const characteristicMappings = pgTable(
  'shopify_characteristic_mappings',
  {
    shop: text('shop').notNull(),
    namespace: text('namespace').notNull(),
    key: text('key').notNull(),
    sourceKey: text('source_key').notNull(),
    sourceLabel: text('source_label').notNull(),
    type: text('type').$type<MappedType>().notNull(),
    defaultUnit: text('default_unit'),
  },
  (table) => [
    primaryKey({ columns: [table.shop, table.namespace, table.key] }),
  ],
);

export const promCharacteristicSources = pgTable(
  'prom_characteristic_sources',
  {
    key: key('key'),
    label: text('label').notNull(),
    examples: jsonb('examples').$type<string[]>().notNull(),
    count: integer('offer_count').notNull(),
  },
);
export const exports = pgTable('export_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id')
    .references(() => profiles.id)
    .notNull(),
  productCsv: text('product_csv').notNull(),
  inventoryCsv: text('inventory_csv'),
  reportCsv: text('report_csv').notNull(),
  productCount: integer('product_count').notNull(),
  inventoryCount: integer('inventory_count').notNull(),
  issueCount: integer('issue_count').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
});

export const receipts = pgTable(
  'shopify_receipts',
  {
    shop: text('shop').notNull(),
    deliveryId: text('delivery_id').notNull(),
    topic: text('topic').$type<OrderTopic>(),
    receivedAt: time('received_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.shop, t.deliveryId] }),
    index('shopify_receipts_topic_idx').on(
      t.shop,
      t.topic,
      t.receivedAt.desc(),
    ),
  ],
);
export const orderStatuses = [
  'awaiting_payment',
  'queued',
  'sending',
  'sent',
  'blocked',
  'cancelled',
] as const;
export const orders = pgTable(
  'shopify_orders',
  {
    shop: text('shop').notNull(),
    id: text('id').notNull(),
    name: text('name').notNull(),
    payload: jsonb('payload').$type<ShopifyOrder>(),
    payloadAt: time('payload_at').notNull(),
    placedAt: time('placed_at').notNull(),
    paid: boolean('paid').notNull(),
    cashOnDelivery: boolean('cash_on_delivery').notNull(),
    cancelled: boolean('cancelled').notNull(),
    status: text('status', { enum: orderStatuses }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    error: text('error'),
    navOrderId: text('nav_order_id'),
    eligibleAt: time('eligible_at').notNull().defaultNow(),
    startedAt: time('started_at'),
    sentAt: time('sent_at'),
    ...dates(),
  },
  (t) => [
    primaryKey({ columns: [t.shop, t.id] }),
    index('orders_queue_idx').on(t.status, t.eligibleAt),
  ],
);
export type OrderRecord = typeof orders.$inferSelect;

export const connections = pgTable('integration_connections', {
  provider: text('provider', {
    enum: ['prom', 'navkolo', 'shopify'],
  }).primaryKey(),
  secret: text('secret_ciphertext'),
  promYmlSecret: text('prom_yml_url_ciphertext'),
  promYmlAutomatic: boolean('prom_yml_automatic').notNull().default(false),
  shopDomain: text('shop_domain'),
  forwardOrders: boolean('forward_orders'),
  reservationWarehouseId: text('reservation_warehouse_id'),
  updatedAt: time('updated_at').notNull().defaultNow(),
});
export type Provider = (typeof connections.provider.enumValues)[number];
