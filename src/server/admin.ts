import { createHash, timingSafeEqual } from 'node:crypto';

function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

export function validAdminAuthorization(header: string | null) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || !header?.startsWith('Basic ')) {
    return false;
  }

  const provided = Buffer.from(header.slice(6), 'base64').toString('utf8');
  const expected = `${process.env.ADMIN_USERNAME || 'admin'}:${password}`;

  return timingSafeEqual(digest(provided), digest(expected));
}
