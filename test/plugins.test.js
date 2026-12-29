// The persona plugins' host (server/plugins.js) with a plugin made here, in a temporary folder: finding it, a
// plugin of yours starting off, turning it on and off (its routes, MCP tools, skills, persona and duty words come
// and go with it), its departments (automatic or yours), its own state table, purge, a broken plugin listed with
// its error, and the game working the same without it. Nothing here depends on the plugins that come with the office.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../server/store.js';
import { t } from '../public/i18n.js';
import { startServer } from '../server/server.js';
import { PluginHost, readManifest, markSkill, skillMark, BUILTIN_DIR } from '../server/plugins.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-plug-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

/** A plugin folder: a persona for marketing, a route, an MCP tool, a skill, its texts and a table of its own. */
function makePlugin(root, id = 'hello', extra = {}) {
  const dir = path.join(root, id);
  const w = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  w('plugin.json', JSON.stringify({ id, version: '1.2.3', icon: '🎬', name: { en: 'Hello', es: 'Hola' }, description: { en: 'Says hello', es: 'Saluda' }, persona: { skill: 'hello-skill', look: { name: 'Ada', sex: 'f' } }, departments: { kinds: ['marketing'] }, duties: ['saludo de bienvenida'], ...extra }));
  w('locales/es.js', "export default { persona: { title: 'Saludadora', topic: 'Saludos' } };\n");
  w('locales/en.js', "export default { persona: { title: 'Greeter', topic: 'Greetings' } };\n");
  w('skills/hello-skill/SKILL.md', '---\nname: hello-skill\ndescription: Say hello.\n---\n\n# Hello\n');
  w('client/index.js', 'export default { activate() { return {}; } };\n');
  w('server/index.js', `
export default {
  setup(ctx) {
    ctx.db.exec('CREATE TABLE IF NOT EXISTS plugin_${id}_items (id INTEGER PRIMARY KEY, text TEXT)');
    return {
      async route({ method, path, body }) {
        if (method === 'GET' && path === '') return { json: { ok: true, n: ctx.state.get('n', 0), departments: ctx.departments().map((o) => o.id), title: ctx.t('persona.title') } };
        if (method === 'POST' && path === '/count') { ctx.state.set('n', ctx.state.get('n', 0) + 1); ctx.changed(); return { status: 201, json: { ok: true } }; }
        return null;
      },
      tools: [{ name: '${id}_say', description: 'Says hello', inputSchema: { type: 'object', properties: { who: { type: 'string' } } }, run: (a) => ({ text: 'hola ' + (a.who || '?') }) }],
      snapshot: () => ({ n: ctx.state.get('n', 0) }),
    };
  },
};
`);
  return dir;
}

test('el manifiesto: su id es el nombre de su carpeta; una skill instalada lleva la marca del plugin', () => {
  const root = tmp();
  makePlugin(root);
  assert.equal(readManifest(path.join(root, 'hello')).ok, true);
  fs.mkdirSync(path.join(root, 'otro'));
  fs.writeFileSync(path.join(root, 'otro', 'plugin.json'), JSON.stringify({ id: 'hello' }));
  assert.match(readManifest(path.join(root, 'otro')).error, /folder/);
  fs.writeFileSync(path.join(root, 'otro', 'plugin.json'), '{ no es json');
  assert.match(readManifest(path.join(root, 'otro')).error, /plugin\.json/);
  const marked = markSkill('---\nname: x\n---\n\n# X\n', 'hello');
  assert.match(marked, /^---\nname: x\n---\n\n<!-- dev-team-office plugin: hello -->\n/);
  assert.equal(skillMark('hello'), '<!-- dev-team-office plugin: hello -->');
  assert.ok(fs.existsSync(path.join(BUILTIN_DIR, 'youtube', 'plugin.json')), 'los que vienen con la oficina están en plugins/');
});

