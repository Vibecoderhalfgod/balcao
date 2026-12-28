/** Clinic time. Days are "YYYY-MM-DD" and hours are minutes from midnight, both in the clinic's time zone. */
export type Day = string;

const formats = new Map<string, Intl.DateTimeFormat>();
function format(tz: string) {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    formats.set(tz, f);
  }
  return f;
}

export function local(at: Date, tz: string): { day: Day; minutes: number } {
  const p = Object.fromEntries(
    format(tz)
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** The instant of a local time. If clocks skip that time, the result is after the gap. */
export function instant(day: Day, minutes: number, tz: string): Date {
  const wall = Date.parse(`${day}T00:00:00Z`) + minutes * 60_000;
  const offsetAt = (utc: number) => {
    const l = local(new Date(utc), tz);
    return Date.parse(`${l.day}T00:00:00Z`) + l.minutes * 60_000 - utc;
  };
  // The offset before and after a possible clock change on this day.
  const [a, b] = [wall - offsetAt(wall - 43_200_000), wall - offsetAt(wall + 43_200_000)];
  const match = [a, b].find((utc) => utc + offsetAt(utc) === wall);
  return new Date(match ?? Math.max(a, b));
}

export const addDays = (day: Day, n: number): Day =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 0 is Sunday. */
export const weekday = (day: Day): number => new Date(`${day}T00:00:00Z`).getUTCDay();
export const isDay = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

export const clock = (minutes: number): string =>
  `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`;
export const dayLabel = (day: Day): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-PT', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
export function momentLabel(at: Date, tz: string): string {
  const l = local(at, tz);
  return `${dayLabel(l.day)}, às ${clock(l.minutes)}`;
}
