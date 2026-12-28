import type { Message, Reply } from '../src/assistant/types.ts';

export type Fetch = (path: string, init?: RequestInit) => Response | Promise<Response>;
export type ClinicInfo = {
  name: string;
  phone: string;
  engine: string;
  cancelHours: number;
  services: { id: string; name: string; price: string; minutes: number; needsAssessment: boolean }[];
};
export type Slot = { staffId: number; staff: string; startsAt: string; label: string };
export type Mine = {
  service: string;
  label: string;
  staff: string;
  status: 'requested' | 'confirmed' | 'cancelled';
  past: boolean;
  canCancel: boolean;
};

export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;
  constructor(message: string, status: number, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export function client(fetcher: Fetch) {
  async function call<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    let res: Response;
    let data: { error?: string; fields?: Record<string, string> };
    try {
      res = await fetcher(path, {
        method,
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      data = await res.json();
    } catch {
      throw new ApiError('Sem ligação. Verifique a internet e tente de novo.', 0);
    }
    if (!res.ok) throw new ApiError(data.error ?? 'Ocorreu um erro.', res.status, data.fields);
    return data as T;
  }
  const pub = '/api/public';
  return {
    call,
    clinic: () => call<ClinicInfo>('GET', `${pub}/clinic`),
    chat: (messages: Message[]) => call<Reply>('POST', `${pub}/chat`, { messages }),
    slots: (service: string, from: string) =>
      call<{ slots: Slot[] }>('GET', `${pub}/slots?service=${encodeURIComponent(service)}&from=${from}`),
    book: (b: object) => call<{ token: string; label: string; service: string }>('POST', `${pub}/bookings`, b),
    callback: (b: object) => call('POST', `${pub}/callbacks`, b),
    mine: (token: string) => call<Mine>('GET', `${pub}/bookings/mine`, undefined, { 'x-booking-token': token }),
    cancel: (token: string) => call('DELETE', `${pub}/bookings/mine`, undefined, { 'x-booking-token': token }),
  };
}
export type Client = ReturnType<typeof client>;
