'use server';

import { z } from 'zod';
import { ShopifyExportSizeError } from '@/exports/shopify';
import {
  ExportProfileError,
  persistExportProfile,
} from '@/server/export-profiles';
import { makeExport } from '@/server/exports';
import { providerId, redirectWithMessage, requireAdmin } from '../form-actions';

const profileFields = z.object({
  id: z.uuid().or(z.literal('')),
  name: z.string().trim().min(1).max(80),
  locale: z.enum(['uk', 'ru']),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  warehouseIds: z.array(providerId).max(100),
  groupIds: z.array(providerId).max(100),
});

export async function saveProfile(data: FormData) {
  await requireAdmin();
  const input = profileFields.safeParse({
    id: data.get('id') ?? '',
    name: data.get('name'),
    locale: data.get('locale'),
    currency: data.get('currency'),
    warehouseIds: data.getAll('warehouse'),
    groupIds: data.getAll('group'),
  });
  if (!input.success) {
    redirectWithMessage(
      '/exports',
      'Enter a profile name, a three-letter currency, and valid filters.',
      true,
    );
  }

  const { id, name, locale, currency, warehouseIds, groupIds } = input.data;
  const locations = [...new Set(warehouseIds)].map((warehouseId) => {
    const location = data.get(`location-${warehouseId}`);

    return {
      warehouseId,
      shopifyLocation: typeof location === 'string' ? location.trim() : '',
    };
  });

  try {
    await persistExportProfile(id, name, {
      locale,
      currency,
      groupIds: [...new Set(groupIds)],
      locations,
    });
  } catch (error) {
    if (error instanceof ExportProfileError) {
      redirectWithMessage('/exports', error.message, true);
    }

    throw error;
  }

  redirectWithMessage('/exports', 'Export profile saved.');
}

export async function generateExport(data: FormData) {
  await requireAdmin();
  const id = z.uuid().safeParse(data.get('id'));
  if (!id.success) {
    redirectWithMessage('/exports', 'Invalid export profile.', true);
  }

  let run;
  try {
    run = await makeExport(id.data);
  } catch (error) {
    if (error instanceof ShopifyExportSizeError) {
      redirectWithMessage('/exports', error.message, true);
    }

    throw error;
  }

  if (!run) {
    redirectWithMessage('/exports', 'Export profile not found.', true);
  }

  redirectWithMessage('/exports', 'Export generated.');
}
