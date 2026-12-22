import { Section } from '@/components/ui';
import { visibilityLabels } from '@/domain/shopify-visibility';
import { ProviderError } from '@/integrations/http';
import { catalogTarget } from '@/server/shopify-catalog/settings';
import { inspectShopifyCatalog } from '@/server/shopify-catalog/sync';
import { queueShopifyCatalog } from './actions';

export async function ShopifyCatalogPreview() {
  const preview = await inspectShopifyCatalog().catch((error: unknown) => {
    if (!(error instanceof ProviderError)) {
      throw error;
    }

    return error.message;
  });
  if (typeof preview === 'string') {
    return (
      <p className="notice notice-error" role="alert">
        {preview}
      </p>
    );
  }

  const { store, config, plan, stockLocations, publication } = preview;

  return (
    <Section title="Shopify sync preview">
      <div className="panel-body stack">
        <p>
          {store.name} ({store.myshopifyDomain}) · {plan.groups.length}{' '}
          collections · {plan.products.length} products
        </p>
        <p className="subtle">
          Stock locations:{' '}
          {stockLocations.map(({ name }) => name).join(', ') || 'None mapped'}.
        </p>
        <p className="subtle">
          {visibilityLabels[config.visibility]}
          {publication && ` · ${publication.name}`}
          {config.visibility === 'manual' && ' · New products start in Draft'}
        </p>
        <form action={queueShopifyCatalog} className="stack">
          <input type="hidden" name="target" value={catalogTarget(config)} />
          <label className="check">
            <input type="checkbox" name="confirm" required /> Write to{' '}
            {store.myshopifyDomain}
          </label>
          <div>
            <button type="submit" className="btn btn-primary">
              Queue Shopify sync
            </button>
          </div>
        </form>
      </div>
    </Section>
  );
}
