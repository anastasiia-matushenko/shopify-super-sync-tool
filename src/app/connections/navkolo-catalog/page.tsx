import Link from 'next/link';
import { Header, Notice, Section, Status, type Search } from '@/components/ui';
import { getNavkoloCatalogSettings } from '@/server/catalog/navkolo-settings';
import {
  clearNavkoloProducts,
  importAllCategories,
  importSelectedCategories,
} from './actions';
import { MultiSelectForm } from './multi-select-form';
import { loadNavkoloOptions, savedOptions } from './options';
import { WarehouseScope } from './warehouse-scope';

export const metadata = { title: 'Navkolo catalog' };

export default async function NavkoloCatalog({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const [query, settings, { categories, warehouses, canImportAll }] =
    await Promise.all([
      searchParams,
      getNavkoloCatalogSettings(),
      loadNavkoloOptions(),
    ]);
  const { options, error } = categories;

  return (
    <>
      <Header title="Navkolo catalog">
        <Link className="btn btn-secondary" href="/connections">
          Back to Connections
        </Link>
      </Header>
      <Notice query={query} />
      <WarehouseScope {...warehouses} warehouseIds={settings.warehouseIds} />
      <Section
        title="Stock import scope"
        actions={
          <Status tone={settings.paused ? 'warn' : 'good'}>
            {settings.paused ? 'Polling paused' : 'Polling active'}
          </Status>
        }
      >
        <div className="panel-body stack">
          <p>
            Saved scope:{' '}
            {settings.categoryIds.length
              ? `${settings.categoryIds.length} selected categories`
              : 'All categories'}
          </p>
          {error ? (
            <p className="notice notice-error" role="status">
              {error}
            </p>
          ) : options.length ? (
            <MultiSelectForm
              key={JSON.stringify(settings.categoryIds)}
              action={importSelectedCategories}
              name="categoryId"
              label="Categories"
              placeholder="Search or select categories…"
              description="Selecting a parent category also imports products in all of its subcategories."
              submitLabel="Save and import selected categories"
              options={options}
              selected={savedOptions(options, settings.categoryIds, 'category')}
            />
          ) : (
            <p className="subtle">
              Navkolo has no categories available to select.
            </p>
          )}
          {canImportAll && (
            <form action={importAllCategories}>
              <button className="btn btn-secondary" type="submit">
                Import all categories
              </button>
            </form>
          )}
        </div>
      </Section>
      <Section title="Clear local Navkolo products">
        <form action={clearNavkoloProducts} className="panel-body stack">
          <p className="subtle">
            Remove the local Navkolo products, stock and SKU matches. Stock
            polling pauses until you start an import above.
          </p>
          <label className="check">
            <input type="checkbox" name="confirm" required />
            Clear the local snapshot, including any manual SKU matches
          </label>
          <div>
            <button type="submit" className="btn btn-secondary">
              Clear local products
            </button>
          </div>
        </form>
      </Section>
    </>
  );
}
