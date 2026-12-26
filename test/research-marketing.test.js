// The departments that are not software (server/departments.js): R&D writes papers whose proposals are
// incorporated into the instructions, and marketing publishes and has a graphic designer (two plugins:
// plugins/graphic-design and plugins/social-media, each with its own tool). What each one comes with when it is
// created, what your orders send it, and the tour the game makes from the map room to the offices.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { Archive, researchAgent } from '../server/archive.js';
import { dutyKinds, kitOf, saysDuty, setupDepartment, refreshDepartments, DEPT_KINDS, OLD_TOOLS_MARK } from '../server/departments.js';
import { BUFFER_MCP } from '../plugins/social-media/client/tool.js';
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
  assert.deepEqual(kinds('Necesito un post para redes sociales y un artículo sobre IA'), ['marketing'], 'un artículo sin playlist no es de nadie');
  assert.deepEqual(kinds('Un artículo con la playlist de YouTube del curso de IA'), [], 'lo de YouTube lo trae su plugin (plugins/youtube), no el núcleo');
  const yt = JSON.parse(fs.readFileSync(new URL('../plugins/youtube/plugin.json', import.meta.url), 'utf8')).duties;
  assert.equal(saysDuty('Un artículo con la playlist de YouTube del curso de IA', yt), true, 'las palabras del plugin sí lo reconocen');
  assert.equal(saysDuty('Agrega un endpoint POST /users', yt), false);
  for (const code of ['Agrega un endpoint POST /users', 'publica el paquete en npm', 'investiga por qué falla el login', 'Haz el build de la imagen de Docker']) assert.deepEqual(kinds(code), [], code);
  assert.deepEqual(DEPT_KINDS, ['dev', 'research', 'marketing']);
});

test('lo que trae cada tipo: marketing no trae skills ni expertos propios (son plugins); I+D, su paper', () => {
  const mk = kitOf('marketing');
  assert.deepEqual(mk.skills, [], 'la diseñadora y el community manager vienen con sus plugins');
  assert.deepEqual(mk.experts, []);
  assert.deepEqual(mk.connectors, [], 'los conectores salen de la herramienta de cada plugin');
  assert.doesNotMatch(mk.instructions, /Buffer|Antigravity|TOOLS\.md/);
  const rd = kitOf('research');
  assert.deepEqual(rd.skills.map((s) => s.name), ['paper'], 'la de YouTube viene con su plugin');
  assert.deepEqual(rd.experts.map((x) => x.look.name), ['Elena'], 'su investigadora de papers');
  assert.match(rd.skills[0].body, /proposals/);
  assert.deepEqual(rd.connectors, []);
  assert.deepEqual(kitOf('dev'), { instructions: '', titles: {}, skills: [], connectors: [], experts: [] });
  assert.deepEqual(kitOf('otro').skills, [], 'un tipo desconocido es software');
});

test('las skills de los plugins de marketing no nombran ninguna herramienta: leen tools/<plugin>.md', () => {
  for (const [id, skill] of [['graphic-design', 'graphic-design'], ['social-media', 'social-media']]) {
    const body = fs.readFileSync(new URL(`../plugins/${id}/skills/${skill}/SKILL.md`, import.meta.url), 'utf8');
    assert.match(body, new RegExp(`tools/${id}\\.md`), `${id}: el con qué está en tools/${id}.md`);
    assert.doesNotMatch(body, /agy|Antigravity|Buffer|addToQueue|Nano Banana|TOOLS\.md/, `${id} no queda atada a una herramienta`);
    assert.ok(parseSkillActions(body).length >= 2, `${id}: su tabla de acciones`);
  }
  assert.match(fs.readFileSync(new URL('../plugins/graphic-design/skills/graphic-design/SKILL.md', import.meta.url), 'utf8'), /never fake an image/, 'si la herramienta no puede, se dice');
  const graphicBody = fs.readFileSync(new URL('../plugins/graphic-design/skills/graphic-design/SKILL.md', import.meta.url), 'utf8');
  assert.match(graphicBody, /invitation to discover the subject/i, 'una imagen invita a conocer, no es un resumen vago');
  assert.match(graphicBody, /call to action inviting the reader to read the article/i, 'con llamada a leer el artículo');
  const socialBody = fs.readFileSync(new URL('../plugins/social-media/skills/social-media/SKILL.md', import.meta.url), 'utf8');
  assert.match(socialBody, /goes to the queue/, 'por defecto a la cola');
  assert.match(socialBody, /organic prose/i, 'redacción orgánica, no transcripción');
  assert.match(socialBody, /Never put timestamps/i, 'sin marcas de tiempo en el post');
  const ytSkill = fs.readFileSync(new URL('../plugins/youtube/skills/youtube-research/SKILL.md', import.meta.url), 'utf8');
  assert.match(ytSkill, /never put timestamps in the body/i, 'los artículos no llevan marcas de tiempo');
  assert.match(ytSkill, /organic post ready to publish/i, 'para redes, texto orgánico');
});

