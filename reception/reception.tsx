import { render } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ApiError, client, type Fetch } from '../widget/api.ts';
import { Agenda } from './agenda.tsx';
import { DeskContext, type Call, type Inbox, type Setup } from './data.ts';
import { Answers, Requests, Settings } from './screens.tsx';

const SCREENS = { agenda: 'Agenda', pedidos: 'Pedidos', respostas: 'Respostas', clinica: 'Clínica' };
type Screen = keyof typeof SCREENS;

function Login(p: { call: Call; message: string; onDone: () => void }) {
  const [error, setError] = useState(p.message);
  const [busy, setBusy] = useState(false);
  return (
    <main>
      <form
        class="sheet login stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const input = (e.currentTarget as HTMLFormElement).password as HTMLInputElement;
          setBusy(true);
          try {
            await p.call('POST', '/api/session', { password: input.value });
            p.onDone();
          } catch (x) {
            setError((x as Error).message);
            setBusy(false);
            input.select();
          }
        }}
      >
        <h1>Recepção</h1>
        <label>
          Palavra-passe
          <input class="field" type="password" name="password" autocomplete="current-password" required autofocus />
        </label>
        {error && (
          <p class="err" role="alert">
            {error}
          </p>
        )}
        <button class="btn" disabled={busy}>
          Entrar
        </button>
      </form>
    </main>
  );
}

type Options = { fetch: Fetch; onCount?: (n: number) => void; day?: () => Promise<string> };

function Desk({ call, onCount, day: firstDay }: { call: Call } & Omit<Options, 'fetch'>) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [inbox, setInbox] = useState<Inbox>({ requested: [], callbacks: [], questions: [] });
  const [login, setLogin] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>('agenda');
  const [day, setDay] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [toast, setToast] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const say = (text: string) => {
    clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(''), 5000);
  };
  const act = useCallback(async (change: () => Promise<unknown>, message?: string) => {
    try {
      await change();
      if (message === 'quiet') return true; // a read, not a change
      if (message) say(message);
      setTick((t) => t + 1);
      return true;
    } catch (e) {
      const x = e as ApiError;
      if (x.status === 401) setLogin('A sessão terminou. Entre de novo.');
      else say(Object.values(x.fields ?? {})[0] ?? x.message);
      if (x.status === 409) setTick((t) => t + 1);
      return false;
    }
  }, []);

  useEffect(() => {
    if (login !== null) return;
    (async () => {
      try {
        const [s, i] = await Promise.all([
          call<Setup>('GET', '/api/desk/setup'),
          call<Inbox>('GET', '/api/desk/inbox'),
        ]);
        setSetup(s);
        setInbox(i);
        const start = (await firstDay?.()) || s.today;
        setDay((d) => d || start);
        onCount?.(i.requested.length + i.callbacks.length);
      } catch (e) {
        if ((e as ApiError).status === 401) setLogin('');
        else say((e as Error).message);
      }
    })();
  }, [tick, login]);
  useEffect(() => {
    const again = () => !document.hidden && setTick((t) => t + 1);
    const every = setInterval(again, 20_000);
    document.addEventListener('visibilitychange', again);
    addEventListener('balcao:changed', again);
    return () => {
      clearInterval(every);
      document.removeEventListener('visibilitychange', again);
      removeEventListener('balcao:changed', again);
    };
  }, []);

  if (login !== null)
    return (
      <Login
        call={call}
        message={login}
        onDone={() => {
          setLogin(null);
          setTick((t) => t + 1);
        }}
      />
    );
  if (!setup)
    return (
      <main>
        <p class="muted">{toast || 'A abrir a agenda'}</p>
      </main>
    );
  const counts: Partial<Record<Screen, number>> = {
    pedidos: inbox.requested.length + inbox.callbacks.length,
    respostas: inbox.questions.length,
  };
  return (
    <DeskContext.Provider
      value={{
        setup,
        call,
        act,
        tick,
        goTo: (d, id) => {
          setDay(d);
          setSelected(id ?? null);
          setScreen('agenda');
        },
      }}
    >
      <div class="app">
        <header class="bar">
          <strong>{setup.clinic}</strong>
          <nav aria-label="Principal">
            {(Object.keys(SCREENS) as Screen[]).map((s) => (
              <button
                type="button"
                key={s}
                aria-current={screen === s ? 'page' : undefined}
                onClick={() => setScreen(s)}
              >
                {SCREENS[s]}
                {!!counts[s] && <span class="count">{counts[s]}</span>}
              </button>
            ))}
          </nav>
          {!setup.open && (
            <button
              class="link"
              type="button"
              onClick={() => call('DELETE', '/api/session').finally(() => setLogin(''))}
            >
              Sair
            </button>
          )}
        </header>
        <main>
          {screen === 'agenda' && (
            <Agenda
              day={day}
              setDay={(d) => {
                setDay(d);
                if (d !== day) setSelected((id) => id);
              }}
              selected={selected}
              select={setSelected}
            />
          )}
          {screen === 'pedidos' && <Requests inbox={inbox} />}
          {screen === 'respostas' && <Answers inbox={inbox} />}
          {screen === 'clinica' && <Settings />}
        </main>
        {toast && (
          <p class="toast" role="status">
            {toast}
          </p>
        )}
      </div>
    </DeskContext.Provider>
  );
}

export function mountReception(root: HTMLElement, o: Options) {
  render(<Desk call={client(o.fetch).call} onCount={o.onCount} day={o.day} />, root);
}
