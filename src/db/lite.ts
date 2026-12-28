import { PGlite, type PGliteOptions } from '@electric-sql/pglite';
import type { Db } from './db.ts';

/** Postgres compiled to WebAssembly: for tests, for a first run without a server, and for the browser demo. */
export async function openLite(options: PGliteOptions = {}): Promise<Db> {
  const lite = await PGlite.create(options);
  return {
    query: async <T>(sql: string, args: unknown[] = []) => (await lite.query<T>(sql, args as never[])).rows,
    exec: async (sql) => void (await lite.exec(sql)),
    close: () => lite.close(),
  };
}
