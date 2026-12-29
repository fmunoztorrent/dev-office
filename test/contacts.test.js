// The contacts (public/contacts-ui.js): everyone in one list, as the chats of a phone, and what a conversation says.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inOrder, linesOf } from '../public/contacts-ui.js';
import { ACTIONS } from '../public/interface.js';

const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('primero quien espera tu respuesta, después con quien hablaste último, y el resto como viene', () => {
  const people = [{ id: 'manager' }, { id: 'qa', last: { ts: 5 } }, { id: 'backend' }, { id: 'crew:a', waits: true }, { id: 'plugin:x', last: { ts: 9 } }];
  assert.deepEqual(inOrder(people).map((p) => p.id), ['crew:a', 'plugin:x', 'qa', 'manager', 'backend']);
  assert.equal(people[0].id, 'manager', 'la lista que le dan no cambia');
});

test('una conversación hecha de pedidos: lo más viejo arriba, lo tuyo y luego lo suyo; lo que cancelaste no está', () => {
  const w = (id, status, createdAt, more = {}) => ({ id, status, createdAt, updatedAt: createdAt + 1, asked: `pedido ${id}`, title: id, answers: [], ...more });
  const lines = linesOf([w('c', 'working', 30, { progress: 'leyendo' }), w('b', 'cancelled', 20), w('a', 'done', 10, { asked: '' })]);
  assert.deepEqual(lines.map((x) => [x.who, x.text || x.work.id]), [['you', 'a'], ['them', 'a'], ['you', 'pedido c'], ['them', 'c']], 'sin texto, su título');
  assert.equal(new Set(lines.map((x) => x.key)).size, lines.length);
  // (its key changes with what it says, so it is drawn again only then)
  assert.notEqual(linesOf([w('c', 'working', 30, { progress: 'escribiendo' })])[1].key, lines[3].key);
  assert.deepEqual(linesOf([]), []);
});

test('la gente está en un solo lugar: nadie tiene su propio botón aparte', () => {
  const ids = ACTIONS.map((a) => a.id);
  assert.ok(ids.includes('contacts'));
  for (const gone of ['crew', 'experts']) assert.ok(!ids.includes(gone), gone);
  // and from there you reach what each of them had: creating someone, their card, an expert's quick actions
  const main = read('main.js');
  for (const way of ['crewUi.talk()', 'crewUi.open(crewOf(c.id))', 'phone.open(x.id)', 'plugins.open(']) assert.ok(main.slice(main.indexOf('function everyone()')).includes(way), way);
});

test('lo que dice la gente entra como texto o como el Markdown seguro, nunca como HTML', () => {
  const sets = [...read('contacts-ui.js').matchAll(/innerHTML\s*=\s*([^;]+);/g)].map((m) => m[1]);
  assert.deepEqual(sets, ['renderMarkdown(text)']);
});

test('al volver la conexión, lo que estás mirando se pregunta de nuevo: nunca se queda en «Pensándolo»', () => {
  // (a phone that locks loses what was said meanwhile; the state it gets on the way back has to reach the open screen)
  const back = read('main.js').split('requests.set(st.works);')[1].slice(0, 200);
  assert.match(back, /appsUi\.set\(st\.appRuns\);\s+contacts\.again\(\);/);
  assert.match(read('contacts-ui.js'), /again: \(\) => \{ if \(dlg\?\.open\) load\(\); \}/);
  assert.match(read('main.js'), /plugins\.set\(st\.plugins \|\| \[\]\);\s+plugins\.again\(\);/);
  assert.match(read('plugins.js'), /again: \(\) => shown\?\.refresh\(\)/);
  const set = (f) => { const s = read(f); return s.slice(s.indexOf('    set(list) {'), s.indexOf('    hear,', s.indexOf('    set(list) {'))); };
  assert.match(set('apps-ui.js'), /was\?\.open\) call\('GET', `app-runs\/\$\{was\.id\}`\)[\s\S]*hear\(out\.run\)/);
  assert.match(set('request-ui.js'), /shown\?\.open\) callWorks\('GET', at\(shown\)\)[\s\S]*hear\(out\.work\)/);
});

test('a quien acabas de contratar ya está en la lista cuando se abre su conversación', () => {
  // (the office tells who works a few seconds later: from a phone, their chat did not open)
  const started = /function started\(c\) \{([\s\S]*?)\n  \}/.exec(read('crew-ui.js'))[1];
  assert.ok(started.indexOf('crew = [') >= 0 && started.indexOf('crew = [') < started.indexOf('onHired('), started);
  assert.equal(read('crew-ui.js').match(/started\(out\.character\)/g).length, 2, 'las dos formas de contratar');
});
