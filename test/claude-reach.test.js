// What you send reaches the Claude Code session you have open (server/reach.js), with the real hook of a free
// session (integrations/claude-code/hook.mjs, DEV_TEAM_OFFICE_WAIT) and a terminal `claude` that is signed out.
import './es.js';
import './fixtures/awake.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startServer } from '../server/server.js';
import { AgentHealth } from '../server/health.js';
import { ClaudeReach } from '../server/reach.js';

const HOOK = path.join(import.meta.dirname, '..', 'integrations', 'claude-code', 'hook.mjs');
const until = async (fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('it never happened'); };

async function office() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-reach-'));
  const dir = path.join(home, 'tienda');
  fs.mkdirSync(dir);
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, health: new AgentHealth({ probe: (agent) => (agent === 'claude-code' ? false : null) }) });
  const call = (method, p, body) => fetch(server.url + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const children = [];
  const hook = (event, extra = {}, env = {}) => {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEV_TEAM_OFFICE_|CLAUDE)/.test(k)));
    const child = spawn(process.execPath, [HOOK], { env: { ...clean, HOME: home, DEV_TEAM_OFFICE_URL: server.url, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.stdin.end(JSON.stringify({ session_id: 'c1', cwd: dir, hook_event_name: event, ...extra }));
    const ended = new Promise((r) => child.on('close', (code) => r({ code, out, err })));
    return { child, ended };
  };
  const free = () => hook('Stop', {}, { DEV_TEAM_OFFICE_WAIT: '1' });
  const waiting = () => until(async () => (await call('GET', '/v1/state')).targets.some((x) => x.sessions.some((s) => s.session === 'c1' && s.live)));
  return { server, dir, call, hook, free, waiting, // (a session still waiting would keep a failed test open for ever)
    close: async () => { for (const c of children) c.kill(); await server.close(); fs.rmSync(home, { recursive: true, force: true }); } };
}

test('an order wakes the free Claude session its character works in, and its answer comes back', async () => {
  const o = await office();
  try {
    // two more repositories: without the open session it would have to ask which one
    for (const name of ['uno', 'dos']) { const p = path.join(o.dir, '..', name); fs.mkdirSync(p); await o.call('POST', '/v1/agents', { path: p, harness: 'claude-code', name, bin: '/no/claude' }); }
    await o.hook('UserPromptSubmit', { prompt: 'hola' }).ended;
    await o.hook('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: path.join(o.dir, 'server', 'api.js') } }).ended;
    await o.hook('Stop').ended;
    const w = o.free();
    await until(async () => o.server.hub.reach.list().some((s) => !s.busy));
    await new Promise((r) => setTimeout(r, 1800));

    const sent = await o.call('POST', '/v1/messages', { type: 'order', role: 'backend', text: 'Corrige la suma del carrito' });
    assert.equal(sent.ok, true, sent.error);
    const woke = await w.ended;
    assert.equal(woke.code, 2, 'code 2 wakes an idle session');
    assert.match(woke.err, /Corrige la suma del carrito/);
    assert.equal((await o.call('GET', `/v1/tasks/${sent.task.id}`)).task.status, 'running');

    await o.hook('Stop', { last_assistant_message: 'Listo: ya suma bien.' }).ended;
    const { task } = await o.call('GET', `/v1/tasks/${sent.task.id}`);
    assert.equal(task.status, 'done');
    assert.equal(task.result, 'Listo: ya suma bien.');
  } finally { await o.close(); }
});

test('a session in the middle of a turn takes it when the turn ends', async () => {
  const o = await office();
  try {
    await o.hook('UserPromptSubmit', { prompt: 'hola' }).ended;
    const target = (await o.call('GET', '/v1/state')).targets.find((x) => x.sessions.some((s) => s.session === 'c1'));
    assert.ok(target, 'an open session is somewhere to send work, without a .devteam folder');
    const sent = await o.call('POST', '/v1/messages', { type: 'run', target: target.id, session: 'c1', text: 'Y los tests', level: 'simple' });
    assert.equal(sent.task.status, 'queued');
    const { out } = await o.hook('Stop').ended;
    assert.match(JSON.parse(out).reason, /Y los tests/);
  } finally { await o.close(); }
});

for (const [how, bin] of [['is signed out', process.execPath], ['is not installed', '/no/claude']]) test(`a question goes to the open session when the terminal's Claude ${how}`, async () => {
  const was = process.env.DEV_TEAM_OFFICE_CLAUDE_BIN;
  process.env.DEV_TEAM_OFFICE_CLAUDE_BIN = bin;
  const o = await office();
  try {
    await o.hook('UserPromptSubmit', { prompt: 'hola' }).ended;
    await o.hook('Stop').ended;
    const w = o.free();
    await o.waiting();
    const asked = o.call('POST', '/v1/ask', { text: '¿Cómo está armado el proyecto?', role: 'manager', wait: true });
    // (an answer before the session wakes is a no: said here, instead of waiting for ever)
    const woke = await Promise.race([w.ended, asked.then((a) => assert.fail(a.error || 'answered without the session'))]);
    assert.equal(woke.code, 2);
    assert.match(woke.err, /Cómo está armado el proyecto/);
    await o.hook('Stop', { last_assistant_message: 'En tres carpetas.' }).ended;
    assert.equal((await asked).ask.answer, 'En tres carpetas.');
  } finally { await o.close(); if (was === undefined) delete process.env.DEV_TEAM_OFFICE_CLAUDE_BIN; else process.env.DEV_TEAM_OFFICE_CLAUDE_BIN = was; }
});

test('a brief to a project whose Claude cannot start a new session goes to the one open there; with none, it says why', async () => {
  const o = await office();
  try {
    const no = o.server.hub.submit({ text: 'algo', agent: 'claude-code', mode: 'launch', cwd: o.dir, launch: { bin: process.execPath } });
    assert.equal(no.ok, false);
    assert.match(no.error, /sesión/);
    await o.hook('UserPromptSubmit', { prompt: 'hola' }).ended;
    const yes = o.server.hub.submit({ text: 'algo', agent: 'claude-code', mode: 'launch', cwd: o.dir, launch: { bin: process.execPath } });
    assert.equal(yes.task.session, 'c1');
    assert.equal((await o.call('GET', '/v1/tasks')).warnings[0].open, true);
  } finally { await o.close(); }
});

test('the wait ends when you type, when another one replaces it and when the session closes; subagents do not count', async () => {
  const r = new ClaudeReach({ take: () => null, holdMs: 40 });
  r.onEvent({ session_id: 'a', hook_event_name: 'Stop', cwd: '/x' });
  const first = r.wait('a', '/x');
  const second = r.wait('a', '/x');
  assert.deepEqual(await first, { stop: true });
  r.onEvent({ session_id: 'a', hook_event_name: 'PreToolUse', cwd: '/x', agent_id: 's1' });
  assert.equal(r.list()[0].busy, false);
  r.onEvent({ session_id: 'a', hook_event_name: 'UserPromptSubmit', cwd: '/x' });
  assert.deepEqual(await second, { stop: true });
  r.onEvent({ session_id: 'a', hook_event_name: 'Stop', cwd: '/x' });
  assert.deepEqual(await r.wait('a', '/x'), { again: true });
  const last = r.wait('a', '/x');
  r.onEvent({ session_id: 'a', hook_event_name: 'SessionEnd' });
  assert.deepEqual(await last, { stop: true });
  assert.equal(r.has('a'), false);
});
