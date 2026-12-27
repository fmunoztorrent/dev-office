// The recommended tasks (server/ideas): where each one comes from, giving one, not wanting it, and that listing them
// neither spends nor changes anything. A new source is one more `use`.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IdeaDesk, REST } from '../server/ideas/index.js';
import { unfinishedIdeas } from '../server/ideas/unfinished.js';
import { checkupIdeas } from '../server/ideas/checkup.js';
import { everydayIdeas } from '../server/ideas/everyday.js';
import { foundIdeas, cleanIdeas, ideasPrompt } from '../server/ideas/found.js';
import { startServer } from '../server/server.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-ideas-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
function project(files) {
  const dir = tmp();
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); }
  return { id: 'tienda', name: 'Tienda', path: dir };
}
const inMemory = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };
const idea = (id, more = {}) => ({ id, role: 'qa', title: id, why: 'x', action: { type: 'order', text: 'haz eso', target: 'tienda' }, ...more });

test('el escritorio: junta las fuentes por utilidad; una que falla no se lleva a las demás', () => {
  const said = [], desk = new IdeaDesk({ memory: inMemory(), run: { order: () => ({ ok: true }) }, log: (x) => said.push(x) })
    .use('a', () => [idea('poca', { weight: 1 }), idea('mucha', { weight: 9 }), { id: 'sin título' }, idea('rara', { action: { type: 'borrar' } })])
    .use('b', () => { throw new Error('se cayó'); })
    .use('c', ({ office }) => (office === 'main' ? [idea('media', { weight: 5, role: 'backend' })] : []));
  const list = desk.list({ office: 'main' });
  assert.deepEqual(list.map((x) => x.id), ['a:mucha', 'c:media', 'a:poca']);
  assert.ok(list.every((x) => !('action' in x)), 'lo que se le pide al agente no va a la pantalla');
  assert.deepEqual(desk.list({ office: 'main', role: 'backend' }).map((x) => x.id), ['c:media']);
  assert.match(said.join(), /se cayó/);
  assert.equal(desk.use('a', null).list({ office: 'otra' }).length, 0);
});

test('asignar una la envía a trabajar y la quita un tiempo; la que no interesa, por más tiempo; si no sale, sigue ahí', async () => {
  let clock = 1000, ok = true;
  const sent = [], desk = new IdeaDesk({ memory: inMemory(), now: () => clock, run: { order: (x) => { sent.push(x); return ok ? { ok, said: 'Voy' } : { ok, error: 'sin saldo' }; } } }).use('a', () => [idea('una'), idea('dos')]);
  assert.deepEqual(await desk.assign('main', 'a:una', { role: 'frontend' }), { ok: true, said: 'Voy' });
  assert.deepEqual([sent[0].text, sent[0].target, sent[0].role, sent[0].office], ['haz eso', 'tienda', 'frontend', 'main']);
  assert.deepEqual(desk.list({ office: 'main' }).map((x) => x.id), ['a:dos']);
  assert.equal(desk.list({ office: 'otra' }).length, 2, 'cada oficina responde por lo suyo');
  assert.equal(desk.dismiss('main', 'a:dos').ok, true);
  clock += REST.given + 1;
  assert.deepEqual(desk.list({ office: 'main' }).map((x) => x.id), ['a:una']);
  clock += REST.dismissed;
  assert.equal(desk.list({ office: 'main' }).length, 2);
  ok = false;
  assert.deepEqual(await desk.assign('main', 'a:una'), { ok: false, error: 'sin saldo' });
  assert.equal(desk.list({ office: 'main' }).length, 2);
  assert.equal((await desk.assign('main', 'a:nada')).status, 404);
  assert.equal(desk.dismiss('main', 'a:nada').status, 404);
});

test('lo que quedó a medias: sólo lo que se cortó por el entorno, hace poco y en esa oficina', () => {
  const now = 1e12, task = (id, more) => ({ id, office: 'main', status: 'failed', title: `Tarea ${id}`, updatedAt: now - 1000, cause: 'restart', ...more });
  const list = unfinishedIdeas({ now: () => now, tasks: () => [task('t1'), task('t2', { cause: 'tests' }), task('t3', { office: 'x' }), task('t4', { updatedAt: now - 8 * 86400_000 }), task('t5', { status: 'done' })] })({ office: 'main' });
  assert.deepEqual(list.map((x) => [x.id, x.action]), [['t1', { type: 'resume', task: 't1' }]]);
});

test('lo que cualquiera notaría que falta, leído de la carpeta', () => {
  const bad = project({ '.env': 'CLAVE=1', '.git/HEAD': 'x', 'index.html': '<html><head></head><body><img src="a.png"><img src="b.png" alt="b"></body></html>', 'src/a.js': '// TODO: cobrar\n', 'src/b.js': '', 'src/c.js': '', 'src/d.js': '', 'src/e.js': '' });
  const of = (p) => checkupIdeas({ projects: () => [p] })({ office: 'main' });
  const found = of(bad);
  assert.deepEqual(found.map((x) => x.id.split(':')[0]).sort(), ['notes', 'phone', 'pictures', 'readme', 'secrets', 'tests']);
  assert.ok(found.every((x) => x.title && x.why && x.action.text && x.action.target === 'tienda' && !/\{\w+\}/.test(x.title + x.why + x.action.text)));
  assert.ok(!JSON.stringify(found).includes('CLAVE'), 'nunca lo que dice un .env');
  const good = project({ '.env': 'CLAVE=1', '.git/HEAD': 'x', '.gitignore': 'node_modules\n.env\n', 'README.md': 'x'.repeat(300), 'index.html': '<html><head><meta name="viewport" content="width=device-width"></head></html>', 'a.js': '', 'b.js': '', 'c.js': '', 'd.js': '', 'e.js': '', 'test/a.test.js': '// TODO: nada\n' });
  assert.deepEqual(of(good), []);
  assert.deepEqual(of({ id: 'x', name: 'X', path: '/no/existe' }), []);
});