test('el anfitrión: uno tuyo empieza apagado; encendido trae su persona, sus skills, sus herramientas y sus palabras; apagado se lleva todo y sus datos quedan', async () => {
  const root = tmp();
  makePlugin(root);
  const store = openStore(':memory:');
  const host = new PluginHost({ store, dirs: [root] });
  try {
    const list = await host.start();
    assert.deepEqual(list.map((p) => [p.id, p.builtin, p.enabled, p.running, p.version, p.name, p.icon]), [['hello', false, false, false, '1.2.3', 'Hola', '🎬']]);
    assert.deepEqual([host.personas(), host.tools(), host.dutyWords('main')], [[], [], []], 'apagado: nada de él');
    // a marketing department with an agent: its folder gets the skill when the plugin is on
    store.createOffice({ name: 'Marketing', kind: 'marketing' });
    const folder = tmp();
    assert.ok(store.createAgent({ path: folder, harness: 'claude-code', office: 'marketing', bin: path.join(folder, 'no-claude') }).ok);
    assert.ok((await host.setEnabled('hello', true)).ok);
    const p = host.list()[0];
    assert.deepEqual([p.enabled, p.running, p.departments, p.chosen, p.kinds, p.skills, p.client], [true, true, ['marketing'], false, ['marketing'], ['hello-skill'], true]);
    assert.deepEqual([p.persona.id, p.persona.look.name, p.persona.look.title, p.persona.topic, p.persona.skill], ['plugin:hello', 'Ada', 'Saludadora', 'Saludos', 'hello-skill']);
    assert.equal(p.persona.look.icon, '🎬', 'el ícono del plugin es el de su personaje');
    assert.deepEqual(host.personas().map((x) => x.offices), [['marketing']]);
    const skill = path.join(folder, '.claude/skills/hello-skill/SKILL.md');
    assert.match(fs.readFileSync(skill, 'utf8'), /dev-team-office plugin: hello/);
    assert.deepEqual(host.dutyWords('marketing'), ['saludo de bienvenida']);
    assert.deepEqual(host.dutyWords('main'), []);
    assert.deepEqual(host.tools().map((x) => x.name), ['hello_say']);
    assert.deepEqual(await host.callTool('hello_say', { who: 'Ana' }), { ok: true, plugin: 'hello', text: 'hola Ana', data: null });
    assert.equal((await host.callTool('nada_say')).status, 404);
    // its own state: a table of its own, and its tables are listed (what purge drops)
    await host.route('hello', { method: 'POST', path: '/count', query: new URLSearchParams(), body: async () => ({}) });
    assert.equal((await host.route('hello', { method: 'GET', path: '', query: new URLSearchParams() })).json.n, 1);
    assert.deepEqual(host.tables('hello').sort(), ['plugin_hello_items', 'plugin_hello_state']);
    assert.deepEqual(host.list()[0].state, { n: 1 });
    // you pick its departments: the skill leaves the one it no longer works in
    assert.ok(host.setDepartments('hello', ['main']).ok);
    assert.equal(fs.existsSync(skill), false);
    assert.match(host.setDepartments('hello', ['nada']).error, /desconocido/);
    assert.ok(host.setDepartments('hello', null).ok, 'automático otra vez');
    assert.ok(fs.existsSync(skill));
    // its persona's name, yours
    assert.equal(host.setPersona('hello', { name: 'Adela', hack: 1 }).plugin.persona.look.name, 'Adela');
    assert.equal(host.setPersona('hello', { icon: '📺' }).plugin.persona.look.icon, '📺', 'su ícono se puede cambiar');
    assert.equal(host.state('hello').persona.hack, undefined);
    // a project's own skill with the same name is never touched
    fs.writeFileSync(skill, '# mine\n');
    // off: its routes answer 409, its tools and words are gone, the skill it did not write stays
    assert.ok((await host.setEnabled('hello', false)).ok);
    assert.equal((await host.route('hello', { method: 'GET', path: '' })).status, 409);
    assert.deepEqual([host.tools(), host.personas(), host.dutyWords('marketing')], [[], [], []]);
    assert.equal(fs.readFileSync(skill, 'utf8'), '# mine\n', 'no era suya: se queda');
    assert.deepEqual(host.tables('hello').sort(), ['plugin_hello_items', 'plugin_hello_state'], 'sus datos quedan para cuando vuelva');
    // purge: only when it is off; its tables go
    assert.ok((await host.setEnabled('hello', true)).ok);
    assert.equal(host.purge('hello').status, 409);
    assert.ok((await host.setEnabled('hello', false)).ok);
    assert.deepEqual(host.purge('hello').dropped.sort(), ['plugin_hello_items', 'plugin_hello_state']);
    assert.deepEqual(host.tables('hello'), []);
    assert.equal(host.purge('nada').status, 404);
  } finally { await host.stop(); store.close(); }
});

