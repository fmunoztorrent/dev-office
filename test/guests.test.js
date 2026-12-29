// The people you invite from outside (server/domain/guests.js), their door (server/guest-door.js) and the two ways to it:
// this computer and a relay on the internet. The rules over memory; then a whole office with a real relay on port 0 and a
// character that does the work without any agent.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRelay, serveRelay } from '../integrations/relay/relay.mjs';
import { GUEST, Guests } from '../server/domain/guests.js';
import { DOOR_HEADERS, guestDoor } from '../server/guest-door.js';
import { briefFor } from '../server/hands.js';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';

const until = async (fn, ms = 6000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; assert.ok(Date.now() < end, 'timeout'); await new Promise((r) => setTimeout(r, 20)); } };
const card = (id, can, more = {}) => ({ id, name: id.split(':')[1], icon: '', does: 'x', ready: true, can: can.map((a) => ({ id: a, label: a || 'Pedir', door: 'work', words: true })), ...more });

/** The guests with a fake of whoever does the work. */
function set({ store = null, now = () => 1e12, ...more } = {}) {
  const works = new Map(), created = [];
  const cards = [card('crew:lupe', ['']), card('plugin:arte', ['foto', 'poster']), { ...card('manager', ['']), can: [{ id: '', label: 'Encargo', door: 'brief', words: true }] }];
  const g = new Guests({
    ...(store ? { invites: store.records('invite'), asks: store.records('guest-ask') } : {}), cards: () => cards, now, ...more,
    works: {
      create: (b) => { created.push(b); if (/falla/.test(b.text)) return { ok: false, status: 409, error: '/Users/x sin saldo' }; const w = { id: `w-${works.size}`, status: 'working', text: '', files: [] }; works.set(w.id, w); return { ok: true, work: w }; },
      get: (id) => works.get(id) || null, answer: (id, b) => { Object.assign(works.get(id), { status: 'working', question: null, said: b }); return { ok: true }; }, cancel: (id) => { works.get(id).status = 'cancelled'; return { ok: true }; }, file: () => ({ file: '/x.png', type: 'image/png' }),
    },
  });
  return { g, works, created, cards };
}
const LUPE = [{ character: 'crew:lupe', can: [''] }];

test('la clave se muestra una vez y se guarda sólo su huella; una mala, una cerrada y una vencida son lo mismo', () => {
  let time = 1e12;
  const store = openStore(':memory:'), { g } = set({ store, now: () => time });
  const a = g.invite({ name: 'Rosa', grants: LUPE });
  assert.match(a.token, /^[\w-]{43}$/);
  assert.ok(!JSON.stringify([g.list(), store.records('invite').all(), a.invitation]).includes(a.token));
  assert.ok(!('hash' in g.list()[0]));
  assert.ok(g.enter(a.token));
  for (const bad of [a.token.slice(1), `${a.token.slice(0, 42)}${a.token.at(-1) === 'A' ? 'B' : 'A'}`, '', null, {}, 'x'.repeat(43)]) assert.equal(g.enter(bad), null);
  const b = g.renew(a.invitation.id);
  assert.equal(g.enter(a.token), null, 'la anterior deja de servir');
  assert.ok(g.enter(b.token));
  g.close(a.invitation.id);
  assert.equal(g.enter(b.token), null);
  assert.equal(g.any, false);
  const c = g.invite({ name: 'Leo', grants: LUPE, until: time + 1000 });
  assert.ok(g.enter(c.token));
  time += 2000;
  assert.equal(g.enter(c.token), null);
});

