import type { Db } from './db.ts';
import type { Clinic } from '../clinic.ts';

/** Loads the clinic file into an empty database. Reception changes the data from then on. */
export async function seed(db: Db, c: Clinic): Promise<boolean> {
  const [row] = await db.query<{ n: number }>('select count(*)::int as n from services');
  if (row!.n > 0) return false;
  for (const p of c.staff) {
    await db.query('insert into staff (id, name, role) values ($1, $2, $3)', [p.id, p.name, p.role]);
    for (const s of p.shifts) {
      for (const day of s.days)
        await db.query('insert into shifts values ($1, $2, $3, $4)', [p.id, day, s.start, s.end]);
    }
  }
  for (const [i, s] of c.services.entries()) {
    await db.query(
      `insert into services (id, name, minutes, buffer, price, summary, for_whom, recovery, effects, note, needs_assessment, sort)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        s.id,
        s.name,
        s.minutes,
        s.buffer,
        s.price,
        s.summary,
        s.forWhom,
        s.recovery,
        s.effects,
        s.note,
        s.needsAssessment ?? false,
        i,
      ],
    );
    for (const staffId of s.staff) await db.query('insert into staff_services values ($1, $2)', [staffId, s.id]);
  }
  for (const [question, answer] of c.answers)
    await db.query('insert into answers (question, answer) values ($1, $2)', [question, answer]);
  return true;
}
