// The departments that are not software (server/departments.js): R&D writes papers whose proposals are
// incorporated into the instructions, and marketing publishes and has a graphic designer (skills that use
// the tools the company picks: test/tools.test.js). What each one comes with when it is created, what the
// executive floor sends it, and the tour the game makes from the executive floor to the offices.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { Archive, researchAgent } from '../server/archive.js';
import { dutyKinds, kitOf, setupDepartment, BUFFER_MCP, DEPT_KINDS } from '../server/departments.js';
import { skillAgent, parseSkillActions } from '../server/experts.js';
import { createTour, tourStops } from '../public/tour.js';
import { exportSettings, importSettings } from '../server/settings-io.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-rd-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const server = () => startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } });
const caller = (s) => (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));

test('las palabras de cada trabajo: redes y campañas a marketing, papers a I+D; lo que también es código, no', () => {
  const kinds = (s) => [...dutyKinds(s)].sort();
  assert.deepEqual(kinds('Publica un post en LinkedIn sobre el lanzamiento'), ['marketing']);
  assert.deepEqual(kinds('Una campaña en Instagram para el Black Friday'), ['marketing']);
  assert.deepEqual(kinds('Escribe un paper sobre cómo testear los pagos'), ['research']);
  assert.deepEqual(kinds('Necesito un post para redes sociales y un artículo sobre IA'), ['marketing', 'research']);
  for (const code of ['Agrega un endpoint POST /users', 'publica el paquete en npm', 'investiga por qué falla el login', 'Haz el build de la imagen de Docker']) assert.deepEqual(kinds(code), [], code);
  assert.deepEqual(DEPT_KINDS, ['dev', 'research', 'marketing']);
});

test('lo que trae cada tipo: skills con su tabla de acciones, que no nombran ninguna herramienta, y los expertos con sus botones', () => {
  const mk = kitOf('marketing');
  assert.deepEqual(mk.skills.map((s) => s.name), ['graphic-design', 'social-media']);
  assert.deepEqual(mk.connectors, [], 'los conectores salen de las herramientas que elijas');
  for (const sk of mk.skills) {
    assert.match(sk.body, /TOOLS\.md/, 'el con qué está en TOOLS.md');
    assert.doesNotMatch(sk.body, /agy|Antigravity|Buffer|addToQueue|Nano Banana/, `${sk.name} no queda atada a una herramienta`);
  }
  assert.match(mk.skills[0].body, /never fake an image/, 'si la herramienta no puede, se dice');
  assert.deepEqual(parseSkillActions(mk.skills[0].body), ['Generate image', 'Post image', 'Variations']);
  assert.match(mk.skills[1].body, /goes to the queue/, 'por defecto a la cola');
  assert.deepEqual(mk.experts.map((x) => [x.skill, x.look.title]), [['graphic-design', 'Diseñadora gráfica'], ['social-media', 'Community manager']]);
  assert.match(mk.instructions, /TOOLS\.md/);
  assert.doesNotMatch(mk.instructions, /Buffer|Antigravity/);
  const rd = kitOf('research');
  assert.deepEqual(rd.skills.map((s) => s.name), ['paper']);
  assert.match(rd.skills[0].body, /proposals/);
  assert.deepEqual(rd.connectors, []);
  assert.deepEqual(kitOf('dev'), { instructions: '', titles: {}, skills: [], connectors: [], experts: [] });
  assert.deepEqual(kitOf('otro').skills, [], 'un tipo desconocido es software');
});

