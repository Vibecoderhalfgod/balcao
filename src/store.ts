import type { Clinic } from './clinic.ts';
import type { Db } from './db/db.ts';
import { freeSlots, type Slot } from './core/availability.ts';
import { addDays, instant, local, type Day } from './core/time.ts';
import { plain } from './core/text.ts';

export type ServiceRow = {
  id: string;
  name: string;
  minutes: number;
  buffer: number;
  price: string;
  summary: string;
  for_whom: string;
  recovery: string;
  effects: string;
  note: string;
  needs_assessment: boolean;
  active: boolean;
};
export type StaffRow = { id: number; name: string; role: string };
export type Status = 'requested' | 'confirmed' | 'cancelled';
export type Appointment = {
  id: string;
  staff_id: number;
  service_id: string;
  service: string;
  staff: string;
  starts_at: Date;
  ends_at: Date;
  status: Status;
  source: string;
  name: string;
  phone: string;
  version: number;
  created_at: Date;
};
export type AnswerRow = { id: number; question: string; answer: string };

const APPOINTMENT = `select a.id, a.staff_id, a.service_id, s.name as service, p.name as staff, a.starts_at, a.ends_at, a.status, a.source,
  a.name, a.phone, a.version, a.created_at from appointments a join services s on s.id = a.service_id join staff p on p.id = a.staff_id`;

/** All reads and writes. Outside this file, only the schema and the seed have SQL. */
export class Store {
  readonly db: Db;
  readonly clinic: Clinic;
  readonly now: () => Date;
  constructor(db: Db, clinic: Clinic, now: () => Date = () => new Date()) {
    this.db = db;
    this.clinic = clinic;
    this.now = now;
  }
  today(): Day {
    return local(this.now(), this.clinic.tz).day;
  }

  services = (all = false) =>
    this.db.query<ServiceRow>(`select * from services ${all ? '' : 'where active'} order by sort`);
  staff = () => this.db.query<StaffRow>('select * from staff order by id');
  shifts = () =>
    this.db.query<{ staff_id: number; weekday: number; start_min: number; end_min: number }>(
      'select staff_id, weekday, start_min, end_min from shifts order by start_min',
    );
  answers = () => this.db.query<AnswerRow>('select id, question, answer from answers order by id');

  /** Free times for a service. `exclude` leaves out an appointment that is being moved. */
  async slots(
    service: Pick<ServiceRow, 'id' | 'minutes' | 'buffer'>,
    from: Day,
    to: Day,
    o: { exclude?: string; notice?: number } = {},
  ): Promise<Slot[]> {
    const { tz, booking, holidays } = this.clinic;
    const today = this.today();
    const last = addDays(today, booking.horizonDays);
    const [a, b] = [from < today ? today : from, to > last ? last : to];
    if (a > b) return [];
    const [people, shifts, closed, busy] = await Promise.all([
      this.db.query<{ staff_id: number }>('select staff_id from staff_services where service_id = $1', [service.id]),
      this.shifts(),
      this.db.query<{ day: Day; staff_id: number | null }>(
        'select day::text as day, staff_id from closures where day between $1 and $2',
        [a, b],
      ),
      this.db.query<{ staff_id: number; starts_at: Date; blocked_until: Date }>(
        `select staff_id, starts_at, blocked_until from appointments where status <> 'cancelled' and blocked_until > $1 and starts_at < $2 and ($3::uuid is null or id <> $3)`,
        [instant(a, 0, tz), instant(addDays(b, 1), 0, tz), o.exclude ?? null],
      ),
    ]);
    const years = [...new Set([a, b].map((d) => Number(d.slice(0, 4))))];
    return freeSlots({
      from: a,
      to: b,
      tz,
      now: this.now(),
      minutes: service.minutes,
      buffer: service.buffer,
      stepMinutes: booking.stepMinutes,
      noticeMinutes: o.notice ?? booking.noticeMinutes,
      staffIds: people.map((p) => p.staff_id),
      shifts: shifts.map((s) => ({ staffId: s.staff_id, weekday: s.weekday, start: s.start_min, end: s.end_min })),
      closures: [
        ...closed.map((c) => ({ day: c.day, staffId: c.staff_id })),
        ...years.flatMap((y) => holidays(y).map((day) => ({ day, staffId: null }))),
      ],
      busy: busy.map((x) => ({ staffId: x.staff_id, from: x.starts_at, to: x.blocked_until })),
    });
  }

  async isFree(
    service: ServiceRow,
    staffId: number,
    startsAt: Date,
    o: { exclude?: string; notice?: number } = {},
  ): Promise<boolean> {
    const day = local(startsAt, this.clinic.tz).day;
    return (await this.slots(service, day, day, o)).some(
      (s) => s.staffId === staffId && s.startsAt.getTime() === startsAt.getTime(),
    );
  }