test('sólo se presta lo que elegiste, y nada parte sin tu sí', () => {
  const { g, created, cards } = set();
  for (const grants of [[], [{ character: 'manager', can: [''] }], [{ character: 'crew:nadie', can: [''] }], [{ character: 'plugin:arte', can: ['borrar'] }], [{ character: 'plugin:arte', can: [] }]]) assert.equal(g.invite({ name: 'Rosa', grants }).status, 400, JSON.stringify(grants));
  const { token, invitation } = g.invite({ name: 'Rosa', grants: [{ character: 'plugin:arte', can: ['foto'] }] }), rosa = g.enter(token);
  // what they see: only that; nor what the character learns later
  cards[1].can.push({ id: 'nueva', label: 'n', door: 'work', words: true });
  assert.deepEqual(rosa.room().characters.map((c) => [c.id, c.can.map((a) => a.id)]), [['plugin:arte', ['foto']]]);
  for (const b of [{ character: 'plugin:arte', can: 'poster' }, { character: 'plugin:arte', can: 'nueva' }, { character: 'crew:lupe', can: '' }, { character: 'constructor' }, { character: {} }]) assert.equal(rosa.ask({ ...b, text: 'x' }).status, 403, JSON.stringify(b));
  const { ask } = rosa.ask({ character: 'plugin:arte', can: 'foto', text: 'Un gato', by: { kind: 'you' }, source: { work: 'w-9' } });
  assert.equal(ask.status, 'waiting');
  assert.equal(created.length, 0);
  assert.deepEqual(g.waiting().map((a) => [a.guest, a.text]), [['Rosa', 'Un gato']]);
  assert.ok(g.decide(ask.id, true).ok);
  assert.deepEqual(created, [{ character: 'plugin:arte', action: 'foto', text: 'Un gato', by: { kind: 'guest', id: invitation.id, name: 'Rosa' } }]);
  assert.equal(g.decide(ask.id, true).status, 404, 'una sola vez');
  // taken away while it waited: your yes does not go around it
  const two = rosa.ask({ character: 'plugin:arte', can: 'foto', text: 'Otro' }).ask;
  g.change(invitation.id, { grants: LUPE });
  assert.equal(g.decide(two.id, true).status, 409);
  assert.equal(created.length, 1);
});

test('cada quien ve sólo lo suyo, y nada de adentro: ni rutas, ni por qué falló', () => {
  const { g, works } = set(), auto = { grants: LUPE, auto: true };
  const rosa = g.enter(g.invite({ name: 'Rosa', ...auto }).token), leo = g.enter(g.invite({ name: 'Leo', ...auto }).token);
  const { ask } = rosa.ask({ character: 'crew:lupe', text: 'hola' });
  assert.equal(ask.status, 'working', 'con el permiso de partir sola');
  assert.deepEqual(leo.room().asks, []);
  assert.equal(leo.answer(ask.id, { text: 'x' }).status, 404);
  assert.equal(leo.cancel(ask.id).status, 404);
  assert.equal(leo.file(ask.id, 0), null);
  assert.equal(rosa.file(ask.id, 0), null, 'todavía no lo entregan');
  const w = [...works.values()][0];
  Object.assign(w, { status: 'asking', question: { text: '¿Cuál?', options: ['a', 'b'] }, agent: 'secreto' });
  assert.deepEqual(rosa.room().asks[0].question, { text: '¿Cuál?', options: ['a', 'b'] });
  assert.ok(rosa.answer(ask.id, { text: 'a' }).ok);
  Object.assign(w, { status: 'done', text: 'Listo', files: [{ path: '/Users/x/gato.png', name: 'gato.png', url: '/v1/works/w-0/files/0', image: true }] });
  assert.ok(rosa.file(ask.id, 0));
  assert.deepEqual(rosa.room().asks[0].files, [{ n: 0, name: 'gato.png', image: true }]);
  Object.assign(w, { status: 'failed', error: '/Users/x: sin saldo', text: 'a medias en /Users/x' });
  // one that cannot start waits for you, and they are not told why
  rosa.ask({ character: 'crew:lupe', text: 'esto falla' });
  const seen = JSON.stringify(rosa.room());
  assert.doesNotMatch(seen, /Users|saldo|secreto|w-0/);
  assert.equal(rosa.room().asks[0].status, 'waiting');
  assert.match(g.decide(g.waiting()[0].id, true).error, /sin saldo/, 'a ti sí');
});

