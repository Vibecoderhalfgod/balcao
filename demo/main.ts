// The complete system in one page: the website, the API, Postgres (WebAssembly) and reception. No server.
import css from '../widget/style.css';
import deskCss from '../reception/style.css';
import { mount } from '../widget/widget.tsx';
import { mountReception } from '../reception/reception.tsx';
import type { Fetch } from '../widget/api.ts';
import { clinic } from '../src/clinic.ts';
import { openLite } from '../src/db/lite.ts';
import { SCHEMA } from '../src/db/schema.ts';
import { seed } from '../src/db/seed.ts';
import { Store } from '../src/store.ts';
import { rules } from '../src/assistant/rules.ts';
import { createApp } from '../src/server/app.ts';
import { addSamples } from './sample.ts';
import { hostModel } from './host-model.ts';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const file = async (name: string) => {
  const res = await fetch(name);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res;
};

let firstDay = '';
async function start() {
  const [pglite, initdb, bundle] = await Promise.all([
    file('pglite.wasm')
      .then((r) => r.arrayBuffer())
      .then((b) => WebAssembly.compile(b)),
    file('initdb.wasm')
      .then((r) => r.arrayBuffer())
      .then((b) => WebAssembly.compile(b)),
    file('pglite.data').then((r) => r.blob()),
  ]);
  const db = await openLite({ pgliteWasmModule: pglite, initdbWasmModule: initdb, fsBundle: bundle });
  await db.exec(SCHEMA);
  await seed(db, clinic);
  const store = new Store(db, clinic);
  firstDay = await addSamples(store);
  return createApp({
    store,
    engine: (await hostModel()) ?? rules,
    sessions: null,
    origins: [],
    log: (event, data) => console.info(event, data ?? ''),
  });
}

// The page shows at once. Requests wait for the database.
const app = start();
app.catch((e: Error) => {
  console.error(e);
  $('.demo p').textContent =
    'A base de dados da demonstração não abriu neste navegador. O site funciona, mas sem marcações.';
});
const request: Fetch = async (path, init) => {
  const res = await (await app).request(path, init);
  if (init?.method && init.method !== 'GET') dispatchEvent(new Event('balcao:changed'));
  return res;
};
window.Balcao = mount({ css, fetch: request, launcher: null });

// Pages: the address after # chooses one.
const count = (n: number) => {
  $('#new').textContent = n ? String(n) : '';
};
const pages = [...document.querySelectorAll<HTMLElement>('.page')];
let opened = false;
function show() {
  const name = location.hash.slice(1) || 'inicio';
  const desk = name === 'recepcao';
  $('#site').hidden = desk;
  $('#desk').hidden = !desk;
  document.body.classList.toggle('at-desk', desk);
  for (const a of document.querySelectorAll<HTMLAnchorElement>('.switch a'))
    (a.hash === '#recepcao') === desk ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  if (desk) window.Balcao!.close();
  else {
    const page = pages.find((p) => p.id === `p-${name}`) ?? pages[0]!;
    for (const p of pages) p.hidden = p !== page;
    document.body.classList.toggle('home', page === pages[0]);
  }
  if (!opened) {
    opened = true;
    // The website and reception have separate styles, so reception gets its own shadow root.
    const shadow = $('#desk').attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = deskCss
      .replace(/@font-face\s*\{[^}]*\}/, '')
      .replace(':root', ':host')
      .replace(/^body/m, ':host');
    const root = document.createElement('div');
    shadow.append(style, root);
    mountReception(root, { fetch: request, onCount: count, day: () => app.then(() => firstDay) });
  }
  $('.head').classList.remove('up');
  scrollTo({ top: 0, behavior: 'instant' });
}
addEventListener('hashchange', show);
show();
