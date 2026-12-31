// The library's prompt log: every prompt sent to an agent is saved in the archive as kind "prompt"
// with its agent, model, session id and result; questions answered in the article thread are saved
// there too, multi-line, and the archive entries can be attached as input for another prompt.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import { openStore } from '../server/store.js';
import { Archive } from '../server/archive.js';
import { PromptLedger } from '../server/prompt-ledger.js';
import { startServer } from '../server/server.js';

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-promptlog-'))); dirs.push(d); return d; };
const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); }
  throw new Error('timeout');
};
const post = (base, p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('PromptLedger: guarda el prompt, su sesión y el resultado; actualiza la misma entrada y conserva las líneas', () => {
  const store = openStore(':memory:');
  try {
    const archive = new Archive({ store, registry: {} });
    const ledger = new PromptLedger({ archive });
    const task = { id: 't1', status: 'running', agent: 'pi', model: 'opencode-go/x', session: 'pi-1', cwd: '/proj', output: [], detail: '' };
    ledger.track(task, { prompt: 'Hazme un resumen\ncon dos líneas', title: 'Resumen del artículo', from: 'you', mode: 'prompt' });
    let list = store.listKnowledge({ kind: 'prompt' });
    assert.equal(list.length, 1);
    const id = list[0].id;
    assert.equal(list[0].title, 'Resumen del artículo');
    assert.equal(list[0].config.session, 'pi-1');
    assert.equal(list[0].config.status, 'running');
    assert.equal(list[0].config.prompt, 'Hazme un resumen\ncon dos líneas');
    assert.ok(list[0].body.startsWith('## Prompt\n\nHazme un resumen\ncon dos líneas'));
    assert.equal(list[0].origin.startsWith('prompt:'), true);
    // the session id changes when it becomes known, and the result arrives when the task ends
    Object.assign(task, { session: 'pi-2', status: 'done', output: ['Primera línea', 'Resultado final'] });
    ledger.syncTask(task);
    list = store.listKnowledge({ kind: 'prompt' });
    assert.equal(list.length, 1, 'actualiza la misma entrada');
    assert.equal(list[0].id, id);
    assert.equal(list[0].config.session, 'pi-2');
    assert.equal(list[0].config.status, 'done');
    assert.equal(list[0].config.result, 'Primera línea\nResultado final');
    assert.ok(list[0].body.includes('\n\n## Resultado\n\nPrimera línea\nResultado final'));
    // a failed task keeps the reason as its result
    Object.assign(task, { status: 'failed', output: [], detail: 'Provider finish_reason: content_filter' });
    ledger.syncTask(task);
    assert.equal(store.getKnowledge(id).config.result, 'Provider finish_reason: content_filter');
    // an answer-mode question has no session, but saves its title, prompt and multi-line answer
    ledger.answer({ prompt: 'Resume el artículo\nen puntos', result: 'Punto uno\nPunto dos', agent: 'claude-code', model: 'sonnet', cwd: '/x', title: 'Pregunta sobre el artículo', from: 'you' });
    const all = store.listKnowledge({ kind: 'prompt' });
    assert.equal(all.length, 2);
    const ans = all.find((x) => x.title === 'Pregunta sobre el artículo');
    assert.equal(ans.config.mode, 'answer');
    assert.equal(ans.config.session, null);
    assert.equal(ans.config.agent, 'claude-code');
    assert.equal(ans.config.model, 'sonnet');
    assert.equal(ans.config.result, 'Punto uno\nPunto dos');
    assert.ok(ans.body.endsWith('## Resultado\n\nPunto uno\nPunto dos'));
  } finally { store.close(); }
});

test('POST /v1/instructions mode answer: la respuesta queda en la biblioteca, en varias líneas', async () => {
  const dir = tmp();
  const spawn = () => {
    const child = new EventEmitter();
    child.pid = 99999999;
    child.kill = () => {};
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    setImmediate(() => { child.stdout.emit('data', 'Un resumen\nen varias líneas.\n'); child.emit('close', 0); });
    return child;
  };
  const find = (bin) => (bin === 'claude' ? '/usr/bin/claude' : null);
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, loops: { autostart: false }, launchers: { find, run: async () => '', spawn } });
  try {
    const r = await post(server.url, '/v1/instructions', { mode: 'answer', text: 'Resume el artículo adjunto', title: 'Resumen del artículo', agent: 'claude-code', model: 'sonnet', cwd: dir });
    const out = await r.json();
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.equal(out.answer, 'Un resumen\nen varias líneas.');
    const list = (await (await fetch(`${server.url}/v1/knowledge?kind=prompt`)).json()).entries;
    assert.equal(list.length, 1);
    assert.equal(list[0].kind, 'prompt');
    assert.equal(list[0].title, 'Resumen del artículo');
    assert.equal(list[0].config.agent, 'claude-code');
    assert.equal(list[0].config.model, 'sonnet');
    assert.equal(list[0].config.session, null);
    assert.equal(list[0].config.result, 'Un resumen\nen varias líneas.');
    assert.equal(list[0].config.status, 'done');
    const got = await (await fetch(`${server.url}/v1/knowledge/${list[0].id}`)).json();
    assert.match(got.entry.body, /## Prompt\n\nResume el artículo adjunto\n\n## Resultado\n\nUn resumen\nen varias líneas\./);
  } finally { await server.close(); }
});

