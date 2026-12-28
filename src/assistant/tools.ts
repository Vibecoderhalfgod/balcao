import type { Context } from './types.ts';

export const toolDefinitions = (serviceIds: string[]) => [
  {
    name: 'find_slots' as const,
    description: 'Procura vagas reais na agenda e mostra-as ao paciente em botões.',
    input_schema: {
      type: 'object' as const,
      additionalProperties: false,
      required: ['service_id', 'from', 'to', 'period'],
      properties: {
        service_id: { type: 'string', enum: serviceIds },
        from: { type: 'string', description: 'Primeiro dia, AAAA-MM-DD.' },
        to: { type: 'string', description: 'Último dia, AAAA-MM-DD. Igual a from para um só dia.' },
        period: { type: 'string', enum: ['manhã', 'tarde', 'qualquer'] },
      },
    },
  },
  {
    name: 'show_callback_form' as const,
    description: 'Mostra um formulário para a recepção ligar ao paciente.',
    input_schema: { type: 'object' as const, additionalProperties: false, required: [], properties: {} },
  },
  {
    name: 'flag_question' as const,
    description:
      'Regista para a clínica uma pergunta que os factos não respondem. Escreve-a em termos gerais, sem dados pessoais nem de saúde.',
    input_schema: {
      type: 'object' as const,
      additionalProperties: false,
      required: ['question'],
      properties: { question: { type: 'string' } },
    },
  },
];

export async function callTool(name: string, input: unknown, { tools }: Context): Promise<string> {
  const i = (input ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof i[k] === 'string' ? (i[k] as string) : '');
  if (name === 'find_slots')
    return tools.findSlots({ service_id: s('service_id'), from: s('from'), to: s('to'), period: s('period') });
  if (name === 'show_callback_form') return tools.showCallbackForm();
  if (name === 'flag_question') return tools.flagQuestion({ question: s('question') });
  return 'Ferramenta desconhecida.';
}
