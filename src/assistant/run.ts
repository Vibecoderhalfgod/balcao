import type { Store } from '../store.ts';
import type { Card, Context, Engine, Message, Reply, Tools } from './types.ts';
import { looksPersonal, mentionsHealth, urgentReply } from '../core/safety.ts';
import { pickSlots } from '../core/availability.ts';
import { addDays, isDay, local, momentLabel } from '../core/time.ts';
import { clean } from '../core/text.ts';
import { rules } from './rules.ts';

export type Log = (event: string, data?: Record<string, unknown>) => void;

/** One turn: fixed safety answers first, then the engine, then the rules if the engine fails. */
export async function runAssistant(
  engine: Engine,
  messages: Message[],
  store: Store,
  log: Log = () => {},
): Promise<Reply> {
  const last = messages.at(-1)!.content;
  const urgent = urgentReply(last);
  if (urgent) return { reply: urgent, card: null };

  const [services, answers] = await Promise.all([store.services(), store.answers()]);
  const turn = async (e: Engine): Promise<Reply> => {
    let card: Card | null = null;
    const tools = makeTools(store, services, (c) => (card = c));
    const reply = await e.reply(messages, { store, services, answers, tools } satisfies Context);
    return {
      reply:
        tidy(reply) ||
        (card ? 'Escolha uma opção para continuar.' : 'Não consegui responder a isso. Quer que a recepção lhe ligue?'),
      card,
    };
  };
  try {
    return await turn(engine);
  } catch (e) {
    log('engine_failed', { engine: engine.name, message: (e as Error).message });
    return turn(rules);
  }
}

const tidy = (s: string) =>
  s
    .replace(/\s*[\u2013\u2014]\s*/g, ', ')
    .replace(/\*\*|^#+\s*/gm, '')
    .trim();

function makeTools(store: Store, services: Context['services'], show: (c: Card) => void): Tools {
  const { tz } = store.clinic;
  return {
    async findSlots(input) {
      const service = services.find((s) => s.id === input.service_id);
      if (!service) return `Serviço desconhecido. Serviços: ${services.map((s) => s.id).join(', ')}.`;
      if (!isDay(input.from) || !isDay(input.to)) return 'Datas inválidas. Usa AAAA-MM-DD.';
      const fits = (d: Date) => {
        const m = local(d, tz).minutes;
        return input.period === 'manhã' ? m < 780 : input.period === 'tarde' ? m >= 780 : true;
      };
      let slots = (await store.slots(service, input.from, input.to)).filter((s) => fits(s.startsAt));
      let note = '';
      if (!slots.length) {
        const start = input.to > store.today() ? input.to : store.today();
        slots = (await store.slots(service, start, addDays(start, 21))).filter((s) => fits(s.startsAt));
        note = 'Não há vagas nas datas pedidas. Estas são as seguintes. ';
      }
      if (!slots.length) return 'Não há vagas nas próximas semanas. Propõe um contacto da recepção.';
      const staff = new Map((await store.staff()).map((p) => [p.id, p.name]));
      const chosen = pickSlots(slots, tz).map((s) => ({
        staffId: s.staffId,
        startsAt: s.startsAt.toISOString(),
        label: momentLabel(s.startsAt, tz),
        staff: staff.get(s.staffId)!,
      }));
      show({
        kind: 'slots',
        service: {
          id: service.id,
          name: service.name,
          price: service.price,
          minutes: service.minutes,
          needsAssessment: service.needs_assessment,
        },
        slots: chosen,
      });
      return `${note}Vagas mostradas ao paciente em botões: ${chosen.map((c) => c.label).join('; ')}.${service.needs_assessment ? ' Este tratamento exige consulta de avaliação antes.' : ''}`;
    },
    async showCallbackForm() {
      show({ kind: 'callback' });
      return 'Formulário de contacto mostrado ao paciente.';
    },
    async flagQuestion({ question }) {
      const text = clean(question).slice(0, 160);
      // The list must never hold health data or contact data, whatever the model sends.
      if (text.length > 5 && !looksPersonal(text) && !mentionsHealth(text)) await store.flag(text);
      return 'Registado. Diz ao paciente que não tens essa informação confirmada.';
    },
  };
}
