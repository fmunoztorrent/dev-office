// What you see while the game starts (public/starting.js): only the engine that is on, never another one before it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createStart } from '../public/starting.js';

const setup = () => {
  const screen = { starting: true, removeAttribute() { this.starting = false; } }, frames = [], timers = [];
  const start = createStart(screen, { frame: (fn) => frames.push(fn), after: (fn, ms) => timers.push({ fn, ms }) });
  const tick = () => new Promise((r) => setImmediate(r));
  return { screen, frames, timers, start, tick };
};

test('la pantalla parte cubierta y se descubre cuando el motor encendido ya dibujó', async () => {
  const { screen, frames, start, tick } = setup();
  let loaded; start.until([new Promise((r) => { loaded = r; })]);
  start.until(Promise.resolve()); // (what changes later does not uncover it before)
  await tick();
  assert.equal(frames.length, 0, 'todavía carga');
  loaded(); await tick();
  frames.shift()();
  assert.equal(screen.starting, true, 'le falta dibujar');
  frames.shift()();
  assert.equal(screen.starting, false);
  await start.ready;
});

test('un motor que falla, o una oficina que no contesta, no dejan la pantalla cubierta', async () => {
  const bad = setup();
  bad.start.until(Promise.reject(new Error('boom')));
  await bad.tick();
  bad.frames.shift()(); bad.frames.shift()();
  assert.equal(bad.screen.starting, false);
  const silent = setup();
  silent.timers[0].fn();
  assert.equal(silent.screen.starting, false);
});

test('la página parte cubierta desde su HTML, antes de que corra nada', () => {
  const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
  assert.match(read('index.html'), /id="screen" data-starting/);
  assert.match(read('style.css'), /\.screen\[data-starting\] > \* \{ visibility: hidden/);
});

/** The page around public/first.js: what it asks for, says and reloads. */
const firstPage = ({ memory = new Map(), language = 'es-CL' } = {}) => {
  const out = { links: [], notes: [], reloads: 0, timers: [], covered: true, memory };
  const element = (tag) => ({ tag, setAttribute() {}, replaceChildren(...kids) { this.kids = kids; }, remove() { out.notes.splice(out.notes.indexOf(this), 1); } });
  const heard = {};
  const document = {
    head: { append: (x) => out.links.push(x) }, body: { append: (x) => out.notes.push(x) }, createElement: element, getElementById: () => ({}),
    querySelector: (q) => (q === '.first-note' ? out.notes[0] : out.covered ? {} : null), addEventListener: (name, fn) => { heard[name] = fn; },
  };
  const sessionStorage = memory && { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) };
  class MutationObserver { constructor(fn) { out.changed = () => fn([], { disconnect() {} }); } observe() {} }
  new Function('document', 'navigator', 'sessionStorage', 'location', 'MutationObserver', 'setTimeout', fs.readFileSync(new URL('../public/first.js', import.meta.url), 'utf8'))(
    document, { language }, sessionStorage, { reload: () => { out.reloads += 1; } }, MutationObserver, (fn) => out.timers.push(fn));
  return Object.assign(out, { fail: (id = 'game') => heard.error({ target: { id } }) });
};

test('las letras son de otro servidor: el juego nunca las espera para abrir', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const [tag] of html.matchAll(/<(?:link[^>]*rel="stylesheet"|script)[^>]*>/g)) assert.doesNotMatch(tag, /https?:/, tag);
  assert.match(html, /<script type="module" id="game" src="\/main\.js">/);
  assert.match(firstPage().links[0].href, /^https:\/\/fonts\.googleapis\.com\//);
});

test('si un archivo del juego no llega se pide otra vez, una sola; después se dice, con un botón, y nunca queda cargando para siempre', () => {
  const memory = new Map(), one = firstPage({ memory });
  one.fail('otra-cosa'); assert.equal(one.reloads, 0);
  one.fail(); assert.deepEqual([one.reloads, one.notes.length], [1, 0]);
  const two = firstPage({ memory }); two.fail();
  assert.deepEqual([two.reloads, two.notes.length], [0, 1], 'no se queda recargando');
  const [p, button] = two.notes[0].kids;
  assert.match(p.textContent, /no terminó de abrir/); button.onclick(); assert.equal(two.reloads, 1);
  two.timers[0](); assert.match(two.notes[0].kids[0].textContent, /no terminó de abrir/, 'lo que se dijo no se cambia por «está tardando»');
  const blocked = firstPage({ memory: null }); blocked.fail();
  assert.deepEqual([blocked.reloads, blocked.notes.length], [0, 1], 'sin dónde recordarlo, no recarga sola');
});

test('si tarda demasiado se dice, y se quita cuando abre; si abrió bien, la próxima vez puede volver a intentar', () => {
  const slow = firstPage({ language: 'en-US' }); slow.timers[0]();
  assert.match(slow.notes[0].kids[0].textContent, /longer than usual/);
  slow.covered = false; slow.changed(); assert.equal(slow.notes.length, 0);
  const memory = new Map([['dto.first.again', 'yes']]), fine = firstPage({ memory }); fine.covered = false; fine.timers[0]();
  assert.deepEqual([fine.notes.length, memory.size], [0, 0]);
});