test('crear un departamento de marketing: su carpeta y su agente; sus plugins le ponen sus skills y la herramienta que elijas', async () => {
  const s = await server();
  const call = caller(s);
  const dir = tmp();
  try {
    let r = await call('POST', '/v1/offices', { name: 'Marketing', kind: 'marketing', path: dir, bin: path.join(dir, 'no-claude') });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.office.kind, 'marketing');
    assert.equal(r.body.setup.agent.path, dir);
    assert.equal(r.body.setup.agent.office, 'marketing');
    assert.ok(fs.existsSync(path.join(dir, 'README.md')));
    // the plugins (on by default) put their skills and their tools/<id>.md in the folder
    assert.ok(fs.existsSync(path.join(dir, '.claude/skills/graphic-design/SKILL.md')));
    assert.ok(fs.existsSync(path.join(dir, '.claude/skills/social-media/SKILL.md')));
    assert.match(fs.readFileSync(path.join(dir, 'tools/social-media.md'), 'utf8'), /Not configured/, 'sin herramienta todavía');
    assert.ok(!fs.existsSync(path.join(dir, '.mcp.json')));
    assert.ok(!fs.existsSync(path.join(dir, 'TOOLS.md')), 'ya no hay un TOOLS.md de la oficina');
    // Buffer chosen on the community manager's page: its MCP server and its permission in the folder
    r = await call('PUT', '/v1/plugins/social-media/api', { tool: 'buffer' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.tool.preset, 'buffer');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8')).mcpServers.buffer, { type: 'http', url: BUFFER_MCP });
    assert.ok(JSON.parse(fs.readFileSync(path.join(dir, '.claude/settings.json'), 'utf8')).permissions.allow.includes('mcp__buffer'));
    assert.match(fs.readFileSync(path.join(dir, 'tools/social-media.md'), 'utf8'), /Buffer/);
    // a tool that is not one is refused, in words
    r = await call('PUT', '/v1/plugins/graphic-design/api', { tool: { via: 'cli', name: '' } });
    assert.equal(r.status, 400);
    assert.equal(typeof r.body.error, 'string');
    // her prompt gallery: kept by name, in her folder's tools file for her to start from, and removed
    r = await call('PUT', '/v1/plugins/graphic-design/api/prompts', { name: 'Infografía artículo técnico', text: 'Isometric editorial infographic. Title: "[TITLE]"' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.prompts.map((p) => p.id), ['infografia-articulo-tecnico']);
    assert.match(fs.readFileSync(path.join(dir, 'tools/graphic-design.md'), 'utf8'), /## When you deliver[\s\S]*exact prompt[\s\S]*## Prompt gallery[\s\S]*«Infografía artículo técnico»[\s\S]*Title: "\[TITLE\]"/);
    assert.equal((await call('PUT', '/v1/plugins/graphic-design/api/prompts', { name: 'infografia articulo tecnico', text: 'x' })).status, 409, 'el mismo nombre');
    assert.equal((await call('PUT', '/v1/plugins/graphic-design/api/prompts', { name: 'Vacío', text: '  ' })).status, 400);
    r = await call('PUT', '/v1/plugins/graphic-design/api/prompts', { id: 'infografia-articulo-tecnico', name: 'Infografía artículo técnico', text: 'Otra versión' });
    assert.deepEqual(r.body.prompts.map((p) => p.text), ['Otra versión']);
    assert.equal((await call('DELETE', '/v1/plugins/graphic-design/api/prompts/infografia-articulo-tecnico')).status, 200);
    assert.deepEqual((await call('GET', '/v1/plugins/graphic-design/api/prompts')).body.prompts, []);
    assert.doesNotMatch(fs.readFileSync(path.join(dir, 'tools/graphic-design.md'), 'utf8'), /Prompt gallery/);
    // a work's source: its id alone is understood; anything else is said, never ignored
    r = await call('POST', '/v1/works', { plugin: 'graphic-design', action: 'post', source: 'w-nope' });
    assert.match(r.body.error || '', /w-nope/, 'el id se usa como la fuente');
    assert.equal((await call('POST', '/v1/works', { plugin: 'graphic-design', action: 'post', source: 5 })).status, 400);
    // the personas are the plugins': no expert rows of the office
    assert.deepEqual(s.store.listExperts().map((x) => x.skill), []);
    const personas = s.plugins.personas().filter((p) => p.offices.includes('marketing')).map((p) => p.look.name).sort();
    assert.deepEqual(personas, ['Tomás', 'Valentina']);
    assert.equal(s.store.getAppearance('marketing').frontend.title, 'Redactor(a)');
    // off: its skill and its tools/<id>.md leave the folder; the MCP server stays (it may be yours too)
    assert.equal((await call('PUT', '/v1/plugins/social-media', { enabled: false })).status, 200);
    assert.ok(!fs.existsSync(path.join(dir, '.claude/skills/social-media')));
    assert.ok(!fs.existsSync(path.join(dir, 'tools/social-media.md')));
    assert.ok(fs.existsSync(path.join(dir, 'tools/graphic-design.md')), 'la otra sigue');
    // set up again (the kind changes back and forth): nothing is duplicated or stepped on
    s.store.updateOffice('marketing', { instructions: 'Las mías' });
    await call('PUT', '/v1/offices/marketing', { kind: 'dev' });
    r = await call('PUT', '/v1/offices/marketing', { kind: 'marketing' });
    assert.equal(r.status, 200);
    assert.equal(s.store.listAgents().filter((a) => a.office === 'marketing').length, 1);
    assert.equal(s.store.getOffice('marketing').instructions, 'Las mías', 'las indicaciones que ya tenía se quedan');
    // an unknown kind is refused
    assert.equal((await call('POST', '/v1/offices', { name: 'X', kind: 'ventas' })).status, 400);
  } finally { await s.close(); }
});

test('el TOOLS.md que escribía la oficina se va (ahora cada plugin escribe el suyo); uno tuyo, sin la marca, se queda', () => {
  const store = openStore(':memory:');
  const [mk, mine] = [tmp(), tmp()];
  try {
    store.createOffice({ name: 'Marketing', kind: 'marketing' });
    store.createOffice({ name: 'Otra', kind: 'marketing' });
    store.createAgent({ path: mk, harness: 'claude-code', name: 'mk', office: 'marketing', bin: path.join(mk, 'no') });
    store.createAgent({ path: mine, harness: 'claude-code', name: 'otra', office: 'otra', bin: path.join(mine, 'no') });
    fs.writeFileSync(path.join(mk, 'TOOLS.md'), `${OLD_TOOLS_MARK}\n# Tools\n`);
    fs.writeFileSync(path.join(mine, 'TOOLS.md'), '# Mis herramientas\n');
    const out = refreshDepartments({ store, archive: new Archive({ store }) });
    assert.deepEqual(out.removed, [path.join(mk, 'TOOLS.md')]);
    assert.ok(!fs.existsSync(path.join(mk, 'TOOLS.md')));
    assert.ok(fs.existsSync(path.join(mine, 'TOOLS.md')), 'el tuyo no se toca');
  } finally { store.close(); }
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
