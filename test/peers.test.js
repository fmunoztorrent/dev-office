// The other offices you are connected to (server/domain/peers.js): the rules over a fake way there; and two whole offices, each
// with its own database, one of them asking the other's characters through the door of the guests.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cardOf, checkCard } from '../public/sdk/abilities.js';
import { checkRequest } from '../character-sdk/talk.js';
import { Guests, MINE } from '../server/domain/guests.js';
import { Peers, readLink, readRoom } from '../server/domain/peers.js';
import { EventEmitter } from 'node:events';
import { createOrders } from '../server/orders.js';
import { keeper, peerLine } from '../server/peer-line.js';
import { serveRelay } from '../integrations/relay/relay.mjs';
import { startServer } from '../server/server.js';

const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; assert.ok(Date.now() < end, 'timeout'); await new Promise((r) => setTimeout(r, 20)); } };
const KEY = 'k'.repeat(43), LINK = `https://trabajo.test/g/#${KEY}`;
const LUPE = { id: 'crew:lupe', name: 'Lupe', icon: '🔎', does: 'Busca', ready: true, can: [{ id: '', label: 'Buscar' }] };
const ARTE = { id: 'plugin:arte:foto', name: 'Ada', icon: '🎨', does: 'Dibuja', ready: true, can: [{ id: 'foto', label: 'Una foto' }, { id: 'afiche', label: 'Un afiche' }] };
const room = (more = {}) => ({ ok: true, role: 'mate', auto: true, left: 9, characters: [LUPE, ARTE], doing: [], ...more });

function set(answer, more = {}) {
  const calls = [], vault = new Map();
  const peers = new Peers({
    keys: { get: async (id) => vault.get(id) ?? null, set: async (id, v) => { vault.set(id, v); return { ok: true }; }, remove: async (id) => { vault.delete(id); } },
    line: async (c) => { calls.push(c); const out = answer(c, calls); return out === 'off' ? { ok: false, off: true } : { ok: (out.status || 200) < 400, status: out.status || 200, body: out.body ?? out }; },
    pace: [1, 1, 1], ...more,
  });
  return { peers, calls, vault };
}
const request = (more = {}) => ({ id: 'w-1', action: null, text: 'Busca algo', answers: [], ...more });
const hear = (signal = new AbortController().signal) => { const said = []; return { said, progress: (x) => said.push(x), still() {}, signal }; };

test('un enlace es entero y seguro, o no es ninguno', () => {
  assert.deepEqual(readLink(` ${LINK} `), { base: 'https://trabajo.test/g/', token: KEY });
  assert.ok(readLink(`http://127.0.0.1:4317/g/#${KEY}`));
  for (const bad of ['', null, {}, 'hola', LINK.slice(0, -1), `http://trabajo.test/g/#${KEY}`, `file:///g/#${KEY}`, `https://a:b@x.test/g/#${KEY}`, `https://x.test/otra/#${KEY}`]) assert.equal(readLink(bad), null, String(bad));
});

test('se conecta una vez, su clave no se muestra, y lo que llega de allá se recorta', async () => {
  const { peers, vault } = set(() => room({ characters: [LUPE, LUPE, { ...LUPE, id: '../x' }, { ...ARTE, name: 'A'.repeat(500), can: [...ARTE.can, { id: '<b>', label: 'x' }] }], extra: { a: 1 } }));
  assert.equal((await peers.connect({ link: LINK })).status, 400, 'falta cómo la llamas');
  const { office } = await peers.connect({ link: LINK, name: 'Mi trabajo' });
  assert.doesNotMatch(JSON.stringify([office, peers.list(), peers.offices.all()]), new RegExp(KEY));
  assert.equal(vault.get(office.id), KEY);
  assert.deepEqual(office.characters.map((c) => [c.id, c.name.length]), [[`peer:${office.id}.crew.lupe`, 4], [`peer:${office.id}.plugin.arte.foto`, 60]]);
  assert.equal(office.characters[1].can.length, 2);
  assert.equal((await peers.connect({ link: LINK, name: 'Otra' })).status, 409);
  for (const c of peers.characters()) { assert.deepEqual(checkCard(cardOf(c)).errors, []); assert.ok(checkRequest({ character: c.id, text: 'x' }).ok, c.id); }
  await peers.remove(office.id);
  assert.equal(vault.size, 0);
  assert.equal(readRoom({ characters: 'no' }), null);
});

