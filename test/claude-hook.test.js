// The Claude Code hook (integrations/claude-code/hook.mjs) end to end: Claude Code is the backend
// and runs the pipeline in its session, chaining stages with the Stop hook; a stage that asks for
// another model runs as `claude -p --model` (here, a fake one).
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server/server.js';
import { errementariProject } from './fixtures/harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(here, '..', 'integrations', 'claude-code', 'hook.mjs');
const FAKE_CLAUDE = path.join(here, 'fixtures', 'fake-claude.mjs');
const call = (base, method, p, body) => fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json());

function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-hook-home-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-hook-proj-'));
  fs.mkdirSync(path.join(project, '.devteam', 'pipelines'), { recursive: true });
  fs.writeFileSync(path.join(project, '.devteam', 'team.json'), JSON.stringify({ name: 'Hookeado' }));
  fs.writeFileSync(path.join(project, '.devteam', 'pipelines', 'mini.json'), JSON.stringify({
    name: 'Mini', stages: [
      { id: 'plan', name: 'Plan', role: 'tl', phase: 'arquitectura' },                                  // in the session
      { id: 'impl', name: 'Implementación', role: 'backend', model: 'sonnet', needs: ['plan'], check: { run: 'true' } }, // another model: claude -p
      { id: 'review', name: 'Review', role: 'tl', phase: 'review', model: 'opus', needs: ['impl'] },    // the session's: in the session
    ],
  }));
  return { home, project, transcript: path.join(home, 'transcript.jsonl'), log: path.join(home, 'claude.log') };
}

/** Runs the hook as Claude Code would: JSON on stdin, decision on stdout. */
function hook(ctx, base, input) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [HOOK], {
      env: { ...process.env, HOME: ctx.home, DEV_TEAM_OFFICE_URL: base, DEV_TEAM_OFFICE_CLAUDE_BIN: FAKE_CLAUDE, FAKE_CLAUDE_LOG: ctx.log },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code, out }));
    child.stdin.end(JSON.stringify({ session_id: 'c1', cwd: ctx.project, transcript_path: ctx.transcript, ...input }));
  });
}
const say = (ctx, text) => fs.appendFileSync(ctx.transcript, `${JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text }] } })}\n`);

test('Claude Code ejecuta el pipeline en su sesión: Stop → siguiente etapa; otro modelo → claude -p', async () => {
  const ctx = setup();
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false });
  const base = server.url;
  try {
    // on start, the hook announces the project (and prints nothing: it would be context for Claude)
    let r = await hook(ctx, base, { hook_event_name: 'SessionStart', source: 'startup' });
    assert.deepEqual(r, { code: 0, out: '' });
    const [project] = server.pipelines.projects();
    assert.equal(project.name, 'Hookeado');
    assert.deepEqual(project.pipelines[0].hosts, [{ agent: 'claude-code', session: 'c1', live: false }]);

    // the office asks for it; it stays queued until Claude ends its turn
    const { run } = await call(base, 'POST', '/v1/pipelines', { session: 'c1', pipeline: 'mini', task: 'Exportar CSV' });
    assert.equal(run.status, 'queued');
    say(ctx, 'Hola, ¿en qué te ayudo?');
    r = await hook(ctx, base, { hook_event_name: 'Stop', stop_hook_active: false });
    let out = JSON.parse(r.out);
    assert.equal(out.decision, 'block');
    assert.match(out.reason, /^\[Dev Team Office · etapa 1\/3\]/);
    assert.match(out.reason, /Exportar CSV/);
    assert.equal(server.pipelines.snapshot().runs[0].status, 'running');
    assert.ok(fs.existsSync(path.join(ctx.home, '.dev-team-office', 'claude-runs', 'c1.json')));

    // Claude did stage 1 in its session; on stopping, stage 2 (sonnet) runs as a child and stage 3
    // (opus, the session's model) goes back to the session
    say(ctx, 'Plan: columna export en /reports');
    r = await hook(ctx, base, { hook_event_name: 'Stop', stop_hook_active: true });
    out = JSON.parse(r.out);
    assert.match(out.reason, /^\[Dev Team Office · etapa 3\/3\]/);
    assert.match(out.reason, /hecho con sonnet/); // the child's summary reaches the next stage
    const child = JSON.parse(fs.readFileSync(ctx.log, 'utf8').trim());
    assert.equal(child.model, 'sonnet');
    assert.equal(child.alias, 'c1'); // its tools show up in the session that launched it
    assert.match(child.prompt, /Plan: columna export en \/reports/);

    say(ctx, 'Review: todo bien');
    r = await hook(ctx, base, { hook_event_name: 'Stop', stop_hook_active: true });
    assert.deepEqual(r, { code: 0, out: '' }); // finished: Claude stops
    const done = server.pipelines.snapshot().runs[0];
    assert.equal(done.status, 'done');
    assert.deepEqual(done.stages.map((s) => s.status), ['done', 'done', 'done']);
    assert.equal(fs.existsSync(path.join(ctx.home, '.dev-team-office', 'claude-runs', 'c1.json')), false);
    // the office drew each phase and the gate (a Bash by the backend)
    const s = server.office.sessionSummary('c1');
    assert.deepEqual(s.flow.map((f) => `${f.role}:${f.phase}`), ['backend:arquitectura', 'backend:implementa', 'backend:review']);
    assert.equal(s.status, 'done');
  } finally {
    await server.close();
  }
});

