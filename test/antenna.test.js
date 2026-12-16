// The antenna: the relay on the internet (integrations/relay/relay.mjs) and the office's side of it
// (server/antenna.js). The relay's keys and routes, its MCP connector (what Claude Duet gets), the queue the office
// takes by long polling; and end to end, a real relay on port 0 and an office: a remote session's hook shows as a
// session here, a report goes to the log, and a request waits for you (nothing runs by itself).

import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRelay, serveRelay, newKey } from '../integrations/relay/relay.mjs';
import { startServer } from '../server/server.js';

const KEYS = { office: 'o'.repeat(20), connector: 'c'.repeat(20), events: 'e'.repeat(20) };
const req = (url, { method = 'GET', body, headers = {} } = {}) => new Request(`https://relay.test${url}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
const until = async (fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await new Promise((r) => setTimeout(r, 25)); } };

/** An MCP client of a relay (as Duet is): initialize, then tools/call with its session id. */
async function connector(fetchFn, base = `/m/${KEYS.connector}`, name = 'claude-duet') {
  const init = await fetchFn(req(base, { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1' } } } }));
  const sid = init.headers.get('mcp-session-id');
  let id = 1;
  const rpc = async (method, params) => (await (await fetchFn(req(base, { method: 'POST', body: { jsonrpc: '2.0', id: ++id, method, params }, headers: { 'mcp-session-id': sid } }))).json());
  return { init: await init.json(), sid, rpc, call: async (name, args = {}) => (await rpc('tools/call', { name, arguments: args })).result };
}

test('el relevo: cada lado con su clave, una clave mala responde igual que una ruta que no existe, y nunca corre nada', async () => {
  assert.throws(() => createRelay({ keys: { office: 'x' } }), /office key/);
  assert.match(newKey(), /^[\w-]{43}$/);
  const r = createRelay({ keys: KEYS });
  assert.deepEqual(await (await r.fetch(req('/'))).json(), { ok: true, relay: 'dev-team-office', version: '1' });
  const wrong = await r.fetch(req(`/o/${KEYS.connector}/next?wait=0`));
  const nowhere = await r.fetch(req('/nada'));
  assert.deepEqual([wrong.status, await wrong.text()], [nowhere.status, await nowhere.text()]);
  // a remote session's hooks: only the event routes, and only POST
  assert.equal((await r.fetch(req(`/e/${KEYS.events}/v1/events/claude-code`, { method: 'POST', body: { kind: 'tool_start', session: 's1' } }))).status, 200);
  assert.equal((await r.fetch(req(`/e/${KEYS.events}/v1/hooks/claude-code`, { method: 'POST', body: { hook_event_name: 'Stop' } }))).status, 200);
  assert.equal((await r.fetch(req(`/e/${KEYS.events}/v1/instructions`, { method: 'POST', body: { text: 'rm -rf' } }))).status, 404);
  assert.equal((await r.fetch(req(`/e/${KEYS.events}/v1/events/x`, { method: 'POST', body: 'x'.repeat(300_000) }))).status, 413);
  const next = await (await r.fetch(req(`/o/${KEYS.office}/next?after=0&wait=0`))).json();
  assert.deepEqual(next.items.map((x) => [x.type, x.route]), [['event', '/v1/events/claude-code'], ['event', '/v1/hooks/claude-code']]);
  assert.equal(next.seq, 2);
});

test('el conector MCP (Duet): sus herramientas, un pedido que espera tu respuesta y lo que la oficina contó', async () => {
  const r = createRelay({ keys: KEYS });
  const duet = await connector(r.fetch);
  assert.ok(duet.sid);
  assert.equal(duet.init.result.protocolVersion, '2025-06-18');
  assert.deepEqual((await duet.rpc('tools/list')).result.tools.map((x) => x.name), ['office_status', 'office_report', 'office_request', 'office_request_status']);
  // every answer is a valid tools/call result: text items with their text
  assert.match((await duet.call('office_status')).content[0].text, /has not connected/);
  await duet.call('office_report', { text: 'Agendé la reunión con el cliente', project: 'tienda' });
  const asked = (await duet.call('office_request', { text: 'Agrega el campo teléfono al formulario', project: 'tienda' })).content[0].text;
  const id = asked.match(/Request (\S+) sent/)[1];
  assert.match((await duet.call('office_request_status', { id })).content[0].text, /pending/);
  assert.equal((await duet.call('office_report', {})).isError, true);
  const { items } = await (await r.fetch(req(`/o/${KEYS.office}/next?after=0&wait=0`))).json();
  assert.deepEqual(items.map((x) => [x.type, x.from]), [['report', 'claude-duet'], ['request', 'claude-duet']]);
  // the office answers and says what it is doing
  assert.equal((await r.fetch(req(`/o/${KEYS.office}/answer`, { method: 'POST', body: { id, status: 'discarded' } }))).status, 200);
  assert.match((await duet.call('office_request_status', { id })).content[0].text, /discarded/);
  await r.fetch(req(`/o/${KEYS.office}/status`, { method: 'POST', body: { text: 'Desarrollo:\n- pi in tienda · backend' } }));
  assert.match((await duet.call('office_status')).content[0].text, /pi in tienda/);
  // a notification gets 202 and no body
  assert.equal((await r.fetch(req(`/m/${KEYS.connector}`, { method: 'POST', body: { jsonrpc: '2.0', method: 'notifications/initialized' } }))).status, 202);
});

test('la oficina espera lo que llega (long poll) y se entera si el relevo se reinició', async () => {
  const r = createRelay({ keys: KEYS });
  const waiting = r.fetch(req(`/o/${KEYS.office}/next?after=0&wait=5`));
  await until(() => r.state().waiting === 1);
  await r.fetch(req(`/e/${KEYS.events}/v1/events/pi`, { method: 'POST', body: { kind: 'turn_end' } }));
  const got = await (await waiting).json();
  assert.equal(got.items.length, 1);
  const again = await (await r.fetch(req(`/o/${KEYS.office}/next?after=99&wait=0`))).json();
  assert.deepEqual([again.restarted, again.items.length], [true, 1]);
});

test('de punta a punta: la antena enchufada trae la sesión remota, el aviso y el pedido, y sin ti no corre nada', async () => {
  const relay = await serveRelay({ port: 0, host: '127.0.0.1', keys: KEYS });
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, sources: { env: { DTO_KEY: KEYS.office } }, antenna: { wait: 1, every: 60 } });
  const api = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const lines = [];
  s.bus.on('log', (e) => lines.push(e.text));
  try {
    // the key written as it is does not go in
    assert.equal((await api('POST', '/v1/sources', { name: 'Antena', kind: 'relay', config: { url: relay.url, key: KEYS.office } })).status, 400);
    const made = await api('POST', '/v1/sources', { name: 'Antena', kind: 'relay', config: { url: relay.url, key: '${DTO_KEY}' } });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    await until(async () => (await api('GET', '/v1/antenna')).body.connected.includes('antena'));

    // a Claude Code session in the cloud: its hook posts to the relay (DEV_TEAM_OFFICE_URL=…/e/<key>)
    await fetch(`${relay.url}/e/${KEYS.events}/v1/events/generic`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'claude-code', session: 'cloud-1', cwd: '/home/user/tienda', kind: 'tool_start', tool: 'Edit', input: { path: 'src/server/api.js' } }) });
    assert.ok(await until(() => s.company.session('cloud-1')), 'the remote session shows in the office');

    // Duet tells and asks
    const duet = await connector(async (r) => fetch(r.url.replace('https://relay.test', relay.url), { method: r.method, headers: r.headers, body: r.method === 'GET' ? undefined : await r.text() }));
    await duet.call('office_report', { text: 'Respondí el correo del cliente' });
    await duet.call('office_request', { text: 'Escribe los tests del carrito' });
    assert.ok(await until(() => lines.some((l) => /claude-duet: Respondí el correo del cliente/.test(l))));
    const pending = await until(async () => (await api('GET', '/v1/antenna')).body.requests[0]);
    assert.deepEqual([pending.text, pending.from, pending.source], ['Escribe los tests del carrito', 'claude-duet', 'antena']);
    assert.equal(s.hub.list?.().length ?? 0, 0, 'nothing was sent by itself');

    // accepted with nowhere to go: it says why and keeps waiting; discarded: the relay learns it
    const tried = await api('POST', `/v1/antenna/requests/${encodeURIComponent(pending.key)}/accept`);
    assert.equal(tried.status, 400);
    assert.equal((await api('GET', '/v1/antenna')).body.requests.length, 1);
    assert.equal((await api('POST', `/v1/antenna/requests/${encodeURIComponent(pending.key)}/discard`)).body.status, 'discarded');
    assert.ok(await until(async () => /discarded/.test((await duet.call('office_request_status', { id: pending.id })).content[0].text)));

    // what the office is doing reaches office_status
    assert.ok(await until(async () => /claude-code in tienda/.test((await duet.call('office_status')).content[0].text), 3000));

    // unplugged, it lets go of the relay
    await api('POST', '/v1/sources/antena/unplug');
    assert.deepEqual((await api('GET', '/v1/antenna')).body.connected, []);
  } finally {
    await s.close();
    await relay.close();
  }
});

test('la CLI: «relay keys» hace tres claves y dice dónde va cada una; «relay» sin claves no arranca', async () => {
  const { spawnSync } = await import('node:child_process');
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-relay-'));
  try {
    const env = { PATH: process.env.PATH, HOME: home, DEV_TEAM_OFFICE_DB: path.join(home, 'office.db'), DEV_TEAM_OFFICE_LANG: 'es' };
    const bin = path.join(import.meta.dirname, '..', 'bin', 'dev-team-office.js');
    const keys = spawnSync(process.execPath, [bin, 'relay', 'keys', '--url', 'https://relevo.test/'], { env, encoding: 'utf8' });
    assert.equal(keys.status, 0, keys.stderr);
    const [, office] = keys.stdout.match(/DTO_RELAY_OFFICE_KEY=([\w-]{43})/);
    const [, connector] = keys.stdout.match(/DTO_RELAY_CONNECTOR_KEY=([\w-]{43})/);
    assert.notEqual(office, connector);
    assert.match(keys.stdout, new RegExp(`https://relevo\\.test/m/${connector}`));
    assert.match(keys.stdout, /clave \$\{DTO_RELAY_OFFICE_KEY\}/);
    assert.match(keys.stdout, /DEV_TEAM_OFFICE_URL=https:\/\/relevo\.test\/e\/[\w-]{43}/);
    const none = spawnSync(process.execPath, [bin, 'relay'], { env, encoding: 'utf8' });
    assert.notEqual(none.status, 0);
    assert.match(none.stderr, /DTO_RELAY_OFFICE_KEY/);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
