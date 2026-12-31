import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server/server.js';
import { Launchers } from '../server/launchers.js';
import { createMcp } from '../server/mcp.js';
import { EventEmitter } from 'node:events';

const post = (base, path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
// only Claude Code and OpenCode are installed; OpenCode has its own model listing
const find = (bin) => (['claude', 'opencode', 'pi'].includes(bin) ? `/usr/bin/${bin}` : null);
// OpenCode: one model per line; Pi: a table
const run = async (exe) => (exe.endsWith('pi')
  ? 'provider  model        context  thinking\nopencode  big-pickle   200K     yes\nlmstudio  qwen3        32K      no\n'
  : 'opencode/big-pickle\nanthropic/claude-sonnet-5-5\nnot a model\n');
const fakeHub = () => ({ defaultCwd: '/work', calls: [], submit(x) { this.calls.push(x); return { ok: true, task: { id: 't1', status: 'new', cwd: x.cwd } }; } });

test('list: detecta los agentes instalados y los modelos de cada uno', async () => {
  const l = new Launchers({ hub: fakeHub(), prefs: () => ({}), env: {}, find, run });
  const all = await l.list();
  assert.deepEqual(all.map((a) => [a.id, a.available]), [['pi', true], ['claude-code', true], ['opencode', true], ['codex', false], ['antigravity', false]]);
  const oc = all.find((a) => a.id === 'opencode');
  assert.equal(oc.modelsExact, true, 'el listado es el de su CLI');
  assert.deepEqual(oc.models.map((m) => m.id), ['opencode/big-pickle', 'anthropic/claude-sonnet-5-5']);
  const pi = all.find((a) => a.id === 'pi');
  assert.deepEqual([pi.modelsExact, pi.models.map((m) => m.id)], [true, ['opencode/big-pickle', 'lmstudio/qwen3']], 'Pi: la tabla de su CLI, sin los modelos de los perfiles');
  const cc = all.find((a) => a.id === 'claude-code');
  assert.equal(cc.modelsExact, false);
  assert.ok(cc.models.some((m) => m.id === 'sonnet' && m.source === 'alias'));
});

test('installed: dice cuáles están sin preguntarle nada a ninguno', () => {
  const l = new Launchers({ hub: fakeHub(), prefs: () => ({}), env: {}, find, run: () => { throw new Error('no tiene que correr nada'); } });
  assert.deepEqual(l.installed(), ['pi', 'claude-code', 'opencode']);
});

test('list: un CLI que falla o se cuelga no se vuelve a preguntar, y las llamadas a la vez comparten una sola', async () => {
  let calls = 0;
  const l = new Launchers({ hub: fakeHub(), prefs: () => ({}), env: {}, find, run: async (exe) => { if (exe.endsWith('opencode')) calls++; await new Promise((r) => setTimeout(r, 20)); throw new Error('timeout'); } });
  const [a, b] = await Promise.all([l.list(), l.list()]);
  assert.equal(calls, 1, 'una sola consulta');
  assert.equal(a.find((x) => x.id === 'opencode').modelsExact, false);
  assert.equal(b.find((x) => x.id === 'opencode').available, true, 'sigue instalado: sólo faltan sus modelos');
  await l.list();
  assert.equal(calls, 1, 'el fallo se recuerda');
});

test('relay: manda la instrucción al agente y modelo elegidos, en una sesión nueva', async () => {
  const hub = fakeHub();
  const l = new Launchers({ hub, prefs: () => ({}), env: {}, find, run });
  let out = await l.relay({ text: 'Arregla el login', agent: 'claude', model: 'opus', cwd: '/tmp', from: 'API' });
  assert.equal(out.ok, true);
  assert.deepEqual([hub.calls[0].agent, hub.calls[0].mode, hub.calls[0].model, hub.calls[0].cwd], ['claude-code', 'launch', 'opus', '/tmp']);
  // un proyecto registrado pone su carpeta
  out = await l.relay({ text: 'x', agent: 'opencode', project: 'a1', agents: [{ id: 'a1', path: '/repo/tienda' }] });
  assert.equal(hub.calls[1].cwd, '/repo/tienda');
  assert.equal(hub.calls[1].model, null, 'sin modelo: el del agente');
  out = await l.relay({ text: 'x', agent: 'opencode' });
  assert.equal(hub.calls[2].cwd, '/work', 'sin carpeta: la de la oficina');
});

test('relay: rechaza un agente que no está instalado, uno desconocido y un modelo que no existe', async () => {
  const hub = fakeHub();
  const l = new Launchers({ hub, prefs: () => ({}), env: {}, find, run });
  let out = await l.relay({ text: 'x', agent: 'codex' });
  assert.deepEqual([out.ok, out.status], [false, 409]);
  assert.deepEqual(out.available, ['pi', 'claude-code', 'opencode']);
  assert.match(out.error, /Codex no está instalado/);
  out = await l.relay({ text: 'x', agent: 'pi', model: 'anthropic/claude-haiku-5-5' });
  assert.equal(out.ok, false, 'un modelo que Pi no tiene (sin credencial) se rechaza antes de lanzarlo');
  assert.deepEqual(out.models, ['opencode/big-pickle', 'lmstudio/qwen3']);
  out = await l.relay({ text: 'x', agent: 'emacs' });
  assert.deepEqual([out.ok, out.status], [false, 400]);
  out = await l.relay({ text: 'x', agent: 'opencode', model: 'no/existe' });
  assert.equal(out.ok, false);
  assert.ok(out.models.includes('opencode/big-pickle'));
  out = await l.relay({ text: 'x', agent: 'claude-code', model: 'rm -rf /' });
  assert.equal(out.ok, false, 'un modelo es una palabra, nunca argumentos');
  assert.equal(hub.calls.length, 0, 'nada se lanzó');
});

test('REST y MCP: /v1/launchers, /v1/instructions, list_agents y relay_instruction', async () => {
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, launchers: { find, run } });
  try {
    const base = server.url;
    const list = await (await fetch(`${base}/v1/launchers`)).json();
    assert.equal(list.ok, true);
    assert.deepEqual(list.launchers.filter((a) => a.available).map((a) => a.id), ['pi', 'claude-code', 'opencode']);

    let res = await post(base, '/v1/instructions', { text: 'x', agent: 'codex' });
    assert.equal(res.status, 409);
    res = await post(base, '/v1/instructions', { text: '', agent: 'opencode' });
    assert.equal(res.status, 400, 'sin texto no hay tarea');
    res = await post(base, '/v1/instructions', { text: 'x', agent: 'opencode', model: 'no/existe' });
    assert.equal(res.status, 400);

    const mcp = createMcp({ base, socket: null });
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', clientInfo: { name: 'test' } } });
    const names = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools.map((t) => t.name);
    assert.ok(names.includes('list_agents') && names.includes('relay_instruction'));
    const call = async (name, args) => (await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } })).result;
    const a = JSON.parse((await call('list_agents', {})).content[0].text.split('\n\n').slice(1).join('\n\n'));
    assert.deepEqual(a.agents.filter((x) => x.available).map((x) => x.id), ['pi', 'claude-code', 'opencode']);
    const r = await call('relay_instruction', { text: 'x', agent: 'codex' });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /Codex no está instalado/);
  } finally { await server.close(); }
});