test('hay topes: por día, sin contestar y de largo; y cerrar una invitación deja de hacer esperar', () => {
  let time = 1e12;
  const { g } = set({ now: () => time }), { token, invitation } = g.invite({ name: 'Rosa', grants: LUPE, perDay: 4 }), rosa = g.enter(token), ask = (text = 'x') => rosa.ask({ character: 'crew:lupe', text });
  for (let i = 0; i < GUEST.waiting; i++) assert.ok(ask().ok);
  assert.equal(ask().status, 429);
  g.decide(g.waiting()[0].id, false);
  assert.ok(ask().ok);
  g.decide(g.waiting()[0].id, false);
  assert.equal(ask().status, 429, 'los de hoy se acabaron');
  assert.equal(rosa.room().left, 0);
  time += 25 * 3600_000;
  for (const bad of ['', '  ', null, {}, 'x'.repeat(GUEST.text + 1)]) assert.equal(rosa.ask({ character: 'crew:lupe', text: bad }).status, 400);
  assert.ok(ask().ok);
  g.close(invitation.id);
  assert.equal(g.waiting().length, 0);
});

test('el agente sabe que quien pide es de afuera, y con los tuyos no dice nada', () => {
  const brief = (by) => briefFor({ ask: 'Busca', request: { id: 'w-1', text: 'x', answers: [], by } }).text;
  assert.match(brief({ kind: 'guest', id: 'g', name: 'Rosa' }), /Rosa, alguien de fuera/);
  assert.doesNotMatch(brief({ kind: 'you', id: 'you', name: 'Tú' }), /de fuera/);
});

test('la puerta: sin invitados no existe, y todo lo que no conoce es lo mismo', () => {
  const { g } = set(), door = guestDoor(g), call = (method, path, token, body) => door({ method, path, token, body });
  assert.equal(call('GET', '/').status, 404);
  const { token } = g.invite({ name: 'Rosa', grants: LUPE }), nothing = call('GET', '/v1/me', 'x');
  assert.match(call('GET', '/').body, /guest\.js/);
  assert.equal(JSON.parse(call('GET', '/v1/me', token).body).name, 'Rosa');
  for (const c of [['GET', '/v1/me'], ['GET', '/../server.js', token], ['GET', '/constructor'], ['GET', '/v1/asks/q-1/files/0', token], ['DELETE', '/v1/me', token], ['POST', '/v1/works', token, '{}'], [undefined, undefined, token]]) assert.deepEqual(call(...c), nothing, String(c));
  assert.equal(call('POST', '/v1/asks', token, 'x'.repeat(20_000)).status, 413);
  for (const b of ['no', '[]', 'null', '1']) assert.equal(call('POST', '/v1/asks', token, b).status, 400);
  assert.equal(door().status, 404);
  assert.match(DOOR_HEADERS['content-security-policy'], /default-src 'none'/);
});

const KEYS = { office: 'o'.repeat(20), connector: 'c'.repeat(20), events: 'e'.repeat(20) };
test('el relevo: cerrado mientras nadie esté invitado, y con la oficina apagada o muda lo dice', async () => {
  let time = 1e6;
  const r = createRelay({ keys: KEYS, now: () => time, limits: { callMs: 60, calls: 2 } }), get = (p, o) => r.fetch(new Request(`https://r.test${p}`, o)), office = (p, body) => get(`/o/${KEYS.office}${p}`, body && { method: 'POST', body: JSON.stringify(body) });
  assert.equal((await get('/g/')).status, 404);
  await office('/next?wait=0&guests=1');
  assert.equal((await get('/g')).headers.get('location'), '/g/');
  assert.equal((await get('/g/')).status, 504, 'no contestó');
  assert.equal(r.state().held, 0);
  const asked = get('/g/v1/me', { headers: { authorization: 'Bearer abc' } }), { calls: [c] } = await (await office('/next?wait=1&guests=1')).json();
  assert.deepEqual([c.method, c.path, c.token], ['GET', '/v1/me', 'abc']);
  await office('/reply', { id: c.id, status: 200, type: 'application/json', body: btoa('{"ok":true}') });
  const res = await asked;
  assert.deepEqual([await res.json(), res.headers.get('referrer-policy')], [{ ok: true }, 'no-referrer']);
  assert.equal(res.headers.get('content-security-policy'), DOOR_HEADERS['content-security-policy'], 'las mismas cabeceras por los dos caminos');
  const many = [get('/g/'), get('/g/')];
  await until(() => r.state().held === 2);
  assert.equal((await get('/g/')).status, 503);
  await Promise.all(many);
  assert.equal((await get('/g/v1/asks', { method: 'POST', body: 'x'.repeat(20_000) })).status, 413);
  time += 120_000;
  assert.match(await (await get('/g/')).text(), /cerrada/);
  await office('/guests', { open: false });
  assert.equal((await get('/g/')).status, 404);
});

