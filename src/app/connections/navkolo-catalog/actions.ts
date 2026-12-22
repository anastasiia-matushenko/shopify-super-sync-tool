'use server';

import { z } from 'zod';
import { ProviderError } from '@/integrations/http';
import { listNavkoloCategories } from '@/server/catalog/navkolo-categories';
import { navkoloCatalogClient } from '@/server/catalog/navkolo-client';
import {
  clearLocalNavkoloCatalog,
  queueNavkoloCatalogImport,
  saveStockWarehouses,
} from '@/server/catalog/navkolo-settings';
import {
  providerId,
  redirectWithMessage,
  requireAdmin,
} from '../../form-actions';

const path = '/connections/navkolo-catalog';

async function validateImport(categoryIds: string[]) {
  try {
    const client = await navkoloCatalogClient();
    if (categoryIds.length) {
      const available = new Set(
        (await listNavkoloCategories(client)).map(({ id }) => id),
      );
      if (categoryIds.some((id) => !available.has(id))) {
        redirectWithMessage(
          path,
          'Remove unavailable categories before importing.',
          true,
        );
      }
    }
  } catch (error) {
    if (error instanceof ProviderError) {
      redirectWithMessage(path, error.message, true);
    }

    throw error;
  }
}

export async function importSelectedCategories(data: FormData) {
  await requireAdmin();
  const selected = z
    .array(providerId)
    .min(1)
    .safeParse(data.getAll('categoryId'));
  if (!selected.success) {
    redirectWithMessage(path, 'Choose at least one Navkolo category.', true);
  }

  const categoryIds = [...new Set(selected.data)];
  await validateImport(categoryIds);
  await queueNavkoloCatalogImport(categoryIds);
  redirectWithMessage(
    path,
    'Category selection saved. Navkolo stock import queued.',
  );
}

export async function importAllCategories() {
  await requireAdmin();
  await validateImport([]);
  await queueNavkoloCatalogImport([]);
  redirectWithMessage(path, 'Navkolo stock import for all categories queued.');
}

export async function saveSelectedWarehouses(data: FormData) {
  await requireAdmin();
  const selected = z
    .array(providerId)
    .min(1)
    .safeParse(data.getAll('warehouseId'));
  if (!selected.success) {
    redirectWithMessage(path, 'Choose at least one Navkolo warehouse.', true);
  }

  const warehouseIds = [...new Set(selected.data)];
  try {
    const client = await navkoloCatalogClient();
    const available = new Set((await client.warehouses()).map(({ id }) => id));
    if (warehouseIds.some((id) => !available.has(id))) {
      redirectWithMessage(
        path,
        'Remove unavailable warehouses before saving.',
        true,
      );
    }
  } catch (error) {
    if (error instanceof ProviderError) {
      redirectWithMessage(path, error.message, true);
    }

    throw error;
  }

  await saveStockWarehouses(warehouseIds);
  redirectWithMessage(path, 'Stock warehouse selection saved.');
}

export async function useAllWarehouses() {
  await requireAdmin();
  await saveStockWarehouses([]);
  redirectWithMessage(path, 'Stock totals now use all available warehouses.');
}

export async function clearNavkoloProducts(data: FormData) {
  await requireAdmin();
  if (data.get('confirm') !== 'on') {
    redirectWithMessage(path, 'Confirm the local catalog reset first.', true);
  }

  await clearLocalNavkoloCatalog(true);
  redirectWithMessage(
    path,
    'Local Navkolo catalog cleared. Stock polling is paused.',
  );
}
