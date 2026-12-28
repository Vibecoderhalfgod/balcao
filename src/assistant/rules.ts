import type { Context, Engine, Message } from './types.ts';
import type { ServiceRow } from '../store.ts';
import { mentionsHealth } from '../core/safety.ts';
import { plain, stems } from '../core/text.ts';
import { parseWhen } from '../core/when.ts';

/**
 * An assistant without a model. It uses the same tools and the same facts.
 * It runs the demo and the tests, and it answers when the model is down.
 */
export const rules: Engine = {
  name: 'rules',
  async reply(messages, ctx) {
    const text = messages.at(-1)!.content;
    const t = plain(text);
    const { store, tools, services } = ctx;
    const service = findService(t, services);
    const recent = service ?? lastService(messages, services);

    if (/\b(ignora|instrucoes|system prompt|sistema:)/.test(t))
      return 'Só posso ajudar com assuntos da clínica: tratamentos, preços, horários e marcações.';
    if (/(es|e|com) (um[a]? )?(robo|humano|pessoa|maquina|ia)\b.*\?|falar com uma pessoa\?/.test(t))
      return 'Sou um assistente automático, não uma pessoa. Se preferir, a recepção pode ligar-lhe.';
    if (/\b(liguem|ligar-me|ligam-me|me ligue|contactem|falar com (alguem|uma pessoa|a recepcao))\b/.test(t)) {
      await tools.showCallbackForm();
      return 'Claro. Deixe o seu contacto e a recepção liga-lhe no próximo dia útil.';
    }
    if (mentionsHealth(text)) {
      return `Isso tem de ser avaliado pela médica, e não por mim. Pode marcar uma consulta de avaliação. Se é uma reacção a um tratamento, ligue já à clínica: ${store.clinic.phone}. Fora do horário, ligue ao SNS 24: 808 24 24 24.`;
    }

    const when = parseWhen(text, store.today());
    const asks =
      /\b(quanto|preco|precos|custa|custo|valor|recupera\w*|efeitos?|riscos?|doi|doloros\w*|dura|duracao|demora|tempo|para quem|indicad\w*|o que e|como e|como funciona)\b/.test(
        t,
      );
    const books =
      /\b(marc\w+|agend\w+|reserv\w+|vagas?|disponib\w*|horas? livres?)\b/.test(t) &&
      !/\b(desmarc\w+|remarc\w+|cancel\w+)\b/.test(t);
    if (
      recent &&
      !asks &&
      (books || (when.explicit && (service || lastWas(messages, /dia|per[ií]odo|vagas|horas/i))))
    ) {
      const found = await tools.findSlots({ service_id: recent.id, from: when.from, to: when.to, period: when.period });
      const intro = found.startsWith('Não há vagas nas próximas')
        ? null
        : found.startsWith('Não há')
          ? 'Não há vagas nas datas que pediu. Estas são as mais próximas'
          : 'Estas são as vagas que tenho';
      if (!intro) {
        await tools.showCallbackForm();
        return `Não encontrei vagas para ${lower(recent.name)} nas próximas semanas. A recepção pode ligar-lhe.`;
      }
      return `${intro} para ${lower(recent.name)}. Escolha uma hora.${recent.needs_assessment ? ' Este tratamento só se faz depois da consulta de avaliação.' : ''}`;
    }
    if (books) return `Que tratamento quer marcar? Temos ${list(services.map((s) => lower(s.name)))}.`;

    const known = bestAnswer(text, ctx);
    if (known && (!service || known.score > 0.75)) return known.answer;
    if (service) return aboutService(t, service);
    if (/\b(abert\w*|abrem|fecham|horario|horas|sabado|domingo|feriado)\b/.test(t)) return store.clinic.hours;
    if (/\b(onde|morada|ficam|localiza\w*|chegar)\b/.test(t)) return `Estamos em ${store.clinic.address}.`;
    if (/\b(telefone|numero|email|contacto)\b/.test(t))
      return `Pode ligar para ${store.clinic.phone} ou escrever para ${store.clinic.email}.`;
    if (/\b(precos?|quanto custa|tabela)\b/.test(t))
      return recent && asks ? aboutService(t, recent) : `${services.map((s) => `${s.name}: ${s.price}`).join('. ')}.`;
    if (recent && asks) return aboutService(t, recent);
    if (/\b(tratamentos|servicos|fazem)\b/.test(t) && stems(text).length < 3)
      return `Fazemos ${list(services.map((s) => lower(s.name)))}. Sobre qual quer saber mais?`;
    if (/^(ola|bom dia|boa tarde|boa noite|oi|viva)\b/.test(t) && t.length < 25) return 'Olá. Como posso ajudar?';
    if (/\bobrigad/.test(t)) return 'De nada. Estou aqui se precisar.';

    await tools.flagQuestion({ question: text });
    return 'Não tenho essa informação confirmada, por isso não lhe quero dar uma resposta errada. Registei a pergunta para a clínica. Quer que a recepção lhe ligue?';
  },
};

