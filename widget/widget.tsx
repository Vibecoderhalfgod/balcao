import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Card, Message } from '../src/assistant/types.ts';
import { client, type ClinicInfo, type Client, type Fetch } from './api.ts';
import { Booking, MyBookings, TimeChoice } from './booking.tsx';
import { ContactForm } from './forms.tsx';
import { history, tokens } from './storage.ts';

type View = 'chat' | 'book' | 'mine';
type Item = { role: 'user' | 'assistant' | 'error'; content: string; card?: Card | null };
type Request = { view: View; question?: string; service?: string; n: number };

function Chat(p: {
  api: Client;
  clinic: ClinicInfo;
  question?: string;
  n: number;
  onBooked: () => void;
  onBook: (service: string) => void;
}) {
  const [items, setItems] = useState<Item[]>(() => history.load());
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const first = p.clinic.services[1]?.name.toLowerCase() ?? 'consulta';

  async function ask(content: string, before = items) {
    content = content.trim().slice(0, 500);
    if (!content || busy) return;
    const next: Item[] = [...before.filter((i) => i.role !== 'error'), { role: 'user', content }];
    setItems(next);
    setBusy(true);
    const messages = next.map(({ role, content }) => ({ role, content })) as Message[];
    try {
      const r = await p.api.chat(messages);
      history.save([...messages, { role: 'assistant', content: r.reply }]);
      setItems([...next, { role: 'assistant', content: r.reply, card: r.card }]);
    } catch (e) {
      setItems([...next, { role: 'error', content: (e as Error).message }]);
    }
    setBusy(false);
  }
  useEffect(() => {
    if (p.question) void ask(p.question);
    else if (matchMedia('(hover: hover)').matches) input.current?.focus();
  }, [p.n]);
  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [items, busy]);

  const last = items.length - 1;
  return (
    <>
      <div class="body" role="log" aria-live="polite" tabIndex={0} aria-label="Conversa">
        <p class="msg">
          Olá. Sou o assistente virtual da {p.clinic.name}, um sistema automático. Respondo sobre tratamentos e preços,
          e mostro as vagas da agenda.
        </p>
        {!items.length && (
          <div class="stack">
            {[`Quanto custa a ${first}?`, `Quero marcar uma ${first}`, 'A que horas estão abertos?'].map((q) => (
              <button class="btn line" type="button" key={q} onClick={() => ask(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        {items.map((i, n) => (
          <div key={n} style="display:contents">
            <p class={`msg ${i.role === 'error' ? 'bad' : i.role}`} role={i.role === 'error' ? 'alert' : undefined}>
              {i.content}
            </p>
            {i.role === 'error' && n === last && (
              <button class="btn line" type="button" onClick={() => ask(items[n - 1]!.content, items.slice(0, n - 1))}>
                Tentar de novo
              </button>
            )}
            {i.card?.kind === 'slots' && (
              <TimeChoice
                api={p.api}
                clinic={p.clinic}
                service={i.card.service}
                slots={i.card.slots}
                source="assistant"
                onDone={p.onBooked}
                onAssessment={() => p.onBook('avaliacao')}
              />
            )}
            {i.card?.kind === 'slots' && n === last && (
              <button
                class="link"
                type="button"
                onClick={() => p.onBook((i.card as Extract<Card, { kind: 'slots' }>).service.id)}
              >
                Ver todas as vagas
              </button>
            )}
            {i.card?.kind === 'callback' && <Callback api={p.api} clinic={p.clinic} />}
          </div>
        ))}
        {busy && (
          <div class="wait" aria-label="A escrever">
            <i />
            <i />
            <i />
          </div>
        )}
        <div ref={end} />
      </div>
      <form
        class="ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) {
            void ask(text);
            setText('');
          }
        }}
      >
        <input
          ref={input}
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
          maxLength={500}
          autocomplete="off"
          aria-label="Escreva a sua pergunta"
          placeholder="Escreva a sua pergunta"
        />
        <button class="btn">Enviar</button>
      </form>
      <p class="note">Não escreva dados de saúde. O assistente pode errar.</p>
    </>
  );
}

function Callback(p: { api: Client; clinic: ClinicInfo }) {
  const [done, setDone] = useState(false);
  const id = useRef(crypto.randomUUID());
  if (done)
    return (
      <div class="card">
        <h3>Contacto enviado</h3>
        <p>A recepção liga-lhe no próximo dia útil.</p>
      </div>
    );
  return (
    <div class="card">
      <h3>Nós ligamos</h3>
      <ContactForm
        button="Pedir contacto"
        clinic={p.clinic.name}
        onSend={async (c) => {
          await p.api.callback({ id: id.current, source: 'assistant', ...c });
          setDone(true);
        }}
      />
    </div>
  );
}

function Panel(p: { api: Client; request: Request; onClose: () => void }) {
  const [clinic, setClinic] = useState<ClinicInfo | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>(p.request.view);
  const [service, setService] = useState(p.request.service);
  const [own, setOwn] = useState(tokens.all().length > 0);
  const load = () => p.api.clinic().then(setClinic, (e: Error) => setError(e.message));
  useEffect(() => void load(), []);
  useEffect(() => {
    setView(p.request.view);
    setService(p.request.service);
  }, [p.request.n]);
  const tab = (v: View, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === v}
      onClick={() => {
        setService(undefined);
        setView(v);
      }}
    >
      {label}
    </button>
  );
  return (
    <section class="panel" role="dialog" aria-label="Recepção" onKeyDown={(e) => e.key === 'Escape' && p.onClose()}>
      <div class="head">
        <div>
          <h2>Recepção</h2>
          <p>{clinic?.name ?? '\u00a0'}</p>
        </div>
        <button class="x" type="button" aria-label="Fechar" onClick={p.onClose}>
          <svg
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M3 3l14 14M17 3 3 17" />
          </svg>
        </button>
      </div>
      <div class="tabs" role="tablist">
        {tab('chat', 'Perguntar')}
        {tab('book', 'Marcar')}
        {own && tab('mine', 'As suas marcações')}
      </div>
      {!clinic && (
        <div class="body">
          {error ? (
            <div class="stack">
              <p class="err" role="alert">
                {error}
              </p>
              <button
                class="btn line"
                type="button"
                onClick={() => {
                  setError('');
                  void load();
                }}
              >
                Tentar de novo
              </button>
            </div>
          ) : (
            <div class="wait" aria-label="A carregar">
              <i />
              <i />
              <i />
            </div>
          )}
        </div>
      )}
      {clinic && view === 'chat' && (
        <Chat
          api={p.api}
          clinic={clinic}
          question={p.request.view === 'chat' ? p.request.question : undefined}
          n={p.request.n}
          onBooked={() => setOwn(true)}
          onBook={(s) => {
            setService(s);
            setView('book');
          }}
        />
      )}
      {clinic && view === 'book' && (
        <div class="body">
          <Booking
            key={`${service}-${p.request.n}`}
            api={p.api}
            clinic={clinic}
            initial={service}
            onDone={() => setOwn(true)}
          />
        </div>
      )}
      {clinic && view === 'mine' && (
        <div class="body">
          <MyBookings api={p.api} clinic={clinic} />
        </div>
      )}
    </section>
  );
}

export type Widget = { open: (question?: string) => void; book: (serviceId?: string) => void; close: () => void };

/** Adds the widget to a page. The shadow root keeps the styles of the page and of the widget apart. */
export function mount(o: { fetch: Fetch; css: string; launcher?: string | null }): Widget {
  const host = document.createElement('balcao-widget');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = o.css;
  const root = document.createElement('div');
  root.className = 'root';
  shadow.append(style, root);
  document.body.append(host);

  const api = client(o.fetch);
  let request: Request | null = null;
  let n = 0;
  let back: Element | null = null;
  const draw = () =>
    render(
      request ? (
        <Panel api={api} request={request} onClose={close} />
      ) : o.launcher === null ? null : (
        <button class="btn launch" type="button" onClick={() => open()}>
          {o.launcher ?? 'Perguntar à recepção'}
        </button>
      ),
      root,
    );
  const show = (r: Omit<Request, 'n'>) => {
    if (!request) back = document.activeElement;
    request = { ...r, n: ++n };
    draw();
    host.dispatchEvent(new CustomEvent('balcao:open', { bubbles: true }));
    requestAnimationFrame(() => {
      if (!shadow.activeElement) shadow.querySelector<HTMLElement>('.x')?.focus();
    });
  };
  const open = (question?: string) => show({ view: 'chat', question });
  const close = () => {
    request = null;
    draw();
    host.dispatchEvent(new CustomEvent('balcao:close', { bubbles: true }));
    const target =
      back instanceof HTMLElement && back !== document.body && back !== host
        ? back
        : shadow.querySelector<HTMLElement>('.launch');
    target?.focus();
  };
  draw();
  return { open, close, book: (service) => show({ view: 'book', service }) };
}
