import { ProviderError } from '@/integrations/http';
import {
  categoryOptions,
  listNavkoloCategories,
} from '@/server/catalog/navkolo-categories';
import { navkoloCatalogClient } from '@/server/catalog/navkolo-client';
import type { SelectOption } from './multi-select-form';

async function loadOptions(fetchOptions: () => Promise<SelectOption[]>) {
  try {
    return { options: await fetchOptions(), error: '' };
  } catch (error) {
    if (!(error instanceof ProviderError)) {
      throw error;
    }

    return { options: [], error: error.message };
  }
}

export async function loadNavkoloOptions() {
  const connection = navkoloCatalogClient();
  const [categories, warehouses] = await Promise.all([
    loadOptions(async () =>
      categoryOptions(await listNavkoloCategories(await connection)),
    ),
    loadOptions(async () => {
      const client = await connection;
      const rows = await client.warehouses();

      return rows
        .map(({ id, name }) => ({ value: id, label: name }))
        .sort((a, b) => a.label.localeCompare(b.label, 'uk'));
    }),
  ]);
  const canImportAll = await connection.then(
    () => true,
    () => false,
  );

  return { categories, warehouses, canImportAll };
}

export function savedOptions(
  options: SelectOption[],
  ids: string[],
  kind: 'category' | 'warehouse',
) {
  const byId = new Map(options.map((option) => [option.value, option]));

  return ids.map(
    (id) => byId.get(id) ?? { value: id, label: `Unavailable ${kind} (${id})` },
  );
}
