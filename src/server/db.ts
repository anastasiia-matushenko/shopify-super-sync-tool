import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { env } from './config';

function connect() {
  return drizzle(new Pool({ connectionString: env().DATABASE_URL, max: 8 }), {
    schema,
  });
}

const globalDb = globalThis as typeof globalThis & {
  syncServiceDb?: ReturnType<typeof connect>;
};

export function db() {
  return (globalDb.syncServiceDb ??= connect());
}

export type Transaction = Parameters<
  Parameters<ReturnType<typeof db>['transaction']>[0]
>[0];
