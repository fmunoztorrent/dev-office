// The organizations (server/domain/orgs.js) and where the domain keeps its things (server/domain/repository.js): the
// same rules over memory and over the office's database, and a whole office, to see that a character stays its owner's.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRepository, memoryRepository } from '../server/domain/repository.js';
import { ORG, Orgs, chainOf, sightOf, under } from '../server/domain/orgs.js';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';

const PLACES = { memoria: () => memoryRepository(), 'la base de la oficina': () => openStore(':memory:').records('org') };
const CAST = { 'crew:ana': { name: 'Ana', icon: '🔎' }, 'crew:beto': { name: 'Beto', icon: '' }, 'plugin:cajas': { name: 'Caro', icon: '📦' }, manager: { name: 'Manu', icon: '' } };

test('dónde se guarda se cambia sin tocar una regla: los dos pasan el mismo examen, y uno malo no', () => {
  for (const [name, make] of Object.entries(PLACES)) assert.deepEqual(checkRepository(make()), { ok: true, errors: [] }, name);
  const rows = new Map();
  const bad = { all: () => [...rows.values()], get: (id) => rows.get(id) ?? null, save: (r) => rows.set(r.id, r), remove: (id) => rows.delete(id) };
  assert.match(checkRepository(bad).errors.join(), /not the object/);
  assert.equal(checkRepository(null).ok, false);
  // two kinds of thing in the same table do not see each other
  const store = openStore(':memory:');
  store.records('org').save({ id: 'x', a: 1 });
  assert.equal(store.records('invite').get('x'), null);
});

for (const [name, make] of Object.entries(PLACES)) {
  test(`una organización con jerarquía, guardada en ${name}`, () => {
    const orgs = new Orgs({ repo: make(), known: (id) => (Object.hasOwn(CAST, id) ? CAST[id] : null) });
    assert.equal(orgs.create({ name: '  ' }).status, 400);
    const { org: { id } } = orgs.create({ name: ' Mi  empresa ' });
    assert.equal(orgs.get(id).name, 'Mi empresa');
    assert.ok(orgs.join(id, { character: 'manager', title: 'Dirección', owner: { kind: 'guest', id: 'x' } }).ok);
    assert.ok(orgs.join(id, { character: 'crew:ana', title: 'Jefa', reportsTo: 'manager' }).ok);
    assert.ok(orgs.join(id, { character: 'crew:beto', reportsTo: 'crew:ana' }).ok);
    // whose they are is never what a request says
    assert.deepEqual(orgs.get(id).members.map((m) => m.owner), Array(3).fill({ kind: 'you', id: 'you' }));
    for (const [out, status] of [[orgs.join(id, { character: 'crew:nadie' }), 404], [orgs.join(id, { character: 'crew:ana' }), 409], [orgs.join(id, { character: 'plugin:cajas', reportsTo: 'crew:nadie' }), 400], [orgs.join('o-x', {}), 404], [orgs.join(id, {}), 404]]) assert.equal(out.status, status, out.error);
    const [top] = orgs.get(id).tree;
    assert.deepEqual([top.name, top.reports[0].name, top.reports[0].reports[0].name], ['Manu', 'Ana', 'Beto']);
    // nobody works for someone under them, nor for themselves
    assert.equal(orgs.change(id, 'manager', { reportsTo: 'crew:beto' }).status, 409);
    assert.equal(orgs.change(id, 'crew:ana', { reportsTo: 'crew:ana' }).status, 409);
    assert.deepEqual(under(orgs.get(id).members, 'manager'), ['crew:ana', 'crew:beto']);
    // someone leaves: theirs go to their boss
    assert.ok(orgs.leave(id, 'crew:ana').ok);
    assert.equal(orgs.get(id).members.find((m) => m.character === 'crew:beto').reportsTo, 'manager');
    // in two at once, and each one is its own
    const other = orgs.create({ name: 'Otra' }).org.id;
    orgs.join(other, { character: 'crew:beto', title: 'Socio' });
    assert.deepEqual(orgs.of('crew:beto').map((o) => [o.name, o.title]), [['Mi empresa', ''], ['Otra', 'Socio']]);
    assert.ok(orgs.remove(id).ok);
    assert.deepEqual(orgs.of('crew:beto').map((o) => o.name), ['Otra']);
  });
}

