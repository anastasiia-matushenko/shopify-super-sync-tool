import { z } from 'zod';

const optionalText = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();
const interval = z.coerce.number<string>().int().min(1).max(1440);
const timeZone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });

    return true;
  } catch {
    return false;
  }
});
const httpsBase = z.url({ protocol: /^https$/ }).optional();
const config = z.object({
  DATABASE_URL: z.string().min(1),
  PROM_API_TOKEN: optionalText,
  PROM_API_BASE_URL: httpsBase.default('https://my.prom.ua/api/v1/'),
  PROM_LOCALE: z.enum(['uk', 'ru']).default('uk'),
  NAVKOLO_API_KEY: optionalText,
  NAVKOLO_API_BASE_URL: httpsBase,
  NAVKOLO_API_VERSION: optionalText.pipe(z.enum(['v1', 'v2']).optional()),
  NAVKOLO_RESERVATION_WAREHOUSE_ID: optionalText.pipe(
    z
      .string()
      .regex(/^[1-9]\d{0,30}$/)
      .optional(),
  ),
  NAVKOLO_FORWARD_ORDERS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  SHOPIFY_SHOP_DOMAIN: optionalText.pipe(
    z
      .string()
      .toLowerCase()
      .regex(/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/)
      .optional(),
  ),
  SHOPIFY_WEBHOOK_SECRET: optionalText,
  SHOPIFY_COD_GATEWAYS: z
    .string()
    .default(
      'Cash on Delivery (COD),Cash on Delivery,cash_on_delivery,Накладений платіж,Наложенный платеж',
    )
    .transform((value) =>
      value
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  APP_TIME_ZONE: timeZone.default('Europe/Tallinn'),
  PROM_POLL_MINUTES: optionalText.pipe(interval.optional()),
  PROM_CHARACTERISTICS_POLL_MINUTES: optionalText.pipe(interval.optional()),
  PROM_YML_STOREFRONT_HOSTS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((host) => host.trim().toLowerCase())
        .filter(Boolean),
    ),
  NAVKOLO_POLL_MINUTES: optionalText.pipe(interval.optional()),
  SHOPIFY_POLL_MINUTES: optionalText.pipe(interval.optional()),
  STOCK_MAX_AGE_MINUTES: interval.default(20),
});

export function env() {
  const parsed = config.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Invalid configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
    );
  }

  return parsed.data;
}