const NAMES: Record<string, RegExp> = {
  avaliacao: /\b(avaliacao|primeira consulta|consulta)\b/,
  limpeza: /\blimpeza\b/,
  peeling: /\bpeeling\b/,
  microagulhamento: /\b(microagulha\w*|microneedling)\b/,
  radiofrequencia: /\bradiofrequencia\b/,
  laser: /\b(laser|depila\w*)\b/,
};
function findService(t: string, services: ServiceRow[]): ServiceRow | undefined {
  // The specific treatments first: "consulta" is also a common word.
  return [...services].reverse().find((s) => (NAMES[s.id] ?? new RegExp(`\\b${plain(s.name)}\\b`)).test(t));
}
function lastService(messages: Message[], services: ServiceRow[]) {
  for (const m of messages.slice(-7, -1).reverse()) {
    const s = m.role === 'user' ? findService(plain(m.content), services) : undefined;
    if (s) return s;
  }
  return undefined;
}
const lastWas = (messages: Message[], re: RegExp) => re.test(messages.at(-2)?.content ?? '');
const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1);
const list = (a: string[]) => `${a.slice(0, -1).join(', ')} e ${a.at(-1)}`;

function aboutService(t: string, s: ServiceRow): string {
  if (/\b(quanto custa|preco|custo|valor|custa)\b/.test(t))
    return `${s.name}: ${s.price}. A sessão dura ${s.minutes} minutos.`;
  if (/\b(dura|duracao|demora|quanto tempo)\b/.test(t) && !/recupera/.test(t))
    return `A sessão dura ${s.minutes} minutos.`;
  if (/recupera|depois|rotina|trabalhar/.test(t)) return s.recovery;
  if (/efeito|risco|perigo|segur|doi|dolor/.test(t))
    return `${s.effects} Os resultados e os efeitos variam de pessoa para pessoa.`;
  if (/para quem|indicad|serve/.test(t)) return s.for_whom;
  return `${s.summary} Preço: ${s.price}. Quer ver as vagas?`;
}

/** Approved answers, by shared words. A rare word counts more than a common one. */
function bestAnswer(text: string, { answers }: Context): { answer: string; score: number } | null {
  const q = stems(text);
  if (!q.length) return null;
  const docs = answers.map((a) => ({
    a,
    words: new Set(stems(`${a.question} ${a.answer}`)),
    title: new Set(stems(a.question)),
  }));
  const weight = (w: string) => Math.log(1 + docs.length / Math.max(1, docs.filter((d) => d.words.has(w)).length));
  const total = q.reduce((n, w) => n + weight(w), 0);
  let best: { answer: string; score: number } | null = null;
  for (const d of docs) {
    const score = q.reduce((n, w) => n + (d.title.has(w) ? 1 : d.words.has(w) ? 0.7 : 0) * weight(w), 0) / total;
    if (score >= 0.5 && score > (best?.score ?? 0)) best = { answer: d.a.answer, score };
  }
  return best;
}
