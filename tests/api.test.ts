import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { booking, setup } from './helpers.ts';

type App = Awaited<ReturnType<typeof setup>>;

describe('booking', () => {
  let t: App;
  before(async () => void (t = await setup()));
  after(() => t.close());
  const post = (b: unknown, ip: string = crypto.randomUUID()) =>
    t.call('POST', '/api/public/bookings', b, { 'x-test-ip': ip });

  it('shows only real times', async () => {
    const { body } = await t.call('GET', '/api/public/slots?service=limpeza&from=2027-01-05');
    assert.equal(body.slots[0].startsAt, '2027-01-05T10:00:00.000Z');
    assert.equal(body.slots[0].staff, 'Rita Sarmento');
  });
  it('saves a request and takes the time', async () => {
    const b = booking();
    const first = await post(b);
    assert.equal(first.status, 201);
    assert.equal(first.body.label, 'terça-feira, 5 de janeiro, às 10h00');
    const again = await post(b); // the phone lost the answer and sent it again
    assert.deepEqual([again.status, again.body.token], [201, first.body.token]);
    const other = await post(booking());
    assert.equal(other.status, 409);
    const { body } = await t.call('GET', '/api/public/slots?service=limpeza&from=2027-01-05');
    assert.ok(!body.slots.some((s: { startsAt: string }) => s.startsAt === b.startsAt));
  });
  it('gives one time to one person when twenty ask at the same moment', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => post(booking({ startsAt: '2027-01-06T15:00:00.000Z' }))),
    );
    assert.deepEqual(
      [results.filter((r) => r.status === 201).length, results.filter((r) => r.status === 409).length],
      [1, 19],
    );
  });
  it('refuses a time that is not in the agenda', async () => {
    for (const o of [
      { startsAt: '2027-01-05T03:00:00.000Z' },
      { startsAt: '2027-01-05T10:10:00.000Z' },
      { staffId: 2 },
      { startsAt: '2027-01-03T10:00:00.000Z' },
      { startsAt: '2028-01-04T10:00:00.000Z' },
    ]) {
      assert.equal((await post(booking(o))).status, 409, JSON.stringify(o));
    }
  });
  it('names each wrong field', async () => {
    const r = await post(booking({ name: '<b>', phone: '12', consent: false }));
    assert.equal(r.status, 422);
    assert.deepEqual(Object.keys(r.body.fields).sort(), ['consent', 'name', 'phone']);
  });
  it('lets the patient see and cancel, and frees the time', async () => {
    const b = booking({ startsAt: '2027-01-08T10:00:00.000Z' });
    const { token } = (await post(b)).body;
    const h = { 'x-booking-token': token };
    assert.equal((await t.call('GET', '/api/public/bookings/mine', undefined, h)).body.canCancel, true);
    assert.equal((await t.call('DELETE', '/api/public/bookings/mine', undefined, h)).status, 200);
    assert.equal((await t.call('DELETE', '/api/public/bookings/mine', undefined, h)).status, 409);
    assert.equal((await post(booking({ startsAt: b.startsAt }))).status, 201);
    assert.equal((await t.call('GET', '/api/public/bookings/mine', undefined, { 'x-booking-token': 'x' })).status, 404);
  });
  it('does not let the patient cancel in the last 24 hours', async () => {
    const { token } = (await post(booking({ startsAt: '2027-01-05T15:00:00.000Z' }))).body;
    const before = t.time.now;
    t.time.now = new Date('2027-01-04T16:00:00Z');
    assert.equal(
      (await t.call('DELETE', '/api/public/bookings/mine', undefined, { 'x-booking-token': token })).status,
      409,
    );
    t.time.now = before;
  });
  it('limits requests from one address', async () => {
    const codes = [];
    for (let i = 0; i < 7; i++)
      codes.push((await post(booking({ startsAt: '2027-01-05T03:00:00.000Z' }), 'same')).status);
    assert.equal(codes.at(-1), 429);
  });
  it('allows the widget only on the listed websites', async () => {
    const from = async (origin: string) =>
      (await t.call('GET', '/api/public/clinic', undefined, { origin })).headers.get('access-control-allow-origin');
    assert.deepEqual(
      [await from('https://clinica.example'), await from('https://evil.example')],
      ['https://clinica.example', null],
    );
  });
});