test('POST /v1/prompt: guarda el prompt con el id de sesión del agente que lo tomó y lo actualiza al terminar', async () => {
  const dir = tmp();
  const find = (bin) => (['pi', 'claude', 'opencode'].includes(bin) ? `/usr/bin/${bin}` : null);
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, loops: { autostart: false }, launchers: { find, run: async () => '' } });
  const ws = new WebSocket(server.url.replace(/^http/, 'ws') + '/v1/ws');
  try {
    await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
    ws.on('message', (d) => {
      const m = JSON.parse(d);
      if (m.type === 'task') ws.send(JSON.stringify({ type: 'task_update', id: m.id, status: 'accepted' }));
    });
    ws.send(JSON.stringify({ type: 'register', agent: 'pi', session: 'pi-live', cwd: dir }));
    await until(() => server.hub.snapshot().agents.length === 1);
    const r = await post(server.url, '/v1/prompt', { text: 'Arregla el login\ny conserva el contexto', agent: 'pi', cwd: dir, title: 'Prompt de prueba' });
    const out = await r.json();
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.equal(out.session, 'pi-live');
    const getEntry = async () => {
      const list = (await (await fetch(`${server.url}/v1/knowledge?kind=prompt`)).json()).entries;
      if (!list.length) return null;
      return (await (await fetch(`${server.url}/v1/knowledge/${list[0].id}`)).json()).entry;
    };
    let entry = await until(async () => { const e = await getEntry(); return e && e.config.session === 'pi-live' && e.config.status === 'running' ? e : null; });
    assert.equal(entry.title, 'Prompt de prueba');
    assert.equal(entry.config.prompt, 'Arregla el login\ny conserva el contexto');
    assert.equal(entry.config.agent, 'pi');
    assert.equal(entry.config.mode, 'prompt');
    const id = entry.id;
    server.office.ingest('pi', { session: 'pi-live', cwd: dir, kind: 'turn_end' });
    entry = await until(async () => { const e = await getEntry(); return e && e.config.status === 'done' ? e : null; });
    assert.equal(entry.id, id);
    assert.equal(entry.config.session, 'pi-live');
    const all = (await (await fetch(`${server.url}/v1/knowledge?kind=prompt`)).json()).entries;
    assert.equal(all.length, 1, 'un prompt enviado es una sola entrada');
  } finally { try { ws.close(); } catch { /* closed */ } await server.close(); }
});

test('la foto del archivo no lleva el texto entero de los prompts; la entrada sí', () => {
  const store = openStore(':memory:');
  try {
    const archive = new Archive({ store, registry: {} });
    const long = 'x'.repeat(5000);
    new PromptLedger({ archive }).track({ id: 't1', status: 'running', agent: 'pi', model: 'm', session: 's', cwd: '/p', output: [], detail: '' }, { prompt: long, title: 'Largo', from: 'you', mode: 'prompt' });
    const [e] = archive.snapshot().recent;
    assert.equal(e.config.prompt, undefined);
    assert.equal(e.config.agent, 'pi');
    assert.ok(JSON.stringify(archive.snapshot()).length < 2000);
    assert.equal(archive.get(e.id).config.prompt, long);
  } finally { store.close(); }
});
