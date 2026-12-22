'use server';

import { z } from 'zod';
import { isImporterConfigured } from '@/server/catalog/importers';
import { importer } from '@/server/schema';
import { connectionSettings } from '@/server/connections';
import { enqueueSync } from '@/server/jobs';
import { redirectWithMessage, requireAdmin } from '../form-actions';

export async function startSync(data: FormData) {
  await requireAdmin();
  const kind = z.enum(importer.enumValues).safeParse(data.get('importer'));
  if (!kind.success) {
    redirectWithMessage('/', 'Unknown sync source.', true);
  }

  if (kind.data === 'shopify-catalog') {
    redirectWithMessage(
      '/connections/shopify-catalog',
      'Preview the Shopify target before starting a sync.',
    );
  }

  const settings = await connectionSettings();
  if (!isImporterConfigured(kind.data, settings)) {
    redirectWithMessage(
      '/',
      'Configure the connector credentials before starting a sync.',
      true,
    );
  }

  const run = await enqueueSync(kind.data, data.get('full') === 'true');
  if (run === 'paused') {
    redirectWithMessage(
      '/connections/navkolo-catalog',
      'Choose a category scope to resume Navkolo stock imports.',
    );
  }

  redirectWithMessage(
    '/',
    run === 'queued'
      ? 'Sync queued.'
      : 'A sync for this source is already queued or running.',
  );
}
