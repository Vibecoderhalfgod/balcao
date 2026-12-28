/** The small part of a Postgres client that the project needs. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, args?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

/** Two appointments overlap. Postgres refuses the second one, whatever the code did before. */
export const isOverlap = (e: unknown): boolean => (e as { code?: string })?.code === '23P01';
export const isDuplicate = (e: unknown): boolean => (e as { code?: string })?.code === '23505';
