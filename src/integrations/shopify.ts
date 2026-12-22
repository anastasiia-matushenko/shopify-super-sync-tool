import { createHmac, timingSafeEqual } from 'node:crypto';

export function validShopifySignature(
  body: Buffer,
  header: string | null,
  secret: string,
) {
  if (!header || !/^[A-Za-z0-9+/]{43}=$/.test(header)) {
    return false;
  }

  const signature = Buffer.from(header, 'base64');
  const expected = createHmac('sha256', secret).update(body).digest();

  return (
    signature.length === expected.length && timingSafeEqual(signature, expected)
  );
}