test('las de siempre sólo miran, y son del trabajo de cada departamento', () => {
  const web = project({ 'index.html': '<p>hola</p>' }), api = project({ 'main.go': 'package main' });
  const of = (p, kind) => everydayIdeas({ projects: () => [p], kindOf: () => kind })({ office: 'main' });
  assert.ok(of(web, 'dev').every((x) => x.check && x.role && /No cambies nada/.test(x.action.text)));
  assert.ok(of(web, 'dev').some((x) => x.id.startsWith('small:')));
  assert.ok(!of(api, 'dev').some((x) => x.id.startsWith('small:')), 'sin pantallas, nada del celular');
  assert.deepEqual(of(web, 'marketing').map((x) => x.id), ['posts:tienda', 'voice:tienda']);
});

test('pedir más: una pregunta al modelo, con lo que ya se hizo; sólo entran proyectos que existen', async () => {
  const p = project({ 'index.html': '<p>hola</p>' }), memory = inMemory(), asked = [];
  let json = { ideas: [{ project: 'Tienda', role: 'frontend', title: 'Agregar un buscador', why: 'Encontrar rápido', task: 'Agrega un buscador.' }, { project: 'Tienda', title: 'sin tarea' }] };
  const source = foundIdeas({ memory, projects: () => [p], done: () => ['Cambiar el logo'], readme: () => 'Una tienda', ask: async (q) => { asked.push(q); return { ok: true, json }; } });
  assert.deepEqual(source({ office: 'main' }), []);
  assert.deepEqual(await source.look('main'), { ok: true, found: 1 });
  assert.match(asked[0].user, /Una tienda[\s\S]*index\.html[\s\S]*Cambiar el logo/);
  assert.deepEqual(source({ office: 'main' }).map((x) => [x.role, x.title, x.action.text]), [['frontend', 'Agregar un buscador', 'Agrega un buscador.']]);
  json = { ideas: [] };
  assert.equal((await source.look('main')).ok, false);
  assert.equal(source({ office: 'main' }).length, 1, 'sin nada nuevo, quedan las de antes');
  assert.equal((await foundIdeas({ memory, projects: () => [], ask: async () => assert.fail('no gasta') }).look('main')).status, 409);
  assert.deepEqual(cleanIdeas({ ideas: [{ project: 'Otra', title: 'x', task: 'y' }] }, [p, { ...p, id: 'b', name: 'B' }]), []);
  assert.deepEqual(cleanIdeas('basura', [p]), []);
  assert.match(ideasPrompt({ projects: [p], lang: 'es' }).system, /Spanish/);
});

test('por la API: se listan sin gastar, se asigna una y va al agente de ese proyecto', async () => {
  const p = project({ 'index.html': '<html><head></head></html>' });
  const office = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, loops: { autostart: false }, kernel: { autostart: false },
    launchers: { find: (bin) => (bin === 'claude' ? '/nonexistent/claude' : null), run: () => assert.fail('listar no le pregunta nada a un agente') } });
  try {
    const call = async (method, url, body) => { const r = await fetch(`${office.url}${url}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
    const none = await call('GET', '/v1/ideas');
    assert.deepEqual([none.status, none.projects, none.ideas], [200, 0, []]);
    assert.equal((await call('POST', '/v1/ideas/more', {})).status, 409);
    assert.equal((await call('POST', '/v1/agents', { id: 'tienda', name: 'Tienda', path: p.path, harness: 'claude-code', bin: '/nonexistent/claude', office: 'main' })).status, 201);
    const { ideas, projects, agents } = await call('GET', '/v1/ideas?office=main');
    assert.deepEqual([projects, agents], [1, 1], 'dónde trabajar y quién lo haga');
    const phone = ideas.find((x) => x.id === 'checkup:phone:tienda');
    assert.equal(phone.project.name, 'Tienda');
    assert.equal(office.hub.tasks.size, 0, 'listar no manda nada');
    assert.equal((await call('POST', '/v1/ideas/dismiss', { id: ideas.at(-1).id })).ok, true);
    const given = await call('POST', '/v1/ideas/assign', { id: phone.id, role: 'frontend' });
    // (its agent is not on this machine: it says so, and the idea stays)
    if (!given.ok) assert.ok(given.error);
    const left = (await call('GET', '/v1/ideas?office=main')).ideas;
    assert.ok(!left.some((x) => x.id === ideas.at(-1).id));
    assert.equal(left.some((x) => x.id === phone.id), !given.ok);
    assert.equal((await call('POST', '/v1/ideas/assign', { id: 'no:existe' })).status, 404);
  } finally { await office.close(); }
});
