// Web Crypto only: the same code runs in Node and in the browser demo.
const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export const sha256 = async (s: string) => b64(await crypto.subtle.digest('SHA-256', enc.encode(s)));

const ITERATIONS = 310_000;
async function derive(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return b64(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
      key,
      256,
    ),
  );
}
/** The comparison time does not depend on where the texts differ. */
function same(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % Math.max(b.length, 1));
  return diff === 0;
}
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${ITERATIONS}.${b64(salt)}.${await derive(password, salt, ITERATIONS)}`;
}

const HOURS = 10;
export class Sessions {
  private readonly key: Promise<CryptoKey>;
  private readonly passwordHash: string;
  constructor(secret: string, passwordHash: string) {
    if (secret.length < 32) throw new Error('SESSION_SECRET must have at least 32 characters');
    if (passwordHash.split('.').length !== 3)
      throw new Error('RECEPTION_PASSWORD_HASH is not valid. Run: npm run password');
    this.passwordHash = passwordHash;
    // The password hash is part of the key, so a new password ends every open session.
    this.key = crypto.subtle.importKey(
      'raw',
      enc.encode(secret + passwordHash),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
  }
  async check(password: string): Promise<boolean> {
    const [iterations, salt, hash] = this.passwordHash.split('.') as [string, string, string];
    return same(await derive(password, unb64(salt), Number(iterations)), hash);
  }
  private sign = async (v: string) => b64(await crypto.subtle.sign('HMAC', await this.key, enc.encode(v)));
  async open(now: Date): Promise<{ value: string; maxAge: number }> {
    const until = String(now.getTime() + HOURS * 3_600_000);
    return { value: `${until}.${await this.sign(until)}`, maxAge: HOURS * 3600 };
  }
  async valid(cookie: string | undefined, now: Date): Promise<boolean> {
    const [until, mac] = (cookie ?? '').split('.');
    return !!until && !!mac && Number(until) > now.getTime() && same(mac, await this.sign(until));
  }
}
