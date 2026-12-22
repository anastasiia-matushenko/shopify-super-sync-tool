'use server';

import { z } from 'zod';
import { visibilityPolicies } from '@/domain/shopify-visibility';
import { ProviderError } from '@/integrations/http';
import { readPromGroups } from '@/integrations/prom-groups';
import { publicationIdField } from '@/integrations/shopify-admin/publication';
import { connectionSettings } from '@/server/connections';
import { db } from '@/server/db';
import { enqueueSync } from '@/server/jobs';
import {
  catalogTarget,
  getShopifyCatalogSettings,
  saveShopifyCatalogSettings,
} from '@/server/shopify-catalog/settings';
import { inspectShopifyCatalog } from '@/server/shopify-catalog/sync';
import {
  providerId,
  redirectWithMessage,
  requireAdmin,
} from '../../form-actions';

const path = '/connections/shopify-catalog';
const fields = z.object({
  clientId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-z0-9_-]+$/i),
  profileId: z.uuid(),
  groupId: providerId
    .or(z.literal('all'))
    .transform((value) => (value === 'all' ? null : value)),
  scheduled: z.boolean(),
  visibility: z.enum(visibilityPolicies),
  publicationId: publicationIdField
    .or(z.literal(''))
    .transform((value) => value || null),
});

export async function saveCatalogSettings(data: FormData) {
  await requireAdmin();
  const parsed = fields.safeParse({
    clientId: data.get('clientId'),
    profileId: data.get('profileId'),
    groupId: data.get('groupId'),
    scheduled: data.get('scheduled') === 'on',
    visibility: data.get('visibility'),
    publicationId: data.get('publicationId'),
  });
  if (!parsed.success) {
    redirectWithMessage(
      path,
      'Check the app client ID, export profile, Prom branch and visibility settings.',
      true,
    );
  }

  const source = await connectionSettings();
  if (
    !source.SHOPIFY_SHOP_DOMAIN ||
    !source.SHOPIFY_WEBHOOK_SECRET ||
    !source.PROM_API_TOKEN
  ) {
    redirectWithMessage(
      path,
      'Save the Prom token, Shopify store domain and app client secret in Connections.',
      true,
    );
  }

  const { groupId, profileId, clientId, scheduled, visibility, publicationId } =
    parsed.data;
  if (visibility === 'follow-prom' && !publicationId) {
    redirectWithMessage(
      path,
      'Choose a Shopify sales channel before following Prom visibility.',
      true,
    );
  }

  const [profile, previous, groups] = await Promise.all([
    db().query.profiles.findFirst({
      where: (profile, { eq }) => eq(profile.id, profileId),
    }),
    getShopifyCatalogSettings(),
    groupId
      ? readPromGroups(
          source.PROM_API_BASE_URL,
          source.PROM_API_TOKEN,
          source.PROM_LOCALE,
        ).catch((error: unknown) => {
          if (error instanceof ProviderError) {
            redirectWithMessage(path, error.message, true);
          }

          throw error;
        })
      : [],
  ]);
  if (!profile || (groupId && !groups.some((group) => group.id === groupId))) {
    redirectWithMessage(
      path,
      'The selected export profile or Prom group is unavailable.',
      true,
    );
  }

  const target = {
    shop: source.SHOPIFY_SHOP_DOMAIN,
    clientId,
    profileId,
    groupId,
    scheduled,
    visibility,
    publicationId,
  };
  const sameTarget =
    previous && catalogTarget(previous) === catalogTarget(target);
  if (scheduled && !sameTarget) {
    redirectWithMessage(
      path,
      'Save and preview the Shopify target before enabling its schedule.',
      true,
    );
  }

  if (scheduled && !previous?.scheduled) {
    try {
      await inspectShopifyCatalog();
    } catch (error) {
      if (error instanceof ProviderError) {
        redirectWithMessage(path, error.message, true);
      }

      throw error;
    }
  }

  const saved = await saveShopifyCatalogSettings(target);
  if (!saved) {
    redirectWithMessage(
      path,
      'Wait for the current Shopify sync before changing its settings.',
      true,
    );
  }

  redirectWithMessage(path, 'Shopify catalog settings saved.');
}

export async function queueShopifyCatalog(data: FormData) {
  await requireAdmin();
  if (data.get('confirm') !== 'on') {
    redirectWithMessage(
      path,
      'Confirm the Shopify store before queuing the sync.',
      true,
    );
  }

  try {
    const { config } = await inspectShopifyCatalog();
    if (data.get('target') !== catalogTarget(config)) {
      redirectWithMessage(
        path,
        'The Shopify target changed. Review the current preview.',
        true,
      );
    }

    const result = await enqueueSync('shopify-catalog', true, config);
    redirectWithMessage(
      path,
      result === 'queued'
        ? 'Shopify catalog sync queued.'
        : result === 'busy'
          ? 'A Shopify catalog sync is already queued or running.'
          : 'The Shopify settings changed. Preview them again.',
      result !== 'queued',
    );
  } catch (error) {
    if (error instanceof ProviderError) {
      redirectWithMessage(path, error.message, true);
    }

    throw error;
  }
}