test('de punta a punta: alguien de afuera entra por el relevo, pide, tú dices que sí y recibe el resultado', async () => {
  const relay = await serveRelay({ port: 0, host: '127.0.0.1', keys: KEYS });
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, kernel: { autostart: false }, sources: { env: { DTO_KEY: KEYS.office } }, antenna: { wait: 1, every: 0 } });
  const api = async (method, p, body) => (await fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  try {
    const made = await api('POST', '/v1/crew', { id: 'lupe', name: 'Avisa', look: { name: 'Lupe' }, action: 'Mirar las tareas', wakes: [{ on: 'request' }], does: [{ do: 'office', what: 'tasks' }, { do: 'notify', title: 'Hay {count} tareas' }] });
    await api('POST', '/v1/crew/lupe/hire', { needs: made.character.needs.map((n) => n.id) });
    const offers = (await api('GET', '/v1/invitations')).offers.filter((o) => o.id === 'crew:lupe');
    assert.equal(offers.length, 1);
    const said = { name: 'Rosa', grants: [{ character: 'crew:lupe', can: offers[0].can.map((a) => a.id) }] };
    // with no antenna the link is of this computer, and it works there
    const near = await api('POST', '/v1/invitations', said);
    assert.equal(near.outside, false);
    const [base, token] = near.link.split('#');
    assert.equal((await fetch(base)).headers.get('content-security-policy'), DOOR_HEADERS['content-security-policy']);
    assert.equal((await (await fetch(`${base}v1/me`, { headers: { authorization: `Bearer ${token}` } })).json()).name, 'Rosa');
    assert.equal((await fetch(`${base}v1/me`)).status, 404);

    await api('POST', '/v1/sources', { name: 'Antena', kind: 'relay', config: { url: relay.url, key: '${DTO_KEY}' } });
    await until(async () => (await api('GET', '/v1/invitations')).outside);
    const far = await api('POST', `/v1/invitations/${near.invitation.id}/link`), [out, key] = far.link.split('#');
    assert.ok(far.outside && out.startsWith(relay.url));
    const guest = async (p, body) => (await fetch(`${out}v1/${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) })).json();
    assert.match(await (await fetch(out)).text(), /guest\.js/);
    assert.equal((await guest('me')).characters[0].name, 'Lupe');
    // the rest of the office is not there
    assert.equal((await fetch(`${out}v1/works`, { headers: { authorization: `Bearer ${key}` } })).status, 404);
    const { ask } = await guest('asks', { character: 'crew:lupe', can: '', text: '¿Qué hay?' });
    assert.equal(ask.status, 'waiting');
    assert.equal(s.plugins.works.list({}).length, 0, 'nada partió solo');
    const [waits] = (await api('GET', '/v1/invitations')).asks;
    assert.deepEqual([waits.guest, waits.text], ['Rosa', '¿Qué hay?']);
    assert.ok((await api('POST', `/v1/invitations/asks/${waits.id}/accept`)).ok);
    const done = await until(async () => { const [x] = (await guest('me')).asks; return x.status !== 'working' && x; });
    assert.equal(done.status, 'done', JSON.stringify(done));
    assert.equal(s.plugins.works.list({})[0].by.kind, 'guest');
    await api('POST', `/v1/invitations/${near.invitation.id}/close`);
    await until(async () => (await fetch(out)).status === 404);
  } finally { await s.close(); await relay.close(); }
});
