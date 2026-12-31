// Los personajes con código hechos desde el juego (server/workshop.js), lo que les falta en el computador
// (server/preflight.js) y sus claves (server/keys.js). Los agentes son de mentira y el llavero también.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cast } from '../server/casting.js';
import { createKeys } from '../server/keys.js';
import { preflight } from '../server/preflight.js';
import { startServer } from '../server/server.js';
import { openStore } from '../server/store.js';
import { checkDraft, checkPlan, Workshop } from '../server/workshop.js';
import { checkNeeds } from '../plugin-sdk/index.js';
import { plannedFiles, scaffold } from '../plugin-sdk/scaffold.js';

const SECRET = 'sk-muy-secreta-123';
const PLAN = {
  id: 'invoicer', icon: '🧾', name: 'Facturas', description: 'Emite tus facturas.', action: 'Emitir una factura', look: { name: 'Nora', sex: 'f', shirt: '#336699', hair: '#221100' },
  does: ['Lee lo que le escribes', 'Emite la factura'], needs: { keys: [{ id: 'api', label: 'Clave de Facturas', help: 'En tu cuenta.', url: 'https://facturas.test/claves' }], sites: ['api.facturas.test'] }, spec: 'Llama a la API.',
};
const CODE = (body) => `export default { setup(ctx) { return { async request(req, office) { ${body} } }; } };\n`;
const GOOD = CODE("const k = await ctx.keys.get('api'); if (!k) return { say: 'fail', text: 'Falta la clave.' }; office.progress('Con ' + k); return { say: 'deliver', title: 'Lista', text: 'clave ' + k };");
const TESTED = `import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupWith, askWith } from 'SDK_TESTING';
import server from '../server/index.js';
const manifest = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));
test('con clave y sin clave', async () => {
  assert.equal((await askWith((await setupWith(server, manifest, { keys: { api: 'x' } })).live, { text: 'a' })).out.say, 'deliver');
  assert.equal((await askWith((await setupWith(server, manifest)).live, { text: 'a' })).out.say, 'fail');
});
`;
const tmp = (t) => { const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-workshop-'))); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const until = async (what, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await what(); if (v) return v; if (Date.now() > end) assert.fail('no llegó a tiempo'); await new Promise((r) => { setTimeout(r, 25); }); } };
/** Lo que haría el agente: escribe en la carpeta. */
const write = (dir, code = GOOD, tested = TESTED) => {
  const sdk = path.relative(path.join(dir, 'test'), path.join(fs.realpathSync(path.join(import.meta.dirname, '..')), 'plugin-sdk', 'testing.js'));
  fs.writeFileSync(path.join(dir, 'server/index.js'), code);
  fs.writeFileSync(path.join(dir, 'test/plugin.test.js'), tested.replace('SDK_TESTING', sdk));
};

test('un plan y lo que necesita: con sus límites, y nunca con el valor de una clave', () => {
  assert.deepEqual(checkPlan(PLAN), { ok: true, errors: [] });
  assert.ok(!checkPlan({ ...PLAN, does: Array(6).fill('x') }).ok);
  assert.ok(!checkPlan({ ...PLAN, action: 'x'.repeat(40) }).ok);
  assert.ok(checkNeeds({ keys: [{ id: 'a', label: 'A', value: SECRET }] }).some((e) => /never written/.test(e)));
  assert.ok(checkNeeds({ keys: Array.from({ length: 4 }, (_, i) => ({ id: `k${i}`, label: 'x' })) }).length);
  for (const url of ['javascript:alert(1)', 'http://x.test/a', 'https://x.test/"a']) assert.ok(checkNeeds({ programs: [{ id: 'x', url }] }).length, url);
  for (const id of ['../x', '-rf', 'a b', '/bin/sh']) assert.ok(checkNeeds({ programs: [{ id }] }).length, id);
});

test('la revisión previa dice qué falta en el computador, y lo opcional no estorba', () => {
  const needs = { keys: [{ id: 'a', label: { es: 'Clave A', en: 'Key A' } }, { id: 'b', label: 'B', optional: true }], programs: [{ id: 'ffmpeg' }] };
  const all = preflight(needs, { find: () => null });
  assert.deepEqual([all.way, all.missing.map((x) => x.label)], ['computer', ['Clave A', 'ffmpeg']]);
  assert.equal(preflight(needs, { has: (k) => k === 'a', find: () => '/x' }).way, 'turnOn');
  assert.equal(preflight(undefined).way, 'turnOn');
});

test('las claves: al llavero por su entrada, nunca en los argumentos ni en la base; sin llavero, un archivo sólo tuyo', async (t) => {
  const dir = tmp(t), store = openStore(path.join(dir, 'office.db')), calls = [], chain = new Map();
  t.after(() => store.close());
  const run = async (cmd, args, input = '') => {
    calls.push([cmd, ...args].join(' '));
    if (args[0] === '-i') { const [, name, v] = /-a (\S+) -w (\S+)/.exec(input); chain.set(name, v); return { code: 0, out: '' }; }
    const name = args[args.indexOf('-a') + 1];
    if (args[0] === 'delete-generic-password') { chain.delete(name); return { code: 0, out: '' }; }
    return chain.has(name) ? { code: 0, out: `${chain.get(name)}\n` } : { code: 44, out: '' };
  };
  const keys = createKeys({ store, place: 'keychain', platform: 'darwin', find: () => '/usr/bin/security', run });
  for (const v of [SECRET, 'ñandú "comillas" $HOME']) { assert.deepEqual(await keys.set('p1', 'api', ` ${v}\n`), { ok: true, place: 'keychain' }); assert.equal(await keys.get('p1', 'api'), v); }
  assert.ok(!calls.join('\n').includes(SECRET) && !calls.join('\n').includes(Buffer.from(SECRET).toString('base64')));
  assert.equal(await keys.get('p2', 'api'), null, 'cada quien, las suyas');
  await keys.drop('p1');
  assert.deepEqual([keys.has('p1', 'api'), chain.size], [false, 0]);
  assert.equal((await keys.set('p1', 'api', '  ')).status, 400);
  // un llavero que no contesta: el archivo
  const broken = createKeys({ store, place: 'keychain', platform: 'linux', find: () => '/x', run: async () => ({ code: 1, out: '' }) });
  assert.equal((await broken.set('p1', 'api', SECRET)).place, 'file');
  assert.equal(await broken.get('p1', 'api'), SECRET);
  assert.equal(fs.statSync(path.join(dir, 'keys.json')).mode & 0o777, 0o600);
  store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  assert.ok(!fs.readFileSync(path.join(dir, 'office.db')).includes(SECRET));
});

test('la revisión corre aparte: no escribe, no lanza nada, no ve tus variables, y no acepta paquetes ni enlaces', async (t) => {
  const root = tmp(t), dir = path.join(root, PLAN.id), out = path.join(root, 'salió.txt');
  scaffold(root, PLAN.id, { files: plannedFiles(PLAN) });
  assert.match((await checkDraft(dir, PLAN)).errors.join(), /not written yet/, 'el andamio solo no está listo');
  write(dir);
  const good = await checkDraft(dir, PLAN);
  assert.deepEqual([good.ok, good.errors], [true, []]);
  process.env.DTO_TEST_SECRET = SECRET;
  t.after(() => { delete process.env.DTO_TEST_SECRET; });
  const [writes, runs, reads, env] = await Promise.all([
    `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(out)}, 'x');\n`, "import { execFileSync } from 'node:child_process'; execFileSync('/bin/ls');\n",
    "import fs from 'node:fs'; fs.readdirSync('/');\n", "if (process.env.DTO_TEST_SECRET) throw new Error('la vio');\n",
  ].map(async (first, i) => { const r = path.join(root, `r${i}`); fs.mkdirSync(r); scaffold(r, PLAN.id, { files: plannedFiles(PLAN) }); write(path.join(r, PLAN.id), first + GOOD); return checkDraft(path.join(r, PLAN.id), PLAN); }));
  assert.deepEqual([writes.ok, runs.ok, reads.ok, env.ok], [false, false, false, true]);
  assert.ok(!fs.existsSync(out));
  assert.deepEqual(runs.uses, ['programs']);
  write(dir, `import x from 'left-pad';\n${GOOD}`);
  assert.match((await checkDraft(dir, PLAN)).errors.join(), /left-pad/);
  write(dir);
  fs.symlinkSync(os.homedir(), path.join(dir, 'casa'));
  assert.match((await checkDraft(dir, PLAN)).errors.join(), /no links/);
});

/** Un taller con todo de mentira alrededor. */
function shop(t, { check, agents = ['a1'] } = {}) {
  const dir = tmp(t), store = openStore(path.join(dir, 'office.db')), hub = Object.assign(new EventEmitter(), { tasks: new Map(), cancel() {} }), started = [], told = [];
  const hands = { start: (o) => { const agent = agents.find((a) => !o.tried.includes(a)); if (!agent) return { ok: false, status: 409, error: 'nadie' }; const task = `t${started.push({ ...o, agent })}`; hub.tasks.set(task, { id: task, status: 'running' }); hub.emit('change'); return { ok: true, task, agent }; } };
  const plugins = { found: new Map([['youtube', {}]]), home: path.join(dir, 'plugins') };
  const make = () => new Workshop({ store, hub, hands, plugins, root: path.join(dir, 'plugin-drafts'), keys: createKeys({ store, place: 'file' }), installed: () => agents, tell: (x) => told.push(x.title), check });
  const w = make();
  t.after(() => { w.close(); store.close(); });
  const end = (status = 'done', cause = '') => { Object.assign(hub.tasks.get(`t${started.length}`), { status, cause, detail: 'se cayó' }); hub.emit('change'); };
  return { w, make, store, hub, started, told, end, at: () => w.list()[0] };
}

test('nada parte hasta que dices que sí; lo malo vuelve una vez al agente, y después decides tú', async (t) => {
  const s = shop(t, { check: async () => ({ ok: false, errors: ['server: falta request'], uses: [] }) });
  assert.ok(s.w.keep(PLAN, { words: ['quiero facturas'] }).ok);
  assert.deepEqual([s.at().status, s.started.length, s.at().missing.map((x) => x.kind)], ['planned', 0, ['key']]);
  assert.ok(s.w.build(PLAN.id).ok);
  assert.equal(s.w.build(PLAN.id).status, 409, 'dos veces no');
  assert.match(fs.readFileSync(path.join(s.started[0].dir, 'BRIEF.md'), 'utf8'), /quiero facturas/);
  s.end();
  await until(() => s.started.length === 2);
  assert.match(fs.readFileSync(path.join(s.started[1].dir, 'BRIEF.md'), 'utf8'), /falta request/);
  s.end();
  await until(() => s.at().status === 'failed');
  assert.deepEqual([s.started.length, s.told.length, s.at().details], [2, 1, 'server: falta request']);
  assert.equal((await s.w.turnOn(PLAN.id)).status, 409);
  assert.ok((await s.w.drop(PLAN.id)).ok);
  assert.deepEqual([s.w.list(), fs.existsSync(s.started[0].dir)], [[], false]);
});

test('sin saldo lo toma otro agente; lo que corta un reinicio se dice', async (t) => {
  const s = shop(t, { agents: ['a1', 'a2'] });
  s.w.keep(PLAN); s.w.build(PLAN.id);
  s.end('failed', 'credit');
  assert.deepEqual([s.started.map((x) => x.agent), s.at().status], [['a1', 'a2'], 'building']);
  s.end('failed', 'credit');
  assert.deepEqual([s.at().status, s.at().error], ['failed', 'se cayó']);
  s.w.build(PLAN.id);
  s.w.close(); s.hub.tasks.clear();
  const again = s.make(); again.close();
  assert.equal(again.list()[0].status, 'failed');
});

test('un plan no pisa a nadie, y al cambiar de id no deja el anterior', (t) => {
  const s = shop(t);
  assert.equal(s.w.keep({ ...PLAN, id: 'youtube' }).status, 409);
  s.w.keep(PLAN);
  s.w.keep({ ...PLAN, id: 'billing' }, { was: PLAN.id });
  assert.deepEqual(s.w.list().map((d) => d.id), ['billing']);
  s.w.build('billing');
  assert.equal(s.w.keep({ ...PLAN, id: 'billing' }).status, 409, 'lo que se está escribiendo no se cambia desde la conversación');
});

test('la conversación deja un plan sólo cuando una receta no alcanza, y lo que está mal vuelve al modelo una vez', async () => {
  const asked = [], sources = { list: () => [] };
  const ask = (answers) => async (o) => { asked.push(o); return { ok: true, json: answers.shift() }; };
  const messages = [{ who: 'you', text: 'emite mis facturas' }];
  const out = await cast({ messages }, { ask: ask([{ say: 'x', code: { ...PLAN, does: [] } }, { say: 'Necesita un programa.', code: PLAN }]), sources });
  assert.deepEqual([out.plan?.id, out.recipe], ['invoicer', null]);
  assert.match(asked[1].user, /YOUR LAST PLAN/);
  const taken = await cast({ messages }, { ask: ask([{ code: PLAN }, { code: PLAN }]), sources, taken: ['invoicer'] });
  assert.equal(taken.plan, null);
});

test('de punta a punta: se pide, un agente lo escribe, falta la clave, se enciende, trabaja y la clave no sale', async (t) => {
  const dir = tmp(t), bin = path.join(dir, 'agente'), src = path.join(dir, 'escrito');
  fs.mkdirSync(path.join(src, 'server'), { recursive: true }); fs.mkdirSync(path.join(src, 'test'));
  write(src); // (la ruta al SDK es otra: se escribe la buena en la carpeta del personaje)
  const sdk = path.join(fs.realpathSync(path.join(import.meta.dirname, '..')), 'plugin-sdk/testing.js');
  fs.writeFileSync(path.join(src, 'test/plugin.test.js'), TESTED.replace('SDK_TESTING', sdk));
  fs.writeFileSync(bin, `#!/bin/sh\ncp ${src}/server/index.js server/index.js && cp ${src}/test/plugin.test.js test/plugin.test.js\n`, { mode: 0o755 });
  process.env.DEV_TEAM_OFFICE_CLAUDE_BIN = bin;
  t.after(() => { delete process.env.DEV_TEAM_OFFICE_CLAUDE_BIN; });
  const app = await startServer({
    port: 0, socket: null, db: path.join(dir, 'office.db'), weather: false, places: false, loops: { autostart: false }, kernel: { autostart: false }, keys: { place: 'file' },
    launchers: { find: (b) => (b === bin ? b : null) }, workshop: { installed: () => ['claude-code'] }, plugins: { dirs: [path.join(dir, 'plugins')] },
  });
  t.after(() => app.close());
  const call = (m, u, b) => fetch(app.url + u, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }).then((r) => r.json());
  // el modelo de mentira contesta por la API, como el de ⚙ › Modelos
  const { default: http } = await import('node:http');
  const model = http.createServer((q, r) => { q.resume().on('end', () => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ say: 'Va con programa.', code: PLAN }) } }] })); }); }).listen(0, '127.0.0.1');
  await new Promise((r) => { model.once('listening', r); });
  t.after(() => model.close());
  await call('PUT', '/v1/settings', { prefs: { intelligence: { provider: 'openai', url: `http://127.0.0.1:${model.address().port}/v1`, model: 'fake' } } });
  const said = await call('POST', '/v1/crew/cast', { messages: [{ who: 'you', text: 'emite mis facturas' }] });
  assert.deepEqual([said.way, said.lacks?.map((x) => x.id)], ['computer', ['api']], JSON.stringify(said));
  assert.ok((await call('POST', '/v1/drafts/invoicer/build')).ok);
  const d = await until(async () => { const x = (await call('GET', '/v1/drafts')).drafts[0]; return ['ready', 'failed'].includes(x.status) && x; });
  assert.equal(d.status, 'ready', `${d.error}\n${d.details}`);
  assert.equal((await call('GET', '/v1/crew')).alerts.length, 1);
  assert.deepEqual((await call('POST', '/v1/drafts/invoicer/on')).missing.map((x) => x.id), ['api']);
  assert.equal((await call('PUT', '/v1/keys/invoicer/otra', { value: 'x' })).ok, false, 'sólo la que pidió');
  assert.deepEqual(await call('PUT', '/v1/keys/invoicer/api', { value: SECRET }), { ok: true, place: 'file' });
  const ws = new WebSocket(`${app.url.replace('http', 'ws')}/v1/ws`), heard = [];
  ws.onmessage = (e) => { heard.push(JSON.parse(e.data)); };
  await new Promise((r) => { ws.onopen = r; });
  assert.deepEqual(await call('POST', '/v1/drafts/invoicer/on'), { ok: true, id: 'invoicer' });
  await until(() => heard.some((m) => m.type === 'alerts' && !m.alerts.length) && heard.some((m) => m.type === 'drafts' && !m.drafts.length));
  assert.ok(!JSON.stringify(heard).includes(SECRET));
  ws.close();
  const { work } = await call('POST', '/v1/works', { character: 'plugin:invoicer', text: 'una de 100' });
  const done = await until(async () => { const { work: w } = await call('GET', `/v1/works/${work.id}`); return !w.open && w; });
  assert.deepEqual([done.status, JSON.stringify(done).includes('clave •••')], ['done', true]);
  for (const u of ['/v1/state', '/v1/plugins', '/v1/works', '/v1/drafts']) assert.ok(!JSON.stringify(await call('GET', u)).includes(SECRET), u);
  // sin la clave no se vuelve a encender
  await call('PUT', '/v1/plugins/invoicer', { enabled: false });
  assert.ok((await call('DELETE', '/v1/keys/invoicer/api')).ok);
  assert.equal((await call('PUT', '/v1/plugins/invoicer', { enabled: true })).ok, false);
});
