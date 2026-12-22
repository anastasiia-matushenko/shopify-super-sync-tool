import { Section, Status } from '@/components/ui';
import { saveSelectedWarehouses, useAllWarehouses } from './actions';
import { MultiSelectForm, type SelectOption } from './multi-select-form';
import { savedOptions } from './options';

export function WarehouseScope({
  options,
  error,
  warehouseIds,
}: {
  options: SelectOption[];
  error: string;
  warehouseIds: string[];
}) {
  return (
    <div id="stock-warehouses">
      <Section
        title="Stock warehouses"
        actions={
          <Status tone="good">
            {warehouseIds.length
              ? `${warehouseIds.length} selected`
              : 'All warehouses'}
          </Status>
        }
      >
        <div className="panel-body stack">
          {error ? (
            <p className="notice notice-error" role="status">
              {error}
            </p>
          ) : options.length ? (
            <MultiSelectForm
              key={JSON.stringify(warehouseIds)}
              action={saveSelectedWarehouses}
              name="warehouseId"
              label="Warehouses"
              placeholder="Search or select warehouses…"
              description="Catalog stock adds up these warehouses. Shopify exports use these warehouses according to each profile’s location mappings."
              submitLabel="Save stock warehouses"
              options={options}
              selected={savedOptions(options, warehouseIds, 'warehouse')}
            />
          ) : (
            <p className="subtle">
              Navkolo has no warehouses available to select.
            </p>
          )}
          {warehouseIds.length > 0 && (
            <form action={useAllWarehouses}>
              <button type="submit" className="btn btn-secondary">
                Use all warehouses
              </button>
            </form>
          )}
        </div>
      </Section>
    </div>
  );
}
