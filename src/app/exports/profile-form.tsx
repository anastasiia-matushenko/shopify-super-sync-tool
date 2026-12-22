import { Select } from '@/components/select';
import { exportFormats } from '@/server/exports';
import type { profiles, warehouses } from '@/server/schema';
import { saveProfile } from './actions';

type Warehouse = typeof warehouses.$inferSelect;
type Profile = typeof profiles.$inferSelect;
interface Group {
  id: string | null;
  name: string;
}

export function ProfileForm({
  profile,
  availableWarehouses,
  groups,
}: {
  profile?: Profile;
  availableWarehouses: Warehouse[];
  groups: Group[];
}) {
  const settings = profile?.settings;
  const locations = new Map(
    settings?.locations.map((location) => [
      location.warehouseId,
      location.shopifyLocation,
    ]),
  );
  const unavailable = [...locations.keys()].filter(
    (id) => !availableWarehouses.some((warehouse) => warehouse.id === id),
  );
  const knownGroups = new Set(groups.map((group) => group.id));
  const removedGroups =
    settings?.groupIds.filter((id) => !knownGroups.has(id)) ?? [];

  return (
    <form className="stack" action={saveProfile}>
      <input type="hidden" name="id" value={profile?.id ?? ''} />
      <div className="split">
        <label className="input-label">
          Profile name
          <input
            className="input"
            name="name"
            required
            maxLength={80}
            defaultValue={profile?.name}
            placeholder="Shopify storefront"
          />
        </label>
        <label className="input-label">
          Format
          <input
            className="input"
            readOnly
            value={exportFormats[profile?.format ?? 'shopify-v1'].title}
          />
        </label>
        <label className="input-label">
          Product language
          <Select name="locale" defaultValue={settings?.locale ?? 'uk'}>
            <option value="uk">Ukrainian</option>
            <option value="ru">Russian</option>
          </Select>
        </label>
        <label className="input-label">
          Shopify currency
          <input
            className="input"
            name="currency"
            required
            maxLength={3}
            minLength={3}
            defaultValue={settings?.currency ?? 'UAH'}
          />
        </label>
      </div>
      <details className="fieldset">
        <summary className="box-title">
          Prom product groups for CSV exports
        </summary>
        <p className="subtle mt-2">
          Select groups for the CSV download. An empty selection includes every
          active group.
        </p>
        <div className="warehouse-choices">
          {groups.map(
            (group) =>
              group.id && (
                <label className="check" key={group.id}>
                  <input
                    type="checkbox"
                    name="group"
                    value={group.id}
                    defaultChecked={settings?.groupIds.includes(group.id)}
                  />
                  {group.name || `Group ${group.id}`}
                </label>
              ),
          )}
          {removedGroups.map((id) => (
            <label className="check" key={id}>
              <input type="checkbox" name="group" value={id} defaultChecked />
              Group {id} (currently unavailable)
            </label>
          ))}
        </div>
      </details>
      <fieldset className="fieldset">
        <legend>Navkolo warehouses</legend>
        <p className="subtle">
          Check warehouses to include and enter their exact Shopify location
          names. Enabled stock warehouses mapped to the same location are added
          together.
        </p>
        {availableWarehouses.length ? (
          <div className="warehouse-choices">
            {availableWarehouses.map((warehouse) => (
              <div className="warehouse-choice" key={warehouse.id}>
                <label className="check">
                  <input
                    type="checkbox"
                    name="warehouse"
                    value={warehouse.id}
                    defaultChecked={locations.has(warehouse.id)}
                  />{' '}
                  {warehouse.name}
                </label>
                <input
                  className="input"
                  name={`location-${warehouse.id}`}
                  defaultValue={locations.get(warehouse.id) ?? ''}
                  placeholder="Shopify location"
                  aria-label={`Shopify location for ${warehouse.name}`}
                  maxLength={120}
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="subtle mt-3">
            Run a Navkolo stock sync to choose warehouses.
          </p>
        )}
        {unavailable.length > 0 && (
          <p className="subtle mt-3">
            Some saved warehouses are unavailable. Saving removes those
            mappings.
          </p>
        )}
      </fieldset>
      <div>
        <button className="btn btn-primary" type="submit">
          {profile ? 'Save profile' : 'Create export profile'}
        </button>
      </div>
    </form>
  );
}