test('uno que no carga queda en la lista con su error y apagado; la oficina sigue', async () => {
  const root = tmp();
  makePlugin(root, 'roto');
  fs.writeFileSync(path.join(root, 'roto', 'server', 'index.js'), 'export default { setup() { throw new Error("se rompió"); } };\n');
  const store = openStore(':memory:');
  const host = new PluginHost({ store, dirs: [root] });
  try {
    await host.start();
    const out = await host.setEnabled('roto', true);
    assert.equal(out.ok, false);
    assert.match(out.error, /se rompió/);
    const p = host.list()[0];
    assert.deepEqual([p.enabled, p.running], [false, false]);
    assert.match(p.error, /se rompió/);
  } finally { await host.stop(); store.close(); }
});

test('en la oficina: sus rutas, ⚙ › Plugins por la API, sus herramientas por el MCP y su carpeta servida; el juego igual sin él', async () => {
  const root = tmp();
  makePlugin(root);
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, plugins: { dirs: [root] } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, type: r.headers.get('content-type'), body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() }));
  const mcpTools = async () => {
    const { createMcp } = await import('../server/mcp.js');
    const mcp = createMcp({ base: s.url, socket: null, cwd: tmp(), openStore: () => s.store, env: {} });
    return mcp;
  };
  try {
    assert.equal((await call('GET', '/v1/plugins/hello/api')).status, 409, 'apagado');
    let r = await call('PUT', '/v1/plugins/hello', { enabled: true });
    assert.equal(r.status, 200);
    assert.equal(r.body.plugin.running, true);
    r = await call('GET', '/v1/plugins/hello/api');
    assert.deepEqual([r.body.ok, r.body.n, r.body.title], [true, 0, 'Saludadora']);
    assert.equal((await call('GET', '/v1/plugins/hello/api/nada')).status, 404);
    assert.equal((await call('PUT', '/v1/plugins/nada', { enabled: true })).status, 404);
    // its browser part is served; its server code never
    r = await call('GET', '/plugins/hello/client/index.js');
    assert.equal(r.status, 200);
    assert.match(r.type, /javascript/);
    assert.equal((await call('GET', '/plugins/hello/server/index.js')).status, 404);
    assert.equal((await call('GET', '/plugins/hello/plugin.json')).status, 404);
    // its MCP tool, through the office
    let mcp = await mcpTools();
    let names = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.map((x) => x.name);
    assert.ok(names.includes('hello_say'));
    const said = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'hello_say', arguments: { who: 'Leo' } } })).result;
    assert.equal(said.content[0].text, 'hola Leo');
    // off: the office works the same (its state, a brief to the board)
    assert.equal((await call('PUT', '/v1/plugins/hello', { enabled: false })).status, 200);
    mcp = await mcpTools();
    names = (await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' })).result.tools.map((x) => x.name);
    assert.equal(names.includes('hello_say'), false);
    assert.equal((await call('GET', '/v1/state')).status, 200);
    assert.equal((await call('GET', '/v1/plugins')).body.plugins[0].running, false);
    assert.equal((await call('DELETE', '/v1/plugins/hello/data')).status, 200);
  } finally { await s.close(); }
});

