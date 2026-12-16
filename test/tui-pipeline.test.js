import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server/server.js';
import { runTui } from '../tui/app.js';
import { localFeed } from '../tui/feeds.js';
import { computeLayout } from '../tui/view.js';
import { BOARD, LEFT } from '../public/sim.js';
import { startFakeAgent } from './fixtures/fake-agent.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(25); }
  throw new Error('timeout');
};

test('desde la terminal: clic en la pizarra → sólo lo que necesitas → el manager se lo da a la sesión de Pi abierta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-tui-'));
  fs.cpSync(path.join(here, '..', 'examples', 'tienda'), dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.devteam', 'pipelines', 'a-corto.json'), JSON.stringify({
    name: 'Corto', stages: [{ id: 'plan', role: 'tl', phase: 'arquitectura' }, { id: 'api', role: 'backend', needs: ['plan'] }],
  }));

  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false });
  server.store.setPrefs({ autonomy: { clarify: false } }); // this test is the dispatch itself: the analyst's review is tested in clarify.test.js
  const agent = startFakeAgent({ url: server.url, dir, session: 'pi-tui' }); // like the Pi extension
  await agent.ready;
  await until(() => server.pipelines.projects().length);
  const cols = 160, rows = 46;
  const stdin = Object.assign(new EventEmitter(), { isTTY: true, setRawMode() {}, setEncoding() {}, resume() {}, pause() {} });
  const stdout = Object.assign(new EventEmitter(), { columns: cols, rows, out: '', write(s) { this.out += s; return true; } });
  const type = (s) => stdin.emit('data', s);
  const done = runTui({ feed: localFeed(server), stdin, stdout, colorMode: 'truecolor' });
  try {
    await sleep(120);
    const L = computeLayout(cols, rows);
    const col = L.ox + Math.round((BOARD.x - LEFT + BOARD.w / 2) * L.s) + 1;
    const row = Math.floor((L.oy + Math.round((BOARD.y + BOARD.h / 2) * L.s)) / 2) + 1;
    type(`\x1b[<0;${col};${row}M`); // click on the whiteboard
    // no agent, pipeline, session or models to pick: only what you need, for the department you watch
    await until(() => stdout.out.includes('Encargo a'));
    assert.doesNotMatch(stdout.out.slice(stdout.out.lastIndexOf('Encargo a')), /Pipeline|Sesión|Modelos/);
    type('Endpoint de cupones');
    type('\r');
    // the manager: the department's only agent, in its open session
    const task = await until(() => agent.received.find((m) => m.type === 'task'));
    assert.match(task.text, /Endpoint de cupones$/);
    assert.equal(task.session, 'pi-tui');
  } finally {
    type('\x1b'); // closes the dialog if it was left open
    type('q');
    await done;
    await agent.close();
    await server.close();
  }
});
