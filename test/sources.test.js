// The data sources (server/sources.js): the switch's cables. Each kind read for real against something local (a
// SQLite file, a CSV, a command, a fake MCP server over stdio, a fake fetch for HTTP and MCP over HTTP), the keys
// only as ${VARIABLE}, the cable unplugged or not shared, the 🔌 line of a brief, the API and a plugin's own kind.

import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../server/store.js';
import { Sources, literalSecrets, expand, csvRows, shape } from '../server/sources.js';
import { startServer } from '../server/server.js';
import { createMcp } from '../server/mcp.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-src-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const FAKE_MCP = path.join(import.meta.dirname, 'fixtures', 'fake-mcp.mjs');

test('las claves sólo como ${VARIABLE}: una escrita tal cual no entra, y al leer se pone desde el entorno', () => {
  assert.deepEqual(literalSecrets({ url: 'https://a.test', headers: 'Authorization: Bearer ${TOKEN}' }), []);
  assert.deepEqual(literalSecrets({ headers: 'Accept: json\nAuthorization: Bearer abc' }), ['Authorization']);
  assert.deepEqual(literalSecrets({ args: ['postgres://me:hunter2@db/app'] }), ['args']);
  assert.deepEqual(literalSecrets({ args: ['postgres://me:${PGPASS}@db/app', '--password=${X}'] }), []);
  assert.deepEqual(literalSecrets({ url: 'https://a.test/x?api_key=123' }), ['url']);
  assert.deepEqual(literalSecrets({ env: { API_TOKEN: 'zzz' } }), ['API_TOKEN']);
  assert.deepEqual(expand({ a: ['x ${A}'], b: { c: '${B}' } }, { A: '1', B: '2' }), { a: ['x 1'], b: { c: '2' } });
  assert.throws(() => expand({ a: '${NOPE}' }, {}), /NOPE/);
});

test('lo que viene, tal como viene: JSON con sus filas, CSV en filas, texto como texto', () => {
  assert.deepEqual(csvRows('a,b\n1,"x, ""y"""\n2,z\n'), [{ a: '1', b: 'x, "y"' }, { a: '2', b: 'z' }]);
  assert.deepEqual(shape('{"items":[{"n":1}]}').rows, [{ n: 1 }]);
  assert.equal(shape('hola').data, 'hola');
  assert.equal(shape('x'.repeat(300 * 1024)).truncated, true);
});

