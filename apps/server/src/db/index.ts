import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js';
import { migrate as migratePg } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import * as schema from './schema.js';

export type Db = ReturnType<typeof drizzlePglite<typeof schema>>;
export { schema };

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

/**
 * `postgres://...` connects to Postgres (production). `memory://` or an empty URL uses an in-process
 * PGlite database (tests, quick local dev). `file:path` uses a PGlite directory.
 * Migrations are always applied on start.
 */
export async function createDb(url: string): Promise<{ db: Db; close: () => Promise<void> }> {
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    const client = postgres(url, { max: 10 });
    const db = drizzlePg(client, { schema });
    await migratePg(db, { migrationsFolder });
    // The two drizzle drivers share the same query API; callers only use that common surface.
    return { db: db as unknown as Db, close: () => client.end() };
  }
  const dir = url.startsWith('file:') ? url.slice(5) : undefined;
  if (dir) mkdirSync(dirname(dir), { recursive: true });
  const client = new PGlite(dir);
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder });
  return { db, close: () => client.close() };
}
