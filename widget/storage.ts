import type { Message } from '../src/assistant/types.ts';

function read<T>(area: () => Storage, key: string, empty: T): T {
  try {
    return (JSON.parse(area().getItem(key) ?? 'null') as T) ?? empty;
  } catch {
    return empty; // private mode, or storage is off
  }
}
function write(area: () => Storage, key: string, value: unknown) {
  try {
    area().setItem(key, JSON.stringify(value));
  } catch {
    /* the widget also works without storage */
  }
}
const lasting = () => localStorage;
const tab = () => sessionStorage;

/** Private keys to the patient's own bookings. */
export const tokens = {
  all: () => read<string[]>(lasting, 'balcao.tokens', []),
  add: (t: string) => write(lasting, 'balcao.tokens', [...new Set([t, ...tokens.all()])].slice(0, 5)),
  remove: (t: string) =>
    write(
      lasting,
      'balcao.tokens',
      tokens.all().filter((x) => x !== t),
    ),
};
/** The conversation stays in this tab, and goes away with it. */
export const history = {
  load: () => read<Message[]>(tab, 'balcao.chat', []),
  save: (m: Message[]) => write(tab, 'balcao.chat', m),
};