// a fake agent CLI: what it prints and how it ends
const fakeSpawn = ({ stdout = '', stderr = '', code = 0, hang = false } = {}, seen = []) => (exe, argv, opts) => {
  seen.push({ exe, argv, opts });
  const child = new EventEmitter();
  child.pid = 99999999; // a process that does not exist: the timeout's kill falls back to child.kill
  // a real hung child keeps the event loop alive until it is killed (the timeout's timer is unref'd)
  const alive = hang ? setInterval(() => {}, 1000) : null;
  child.kill = () => clearInterval(alive);
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  if (!hang) setImmediate(() => { if (stdout) child.stdout.emit('data', stdout); if (stderr) child.stderr.emit('data', stderr); child.emit('close', code); });
  return child;
};

test('answer: devuelve la respuesta del agente como texto, tal cual, sólo lectura y sin contexto de la oficina', async () => {
  const seen = [];
  const l = new Launchers({ hub: fakeHub(), prefs: () => ({}), env: {}, find, run, spawn: fakeSpawn({ stdout: '\x1b[0m> build · deepseek\n\n{"ok":true}\n' }, seen) });
  const out = await l.answer({ text: 'Devuelve {"ok":true}', agent: 'opencode', model: 'opencode/big-pickle' });
  assert.equal(out.ok, true);
  assert.equal(out.answer, '{"ok":true}', 'sin el encabezado de OpenCode ni colores');
  assert.deepEqual([out.agent, out.model], ['opencode', 'opencode/big-pickle']);
  const { argv, opts } = seen[0];
  assert.equal(argv.at(-1), 'Devuelve {"ok":true}', 'la instrucción va tal cual, sin alcance ni flujo');
  assert.ok(argv.includes('plan') && argv.includes('opencode/big-pickle'), 'modo sólo lectura y con el modelo elegido');
  assert.match(opts.cwd, /tmp|var\/folders|TMPDIR|temp/i, 'carpeta neutra, no un proyecto');
  assert.equal(opts.env.DEV_TEAM_OFFICE_BTW, '1', 'sus hooks no lo cuentan como trabajo');
});

