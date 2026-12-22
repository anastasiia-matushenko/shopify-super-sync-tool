'use server';

import { z } from 'zod';
import { ProviderError } from '@/integrations/http';
import { syncPromCharacteristicsPilot } from '@/server/catalog/prom-characteristics-sync';
import { redirectWithMessage, requireAdmin } from '../../form-actions';

const path = '/connections/prom-characteristics';

export async function writePilotCharacteristics(data: FormData) {
  await requireAdmin();
  const sku = z.string().trim().min(1).max(80).safeParse(data.get('sku'));
  if (!sku.success) {
    redirectWithMessage(path, 'Enter a valid Prom SKU.', true);
  }

  try {
    await syncPromCharacteristicsPilot(sku.data);
  } catch (error) {
    if (error instanceof ProviderError) {
      redirectWithMessage(path, error.message, true);
    }

    throw error;
  }

  redirectWithMessage(
    path,
    `Synced and checked Shopify characteristics for ${sku.data}.`,
  );
}