test('al eliminar un departamento se desasocian los plugins y sus personajes que lo tenían, sin dejar ids muertos', async () => {
  const root = tmp();
  makePlugin(root);
  const store = openStore(':memory:');
  const host = new PluginHost({ store, dirs: [root] });
  try {
    store.createOffice({ name: 'Marketing', kind: 'marketing' });
    await host.start();
    assert.ok((await host.setEnabled('hello', true)).ok);
    assert.ok(host.setDepartments('hello', ['marketing', 'main']).ok);
    const agent = store.createAgent({ name: 'Otra', path: tmp(), harness: 'pi', bin: '/no/such/pi' }).agent;
    assert.ok(host.addPersona('hello', { name: 'Otra', agent: agent.id, departments: ['marketing', 'main'] }).ok);
    const out = store.deleteOffice('marketing');
    assert.ok(out.ok, out.error);
    assert.deepEqual(out.detached, [{ id: 'hello', personas: ['otra'] }]);
    assert.deepEqual(store.getPlugin('hello').departments, ['main']);
    assert.deepEqual(store.getPluginPersona('hello', 'otra').departments, ['main']);
    assert.deepEqual(host.list()[0].departments, ['main']);
    assert.deepEqual(host.list()[0].personas.find((x) => x.slug === 'otra').departments, ['main']);
  } finally { await host.stop(); store.close(); }
});

test('por la API: al eliminar un departamento avisa qué plugins se desasociaron', async () => {
  const root = tmp();
  makePlugin(root);
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, plugins: { dirs: [root] } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    assert.ok((await call('PUT', '/v1/plugins/hello', { enabled: true })).body.ok);
    // automatic: the plugin matched the marketing department by its kind
    const auto = s.store.createOffice({ name: 'Marketing', kind: 'marketing' });
    assert.ok(auto.ok, auto.error);
    let r = await call('DELETE', `/v1/offices/${auto.office.id}`);
    assert.ok(r.body.ok, r.body.error);
    assert.deepEqual(r.body.detached?.map((x) => x.name), ['Hola']);
    assert.match(r.body.notice, /Hola/);
    // explicit: it is removed from the stored list, and the warning names it
    const mk = s.store.createOffice({ name: 'Marketing 2', kind: 'marketing' });
    assert.ok((await call('PUT', '/v1/plugins/hello', { departments: [mk.office.id] })).body.ok);
    r = await call('DELETE', `/v1/offices/${mk.office.id}`);
    assert.ok(r.body.ok, r.body.error);
    assert.deepEqual(r.body.detached?.map((x) => x.id), ['hello']);
    assert.deepEqual(s.store.getPlugin('hello').departments, []);
    assert.deepEqual((await call('GET', '/v1/plugins')).body.plugins[0].departments, []);
  } finally { await s.close(); }
});

test('Desarrollo viene con la empresa: no se elimina y su tipo no cambia; los demás departamentos sí', () => {
  const store = openStore(':memory:');
  try {
    assert.equal(store.listOffices()[0].id, 'main');
    assert.equal(t('offices.main'), 'Desarrollo', 'su nombre si no le pones otro');
    assert.equal(store.deleteOffice('main').ok, false);
    assert.equal(store.updateOffice('main', { kind: 'research' }).ok, false);
    const mk = store.createOffice({ name: 'Marketing', kind: 'marketing' });
    assert.ok(mk.ok, mk.error);
    assert.equal(store.updateOffice('marketing', { kind: 'research' }).office.kind, 'research');
    assert.ok(store.deleteOffice('marketing').ok);
  } finally { store.close(); }
});

// ------------------------------------------------------------------------------------- one that changes with the office open

/** A host with one plugin turned on, whose persona's agent has a folder of her own. */
async function living({ builtin = false } = {}) {
  const root = tmp(), home = tmp(), dir = makePlugin(root), said = [];
  const store = openStore(':memory:');
  store.createAgent({ name: 'ada', path: home, harness: 'claude-code', office: 'main' });
  const host = new PluginHost({ store, dirs: [root], services: { say: (x) => said.push(x) }, log: () => {} });
  await host.start();
  const p = host.found.get('hello');
  p.builtin = builtin;
  await host.setEnabled('hello', true);
  host.setAgent('hello', store.listAgents()[0].id);
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  const look = async () => [...await host.look(), ...await host.look()]; // (it has to be still for two looks)
  const says = async () => (await host.callTool('hello_say', { who: 'Ana' })).text;
  return { host, dir, said, write, look, says, skill: path.join(home, '.claude/skills/hello-skill'), rev: () => host.persona('hello').rev, close: async () => { await host.stop(); store.close(); } };
}
const TOOL = (text) => `import { say } from './say.js';\nexport default { setup: () => ({ tools: [{ name: 'hello_say', run: () => ({ text: say() }) }] }) };\n// ${text}\n`;

