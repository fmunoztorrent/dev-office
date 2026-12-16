import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { startServer } from '../server/server.js';
import { runTui } from '../tui/app.js';
import { localFeed } from '../tui/feeds.js';
import { computeLayout } from '../tui/view.js';
import { TEAM, applyAppearance } from '../public/sim.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(25); }
  throw new Error('timeout');
};

test('desde la terminal: ⚙ → Personajes → renombrar a Marco → ctrl+s guarda y se aplica', async () => {
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false });
  const cols = 160, rows = 46;
  const stdin = Object.assign(new EventEmitter(), { isTTY: true, setRawMode() {}, setEncoding() {}, resume() {}, pause() {} });
  const stdout = Object.assign(new EventEmitter(), { columns: cols, rows, out: '', write(s) { this.out += s; return true; } });
  const type = (s) => stdin.emit('data', s);
  const done = runTui({ feed: localFeed(server), stdin, stdout, colorMode: 'truecolor' });
  try {
    await sleep(150);
    const { gearCell } = computeLayout(cols, rows); // the ⚙ goes inside the scene, top right
    type(`\x1b[<0;${gearCell.col + 2};${gearCell.row + 1}M`); // 1-based clicks, in the middle of « ⚙ »
    await until(() => stdout.out.includes('⚙ Ajustes') && stdout.out.includes('Idioma'));
    type('\x1b[C'); // tabs: General → Projects
    await until(() => stdout.out.includes('Agregar departamento'));
    type('\x1b[C'); // → Repositorios
    await until(() => stdout.out.includes('Repositorios registrados'));
    type('\x1b[C'); // → Personajes
    await until(() => stdout.out.includes('Pelo largo'));
    type('\x1b[B'); // Character (Marco by default)
    type('\x1b[B'); // Nombre
    for (let i = 0; i < 5; i++) type('\x7f');
    type('Tito');
    type('\x13'); // ctrl+s
    await until(() => server.store.getAppearance().manager?.name === 'Tito');
    await until(() => TEAM.manager.name === 'Tito'); // applied live to the office
  } finally {
    type('\x1b'); // closes settings if it was left open
    type('q');
    await done;
    await server.close();
    applyAppearance({});
  }
});

test('los ajustes de la terminal dicen dónde está el resto: los del navegador, con su dirección', async () => {
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false });
  const cols = 160, rows = 80;
  const stdin = Object.assign(new EventEmitter(), { isTTY: true, setRawMode() {}, setEncoding() {}, resume() {}, pause() {} });
  const stdout = Object.assign(new EventEmitter(), { columns: cols, rows, out: '', write(s) { this.out += s; return true; } });
  const type = (s) => stdin.emit('data', s);
  const done = runTui({ feed: localFeed(server), stdin, stdout, colorMode: 'truecolor' });
  // the screen is drawn cell by cell with colors in between: what it says, without the escapes
  const said = () => stdout.out.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  try {
    await sleep(150);
    const { gearCell } = computeLayout(cols, rows);
    type(`\x1b[<0;${gearCell.col + 2};${gearCell.row + 1}M`);
    await until(() => said().includes('⚙ Ajustes') && said().includes('Idioma'));
    await until(() => said().includes('Lo demás (departamentos, infraestructura, el mapa') && said().includes(`${server.url}/#settings`));
  } finally {
    type('\x1b');
    type('q');
    await done;
    await server.close();
  }
});
