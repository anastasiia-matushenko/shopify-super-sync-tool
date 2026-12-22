import Link from 'next/link';
import { Header, Notice, Section, field, type Search } from '@/components/ui';
import { targetKey } from '@/domain/characteristic-mapping';
import { ProviderError } from '@/integrations/http';
import { previewPromCharacteristics } from '@/server/catalog/prom-characteristics';
import { listCharacteristicMappings } from '@/server/shopify-catalog/characteristic-mappings';
import { characteristicsFields } from '@/server/shopify-catalog/characteristics-fields';
import { characteristicShopifyTarget } from '@/server/shopify-catalog/characteristics';
import { writePilotCharacteristics } from './actions';

const path = '/connections/prom-characteristics';
export const metadata = { title: 'Preview Prom characteristics' };

export default async function PromCharacteristicsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const query = await searchParams;
  const sku = field(query.sku).trim().slice(0, 80);
  const result = sku
    ? await previewPromCharacteristics(sku).catch((error: unknown) => {
        if (!(error instanceof ProviderError)) {
          throw error;
        }

        return error.message;
      })
    : null;
  const connection =
    result && typeof result !== 'string'
      ? await characteristicShopifyTarget()
      : null;
  const projection =
    result && typeof result !== 'string' && connection
      ? characteristicsFields(
          [result],
          await listCharacteristicMappings(connection.shop),
        )
      : null;

  return (
    <>
      <Header title="Preview Prom characteristics">
        <Link
          className="btn btn-secondary"
          href="/connections/prom-mappings"
          prefetch={false}
        >
          Map characteristics
        </Link>
      </Header>
      <Notice query={query} />
      <Section title="Test one SKU">
        <form action={path} className="panel-body stack">
          <label className="input-label max-w-lg">
            Prom SKU
            <input
              className="input"
              name="sku"
              type="search"
              defaultValue={sku}
              required
              maxLength={80}
            />
          </label>
          <div>
            <button className="btn btn-secondary" type="submit">
              Preview characteristics
            </button>
          </div>
        </form>
      </Section>
      {typeof result === 'string' ? (
        <p className="notice notice-error" role="alert">
          {result}
        </p>
      ) : (
        result && (
          <Section title={result.sku}>
            <div className="panel-body stack">
              <dl className="stack">
                {result.characteristics.vendor && (
                  <div>
                    <dt className="box-title">Виробник</dt>
                    <dd>{result.characteristics.vendor}</dd>
                  </div>
                )}
                {result.characteristics.country && (
                  <div>
                    <dt className="box-title">Країна виробник</dt>
                    <dd>{result.characteristics.country}</dd>
                  </div>
                )}
                {result.characteristics.attributes.map(
                  ({ name, value, unit }, index) => (
                    <div key={`${name}:${index}`}>
                      <dt className="box-title">{name}</dt>
                      <dd>{[value, unit].filter(Boolean).join(' ')}</dd>
                    </div>
                  ),
                )}
              </dl>
            </div>
          </Section>
        )
      )}
      {result && typeof result !== 'string' && (
        <Section title="Mapped Shopify values">
          <div className="panel-body stack">
            {projection && (projection.vendor || projection.fields.length) ? (
              <>
                <dl className="stack">
                  {projection.vendor && (
                    <div>
                      <dt className="box-title">Vendor</dt>
                      <dd>{projection.vendor}</dd>
                    </div>
                  )}
                  {projection.fields.map((entry) => (
                    <div key={targetKey(entry)}>
                      <dt className="box-title">{targetKey(entry)}</dt>
                      <dd>{entry.value}</dd>
                    </div>
                  ))}
                </dl>
                <form action={writePilotCharacteristics}>
                  <input type="hidden" name="sku" value={result.sku} />
                  <button className="btn btn-primary" type="submit">
                    Sync mapped values for this SKU
                  </button>
                </form>
              </>
            ) : (
              <p className="subtle">
                This SKU has no values for the saved mappings.
              </p>
            )}
          </div>
        </Section>
      )}
    </>
  );
}
