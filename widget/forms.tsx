import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ApiError } from './api.ts';

export type Contact = { name: string; phone: string; consent: boolean };

/** Name, phone and consent. The same form ends a booking and a callback. */
export function ContactForm(p: {
  button: string;
  clinic: string;
  onSend: (c: Contact) => Promise<void>;
  children?: ComponentChildren;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const fields = error?.fields ?? {};
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus();
  }, [error]);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(form.current!);
    setBusy(true);
    setError(null);
    try {
      await p.onSend({
        name: String(data.get('name')),
        phone: String(data.get('phone')),
        consent: data.get('consent') === 'on',
      });
    } catch (x) {
      setError(x as ApiError);
      setBusy(false);
    }
  }
  const field = (name: 'name' | 'phone' | 'consent') => ({
    id: `${id}-${name}`,
    name,
    'aria-invalid': !!fields[name],
    'aria-describedby': fields[name] ? `${id}-${name}-e` : undefined,
  });
  const message = (name: string) =>
    fields[name] && (
      <p class="err" id={`${id}-${name}-e`}>
        {fields[name]}
      </p>
    );

  return (
    <form class="fields" ref={form} onSubmit={submit} noValidate>
      {p.children}
      <div>
        <label for={`${id}-name`}>Nome</label>
        <input {...field('name')} autocomplete="name" maxLength={60} />
        {message('name')}
      </div>
      <div>
        <label for={`${id}-phone`}>Telefone</label>
        <input {...field('phone')} type="tel" autocomplete="tel" maxLength={24} />
        {message('phone')}
      </div>
      <div>
        <label class="check">
          <input type="checkbox" {...field('consent')} />
          <span>Autorizo a {p.clinic} a usar estes dados para me contactar sobre este pedido.</span>
        </label>
        {message('consent')}
      </div>
      {error && !Object.keys(fields).length && (
        <p class="err" role="alert">
          {error.message}
        </p>
      )}
      <button class="btn" disabled={busy}>
        {busy ? 'A enviar' : p.button}
      </button>
    </form>
  );
}
