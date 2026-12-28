import { useEffect, useRef, useState } from 'preact/hooks';
import { addDays } from '../src/core/time.ts';
import { ApiError, type Client, type ClinicInfo, type Mine, type Slot } from './api.ts';
import { ContactForm } from './forms.tsx';
import { tokens } from './storage.ts';

type Service = ClinicInfo['services'][number];

export function groupByDay(slots: Slot[]): [day: string, slots: Slot[]][] {
  const days = new Map<string, Slot[]>();
  for (const s of slots) {
    const day = s.label.split(', às ')[0]!;
    days.set(day, [...(days.get(day) ?? []), s]);
  }
  return [...days];
}

/** Choose a time, then leave a contact. The server checks the time again. */
export function TimeChoice(p: {
  api: Client;
  clinic: ClinicInfo;
  service: Service;
  slots: Slot[];
  source: 'assistant' | 'site';
  onDone: () => void;
  onAssessment?: () => void;
  onRefresh?: () => void;
}) {
  const [slot, setSlot] = useState<Slot | null>(null);
  const [slots, setSlots] = useState(p.slots);
  const [lost, setLost] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const id = useRef(crypto.randomUUID());
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => setSlots(p.slots), [p.slots]);
  useEffect(() => {
    if (slot || done) top.current?.focus();
  }, [slot, done]);

  if (done) {
    return (
      <div class="card" ref={top} tabIndex={-1}>
        <h3>Pedido enviado</h3>
        <p>
          {p.service.name}, {done}.
        </p>
        <p>
          A hora fica guardada para si. A recepção contacta-o para confirmar. Pode ver ou cancelar o pedido em «As suas
          marcações».
        </p>
      </div>
    );
  }
  if (slot) {
    return (
      <div class="card" ref={top} tabIndex={-1}>
        <h3>{p.service.name}</h3>
        <p>
          {slot.label}, com {slot.staff}. {p.service.price}.
        </p>
        <ContactForm
          button="Pedir esta hora"
          clinic={p.clinic.name}
          onSend={async (contact) => {
            try {
              const r = await p.api.book({
                id: id.current,
                serviceId: p.service.id,
                staffId: slot.staffId,
                startsAt: slot.startsAt,
                source: p.source,
                ...contact,
              });
              tokens.add(r.token);
              setDone(r.label);
              p.onDone();
            } catch (e) {
              if (!(e instanceof ApiError) || e.status !== 409) throw e;
              // Someone took the time. Remove it and go back to the choice.
              setSlots((all) => all.filter((s) => s !== slot));
              id.current = crypto.randomUUID();
              setLost(e.message);
              setSlot(null);
              p.onRefresh?.();
            }
          }}
        />
        <button class="link" type="button" onClick={() => setSlot(null)}>
          Escolher outra hora
        </button>
      </div>
    );
  }
  return (
    <div class="card">
      <h3>{p.service.name}</h3>
      <p class="muted">
        {p.service.minutes} minutos, {p.service.price}
      </p>
      {p.service.needsAssessment && (
        <p>
          Este tratamento só se faz depois da consulta de avaliação.{' '}
          {p.onAssessment && (
            <button class="link" type="button" onClick={p.onAssessment}>
              Marcar primeiro a avaliação
            </button>
          )}
        </p>
      )}
      {lost && (
        <p class="err" role="alert">
          {lost}
        </p>
      )}
      {groupByDay(slots).map(([day, list]) => (
        <div key={day}>
          <p class="day">{day}</p>
          <div class="times">
            {list.map((s) => (
              <button
                type="button"
                key={s.startsAt + s.staffId}
                aria-label={`${s.label}, com ${s.staff}`}
                onClick={() => {
                  setLost('');
                  setSlot(s);
                }}
              >
                {s.label.split(', às ')[1]}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/** Booking without a conversation: the service, then all free times by week. */
export function Booking(p: { api: Client; clinic: ClinicInfo; initial?: string; onDone: () => void }) {
  const [service, setService] = useState<Service | null>(p.clinic.services.find((s) => s.id === p.initial) ?? null);
  const [from, setFrom] = useState(today());
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState('');
  const load = async (id: string, start: string) => {
    setError('');
    try {
      setSlots((await p.api.slots(id, start)).slots);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    if (!service) return;
    setSlots(null);
    void load(service.id, from);
  }, [service, from]);

  if (!service) {
    return (
      <>
        <h3>Que serviço procura?</h3>
        <div class="services">
          {p.clinic.services.map((s) => (
            <button type="button" key={s.id} onClick={() => setService(s)}>
              <b>{s.name}</b>
              <span>{s.price}</span>
              <small>{s.minutes} minutos</small>
            </button>
          ))}
        </div>
      </>
    );
  }
  const assessment = p.clinic.services.find((s) => s.id === 'avaliacao');
  return (
    <>
      <button
        class="link"
        type="button"
        onClick={() => {
          setService(null);
          setFrom(today());
        }}
      >
        Escolher outro serviço
      </button>
      {error && (
        <div class="stack">
          <p class="err" role="alert">
            {error}
          </p>
          <button class="btn line" type="button" onClick={() => load(service.id, from)}>
            Tentar de novo
          </button>
        </div>
      )}
      {!slots && !error && (
        <div class="wait" aria-label="A procurar vagas">
          <i />
          <i />
          <i />
        </div>
      )}
      {slots && !slots.length && <p>Não há vagas nestas duas semanas.</p>}
      {slots && (
        <TimeChoice
          key={service.id}
          api={p.api}
          clinic={p.clinic}
          service={service}
          slots={slots}
          source="site"
          onDone={p.onDone}
          onRefresh={() => load(service.id, from)}
          onAssessment={assessment && (() => setService(assessment))}
        />
      )}
      {slots && (
        <div class="times">
          {from > today() && (
            <button type="button" onClick={() => setFrom(addDays(from, -14))}>
              Duas semanas antes
            </button>
          )}
          <button type="button" onClick={() => setFrom(addDays(from, 14))}>
            Duas semanas depois
          </button>
        </div>
      )}
    </>
  );
}

const STATE = { requested: 'À espera de confirmação', confirmed: 'Confirmada', cancelled: 'Cancelada' };

/** The appointments that this browser made. */
export function MyBookings(p: { api: Client; clinic: ClinicInfo }) {
  const [items, setItems] = useState<(Mine & { token: string })[] | null>(null);
  const [sure, setSure] = useState('');
  const [error, setError] = useState('');
  const load = async () => {
    const found = await Promise.all(
      tokens.all().map((token) =>
        p.api
          .mine(token)
          .then((m) => ({ ...m, token }))
          .catch((e: ApiError) => {
            if (e.status === 404) tokens.remove(token);
            else setError(e.message);
            return null;
          }),
      ),
    );
    setItems(found.filter((x) => x !== null && !x.past) as (Mine & { token: string })[]);
  };
  useEffect(() => void load(), []);
  const cancel = async (token: string) => {
    setError('');
    await p.api.cancel(token).catch((e: Error) => setError(e.message));
    setSure('');
    await load();
  };
  if (!items)
    return (
      <div class="wait" aria-label="A carregar">
        <i />
        <i />
        <i />
      </div>
    );
  return (
    <>
      {error && (
        <p class="err" role="alert">
          {error}
        </p>
      )}
      {!items.length && <p>Não há marcações feitas neste dispositivo.</p>}
      {items.map((m) => (
        <div class="card" key={m.token}>
          <h3>{m.service}</h3>
          <p>
            {m.label}, com {m.staff}.
          </p>
          <p class="state">{STATE[m.status]}</p>
          {m.canCancel &&
            (sure === m.token ? (
              <button class="btn" type="button" onClick={() => cancel(m.token)}>
                Sim, cancelar
              </button>
            ) : (
              <button class="link" type="button" onClick={() => setSure(m.token)}>
                Cancelar esta marcação
              </button>
            ))}
          {m.status !== 'cancelled' && !m.canCancel && (
            <p class="muted">
              Para alterar com menos de {p.clinic.cancelHours} horas, ligue {p.clinic.phone}.
            </p>
          )}
        </div>
      ))}
    </>
  );
}
