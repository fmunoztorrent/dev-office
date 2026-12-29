// The guide for whoever works here with little context (AGENTS.md, .agents/notes, scripts/guide.mjs): short, true and with
// nothing it names missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ALWAYS, AREAS, ROOT, areaOf, guide, testsOf } from '../scripts/guide.mjs';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const AGENTS = read('AGENTS.md');
const notes = fs.readdirSync(path.join(ROOT, '.agents/notes')).filter((f) => f.endsWith('.md'));

test('AGENTS.md cabe en la cabeza de un modelo chico: lo de una sola parte va en su nota', () => {
  assert.ok(Buffer.byteLength(AGENTS) < 24_000, `${Buffer.byteLength(AGENTS)} bytes: pasa algo a una nota`);
  assert.ok(AGENTS.indexOf('## Empieza aquí') < 700, 'lo primero, qué hacer');
  for (const f of notes) assert.ok(AGENTS.includes(`.agents/notes/${f}`), `${f}: di en AGENTS.md cuándo leerla`);
});

test('nada de lo que nombra la tabla falta: ni un archivo, ni un test', () => {
  const table = AGENTS.slice(AGENTS.indexOf('## Qué me piden'), AGENTS.indexOf('## Qué es'));
  const named = [...table.matchAll(/`((?:public|server|test|scripts|engines|themes|characters|docs)\/[\w./-]*)`/g)].map((m) => m[1]);
  assert.ok(named.length > 25);
  for (const f of named) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  for (const f of ['AGENTS.md', ...notes.map((n) => `.agents/notes/${n}`)]) {
    for (const [, to] of read(f).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) if (!/^https?:/.test(to)) assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), decodeURI(to))), `${f} → ${to}`);
  }
});

test('para cualquier archivo dice qué nota leer y qué correr', () => {
  for (const a of AREAS) if (a.note) assert.ok(notes.includes(`${a.note}.md`), a.note);
  for (const t of ALWAYS) assert.ok(fs.existsSync(path.join(ROOT, t)), t);
  for (const [file, note] of [['public/sim.js', 'gente'], ['engines/canvas/client/index.js', 'dibujo'], ['public/sdk/abilities.js', 'personajes'], ['server/tasks.js', 'encargos'], ['public/main.js', 'pantalla'], ['server/store.js', 'datos']]) assert.equal(areaOf(file)?.note, note, file);
  assert.ok(testsOf('public/why.js').includes('test/why.test.js'));
  assert.deepEqual(testsOf('test/why.test.js'), ['test/why.test.js']);
  const g = guide(['public/why.js', 'public/locales/es.js', 'no/existe.js']);
  assert.ok(g.notes[0].file.endsWith('gente.md') && g.says.length === 2 && g.tests.includes('test/i18n.test.js'));
});
