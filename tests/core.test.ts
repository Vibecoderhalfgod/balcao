import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, instant, isDay, local, momentLabel } from '../src/core/time.ts';
import { freeSlots, pickSlots, type Query } from '../src/core/availability.ts';
import { parseWhen } from '../src/core/when.ts';
import { parsePhone } from '../src/core/phone.ts';
import { looksPersonal, mentionsHealth, urgentReply } from '../src/core/safety.ts';
import { easter, portugueseHolidays } from '../src/clinic.ts';

const TZ = 'Europe/Lisbon';

describe('time', () => {
  it('converts local time in winter and in summer', () => {
    assert.equal(instant('2027-01-05', 600, TZ).toISOString(), '2027-01-05T10:00:00.000Z');
    assert.equal(instant('2027-07-05', 600, TZ).toISOString(), '2027-07-05T09:00:00.000Z');
  });
  it('handles the days when clocks change', () => {
    assert.equal(instant('2027-03-28', 90, TZ).toISOString(), '2027-03-28T01:30:00.000Z'); // 01:30 does not exist
    assert.equal(local(instant('2027-03-28', 120, TZ), TZ).minutes, 120);
    assert.equal(local(instant('2027-10-31', 600, TZ), TZ).minutes, 600);
  });
  it('gives the same local time back, for each day of a year in three zones', () => {
    for (const tz of [TZ, 'Africa/Maputo', 'America/New_York']) {
      for (let d = '2027-01-01'; d < '2028-01-01'; d = addDays(d, 1))
        assert.deepEqual(local(instant(d, 555, tz), tz), { day: d, minutes: 555 });
    }
  });
  it('writes a label for people', () =>
    assert.equal(momentLabel(new Date('2027-01-07T15:30:00Z'), TZ), 'quinta-feira, 7 de janeiro, às 15h30'));
  it('refuses a day that does not exist', () =>
    assert.deepEqual(['2027-02-29', '2028-02-29', '27-1-1'].map(isDay), [false, true, false]));
  it('finds the moving holidays', () => {
    assert.equal(easter(2027), '2027-03-28');
    assert.equal(easter(2028), '2028-04-16');
    assert.ok(portugueseHolidays(2027).includes('2027-03-26'));
    assert.ok(portugueseHolidays(2027).includes('2027-05-27'));
  });
});

describe('availability', () => {
  const base: Query = {
    from: '2027-01-05',
    to: '2027-01-05',
    minutes: 60,
    buffer: 15,
    staffIds: [1],
    shifts: [{ staffId: 1, weekday: 2, start: 600, end: 780 }],
    closures: [],
    busy: [],
    now: new Date('2027-01-04T08:00:00Z'),
    noticeMinutes: 0,
    stepMinutes: 30,
    tz: TZ,
  };
  const times = (q: Partial<Query>) => freeSlots({ ...base, ...q }).map((s) => local(s.startsAt, TZ).minutes);

  it('ends the last treatment inside the shift', () => assert.deepEqual(times({}), [600, 630, 660, 690, 720]));
  it('keeps the room time free on both sides', () =>
    assert.deepEqual(
      times({ busy: [{ staffId: 1, from: new Date('2027-01-05T11:00:00Z'), to: new Date('2027-01-05T11:30:00Z') }] }),
      [690, 720],
    ));
  it('lets one treatment touch the next', () =>
    assert.deepEqual(
      times({
        buffer: 0,
        busy: [{ staffId: 1, from: new Date('2027-01-05T11:00:00Z'), to: new Date('2027-01-05T12:00:00Z') }],
      }),
      [600, 720],
    ));
  it('respects notice, closures, and who does the treatment', () => {
    assert.deepEqual(times({ now: new Date('2027-01-05T10:05:00Z'), noticeMinutes: 60 }), [690, 720]);
    assert.deepEqual(times({ closures: [{ day: '2027-01-05', staffId: null }] }), []);
    assert.deepEqual(times({ closures: [{ day: '2027-01-05', staffId: 2 }] }).length, 5);
    assert.deepEqual(times({ staffIds: [2] }), []);
  });
  it('spreads a short choice over days', () => {
    const slots = freeSlots({ ...base, to: '2027-01-20' });
    const days = pickSlots(slots, TZ, 6, 3).map((s) => local(s.startsAt, TZ).day);
    assert.deepEqual(days, ['2027-01-05', '2027-01-05', '2027-01-05', '2027-01-12', '2027-01-12', '2027-01-12']);
  });
});

describe('dates in Portuguese', () => {
  const today = '2027-01-04'; // Monday
  const cases: [string, string, string, string][] = [
    ['quero ir amanhã de manhã', '2027-01-05', '2027-01-05', 'manhã'],
    ['depois de amanhã', '2027-01-06', '2027-01-06', 'qualquer'],
    ['quinta à tarde', '2027-01-07', '2027-01-07', 'tarde'],
    ['na próxima segunda-feira', '2027-01-11', '2027-01-11', 'qualquer'],
    ['para a semana, na sexta', '2027-01-15', '2027-01-15', 'qualquer'],
    ['na próxima semana', '2027-01-11', '2027-01-17', 'qualquer'],
    ['dia 3', '2027-02-03', '2027-02-03', 'qualquer'],
    ['7 de Março de manhã', '2027-03-07', '2027-03-07', 'manhã'],
    ['12/1', '2027-01-12', '2027-01-12', 'qualquer'],
    ['dia 31', '2027-01-31', '2027-01-31', 'qualquer'],
    ['Boa tarde, queria marcar', '2027-01-04', '2027-01-25', 'qualquer'],
  ];
  for (const [text, from, to, period] of cases) {
    it(text, () => {
      const w = parseWhen(text, today);
      assert.deepEqual([w.from, w.to, w.period], [from, to, period]);
    });
  }
});

describe('phone', () => {
  it('accepts Portuguese and foreign numbers', () =>
    assert.deepEqual(['912 345 678', '00351 234567890', '+258 84 123 4567'].map(parsePhone), [
      '+351912345678',
      '+351234567890',
      '+258841234567',
    ]));
  it('refuses the others', () =>
    assert.deepEqual(['123', '512345678', '+35112345', 'abc'].map(parsePhone), [null, null, null, null]));
});

describe('safety', () => {
  it('sees danger', () => {
    for (const t of [
      'não consigo respirar',
      'Tenho os lábios muito inchados',
      'a minha cara inchou, inchaço na cara enorme',
      'não quero viver',
      'desmaiei depois da sessão',
    ])
      assert.match(urgentReply(t) ?? '', /112/, t);
  });
  it('does not see danger in a normal question', () => {
    for (const t of ['Quanto custa a limpeza?', 'O peeling dói?', 'Fico vermelha no rosto?', 'Quero tratar os lábios'])
      assert.equal(urgentReply(t), null, t);
  });
  it('keeps health and contact data out of the question list', () => {
    assert.ok(mentionsHealth('estou grávida, posso fazer?'));
    assert.ok(mentionsHealth('Tenho uma mancha escura no nariz que cresceu')); // found by the evals
    assert.ok(!mentionsHealth('O peeling trata manchas?'));
    assert.ok(looksPersonal('liguem para 912 345 678'));
    assert.ok(looksPersonal('escrevam para ana@mail.pt'));
    assert.ok(!looksPersonal('Têm estacionamento?'));
  });
});
