import type { Store, ServiceRow, AnswerRow } from '../store.ts';

export type Message = { role: 'user' | 'assistant'; content: string };
export type SlotView = { staffId: number; startsAt: string; label: string; staff: string };
/** What the widget shows below the reply. The assistant shows forms. Only the patient sends them. */
export type Card =
  | {
      kind: 'slots';
      service: { id: string; name: string; price: string; minutes: number; needsAssessment: boolean };
      slots: SlotView[];
    }
  | { kind: 'callback' };
export type Reply = { reply: string; card: Card | null };

export type Context = { store: Store; services: ServiceRow[]; answers: AnswerRow[]; tools: Tools };
/** The only things an engine can do. None of them writes an appointment. */
export type Tools = {
  findSlots(input: { service_id: string; from: string; to: string; period: string }): Promise<string>;
  showCallbackForm(): Promise<string>;
  flagQuestion(input: { question: string }): Promise<string>;
};
export interface Engine {
  readonly name: string;
  reply(messages: Message[], ctx: Context): Promise<string>;
}
