// A task outlives the office (server/tasks.js), a failure keeps its cause (server/humanize.js), an agent that cannot
// work says so before it is sent anything (server/health.js) and the office waits for its work before closing.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { TaskHub } from '../server/tasks.js';
import { ClarifyDesk } from '../server/clarify.js';
import { AgentHealth } from '../server/health.js';
import { failureCause } from '../server/humanize.js';
import { officeWork, waitForWork } from '../server/lifecycle.js';
import { repeatedFailures } from '../server/curation.js';

const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error('timeout'); };
const post = async (url, body = {}) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();

/** A folder with a database and an agent that works until its `go` file is there. */
function place(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-life-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'claude'), repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  fs.writeFileSync(bin, `#!/bin/sh\nprintf '%s\\n---\\n' "$*" >> '${dir}/asked'\nwhile [ ! -f '${dir}/go' ]; do sleep 0.05; done\necho listo\n`, { mode: 0o755 });
  const open = (o = {}) => startServer({ port: 0, socket: null, db: path.join(dir, 'office.db'), weather: false, herdr: false, loops: { autostart: false }, curation: { autostart: false }, ...o });
  return { dir, bin, repo, open, go: () => fs.writeFileSync(path.join(dir, 'go'), ''), asked: () => (fs.existsSync(path.join(dir, 'asked')) ? fs.readFileSync(path.join(dir, 'asked'), 'utf8') : '') };
}

test('a restart cuts a task short, keeps it, and it goes on with its same id only when you say so', async (t) => {
  const p = place(t);
  const one = await p.open();
  const sent = one.hub.submit({ text: 'Escribe la portada', agent: 'claude-code', mode: 'launch', cwd: p.repo, launch: { bin: p.bin } });
  assert.equal(sent.ok, true, sent.error);
  await until(() => p.asked());
  assert.deepEqual((await officeWork(one.url)).map((x) => x.id), [sent.task.id]);
  await one.close();

  const two = await p.open();
  t.after(() => two.close());
  const cut = two.hub.snapshot().tasks.find((x) => x.id === sent.task.id);
  assert.equal(cut.status, 'failed');
  assert.equal(cut.cause, 'restart');
  assert.equal(two.store.listWorkLog()[0].cause, 'restart');
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(p.asked().split('---').length, 2, 'nothing starts again by itself');

  p.go();
  const again = await post(`${two.url}/v1/tasks/${sent.task.id}/resume`);
  assert.equal(again.ok, true, again.error);
  assert.equal(again.task.id, sent.task.id);
  await until(() => two.hub.view(sent.task.id).status === 'done');
  assert.match(p.asked(), /Escribe la portada[\s\S]*---[\s\S]*Escribe la portada/);
  assert.deepEqual(two.hub.view(sent.task.id).output, ['listo']);
  assert.equal((await post(`${two.url}/v1/tasks/${sent.task.id}/resume`)).ok, false, 'a finished one is not taken up again');

  const next = two.hub.submit({ text: 'Otra', agent: 'claude-code', mode: 'launch', cwd: p.repo, launch: { bin: p.bin } });
  assert.notEqual(next.task.id, sent.task.id, 'an id never names two tasks');
  await until(() => two.hub.view(next.task.id).status === 'done');
});

test('a task cut short that you do not want any more is left', () => {
  const store = openStore(':memory:');
  store.saveTask({ id: 't7', text: 'x', title: 'x', agent: 'pi', mode: 'launch', cwd: '/x', status: 'running', output: [], office: 'main', createdAt: 1, updatedAt: 1 });
  const hub = new TaskHub({ ingest() {}, officeOfSession: () => null }, { store });
  assert.equal(hub.view('t7').cause, 'restart');
  assert.equal(hub.cancel('t7').ok, true);
  assert.equal(new TaskHub({ ingest() {} }, { store }).view('t7').status, 'cancelled');
  store.close();
});

test('what runs in an open session or a pane goes on without the office; only if it never shows up is it cut', async () => {
  const store = openStore(':memory:');
  for (const [id, session] of [['t1', 'viva'], ['t2', 'perdida']]) store.saveTask({ id, text: 'x', title: 'x', agent: 'pi', mode: 'session', session, status: 'running', output: [], office: 'main', createdAt: 1, updatedAt: 1 });
  const hub = new TaskHub({ ingest() {}, officeOfSession: (s) => (s === 'viva' ? 'main' : null) }, { store, adriftMs: 30 });
  assert.equal(hub.view('t2').status, 'running');
  await until(() => { store.listTasks(); return hub.view('t2').status === 'failed'; });
  assert.equal(hub.view('t1').status, 'running');
  store.close();
});

test('each failure has its cause', () => {
  for (const [text, cause] of [
    ['Not logged in · Please run /login', 'signin'], ['401 · This API key has expired', 'signin'], ['Credit balance is too low', 'credit'],
    ['429 · rate limit', 'credit'], ['Claude usage limit reached', 'credit'], ['request timed out', 'timeout'], ['spawn claude ENOENT', 'missing'], ['no compila: falta una llave', 'agent'],
  ]) assert.equal(failureCause(text), cause, text);
});