test('cada tipo se lee de verdad: SQLite (sólo lectura), un archivo, un comando sin shell, un servidor MCP por stdio y por HTTP', async () => {
  const dir = tmp();
  const dbFile = path.join(dir, 'app.db');
  const db = new DatabaseSync(dbFile);
  db.exec("CREATE TABLE orders (id INTEGER, total REAL); INSERT INTO orders VALUES (1, 10), (2, 20);");
  db.close();
  fs.writeFileSync(path.join(dir, 'leads.csv'), 'name,email\nAna,ana@x.test\n');
  const store = openStore(':memory:');
  const calls = [];
  const fakeFetch = async (url, o) => {
    calls.push({ url: String(url), headers: o.headers, body: o.body });
    if (String(url).startsWith('https://mcp.test')) {
      const m = JSON.parse(o.body);
      const h = new Headers({ 'content-type': 'text/event-stream', 'mcp-session-id': 's1' });
      if (m.id === undefined) return new Response('', { status: 202, headers: h });
      const result = m.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: {} } : { content: [{ type: 'text', text: '{"ok":1}' }] };
      return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\n\n`, { headers: h });
    }
    return new Response(JSON.stringify([{ sku: 'a' }]), { headers: { 'content-type': 'application/json' } });
  };
  const s = new Sources({ store, env: { ACME_TOKEN: 's3cret', NODE: process.execPath }, fetch: fakeFetch });
  try {
    const mk = (x) => { const r = s.create(x); assert.ok(r.ok, r.error); return r.source.id; };
    const ids = {
      sqlite: mk({ name: 'Pedidos', kind: 'sqlite', config: { file: dbFile, query: 'SELECT * FROM orders ORDER BY id' } }),
      file: mk({ name: 'Leads', kind: 'file', config: { path: path.join(dir, 'leads.csv') } }),
      command: mk({ name: 'Node', kind: 'command', config: { command: '${NODE}', args: ['-e', 'console.log(JSON.stringify({rows:[{v:42}]}))'], format: 'json' } }),
      http: mk({ name: 'Catálogo', kind: 'http', config: { url: 'https://api.test/items', headers: 'Authorization: Bearer ${ACME_TOKEN}' } }),
      stdio: mk({ name: 'MCP local', kind: 'mcp', config: { command: process.execPath, args: [FAKE_MCP], tool: 'orders', arguments: '{"limit":3}' } }),
      remote: mk({ name: 'MCP remoto', kind: 'mcp', config: { url: 'https://mcp.test/mcp', tool: 'x' } }),
    };
    assert.deepEqual((await s.read(ids.sqlite)).rows, [{ id: 1, total: 10 }, { id: 2, total: 20 }]);
    assert.deepEqual((await s.read(ids.sqlite, { query: 'DELETE FROM orders' })).ok, false, 'sólo lectura');
    assert.deepEqual((await s.read(ids.file)).rows, [{ name: 'Ana', email: 'ana@x.test' }]);
    assert.deepEqual((await s.read(ids.command)).rows, [{ v: 42 }]);
    assert.deepEqual((await s.read(ids.http)).rows, [{ sku: 'a' }]);
    assert.equal(calls[0].headers.Authorization, 'Bearer s3cret', 'la clave sale del entorno al leer');
    assert.ok(!JSON.stringify(store.getSources()).includes('s3cret'), 'y nunca queda en la base');
    assert.deepEqual((await s.read(ids.stdio)).rows, [{ id: 1, total: 10 }, { id: 2, total: 20 }, { id: 3, total: 30 }]);
    assert.deepEqual((await s.read(ids.stdio, { tool: null })).ok, true);
    const r = await s.read(ids.remote);
    assert.deepEqual(r.data, { ok: 1 });
    assert.equal(calls.at(-1).headers['mcp-session-id'], 's1', 'la sesión MCP se mantiene');
    assert.equal(s.list().find((x) => x.id === ids.http).needs[0].set, true);
    assert.deepEqual([s.last.get(ids.file).ok, s.last.get(ids.sqlite).ok], [true, false], 'el LED de su cable: su última lectura');
  } finally { store.close(); }
});

test('desenchufada o no compartida, no se lee; la línea 🔌 del encargo sólo lleva las enchufadas para agentes de ese departamento', async () => {
  const store = openStore(':memory:');
  store.createOffice({ name: 'Marketing', kind: 'marketing' });
  const s = new Sources({ store, env: {} });
  try {
    const a = s.create({ name: 'Ventas', kind: 'command', config: { command: 'echo', args: 'hola' }, note: 'ventas del día' }).source;
    const b = s.create({ name: 'Interna', kind: 'command', config: { command: 'echo' }, share: { agents: false } }).source;
    const c = s.create({ name: 'Leads', kind: 'command', config: { command: 'echo' }, office: 'marketing' }).source;
    assert.equal(s.create({ name: 'x', kind: 'nope', config: {} }).ok, false);
    assert.equal(s.create({ name: 'x', kind: 'command', config: { command: 'rm -rf /' } }).ok, false, 'un programa, no una línea de shell');
    assert.equal((await s.read(b.id, {}, { as: 'agents' })).status, 403);
    assert.equal((await s.read(b.id, {}, { as: 'you' })).ok, true);
    assert.ok(s.plug(a.id, false).ok);
    assert.equal((await s.read(a.id)).status, 409);
    assert.equal(s.briefBlock('main'), '');
    assert.match(s.briefBlock('marketing'), /^🔌 .*\n│ leads: Leads \(command\)$/);
    s.plug(a.id, true);
    assert.match(s.briefBlock('main'), /│ ventas: Ventas \(command\) · ventas del día/);
    assert.equal(s.remove(c.id).ok, true);
    // a plugin's own kind (its `sources` hook); one that breaks the contract is left out
    const withPlugin = new Sources({ store, env: {}, drivers: () => [{ kind: 'weather', label: 'Clima', read: async (cfg) => ({ ok: true, data: `sol en ${cfg.city}` }) }, { kind: 'Bad!' }] });
    assert.deepEqual(withPlugin.kinds().kinds.map((k) => k.kind).slice(-1), ['weather']);
    const w = withPlugin.create({ name: 'Clima', kind: 'weather', config: { city: 'Santiago' } }).source;
    assert.equal((await withPlugin.read(w.id)).data, 'sol en Santiago');
  } finally { store.close(); }
});

test('la API del switch, la línea 🔌 en un encargo y el tipo de fuente que trae un plugin', async () => {
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, sources: { env: {} } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    let r = await call('POST', '/v1/sources', { name: 'Eco', kind: 'command', config: { command: 'echo', args: 'hola' } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    r = await call('GET', '/v1/sources');
    assert.deepEqual([r.body.sources.map((x) => x.id), r.body.kinds.map((k) => k.kind)], [['eco'], ['sqlite', 'http', 'command', 'mcp', 'file', 'relay']]);
    assert.ok(r.body.presets.postgres);
    r = await call('GET', '/v1/sources/eco/read');
    assert.equal(r.body.data.trim(), 'hola');
    assert.equal((await call('POST', '/v1/sources/eco/unplug')).body.source.plugged, false);
    assert.equal((await call('POST', '/v1/sources/eco/read?from=agent', {})).status, 409);
    assert.equal((await call('POST', '/v1/sources', { name: 'x', kind: 'http', config: { url: 'https://a.test', headers: 'X-Api-Key: 123' } })).status, 400);
    await call('POST', '/v1/sources/eco/plug');
    assert.match(s.hub.brief('Arregla el login', null, { flow: false }), /🔌 .*\n│ eco: Eco \(command\)/);
    // what an agent gets by MCP is a valid tools/call result: every content item is { type: 'text', text }
    const mcp = createMcp({ base: s.url, version: '9.9.9' });
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'pi', version: '1' } } });
    const tool = async (name, args) => (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } })).result;
    for (const [name, args, want] of [['list_sources', {}, /eco: Eco \(command\)/], ['read_source', { id: 'eco' }, /Eco \(command, text\/plain\)\n\nhola/]]) {
      const out = await tool(name, args);
      assert.ok(!out.isError && out.content.every((c) => c.type === 'text' && typeof c.text === 'string'), `${name}: ${JSON.stringify(out)}`);
      assert.match(out.content[0].text, want);
    }
    assert.equal((await call('DELETE', '/v1/sources/eco')).status, 200);
  } finally { await s.close(); }
});

test('una fuente que nunca contesta tiene su tiempo, aunque su tipo lo haya traído un plugin que no escucha la señal', async () => {
  const src = new Sources({ store: openStore(':memory:'), ms: 20, drivers: () => [{ kind: 'mute', read: () => new Promise(() => {}) }] });
  const { source } = src.create({ name: 'Muda', kind: 'mute', config: {} });
  const out = await src.read(source.id, {}, { as: 'plugins' });
  assert.equal(out.ok, false);
  assert.match(out.error, /no contestó/);
  assert.equal(src.last.get(source.id).ok, false, 'y su cable lo muestra');
});
