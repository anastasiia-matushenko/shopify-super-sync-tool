import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db } from '../src/server/db';

const database = db();
try {
  await migrate(database, { migrationsFolder: './drizzle' });
  console.log('Database migrations applied.');
} finally {
  await database.$client.end();
}
