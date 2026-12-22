'use server';

import { z } from 'zod';
import { saveConnection, savePromYmlConnection } from '@/server/connections';
import { normalizePollingCron } from '@/domain/polling';
import { promYmlUrl } from '@/integrations/prom-yml';
import { env } from '@/server/config';
import { savePollingSchedule } from '@/server/polling';
import { importer } from '@/server/schema';
import { providerId, redirectWithMessage, requireAdmin } from '../form-actions';

export async function saveConnectionAction(data: FormData) {
  await requireAdmin();
  const input = z
    .object({
      provider: z.enum(['prom', 'navkolo', 'shopify']),
      key: z.string().trim().max(2048),
      clear: z.boolean(),
      shopDomain: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/)
        .or(z.literal('')),
      forwardOrders: z.boolean(),
      reservationWarehouseId: providerId.or(z.literal('')),
    })
    .safeParse({
      provider: data.get('provider'),
      key: data.get('key') ?? '',
      clear: data.get('clear') === 'on',
      shopDomain: data.get('shopDomain') ?? '',
      forwardOrders: data.get('forwardOrders') === 'on',
      reservationWarehouseId: data.get('reservationWarehouseId') ?? '',
    });
  if (!input.success || (input.data.key && input.data.clear)) {
    redirectWithMessage(
      '/connections',
      'Check the connection fields and choose either replace or remove for the credential.',
      true,
    );
  }

  const { provider, ...values } = input.data;
  const error = await saveConnection(provider, values);
  if (error) {
    redirectWithMessage('/connections', error, true);
  }

  redirectWithMessage('/connections', 'Connection settings saved.');
}

export async function savePollingScheduleAction(data: FormData) {
  await requireAdmin();
  const input = z
    .object({
      importer: z.enum(importer.enumValues),
      schedule: z.string().trim().max(120),
    })
    .safeParse({
      importer: data.get('importer'),
      schedule: data.get('schedule'),
    });
  if (!input.success) {
    redirectWithMessage(
      '/connections',
      'Enter a valid five-field cron expression.',
      true,
    );
  }

  const { schedule } = input.data;
  const cron = schedule
    ? normalizePollingCron(schedule, env().APP_TIME_ZONE)
    : null;
  if (schedule && !cron) {
    redirectWithMessage(
      '/connections',
      'Enter a valid five-field cron expression.',
      true,
    );
  }

  await savePollingSchedule(input.data.importer, cron);
  redirectWithMessage('/connections', 'Polling schedule saved.');
}

export async function savePromYmlAction(data: FormData) {
  await requireAdmin();
  const parsed = z
    .string()
    .trim()
    .max(4096)
    .safeParse(data.get('url') ?? '');
  const clear = data.get('clearYml') === 'on';
  const automatic = data.get('automaticYml') === 'on' && !clear;
  if (
    !parsed.success ||
    (parsed.data &&
      (clear || !promYmlUrl(parsed.data, env().PROM_YML_STOREFRONT_HOSTS)))
  ) {
    redirectWithMessage(
      '/connections',
      'Enter a Prom HTTPS export link from an approved storefront, or remove the saved link.',
      true,
    );
  }

  const error = await savePromYmlConnection({
    url: parsed.data,
    clear,
    automatic,
  });
  if (error) {
    redirectWithMessage('/connections', error, true);
  }

  redirectWithMessage('/connections', 'Prom YML settings saved.');
}