test('an agent that is signed out refuses the task with the reason, and takes it as soon as you sign in', (t) => {
  const p = place(t);
  p.go();
  let signed = false;
  const store = openStore(':memory:');
  t.after(() => store.close());
  const health = new AgentHealth({ probe: () => signed });
  const hub = new TaskHub({ ingest() {}, bindSession() {} }, { store, health });
  const ask = () => hub.submit({ text: 'x', agent: 'claude-code', mode: 'launch', cwd: p.repo, launch: { bin: p.bin } });
  const no = ask();
  assert.equal(no.ok, false);
  assert.match(no.error, /Claude Code/);
  assert.equal(hub.snapshot().tasks.length, 0, 'nothing was sent nor lost');
  assert.equal(hub.snapshot().warnings[0].agent, 'claude-code');
  signed = true;
  assert.equal(ask().ok, true);
  assert.deepEqual(hub.snapshot().warnings, []);
  hub.stopAll();
});

test('running out of credit is a warning, until a task ends well or some hours go by', () => {
  let now = 1000;
  const h = new AgentHealth({ now: () => now });
  h.ended('pi', 'failed', 'credit');
  assert.match(h.warning('pi'), /Pi/);
  assert.equal(h.refusal('pi'), '', 'it is not sure: it does not stop you');
  h.ended('pi', 'done');
  assert.equal(h.warning('pi'), '');
  h.ended('pi', 'failed', 'credit');
  now += 7 * 3600_000;
  assert.equal(h.warning('pi'), '');
  h.ended('pi', 'failed', 'agent');
  assert.equal(h.warning('pi'), '', 'the work itself failing says nothing of the agent');
});

test('only the same failure, twice in a project, is worth telling the next agent', () => {
  const f = (task, detail, project = '/a') => ({ status: 'failed', task, detail, project });
  const out = repeatedFailures([f('uno', 'no compila /a/x.js:12'), f('dos', 'no compila /a/y.js:90'), f('tres', 'no compila /b/y.js:90', '/b'), f('cuatro', 'otra cosa'), { status: 'done', task: 'cinco', detail: '' }]);
  assert.deepEqual(out.map((x) => [x.project, x.tasks]), [['/a', ['uno', 'dos']]]);
});

test('closing waits for the work in progress, with an office from before it could say it too', async (t) => {
  let left = 2;
  const s = http.createServer((req, res) => {
    if (req.url === '/v1/working') { res.writeHead(404); return res.end('{}'); }
    const running = left-- > 0;
    res.end(JSON.stringify({ tasks: [{ id: 't1', mode: 'launch', status: running ? 'running' : 'done', agent: 'pi', text: 'x' }, { id: 't2', mode: 'launch', status: 'running', pane: 'p1' }] }));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => s.close());
  const said = [];
  await waitForWork({ base: `http://127.0.0.1:${s.address().port}`, every: 10, onWork: (x) => said.push(x.map((y) => y.id)) });
  assert.deepEqual(said, [['t1']], 'said once, and the pane does not count');
});

test('a brief the manager was reading, or asking you about, is still there after a restart', () => {
  const store = openStore(':memory:');
  const sent = [];
  const registry = { targets: () => [{ id: 'a', name: 'tienda', harness: 'claude-code', office: 'main', path: '/x', bin: process.execPath }], run: (m) => { sent.push(m); return { ok: true, task: { id: 't1' } }; } };
  const spawn = () => ({ on() {}, stdout: { on() {} }, kill() {} }); // it never ends reading
  const before = new ClarifyDesk({ registry, store, spawn });
  const { clarify } = before.review({ target: 'a', text: 'Haz el informe de ventas del mes con sus gráficos' });
  assert.deepEqual(before.working().map((x) => x.id), [clarify.id]);

  const after = new ClarifyDesk({ registry, store, spawn });
  const c = after.list()[0];
  assert.equal(c.status, 'asking');
  assert.equal(c.questions.length, 1);
  assert.equal(sent.length, 0, 'nothing goes by itself');
  assert.equal(after.answer(clarify.id, { answers: ['sí'] }).ok, true);
  assert.equal(sent[0].text, 'Haz el informe de ventas del mes con sus gráficos\n\nsí', 'the question of the office is not part of the brief');
  assert.equal(new ClarifyDesk({ registry, store, spawn }).list().length, 0, 'once sent, it is not kept');
  store.close();
});

test('a brief whose agent cannot take it stays with you, to send it later', () => {
  let ok = false;
  const registry = { targets: () => [{ id: 'a', name: 'tienda', harness: 'claude-code', office: 'main', path: '/x', bin: process.execPath }], run: () => (ok ? { ok, task: { id: 't1' } } : { ok, error: 'sin sesión' }) };
  let close;
  const desk = new ClarifyDesk({ registry, store: null, spawn: () => ({ on(k, f) { if (k === 'close') close = f; }, stdout: { on() {} }, kill() {} }) });
  const { clarify } = desk.review({ target: 'a', text: 'Haz el informe de ventas del mes con sus gráficos' });
  close(0);
  const c = desk.list()[0];
  assert.equal(c.status, 'asking');
  assert.match(c.questions[0], /sin sesión/);
  assert.equal(desk.answer(clarify.id, { skip: true }).ok, false);
  ok = true;
  assert.equal(desk.answer(clarify.id, { skip: true }).ok, true);
});