test('crear un departamento de marketing: su carpeta, su agente, sus skills, sus herramientas, sus expertos y sus títulos', async () => {
  const s = await server();
  const call = caller(s);
  const dir = tmp();
  try {
    let r = await call('POST', '/v1/offices', { name: 'Marketing', kind: 'marketing', path: dir, bin: path.join(dir, 'no-claude') });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.office.kind, 'marketing');
    assert.deepEqual(r.body.setup.installed.map((x) => [x.name, x.ok, x.action]), [['graphic-design', true, 'created'], ['social-media', true, 'created']]);
    assert.equal(r.body.setup.agent.path, dir);
    assert.equal(r.body.setup.agent.office, 'marketing');
    assert.ok(fs.existsSync(path.join(dir, '.claude/skills/graphic-design/SKILL.md')));
    assert.ok(fs.existsSync(path.join(dir, 'README.md')));
    // no tool chosen yet: TOOLS.md says so, and nothing is installed for one
    assert.match(fs.readFileSync(path.join(dir, 'TOOLS.md'), 'utf8'), /## Image[^\n]*\n\nNot configured/);
    assert.ok(!fs.existsSync(path.join(dir, '.mcp.json')));
    // Buffer chosen as the publishing tool: its MCP server and its permission in the folder
    r = await call('PUT', '/v1/settings', { prefs: { tools: { publish: 'buffer' } } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.tools.map((x) => [x.office, x.connectors.map((c) => [c.name, c.action])]), [['marketing', [['buffer', 'created']]]]);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8')).mcpServers.buffer, { type: 'http', url: BUFFER_MCP });
    assert.ok(JSON.parse(fs.readFileSync(path.join(dir, '.claude/settings.json'), 'utf8')).permissions.allow.includes('mcp__buffer'));
    // the designer is a skill: the expert phone finds the agent that knows it
    assert.equal(skillAgent(s.store, 'graphic-design')?.id, s.store.listAgents().find((a) => a.office === 'marketing').id);
    const experts = s.store.listExperts();
    assert.deepEqual(experts.map((x) => [x.skill, x.look.name]), [['graphic-design', 'Valentina'], ['social-media', 'Tomás']]);
    assert.deepEqual(experts[0].actions.map((a) => a.label), ['Generar imagen', 'Imagen para un post']);
    assert.match(s.store.getOffice('marketing').instructions, /social-media/);
    assert.equal(s.store.getAppearance('marketing').frontend.title, 'Redactor(a)');
    // set up again (the kind changes back and forth): nothing is duplicated or stepped on
    s.store.updateOffice('marketing', { instructions: 'Las mías' });
    r = await call('PUT', '/v1/offices/marketing', { kind: 'dev' });
    r = await call('PUT', '/v1/offices/marketing', { kind: 'marketing' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.setup.installed.map((x) => x.action), ['same', 'same']);
    assert.equal(r.body.setup.tools[0].action, 'same', 'TOOLS.md ya estaba al día');
    assert.equal(s.store.listAgents().filter((a) => a.office === 'marketing').length, 1);
    assert.equal(s.store.listExperts().length, 2);
    assert.equal(s.store.getOffice('marketing').instructions, 'Las mías', 'las indicaciones que ya tenía se quedan');
    // an unknown kind is refused
    assert.equal((await call('POST', '/v1/offices', { name: 'X', kind: 'ventas' })).status, 400);
  } finally { await s.close(); }
});

test('la dirección reparte: lo de redes va a marketing, el paper a I+D, sin nombrarlos; el código no se toca', async () => {
  const s = await server();
  const call = caller(s);
  const [mk, rd, code] = [tmp(), tmp(), tmp()];
  try {
    await call('POST', '/v1/offices', { name: 'Marketing', kind: 'marketing', path: mk, bin: path.join(mk, 'no-claude') });
    await call('POST', '/v1/offices', { name: 'I+D', kind: 'research', path: rd, bin: path.join(rd, 'no-claude') });
    s.store.createAgent({ path: code, harness: 'pi', name: 'tienda', bin: path.join(code, 'no-pi') });
    let r = await call('POST', '/v1/directives/plan', { text: 'Publica un post en LinkedIn sobre el lanzamiento y escribe un paper sobre cómo lo medimos' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.map.unknown, []);
    assert.deepEqual(r.body.map.targets.sort(), ['i-d-claude-code', 'marketing-claude-code']);
    assert.deepEqual(r.body.map.departments.filter((d) => d.impacted).map((d) => [d.id, d.why]), [['marketing', 'duty'], ['i-d', 'duty']]);
    r = await call('POST', '/v1/directives/plan', { text: 'Que la tienda muestre el stock' });
    assert.deepEqual(r.body.map.targets, ['tienda-pi']);
    // the directive goes out (its agents cannot start here) and its event carries the offices' ids, for the tour
    const floorEvents = [];
    s.bus.on('floor', (e) => floorEvents.push(e));
    r = await call('POST', '/v1/directives', { text: 'Publica un post en LinkedIn sobre el lanzamiento' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const ev = floorEvents.find((e) => e.kind === 'directive');
    assert.deepEqual([ev.ids, ev.text, typeof ev.id], [['marketing'], 'Publica un post en LinkedIn sobre el lanzamiento', 'string']);
  } finally { await s.close(); }
});

test('un paper guarda sus propuestas; incorporarlas las suma a los estándares, al departamento y al proyecto, una vez', async () => {
  const s = await server();
  const call = caller(s);
  const dir = tmp();
  try {
    s.store.createOffice({ name: 'Pagos' });
    const floorEvents = [];
    s.bus.on('floor', (e) => floorEvents.push(e));
    let r = await call('POST', '/v1/knowledge', {
      kind: 'paper', title: 'Cómo testeamos los pagos', body: '## Resumen\n…',
      proposals: [{ target: 'company', text: 'Cada cambio trae su test.' }, { target: 'Pagos', text: 'Los montos van en centavos.' }, { target: dir, text: 'Corre npm test antes de terminar.' }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const id = r.body.entry.id;
    assert.deepEqual(r.body.entry.config.proposals.map((p) => [p.target, p.ref, p.applied]), [['company', null, null], ['office', 'pagos', null], ['project', dir, null]]);
    assert.equal((await call('POST', '/v1/knowledge', { kind: 'paper', title: 'x', proposals: [{ target: 'Ventas', text: 'y' }] })).status, 400, 'un departamento que no existe');
    // only the ones ticked
    r = await call('POST', `/v1/knowledge/${id}/incorporate`, { only: [0, 1] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.results.map((x) => [x.index, x.action]), [[0, 'added'], [1, 'added']]);
    assert.equal(s.store.getPrefs().standards, 'Cada cambio trae su test.');
    assert.equal(s.store.getOffice('pagos').instructions, 'Los montos van en centavos.');
    assert.equal(s.store.getProjectInstructions(dir), '');
    assert.deepEqual(floorEvents.filter((e) => e.kind === 'incorporated').map((e) => [e.text, e.n]), [['Cómo testeamos los pagos', 2]]);
    // all: the ones already there are not added twice
    r = await call('POST', `/v1/knowledge/${id}/incorporate`, {});
    assert.deepEqual(r.body.results.map((x) => x.action), ['there', 'there', 'added']);
    assert.equal(s.store.getProjectInstructions(dir), 'Corre npm test antes de terminar.');
    assert.ok(r.body.entry.config.proposals.every((p) => p.applied > 0));
    // editing the paper keeps what was incorporated
    r = await call('PUT', `/v1/knowledge/${id}`, { body: '## Resumen\nOtro' });
    assert.ok(r.body.entry.config.proposals.every((p) => p.applied > 0));
    const note = (await call('POST', '/v1/knowledge', { kind: 'note', title: 'n' })).body.entry;
    assert.equal((await call('POST', `/v1/knowledge/${note.id}/incorporate`, {})).status, 400);
  } finally { await s.close(); }
});

test('pedir un paper: va al agente de I+D (sin I+D, se dice), y el de los vacíos los lleva en el encargo', () => {
  const store = openStore(':memory:');
  const runs = [];
  const archive = new Archive({ store, registry: { run: (x) => { runs.push(x); return { ok: true }; } } });
  try {
    assert.match(archive.generate({ kind: 'paper', text: 'cómo medimos' }).error, /I\+D/);
    store.createOffice({ name: 'I+D', kind: 'research' });
    const dir = tmp();
    const out = setupDepartment({ store, archive, office: 'i-d', dir, bin: path.join(dir, 'no-claude') });
    assert.equal(out.ok, true);
    assert.equal(researchAgent(store)?.id, out.agent.id);
    assert.equal(archive.generate({ kind: 'paper', text: 'cómo medimos' }).ok, true);
    assert.equal(runs[0].target, out.agent.id);
    assert.match(runs[0].text, /paper sobre: cómo medimos/);
    assert.match(runs[0].text, /save_knowledge/);
    assert.match(archive.generate({ kind: 'paper', gaps: true }).error, /vacíos/);
    store.recordGap({ query: 'cómo se despliega a staging' });
    store.recordGap({ query: 'cómo se despliega a staging' });
    assert.equal(archive.generate({ kind: 'paper', gaps: true }).ok, true);
    assert.match(runs[1].text, /- cómo se despliega a staging \(×2\)/);
    // a department without a folder for its agent (a database in memory, no path) says so
    store.createOffice({ name: 'Redes', kind: 'marketing' });
    assert.match(setupDepartment({ store, archive, office: 'redes' }).error, /dónde trabaja/);
  } finally { store.close(); }
});

test('el tipo de un departamento queda en la base, y el archivo de ajustes lo lleva', () => {
  const file = path.join(tmp(), 'office.db');
  let store = openStore(file);
  store.createOffice({ name: 'Marketing', kind: 'marketing' });
  store.createOffice({ name: 'Pagos' });
  store.close();
  store = openStore(file);
  try {
    assert.deepEqual(store.listOffices().map((o) => [o.id, o.kind]), [['main', 'dev'], ['marketing', 'marketing'], ['pagos', 'dev']]);
    const raw = exportSettings(store);
    const other = openStore(':memory:');
    try {
      importSettings(other, raw);
      assert.equal(other.findOffice('Marketing')?.kind, 'marketing');
    } finally { other.close(); }
  } finally { store.close(); }
});

test('el recorrido: de la dirección a cada oficina que tomó la orden, con su título, hasta que termina o eliges otro piso', () => {
  const went = [], signs = [];
  let pending = null;
  const timer = { set: (f) => { pending = f; return 1; }, clear: () => { pending = null; } };
  const tour = createTour({ go: (id) => went.push(id), sign: (title) => signs.push(title), timer });
  const known = [{ id: 'main' }, { id: 'marketing' }, { id: 'i-d' }];
  assert.deepEqual(tourStops(['marketing', 'x', 'marketing', 'i-d'], known), ['marketing', 'i-d']);
  assert.equal(tour.start({ id: 'd1', text: 'Lanzamiento', ids: ['nada'] }, known), false, 'ninguna oficina que mostrar');
  // one office: there, and it stays
  assert.equal(tour.start({ id: 'd1', text: 'Lanzamiento', ids: ['marketing'] }, known), true);
  assert.deepEqual([went, signs, pending], [['marketing'], ['Lanzamiento'], null]);
  tour.end('otra');
  assert.equal(tour.current.title, 'Lanzamiento', 'otra directiva no la termina');
  tour.end('d1');
  assert.deepEqual([tour.current, signs.at(-1)], [null, null]);
  // several: one after the other, around again, until you go somewhere yourself
  tour.start({ id: 'd2', text: 'Campaña y paper', ids: ['marketing', 'i-d'] }, known);
  pending(); pending();
  assert.deepEqual(went.slice(1), ['marketing', 'i-d', 'marketing']);
  assert.equal(tour.current.at, 'marketing');
  tour.stop();
  assert.deepEqual([tour.current, pending, signs.at(-1)], [null, null, null]);
});
