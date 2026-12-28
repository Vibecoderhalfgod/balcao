import { useEffect, useState } from 'preact/hooks';
import { dayLabel, local, momentLabel } from '../src/core/time.ts';
import { phoneText, SOURCE, useDesk, type Closure, type Inbox } from './data.ts';

type Answer = { id: number; question: string; answer: string };

export function Requests({ inbox }: { inbox: Inbox }) {
  const { act, call, setup, goTo } = useDesk();
  return (
    <>
      <div class="head">
        <h1>Pedidos</h1>
      </div>
      <section>
        <h2>Marcações por confirmar</h2>
        <p class="muted">A hora está guardada. Ligue ao paciente e confirme.</p>
        {inbox.requested.length ? (
          <ul class="sheet list">
            {inbox.requested.map((a) => (
              <li key={a.id}>
                <div>
                  <h3>{a.name}</h3>
                  <a href={`tel:${a.phone}`}>{phoneText(a.phone)}</a>
                </div>
                <div>
                  {a.service}
                  <p class="muted">
                    {momentLabel(new Date(a.starts_at), setup.tz)}. {SOURCE[a.source]}.
                  </p>
                </div>
                <div class="row">
                  <button
                    class="btn"
                    type="button"
                    onClick={() =>
                      act(
                        () =>
                          call('PATCH', `/api/desk/appointments/${a.id}`, { action: 'confirm', version: a.version }),
                        'Marcação confirmada',
                      )
                    }
                  >
                    Confirmar
                  </button>
                  <button
                    class="btn line"
                    type="button"
                    onClick={() => goTo(local(new Date(a.starts_at), setup.tz).day, a.id)}
                  >
                    Ver na agenda
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p class="sheet empty">Está tudo confirmado.</p>
        )}
      </section>
      <section>
        <h2>Pediram para lhes ligar</h2>
        {inbox.callbacks.length ? (
          <ul class="sheet list">
            {inbox.callbacks.map((c) => (
              <li key={c.id}>
                <div>
                  <h3>{c.name}</h3>
                  <a href={`tel:${c.phone}`}>{phoneText(c.phone)}</a>
                </div>
                <p class="muted">Pedido em {momentLabel(new Date(c.created_at), setup.tz)}</p>
                <button
                  class="btn line"
                  type="button"
                  onClick={() => act(() => call('POST', `/api/desk/callbacks/${c.id}/done`, {}), 'Contacto tratado')}
                >
                  Já liguei
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p class="sheet empty">Não há contactos por fazer.</p>
        )}
      </section>
    </>
  );
}

function AnswerForm(p: {
  question: string;
  answer?: string;
  button: string;
  onSave: (a: { question: string; answer: string }) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [question, setQuestion] = useState(p.question);
  const [answer, setAnswer] = useState(p.answer ?? '');
  return (
    <form
      class="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void p.onSave({ question, answer }).then((ok) => ok && p.onCancel());
      }}
    >
      <label>
        Pergunta
        <input class="field" value={question} maxLength={200} onInput={(e) => setQuestion(e.currentTarget.value)} />
      </label>
      <label>
        Resposta aprovada
        <textarea class="field" value={answer} maxLength={600} onInput={(e) => setAnswer(e.currentTarget.value)} />
      </label>
      <div class="row">
        <button class="btn" disabled={question.trim().length < 5 || answer.trim().length < 5}>
          {p.button}
        </button>
        <button class="link" type="button" onClick={p.onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function Answers({ inbox }: { inbox: Inbox }) {
  const { act, call, tick } = useDesk();
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(
    () =>
      void act(
        async () => setAnswers((await call<{ answers: Answer[] }>('GET', '/api/desk/answers')).answers),
        'quiet',
      ),
    [tick],
  );
  const close = () => setOpen(null);
  return (
    <>
      <div class="head">
        <h1>Respostas</h1>
        <button class="btn" type="button" onClick={() => setOpen('new')}>
          Nova resposta
        </button>
      </div>
      {open === 'new' && (
        <div class="sheet" style="padding:20px;margin-bottom:24px">
          <AnswerForm
            question=""
            button="Guardar"
            onCancel={close}
            onSave={(a) => act(() => call('POST', '/api/desk/answers', a), 'O assistente já sabe responder')}
          />
        </div>
      )}
      <section>
        <h2>O assistente não soube responder</h2>
        <p class="muted">Escreva a resposta uma vez. O assistente usa-a na pergunta seguinte.</p>
        {inbox.questions.length ? (
          <ul class="sheet list">
            {inbox.questions.map((q) =>
              open === `q${q.id}` ? (
                <li class="wide" key={q.id}>
                  <AnswerForm
                    question={q.text}
                    button="Guardar resposta"
                    onCancel={close}
                    onSave={(a) =>
                      act(
                        () => call('POST', '/api/desk/answers', { ...a, questionId: q.id }),
                        'O assistente já sabe responder',
                      )
                    }
                  />
                </li>
              ) : (
                <li key={q.id}>
                  <h3>{q.text}</h3>
                  <p class="muted">{q.times === 1 ? 'Perguntada uma vez' : `Perguntada ${q.times} vezes`}</p>
                  <div class="row">
                    <button class="btn" type="button" onClick={() => setOpen(`q${q.id}`)}>
                      Responder
                    </button>
                    <button
                      class="link"
                      type="button"
                      onClick={() =>
                        act(() => call('POST', `/api/desk/questions/${q.id}/dismiss`, {}), 'Pergunta retirada')
                      }
                    >
                      Ignorar
                    </button>
                  </div>
                </li>
              ),
            )}
          </ul>
        ) : (
          <p class="sheet empty">Não há perguntas sem resposta.</p>
        )}
      </section>
      <section>
        <h2>Respostas aprovadas</h2>
        <ul class="sheet list">
          {answers.map((a) => (
            <li class="wide" key={a.id}>
              {open === `a${a.id}` ? (
                <AnswerForm
                  question={a.question}
                  answer={a.answer}
                  button="Guardar"
                  onCancel={close}
                  onSave={(x) => act(() => call('PUT', `/api/desk/answers/${a.id}`, x), 'Resposta alterada')}
                />
              ) : (
                <>
                  <h3>{a.question}</h3>
                  <p>{a.answer}</p>
                  <div class="row">
                    <button
                      class="link"
                      type="button"
                      aria-label={`Editar: ${a.question}`}
                      onClick={() => setOpen(`a${a.id}`)}
                    >
                      Editar
                    </button>
                    <button
                      class="link"
                      type="button"
                      aria-label={`Apagar: ${a.question}`}
                      onClick={() => act(() => call('DELETE', `/api/desk/answers/${a.id}`), 'Resposta apagada')}
                    >
                      Apagar
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export function Settings() {
  const { setup, act, call, tick } = useDesk();
  const [closures, setClosures] = useState<Closure[]>([]);
  useEffect(
    () =>
      void act(
        async () => setClosures((await call<{ closures: Closure[] }>('GET', '/api/desk/closures')).closures),
        'quiet',
      ),
    [tick],
  );
  return (
    <>
      <div class="head">
        <h1>Clínica</h1>
      </div>
      <div class="two">
        <section>
          <h2>Serviços e preços</h2>
          <p class="muted">O site e o assistente usam o preço novo de imediato.</p>
          <div class="sheet list">
            {setup.services.map((s) => (
              <form
                class="svc"
                key={s.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget as HTMLFormElement);
                  void act(
                    () =>
                      call('PATCH', `/api/desk/services/${s.id}`, {
                        price: f.get('price'),
                        active: f.get('active') === 'on',
                      }),
                    `${s.name}: guardado`,
                  );
                }}
              >
                <b>{s.name}</b>
                <input
                  class="field"
                  name="price"
                  defaultValue={s.price}
                  maxLength={40}
                  aria-label={`Preço de ${s.name}`}
                />
                <label class="check">
                  <input type="checkbox" name="active" defaultChecked={s.active} />
                  Activo
                </label>
                <button class="btn line" aria-label={`Guardar ${s.name}`}>
                  Guardar
                </button>
              </form>
            ))}
          </div>
        </section>
        <section>
          <h2>Dias fechados</h2>
          <p class="muted">Os feriados nacionais já estão fechados.</p>
          <div class="sheet" style="padding:20px">
            <form
              class="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget as HTMLFormElement;
                const f = new FormData(form);
                let affected = 0;
                const who = Number(f.get('staff')) || null;
                if (
                  await act(
                    async () =>
                      void (affected = (
                        await call<{ affected: number }>('POST', '/api/desk/closures', {
                          day: f.get('day'),
                          staffId: who,
                          reason: f.get('reason'),
                        })
                      ).affected),
                  )
                ) {
                  form.reset();
                  await act(
                    async () => {},
                    affected
                      ? `Dia fechado. Há ${affected} ${affected === 1 ? 'marcação' : 'marcações'} nesse dia para mudar.`
                      : 'Dia fechado',
                  );
                }
              }}
            >
              <label>
                Dia
                <input class="field" type="date" name="day" min={setup.today} required />
              </label>
              <label>
                Quem
                <select class="field" name="staff">
                  <option value="">Toda a clínica</option>
                  {setup.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Motivo
                <input class="field" name="reason" maxLength={80} />
              </label>
              <button class="btn">Fechar este dia</button>
            </form>
            <ul class="list" style="padding:12px 0 0">
              {closures.map((c) => (
                <li key={c.id} style="grid-template-columns:minmax(0,1fr) auto">
                  <div>
                    <h3>{dayLabel(c.day)}</h3>
                    <p class="muted">
                      {c.staff_id ? setup.staff.find((s) => s.id === c.staff_id)?.name : 'Toda a clínica'}
                      {c.reason && `, ${c.reason}`}
                    </p>
                  </div>
                  <button
                    class="link"
                    type="button"
                    onClick={() => act(() => call('DELETE', `/api/desk/closures/${c.id}`), 'Dia aberto')}
                  >
                    Abrir
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </>
  );
}
