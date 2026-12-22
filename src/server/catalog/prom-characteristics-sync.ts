import { targetKey } from '../../domain/characteristic-mapping';
import { ProviderError } from '../../integrations/http';
import {
  matchesShopifyCharacteristic,
  readProductCharacteristics,
} from '../../integrations/shopify-admin/characteristics';
import { connectionSettings } from '../connections';
import { pushLinkedPromCharacteristics } from '../shopify-catalog/characteristics';
import {
  importPromCharacteristics,
  previewPromCharacteristics,
  savePromCharacteristics,
} from './prom-characteristics';

export async function syncPromYmlCharacteristics(manual = false) {
  const settings = await connectionSettings();
  if (!manual && !settings.PROM_YML_AUTOMATIC) {
    throw new ProviderError(
      'Automatic Prom characteristics sync is paused.',
      false,
    );
  }

  const imported = await importPromCharacteristics();
  const { updated, failed } = await pushLinkedPromCharacteristics(
    imported.sourceIds,
  );

  return {
    count: imported.count,
    note: `${imported.note} Shopify: ${updated} updated, ${failed} need review.`,
  };
}

export async function syncPromCharacteristicsPilot(sku: string) {
  const match = await previewPromCharacteristics(sku);
  await savePromCharacteristics(match);
  const { remoteId, request, expected } = await pushLinkedPromCharacteristics(
    match.id,
  );
  if (!remoteId || !request || !expected) {
    throw new ProviderError(
      'The product has no Shopify characteristics to verify.',
      false,
    );
  }

  const verified = await readProductCharacteristics(
    request,
    remoteId,
    expected.fields,
  );
  const stored = new Map(
    verified?.metafields.map((row) => [targetKey(row), row]),
  );
  if (
    !verified ||
    (expected.vendor && verified.vendor !== expected.vendor) ||
    expected.fields.some(
      (field) =>
        !matchesShopifyCharacteristic(stored.get(targetKey(field)), field),
    )
  ) {
    throw new ProviderError(
      'The Shopify readback did not match the pilot characteristics.',
      false,
    );
  }

  return { match, verified };
}
