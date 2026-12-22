'use server';

import { z } from 'zod';
import { updateVariantLink } from '@/server/catalog/matching';
import { providerId, redirectWithMessage, requireAdmin } from '../form-actions';

export async function updateMatch(data: FormData) {
  await requireAdmin();
  const input = z
    .object({ variantId: providerId, itemId: providerId.or(z.literal('')) })
    .safeParse({
      variantId: data.get('variantId'),
      itemId: data.get('itemId'),
    });
  if (!input.success) {
    redirectWithMessage(
      '/catalog',
      'Select a valid product and Navkolo item.',
      true,
    );
  }

  const { variantId, itemId } = input.data;
  const message = await updateVariantLink(variantId, itemId);
  if (message) {
    redirectWithMessage('/catalog', message, true);
  }

  redirectWithMessage(
    '/catalog',
    itemId ? 'Variant match saved.' : 'Variant match removed.',
  );
}