test('answer: un agente que falla, que no contesta o que tarda devuelve un error claro', async () => {
  const mk = (o) => new Launchers({ hub: fakeHub(), prefs: () => ({}), env: {}, find, run, spawn: fakeSpawn(o) });
  let out = await mk({ code: 1, stderr: 'Error: This API key has expired.\n' }).answer({ text: 'x', agent: 'claude' });
  assert.deepEqual([out.ok, out.status], [false, 502]);
  assert.match(out.error, /expired|vencid|key/i);
  out = await mk({ stdout: '  \n' }).answer({ text: 'x', agent: 'claude' });
  assert.deepEqual([out.ok, out.status], [false, 502], 'sin respuesta no es un éxito');
  out = await mk({ hang: true }).answer({ text: 'x', agent: 'claude', timeout: 0.05 });
  assert.deepEqual([out.ok, out.status], [false, 504]);
  out = await mk({}).answer({ text: 'x'.repeat(100_001), agent: 'claude' });
  assert.equal(out.status, 413);
  out = await mk({}).answer({ text: 'x', agent: 'codex' });
  assert.equal(out.status, 409, 'un agente que no está instalado no se lanza');
});

test('prompt directo: va tal cual al agente elegido; continúa su sesión abierta ahí, o la última reciente (no a mitad de turno), o empieza una', async () => {
  const { Company } = await import('../server/company.js');
  const { openStore } = await import('../server/store.js');
  const { agentCommand, resumeArgs } = await import('../integrations/common/devteam.mjs');
  const store = openStore(':memory:');
  const company = new Company({ store });
  const hub = Object.assign(fakeHub(), { live: [], liveAgents() { return this.live; } });
  const l = new Launchers({ hub, company, prefs: () => ({}), env: {}, find, run });
  // nothing before: a new session, the text as you wrote it (raw), the first agent installed by default
  let out = await l.prompt({ text: 'hola', cwd: '/tmp' });
  assert.equal(out.ok, true, out.error);
  assert.deepEqual([out.agent, out.continued, hub.calls.at(-1).mode, hub.calls.at(-1).raw, hub.calls.at(-1).resume], [(await l.list()).find((x) => x.available).id, null, 'launch', true, undefined]);
  // its last session in that folder, an hour ago and with its turn ended: resumed by its id
  const now = Date.now();
  company.ingest('generic', { source: 'claude-code', session: 'ses-1', cwd: '/tmp', kind: 'tool_start', tool: 'Read', ts: now - 3600_000 });
  company.ingest('generic', { source: 'claude-code', session: 'ses-1', cwd: '/tmp', kind: 'turn_end', ts: now - 3600_000 });
  out = await l.prompt({ text: 'sigue', agent: 'claude', cwd: '/tmp' });
  assert.deepEqual([out.continued, out.session, hub.calls.at(-1).resume], ['resumed', 'ses-1', 'ses-1']);
  // `fresh`: a new one anyway; another agent: nothing of its own to continue
  assert.equal((await l.prompt({ text: 'x', agent: 'claude', cwd: '/tmp', fresh: true })).continued, null);
  assert.equal((await l.prompt({ text: 'x', agent: 'opencode', cwd: '/tmp' })).continued, null);
  // mid-turn: not resumed (two at once)
  company.ingest('generic', { source: 'claude-code', session: 'ses-1', cwd: '/tmp', kind: 'tool_start', tool: 'Read', ts: Date.now() });
  assert.equal((await l.prompt({ text: 'x', agent: 'claude', cwd: '/tmp' })).continued, null);
  // open there with its extension: the prompt goes to that very session
  hub.live.push({ agent: 'pi', session: 'pi-9', cwd: '/tmp' });
  out = await l.prompt({ text: 'y', agent: 'pi', cwd: '/tmp' });
  assert.deepEqual([out.continued, hub.calls.at(-1).mode, hub.calls.at(-1).session], ['live', 'session', 'pi-9']);
  // how each CLI continues a session
  assert.deepEqual(agentCommand('claude-code', { text: 'q', resume: 'ses-1' }, { bin: '/bin/sh' }).argv.slice(0, 4), ['-p', 'q', '--resume', 'ses-1']);
  assert.deepEqual(agentCommand('opencode', { text: 'q', resume: 'ses_2' }, { bin: '/bin/sh' }).argv.slice(0, 3), ['run', '--session', 'ses_2']);
  assert.deepEqual(agentCommand('pi', { text: 'q', resume: 'abc1' }, { bin: '/bin/sh' }).argv.slice(0, 3), ['-p', '--session', 'abc1']);
  assert.deepEqual(resumeArgs('codex', 'abc1'), [], 'Codex: una nueva');
  assert.deepEqual(resumeArgs('claude', 'x; rm -rf /'), [], 'sólo un id');
  store.close();
});

