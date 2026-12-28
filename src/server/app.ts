import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import * as z from 'zod';
import { runAssistant, type Log } from '../assistant/run.ts';
import type { Engine } from '../assistant/types.ts';
import { addDays, isDay, momentLabel } from '../core/time.ts';
import { clean } from '../core/text.ts';
import { parsePhone } from '../core/phone.ts';
import { isDuplicate, isOverlap } from '../db/db.ts';
import type { Appointment, ServiceRow, Store } from '../store.ts';
import { sha256, type Sessions } from './auth.ts';

export type Options = {
  store: Store;
  engine: Engine;
  /** null opens reception without a password. Only the browser demo does this. */
  sessions: Sessions | null;
  /** Websites that can embed the widget. */
  origins: string[];
  secureCookie?: boolean;
  clientIp?: (c: Context) => string;
  notify?: (n: { kind: 'booking' | 'callback'; service?: string; when?: string }) => Promise<void>;
  log?: Log;
  chatDailyLimit?: number;
};

const id = z.uuid();
const day = z.string().refine(isDay, 'Data inválida.');
const name = z
  .string()
  .transform(clean)
  .pipe(z.string().regex(/^\p{L}[\p{L}'’ .-]{1,59}$/u, 'Escreva o seu nome, só com letras.'));
const phone = z
  .string()
  .max(40)
  .transform(
    (v, c) =>
      parsePhone(v) ??
      (c.addIssue({ code: 'custom', message: 'Escreva um número com 9 dígitos, ou com o indicativo do país.' }),
      z.NEVER),
  );
const consent = z.literal(true, 'Precisamos da sua autorização para o contactar.');
const source = z.enum(['assistant', 'site']);
const start = z.iso.datetime().transform((s) => new Date(s));

const Chat = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1) }))
    .min(1)
    .max(80),
});
const Booking = z.object({
  id,
  serviceId: z.string(),
  staffId: z.int(),
  startsAt: start,
  name,
  phone,
  consent,
  source,
});
const Callback = z.object({ id, name, phone, consent, source });
const StaffBooking = z.object({ id, serviceId: z.string(), staffId: z.int(), startsAt: start, name, phone });
const Change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm'), version: z.int() }),
  z.object({ action: z.literal('cancel'), version: z.int() }),
  z.object({ action: z.literal('move'), version: z.int(), staffId: z.int(), startsAt: start }),
]);
const Answer = z.object({
  question: z.string().transform(clean).pipe(z.string().min(5, 'Escreva a pergunta.').max(200)),
  answer: z.string().transform(clean).pipe(z.string().min(5, 'Escreva a resposta.').max(600)),
  questionId: z.int().optional(),
});

class Problem extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 429;
  readonly fields?: Record<string, string>;
  constructor(status: Problem['status'], message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}
async function read<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  if (!c.req.header('content-type')?.startsWith('application/json')) throw new Problem(400, 'Pedido inválido.');
  const text = await c.req.text();
  if (text.length > 60_000) throw new Problem(400, 'Pedido demasiado grande.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Problem(400, 'Pedido inválido.');
  }
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[String(i.path[0] ?? 'form')] ??= i.message;
  throw new Problem(422, 'Verifique os campos assinalados.', fields);
}

const TAKEN = 'Essa hora acabou de ser ocupada. Escolha outra.';
const CHANGED = 'Outra pessoa alterou esta marcação. Os dados foram actualizados.';

