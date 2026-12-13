import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server/server.js';
import { Launchers } from '../server/launchers.js';
import { createMcp } from '../server/mcp.js';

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
  assert.deepEqual(all.map((a) => [a.id, a.available]), [['pi', true], ['claude-code', true], ['opencode', true], ['codex', false]]);
  const oc = all.find((a) => a.id === 'opencode');
  assert.equal(oc.modelsExact, true, 'el listado es el de su CLI');
  assert.deepEqual(oc.models.map((m) => m.id), ['opencode/big-pickle', 'anthropic/claude-sonnet-5-5']);
  const pi = all.find((a) => a.id === 'pi');
  assert.deepEqual([pi.modelsExact, pi.models.map((m) => m.id)], [true, ['opencode/big-pickle', 'lmstudio/qwen3']], 'Pi: la tabla de su CLI, sin los modelos de los perfiles');
  const cc = all.find((a) => a.id === 'claude-code');
  assert.equal(cc.modelsExact, false);
  assert.ok(cc.models.some((m) => m.id === 'sonnet' && m.source === 'alias'));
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
