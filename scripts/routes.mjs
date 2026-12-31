#!/usr/bin/env node
// The table of every route and message the office answers, from the code itself (server/routes, server/messages.js), as it
// goes at the end of docs/api.md and docs/api.es.md. `node scripts/routes.mjs --write` puts it there; test/structure.test.js
// says when it is out of date.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FEATURES } from '../server/routes/index.js';
import { MESSAGES } from '../server/messages.js';
import { Router } from '../server/router.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARK = ['<!-- routes: node scripts/routes.mjs --write -->', '<!-- /routes -->'];
const SAYS = {
  en: { file: 'docs/api.md', head: ['Feature', 'Routes'], messages: 'WebSocket messages (`type`)' },
  es: { file: 'docs/api.es.md', head: ['Función', 'Rutas'], messages: 'Mensajes del WebSocket (`type`)' },
};

/** Which file each feature is in: the one that exports it. */
async function features() {
  const dir = path.join(ROOT, 'server/routes'), out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x !== 'index.js')) {
    const mod = await import(pathToFileURL(path.join(dir, f)));
    for (const fn of Object.values(mod)) if (FEATURES.includes(fn)) out.push([fn, f]);
  }
  return FEATURES.map((fn) => [fn, out.find(([x]) => x === fn)[1]]);
}

/** A pattern as the documentation writes it: /v1/tasks/:id(…)/cancel → /v1/tasks/<id>/cancel. */
const said = (pattern) => pattern.replace(/:([a-zA-Z]+)(\([^)]*\))?/g, (_, name, only) => (only && /^\((?:[a-z]+\|)+[a-z]+\)$/.test(only) ? only.slice(1, -1).replaceAll('|', '\\|') : `<${name}>`));

export async function table(lang) {
  const s = SAYS[lang], rows = [];
  for (const [fn, file] of await features()) {
    const router = new Router(), by = new Map();
    fn(router.route, {});
    for (const { method, pattern } of router.all()) by.set(said(pattern), [...(by.get(said(pattern)) || []), method]);
    rows.push(`| [\`${file}\`](../server/routes/${file}) | ${[...by].map(([p, ms]) => `\`${ms.join(' ')} ${p}\``).join('<br>')} |`);
  }
  return [MARK[0], `| ${s.head.join(' | ')} |`, '|---|---|', ...rows, '', `**${s.messages}:** ${MESSAGES.map((m) => `\`${m}\``).join(', ')}.`, MARK[1]].join('\n');
}

/** The document with its table up to date (null: it has no place for one). */
export async function updated(lang) {
  const text = fs.readFileSync(path.join(ROOT, SAYS[lang].file), 'utf8'), a = text.indexOf(MARK[0]), b = text.indexOf(MARK[1]);
  return a < 0 || b < a ? null : text.slice(0, a) + await table(lang) + text.slice(b + MARK[1].length);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const lang of Object.keys(SAYS)) {
    if (!process.argv.includes('--write')) { if (lang === 'en') console.log(await table(lang)); continue; }
    const text = await updated(lang);
    if (text === null) { console.error(`${SAYS[lang].file}: no ${MARK[0]}`); process.exitCode = 1; } else fs.writeFileSync(path.join(ROOT, SAYS[lang].file), text);
  }
}
