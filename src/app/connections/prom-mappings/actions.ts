'use server';

import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  mappedMetafieldType,
  vendorTarget,
} from '@/domain/characteristic-mapping';
import { ProviderError } from '@/integrations/http';
import {
  createProductMetafieldDefinition,
  listProductMetafieldDefinitions,
} from '@/integrations/shopify-admin/characteristic-definitions';
import { refreshPromCharacteristicSources } from '@/server/catalog/prom-characteristics';
import { db } from '@/server/db';
import { enqueueSync } from '@/server/jobs';
import { promCharacteristicSources } from '@/server/schema';
import {
  removeCharacteristicMapping,
  saveCharacteristicMapping,
} from '@/server/shopify-catalog/characteristic-mappings';
import { characteristicShopifyTarget } from '@/server/shopify-catalog/characteristics';
import { redirectWithMessage, requireAdmin } from '../../form-actions';

const path = '/connections/prom-mappings';
const namespace = z
  .string()
  .trim()
  .regex(/^[a-z0-9_-]{3,255}$/i);
const key = z
  .string()
  .trim()
  .regex(/^[a-z0-9_-]{2,64}$/i);
const target = z.object({ namespace: namespace.or(z.literal('')), key });
const createFields = z.object({
  namespace,
  key,
  name: z.string().trim().min(1).max(255),
  type: mappedMetafieldType,
  pin: z.boolean(),
});

export async function discoverPromFields() {
  await requireAdmin();
  try {
    const count = await refreshPromCharacteristicSources();
    redirectWithMessage(path, `Found ${count} fields in the saved Prom feed.`);
  } catch (error) {
    if (error instanceof ProviderError) {
      redirectWithMessage(path, error.message, true);
    }

    throw error;
  }
}

export async function queueMappedCharacteristics() {
  await requireAdmin();
  const connection = await characteristicShopifyTarget();
  if (!connection) {
    redirectWithMessage(
      path,
      'Connect Shopify before syncing mapped characteristics.',
      true,
    );
  }

  const result = await enqueueSync('prom-characteristics', true);
  redirectWithMessage(
    path,
    result === 'queued'
      ? 'Mapped characteristics sync queued.'
      : 'A characteristics sync is already queued or running.',
  );
}

export async function savePromMapping(data: FormData) {
  await requireAdmin();
  const parsed = z
    .object({
      source: z.string().min(1).max(500),
      destination: z.string().min(1).max(321),
      unit: z.string().trim().max(40),
    })
    .safeParse({
      source: data.get('sourceKey'),
      destination: data.get('destination'),
      unit: data.get('defaultUnit') ?? '',
    });
  if (!parsed.success) {
    redirectWithMessage(
      path,
      'Choose a Prom field and a Shopify destination.',
      true,
    );
  }

  const [source] = await db()
    .select()
    .from(promCharacteristicSources)
    .where(eq(promCharacteristicSources.key, parsed.data.source));
  const connection = await characteristicShopifyTarget();
  if (!source || !connection) {
    redirectWithMessage(
      path,
      'Discover the Prom fields and connect the Shopify catalog first.',
      true,
    );
  }

  const { destination, unit } = parsed.data;
  const mapping = {
    sourceKey: source.key,
    sourceLabel: source.label,
    defaultUnit: unit || null,
  };
  if (destination === 'vendor') {
    await saveCharacteristicMapping(connection.shop, {
      ...mapping,
      ...vendorTarget,
      type: 'single_line_text_field',
    });
    redirectWithMessage(path, 'Vendor mapping saved.');
  }

  try {
    const request = await connection.request();
    const existing = await listProductMetafieldDefinitions(request);
    let definition;
    if (destination === 'new') {
      const create = createFields.safeParse({
        namespace: data.get('namespace'),
        key: data.get('key'),
        name: data.get('label'),
        type: data.get('type'),
        pin: data.get('pin') === 'on',
      });
      if (!create.success) {
        redirectWithMessage(
          path,
          'Enter a valid metafield label, namespace, key and type.',
          true,
        );
      }

      const { namespace, key, type } = create.data;
      const sameField = existing.find(
        (row) => row.namespace === namespace && row.key === key,
      );
      if (sameField && sameField.type.name !== type) {
        redirectWithMessage(
          path,
          'That metafield already exists with a different type.',
          true,
        );
      }

      definition =
        sameField ??
        (await createProductMetafieldDefinition(request, create.data));
    } else {
      definition = existing.find(
        (row) => `${row.namespace}.${row.key}` === destination,
      );
    }

    const type = mappedMetafieldType.safeParse(definition?.type.name);
    if (!definition || !type.success) {
      redirectWithMessage(
        path,
        'Choose a supported Shopify product metafield.',
        true,
      );
    }

    await saveCharacteristicMapping(connection.shop, {
      ...mapping,
      namespace: definition.namespace,
      key: definition.key,
      type: type.data,
    });
  } catch (error) {
    if (error instanceof ProviderError) {
      redirectWithMessage(path, error.message, true);
    }

    throw error;
  }

  redirectWithMessage(path, 'Characteristic mapping saved.');
}

export async function deletePromMapping(data: FormData) {
  await requireAdmin();
  const parsed = target.safeParse({
    namespace: data.get('namespace'),
    key: data.get('key'),
  });
  const connection = await characteristicShopifyTarget();
  if (!connection || !parsed.success) {
    redirectWithMessage(path, 'The mapping could not be found.', true);
  }

  await removeCharacteristicMapping(connection.shop, parsed.data);
  redirectWithMessage(path, 'Characteristic mapping removed.');
}
