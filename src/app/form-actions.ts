import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { validAdminAuthorization } from '@/server/admin';

export function redirectWithMessage(
  path: string,
  message: string,
  error = false,
): never {
  redirect(
    `${path}?${error ? 'error' : 'notice'}=${encodeURIComponent(message)}`,
  );
}

export async function requireAdmin() {
  if (!validAdminAuthorization((await headers()).get('authorization'))) {
    throw new Error('Administrator sign-in required.');
  }
}

export const providerId = z.string().regex(/^[1-9]\d{0,30}$/);
