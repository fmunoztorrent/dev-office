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