test('cancelar desde la oficina: el hook lo recoge en el siguiente Stop; y sin oficina nunca molesta', async () => {
  const ctx = setup();
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false });
  const base = server.url;
  try {
    await hook(ctx, base, { hook_event_name: 'UserPromptSubmit', prompt: 'hola' });
    const { run } = await call(base, 'POST', '/v1/pipelines', { session: 'c1', pipeline: 'mini', task: 'X' });
    say(ctx, 'ok');
    assert.equal(JSON.parse((await hook(ctx, base, { hook_event_name: 'Stop' })).out).decision, 'block');
    await call(base, 'POST', `/v1/pipelines/${run.id}/cancel`);
    say(ctx, 'plan');
    const r = await hook(ctx, base, { hook_event_name: 'Stop', stop_hook_active: true });
    assert.deepEqual(r, { code: 0, out: '' });
    assert.equal(server.pipelines.snapshot().runs[0].status, 'cancelled');

    // a direct task also arrives at Stop
    await call(base, 'POST', '/v1/tasks', { agent: 'claude-code', session: 'c1', text: 'Escribe los tests del login' });
    const t = JSON.parse((await hook(ctx, base, { hook_event_name: 'Stop' })).out);
    assert.match(t.reason, /Escribe los tests del login/);
  } finally {
    await server.close();
  }
  // office stopped: it exits 0 and prints nothing
  assert.deepEqual(await hook(ctx, 'http://127.0.0.1:9', { hook_event_name: 'Stop' }), { code: 0, out: '' });
});

test('a una sesión de Claude ya abierta, el /task de Errementari le llega expandido en el Stop', async () => {
  const ctx = { ...setup(), project: errementariProject() };
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false });
  server.store.setPrefs({ autonomy: { clarify: false } }); // the dispatch itself (the review: clarify.test.js)
  const base = server.url;
  try {
    await hook(ctx, base, { hook_event_name: 'SessionStart', source: 'startup' }); // the session announces its path
    const { agent } = await call(base, 'POST', '/v1/agents', { path: ctx.project, harness: 'claude-code' });
    const r = await call(base, 'POST', `/v1/agents/${agent.id}/prompt`, { entry: 'errementari:feature', text: 'Login con Google', session: 'c1' });
    assert.equal(r.task.status, 'queued', r.error);
    const out = JSON.parse((await hook(ctx, base, { hook_event_name: 'Stop' })).out);
    assert.equal(out.decision, 'block');
    assert.match(out.reason, /\(\/task\)/);
    assert.match(out.reason, /Classify and run the corresponding pipeline for:\n\nfeature: Login con Google/);
  } finally {
    await server.close();
  }
});

