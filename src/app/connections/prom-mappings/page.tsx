import Link from 'next/link';
import { Empty, Header, Notice, Section, type Search } from '@/components/ui';
import { targetKey } from '@/domain/characteristic-mapping';
import { ProviderError } from '@/integrations/http';
import { listProductMetafieldDefinitions } from '@/integrations/shopify-admin/characteristic-definitions';
import {
  listCharacteristicMappings,
  listPromCharacteristicSources,
} from '@/server/shopify-catalog/characteristic-mappings';
import { characteristicShopifyTarget } from '@/server/shopify-catalog/characteristics';
import {
  deletePromMapping,
  discoverPromFields,
  queueMappedCharacteristics,
} from './actions';
import { MappingForm } from './mapping-form';

export const metadata = { title: 'Prom characteristic mappings' };

export default async function PromMappings({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const [query, connection, sources] = await Promise.all([
    searchParams,
    characteristicShopifyTarget(),
    listPromCharacteristicSources(),
  ]);
  const [mappings, definitions] = connection
    ? await Promise.all([
        listCharacteristicMappings(connection.shop),
        connection
          .request()
          .then(listProductMetafieldDefinitions)
          .catch((error: unknown) => {
            if (error instanceof ProviderError) {
              return error.message;
            }

            throw error;
          }),
      ])
    : ([[], 'Connect Shopify to choose product metafields.'] as const);

  return (
    <>
      <Header
        title="Prom characteristic mappings"
        description="Choose which fields in the Prom YML feed sync to Shopify."
      >
        <Link className="btn btn-secondary" href="/connections">
          Back to Connections
        </Link>
      </Header>
      <Notice query={query} />
      <Section
        title="Saved mappings"
        actions={
          <div className="button-row">
            <form action={discoverPromFields}>
              <button className="btn btn-secondary btn-small" type="submit">
                Refresh Prom fields
              </button>
            </form>
            {mappings.length > 0 && (
              <form action={queueMappedCharacteristics}>
                <button className="btn btn-secondary btn-small" type="submit">
                  Sync mapped values now
                </button>
              </form>
            )}
          </div>
        }
      >
        {mappings.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Prom field</th>
                  <th>Shopify destination</th>
                  <th>Type</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {mappings.map((mapping) => (
                  <tr key={targetKey(mapping)}>
                    <td>{mapping.sourceLabel}</td>
                    <td>
                      {mapping.namespace
                        ? targetKey(mapping)
                        : 'Product vendor'}
                    </td>
                    <td>
                      {mapping.type}
                      {mapping.defaultUnit ? ` · ${mapping.defaultUnit}` : ''}
                    </td>
                    <td>
                      <form action={deletePromMapping}>
                        <input
                          type="hidden"
                          name="namespace"
                          value={mapping.namespace}
                        />
                        <input type="hidden" name="key" value={mapping.key} />
                        <button
                          className="btn btn-secondary btn-small"
                          type="submit"
                          aria-label={`Remove ${mapping.sourceLabel} mapping`}
                        >
                          Remove
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>
            No mappings saved. Refresh the Prom fields to get started.
          </Empty>
        )}
      </Section>
      {typeof definitions === 'string' ? (
        <p className="notice notice-error" role="status">
          {definitions}
        </p>
      ) : sources.length ? (
        <Section title="Add or replace a mapping">
          <MappingForm sources={sources} destinations={definitions} />
        </Section>
      ) : null}
      <Link
        className="btn btn-secondary"
        href="/connections/prom-characteristics"
      >
        Test a SKU
      </Link>
    </>
  );
}
