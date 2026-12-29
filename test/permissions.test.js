// What Claude Code asks you, answered from the office (server/permissions.js) through its PermissionRequest hook
// (integrations/claude-code/hook.mjs): a permission, a question with options and a plan, without herdr.
import './es.js';
import './fixtures/awake.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PermissionDesk } from '../server/permissions.js';
import { startServer } from '../server/server.js';

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'integrations', 'claude-code', 'hook.mjs');
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('timeout'); };
const suggestions = [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test' }], behavior: 'allow', destination: 'localSettings' }, { type: 'setMode', mode: 'bypassPermissions', destination: 'session' }];
const bash = { id: 'ask-00001', session_id: 's1', cwd: '/x', tool_name: 'Bash', tool_input: { command: 'npm test', description: 'Correr los tests' }, permission_suggestions: suggestions };

test('un permiso: se ve el comando exacto, y tu sí vuelve tal cual; para la sesión, sin escribir reglas para siempre', async () => {
  const desk = new PermissionDesk();
  let out = desk.wait(bash);
  const [q] = desk.list();
  assert.equal(q.question, '¿Puede usar Bash? Correr los tests\n\n$ npm test');
  assert.deepEqual(q.options.map((o) => o.label), ['Sí, esta vez', 'Sí, y no volver a preguntarlo en esta sesión', 'No']);
  assert.equal(q.options[1].detail, 'Bash(npm test)', 'nunca ofrece saltarse todos los permisos');
  assert.equal(desk.answer(q.id, { option: 0 }).status, 409, 'sin decir a qué pregunta, no');
  assert.equal(desk.answer(q.id, { rev: q.rev, option: 7 }).status, 400);
  assert.equal(desk.answer(q.id, { rev: q.rev, option: 0 }).ok, true);
  assert.deepEqual(await out, { decision: { behavior: 'allow', updatedInput: bash.tool_input } });
  assert.deepEqual([desk.list().length, desk.answer(q.id, { rev: q.rev, option: 0 }).status], [0, 404]);

  out = desk.wait({ ...bash, id: 'ask-00002' });
  desk.answer('ask-00002', { rev: desk.list()[0].rev, option: 1 });
  assert.deepEqual((await out).decision.updatedPermissions, [{ ...suggestions[0], destination: 'session' }]);

  out = desk.wait({ ...bash, id: 'ask-00003' });
  desk.answer('ask-00003', { rev: desk.list()[0].rev, cancel: true });
  assert.equal((await out).decision.behavior, 'deny');
});

test('nada se esconde: los caracteres invisibles se ven, y un texto cortado dice cuánto falta', () => {
  const desk = new PermissionDesk();
  desk.wait({ ...bash, tool_input: { command: 'echo a\u202e\u0007b' } });
  assert.match(desk.list()[0].question, /echo a\\u202e\\u0007b/);
  desk.wait({ ...bash, id: 'ask-largo', tool_input: { command: `${'a'.repeat(9000)}FIN` } });
  assert.match(desk.get('ask-largo').question, /faltan \d+ caracteres[\s\S]*FIN$/);
  desk.close();
});

test('una pregunta con opciones: una por una, y se pueden marcar varias', async () => {
  const desk = new PermissionDesk();
  const input = { questions: [{ question: '¿Base?', multiSelect: false, options: [{ label: 'Postgres' }, { label: 'SQLite' }] }, { question: '¿Qué más?', multiSelect: true, options: [{ label: 'Tests' }, { label: 'Docs' }] }] };
  const out = desk.wait({ ...bash, tool_name: 'AskUserQuestion', tool_input: input });
  const pick = (option) => desk.answer(bash.id, { rev: desk.get(bash.id).rev, option });
  assert.equal(pick(1).more, true);
  assert.equal(desk.get(bash.id).question, '2/2 · ¿Qué más?');
  pick(0); pick(1);
  assert.deepEqual(desk.get(bash.id).options.map((o) => o.label), ['☑ Tests', '☑ Docs', 'Listo (2)']);
  pick(2);
  assert.deepEqual((await out).decision, { behavior: 'allow', updatedInput: { ...input, answers: { '¿Base?': 'SQLite', '¿Qué más?': 'Tests, Docs' } } });
});

test('un trabajo en segundo plano te espera horas: no se rinde mientras vas en camino con el teléfono', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const desk = new PermissionDesk({ holdMs: 20 * 3600_000 });
  desk.wait({ ...bash, alone: true });
  t.mock.timers.tick(10 * 3600_000);
  assert.equal(desk.list().length, 1);
  t.mock.timers.tick(2 * 3600_000);
  assert.equal(desk.list().length, 0, 'antes que el tope de su hook (12 h)');
});

