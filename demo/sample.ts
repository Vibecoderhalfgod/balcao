import { addDays, instant, weekday, type Day } from '../src/core/time.ts';
import { Store } from '../src/store.ts';

const NAMES = [
  'Marta Silva',
  'Tiago Rocha',
  'Helena Matos',
  'Rui Neves',
  'Beatriz Lemos',
  'Joana Pires',
  'André Fontes',
  'Clara Bastos',
  'Paulo Sequeira',
  'Sara Vidal',
  'Nuno Alves',
  'Inês Tavares',
  'Carla Moura',
  'Diogo Reis',
  'Filipa Costa',
  'Hugo Ramos',
];

/** Fills the agenda with fictional patients. Returns the first day that has some. */
export async function addSamples(real: Store): Promise<Day> {
  const today = real.today();
  // The clock of this store stands at midnight, so that today is full also in the evening.
  const store = new Store(real.db, real.clinic, () => instant(today, 0, real.clinic.tz));
  const services = await store.services();
  let first = '';
  let n = 0;
  for (let i = 0; i < 9; i++) {
    const day = addDays(today, i);
    if (weekday(day) === 0) continue;
    for (const [k, id] of [
      'avaliacao',
      'limpeza',
      'radiofrequencia',
      'laser',
      'peeling',
      'limpeza',
      'microagulhamento',
    ].entries()) {
      if ((i * 3 + k * 5) % 7 > 4) continue; // leave holes, as in a real agenda
      const service = services.find((s) => s.id === id)!;
      const free = await store.slots(service, day, day, { notice: 0 });
      const slot = free[(k * 7 + i * 4) % Math.max(free.length, 1)];
      if (!slot) continue;
      const waiting = i > 0 && n % 6 === 2;
      await store.addAppointment({
        id: crypto.randomUUID(),
        service,
        staffId: slot.staffId,
        startsAt: slot.startsAt,
        status: waiting ? 'requested' : 'confirmed',
        source: waiting ? 'assistant' : n % 3 ? 'reception' : 'site',
        name: NAMES[n % NAMES.length]!,
        phone: `+351900000${String(100 + n)}`,
        tokenHash: null,
      });
      n++;
      first ||= day;
    }
  }
  await real.addCallback({
    id: crypto.randomUUID(),
    name: 'Teresa Antunes',
    phone: '+351900000201',
    source: 'assistant',
  });
  for (let i = 0; i < 4; i++) await store.flag('Têm estacionamento?');
  await store.flag('Vendem cheques-prenda?');
  return first || today;
}
