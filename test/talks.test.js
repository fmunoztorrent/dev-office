// A conversation that makes something is not lost when nobody answers (public/talks.js), and the office does once what is
// asked twice (server/once.js), in both of its routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { failed } from '../public/net.js';
import { newTurn, unfinished, untilAnswered } from '../public/talks.js';
import { createOnce, TURN } from '../server/once.js';
import { startServer } from '../server/server.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('lo mismo pedido dos veces se hace una: mientras se hace, y después por un rato', async () => {
  let now = 0, n = 0;
  const once = createOnce({ keep: 100, most: 2, now: () => now });
  const turn = newTurn(), work = async () => { n++; await sleep(20); return { ok: true, n }; };
  assert.match(turn, TURN);
  assert.notEqual(newTurn(), turn);
  const [a, b] = await Promise.all([once({ turn, x: 1 }, work), once({ turn, x: 1 }, work)]);
  assert.deepEqual([a, b, n], [{ ok: true, n: 1 }, { ok: true, n: 1 }, 1]);
  assert.equal((await once({ turn, x: 1 }, work)).n, 1);
  assert.equal((await once({ turn, x: 2 }, work)).n, 2, 'otro pedido con el mismo turno es otro pedido');
  now = 200;
  assert.equal((await once({ turn, x: 1 }, work)).n, 3, 'pasado el rato, se olvida');
});

test('sin turno, o con uno que no lo es, se hace siempre; y lo que salió mal se puede reintentar', async () => {
  let n = 0;
  const once = createOnce(), work = async () => ({ ok: true, n: ++n });
  for (const body of [undefined, null, {}, { turn: 5 }, { turn: 'corto' }, { turn: 'x'.repeat(65) }]) await once(body, work);
  assert.equal(n, 6);
  const turn = newTurn();
  assert.equal((await once({ turn }, async () => ({ ok: false }))).ok, false);
  await assert.rejects(once({ turn }, async () => { throw new Error('se cayó'); }), /se cayó/);
  assert.equal((await once({ turn }, work)).ok, true);
});

test('si nadie contesta se vuelve a pedir; si contestan que no, no', async () => {
  const says = (list) => () => Promise.resolve(list.shift());
  const away = failed(new TypeError('Failed to fetch')), rest = () => {};
  assert.equal(away.away, true);
  assert.equal(failed(new SyntaxError('x')).away, false);
  let told = 0;
  assert.deepEqual(await untilAnswered(says([away, away, { ok: true }]), { rest, onAway: () => { told++; } }), { ok: true });
  assert.equal(told, 2);
  assert.deepEqual(await untilAnswered(says([{ ok: false, error: 'no' }, { ok: true }]), { rest }), { ok: false, error: 'no' });
  assert.equal((await untilAnswered(() => Promise.resolve(away), { rest, tries: 3 })).away, true, 'no para siempre');
  let asked = 0;
  await untilAnswered(() => { asked++; return Promise.resolve(away); }, { rest, going: () => false });
  assert.equal(asked, 1, 'si ya no importa, no se insiste');
});

test('lo que quedó a medias se guarda un día, y uno dañado no estorba', () => {
  const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  let now = 0;
  const u = unfinished('app', { store, now: () => now }), talk = { messages: [{ who: 'you', text: 'hola' }], turn: 'abc' };
  assert.equal(u.load(), null);
  u.save(talk);
  assert.deepEqual(u.load(), talk);
  assert.equal(unfinished('character', { store }).load(), null, 'cada cosa la suya');
  now = 25 * 3600_000;
  assert.equal(u.load(), null);
  for (const bad of ['{', 'null', '{"at":0,"talk":{"messages":5}}', '{"at":0,"talk":{"messages":[]}}']) { now = 0; kept.set('dto.talk.app', bad); assert.equal(u.load(), null, bad); }
  const none = unfinished('app', { store: null });
  none.save(talk); none.forget();
  assert.equal(none.load(), null, 'un navegador que no guarda nada');
});

test('crear un personaje o una app: pedirlo otra vez con el mismo turno no le pregunta dos veces al modelo', async (t) => {
  let asked = 0;
  const model = http.createServer((q, r) => { q.resume().on('end', async () => { asked++; await sleep(60); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: '{"say":"¿Cada cuánto?"}' } }] })); }); });
  await new Promise((r) => { model.listen(0, '127.0.0.1', r); });
  t.after(() => model.close());
  const app = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, herdr: null, loops: { autostart: false }, kernel: { autostart: false } });
  t.after(() => app.close());
  const call = (m, u, b, signal) => fetch(app.url + u, { method: m, signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  await call('PUT', '/v1/settings', { prefs: { intelligence: { provider: 'openai', url: `http://127.0.0.1:${model.address().port}/v1`, model: 'fake' } } });
  for (const at of ['/v1/crew/cast', '/v1/apps/make']) {
    asked = 0;
    const body = { turn: newTurn(), messages: [{ who: 'you', text: 'alguien' }] }, cut = new AbortController();
    const lost = call('POST', at, body, cut.signal).catch((e) => e.name);
    while (!asked) await sleep(5);
    cut.abort();
    assert.equal(await lost, 'AbortError');
    const out = await call('POST', at, body);
    assert.deepEqual([out.ok, out.say, asked], [true, '¿Cada cuánto?', 1], at);
    await call('POST', at, { ...body, turn: newTurn() });
    assert.equal(asked, 2, 'otro turno es otra vuelta');
  }
});
