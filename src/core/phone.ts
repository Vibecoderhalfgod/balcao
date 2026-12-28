/** Returns the number in E.164 form, or null. A number without a country code is Portuguese. */
export function parsePhone(raw: string): string | null {
  let n = raw.replace(/[\s().-]/g, '').replace(/^00/, '+');
  if (/^[29]\d{8}$/.test(n)) n = `+351${n}`;
  const portuguese = /^\+351[29]\d{8}$/;
  const foreign = /^\+(?!351)[1-9]\d{7,14}$/;
  return portuguese.test(n) || foreign.test(n) ? n : null;
}
