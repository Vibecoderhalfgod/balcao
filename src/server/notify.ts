import type { Options } from './app.ts';

/** Email with Resend. The email has no name and no phone: reception reads them behind the login. */
export function emailNotifier(o: {
  key: string;
  from: string;
  to: string[];
  siteUrl: string;
}): NonNullable<Options['notify']> {
  return async (n) => {
    const subject = n.kind === 'booking' ? `Novo pedido: ${n.service}` : 'Pedido de contacto';
    const text = `${n.kind === 'booking' ? `${n.service}, ${n.when}.` : 'Um paciente pediu um contacto.'}\n\nVer na recepção: ${o.siteUrl}/recepcao/`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(6000),
      headers: { authorization: `Bearer ${o.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: o.from, to: o.to, subject, text }),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}`);
  };
}
