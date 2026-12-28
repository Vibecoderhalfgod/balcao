// Builds public/ (for the server) and demo-dist/ (static, for GitHub Pages).
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { build, type BuildOptions, type Plugin } from 'esbuild';
import { clinic } from '../src/clinic.ts';
import { escapeHtml, footer, header, pages, type Page } from '../example/pages.ts';

const common: BuildOptions = {
  bundle: true,
  minify: true,
  target: 'es2022',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  legalComments: 'none',
  logLevel: 'warning',
};
/** PGlite has branches for Node. They never run in a browser, so the Node modules are empty there. */
const noNode: Plugin = {
  name: 'no-node',
  setup(b) {
    b.onResolve({ filter: /^(node:.*|fs|fs\/promises|path|url|util|crypto|module)$/ }, (a) => ({
      path: a.path,
      namespace: 'empty',
    }));
    b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'module.exports = {}' }));
  },
};
const write = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
};
const head = (title: string, description: string) => `<!doctype html>
<html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><meta name="theme-color" content="#102f36"><link rel="icon" href="/icon.svg" type="image/svg+xml">`;
const sheet = '<link rel="stylesheet" href="/site.css">';

const notFound: Page = {
  path: '/404.html',
  title: `Página não encontrada | ${clinic.name}`,
  description: 'Página não encontrada.',
  body: '<div class="w top"><h1>Esta página não existe</h1><p class="lead">O endereço pode ter mudado.</p><p class="acts" style="margin-top:28px"><a class="btn" href="/">Página inicial</a></p></div><div class="gap"></div>',
};

async function buildServerFiles() {
  await rm('public', { recursive: true, force: true });
  await cp('example/static', 'public', { recursive: true });
  await build({
    ...common,
    entryPoints: ['widget/embed.ts'],
    outfile: 'public/widget.js',
    format: 'iife',
    loader: { '.css': 'text' },
  });
  await build({ ...common, entryPoints: ['reception/main.ts'], outfile: 'public/recepcao/app.js', format: 'esm' });
  await build({
    ...common,
    entryPoints: ['reception/style.css'],
    outfile: 'public/recepcao/style.css',
    external: ['/fonts/*'],
  });
  for (const p of [...pages, notFound]) {
    const html = `${head(p.title, p.description)}<meta name="robots" content="noindex">${sheet}</head><body class="${p.path === '/' ? 'home' : ''}">${header(p.nav)}<main id="conteudo" tabindex="-1">${p.body}</main>${footer}<script type="module" src="/site.js"></script><script src="/widget.js" data-launcher="off" defer></script></body></html>`;
    await write(join('public', p.path.endsWith('.html') ? p.path : `${p.path}index.html`), html);
  }
  await write(
    'public/recepcao/index.html',
    `${head(`Recepção | ${clinic.name}`, 'Área reservada.')}<meta name="robots" content="noindex"><link rel="stylesheet" href="/recepcao/style.css"></head><body><div id="app"></div><script type="module" src="/recepcao/app.js"></script></body></html>`,
  );
}

async function buildDemo() {
  const out = 'demo-dist';
  const lite = 'node_modules/@electric-sql/pglite/dist';
  const id = (path: string) => (path === '/' ? 'inicio' : path.split('/').filter(Boolean).at(-1));
  const local = (html: string) =>
    html.replace(/href="(\/[^"]*)"/g, (_, p: string) => `href="#${id(p)}"`).replace(/(src|srcset)="\//g, '$1="');
  await rm(out, { recursive: true, force: true });
  for (const dir of ['img', 'fonts']) await cp(`example/static/${dir}`, join(out, dir), { recursive: true });
  for (const f of ['pglite.wasm', 'initdb.wasm', 'pglite.data']) await cp(join(lite, f), join(out, f));
  await build({
    ...common,
    entryPoints: ['demo/main.ts'],
    outfile: join(out, 'demo.js'),
    format: 'esm',
    loader: { '.css': 'text' },
    plugins: [noNode],
  });
  await build({ ...common, entryPoints: ['example/static/site.js'], outfile: join(out, 'site.js'), format: 'esm' });
  const css = `${await readFile('example/static/site.css', 'utf8')}\n${await readFile('demo/demo.css', 'utf8')}`;
  await build({
    ...common,
    stdin: { contents: css, loader: 'css', resolveDir: '.' },
    outfile: join(out, 'demo.css'),
    external: ['fonts/*'],
    target: 'es2022',
  });
  const sections = pages
    .map((p, i) => `<div class="page" id="p-${id(p.path)}"${i ? ' hidden' : ''}>${local(p.body)}</div>`)
    .join('\n');
  await write(
    join(out, 'index.html'),
    `<!doctype html>
<html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Balcão</title><meta name="claude:search" content="Interactive demo in European Portuguese of Balcão, an AI front desk for small clinics. A visitor asks questions and books a real free time on the website of a fictional clinic; the reception view shows a daily agenda, requests and unanswered questions. Aerial salt pans in teal and rose; reception looks like a paper appointment book. Also called a clinic booking system with a chatbot."><link rel="stylesheet" href="demo.css"></head>
<body class="home"><nav class="switch" aria-label="Demonstração"><p><b>Balcão</b>Marque no site. Veja o pedido na recepção.</p><a href="#inicio">Site da clínica</a><a href="#recepcao">Recepção <span id="new"></span></a></nav>
<div id="site">${local(header())}<main id="conteudo" tabindex="-1">${sections}</main>${local(footer)}</div><div id="desk" hidden></div>
<script type="module" src="site.js"></script><script type="module" src="demo.js"></script></body></html>`,
  );
}

await buildServerFiles();
await buildDemo();
console.log('Built public/ and demo-dist/');
