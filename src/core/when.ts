import { addDays, isDay, weekday, type Day } from './time.ts';
import { plain } from './text.ts';

export type Period = 'manhã' | 'tarde' | 'qualquer';
export type When = { from: Day; to: Day; period: Period; explicit: boolean };

const WEEKDAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const MONTHS = [
  'janeiro',
  'fevereiro',
  'marco',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const pad = (n: number) => String(n).padStart(2, '0');

/** Reads a preference in Portuguese: "quinta à tarde", "dia 7", "7 de Janeiro", "para a semana", "amanhã de manhã". */
export function parseWhen(text: string, today: Day): When {
  const t = plain(text).replace(/\b(boa tarde|bom dia|boa noite)\b/g, ' ');
  const period: Period = /\b(manha|manhas|cedo)\b/.test(t)
    ? 'manhã'
    : /\b(tarde|tardes|fim do dia|depois do trabalho|almoco)\b/.test(t)
      ? 'tarde'
      : 'qualquer';
  const single = (day: Day): When => ({ from: day, to: day, period, explicit: true });

  if (/\bhoje\b/.test(t)) return single(today);
  if (/\bdepois de amanha\b/.test(t)) return single(addDays(today, 2));
  if (/\bamanha\b/.test(t)) return single(addDays(today, 1));

  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const numeric = /\b(\d{1,2})\/(\d{1,2})\b/.exec(t);
  const named = new RegExp(`\\b(\\d{1,2}) de (${MONTHS.join('|')})\\b`).exec(t);
  const bare = /\bdia (\d{1,2})\b/.exec(t);
  const d = Number((numeric ?? named ?? bare)?.[1]);
  if (d) {
    const fixed = numeric ? Number(numeric[2]) : named ? MONTHS.indexOf(named[2]!) + 1 : 0;
    // The next date that fits: "dia 3", said on the 28th, is in the next month.
    for (let i = 0; i < 13; i++) {
      const m = ((month - 1 + i) % 12) + 1;
      const day = `${year + Math.floor((month - 1 + i) / 12)}-${pad(m)}-${pad(d)}`;
      if ((!fixed || fixed === m) && isDay(day) && day >= today) return single(day);
    }
  }

  const nextWeek = /\b(proxima semana|semana que vem|para a semana)\b/.test(t);
  const monday = addDays(today, (8 - weekday(today)) % 7 || 7);
  const w = WEEKDAYS.findIndex((name) => new RegExp(`\\b${name}s?\\b`).test(t));
  if (w >= 0) {
    if (nextWeek) return single(addDays(monday, (w + 6) % 7));
    return single(addDays(today, (w - weekday(today) + 7) % 7 || 7));
  }
  if (nextWeek) return { from: monday, to: addDays(monday, 6), period, explicit: true };
  return { from: today, to: addDays(today, 21), period, explicit: period !== 'qualquer' };
}
