import type { Day } from './core/time.ts';

export type Clinic = {
  name: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  tz: string;
  /** Shown to people. The bookable hours come from the shifts of the staff. */
  hours: string;
  holidays: (year: number) => Day[];
  booking: { noticeMinutes: number; stepMinutes: number; horizonDays: number; cancelHours: number };
  retentionDays: number;
  staff: { id: number; name: string; role: string; shifts: { days: number[]; start: number; end: number }[] }[];
  services: Service[];
  answers: [question: string, answer: string][];
};
export type Service = {
  id: string;
  name: string;
  minutes: number;
  buffer: number;
  price: string;
  summary: string;
  forWhom: string;
  recovery: string;
  effects: string;
  note: string;
  needsAssessment?: boolean;
  staff: number[];
};

const h = (hours: number, minutes = 0) => hours * 60 + minutes;
const WEEK = [1, 2, 3, 4, 5];

/** Easter by the anonymous Gregorian algorithm. Good Friday and Corpus Christi depend on it. */
export function easter(year: number): Day {
  const a = year % 19,
    b = Math.floor(year / 100),
    c = year % 100;
  const d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
  const f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
  return `${year}-${String(Math.floor(f / 31)).padStart(2, '0')}-${String((f % 31) + 1).padStart(2, '0')}`;
}
const shift = (day: Day, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
export const portugueseHolidays = (y: number): Day[] => [
  ...['01-01', '04-25', '05-01', '06-10', '08-15', '10-05', '11-01', '12-01', '12-08', '12-25'].map((d) => `${y}-${d}`),
  shift(easter(y), -2),
  easter(y),
  shift(easter(y), 60),
];

/** A fictional clinic in Aveiro. Copy this file to set up a real one. */
export const clinic: Clinic = {
  name: 'Clínica Salicórnia',
  city: 'Aveiro',
  address: 'Rua do Exemplo, 12, Aveiro',
  phone: '900 000 000',
  email: 'recepcao@exemplo.pt',
  tz: 'Europe/Lisbon',
  hours: 'Segunda a sexta, das 9h30 às 19h00. Sábado, das 9h30 às 13h00. Fechamos ao domingo e nos feriados.',
  holidays: portugueseHolidays,
  booking: { noticeMinutes: 180, stepMinutes: 30, horizonDays: 60, cancelHours: 24 },
  retentionDays: 90,
  staff: [
    {
      id: 1,
      name: 'Dra. Inês Valadares',
      role: 'Médica',
      shifts: [
        { days: [1, 2, 4], start: h(9, 30), end: h(13) },
        { days: [1, 2, 4], start: h(14), end: h(18) },
        { days: [6], start: h(9, 30), end: h(13) },
      ],
    },
    {
      id: 2,
      name: 'Enf. Tomás Figueira',
      role: 'Enfermeiro',
      shifts: [
        { days: WEEK, start: h(9, 30), end: h(13) },
        { days: WEEK, start: h(14, 30), end: h(19) },
      ],
    },
    {
      id: 3,
      name: 'Rita Sarmento',
      role: 'Esteticista',
      shifts: [
        { days: [2, 3, 4, 5], start: h(10), end: h(13, 30) },
        { days: [2, 3, 4, 5], start: h(14, 30), end: h(19) },
        { days: [6], start: h(9, 30), end: h(13) },
      ],
    },
  ],
  services: [
    {
      id: 'avaliacao',
      name: 'Consulta de avaliação',
      minutes: 40,
      buffer: 5,
      price: '40 €',
      staff: [1],
      summary: 'Uma conversa e um exame da pele, antes de decidir qualquer tratamento.',
      forWhom: 'Para quem vem pela primeira vez, ou não sabe que tratamento procurar.',
      recovery: 'Não tem recuperação.',
      effects: 'A consulta não tem efeitos secundários.',
      note: 'Traga a lista da medicação que toma e os relatórios de tratamentos anteriores.',
    },
    {
      id: 'limpeza',
      name: 'Limpeza de pele',
      minutes: 60,
      buffer: 15,
      price: '55 €',
      staff: [3],
      summary: 'Remove as impurezas e as células mortas, e deixa a pele preparada para outros cuidados.',
      forWhom: 'Para pele com poros obstruídos, pontos negros ou aspecto baço.',
      recovery: 'A pele pode ficar vermelha durante algumas horas.',
      effects: 'Vermelhidão e sensibilidade temporárias. Podem surgir pequenas marcas nos locais de extracção.',
      note: 'Adiamos a sessão se a pele tiver feridas, uma infecção activa ou uma queimadura solar.',
    },
    {
      id: 'peeling',
      name: 'Peeling químico',
      minutes: 45,
      buffer: 15,
      price: 'desde 80 €',
      staff: [1],
      needsAssessment: true,
      summary: 'Um ácido, em dose controlada, renova a camada superficial da pele.',
      forWhom: 'Para textura irregular, marcas superficiais e tom pouco uniforme, depois de avaliação médica.',
      recovery: 'A pele pode descamar durante alguns dias. É necessário usar protector solar todos os dias.',
      effects:
        'Ardor durante a aplicação, vermelhidão e descamação. Existe risco de alteração da cor da pele, sobretudo com exposição solar.',
      note: 'A médica confirma a sua saúde e a medicação antes de tratar.',
    },
    {
      id: 'microagulhamento',
      name: 'Microagulhamento',
      minutes: 60,
      buffer: 15,
      price: 'desde 120 €',
      staff: [2],
      needsAssessment: true,
      summary: 'Agulhas muito finas criam microlesões controladas, que estimulam a reparação da pele.',
      forWhom: 'Para cicatrizes de acne, textura irregular e linhas finas, depois de avaliação médica.',
      recovery: 'Vermelhidão durante um a três dias, na maioria dos casos.',
      effects:
        'Vermelhidão, inchaço ligeiro e pequenos pontos de sangue. Existe um risco baixo de infecção e de manchas.',
      note: 'Não tratamos zonas com infecção ou acne inflamada activa.',
    },
    {
      id: 'radiofrequencia',
      name: 'Radiofrequência facial',
      minutes: 45,
      buffer: 10,
      price: '90 €',
      staff: [2],
      summary: 'O calor chega às camadas mais profundas da pele e estimula a produção de colagénio.',
      forWhom: 'Para flacidez ligeira do rosto e do pescoço.',
      recovery: 'Pode voltar à rotina no mesmo dia.',
      effects: 'Vermelhidão e calor durante algumas horas. As queimaduras são raras, mas possíveis.',
      note: 'Não fazemos radiofrequência em pessoas com pacemaker ou outros implantes electrónicos.',
    },
    {
      id: 'laser',
      name: 'Depilação a laser',
      minutes: 30,
      buffer: 10,
      price: 'desde 35 € por zona',
      staff: [2],
      summary: 'A luz do laser aquece a raiz do pêlo e reduz o crescimento ao longo das sessões.',
      forWhom: 'Para quem quer reduzir o pêlo de forma duradoura. Funciona melhor em pêlo escuro.',
      recovery: 'Evite o sol e o calor nos dias seguintes.',
      effects:
        'Vermelhidão e inchaço à volta do pêlo. Podem ocorrer queimaduras ou alterações da cor da pele, sobretudo em pele bronzeada.',
      note: 'Adiamos a sessão se a pele estiver bronzeada.',
    },
  ],
  answers: [
    [
      'A primeira consulta é obrigatória?',
      'É obrigatória antes do peeling e do microagulhamento. Para os outros tratamentos, pode marcar directamente.',
    ],
    [
      'O valor da avaliação é descontado?',
      'Sim. Descontamos os 40 € da avaliação se iniciar um tratamento médico nos 30 dias seguintes.',
    ],
    ['Posso desmarcar?', 'Sim, sem custo, até 24 horas antes.'],
    [
      'Como posso pagar? Aceitam cartão, multibanco ou MB WAY?',
      'Aceitamos multibanco, MB WAY e numerário. Emitimos sempre factura.',
    ],
    ['Atendem menores?', 'Só com a presença de um dos pais ou do representante legal, e depois de avaliação médica.'],
  ],
};
