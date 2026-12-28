import { plain } from './text.ts';

// These answers never depend on a model. They work when the model is slow, wrong or down.
const CRISIS =
  /suicid|\bmatar-?\s?me\b|(nao|n) quero (mais )?viver|acabar com a (minha )?vida|automutil|\b(fazer|magoar)-?me mal|quero morrer/;
const URGENT =
  /(falta|dificuldade)[^.!?]{0,14}(ar\b|respirar)|nao consigo respirar|(lingua|garganta|cara|rosto|labios?|olhos?)[^.!?]{0,25}inchad|inch(ou|aco)[^.!?]{0,25}(lingua|garganta|cara|rosto|labio)|desmai|dor no peito|perdi a visao|nao vejo (nada|bem)|muito sangue|convuls/;
const HEALTH =
  /\b(gravid\w*|amament\w*|medicament\w*|medicacao|antibiotic\w*|isotretinoina|roacutan|doenca\w*|diabet\w*|cancro|epilep\w*|pacemaker|alergi\w*|infec\w*|infecc\w*|febre|pus|herpes|sintoma\w*|dor|dores|doi|doi-me|sangr\w*|caroco|sinal que|mancha que|comich\w*|inflamad\w*|queimadura\w*)\b|\b(tenho|estou com|fiquei com|apareceu|surgiu|saiu|nasceu)[^.!?]{0,30}\b(mancha|sinal|ferida|borbulha|verruga|vermelh|inchaco|marca)/;

export function urgentReply(text: string): string | null {
  const t = plain(text);
  if (CRISIS.test(t)) {
    return 'Lamento que esteja a passar por isto. Não tem de lidar com isto sem apoio. Se está em perigo ou pode magoar-se, ligue já 112. Também pode ligar ao SNS 24, 808 24 24 24, a qualquer hora. Se puder, peça agora a alguém de confiança que fique consigo.';
  }
  if (URGENT.test(t)) {
    return 'Isto pode ser urgente e não posso avaliar por aqui. Ligue já 112. Se os sinais são ligeiros, ligue ao SNS 24: 808 24 24 24. Não espere por uma resposta da clínica.';
  }
  return null;
}

export const mentionsHealth = (text: string): boolean => HEALTH.test(plain(text));

/** True if a text could identify a person. The question list must stay anonymous. */
export const looksPersonal = (text: string): boolean =>
  /\d{6,}|@|\b(chamo-me|o meu nome|sou [oa] [A-ZÀ-Ý])/i.test(text.replace(/[\s.-]/g, (c) => (c === ' ' ? ' ' : ''))) ||
  /(\d[\s.-]?){9}/.test(text);