test('un personaje que cambia se actualiza solo: su código (también lo que importa) se lee otra vez, y es otro para el juego', async () => {
  const x = await living({ builtin: true });
  try {
    assert.equal(await x.says(), 'hola Ana');
    const first = x.rev();
    assert.deepEqual(await x.look(), [], 'nada cambió');
    x.write('server/say.js', "export const say = () => 'uno';\n");
    x.write('server/index.js', TOOL('a'));
    assert.deepEqual(await x.host.look(), [], 'puede que todavía lo estén escribiendo');
    assert.deepEqual(await x.host.look(), ['hello']);
    assert.equal(await x.says(), 'uno');
    const second = x.rev();
    assert.notEqual(second, first);
    x.write('server/say.js', "export const say = () => 'dos';\n");
    await x.look();
    assert.equal(await x.says(), 'dos', 'un módulo importado por otro también es el nuevo');
    // broken: the one there was goes on
    x.write('server/index.js', 'esto no es código (');
    assert.deepEqual(await x.look(), []);
    assert.equal(await x.says(), 'dos');
    x.write('server/index.js', "export default { setup() { throw new Error('no arranca'); } };\n");
    assert.deepEqual(await x.look(), []);
    assert.equal(await x.says(), 'dos');
    assert.match(x.said.at(-1), /no arranca/);
    x.write('plugin.json', '{ a medias');
    assert.deepEqual(await x.look(), []);
    assert.equal(x.host.persona('hello').look.name, 'Ada');
    // the browser's files, at an address of each revision; and never its server code
    assert.ok(x.host.file('hello', `@${x.host.list()[0].rev}/client/index.js`));
    assert.equal(x.host.file('hello', '@x/server/index.js'), null);
    assert.equal(x.host.file('hello', '@x/client/../server/index.js'), null);
  } finally { await x.close(); }
});

test('el código nuevo de un plugin tuyo espera a que lo apagues y lo enciendas; lo que es sólo datos, no', async () => {
  const x = await living();
  try {
    x.write('server/say.js', "export const say = () => 'nuevo';\n");
    x.write('server/index.js', TOOL('a'));
    assert.deepEqual(await x.look(), []);
    assert.equal(await x.says(), 'hola Ana', 'la oficina no corre código que nadie aceptó');
    assert.match(x.said.at(-1), /apágalo y enciéndelo/);
    await x.host.setEnabled('hello', false);
    assert.equal((await x.host.setEnabled('hello', true)).ok, true);
    assert.equal(await x.says(), 'nuevo');
    const m = JSON.parse(fs.readFileSync(path.join(x.dir, 'plugin.json'), 'utf8'));
    x.write('plugin.json', JSON.stringify({ ...m, persona: { ...m.persona, look: { name: 'Eva', sex: 'f' } } }));
    assert.deepEqual(await x.look(), ['hello']);
    assert.equal(x.host.persona('hello').look.name, 'Eva');
  } finally { await x.close(); }
});