export function createApp(o: Options) {
  const { store, log = () => {} } = o;
  const { tz, booking, phone: clinicPhone } = store.clinic;
  const app = new Hono();

  app.onError((e, c) => {
    if (e instanceof Problem) return c.json({ error: e.message, fields: e.fields }, e.status);
    log('error', { path: c.req.path, message: e.message });
    return c.json({ error: 'Ocorreu um erro. Tente de novo dentro de momentos.' }, 500);
  });
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('cache-control', 'no-store');
  });

  const limit = async (c: Context, kind: string, max: number, seconds: number, message: string) => {
    const who = await sha256(`${kind}|${o.clientIp?.(c) ?? 'local'}`);
    if ((await store.hit(`${kind}:${who.slice(0, 22)}`, seconds)) > max) throw new Problem(429, message);
  };
  const service = async (serviceId: string, all = false): Promise<ServiceRow> => {
    const s = (await store.services(all)).find((x) => x.id === serviceId);
    if (!s) throw new Problem(422, 'Escolha um serviço da lista.', { serviceId: 'Escolha um serviço da lista.' });
    return s;
  };
  const notify = async (n: Parameters<NonNullable<Options['notify']>>[0]) => {
    try {
      await o.notify?.(n);
    } catch (e) {
      log('notify_failed', { message: (e as Error).message }); // the request is safe in the database
    }
  };

  // ---- Public: the widget ----
  app.use(
    '/api/public/*',
    cors({
      origin: (origin) => (o.origins.includes(origin) ? origin : null),
      allowHeaders: ['content-type', 'x-booking-token'],
    }),
  );

  app.get('/api/public/clinic', async (c) => {
    const services = await store.services();
    return c.json({
      name: store.clinic.name,
      phone: clinicPhone,
      engine: o.engine.name,
      cancelHours: booking.cancelHours,
      services: services.map((s) => ({
        id: s.id,
        name: s.name,
        price: s.price,
        minutes: s.minutes,
        needsAssessment: s.needs_assessment,
      })),
    });
  });

  app.post('/api/public/chat', async (c) => {
    const { messages } = await read(c, Chat);
    await limit(c, 'chat', 60, 3600, `Já trocámos muitas mensagens. Ligue-nos: ${clinicPhone}.`);
    if ((await store.hit('chat-all', 86_400)) > (o.chatDailyLimit ?? 2000))
      throw new Problem(429, `O assistente está indisponível hoje. Ligue-nos: ${clinicPhone}.`);
    const recent = messages
      .slice(-24)
      .map((m) => ({ role: m.role, content: m.content.slice(0, m.role === 'user' ? 500 : 1200) }));
    while (recent[0]?.role === 'assistant') recent.shift();
    if (recent.at(-1)?.role !== 'user') throw new Problem(400, 'Pedido inválido.');
    return c.json(await runAssistant(o.engine, recent, store, log));
  });

  app.get('/api/public/slots', async (c) => {
    const s = await service(c.req.query('service') ?? '');
    const from = day.safeParse(c.req.query('from')).data ?? store.today();
    const [slots, staff] = await Promise.all([store.slots(s, from, addDays(from, 13)), store.staff()]);
    const names = new Map(staff.map((p) => [p.id, p.name]));
    return c.json({
      slots: slots.map((x) => ({
        staffId: x.staffId,
        staff: names.get(x.staffId),
        startsAt: x.startsAt,
        label: momentLabel(x.startsAt, tz),
      })),
    });
  });

  app.post('/api/public/bookings', async (c) => {
    const b = await read(c, Booking);
    await limit(c, 'booking', 6, 3600, 'Recebemos muitos pedidos deste endereço. Ligue-nos.');
    const s = await service(b.serviceId);
    const token = await sha256(`${b.id}|booking`); // the same request gives the same token, so a retry is safe
    const tokenHash = await sha256(token);
    const done = { token, label: momentLabel(b.startsAt, tz), service: s.name };
    if (await store.appointmentByToken(tokenHash)) return c.json(done, 201);
    if (!(await store.isFree(s, b.staffId, b.startsAt))) throw new Problem(409, TAKEN);
    try {
      await store.addAppointment({ ...b, service: s, status: 'requested', tokenHash });
    } catch (e) {
      if (isOverlap(e)) throw new Problem(409, TAKEN);
      if (isDuplicate(e)) return c.json(done, 201);
      throw e;
    }
    log('booking', { service: s.id, source: b.source });
    await notify({ kind: 'booking', service: s.name, when: done.label });
    return c.json(done, 201);
  });

  const mine = async (c: Context): Promise<Appointment> => {
    await limit(c, 'mine', 60, 3600, 'Tente mais tarde.');
    const a = await store.appointmentByToken(await sha256(c.req.header('x-booking-token') ?? ''));
    if (!a) throw new Problem(404, 'Não encontrei esta marcação.');
    return a;
  };
  const canCancel = (a: Appointment) =>
    a.status !== 'cancelled' && a.starts_at.getTime() - store.now().getTime() > booking.cancelHours * 3_600_000;
  app.get('/api/public/bookings/mine', async (c) => {
    const a = await mine(c);
    return c.json({
      service: a.service,
      label: momentLabel(a.starts_at, tz),
      staff: a.staff,
      status: a.status,
      past: a.starts_at < store.now(),
      canCancel: canCancel(a),
    });
  });
  app.delete('/api/public/bookings/mine', async (c) => {
    const a = await mine(c);
    if (!canCancel(a)) throw new Problem(409, `Já não é possível cancelar aqui. Ligue-nos: ${clinicPhone}.`);
    if (!(await store.setStatus(a.id, a.version, 'cancelled'))) throw new Problem(409, 'Tente de novo.');
    return c.json({ ok: true });
  });

  app.post('/api/public/callbacks', async (c) => {
    const b = await read(c, Callback);
    await limit(c, 'callback', 6, 3600, 'Recebemos muitos pedidos deste endereço. Ligue-nos.');
    if ((await store.addCallback(b)).length) await notify({ kind: 'callback' });
    return c.json({ ok: true }, 201);
  });

  // ---- Reception ----
  const sameOrigin = (c: Context) => {
    const origin = c.req.header('origin');
    if (!origin) return true;
    // A sandboxed page sends the text "null", which is not a URL.
    return URL.canParse(origin) && new URL(origin).host === (c.req.header('host') ?? new URL(c.req.url).host);
  };
  app.post('/api/session', async (c) => {
    if (!o.sessions) return c.json({ ok: true });
    if (!sameOrigin(c)) throw new Problem(403, 'Origem inválida.');
    await limit(c, 'login', 8, 900, 'Muitas tentativas. Espere 15 minutos.');
    const { password } = await read(c, z.object({ password: z.string().max(200) }));
    if (!(await o.sessions.check(password))) throw new Problem(401, 'A palavra-passe não está correcta.');
    const s = await o.sessions.open(store.now());
    setCookie(c, 'balcao', s.value, {
      httpOnly: true,
      sameSite: 'Strict',
      secure: o.secureCookie ?? true,
      path: '/',
      maxAge: s.maxAge,
    });
    return c.json({ ok: true });
  });
  app.delete('/api/session', (c) => {
    deleteCookie(c, 'balcao', { path: '/' });
    return c.json({ ok: true });
  });

  const desk = new Hono();
  desk.use('*', async (c, next) => {
    if (o.sessions && !(await o.sessions.valid(getCookie(c, 'balcao'), store.now())))
      throw new Problem(401, 'Inicie sessão.');
    if (c.req.method !== 'GET' && o.sessions && !sameOrigin(c)) throw new Problem(403, 'Origem inválida.');
    await next();
  });
  desk.get('/setup', async (c) =>
    c.json({
      clinic: store.clinic.name,
      tz,
      today: store.today(),
      open: !o.sessions,
      staff: await store.staff(),
      services: await store.services(true),
      shifts: await store.shifts(),
    }),
  );
  desk.get('/agenda', async (c) => {
    const d = day.safeParse(c.req.query('day')).data ?? store.today();
    const closures = (await store.closures()).filter((x) => x.day === d);
    return c.json({
      day: d,
      holiday: store.clinic.holidays(Number(d.slice(0, 4))).includes(d),
      closures,
      appointments: await store.agenda(d),
    });
  });
  desk.get('/inbox', async (c) => {
    const [requested, callbacks, questions] = await Promise.all([
      store.requested(),
      store.callbacks(),
      store.questions(),
    ]);
    return c.json({ requested, callbacks, questions });
  });
  desk.get('/slots', async (c) => {
    const s = await service(c.req.query('service') ?? '', true);
    const from = day.safeParse(c.req.query('from')).data ?? store.today();
    const exclude = id.safeParse(c.req.query('exclude')).data;
    return c.json({ slots: await store.slots(s, from, from, { exclude, notice: 0 }) });
  });
  desk.post('/appointments', async (c) => {
    const b = await read(c, StaffBooking);
    const s = await service(b.serviceId, true);
    if (!(await store.isFree(s, b.staffId, b.startsAt, { notice: 0 }))) throw new Problem(409, TAKEN);
    try {
      await store.addAppointment({ ...b, service: s, status: 'confirmed', source: 'reception', tokenHash: null });
    } catch (e) {
      if (isOverlap(e)) throw new Problem(409, TAKEN);
      if (!isDuplicate(e)) throw e;
    }
    return c.json({ ok: true }, 201);
  });
  desk.patch('/appointments/:id', async (c) => {
    const change = await read(c, Change);
    const a = id.safeParse(c.req.param('id')).success ? await store.appointment(c.req.param('id')) : undefined;
    if (!a) throw new Problem(404, 'Esta marcação já não existe.');
    let ok: boolean;
    if (change.action === 'move') {
      const s = await service(a.service_id, true);
      if (!(await store.isFree(s, change.staffId, change.startsAt, { exclude: a.id, notice: 0 })))
        throw new Problem(409, TAKEN);
      try {
        ok = await store.move(a.id, change.version, s, change.staffId, change.startsAt);
      } catch (e) {
        if (isOverlap(e)) throw new Problem(409, TAKEN);
        throw e;
      }
    } else ok = await store.setStatus(a.id, change.version, change.action === 'confirm' ? 'confirmed' : 'cancelled');
    if (!ok) throw new Problem(409, CHANGED);
    return c.json({ appointment: await store.appointment(a.id) });
  });
  desk.delete('/appointments/:id', async (c) => {
    if (id.safeParse(c.req.param('id')).success) await store.erase(c.req.param('id'));
    return c.json({ ok: true });
  });
  desk.post('/callbacks/:id/done', async (c) => {
    if (id.safeParse(c.req.param('id')).success) await store.closeCallback(c.req.param('id'));
    return c.json({ ok: true });
  });
  desk.post('/questions/:id/dismiss', async (c) => {
    await store.closeQuestion(Number(c.req.param('id')) || 0, 'dismissed');
    return c.json({ ok: true });
  });
  desk.get('/answers', async (c) => c.json({ answers: await store.answers() }));
  desk.post('/answers', async (c) => {
    const a = await read(c, Answer);
    await store.addAnswer(a.question, a.answer);
    if (a.questionId) await store.closeQuestion(a.questionId, 'answered');
    return c.json({ ok: true }, 201);
  });
  desk.put('/answers/:id', async (c) => {
    const a = await read(c, Answer);
    if (!(await store.editAnswer(Number(c.req.param('id')) || 0, a.question, a.answer)).length)
      throw new Problem(404, 'Esta resposta já não existe.');
    return c.json({ ok: true });
  });
  desk.delete('/answers/:id', async (c) => {
    await store.removeAnswer(Number(c.req.param('id')) || 0);
    return c.json({ ok: true });
  });
  desk.patch('/services/:id', async (c) => {
    const s = await read(
      c,
      z.object({
        price: z.string().transform(clean).pipe(z.string().min(1, 'Escreva o preço.').max(40)),
        active: z.boolean(),
      }),
    );
    if (!(await store.editService(c.req.param('id'), s.price, s.active)).length)
      throw new Problem(404, 'Este serviço não existe.');
    return c.json({ ok: true });
  });
  desk.get('/closures', async (c) => c.json({ closures: await store.closures() }));
  desk.post('/closures', async (c) => {
    const x = await read(
      c,
      z.object({ day, staffId: z.int().nullable(), reason: z.string().transform(clean).pipe(z.string().max(80)) }),
    );
    await store.addClosure(x.day, x.staffId, x.reason);
    const affected = (await store.agenda(x.day)).filter((a) => x.staffId === null || a.staff_id === x.staffId).length;
    return c.json({ affected }, 201);
  });
  desk.delete('/closures/:id', async (c) => {
    await store.removeClosure(Number(c.req.param('id')) || 0);
    return c.json({ ok: true });
  });
  app.route('/api/desk', desk);
  app.notFound((c) => c.json({ error: 'Não existe.' }, 404));
  return app;
}
