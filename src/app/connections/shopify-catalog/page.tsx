import Link from 'next/link';
import { Select } from '@/components/select';
import {
  Header,
  Notice,
  Section,
  Status,
  formatDate,
  type Search,
} from '@/components/ui';
import { ProviderError } from '@/integrations/http';
import { readPromGroups } from '@/integrations/prom-groups';
import { connectionSettings } from '@/server/connections';
import { db } from '@/server/db';
import { planGroups } from '@/server/shopify-catalog/group-tree';
import { getShopifyCatalogSettings } from '@/server/shopify-catalog/settings';
import { saveCatalogSettings } from './actions';
import { ShopifyCatalogPreview } from './preview';
import { VisibilityFields } from './visibility-fields';

export const metadata = { title: 'Shopify catalog sync' };
const path = '/connections/shopify-catalog';

async function groupOptions(
  settings: Awaited<ReturnType<typeof connectionSettings>>,
) {
  if (!settings.PROM_API_TOKEN) {
    return {
      options: [],
      error: 'Add a Prom API token to choose a catalog branch.',
    };
  }

  try {
    const groups = await readPromGroups(
      settings.PROM_API_BASE_URL,
      settings.PROM_API_TOKEN,
      settings.PROM_LOCALE,
    );
    const { paths } = planGroups(groups, null);

    return {
      options: [...paths]
        .map(([id, path]) => ({
          id,
          label: path.map(({ name }) => name).join(' / '),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'uk')),
      error: '',
    };
  } catch (error) {
    if (!(error instanceof ProviderError)) {
      throw error;
    }

    return { options: [], error: error.message };
  }
}

export default async function ShopifyCatalogPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const [query, source, settings, profiles, latest] = await Promise.all([
    searchParams,
    connectionSettings(),
    getShopifyCatalogSettings(),
    db().query.profiles.findMany({
      orderBy: (profile, { asc }) => asc(profile.name),
    }),
    db().query.runs.findFirst({
      where: (run, { eq }) => eq(run.importer, 'shopify-catalog'),
      orderBy: (run, { desc }) => desc(run.createdAt),
    }),
  ]);
  const groups = await groupOptions(source);
  const credentials = Boolean(
    source.SHOPIFY_SHOP_DOMAIN && source.SHOPIFY_WEBHOOK_SECRET,
  );
  const canSave = credentials && profiles.length > 0 && !groups.error;
  const hasSavedTarget =
    settings && settings.shop === source.SHOPIFY_SHOP_DOMAIN;

  return (
    <>
      <Header
        title="Shopify catalog sync"
        description="Sync Prom collections, navigation, products and Navkolo inventory through Shopify Admin GraphQL."
      >
        <Link className="btn btn-secondary" href="/connections">
          Back to Connections
        </Link>
      </Header>
      <Notice query={query} />
      <Section
        title="Sync target"
        actions={
          <Status
            tone={hasSavedTarget && settings.scheduled ? 'good' : 'muted'}
          >
            {hasSavedTarget && settings.scheduled
              ? 'Schedule enabled'
              : 'Manual sync'}
          </Status>
        }
      >
        <div className="panel-body stack">
          {!credentials && (
            <p>
              Save the development store’s myshopify.com domain and app client
              secret in{' '}
              <Link className="text-link" href="/connections">
                Connections
              </Link>
              .
            </p>
          )}
          {!profiles.length && (
            <p>
              Create an{' '}
              <Link className="text-link" href="/exports">
                export profile
              </Link>{' '}
              with your store currency and stock location mappings.
            </p>
          )}
          {groups.error && (
            <p className="notice notice-error" role="status">
              {groups.error}
            </p>
          )}
          <form action={saveCatalogSettings} className="stack">
            <label className="input-label max-w-lg">
              Shopify app client ID
              <input
                className="input"
                name="clientId"
                required
                defaultValue={hasSavedTarget ? settings.clientId : ''}
                maxLength={128}
                autoComplete="off"
              />
            </label>
            <label className="input-label max-w-lg">
              Export profile
              <Select
                name="profileId"
                required
                defaultValue={settings?.profileId ?? ''}
              >
                <option value="">Choose a profile</option>
                {profiles.map(({ id, name }) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="input-label max-w-lg">
              Prom branch
              <Select
                name="groupId"
                required
                defaultValue={settings ? (settings.groupId ?? 'all') : ''}
              >
                <option value="">Choose a branch</option>
                <option value="all">All Prom groups</option>
                {groups.options.map(({ id, label }) => (
                  <option value={id} key={id}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <VisibilityFields
              settings={hasSavedTarget ? settings : undefined}
              clientSecret={source.SHOPIFY_WEBHOOK_SECRET}
            />
            <label className="check">
              <input
                type="checkbox"
                name="scheduled"
                defaultChecked={hasSavedTarget && settings.scheduled}
                disabled={!hasSavedTarget}
              />{' '}
              Keep this scope synced on the Shopify polling schedule
            </label>
            <div className="button-row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!canSave}
              >
                Save sync settings
              </button>
              {hasSavedTarget && (
                <Link
                  className="btn btn-secondary"
                  href={path + '?preview=1'}
                  prefetch={false}
                >
                  Preview saved sync
                </Link>
              )}
            </div>
          </form>
        </div>
      </Section>
      {query.preview === '1' && hasSavedTarget && <ShopifyCatalogPreview />}
      {latest && (
        <Section title="Latest Shopify sync">
          <div className="panel-body stack">
            <p>
              {latest.status} ·{' '}
              {formatDate(latest.finishedAt ?? latest.createdAt)}
              {latest.count === null ? '' : ` · ${latest.count} products`}
            </p>
            {latest.error && <p className="subtle">{latest.error}</p>}
          </div>
        </Section>
      )}
    </>
  );
}
