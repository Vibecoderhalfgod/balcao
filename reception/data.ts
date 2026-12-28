import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { client } from '../widget/api.ts';

export type Service = { id: string; name: string; minutes: number; price: string; active: boolean };
export type Staff = { id: number; name: string; role: string };
export type Setup = {
  clinic: string;
  tz: string;
  today: string;
  open: boolean;
  staff: Staff[];
  services: Service[];
  shifts: { staff_id: number; weekday: number; start_min: number; end_min: number }[];
};
export type Appointment = {
  id: string;
  staff_id: number;
  service_id: string;
  service: string;
  staff: string;
  starts_at: string;
  ends_at: string;
  status: 'requested' | 'confirmed' | 'cancelled';
  source: 'assistant' | 'site' | 'reception';
  name: string;
  phone: string;
  version: number;
  created_at: string;
};
export type Closure = { id: number; day: string; staff_id: number | null; reason: string };
export type Inbox = {
  requested: Appointment[];
  callbacks: { id: string; name: string; phone: string; created_at: string }[];
  questions: { id: number; text: string; times: number }[];
};
export type Slot = { staffId: number; startsAt: string };
export type Call = ReturnType<typeof client>['call'];

type Desk = {
  setup: Setup;
  call: Call;
  /** Runs a change. Shows the error or the message, then loads the data again. Returns false on an error. */
  act: (change: () => Promise<unknown>, message?: string) => Promise<boolean>;
  /** Changes each time the data can be new. */
  tick: number;
  goTo: (day: string, id?: string) => void;
};
export const DeskContext = createContext<Desk>(null as unknown as Desk);
export const useDesk = () => useContext(DeskContext);

export const phoneText = (p: string) => p.replace(/^\+351(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');
export const SOURCE = { assistant: 'Assistente', site: 'Site', reception: 'Recepção' };
