// What each character can do, as a card any program can read (public/sdk/abilities.js), and the port that lends them to
// whatever draws the office (public/cast.js): asking them, going on from what one made, and never by itself.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD, cardOf, checkCard, checkFlow, nextOf } from '../public/sdk/abilities.js';
import { NO_CAST, createCast } from '../public/cast.js';
import { createHost } from '../public/sdk/index.js';
import { fakeCanvas } from '../public/sdk/conformance.js';
import { t } from '../public/i18n.js';
import { startServer } from '../server/server.js';

const persona = (id, actions, more = {}) => ({ id, name: id.split(':')[1], kind: 'persona', icon: '🎨', does: 'Hace cosas', available: true, why: '', agent: { id: 'a', name: 'mkt', harness: 'pi' }, actions, ...more });
const ALL = [
  { id: 'manager', name: 'Elena', title: 'Manager', kind: 'team', does: 'Reparte' }, { id: 'qa', name: 'Ana', title: 'QA', kind: 'team', does: 'Prueba' },
  persona('plugin:social', [{ id: 'draft', label: 'Borrador', takes: ['article', 'image'], makes: 'post', max: 1 }]),
  persona('plugin:design', [{ id: 'image', label: 'Imagen', takes: [], makes: 'image', max: 4 }, { id: 'post', label: 'Pieza', takes: ['post'], makes: 'image', max: 1 }]),
  persona('plugin:lejos', [{ id: 'image', label: 'Imagen', takes: ['post'], makes: 'image', max: 1 }], { available: false, why: 'está apagado', agent: null }),
  { id: 'crew:lupe', name: 'Lupe', kind: 'crew', does: 'Busca', asks: 'Buscar algo', words: true, available: true, why: '' },
];
const cards = ALL.map(cardOf);

test('todos tienen la misma tarjeta: qué pueden, con qué agente y si se les puede pedir ahora', () => {
  for (const c of cards) assert.deepEqual(checkCard(c), { ok: true, errors: [] }, c.id);
  const by = Object.fromEntries(cards.map((c) => [c.id, c]));
  assert.deepEqual([by.manager.can[0].door, by.manager.can[0].makes, by.qa.can.length, by.qa.ready], ['brief', null, 0, false], 'al equipo se le pide por el manager');
  assert.deepEqual(by['plugin:design'].agent, { name: 'mkt', harness: 'pi' });
  assert.deepEqual([by['plugin:lejos'].ready, by['plugin:lejos'].reason], [false, 'está apagado']);
  assert.deepEqual(by['crew:lupe'].can[0], { id: '', label: 'Buscar algo', takes: ['*'], makes: 'report', words: true, max: 1, door: 'work' });
  const long = cardOf({ id: 'crew:x', name: 'n'.repeat(500), does: 'd'.repeat(5000), kind: 'crew', asks: 'a'.repeat(300), available: false, why: 'w'.repeat(900) });
  assert.ok(checkCard(long).ok, 'lo que no cabe se corta');
});

test('quién sigue desde un resultado: sólo quien lo toma y puede ahora', () => {
  assert.deepEqual(nextOf(cards, 'post').map((x) => [x.character, x.can.id]), [['plugin:design', 'post'], ['crew:lupe', '']]);
  assert.deepEqual(nextOf(cards, null), []);
});

test('una cadena se revisa entera antes de partir, y dice qué paso está mal', () => {
  const ok = [{ character: 'plugin:social', can: 'draft', text: 'el lanzamiento' }, { character: 'plugin:design', can: 'post' }];
  assert.deepEqual(checkFlow(ok, cards), { ok: true, errors: [] });
  const bad = (steps, what) => { const r = checkFlow(steps, cards); assert.equal(r.ok, false); assert.match(r.errors.join('\n'), what); };
  bad([{ character: 'plugin:social', can: 'draft' }], /step 1: it needs your words/);
  bad([ok[0], { character: 'plugin:design', can: 'image', text: 'x' }], /step 2: «Imagen» does not start from post/);
  bad([{ character: 'manager', text: 'x' }, { character: 'crew:lupe', text: 'y' }], /step 2: the one before leaves nothing/);
  bad([{ character: 'nadie', text: 'x' }], /nobody has that id/);
  bad([{ character: 'plugin:lejos', can: 'image', text: 'x' }], /cannot now: está apagado/);
  bad([{ character: 'plugin:design', can: 'image', text: 'x', count: 9 }], /count, 1 to 4/);
  bad(Array(CARD.steps + 1).fill(ok[0]), /1 to 8/);
});

