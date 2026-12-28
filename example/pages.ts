import { clinic, type Service } from '../src/clinic.ts';

/** The website of the example clinic. Prices and facts come from the clinic file. */
export type Page = { path: string; title: string; description: string; body: string; nav?: string };

const DETAILS: Record<string, { image: string; session: string[]; who: string }> = {
  avaliacao: {
    image: 'avaliacao',
    who: 'Médica',
    session: [
      'A médica ouve o que o incomoda e observa a pele. Pergunta pela sua saúde, pela medicação e por tratamentos anteriores.',
      'No fim recebe um plano por escrito, com as opções, os preços e os cuidados. Também lhe dizemos quando não vale a pena tratar.',
    ],
  },
  limpeza: {
    image: 'limpeza',
    who: 'Esteticista',
    session: [
      'Começamos por limpar e esfoliar a pele. Depois retiramos os pontos negros à mão e terminamos com uma máscara calmante.',
      'A frequência depende do tipo de pele. A esteticista recomenda um intervalo no fim da sessão.',
    ],
  },
  peeling: {
    image: 'peeling',
    who: 'Médica',
    session: [
      'A médica escolhe o ácido e a concentração para o seu tipo de pele. Aplica o produto, controla o tempo e neutraliza quando é necessário.',
      'O tratamento costuma ser feito em várias sessões. O número é definido na avaliação.',
    ],
  },
  microagulhamento: {
    image: 'microagulhamento',
    who: 'Enfermeiro',
    session: [
      'Aplicamos um creme anestésico e esperamos que faça efeito. Depois passamos o aparelho por zonas, com uma profundidade definida para cada uma.',
      'A pele precisa de tempo para reparar. As sessões são espaçadas por várias semanas.',
    ],
  },
  radiofrequencia: {
    image: 'radiofrequencia',
    who: 'Enfermeiro',
    session: [
      'Passamos o aparelho sobre a pele com um gel. Medimos a temperatura durante toda a sessão. A sensação é de calor, e não deve doer.',
      'O resultado é gradual e varia de pessoa para pessoa.',
    ],
  },
  laser: {
    image: 'laser',
    who: 'Enfermeiro',
    session: [
      'Avaliamos a pele e o pêlo, e fazemos um disparo de teste. Depois ajustamos a energia a cada zona.',
      'O pêlo cresce por fases, por isso são necessárias várias sessões. Pode ser preciso fazer manutenção.',
    ],
  },
};
const TEAM: Record<number, string> = {
  1: 'Faz as consultas de avaliação e os peelings. Acompanha todos os planos de tratamento.',
  2: 'Responsável pelo laser, pela radiofrequência e pelo microagulhamento.',
  3: 'Faz as limpezas de pele e ensina os cuidados para casa.',
};
const HOURS = [
  ['Segunda a sexta', '9h30 às 19h00'],
  ['Sábado', '9h30 às 13h00'],
  ['Domingo e feriados', 'Encerrado'],
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const picture = (s: Service, extra = '') =>
  `<img src="/img/t-${DETAILS[s.id]!.image}.webp" width="1000" height="760" alt="" ${extra}>`;
const mark =
  '<svg viewBox="0 0 19 36" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" aria-hidden="true"><path d="M9.5 34v-5M9.5 24v-5M9.5 14V9M9.5 4V2.6M2.6 19.5V17M2.6 12.4v-3M16.4 15.5V13M16.4 8.4v-3"/></svg>';

const treatments = (h: string) => `<div class="tx">
<div class="stack" aria-hidden="true">${clinic.services.map((s, i) => picture(s, `loading="lazy" class="${i ? '' : 'on'}"`)).join('')}</div>
<div class="rows">${clinic.services.map((s) => `<a href="/tratamentos/${s.id}/">${picture(s, 'loading="lazy"')}<${h} class="n">${esc(s.name)}</${h}><span class="p">${esc(s.price)}</span><span class="d">${esc(s.summary)}</span></a>`).join('')}</div></div>`;
const people = (h: string) =>
  `<ul class="people">${clinic.staff.map((p) => `<li><div><${h} class="n">${esc(p.name)}</${h}><span>${esc(p.role)}</span></div><p>${esc(TEAM[p.id]!)}</p></li>`).join('')}</ul>`;
const hours = `<div class="hours">${HOURS.map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('')}</div>`;

function treatmentPage(s: Service, next: Service): Page {
  const d = DETAILS[s.id]!;
  return {
    path: `/tratamentos/${s.id}/`,
    nav: '/tratamentos/',
    title: `${s.name} em ${clinic.city} | ${clinic.name}`,
    description: `${s.summary} Veja o preço, a duração, a recuperação, os efeitos possíveis e as vagas na clínica em ${clinic.city}.`,
    body: `<div class="t-top"><div class="tx-in"><a class="back" href="/tratamentos/">Todos os tratamentos</a><h1>${esc(s.name)}</h1><p class="lead">${esc(s.summary)}</p><div class="acts"><button type="button" class="btn" data-book="${s.id}">Ver vagas</button><button type="button" class="text" data-ask="">Fazer uma pergunta</button></div></div>${picture(s, 'fetchpriority="high"')}</div>
<dl class="facts"><div><dt>Preço</dt><dd>${esc(s.price)}</dd></div><div><dt>Duração</dt><dd>${s.minutes} minutos</dd></div><div><dt>Avaliação prévia</dt><dd>${s.needsAssessment ? 'Obrigatória' : 'Não é obrigatória'}</dd></div><div><dt>Feito por</dt><dd>${d.who}</dd></div></dl>
<section class="sec"><div class="w two"><div class="side"><h2>Para quem é</h2><p>${esc(s.forWhom)}</p><h2>Antes de marcar</h2><p>${esc(s.note)}</p></div>
<div class="prose"><h2>Como é a sessão</h2>${d.session.map((p) => `<p>${esc(p)}</p>`).join('')}<h2>Recuperação</h2><p>${esc(s.recovery)}</p><h2>Efeitos possíveis</h2><p>${esc(s.effects)}</p></div></div></section>
<nav class="w next" aria-label="Outros tratamentos"><span>Tratamento seguinte</span><a class="text" href="/tratamentos/${next.id}/">${esc(next.name)}</a></nav>`,
  };
}

export const pages: Page[] = [
  {
    path: '/',
    title: `${clinic.name}: medicina estética em ${clinic.city}`,
    description:
      'Consultas de avaliação, cuidados de pele e laser em Aveiro. Veja os preços, tire dúvidas a qualquer hora e escolha uma vaga na agenda da clínica.',
    body: `<section class="hero"><picture><source media="(max-width:900px)" srcset="/img/hero-m.webp" width="900" height="1300"><img src="/img/hero.webp" width="2200" height="1300" alt="Vista aérea das salinas de Aveiro, com tanques de água escura, verde e rosa" fetchpriority="high"></picture>
<div class="w"><div class="in"><h1>Medicina estética e cuidados de pele em Aveiro</h1><p class="lead">Começamos por uma consulta de 40 minutos. Dizemos-lhe o que faz sentido tratar, e o que não faz.</p>
<form class="ask"><input id="ask" maxlength="500" autocomplete="off" aria-label="A sua pergunta à recepção" placeholder="Pergunte à recepção"><button class="btn">Perguntar</button></form>
<div class="sugs"><button type="button" data-ask="Quero marcar uma limpeza de pele para a semana">Há vagas para a semana?</button><button type="button" data-ask="O peeling químico tem recuperação?">O peeling tem recuperação?</button></div>
<div class="cta"><button type="button" class="btn light" data-book="avaliacao">Marcar avaliação</button></div></div></div></section>
<section class="sec"><div class="w"><h2>Seis tratamentos, com o preço à vista</h2>${treatments('h3')}</div></section>
<img class="band" src="/img/faixa.webp" width="1800" height="620" alt="" loading="lazy">
<section class="sec visit"><div class="w"><h2>A primeira visita</h2><ol class="steps">
<li><b>Antes</b><h3>Escolha a hora</h3><p>Veja as vagas da agenda e guarde a sua. A recepção liga para confirmar.</p></li>
<li><b>No dia</b><h3>Fale com a médica</h3><p>Traga a lista da medicação que toma. A médica observa a pele e explica as opções.</p></li>
<li><b>Depois</b><h3>Decida em casa</h3><p>Leva o plano e os preços por escrito. Não tem de decidir na consulta.</p></li></ol></div></section>
<section class="sec"><div class="w two"><div><h2>Quem o vai receber</h2></div>${people('h3')}</div></section>
<section class="sec visit"><div class="w two"><div><h2>Antes de marcar</h2><p>Não encontra a sua dúvida? Pergunte ao assistente.</p><button type="button" class="text" data-ask="">Abrir o assistente</button></div><div class="faq">${clinic.answers.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div></div></section>`,
  },
  {
    path: '/tratamentos/',
    nav: '/tratamentos/',
    title: `Tratamentos e preços | ${clinic.name}, ${clinic.city}`,
    description:
      'Conheça os seis tratamentos da clínica, com preços, duração, recuperação e efeitos possíveis de cada um, e veja as vagas na agenda.',
    body: `<div class="w top"><h1>Tratamentos</h1><p class="lead">Cada página explica para quem é, o que se sente, a recuperação e os efeitos possíveis.</p></div><section class="w">${treatments('h2')}</section><div class="gap"></div>`,
  },
  ...clinic.services.map((s, i) => treatmentPage(s, clinic.services[(i + 1) % clinic.services.length]!)),
  {
    path: '/contacto/',
    nav: '/contacto/',
    title: `Marcações e contactos | ${clinic.name}, ${clinic.city}`,
    description:
      'Escolha o serviço e veja as vagas na agenda da clínica em Aveiro. A hora fica guardada, e a recepção liga para confirmar a marcação.',
    body: `<div class="w top"><h1>Contactos</h1><p class="lead">Escolha uma hora na agenda, ou fale com a recepção.</p><p class="acts" style="margin-top:28px"><button type="button" class="btn" data-book="">Ver vagas</button><button type="button" class="text" data-ask="Podem ligar-me?">Peça para lhe ligarmos</button></p></div>
<section class="w two where"><dl><div><dt>Telefone</dt><dd>${clinic.phone}</dd></div><div><dt>Email</dt><dd>${clinic.email}</dd></div><div><dt>Morada</dt><dd>${clinic.address}</dd></div></dl><dl><div><dt>Horário</dt><dd>${hours}</dd></div></dl></section><div class="gap"></div>`,
  },
  {
    path: '/privacidade/',
    title: `Privacidade | ${clinic.name}`,
    description:
      'Que dados a clínica recolhe nas marcações e no assistente, para que servem, durante quanto tempo os guarda e como pode exercer os seus direitos.',
    body: `<div class="w top"><h1>Privacidade</h1><p class="lead">Recolhemos só o necessário para a sua marcação.</p></div><section class="w prose">
<h2>Marcações</h2><p>Guardamos o nome, o telefone, o serviço e a hora. Usamos estes dados para o contactar, com o seu consentimento. Apagamos os dados ${clinic.retentionDays} dias depois.</p>
<h2>Assistente virtual</h2><p>O texto da conversa pode ser enviado a um fornecedor de IA para gerar a resposta. O nome e o telefone do formulário não são enviados. A clínica não guarda a conversa. Não escreva dados de saúde.</p>
<p>Quando o assistente não sabe responder, a clínica recebe a pergunta, sem o seu nome e sem o seu contacto.</p>
<h2>Os seus direitos</h2><p>Pode pedir o acesso, a correcção ou o apagamento dos seus dados. Escreva para ${clinic.email}. Também pode apresentar queixa à Comissão Nacional de Protecção de Dados.</p></section><div class="gap"></div>`,
  },
];

const NAV = [
  ['/tratamentos/', 'Tratamentos'],
  ['/contacto/', 'Contactos'],
];
export const header = (
  nav?: string,
) => `<a class="skip" href="#conteudo">Saltar para o conteúdo</a><aside class="demo" aria-label="Aviso"><p>Site de exemplo do projecto Balcão. A clínica, a equipa e os preços são fictícios.</p></aside>
<header class="head"><div class="w"><a class="logo" href="/" aria-label="${clinic.name}, página inicial">${mark}Salicórnia</a><button class="burger" type="button" aria-expanded="false" aria-controls="nav">Menu</button><nav class="nav" id="nav" aria-label="Principal">${NAV.map(([href, text]) => `<a href="${href}"${nav === href ? ' aria-current="page"' : ''}>${text}</a>`).join('')}<button type="button" class="btn" data-book="avaliacao">Marcar avaliação</button></nav></div></header>`;
export const footer = `<footer><div class="w g"><div><h2>Tem uma dúvida antes de marcar?</h2><button type="button" class="btn light" data-ask="">Perguntar à recepção</button></div><div><h3>Visite-nos</h3><p>${clinic.address}</p><p>${clinic.phone}<br>${clinic.email}</p></div><div><h3>Horário</h3><p>${HOURS.map((h) => h.join(': ')).join('<br>')}</p></div></div>
<div class="w legal"><span>© <span class="year">2027</span>&nbsp;${clinic.name}</span><a href="/privacidade/">Privacidade</a><a href="/recepcao/">Área da recepção</a></div></footer>
<button type="button" class="btn fab" data-ask="">Perguntar à recepção</button>`;
export const escapeHtml = esc;