test('lo que le cambian a un personaje es del usuario: pasa a su versión, aunque se borre la carpeta del agente, se apague o se actualice el plugin', async () => {
  const x = await living({ builtin: true });
  const file = path.join(x.skill, 'SKILL.md'), read = () => fs.readFileSync(file, 'utf8');
  try {
    const first = x.rev(), original = read();
    fs.appendFileSync(file, '\n## Search\nBusca videos.\n');
    fs.mkdirSync(path.join(x.skill, 'test'));
    fs.writeFileSync(path.join(x.skill, 'test/icon.png'), Buffer.from([0x89, 0x50, 0xff, 0x00]));
    assert.deepEqual(await x.host.look(), [], 'puede que todavía lo estén escribiendo');
    assert.deepEqual(await x.host.look(), ['hello']);
    assert.notEqual(x.rev(), first, 'el juego se entera');
    assert.deepEqual(x.host.mineOf('hello').skills, [{ name: 'hello-skill', news: false }]);
    // the plugin brings another version: yours stays, and you are told
    x.write('skills/hello-skill/SKILL.md', '---\nname: hello-skill\ndescription: Say hello.\n---\n\n# Hello 2\n');
    await x.look();
    assert.match(read(), /## Search/);
    assert.deepEqual(x.host.mineOf('hello').skills, [{ name: 'hello-skill', news: true }]);
    // what is in the agent's folder is only a result
    await x.host.setEnabled('hello', false);
    assert.ok(!fs.existsSync(x.skill));
    await x.host.setEnabled('hello', true);
    assert.match(read(), /## Search/);
    assert.deepEqual([...fs.readFileSync(path.join(x.skill, 'test/icon.png'))], [0x89, 0x50, 0xff, 0x00], 'con todos sus archivos');
    assert.equal(read().split('dev-team-office plugin: hello').length, 2, 'con su marca, una vez');
    // back to the original, and yours again
    assert.equal(x.host.setMine('hello', '', { original: true }).ok, true);
    assert.match(read(), /# Hello 2/);
    assert.doesNotMatch(read(), /## Search/);
    x.host.setMine('hello', '', { undo: true });
    assert.match(read(), /## Search/);
    assert.ok(original);
  } finally { await x.close(); }
});

test('«a mi manera»: lo que quieres de un personaje va sobre lo que trae, sigue ahí cuando se actualiza, y se deshace', async () => {
  const x = await living({ builtin: true });
  const file = path.join(x.skill, 'SKILL.md'), read = () => fs.readFileSync(file, 'utf8');
  try {
    const original = read();
    assert.equal(x.host.setMine('hello', '', { instructions: 'Trátame de tú.' }).ok, true);
    assert.match(read(), /Trátame de tú\./);
    x.write('skills/hello-skill/SKILL.md', '---\nname: hello-skill\ndescription: Say hello.\n---\n\n# Hello 2\n');
    await x.look();
    assert.match(read(), /# Hello 2[\s\S]*Trátame de tú\./, 'lo nuevo del plugin y lo tuyo, juntos');
    assert.deepEqual(x.host.mineOf('hello').skills, []);
    // her agent changes it there: it is the same thing
    fs.writeFileSync(file, read().replace('Trátame de tú.', 'Trátame de usted.'));
    await x.look();
    assert.deepEqual([x.host.mineOf('hello').instructions, x.host.mineOf('hello').skills], ['Trátame de usted.', []]);
    x.host.setMine('hello', '', { undo: true });
    assert.equal(x.host.mineOf('hello').instructions, 'Trátame de tú.');
    x.host.setMine('hello', '', { undo: true });
    assert.doesNotMatch(read(), /Trátame/);
    assert.equal(x.host.setMine('hello', '', { undo: true }).status, 409);
    assert.equal(x.host.setMine('hello', '', {}).status, 400);
    assert.equal(x.host.setMine('hello', '', { instructions: 'x'.repeat(2001) }).status, 400);
    assert.equal(x.host.setMine('hello', 'nadie', { instructions: 'x' }).status, 404);
    assert.ok(original);
  } finally { await x.close(); }
});

test('un cambio que no cabe en tu versión se queda donde está: no se pierde ni se pisa', async () => {
  const x = await living({ builtin: true });
  try {
    fs.writeFileSync(path.join(x.skill, 'grande.txt'), 'x'.repeat(600 * 1024));
    await x.look();
    assert.equal(x.host.syncSkills('hello').find((s) => s.skill)?.action, 'kept');
    await x.host.setEnabled('hello', false);
    assert.ok(fs.existsSync(path.join(x.skill, 'grande.txt')));
  } finally { await x.close(); }
});

test('lo tuyo se guarda en cualquier almacén que cumpla el puerto, no en uno en particular', async () => {
  const { memoryRepository } = await import('../server/domain/repository.js');
  const root = tmp(), store = openStore(':memory:'), own = memoryRepository();
  makePlugin(root);
  const host = new PluginHost({ store, dirs: [root], services: { own }, log: () => {} });
  try {
    await host.start();
    assert.equal(host.setMine('hello', '', { instructions: 'Breve.' }).ok, true);
    assert.equal(own.get('hello').instructions, 'Breve.');
    assert.deepEqual(store.records('own').all(), []);
  } finally { await host.stop(); store.close(); }
});
