'use client';

import { useState } from 'react';
import { Select } from '@/components/select';
import type { CharacteristicSource } from '@/domain/characteristic-mapping';
import type { ShopifyMetafieldDefinition } from '@/integrations/shopify-admin/characteristic-definitions';
import { savePromMapping } from './actions';

const types = [
  ['single_line_text_field', 'Single-line text'],
  ['multi_line_text_field', 'Multi-line text'],
  ['list.single_line_text_field', 'List of text values'],
  ['boolean', 'True or false'],
  ['number_integer', 'Integer'],
  ['number_decimal', 'Decimal'],
  ['weight', 'Weight'],
  ['volume', 'Volume'],
  ['json', 'JSON'],
  ['url', 'URL'],
] as const;

export function MappingForm({
  sources,
  destinations,
}: {
  sources: CharacteristicSource[];
  destinations: ShopifyMetafieldDefinition[];
}) {
  const [search, setSearch] = useState('');
  const [sourceKey, setSourceKey] = useState('');
  const [destination, setDestination] = useState('');
  const [type, setType] = useState('single_line_text_field');
  const query = search.trim().toLowerCase();
  const visible = sources.filter(
    ({ key, label }) =>
      key === sourceKey || label.toLowerCase().includes(query),
  );
  const selected = sources.find(({ key }) => key === sourceKey);
  const selectedType =
    destination === 'new'
      ? type
      : destinations.find(
          (definition) =>
            `${definition.namespace}.${definition.key}` === destination,
        )?.type.name;
  const measurement = selectedType === 'volume' || selectedType === 'weight';

  return (
    <form action={savePromMapping} className="panel-body stack">
      <div className="split">
        <div className="stack">
          <label className="input-label">
            Search Prom fields
            <input
              className="input"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className="input-label">
            Prom source
            <Select
              name="sourceKey"
              required
              value={sourceKey}
              onChange={(event) => setSourceKey(event.target.value)}
            >
              <option value="">Choose a field</option>
              {visible.map(({ key, label, count }) => (
                <option value={key} key={key}>
                  {label} ({count})
                </option>
              ))}
            </Select>
          </label>
          {selected?.examples.length ? (
            <p className="subtle">
              Examples from the feed: {selected.examples.join(' · ')}
            </p>
          ) : null}
        </div>
        <div className="stack">
          <label className="input-label">
            Shopify destination
            <Select
              name="destination"
              required
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            >
              <option value="">Choose a destination</option>
              <option value="vendor">Product vendor</option>
              <option value="new">Create a product metafield</option>
              {destinations.map(({ namespace, key, name, type }) => (
                <option
                  key={`${namespace}.${key}`}
                  value={`${namespace}.${key}`}
                >
                  {name} · {namespace}.{key} ({type.name})
                </option>
              ))}
            </Select>
          </label>
          {destination === 'new' && (
            <div className="stack">
              <label className="input-label">
                Field name{' '}
                <input
                  className="input"
                  name="label"
                  required
                  maxLength={255}
                />
              </label>
              <label className="input-label">
                Namespace{' '}
                <input
                  className="input"
                  name="namespace"
                  defaultValue="prom_sync"
                  required
                />
              </label>
              <label className="input-label">
                Key{' '}
                <input className="input" name="key" required maxLength={64} />
              </label>
              <label className="input-label">
                Shopify field type
                <Select
                  name="type"
                  value={type}
                  onChange={(event) => setType(event.target.value)}
                >
                  {types.map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="check">
                <input type="checkbox" name="pin" defaultChecked /> Pin to the
                product editor
              </label>
            </div>
          )}
          {measurement && (
            <label className="input-label">
              Default unit when Prom omits one
              <Select name="defaultUnit">
                <option value="">Use the unit from Prom</option>
                {selectedType === 'volume' ? (
                  <>
                    <option value="milliliters">Milliliters</option>
                    <option value="liters">Liters</option>
                  </>
                ) : (
                  <>
                    <option value="grams">Grams</option>
                    <option value="kilograms">Kilograms</option>
                  </>
                )}
              </Select>
            </label>
          )}
        </div>
      </div>
      <div>
        <button className="btn btn-primary" type="submit">
          Save mapping
        </button>
      </div>
    </form>
  );
}
