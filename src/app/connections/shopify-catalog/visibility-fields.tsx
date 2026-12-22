import { Select } from '@/components/select';
import {
  visibilityLabels,
  visibilityPolicies,
} from '@/domain/shopify-visibility';
import { ProviderError } from '@/integrations/http';
import { shopifyAdmin } from '@/integrations/shopify-admin/client';
import { listShopifyPublications } from '@/integrations/shopify-admin/publication';
import { inspectShopifyStore } from '@/integrations/shopify-admin/store';
import type { ShopifySettings } from '@/server/shopify-catalog/settings';

async function salesChannels(
  settings?: ShopifySettings,
  clientSecret?: string,
) {
  if (!settings || !clientSecret) {
    return {
      options: [],
      message: 'Save the Shopify app client ID to load sales channels.',
    };
  }

  try {
    const request = await shopifyAdmin(
      settings.shop,
      settings.clientId,
      clientSecret,
    );
    await inspectShopifyStore(request, settings.shop, true);

    return { options: await listShopifyPublications(request), message: '' };
  } catch (error) {
    if (!(error instanceof ProviderError)) {
      throw error;
    }

    return { options: [], message: error.message };
  }
}

export async function VisibilityFields({
  settings,
  clientSecret,
}: {
  settings: ShopifySettings | undefined;
  clientSecret: string | undefined;
}) {
  const { options, message } = await salesChannels(settings, clientSecret);
  const selected = settings?.publicationId ?? '';

  return (
    <>
      <label className="input-label max-w-lg">
        Product visibility
        <Select
          name="visibility"
          defaultValue={settings?.visibility ?? 'manual'}
          aria-describedby="visibility-help"
        >
          {visibilityPolicies.map((policy) => (
            <option key={policy} value={policy}>
              {visibilityLabels[policy]}
            </option>
          ))}
        </Select>
        <span className="subtle" id="visibility-help">
          Follow Prom publishes public products after sync and moves hidden
          products to Draft. A product with a hidden variant stays in Draft.
        </span>
      </label>
      <label className="input-label max-w-lg">
        Shopify sales channel
        <Select
          name="publicationId"
          defaultValue={selected}
          aria-describedby="publication-help"
        >
          <option value="">Choose a channel</option>
          {selected && !options.some(({ id }) => id === selected) && (
            <option value={selected}>Previously selected channel</option>
          )}
          {options.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <span className="subtle" id="publication-help">
          {message ||
            'Choose Online Store to publish your Prom catalog on the storefront.'}
        </span>
      </label>
    </>
  );
}