test('un encargo lo ejecuta el agente que elijas (con su modelo), en la carpeta del proyecto; sin elegir, el del proyecto', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-pick-'));
  // the project's agent is Pi; Claude Code is "installed" as a script that does nothing (no real agent ever runs)
  const claude = path.join(dir, 'claude');
  fs.writeFileSync(claude, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const pi = path.join(dir, 'pi');
  fs.writeFileSync(pi, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const findHere = (bin) => (bin === 'claude' ? claude : find(bin));
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, launchers: { find: findHere, run }, loops: { autostart: false } });
  try {
    const base = server.url;
    server.setPrefs({ autonomy: { clarify: false } }); // no manager's review: it goes straight to work
    const reg = await (await post(base, '/v1/agents', { path: dir, harness: 'pi', name: 'Tienda', bin: pi, office: 'main' })).json();
    assert.equal(reg.ok, true, reg.error);
    let res = await post(base, '/v1/briefs', { text: 'Agrega un botón de pago', office: 'main', agent: 'codex' });
    assert.equal(res.status, 409, 'Codex no está instalado: no sale');
    res = await post(base, '/v1/briefs', { text: 'Agrega un botón de pago', office: 'main', agent: 'claude-code', model: 'rm -rf /' });
    assert.equal(res.status, 400, 'un modelo es una palabra');
    res = await post(base, '/v1/briefs', { text: 'Agrega un botón de pago a Tienda', office: 'main', agent: 'claude-code', model: 'sonnet' });
    const out = await res.json();
    assert.equal(out.ok, true, out.error);
    const tasks = async () => (await (await fetch(`${base}/v1/tasks`)).json()).tasks;
    const task = (await tasks()).at(-1);
    assert.ok(task, JSON.stringify(out));
    assert.equal(task.agent, 'claude-code');
    assert.equal(task.model, 'sonnet');
    assert.equal(fs.realpathSync(task.cwd), fs.realpathSync(dir));
    // without picking: the project's own agent
    const own = await (await post(base, '/v1/briefs', { text: 'Cambia el color del botón de Tienda', office: 'main' })).json();
    assert.equal(own.ok, true, own.error);
    assert.equal((await tasks()).at(-1).agent, 'pi', JSON.stringify(own));
  } finally { await server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