test('la misma oficina, una apagada y un enlace que ya no abre se dicen distinto', async () => {
  assert.match((await set(() => room(), { mine: () => true }).peers.connect({ link: LINK, name: 'x' })).error, /misma oficina/);
  assert.match((await set(() => 'off').peers.connect({ link: LINK, name: 'x' })).error, /no contesta/);
  assert.match((await set(() => ({ status: 404, body: {} })).peers.connect({ link: LINK, name: 'x' })).error, /no abre/);
  let up = true;
  const { peers } = set(() => (up ? room() : { status: 404, body: { door: true } })), { office } = await peers.connect({ link: LINK, name: 'Trabajo' });
  up = false;
  await peers.refresh(office.id);
  assert.equal(peers.list()[0].problem, 'closed');
  assert.equal(peers.works.find(office.characters[0].id.slice(5)).status, 409);
  assert.match(peers.characters()[0].why, /Trabajo cerró/);
});

test('un pedido va y vuelve: un corte no lo repite, y con varias cosas que sabe hacer pregunta cuál', async () => {
  let cut = 1, asks = 0;
  const { peers, calls } = set((c) => {
    if (c.path === 'v1/me') return room();
    if (c.path === 'v1/asks') { asks++; if (cut-- > 0) return 'off'; return { ask: { id: 'q-1', status: 'waiting' } }; }
    return calls.filter((x) => x.path === 'v1/asks/q-1').length < 3 ? { ask: { id: 'q-1', status: 'working', progress: 'Dibujando' } } : { ask: { id: 'q-1', status: 'done', result: 'Listo', files: [{ n: 0, name: 'plan.exe' }] } };
  });
  const { office } = await peers.connect({ link: LINK, name: 'Trabajo' }), ada = office.characters[1].id.slice(5);
  const first = await peers.works.start(ada, request(), hear());
  assert.deepEqual([first.say, first.options], ['ask', ['Una foto', 'Un afiche']]);
  const ear = hear(), out = await peers.works.start(ada, request({ answers: [{ question: 'x', answer: 'un afiche' }] }), ear);
  assert.deepEqual([out.say, out.files], ['deliver', []]);
  assert.match(out.text, /Listo[\s\S]*plan\.exe/, 'lo que no puede venir se nombra');
  const sent = calls.filter((c) => c.path === 'v1/asks').map((c) => c.body);
  assert.equal(asks, 2);
  assert.deepEqual(sent[0], sent[1], 'el mismo pedido, con la misma marca');
  assert.deepEqual([sent[1].can, sent[1].ref], ['afiche', 'w-1']);
  // of yours, only what you wrote goes there
  assert.deepEqual(sent[1], { character: ARTE.id, can: 'afiche', text: 'Busca algo', ref: 'w-1' });
  assert.ok(calls.every((c) => Object.keys(c).every((k) => ['base', 'token', 'method', 'path', 'body', 'file'].includes(k))));
  assert.deepEqual(ear.said, ['Trabajo no contesta ahora. Sigo intentando.', 'Espera el sí de Trabajo.', 'Dibujando']);
});

test('un relevo recién encendido no es una puerta cerrada: el pedido sigue', async () => {
  let n = 0;
  const { peers } = set((c) => (c.path === 'v1/me' ? room() : n++ === 1 ? { status: 404, body: { ok: false, error: 'not found' } } : { ask: { id: 'q-1', status: n > 2 ? 'done' : 'working', result: 'Listo' } }));
  const { office } = await peers.connect({ link: LINK, name: 'Trabajo' });
  assert.equal((await peers.works.start(office.characters[0].id.slice(5), request(), hear())).text, 'Listo');
  const shut = set((c) => (c.path === 'v1/me' ? room() : { status: 404, body: { door: true, error: 'Ese enlace ya no abre' } })), { office: two } = await shut.peers.connect({ link: LINK, name: 'Trabajo' });
  assert.match((await shut.peers.works.start(two.characters[0].id.slice(5), request(), hear())).text, /ya no abre/);
});

