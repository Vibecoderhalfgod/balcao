import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { randomBytes } from 'node:crypto';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { clinic } from '../clinic.ts';
import { SCHEMA } from '../db/schema.ts';
import { seed } from '../db/seed.ts';
import type { Db } from '../db/db.ts';
import { Store } from '../store.ts';
import { claude } from '../assistant/claude.ts';
import { rules } from '../assistant/rules.ts';
import { createApp } from './app.ts';
import { Sessions, hashPassword } from './auth.ts';
import { emailNotifier } from './notify.ts';

const env = process.env;
const production = env.NODE_ENV === 'production';
const log = (event: string, data: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...data }));

export async function openDatabase(): Promise<Db> {
  if (env.DATABASE_URL) return (await import('../db/pg.ts')).openPg(env.DATABASE_URL);
  if (production) throw new Error('DATABASE_URL is missing');
  await mkdir('.data', { recursive: true });
  return (await import('../db/lite.ts')).openLite({ dataDir: '.data/pg' });
}

async function openSessions(): Promise<Sessions> {
  if (env.SESSION_SECRET && env.RECEPTION_PASSWORD_HASH)
    return new Sessions(env.SESSION_SECRET, env.RECEPTION_PASSWORD_HASH);
  if (production) throw new Error('SESSION_SECRET and RECEPTION_PASSWORD_HASH are missing');
  console.log('Reception password for local work: balcao');
  return new Sessions(randomBytes(32).toString('hex'), await hashPassword('balcao'));
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
};
const CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

if (import.meta.main) {
  const db = await openDatabase();
  await db.exec(SCHEMA);
  if (await seed(db, clinic)) log('seeded', { clinic: clinic.name });
  const engine = env.ANTHROPIC_API_KEY
    ? claude({ model: env.ASSISTANT_MODEL || 'claude-haiku-5-5', onUsage: (u) => log('model_usage', u) })
    : rules;
  const app = createApp({
    store: new Store(db, clinic),
    engine,
    sessions: await openSessions(),
    origins: (env.WIDGET_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    secureCookie: production,
    clientIp: (c) =>
      (env.TRUST_PROXY === '1'
        ? c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()
        : getConnInfo(c).remote.address) || 'unknown',
    notify:
      env.RESEND_API_KEY && env.EMAIL_FROM && env.EMAIL_TO
        ? emailNotifier({
            key: env.RESEND_API_KEY,
            from: env.EMAIL_FROM,
            to: env.EMAIL_TO.split(','),
            siteUrl: env.SITE_URL ?? '',
          })
        : undefined,
    chatDailyLimit: Number(env.CHAT_DAILY_LIMIT) || undefined,
    log,
  });

  const root = join(import.meta.dirname, '../../public');
  app.get('*', async (c) => {
    let path: string;
    try {
      path = normalize(decodeURIComponent(c.req.path));
    } catch {
      return c.text('Bad request', 400); // for example "%E0%A4%A"
    }
    if (path.includes('..') || path.includes('\0')) return c.text('Bad request', 400);
    const file = extname(path) ? path : join(path, 'index.html');
    if (!extname(path) && !path.endsWith('/')) return c.redirect(`${path}/`, 308);
    const headers = {
      'content-security-policy': CSP,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      ...(production ? { 'strict-transport-security': 'max-age=31536000' } : {}),
    };
    try {
      const cache = /\.(webp|woff2|wasm)$/.test(file) ? 'public, max-age=604800' : 'no-cache';
      // Other websites load the widget script.
      const cross: Record<string, string> =
        file === '/widget.js'
          ? { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' }
          : {};
      return c.body(await readFile(join(root, file)), 200, {
        ...headers,
        ...cross,
        'cache-control': cache,
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      });
    } catch {
      return c.body(await readFile(join(root, '404.html')).catch(() => 'Not found'), 404, {
        ...headers,
        'content-type': TYPES['.html']!,
      });
    }
  });

  const port = Number(env.PORT) || 3000;
  const server = serve({ fetch: app.fetch, port }, () =>
    log('listening', {
      url: `http://localhost:${port}`,
      engine: engine.name,
      database: env.DATABASE_URL ? 'postgres' : 'pglite',
    }),
  );
  const stop = () => server.close(() => void db.close().then(() => process.exit(0)));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