test('el hook manda cuánto contexto lleva la sesión (del transcript) y sigue sin escribir nada', async () => {
  const ctx = setup();
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false });
  try {
    const usage = { input_tokens: 2, cache_creation_input_tokens: 4000, cache_read_input_tokens: 80_000, output_tokens: 998 };
    fs.writeFileSync(ctx.transcript, `${JSON.stringify({ type: 'user', message: { content: 'hola' } })}\n${JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', usage, content: [{ type: 'text', text: 'listo' }] } })}\n`);
    const r = await hook(ctx, server.url, { hook_event_name: 'PostToolUse', tool_name: 'Read', tool_input: { file_path: 'a.js' }, tool_response: {} });
    assert.deepEqual(r, { code: 0, out: '' });
    const c = server.office.sessionSummary('c1').context;
    assert.deepEqual([c.used, c.max], [85_000, 200_000]);
    // past 200k it is a 1M window
    fs.appendFileSync(ctx.transcript, `${JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', usage: { ...usage, cache_read_input_tokens: 400_000 }, content: [] } })}\n`);
    await hook(ctx, server.url, { hook_event_name: 'Stop' });
    assert.equal(server.office.sessionSummary('c1').context.max, 1_000_000);
    // it compacts: until its next answer the transcript's last usage is the old one, and it is not sent
    await hook(ctx, server.url, { hook_event_name: 'PreCompact', trigger: 'manual' });
    assert.ok(server.office.sessionSummary('c1').context.compacted, 'la barra dice que compacta');
    fs.appendFileSync(ctx.transcript, `${JSON.stringify({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', compactMetadata: { trigger: 'manual', preTokens: 485_000 } })}\n`);
    await hook(ctx, server.url, { hook_event_name: 'SessionStart', source: 'compact' });
    assert.ok(server.office.sessionSummary('c1').context.compacted, 'no vuelve al uso de antes');
    fs.appendFileSync(ctx.transcript, `${JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', usage: { ...usage, cache_read_input_tokens: 20_000 }, content: [] } })}\n`);
    await hook(ctx, server.url, { hook_event_name: 'Stop' });
    const after = server.office.sessionSummary('c1').context;
    assert.deepEqual([after.used, after.compacted], [25_000, undefined]);
  } finally {
    await server.close();
  }
});

test('al empezar la sesión, el hook le da a sus comandos el reporter de Playwright de la oficina (una vez, y nunca encima de otro)', async () => {
  const ctx = setup();
  const envFile = path.join(ctx.home, 'claude-env.sh');
  const run = (extra = {}) => new Promise((resolve) => {
    const { PW_TEST_REPORTER: _drop, ...env } = process.env;
    const child = spawn(process.execPath, [HOOK], { env: { ...env, HOME: ctx.home, DEV_TEAM_OFFICE_URL: 'http://127.0.0.1:9', CLAUDE_ENV_FILE: envFile, ...extra }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code, out }));
    child.stdin.end(JSON.stringify({ session_id: 'c9', cwd: ctx.project, hook_event_name: 'SessionStart', source: 'startup' }));
  });
  assert.deepEqual(await run(), { code: 0, out: '' });
  assert.deepEqual(await run(), { code: 0, out: '' });
  const lines = fs.readFileSync(envFile, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^export PW_TEST_REPORTER='.+reporter\.cjs'$/);
  fs.rmSync(envFile);
  await run({ PW_TEST_REPORTER: '/su/propio/reporter.js' });
  assert.equal(fs.existsSync(envFile), false, 'si ya tiene uno, no se toca');
});