describe('reception', () => {
  let t: App;
  let me: { cookie: string };
  before(async () => {
    t = await setup();
    me = await t.login();
  });
  after(() => t.close());
  const add = async (o = {}) => {
    const b = booking(o);
    assert.equal((await t.call('POST', '/api/public/bookings', b, { 'x-test-ip': b.id })).status, 201);
    return b.id;
  };

  it('is closed without a session', async () => {
    const paths: [string, string][] = [
      ['GET', '/agenda'],
      ['GET', '/inbox'],
      ['GET', '/setup'],
      ['POST', '/appointments'],
      ['PATCH', `/appointments/${crypto.randomUUID()}`],
      ['DELETE', `/appointments/${crypto.randomUUID()}`],
      ['POST', '/answers'],
      ['PATCH', '/services/laser'],
      ['POST', '/closures'],
    ];
    for (const [m, p] of paths)
      assert.equal((await t.call(m, `/api/desk${p}`, m === 'GET' ? undefined : {})).status, 401, p);
    const forged = me.cookie.replace(/=\d+/, '=99999999999999');
    assert.equal((await t.call('GET', '/api/desk/inbox', undefined, { cookie: forged })).status, 401);
  });
  it('ends the session after 10 hours', async () => {
    const before = t.time.now;
    t.time.now = new Date(before.getTime() + 11 * 3_600_000);
    assert.equal((await t.call('GET', '/api/desk/inbox', undefined, me)).status, 401);
    t.time.now = before;
  });
  it('refuses a wrong password, then slows down', async () => {
    const codes = [];
    for (let i = 0; i < 9; i++)
      codes.push((await t.call('POST', '/api/session', { password: 'x' }, { 'x-test-ip': 'thief' })).status);
    assert.deepEqual([codes[0], codes[8]], [401, 429]);
  });
  it('refuses a login from a sandboxed page, which sends the origin "null"', async () => {
    const r = await t.call('POST', '/api/session', { password: 'x' }, { origin: 'null' });
    assert.equal(r.status, 403);
  });
  it('refuses a change that another website sends', async () =>
    assert.equal(
      (
        await t.call(
          'POST',
          '/api/desk/closures',
          { day: '2027-01-20', staffId: null, reason: '' },
          { ...me, origin: 'https://evil.example' },
        )
      ).status,
      403,
    ));

  it('confirms once, and tells the second person that the data changed', async () => {
    const id = await add({ startsAt: '2027-01-05T10:00:00.000Z' });
    const change = { action: 'confirm', version: 1 };
    const ok = await t.call('PATCH', `/api/desk/appointments/${id}`, change, me);
    assert.deepEqual([ok.status, ok.body.appointment.status, ok.body.appointment.version], [200, 'confirmed', 2]);
    assert.equal((await t.call('PATCH', `/api/desk/appointments/${id}`, change, me)).status, 409);
  });
  it('moves an appointment, also to a time that overlaps its old time', async () => {
    const id = await add({ startsAt: '2027-01-06T10:00:00.000Z' });
    const move = (startsAt: string, version: number) =>
      t.call('PATCH', `/api/desk/appointments/${id}`, { action: 'move', version, staffId: 3, startsAt }, me);
    assert.equal((await move('2027-01-06T10:30:00.000Z', 1)).status, 200);
    await add({ startsAt: '2027-01-06T15:00:00.000Z' });
    assert.equal((await move('2027-01-06T15:30:00.000Z', 2)).status, 409);
  });
  it('writes a booking from a phone call', async () => {
    const b = {
      id: crypto.randomUUID(),
      serviceId: 'laser',
      staffId: 2,
      startsAt: '2027-01-04T09:30:00.000Z',
      name: 'Rui Neves',
      phone: '234000111',
    };
    assert.equal((await t.call('POST', '/api/desk/appointments', b, me)).status, 201); // reception does not need the 3 hour notice
    const { body } = await t.call('GET', '/api/desk/agenda?day=2027-01-04', undefined, me);
    assert.deepEqual(
      body.appointments.map((a: { name: string; status: string }) => [a.name, a.status]),
      [['Rui Neves', 'confirmed']],
    );
  });
  it('closes a day and says how many appointments are on it', async () => {
    await add({ startsAt: '2027-01-07T10:00:00.000Z' });
    const r = await t.call('POST', '/api/desk/closures', { day: '2027-01-07', staffId: null, reason: 'Formação' }, me);
    assert.equal(r.body.affected, 1);
    const { body } = await t.call('GET', '/api/public/slots?service=limpeza&from=2027-01-07');
    assert.ok(body.slots.every((s: { startsAt: string }) => !s.startsAt.startsWith('2027-01-07')));
  });
  it('hides a service that is not active', async () => {
    await t.call('PATCH', '/api/desk/services/laser', { price: '38 €', active: false }, me);
    const { body } = await t.call('GET', '/api/public/clinic');
    assert.ok(!body.services.some((s: { id: string }) => s.id === 'laser'));
  });
  it('erases a patient, and cleans old data', async () => {
    const id = await add({ startsAt: '2027-01-08T10:00:00.000Z' });
    await t.call('DELETE', `/api/desk/appointments/${id}`, undefined, me);
    assert.equal(await t.store.appointment(id), undefined);
    await t.call('POST', '/api/public/callbacks', {
      id: crypto.randomUUID(),
      name: 'Eva Reis',
      phone: '912345678',
      consent: true,
      source: 'site',
    });
    t.time.now = new Date('2027-06-01T08:00:00Z');
    assert.ok((await t.store.cleanup()) >= 4);
    assert.equal((await t.db.query('select 1 from appointments')).length, 0);
  });
});
