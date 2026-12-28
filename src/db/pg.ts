import pg from 'pg';
import type { Db } from './db.ts';

export function openPg(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  // Without this, a restart of Postgres would stop the whole process. The pool opens a new connection.
  pool.on('error', (e) => console.error(JSON.stringify({ event: 'database_connection_lost', message: e.message })));
  return {
    query: async <T>(sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows as T[],
    exec: async (sql) => void (await pool.query(sql)),
    close: () => pool.end(),
  };
}
