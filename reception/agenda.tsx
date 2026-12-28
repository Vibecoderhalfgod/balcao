import { useEffect, useRef, useState } from 'preact/hooks';
import { addDays, clock, dayLabel, local, momentLabel, weekday } from '../src/core/time.ts';
import { phoneText, SOURCE, useDesk, type Appointment, type Closure, type Slot } from './data.ts';

type DayData = { day: string; holiday: boolean; closures: Closure[]; appointments: Appointment[] };

export function Agenda(p: {
  day: string;
  setDay: (d: string) => void;
  selected: string | null;
  select: (id: string | null) => void;
}) {
  const { setup, call, tick, act } = useDesk();
  const [data, setData] = useState<DayData | null>(null);
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState(setup.staff[0]!.id);
  useEffect(() => {
    let current = true;
    void act(async () => {
      const d = await call<DayData>('GET', `/api/desk/agenda?day=${p.day}`);
      if (current) setData(d);
    }, 'quiet');
    return () => void (current = false);
  }, [p.day, tick]);

  const chosen = data?.appointments.find((a) => a.id === p.selected);
  useEffect(() => {
    if (chosen) setPerson(chosen.staff_id);
  }, [chosen?.staff_id, chosen?.id]);

  const shifts = setup.shifts.filter((s) => s.weekday === weekday(p.day));
  const all = setup.shifts;
  const first = Math.floor(Math.min(...all.map((s) => s.start_min)) / 60) * 60;
  const span = Math.ceil(Math.max(...all.map((s) => s.end_min)) / 60) * 60 - first;
  const top = (minutes: number) => `calc(${minutes - first} * var(--minute))`;
  const now = local(new Date(), setup.tz);
  const closed = data?.holiday || data?.closures.some((c) => c.staff_id === null);
  const reason = data?.holiday ? 'Feriado. A clínica está fechada.' : data?.closures.find((c) => c.staff_id === null);
  const open = adding || !!chosen;

  return (
    <>
      <div class="head">
        <h1>{dayLabel(p.day)}</h1>
        <div class="row">
          <button class="btn line" type="button" aria-label="Dia anterior" onClick={() => p.setDay(addDays(p.day, -1))}>
            Anterior
          </button>
          <button class="btn line" type="button" disabled={p.day === setup.today} onClick={() => p.setDay(setup.today)}>
            Hoje
          </button>
          <button class="btn line" type="button" aria-label="Dia seguinte" onClick={() => p.setDay(addDays(p.day, 1))}>
            Seguinte
          </button>
          <input
            class="field"
            style="width:auto"
            type="date"
            aria-label="Escolher o dia"
            value={p.day}
            onChange={(e) => e.currentTarget.value && p.setDay(e.currentTarget.value)}
          />
          <button
            class="btn"
            type="button"
            onClick={() => {
              p.select(null);
              setAdding(true);
            }}
          >
            Nova marcação
          </button>
        </div>
      </div>
      {closed && (
        <p class="banner">
          {typeof reason === 'string' ? reason : `A clínica está fechada. ${(reason as Closure)?.reason ?? ''}`}
        </p>
      )}
      <div class="people" role="group" aria-label="Profissional">
        {setup.staff.map((s) => (
          <button
            class="btn line"
            type="button"
            key={s.id}
            aria-pressed={person === s.id}
            onClick={() => setPerson(s.id)}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div class={`agenda ${open ? 'open' : ''}`}>
        <div>
          <div class="sheet book" style={{ '--cols': setup.staff.length, '--span': span }}>
            <div class="corner" />
            {setup.staff.map((s) => (
              <div class={`who ${s.id === person ? '' : 'other'}`} key={s.id}>
                <b>{s.name}</b>
                <small>{s.role}</small>
              </div>
            ))}
            <div class="hours" aria-hidden="true">
              {Array.from({ length: span / 60 - 1 }, (_, i) => (
                <span key={i} style={{ top: top(first + (i + 1) * 60) }}>
                  {clock(first + (i + 1) * 60)}
                </span>
              ))}
            </div>
            {setup.staff.map((s) => (
              <div
                class={`col ${s.id === person ? '' : 'other'}`}
                key={s.id}
                role="list"
                aria-label={`Marcações: ${s.name}`}
              >
                {!closed &&
                  !data?.closures.some((c) => c.staff_id === s.id) &&
                  shifts
                    .filter((x) => x.staff_id === s.id)
                    .map((x) => (
                      <div
                        class="on"
                        key={x.start_min}
                        style={{ top: top(x.start_min), height: `calc(${x.end_min - x.start_min} * var(--minute))` }}
                      />
                    ))}
                {data?.day === p.day &&
                  data.appointments
                    .filter((a) => a.staff_id === s.id)
                    .map((a) => {
                      const start = local(new Date(a.starts_at), setup.tz).minutes;
                      const minutes = (Date.parse(a.ends_at) - Date.parse(a.starts_at)) / 60_000;
                      return (
                        <div role="listitem" key={a.id}>
                          <button
                            type="button"
                            class={`apt ${a.status} ${minutes < 40 ? 'short' : ''}`}
                            aria-pressed={a.id === p.selected}
                            style={{ top: top(start), height: `calc(${minutes} * var(--minute) - 2px)` }}
                            onClick={() => {
                              setAdding(false);
                              p.select(a.id === p.selected ? null : a.id);
                            }}
                          >
                            <b>{a.name}</b>
                            <span>
                              {clock(start)}, {a.service}
                            </span>
                            {a.status === 'requested' && minutes >= 55 && <span>Por confirmar</span>}
                          </button>
                        </div>
                      );
                    })}
                {p.day === now.day && now.minutes > first && now.minutes < first + span && (
                  <div class="now" style={{ top: top(now.minutes) }} />
                )}
              </div>
            ))}
          </div>
          <p class="key">
            <span>
              <i class="r" />
              Por confirmar
            </span>
            <span>
              <i />
              Confirmada
            </span>
            <span>
              <i class="o" />
              Fora do horário
            </span>
          </p>
        </div>
        {chosen && (
          <Detail key={chosen.id} a={chosen} onClose={() => p.select(null)} onMoved={(day) => p.setDay(day)} />
        )}
        {adding && (
          <NewAppointment
            day={p.day}
            onClose={() => setAdding(false)}
            onDone={(day, id) => {
              setAdding(false);
              p.setDay(day);
              p.select(id);
            }}
          />
        )}
      </div>
    </>
  );
}

function Close(p: { onClick: () => void }) {
  return (
    <button class="x" type="button" aria-label="Fechar" onClick={p.onClick}>
      <svg
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M3 3l12 12M15 3 3 15" />
      </svg>
    </button>
  );
}

/** Free times on one day, for one service. The server gives them, so this list and the widget agree. */
function Times(p: { service: string; day: string; exclude?: string; value: Slot | null; onPick: (s: Slot) => void }) {
  const { call, setup, act } = useDesk();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  useEffect(() => {
    setSlots(null);
    void act(
      async () =>
        setSlots(
          (
            await call<{ slots: Slot[] }>(
              'GET',
              `/api/desk/slots?service=${p.service}&from=${p.day}${p.exclude ? `&exclude=${p.exclude}` : ''}`,
            )
          ).slots,
        ),
      'quiet',
    );
  }, [p.service, p.day]);
  if (!slots) return <p class="muted">A procurar vagas</p>;
  if (!slots.length) return <p>Não há vagas neste dia.</p>;
  return (
    <div class="stack">
      {setup.staff
        .filter((s) => slots.some((x) => x.staffId === s.id))
        .map((s) => (
          <div key={s.id}>
            <p class="muted">{s.name}</p>
            <div class="times">
              {slots
                .filter((x) => x.staffId === s.id)
                .map((x) => (
                  <button type="button" key={x.startsAt} aria-pressed={p.value === x} onClick={() => p.onPick(x)}>
                    {clock(local(new Date(x.startsAt), setup.tz).minutes)}
                  </button>
                ))}
            </div>
          </div>
        ))}
    </div>
  );
}

function Detail(p: { a: Appointment; onClose: () => void; onMoved: (day: string) => void }) {
  const { act, call, setup } = useDesk();
  const { a } = p;
  const [mode, setMode] = useState<'view' | 'move' | 'cancel' | 'erase'>('view');
  const [day, setDay] = useState(local(new Date(a.starts_at), setup.tz).day);
  const [slot, setSlot] = useState<Slot | null>(null);
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.focus(), []);
  const change = (body: object, message: string) =>
    act(() => call('PATCH', `/api/desk/appointments/${a.id}`, { version: a.version, ...body }), message);
  return (
    <aside
      class="sheet side stack"
      ref={box}
      tabIndex={-1}
      aria-label={`Marcação de ${a.name}`}
      onKeyDown={(e) => e.key === 'Escape' && p.onClose()}
    >
      <header>
        <div>
          <h2>{a.name}</h2>
          <span class={`state ${a.status}`}>{a.status === 'requested' ? 'Por confirmar' : 'Confirmada'}</span>
        </div>
        <Close onClick={p.onClose} />
      </header>
      <dl>
        <dt>Telefone</dt>
        <dd>
          <a href={`tel:${a.phone}`}>{phoneText(a.phone)}</a>
        </dd>
        <dt>Serviço</dt>
        <dd>{a.service}</dd>
        <dt>Hora</dt>
        <dd>{momentLabel(new Date(a.starts_at), setup.tz)}</dd>
        <dt>Com</dt>
        <dd>{a.staff}</dd>
        <dt>Origem</dt>
        <dd>{SOURCE[a.source]}</dd>
      </dl>
      {mode === 'view' && (
        <>
          {a.status === 'requested' && (
            <button class="btn" type="button" onClick={() => change({ action: 'confirm' }, 'Marcação confirmada')}>
              Confirmar
            </button>
          )}
          <button class="btn line" type="button" onClick={() => setMode('move')}>
            Mudar a hora
          </button>
          <div class="row">
            <button class="link" type="button" onClick={() => setMode('cancel')}>
              Cancelar marcação
            </button>
            <button class="link" type="button" onClick={() => setMode('erase')}>
              Apagar dados
            </button>
          </div>
        </>
      )}
      {mode === 'move' && (
        <>
          <div>
            <label for="move-day">Novo dia</label>
            <input
              class="field"
              id="move-day"
              type="date"
              value={day}
              min={setup.today}
              onChange={(e) => {
                if (e.currentTarget.value) {
                  setDay(e.currentTarget.value);
                  setSlot(null);
                }
              }}
            />
          </div>
          <Times service={a.service_id} day={day} exclude={a.id} value={slot} onPick={setSlot} />
          <button
            class="btn"
            type="button"
            disabled={!slot}
            onClick={async () => {
              if (
                await change(
                  { action: 'move', staffId: slot!.staffId, startsAt: slot!.startsAt },
                  'Hora alterada e confirmada',
                )
              ) {
                setMode('view');
                p.onMoved(day);
              }
            }}
          >
            Guardar e confirmar
          </button>
          <button class="link" type="button" onClick={() => setMode('view')}>
            Voltar
          </button>
        </>
      )}
      {(mode === 'cancel' || mode === 'erase') && (
        <>
          <p>
            {mode === 'cancel'
              ? 'A hora fica livre para outra pessoa. Avise o paciente por telefone.'
              : 'Apaga a marcação, o nome e o telefone. Não é possível recuperar.'}
          </p>
          <button
            class="btn red"
            type="button"
            onClick={async () => {
              if (
                mode === 'cancel'
                  ? await change({ action: 'cancel' }, 'Marcação cancelada')
                  : await act(() => call('DELETE', `/api/desk/appointments/${a.id}`), 'Dados apagados')
              )
                p.onClose();
            }}
          >
            {mode === 'cancel' ? 'Sim, cancelar' : 'Sim, apagar'}
          </button>
          <button class="link" type="button" onClick={() => setMode('view')}>
            Voltar
          </button>
        </>
      )}
    </aside>
  );
}

function NewAppointment(p: { day: string; onClose: () => void; onDone: (day: string, id: string) => void }) {
  const { setup, act, call } = useDesk();
  const services = setup.services.filter((s) => s.active);
  const [service, setService] = useState(services[0]!.id);
  const [day, setDay] = useState(p.day < setup.today ? setup.today : p.day);
  const [slot, setSlot] = useState<Slot | null>(null);
  const id = useRef(crypto.randomUUID());
  return (
    <aside class="sheet side" aria-label="Nova marcação" onKeyDown={(e) => e.key === 'Escape' && p.onClose()}>
      <form
        class="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget as HTMLFormElement);
          if (
            slot &&
            (await act(
              () =>
                call('POST', '/api/desk/appointments', {
                  id: id.current,
                  serviceId: service,
                  staffId: slot.staffId,
                  startsAt: slot.startsAt,
                  name: f.get('name'),
                  phone: f.get('phone'),
                }),
              'Marcação guardada',
            ))
          )
            p.onDone(day, id.current);
        }}
      >
        <header>
          <h2>Nova marcação</h2>
          <Close onClick={p.onClose} />
        </header>
        <div>
          <label for="new-service">Serviço</label>
          <select
            class="field"
            id="new-service"
            value={service}
            onChange={(e) => {
              setService(e.currentTarget.value);
              setSlot(null);
            }}
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label for="new-day">Dia</label>
          <input
            class="field"
            id="new-day"
            type="date"
            value={day}
            min={setup.today}
            onChange={(e) => {
              if (e.currentTarget.value) {
                setDay(e.currentTarget.value);
                setSlot(null);
              }
            }}
          />
        </div>
        <Times service={service} day={day} value={slot} onPick={setSlot} />
        <div>
          <label for="new-name">Nome</label>
          <input class="field" id="new-name" name="name" required maxLength={60} autocomplete="off" />
        </div>
        <div>
          <label for="new-phone">Telefone</label>
          <input class="field" id="new-phone" name="phone" type="tel" required maxLength={24} autocomplete="off" />
        </div>
        <button class="btn" disabled={!slot}>
          {slot ? 'Guardar marcação' : 'Escolha uma hora'}
        </button>
      </form>
    </aside>
  );
}
