import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/server/db';
import { validAdminAuthorization } from '@/server/admin';
import { exports } from '@/server/schema';

const files = {
  products: exports.productCsv,
  inventory: exports.inventoryCsv,
  report: exports.reportCsv,
};
const fileName = z.enum(['products', 'inventory', 'report']);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; file: string }> },
) {
  if (!validAdminAuthorization(request.headers.get('authorization'))) {
    return new Response('Administrator sign-in required.', { status: 401 });
  }

  const { id, file } = await params;
  const parsed = fileName.safeParse(file);
  if (!parsed.success || !z.uuid().safeParse(id).success) {
    return new Response('Export file not found.', { status: 404 });
  }

  const [result] = await db()
    .select({ csv: files[parsed.data] })
    .from(exports)
    .where(eq(exports.id, id));
  if (!result?.csv) {
    return new Response('Export file not found.', { status: 404 });
  }

  return new Response(result.csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="shopify-${parsed.data}-${id.slice(0, 8)}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