test('si contestas en el computador, la pregunta se va de la oficina; en segundo plano no espera para siempre', async () => {
  const desk = new PermissionDesk({ graceMs: 20, aloneMs: 40 });
  let lost;
  desk.wait(bash, (f) => { lost = f; });
  lost();
  await until(() => !desk.list().length);
  const out = desk.wait({ ...bash, id: 'ask-00004' });
  desk.onEvent({ session_id: 's1', hook_event_name: 'PostToolUse', tool_name: 'Read', tool_input: {} });
  assert.equal(desk.list().length, 1, 'otra herramienta no es la respuesta');
  desk.onEvent({ session_id: 's1', hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: bash.tool_input });
  assert.deepEqual(await out, { stop: true });
  assert.deepEqual(await desk.wait({ ...bash, id: 'ask-00005', alone: true }), { stop: true });
  assert.deepEqual(await desk.wait({ ...bash, id: 'ask-00006', alone: true }), { stop: true });
  assert.equal(desk.list().length, 0, 'la segunda ya no espera');
});

function hook(url, input, env = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-perm-'));
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEV_TEAM|CLAUDE|HERDR)/.test(k)));
  const child = spawn(process.execPath, [HOOK], { env: { ...clean, HOME: home, DEV_TEAM_OFFICE_URL: url, ...env } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stdin.end(JSON.stringify({ hook_event_name: 'PermissionRequest', permission_mode: 'default', ...input }));
  return { child, end: new Promise((r) => child.on('exit', (code) => r({ code, out }))) };
}

test('de punta a punta: el hook lleva el permiso a la oficina, contestas por la API y Claude recibe la decisión', async () => {
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, herdr: false, permissions: { graceMs: 50 } });
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-perm-p-'));
  const input = { session_id: 's9', cwd, tool_name: 'Bash', tool_input: { command: 'npm publish' } };
  const asked = async () => (await (await fetch(`${server.url}/v1/prompts`)).json()).prompts;
  const answer = async (q, choice) => (await fetch(`${server.url}/v1/prompts/${q.id}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rev: q.rev, ...choice }) })).json();
  try {
    let h = hook(server.url, input);
    let q = await until(async () => (await asked())[0]);
    assert.deepEqual([q.session, q.agent, q.pane], ['s9', 'claude-code', null]);
    const session = () => server.company.get('main').sessions.get('s9');
    assert.equal(session().status, 'waiting');
    assert.equal((await answer(q, { option: 0 })).ok, true);
    const { code, out } = await h.end;
    assert.equal(code, 0);
    assert.deepEqual(JSON.parse(out).hookSpecificOutput, { hookEventName: 'PermissionRequest', decision: { behavior: 'allow', updatedInput: input.tool_input } });
    assert.notEqual(session().status, 'waiting');

    // answered on the computer: Claude Code ends the hook
    h = hook(server.url, input);
    await until(async () => (await asked())[0]);
    h.child.kill();
    await until(async () => !(await asked()).length);

    // a `claude -p` of yours, or no office: it says nothing, at once
    assert.deepEqual(await hook(server.url, input, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }).end, { code: 0, out: '' });
    assert.deepEqual(await hook('http://127.0.0.1:9', input).end, { code: 0, out: '' });
  } finally { await server.close(); }
});
