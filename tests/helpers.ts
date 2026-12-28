import { clinic } from '../src/clinic.ts';
import type { Db } from '../src/db/db.ts';
import { openLite } from '../src/db/lite.ts';
import { SCHEMA } from '../src/db/schema.ts';
import { seed } from '../src/db/seed.ts';
import { Store } from '../src/store.ts';
import { rules } from '../src/assistant/rules.ts';
import type { Engine } from '../src/assistant/types.ts';
import { createApp, type Options } from '../src/server/app.ts';
import { Sessions, hashPassword } from '../src/server/auth.ts';

/** Monday 4 January 2027, 08:00 in Lisbon. */
export const NOW = new Date('2027-01-04T08:00:00Z');
const PASSWORD = 'uma palavra longa';
const hash = await hashPassword(PASSWORD);

/** Uses TEST_DATABASE_URL if it is set, so the same tests run on a real Postgres server. */
export async function openTestDb(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return openLite();
  const db = (await import('../src/db/pg.ts')).openPg(url);
  await db.exec('drop schema public cascade; create schema public');
  return db;
}

export async function setup(o: { engine?: Engine; now?: Date } & Partial<Options> = {}) {
  const db = await openTestDb();
  await db.exec(SCHEMA);
  await seed(db, clinic);
  const time = { now: o.now ?? NOW };
  const store = new Store(db, clinic, () => time.now);
  const app = createApp({
    store,
    engine: rules,
    sessions: new Sessions('s'.repeat(40), hash),
    origins: ['https://clinica.example'],
    secureCookie: false,
    clientIp: (c) => c.req.header('x-test-ip') ?? '1.1.1.1',
    ...o,
  });
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, headers: res.headers, body: (await res.json().catch(() => null)) as any };
  };
  const login = async () => {
    const r = await call('POST', '/api/session', { password: PASSWORD }, { 'x-test-ip': crypto.randomUUID() });
    return { cookie: r.headers.get('set-cookie')!.split(';')[0]! };
  };
  const ask = async (...turns: string[]) => {
    const messages: { role: string; content: string }[] = [];
    let last;
    for (const content of turns) {
      messages.push({ role: 'user', content });
      last = await call('POST', '/api/public/chat', { messages });
      messages.push({ role: 'assistant', content: last.body.reply ?? '-' });
    }
    return last!.body;
  };
  return { db, store, app, call, login, ask, time, close: () => db.close() };
}

export const booking = (o: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  serviceId: 'limpeza',
  staffId: 3,
  startsAt: '2027-01-05T10:00:00.000Z',
  name: 'Ana Dória',
  phone: '912 345 678',
  consent: true,
  source: 'assistant',
  ...o,
});
