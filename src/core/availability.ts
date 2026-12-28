import { addDays, instant, local, weekday, type Day } from './time.ts';

export type Shift = { staffId: number; weekday: number; start: number; end: number };
export type Busy = { staffId: number; from: Date; to: Date };
/** staffId null closes the clinic for everyone. */
export type Closure = { day: Day; staffId: number | null };
export type Slot = { staffId: number; startsAt: Date };

export type Query = {
  from: Day;
  to: Day;
  /** Treatment time, and the time to prepare the room after it. */
  minutes: number;
  buffer: number;
  staffIds: number[];
  shifts: Shift[];
  closures: Closure[];
  busy: Busy[];
  now: Date;
  noticeMinutes: number;
  stepMinutes: number;
  tz: string;
};

/**
 * Every free start time, in order. Pure: the caller loads the data, so the rules are easy to test.
 * The treatment must end inside the shift. The room time after it may pass the end of the shift.
 */
export function freeSlots(q: Query): Slot[] {
  const earliest = q.now.getTime() + q.noticeMinutes * 60_000;
  const out: Slot[] = [];
  for (let day = q.from; day <= q.to; day = addDays(day, 1)) {
    if (q.closures.some((c) => c.day === day && c.staffId === null)) continue;
    for (const shift of q.shifts) {
      if (shift.weekday !== weekday(day) || !q.staffIds.includes(shift.staffId)) continue;
      if (q.closures.some((c) => c.day === day && c.staffId === shift.staffId)) continue;
      const busy = q.busy.filter((b) => b.staffId === shift.staffId);
      for (let m = shift.start; m + q.minutes <= shift.end; m += q.stepMinutes) {
        const startsAt = instant(day, m, q.tz);
        if (local(startsAt, q.tz).minutes !== m) continue; // this local time does not exist today
        const start = startsAt.getTime();
        const end = start + (q.minutes + q.buffer) * 60_000;
        if (start < earliest) continue;
        if (busy.some((b) => start < b.to.getTime() && end > b.from.getTime())) continue;
        out.push({ staffId: shift.staffId, startsAt });
      }
    }
  }
  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.staffId - b.staffId);
}

/** A short choice for a chat: spread over days and hours, not six times on the same morning. */
export function pickSlots(slots: Slot[], tz: string, max = 6, perDay = 3): Slot[] {
  const days = new Map<Day, Slot[]>();
  const taken = new Set<number>();
  for (const s of slots) {
    if (taken.has(s.startsAt.getTime())) continue; // two people free at the same time are one choice
    taken.add(s.startsAt.getTime());
    const day = local(s.startsAt, tz).day;
    days.set(day, [...(days.get(day) ?? []), s]);
  }
  const chosen: Slot[] = [];
  const share = days.size === 1 ? max : perDay;
  for (const list of days.values()) {
    if (chosen.length >= max) break;
    const n = Math.min(share, list.length, max - chosen.length);
    for (let i = 0; i < n; i++) chosen.push(list[n === 1 ? 0 : Math.round((i * (list.length - 1)) / (n - 1))]!);
  }
  return chosen;
}