function port({ pressed = () => true } = {}) {
  const sent = [];
  let hear, n = 0;
  const cast = createCast({
    t, office: () => 'main', pressed, requests: { listen: (fn) => { hear = fn; }, open: (id) => sent.push(['open', id]) },
    fetchJson: async (method, path, body) => {
      if (method === 'GET') return { characters: ALL };
      sent.push([path, body]);
      return path === '/v1/briefs' ? { ok: true, task: { id: 't1' } } : { ok: true, work: { id: `w-${++n}`, character: body.character, title: body.text, status: 'working', kind: body.action === 'draft' ? 'post' : 'report', parent: body.source?.work || null } };
    },
  });
  return { cast, sent, hear: (w) => hear(w) };
}

test('pedir, ver cómo va y seguir desde lo que dejó, sin conocer a nadie', async () => {
  const { cast, sent, hear } = port();
  let told = 0;
  const off = cast.on(() => told++);
  assert.equal((await cast.refresh()).length, ALL.length);
  const a = await cast.ask({ character: 'plugin:social', can: 'draft', text: 'el lanzamiento' });
  assert.deepEqual(a, { ok: true, id: 'w-1', door: 'work' });
  assert.deepEqual(sent.at(-1), ['/v1/works', { character: 'plugin:social', text: 'el lanzamiento', office: 'main', action: 'draft' }]);
  const step = { character: 'plugin:design', can: 'post', from: 'w-1' };
  assert.equal((await cast.ask(step)).ok, false, 'todavía no termina');
  hear({ id: 'w-1', character: 'plugin:social', title: 'x', status: 'done', kind: 'post' });
  assert.equal((await cast.ask({ ...step, can: 'image' })).ok, false, 'no parte de un post');
  assert.ok((await cast.ask(step)).ok);
  assert.deepEqual(sent.at(-1)[1].source, { work: 'w-1' });
  assert.equal(cast.jobs().find((j) => j.id === 'w-2').from, 'w-1');
  assert.ok(cast.open('w-1')); assert.equal(cast.open('w-9'), false);
  assert.deepEqual(await cast.ask({ character: 'manager', text: 'arregla el menú' }), { ok: true, id: null, door: 'brief' });
  assert.ok(told >= 2); off();
  const list = cast.list(); list[0].can[0].label = 'otro';
  assert.notEqual(cast.list()[0].can[0].label, 'otro', 'lo que se presta es una copia');
});

test('nada parte solo: hay que apretar algo, no se repite y una cadena tiene fin', async () => {
  const alone = port({ pressed: () => false });
  assert.equal((await alone.cast.ask({ character: 'crew:lupe', text: 'x' })).error, t('cast.press'));
  assert.deepEqual(alone.sent, []);
  const { cast, sent, hear } = port();
  const twice = await Promise.all([cast.ask({ character: 'crew:lupe', text: 'x' }), cast.ask({ character: 'crew:lupe', text: 'x' })]);
  assert.deepEqual(twice.map((r) => r.ok).sort(), [false, true]);
  let id = twice.find((r) => r.ok).id, out;
  for (let i = 0; i < 20; i++) {
    hear({ id, character: 'crew:lupe', status: 'done', kind: 'report' });
    out = await cast.ask({ character: 'crew:lupe', text: 'sigue', from: id });
    if (!out.ok) break;
    id = out.id;
  }
  assert.equal(out.error, t('cast.long', { n: CARD.steps }));
  assert.equal(sent.length, CARD.steps);
});

test('si la oficina no contesta, se dice y no se cae; y un motor sin nadie detrás tampoco', async () => {
  const cast = createCast({ t, requests: { listen() {}, open() {} }, pressed: () => true, fetchJson: async () => { throw new Error('sin red'); } });
  assert.deepEqual(await cast.refresh(), []);
  assert.equal((await cast.ask({ character: 'crew:lupe', text: 'x' })).ok, false);
  assert.equal(createHost(fakeCanvas()).cast, NO_CAST);
  assert.deepEqual(Object.keys(NO_CAST).sort(), Object.keys(cast).sort(), 'un puerto nuevo va también en el vacío');
});

test('la oficina de verdad las entrega, y todas cumplen el contrato', async () => {
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, kernel: { autostart: false } });
  try {
    const out = await (await fetch(`${s.url}/v1/characters`)).json();
    assert.equal(out.cards.length, out.characters.length);
    for (const c of out.cards) assert.deepEqual(checkCard(c), { ok: true, errors: [] }, c.id);
    assert.equal(out.cards.find((c) => c.id === 'manager').can[0].label, t('cast.asks.manager'));
    assert.ok(out.cards.some((c) => c.id === 'plugin:graphic-design' && c.can.some((a) => a.takes.includes('post'))));
  } finally { await s.close(); }
});
