import type { connectionSettings } from '../connections';
import type { Importer } from '../schema';
import { runShopifyCatalog } from '../shopify-catalog/sync';
import { importStock } from './navkolo-import';
import { syncPromYmlCharacteristics } from './prom-characteristics-sync';
import { importProm } from './prom-import';

type ConnectionSettings = Awaited<ReturnType<typeof connectionSettings>>;

interface CatalogImporter {
  credential:
    | 'PROM_API_TOKEN'
    | 'PROM_YML_FEED_URL'
    | 'NAVKOLO_API_KEY'
    | 'SHOPIFY_WEBHOOK_SECRET';
  defaultCron: string;
  pollInterval:
    | 'PROM_POLL_MINUTES'
    | 'PROM_CHARACTERISTICS_POLL_MINUTES'
    | 'NAVKOLO_POLL_MINUTES'
    | 'SHOPIFY_POLL_MINUTES';
  run: (job: {
    id: string;
    full: boolean;
  }) => Promise<number | { count: number; note: string }>;
}

export const catalogImporters: Record<Importer, CatalogImporter> = {
  'prom-products': {
    credential: 'PROM_API_TOKEN',
    defaultCron: '*/30 * * * *',
    pollInterval: 'PROM_POLL_MINUTES',
    run: ({ full }) => importProm(full),
  },
  'prom-characteristics': {
    credential: 'PROM_YML_FEED_URL',
    defaultCron: '0 */6 * * *',
    pollInterval: 'PROM_CHARACTERISTICS_POLL_MINUTES',
    run: ({ full }) => syncPromYmlCharacteristics(full),
  },
  'navkolo-stock': {
    credential: 'NAVKOLO_API_KEY',
    defaultCron: '*/5 * * * *',
    pollInterval: 'NAVKOLO_POLL_MINUTES',
    run: ({ id }) => importStock(id),
  },
  'shopify-catalog': {
    credential: 'SHOPIFY_WEBHOOK_SECRET',
    defaultCron: '*/15 * * * *',
    pollInterval: 'SHOPIFY_POLL_MINUTES',
    run: ({ id }) => runShopifyCatalog(id),
  },
};

export function isImporterConfigured(
  importer: Importer,
  settings: ConnectionSettings,
) {
  if (importer === 'prom-characteristics' && !settings.PROM_YML_AUTOMATIC) {
    return false;
  }

  if (
    importer === 'shopify-catalog' &&
    (!settings.PROM_API_TOKEN || !settings.SHOPIFY_SHOP_DOMAIN)
  ) {
    return false;
  }

  return Boolean(settings[catalogImporters[importer].credential]);
}
