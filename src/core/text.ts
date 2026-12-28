/** Lower case, no accents, single spaces. All matching in this project uses this form. */
export const plain = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Removes control characters from text that a person typed. */
export const clean = (s: string): string =>
  s
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const STOP = new Set(
  'a o as os um uma uns umas de do da dos das e em no na nos nas para por com sem que qual quais como quando onde quanto quantos e ou se me meu minha seu sua eu ele ela voces voce posso pode podem tem ter tenho ha esta estao ser sao ao aos mais muito ja la aqui isso este esta esse essa ai fazer faz fazem quero queria gostava preciso saber dizer ola bom boa dia tarde noite obrigado obrigada favor clinica'.split(
    ' ',
  ),
);

/** Content words, cut to a short stem so that "marcação" and "marcar" match. */
export function stems(s: string): string[] {
  return [
    ...new Set(
      plain(s)
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 1 && !STOP.has(w))
        .map((w) => w.replace(/s$/, '').slice(0, 5)),
    ),
  ];
}