test('una organización tiene fondo, y un círculo guardado a mano no la cuelga', () => {
  const orgs = new Orgs({ known: () => ({ name: 'x' }) }), { org: { id } } = orgs.create({ name: 'Alta' });
  for (let i = 0; i < ORG.deep; i++) assert.ok(orgs.join(id, { character: `crew:c${i}`, reportsTo: i ? `crew:c${i - 1}` : null }).ok, String(i));
  assert.equal(orgs.join(id, { character: 'crew:mas', reportsTo: `crew:c${ORG.deep - 1}` }).status, 400);
  assert.deepEqual(chainOf([{ character: 'a', reportsTo: 'b' }, { character: 'b', reportsTo: 'c' }, { character: 'c', reportsTo: 'b' }], 'a'), ['b', 'c']);
});

test('con la oficina de verdad: tu personaje entra, sale y la organización se borra, y él sigue igual y sigue siendo tuyo', async () => {
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, kernel: { autostart: false } });
  const api = async (method, p, body) => (await fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  try {
    const made = await api('POST', '/v1/crew', { id: 'lupe', name: 'Avisa', look: { name: 'Lupe' }, action: 'Mirar', wakes: [{ on: 'request' }], does: [{ do: 'office', what: 'tasks' }, { do: 'notify', title: 'Hay {count} tareas' }] });
    assert.ok(made.ok, made.error);
    await api('POST', '/v1/crew/lupe/hire', { needs: made.character.needs.map((n) => n.id) });
    const before = (await api('GET', '/v1/crew/lupe')).character;
    assert.equal(before.status, 'working');
    const { org } = await api('POST', '/v1/organizations', { name: 'Mi empresa' });
    assert.ok((await api('POST', `/v1/organizations/${org.id}/members`, { character: 'manager', title: 'Dirección' })).ok);
    const joined = await api('POST', `/v1/organizations/${org.id}/members`, { character: 'crew:lupe', title: 'Vigía', reportsTo: 'manager', owner: { kind: 'guest', id: 'otro' } });
    assert.deepEqual(joined.org.members[1].owner, { kind: 'you', id: 'you' });
    const same = async (when) => assert.deepEqual((await api('GET', '/v1/crew/lupe')).character, before, when);
    await same('al entrar');
    assert.equal((await api('PATCH', `/v1/organizations/${org.id}/members/${encodeURIComponent('crew:lupe')}`, { title: 'Jefa' })).org.members[1].title, 'Jefa');
    await api('DELETE', `/v1/organizations/${org.id}/members/crew%3Alupe`);
    await same('al salir');
    await api('POST', `/v1/organizations/${org.id}/members`, { character: 'crew:lupe' });
    assert.ok((await api('DELETE', `/v1/organizations/${org.id}`)).ok);
    await same('al borrarla');
    assert.deepEqual((await api('GET', '/v1/organizations')).orgs, []);
  } finally { await s.close(); }
});

test('el puesto dice qué se ve: por encima de ti, tu trabajo; al lado, que se mueve; fuera o sin ti, nada', () => {
  const m = (character, reportsTo = null) => ({ character, reportsTo }), org = { projects: ['p'], members: [m('person:ceo'), m('person:jefe', 'person:ceo'), m('you', 'person:jefe'), m('person:leo', 'person:jefe'), m('person:ana', 'you')] };
  const above = (who, orgs = [org]) => sightOf(orgs, who).map((x) => x.above);
  assert.deepEqual([above('person:ceo'), above('person:jefe'), above('person:leo'), above('person:ana'), above('person:otro')], [[true], [true], [false], [false], []]);
  assert.deepEqual(above('person:ceo', [{ ...org, members: [m('person:ceo')] }]), [], 'sin ti en ella no hay nada tuyo');
  // another organization's boss sees only what is that one's
  const other = { projects: ['q'], members: [m('person:x'), m('you', 'person:x')] };
  assert.deepEqual(sightOf([org, other], 'person:x'), [{ project: 'q', above: true }]);
  assert.deepEqual(sightOf([{ members: org.members }], 'person:jefe'), []);
});