  async addAppointment(a: {
    id: string;
    service: ServiceRow;
    staffId: number;
    startsAt: Date;
    status: Status;
    source: string;
    name: string;
    phone: string;
    tokenHash: string | null;
  }): Promise<void> {
    const ends = new Date(a.startsAt.getTime() + a.service.minutes * 60_000);
    await this.db.query(
      `insert into appointments (id, staff_id, service_id, starts_at, ends_at, blocked_until, status, source, name, phone, token_hash, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        a.id,
        a.staffId,
        a.service.id,
        a.startsAt,
        ends,
        new Date(ends.getTime() + a.service.buffer * 60_000),
        a.status,
        a.source,
        a.name,
        a.phone,
        a.tokenHash,
        this.now(),
      ],
    );
  }
  appointment = async (id: string) => (await this.db.query<Appointment>(`${APPOINTMENT} where a.id = $1`, [id]))[0];
  appointmentByToken = async (hash: string) =>
    (await this.db.query<Appointment>(`${APPOINTMENT} where a.token_hash = $1`, [hash]))[0];
  agenda = (day: Day) =>
    this.db.query<Appointment>(
      `${APPOINTMENT} where a.status <> 'cancelled' and a.starts_at >= $1 and a.starts_at < $2 order by a.starts_at`,
      [instant(day, 0, this.clinic.tz), instant(addDays(day, 1), 0, this.clinic.tz)],
    );
  requested = () =>
    this.db.query<Appointment>(
      `${APPOINTMENT} where a.status = 'requested' and a.starts_at > $1 order by a.created_at`,
      [this.now()],
    );

  /** Returns false if another person changed the appointment first. */
  async setStatus(id: string, version: number, status: Status): Promise<boolean> {
    return (
      (
        await this.db.query(
          `update appointments set status = $3, version = version + 1 where id = $1 and version = $2 and status <> 'cancelled' returning id`,
          [id, version, status],
        )
      ).length > 0
    );
  }
  async move(id: string, version: number, service: ServiceRow, staffId: number, startsAt: Date): Promise<boolean> {
    const ends = new Date(startsAt.getTime() + service.minutes * 60_000);
    const rows = await this.db.query(
      `update appointments set staff_id = $3, starts_at = $4, ends_at = $5, blocked_until = $6, status = 'confirmed', version = version + 1
       where id = $1 and version = $2 and status <> 'cancelled' returning id`,
      [id, version, staffId, startsAt, ends, new Date(ends.getTime() + service.buffer * 60_000)],
    );
    return rows.length > 0;
  }
  erase = (id: string) => this.db.query('delete from appointments where id = $1', [id]);

  addCallback = (c: { id: string; name: string; phone: string; source: string }) =>
    this.db.query(
      'insert into callbacks (id, name, phone, source, created_at) values ($1,$2,$3,$4,$5) on conflict (id) do nothing returning id',
      [c.id, c.name, c.phone, c.source, this.now()],
    );
  callbacks = () =>
    this.db.query<{ id: string; name: string; phone: string; created_at: Date }>(
      `select id, name, phone, created_at from callbacks where status = 'open' order by created_at`,
    );
  closeCallback = (id: string) => this.db.query(`update callbacks set status = 'done' where id = $1`, [id]);

  /** Counts equal questions together. The caller removes personal data first. */
  flag = (text: string) =>
    this.db.query(
      `insert into questions (text, key, last_at) values ($1, $2, $3)
       on conflict (key) do update set times = questions.times + 1, last_at = excluded.last_at, status = case when questions.status = 'answered' then 'open' else questions.status end`,
      [text, plain(text).replace(/[^a-z0-9 ]/g, ''), this.now()],
    );
  questions = () =>
    this.db.query<{ id: number; text: string; times: number; last_at: Date }>(
      `select id, text, times, last_at from questions where status = 'open' order by times desc, last_at desc limit 100`,
    );
  closeQuestion = (id: number, status: 'answered' | 'dismissed') =>
    this.db.query('update questions set status = $2 where id = $1', [id, status]);
  addAnswer = (question: string, answer: string) =>
    this.db.query('insert into answers (question, answer) values ($1, $2)', [question, answer]);
  editAnswer = (id: number, question: string, answer: string) =>
    this.db.query('update answers set question = $2, answer = $3, updated_at = now() where id = $1 returning id', [
      id,
      question,
      answer,
    ]);
  removeAnswer = (id: number) => this.db.query('delete from answers where id = $1', [id]);

  editService = (id: string, price: string, active: boolean) =>
    this.db.query('update services set price = $2, active = $3 where id = $1 returning id', [id, price, active]);
  closures = () =>
    this.db.query<{ id: number; day: Day; staff_id: number | null; reason: string }>(
      'select id, day::text as day, staff_id, reason from closures where day >= $1 order by day',
      [this.today()],
    );
  addClosure = (day: Day, staffId: number | null, reason: string) =>
    this.db.query('insert into closures (day, staff_id, reason) values ($1,$2,$3) on conflict do nothing', [
      day,
      staffId,
      reason,
    ]);
  removeClosure = (id: number) => this.db.query('delete from closures where id = $1', [id]);

  /** Fixed-window counter. The key is a hash, never an address. */
  async hit(key: string, seconds: number): Promise<number> {
    const slot = Math.floor(this.now().getTime() / 1000 / seconds);
    const [row] = await this.db.query<{ hits: number }>(
      `insert into rate_limits values ($1, 1, $2) on conflict (key) do update set hits = rate_limits.hits + 1 returning hits`,
      [`${key}:${slot}`, new Date((slot + 1) * seconds * 1000)],
    );
    return row!.hits;
  }
  /** Deletes contact data after the period that the privacy notice gives. */
  async cleanup(): Promise<number> {
    const limit = new Date(this.now().getTime() - this.clinic.retentionDays * 86_400_000);
    const gone = await this.db.query('delete from appointments where ends_at < $1 returning id', [limit]);
    const calls = await this.db.query('delete from callbacks where created_at < $1 returning id', [limit]);
    await this.db.query('delete from rate_limits where expires_at < $1', [this.now()]);
    return gone.length + calls.length;
  }
}