test('detenerlo con la otra oficina apagada se le dice cuando vuelve', async () => {
  let up = true;
  const { peers, calls } = set((c) => (!up ? 'off' : c.path === 'v1/me' ? room() : { ask: { id: 'q-7', status: 'working' } }));
  const { office } = await peers.connect({ link: LINK, name: 'Trabajo' }), stop = new AbortController();
  const going = peers.works.start(office.characters[0].id.slice(5), request(), hear(stop.signal));
  await until(() => calls.some((c) => c.path === 'v1/asks/q-7'));
  up = false; stop.abort();
  assert.equal(await going, null);
  await peers.works.cancel('w-1');
  assert.ok(peers.asked.get('w-1').stop);
  up = true;
  await peers.refresh(office.id);
  assert.ok(calls.some((c) => c.path === 'v1/asks/q-7/cancel'));
  assert.equal(peers.asked.get('w-1'), null);
});

test('lo que se trae queda en su carpeta, con un nombre sano, y nunca algo que se ejecute', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-peers-'));
  try {
    const keep = keeper(dir);
    assert.equal(path.relative(dir, keep('w-1', '0-../../../fuera.pdf', Buffer.from('x'))), path.join('w-1', 'fuera.pdf'));
    assert.equal(keep('w-1', '1-a.sh', Buffer.from('x')), null);
    assert.equal(keep('../w', '1-a.pdf', Buffer.from('x')), null);
    assert.equal(keeper(null)('w-1', 'a.pdf', Buffer.from('x')), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const seen = [], call = { base: 'https://x.test/g/', token: KEY, path: 'v1/me' };
  await peerLine(call, { fetch: async (url, o) => { seen.push([url, o.redirect]); return new Response('{"ok":true}'); } });
  assert.deepEqual(seen, [['https://x.test/g/v1/me', 'error']], 'la clave no va en la dirección, ni la siguen a otra');
  assert.equal((await peerLine(call, { fetch: async () => new Response('x'.repeat(2 * 1024 * 1024)) })).off, true);
  assert.equal((await peerLine(call, { fetch: async () => new Response('<html>') })).ok, false);
});

test('tú desde otra oficina puedes todo; un compañero, lo que elegiste y qué se mueve; un invitado, sólo lo suyo', () => {
  const made = [], given = [], card = (id, door = 'work') => ({ id, name: id, icon: '', does: '', ready: true, lend: true, can: [{ id: '', label: 'x', door, words: true }] }), cards = [card('crew:lupe'), card('manager', 'brief')];
  const g = new Guests({
    cards: () => cards, doing: () => [{ place: 'tienda', project: 'p1', what: 'Arregla el pago de Ana', at: 5 }], work: () => [{ place: 'Tienda', at: 5 }], waits: () => 2,
    works: { create: (b) => { made.push(b); return /falla/.test(b.text) ? { ok: false, status: 409, error: 'sin saldo' } : { ok: true, work: { id: 'w-1' } }; }, get: () => ({ status: 'failed', error: 'sin saldo', text: '', files: [] }) },
    orders: { give: (b) => { given.push(b); return { ok: true, order: { kind: 'task', id: 't1' } }; }, see: () => ({ status: 'done', progress: '', question: null, text: 'Hecho', error: '' }) },
  });
  const grants = [{ character: 'crew:lupe', can: [''] }], enter = (b) => g.enter(g.invite(b).token);
  assert.equal(g.invite({ role: 'me', name: 'Yo', grants }).status, 400);
  for (const role of ['jefe', 7, {}, 'constructor']) assert.equal(g.invite({ role, name: 'x', grants }).status, 400);
  assert.equal(g.invite({ role: 'mate', name: 'Leo', grants, perDay: MINE.perDay }).status, 400);
  const me = enter({ role: 'me', name: 'Yo' }), leo = enter({ role: 'mate', name: 'Leo', grants }), rosa = enter({ name: 'Rosa', grants });
  assert.deepEqual(me.room().characters.map((c) => c.id), ['crew:lupe', 'manager']);
  assert.deepEqual([me.room().doing[0].what, me.room().waits], ['Arregla el pago de Ana', 2]);
  assert.deepEqual([leo.room().doing, leo.room().waits, leo.room().characters.length], [[{ place: 'Tienda', at: 5 }], undefined, 1]);
  assert.equal(rosa.room().doing, undefined);
  assert.equal(leo.ask({ character: 'manager', text: 'x' }).status, 403);
  assert.equal(leo.ask({ character: 'crew:lupe', text: 'x' }).ask.status, 'waiting', 'un compañero espera tu sí');
  assert.equal(me.ask({ character: 'manager', text: 'Arregla el pago', ref: 'w-9' }).ask.result, 'Hecho');
  me.ask({ character: 'manager', text: 'Arregla el pago', ref: 'w-9' });
  assert.equal(given.length, 1, 'el mismo pedido dos veces es uno');
  assert.equal(me.ask({ character: 'crew:lupe', text: 'x' }).ask.error, 'sin saldo', 'a ti se te dice por qué');
  assert.equal(made.at(-1).by.kind, 'you');
  assert.match(me.ask({ character: 'crew:lupe', text: 'falla' }).error, /sin saldo/);
  assert.equal(me.room().asks.length, 2, 'lo que no partió no queda esperando');
});

test('una orden al jefe se sigue aunque cambie: la revisa, pregunta, y es una tarea que termina', () => {
  const clarify = Object.assign(new EventEmitter(), { items: new Map(), answer: (id, b) => { clarify.said = b; return { ok: true }; }, cancel: () => ({ ok: true }) }), tasks = new Map(), moved = [];
  const hub = { view: (id) => tasks.get(id) || null, reply: () => ({ ok: true, task: { id: 't2' } }), dismiss: () => ({ ok: true }), cancel: () => ({ ok: true }) };
  const parts = [{ name: 'tienda', status: 'done' }, { name: 'pagos', status: 'failed', detail: 'sin saldo' }], directives = { get: () => ({ status: 'partial', done: 1, total: 2, parts }), cancel: () => ({ ok: true }) };
  let out = { ok: true, clarify: { id: 'c1', status: 'reviewing' } };
  const o = createOrders({ brief: () => out, clarify, hub, directives, moved: (a, b) => moved.push([a, b.id]) });
  const { order } = o.give({ text: 'x', by: 'Yo' }), c = { status: 'reviewing', questions: [] };
  clarify.items.set('c1', c);
  assert.equal(o.see(order).status, 'working');
  Object.assign(c, { status: 'asking', questions: ['¿Cuál?', '¿Cuándo?'] });
  assert.match(o.see(order).question.text, /1\. ¿Cuál\?\n2\./);
  o.answer(order, { text: 'el azul, hoy' });
  assert.deepEqual(clarify.said, { answers: ['el azul, hoy', 'el azul, hoy'] });
  clarify.emit('sent', { clarify: { id: 'c1' }, out: { task: { id: 't1' } } });
  assert.deepEqual(moved, [['c1', 't1']]);
  tasks.set('t1', { status: 'done', result: 'Hecho', question: '¿Lo publico?' });
  assert.deepEqual([o.see({ kind: 'task', id: 't1' }).status, o.see({ kind: 'task', id: 't1' }).question.closing], ['asking', true]);
  o.answer({ kind: 'task', id: 't1' }, { text: 'sí' });
  assert.deepEqual(moved.at(-1), ['t1', 't2'], 'la respuesta sigue en otra tarea');
  const d = o.see({ kind: 'directive', id: 'd1' });
  assert.equal(d.status, 'done');
  assert.match(d.text, /pagos.*sin saldo/);
  assert.equal(o.see({ kind: 'task', id: 'no' }).status, 'cancelled');
  out = { ok: false, error: '¿En qué proyecto?' };
  assert.equal(o.give({ text: 'x' }).error, '¿En qué proyecto?');
});

process.env.SEALED_LOG = '/dev/null';
process.env.DEV_TEAM_OFFICE_CLAUDE_BIN = path.resolve(import.meta.dirname, 'fixtures/sealed-claude.mjs');
const OFF = { socket: null, weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, kernel: { autostart: false }, port: 0 };
test('dos oficinas de verdad: te conectas, pides, sobrevive a un reinicio, y nadie presta lo prestado', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-two-')), home = (more) => startServer({ ...OFF, db: path.join(dir, 'home', 'office.db'), keys: { place: 'file' }, links: { every: 0, pace: [30, 30, 30] }, ...more });
  fs.mkdirSync(path.join(dir, 'home'));
  const job = await startServer({ ...OFF, db: ':memory:', links: { every: 0 } });
  let mine = await home(), open = true;
  const api = async (s, method, p, body) => (await fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  try {
    const lupe = await api(job, 'POST', '/v1/crew', { id: 'lupe', name: 'Avisa', look: { name: 'Lupe' }, action: 'Mirar las tareas', wakes: [{ on: 'request' }], does: [{ do: 'office', what: 'tasks' }, { do: 'notify', title: 'Hay {count} tareas' }] });
    await api(job, 'POST', '/v1/crew/lupe/hire', { needs: lupe.character.needs.map((n) => n.id) });
    const sol = await api(job, 'POST', '/v1/crew', { id: 'sol', name: 'Corrige', look: { name: 'Sol' }, action: 'Corregir', wakes: [{ on: 'request' }], does: [{ do: 'agent', ask: 'Corrige' }] });
    await api(job, 'POST', '/v1/crew/sol/hire', { needs: sol.character.needs.map((n) => n.id) });
    // yourself: everyone and the manager
    const { link } = await api(job, 'POST', '/v1/invitations', { role: 'me', name: 'Yo, desde mi casa' });
    assert.match((await api(job, 'POST', '/v1/peers', { link, name: 'x' })).error, /misma oficina/);
    const { office } = await api(mine, 'POST', '/v1/peers', { link, name: 'Mi trabajo' });
    const people = (await api(mine, 'GET', '/v1/characters')).characters.filter((c) => c.kind === 'peer');
    assert.deepEqual(people.map((c) => c.name).filter((n) => n === 'Lupe').length, 1);
    assert.ok(people.some((c) => c.id.endsWith('.manager')));
    const who = people.find((c) => c.name === 'Lupe').id, { work } = await api(mine, 'POST', '/v1/works', { character: who, text: '¿Qué hay?' });
    const done = await until(async () => { const { work: w } = await api(mine, 'GET', `/v1/works/${work.id}`); return !w.open && w; });
    assert.equal(done.status, 'done', JSON.stringify(done));
    assert.equal(done.who, 'Lupe');
    assert.equal(job.plugins.works.list({})[0].by.name, 'Yo, desde mi casa');
    // what an order cannot do there is said here
    const boss = people.find((c) => c.id.endsWith('.manager')).id, { work: order } = await api(mine, 'POST', '/v1/works', { character: boss, text: 'Arregla el pago' });
    assert.equal((await until(async () => { const { work: w } = await api(mine, 'GET', `/v1/works/${order.id}`); return !w.open && w; })).status, 'failed');
    // nothing made here goes there, and what is lent to you is not lent on
    assert.equal((await api(mine, 'POST', '/v1/works', { character: who, text: 'x', source: { work: work.id } })).ok, false);
    assert.ok(!(await api(mine, 'GET', '/v1/invitations')).offers.some((o) => o.id.startsWith('peer:')));
    const { org } = await api(mine, 'POST', '/v1/organizations', { name: 'Yo' });
    assert.equal((await api(mine, 'POST', `/v1/organizations/${org.id}/members`, { character: who })).org.members[0].owner.kind, 'you');
    assert.ok((await api(mine, 'GET', '/v1/space')).items.some((x) => x.kind === 'office' && x.name === 'Mi trabajo'));

    // a coworker: it waits for a yes there, through a restart here
    const mate = await api(job, 'POST', '/v1/invitations', { role: 'mate', name: 'Leo', grants: [{ character: 'crew:sol', can: [''] }] });
    const { office: two } = await api(mine, 'POST', '/v1/peers', { link: mate.link, name: 'El de Leo' });
    const { work: waits } = await api(mine, 'POST', '/v1/works', { character: two.characters[0].id, text: 'Otra vez' });
    const [ask] = await until(async () => { const { asks } = await api(job, 'GET', '/v1/invitations'); return asks.length && asks; });
    await mine.close(); open = false;
    mine = await home(); open = true;
    assert.equal((await api(mine, 'GET', `/v1/works/${waits.id}`)).work.status, 'working', 'el reinicio no lo cortó');
    await api(job, 'POST', `/v1/invitations/asks/${ask.id}/accept`);
    assert.equal((await until(async () => { const { work: w } = await api(mine, 'GET', `/v1/works/${waits.id}`); return !w.open && w; })).status, 'done');
    assert.equal((await api(job, 'GET', '/v1/invitations')).asks.length, 0, 'y no se pidió dos veces');
    // closed there: here it says so, and leaving takes it out
    await api(job, 'POST', `/v1/invitations/${mate.invitation.id}/close`);
    assert.equal((await api(mine, 'DELETE', `/v1/peers/${office.id}`)).ok, true);
    assert.ok(!(await api(mine, 'GET', '/v1/characters')).characters.some((c) => c.id === who));
  } finally { if (open) await mine.close(); await job.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('por internet: el pedido llega por el relevo, y el relevo se reinicia en medio', async () => {
  const KEYS = { office: 'o'.repeat(20), connector: 'c'.repeat(20), events: 'e'.repeat(20) };
  let relay = await serveRelay({ port: 0, host: '127.0.0.1', keys: KEYS });
  const port = new URL(relay.url).port;
  const job = await startServer({ ...OFF, db: ':memory:', links: { every: 0 }, sources: { env: { DTO_KEY: KEYS.office } }, antenna: { wait: 1, backoff: [50] } });
  const mine = await startServer({ ...OFF, db: ':memory:', links: { every: 0, pace: [40, 40, 40] } });
  const api = async (s, method, p, body) => (await fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  try {
    const lupe = await api(job, 'POST', '/v1/crew', { id: 'lupe', name: 'Avisa', look: { name: 'Lupe' }, action: 'Mirar las tareas', wakes: [{ on: 'request' }], does: [{ do: 'think', ask: 'Contesta' }, { do: 'notify', title: 'x' }] });
    await api(job, 'POST', '/v1/crew/lupe/hire', { needs: lupe.character.needs.map((n) => n.id) });
    await api(job, 'POST', '/v1/sources', { name: 'Antena', kind: 'relay', config: { url: relay.url, key: '${DTO_KEY}' } });
    await until(async () => (await api(job, 'GET', '/v1/invitations')).outside);
    const { link, invitation } = await api(job, 'POST', '/v1/invitations', { role: 'mate', name: 'Leo', grants: [{ character: 'crew:lupe', can: [''] }] });
    assert.ok(link.startsWith(relay.url), link);
    const { office } = await until(async () => { const out = await api(mine, 'POST', '/v1/peers', { link, name: 'Mi trabajo' }); return out.ok && out; });
    const { work } = await api(mine, 'POST', '/v1/works', { character: office.characters[0].id, text: '¿Qué hay?' });
    const [ask] = await until(async () => { const { asks } = await api(job, 'GET', '/v1/invitations'); return asks.length && asks; });
    await relay.close();
    relay = await serveRelay({ port: Number(port), host: '127.0.0.1', keys: KEYS });
    await api(job, 'POST', `/v1/invitations/asks/${ask.id}/accept`);
    const done = await until(async () => { const { work: w } = await api(mine, 'GET', `/v1/works/${work.id}`); return !w.open && w; }, 12_000);
    assert.equal(done.status, 'done', JSON.stringify(done));
    assert.equal(invitation.role, 'mate');
  } finally { await mine.close(); await job.close(); await relay.close(); }
});

test('lo que está en marcha en otra oficina se distingue de lo que ya se hizo', () => {
  const { doing } = readRoom(room({ doing: [{ place: 'Pagos', what: 'a', at: 5, now: true }, { place: 'Pagos', what: 'b', at: 4, now: false }, { place: 'Pagos', at: 3, now: 'sí' }] }));
  assert.deepEqual(doing.map((x) => x.now), [true, false, undefined]);
});
