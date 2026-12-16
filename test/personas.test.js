// One plugin, several personas (server/plugins.js): what makes a persona is her agent (never another persona's of the
// same plugin). Her work goes to it, and it uses the MCP connections it already has (its own accounts): the office
// keeps no credentials. Her settings are hers only if she needs them (her networks; a tool of her own, or the
// plugin's). Two community managers, two agents: her tools file, her channels and her publishing are hers.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { openStore } from '../server/store.js';
import { PluginHost, BUILTIN_DIR } from '../server/plugins.js';
import { startServer } from '../server/server.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-personas-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

/** Development with marketing's folder: one Claude Code and one OpenCode in it, and another OpenCode elsewhere. */
async function company() {
  const root = tmp();
  const store = openStore(path.join(root, 'office.db'));
  const dept = path.join(root, 'departments', 'marketing');
  const other = path.join(root, 'departments', 'marketing-2');
  for (const d of [dept, other]) fs.mkdirSync(d, { recursive: true });
  for (const [p, harness] of [[dept, 'claude-code'], [dept, 'opencode'], [other, 'opencode']]) assert.ok(store.createAgent({ path: p, harness, office: 'main', bin: path.join(p, 'no-bin') }).ok);
  const agent = (p, harness) => store.listAgents().find((a) => a.path === p && a.harness === harness).id;
  const runs = [];
  const registry = { run: (x) => { runs.push(x); return { ok: true, task: { id: `t${runs.length}` } }; } };
  const hub = Object.assign(new EventEmitter(), { tasks: new Map() });
  const host = new PluginHost({ store, dirs: [BUILTIN_DIR], dataDir: path.join(root, 'plugin-data'), services: { registry, hub } });
  await host.start();
  for (const id of ['graphic-design', 'social-media', 'youtube']) assert.ok(host.setDepartments(id, ['main']).ok);
  const api = (method, sub, body, persona) => host.route('social-media', { method, path: sub, query: new URLSearchParams(persona ? { persona } : {}), body: async () => body || {} });
  return { root, store, dept, other, runs, host, api, claude: agent(dept, 'claude-code'), open: agent(dept, 'opencode'), open2: agent(other, 'opencode') };
}

test('otro personaje del mismo plugin: su nombre, su propio agente (nunca el de otro de sus personajes) y su archivo de herramienta', async () => {
  const c = await company();
  try {
    const { host } = c;
    assert.equal(host.workerOf('social-media', 'main').agent.id, c.claude, 'el suyo: el Claude Code de la carpeta del departamento');
    assert.equal(host.addPersona('social-media', { name: 'Clara' }).status, 400, 'sin agente no hay personaje');
    let r = host.addPersona('social-media', { name: 'Clara', agent: c.claude });
    assert.equal(r.status, 409);
    assert.match(r.error, /ya hace el trabajo de Tomás/);
    r = host.addPersona('social-media', { name: 'Clara Ñandú', agent: c.open, look: { hair: '#222222', nope: 1 } });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual([r.persona.slug, r.persona.name, r.persona.agent, r.persona.worker], ['clara-nandu', 'Clara Ñandú', c.open, c.open]);
    assert.equal(r.persona.look.hair, '#222222');
    assert.equal(r.persona.look.nope, undefined);
    assert.equal(host.addPersona('social-media', { name: 'Clara Ñandú', agent: c.open2 }).status, 409, 'el mismo nombre, el mismo slug');
    assert.equal(host.addPersona('social-media', { name: 'X', slug: 'Mal Slug', agent: c.open2 }).status, 400);
    assert.equal(host.setAgent('social-media', c.open).status, 409, 'el propio tampoco puede tomar el de Clara');

    assert.deepEqual(host.personasOf('social-media').map((x) => x.id), ['plugin:social-media', 'plugin:social-media:clara-nandu']);
    assert.deepEqual(host.workers('social-media').map((a) => a.id).sort(), [c.claude, c.open].sort());
    assert.deepEqual(host.list().find((p) => p.id === 'social-media').workers, [c.claude], 'los del propio; los de las demás, en personas');
    assert.deepEqual(host.nextFor('article').filter((x) => x.plugin === 'social-media').map((x) => `${x.name}:${x.persona}`), ['Tomás:', 'Clara Ñandú:clara-nandu']);

    // she uses the plugin's tool through her own agent (its Buffer, its account)…
    assert.equal((await c.api('PUT', '', { tool: 'buffer-claude' })).json.ok, true);
    r = await c.api('GET', '', null, 'clara-nandu');
    assert.deepEqual([r.json.tool.preset, r.json.inherited], ['buffer-claude', true]);
    assert.match(fs.readFileSync(path.join(c.dept, 'tools/social-media.clara-nandu.md'), 'utf8'), /claude_ai_Buffer/);
    // …or one of her own, when her agent's MCP server has another name (an OpenCode with its "buffer")
    r = await c.api('PUT', '', { tool: { via: 'mcp', name: 'buffer', server: 'buffer', tool: 'list_channels, create_post' } }, 'clara-nandu');
    assert.equal(r.json.ok, true, r.json.error);
    assert.equal(r.json.inherited, false);
    assert.equal((await c.api('GET', '', null, 'nadie')).status, 404);
    const mine = fs.readFileSync(path.join(c.dept, 'tools/social-media.md'), 'utf8');
    const hers = fs.readFileSync(path.join(c.dept, 'tools/social-media.clara-nandu.md'), 'utf8');
    assert.match(mine, /claude_ai_Buffer/);
    assert.match(hers, /`mcp__buffer__<tool>`/);
    assert.doesNotMatch(hers, /claude_ai_Buffer/);
    assert.equal(fs.existsSync(path.join(c.dept, 'opencode.json')), false, 'nada que instalar: es el suyo');
    // "off": none at all; null: the plugin's again
    assert.equal((await c.api('PUT', '', { tool: 'off' }, 'clara-nandu')).json.tool, null);
    assert.equal((await c.api('PUT', '', { tool: null }, 'clara-nandu')).json.inherited, true);
    assert.equal((await c.api('PUT', '', { tool: { via: 'mcp', name: 'buffer', server: 'buffer' } }, 'clara-nandu')).json.ok, true);
    assert.ok(fs.existsSync(path.join(c.dept, '.claude/skills/social-media/SKILL.md')));
    assert.ok(fs.existsSync(path.join(c.dept, '.agents/skills/social-media/SKILL.md')));

    // her brief says which file is hers, and goes to her agent
    const post = host.brief('social-media', { action: 'draft', text: 'el lanzamiento', persona: 'clara-nandu' });
    assert.equal(post.ok, true, post.error);
    assert.equal(c.runs.at(-1).target, c.open);
    assert.match(c.runs.at(-1).text, /con las conexiones MCP que ya tienes\): \/\S+\/tools\/social-media\.clara-nandu\.md, no tools\/social-media\.md/);
    assert.deepEqual([post.work.persona, post.work.who], ['clara-nandu', 'Clara Ñandú']);
    assert.deepEqual(host.works.list({ plugin: 'social-media', persona: 'clara-nandu' }).map((w) => w.id), [post.work.id]);
    assert.deepEqual(host.works.list({ plugin: 'social-media', persona: '' }), []);
    assert.equal(host.brief('social-media', { action: 'draft', text: 'x', persona: 'nadie' }).status, 404);

    // she moves to another folder: her file follows her; removed, it goes, and his stays
    assert.equal(host.updatePersona('social-media', 'clara-nandu', { agent: c.open2 }).ok, true);
    assert.equal(fs.existsSync(path.join(c.dept, 'tools/social-media.clara-nandu.md')), false);
    assert.ok(fs.existsSync(path.join(c.other, 'tools/social-media.clara-nandu.md')));
    assert.equal(fs.existsSync(path.join(c.dept, '.agents/skills/social-media')), false, 'nadie de esa carpeta la necesita ya');
    assert.equal(host.removePersona('social-media', 'clara-nandu').ok, true);
    assert.equal(fs.existsSync(path.join(c.other, 'tools/social-media.clara-nandu.md')), false);
    assert.ok(fs.existsSync(path.join(c.dept, 'tools/social-media.md')));
    assert.equal(host.removePersona('social-media', '').status, 400, 'el propio no se borra');
  } finally { await c.host.stop(); c.store.close(); }
});

test('sus redes son las de su agente: las lee él (con su Buffer y su cuenta), se guardan aparte, y publica sólo en las suyas', async () => {
  const c = await company();
  try {
    const { host } = c;
    assert.equal(host.addPersona('social-media', { name: 'Clara', agent: c.open }).ok, true);
    assert.equal((await c.api('PUT', '', { tool: 'buffer-claude' })).json.ok, true);
    assert.equal((await c.api('PUT', '', { tool: { via: 'mcp', name: 'buffer', server: 'buffer' } }, 'clara')).json.ok, true);

    // each agent reads its own networks; the office passes no credentials, only the work
    let r = await c.api('POST', '/channels', { persona: 'clara' });
    assert.equal(r.status, 202, r.json.error);
    assert.deepEqual([c.runs.at(-1).target, c.runs.at(-1).env], [c.open, undefined]);
    const hers = r.json.work.id;
    r = await c.api('POST', '/channels');
    assert.equal(c.runs.at(-1).target, c.claude);
    const his = r.json.work.id;
    host.works.deliver(hers, { data: { channels: [{ id: 'ch-b', service: 'instagram', name: 'clara.dev' }] } });
    host.works.deliver(his, { data: { channels: [{ id: 'ch-a', service: 'linkedin', name: 'Tomás' }] } });
    assert.deepEqual((await c.api('GET', '/channels', null, 'clara')).json.list.map((x) => x.id), ['ch-b']);
    assert.deepEqual((await c.api('GET', '/channels')).json.list.map((x) => x.id), ['ch-a']);

    // his post, published by her (her agent, her account): only her channels
    const post = host.brief('social-media', { action: 'draft', text: 'el lanzamiento' });
    host.works.deliver(post.work.id, { text: '## Instagram\n¡Lanzamos!' });
    assert.match((await c.api('POST', `/posts/${post.work.id}/publish`, { channels: ['ch-b'] })).json.error, /no conozco el canal ch-b/, 'con la suya no: no es de él');
    r = await c.api('POST', `/posts/${post.work.id}/publish`, { channels: ['ch-b'], persona: 'clara' });
    assert.equal(r.status, 202, r.json.error);
    assert.deepEqual([r.json.work.persona, c.runs.at(-1).target], ['clara', c.open]);
    assert.match(c.runs.at(-1).text, /instagram «clara\.dev» \(id ch-b\)/);

    // removed: her settings go with her
    assert.equal(host.removePersona('social-media', 'clara').ok, true);
    assert.equal(c.store.db.prepare("SELECT count(*) AS n FROM plugin_social_media_state WHERE key LIKE '%@clara'").get().n, 0);
    assert.equal(fs.existsSync(path.join(c.root, 'plugin-data/social-media/secrets.json')), false, 'la oficina no guarda credenciales');
  } finally { await c.host.stop(); c.store.close(); }
});

test('por la API: el trabajo de cada personaje lo hace su agente, en su carpeta', async () => {
  const root = tmp();
  const dept = path.join(root, 'departments', 'marketing');
  const other = path.join(root, 'departments', 'marketing-2');
  for (const d of [dept, other]) fs.mkdirSync(d, { recursive: true });
  // a fake Claude Code: delivers the folder it ran in
  const bin = path.join(root, 'fake-agent.mjs');
  fs.writeFileSync(bin, `#!/usr/bin/env node
const prompt = process.argv.slice(2).join(' ');
const work = prompt.match(/work: "(w-[\\w-]+)"/)?.[1];
await fetch(process.env.DEV_TEAM_OFFICE_URL + '/v1/works/' + work + '/deliver', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: process.cwd() }) });
console.log(JSON.stringify({ type: 'result', result: 'entregado' }));
`);
  fs.chmodSync(bin, 0o755);
  const s = await startServer({ port: 0, socket: null, db: path.join(root, 'office.db'), weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const until = async (id) => { for (let i = 0; i < 100; i++) { const w = (await call('GET', `/v1/works/${id}`)).body.work; if (w.status !== 'working') return w; await new Promise((ok) => setTimeout(ok, 50)); } return null; };
  try {
    assert.equal((await call('PUT', '/v1/plugins/social-media', { departments: ['main'] })).status, 200);
    assert.equal((await call('POST', '/v1/agents', { path: dept, harness: 'claude-code', office: 'main', bin })).status, 201);
    assert.equal((await call('POST', '/v1/agents', { path: other, harness: 'claude-code', office: 'main', bin })).status, 201);
    const second = (await call('GET', '/v1/agents')).body.agents.find((a) => a.path === other).id;
    let r = await call('POST', '/v1/plugins/social-media/personas', { name: 'Clara', agent: second });
    assert.equal(r.status, 201, r.body.error);
    assert.deepEqual((await call('GET', '/v1/plugins/social-media/personas')).body.personas.map((x) => `${x.slug}:${x.worker}`), [`:${(await call('GET', '/v1/agents')).body.agents.find((a) => a.path === dept).id}`, `clara:${second}`]);
    assert.equal((await call('PUT', '/v1/plugins/social-media/personas/-', { name: 'x' })).status, 400);
    assert.equal((await call('GET', '/v1/plugins/social-media/personas/clara/secrets')).status, 404, 'no hay credenciales que guardar');

    const hers = await call('POST', '/v1/works', { plugin: 'social-media', persona: 'clara', action: 'draft', text: 'el lanzamiento' });
    assert.equal(hers.status, 201, hers.body.error);
    const his = await call('POST', '/v1/works', { plugin: 'social-media', action: 'draft', text: 'el lanzamiento' });
    assert.deepEqual([(await until(hers.body.work.id)).text, (await until(his.body.work.id)).text], [other, dept]);
    assert.deepEqual((await call('GET', '/v1/works?plugin=social-media&persona=clara')).body.works.map((w) => w.who), ['Clara']);
    assert.equal((await call('DELETE', '/v1/plugins/social-media/personas/clara')).status, 200);
  } finally { await s.close(); }
});

test('en el juego: cada personaje en su escritorio, con su aspecto, y su diálogo es el suyo', async () => {
  const { personasFor, pluginOf, slugOf, allPersonas } = await import('../public/plugins.js');
  const c = await company();
  try {
    assert.equal(c.host.addPersona('social-media', { name: 'Clara', agent: c.open }).ok, true);
    const x = c.host.list().find((p) => p.id === 'social-media');
    const clara = x.others.find((o) => o.slug === 'clara');
    assert.equal(clara.id, 'plugin:social-media:clara');
    assert.deepEqual(clara.offices, x.departments);
    assert.equal(clara.look.name, 'Clara');
    assert.notDeepEqual([clara.look.shirt, clara.look.hair, clara.look.skin], [x.persona.look.shirt, x.persona.look.hair, x.persona.look.skin], 'otra persona, otro aspecto');
    assert.deepEqual(c.host.persona('social-media', 'clara').look, clara.look, 'siempre el mismo');
    const list = [{ ...x, running: true }];
    assert.deepEqual(personasFor(list, x.departments[0]).map((p) => p.id), ['plugin:social-media', 'plugin:social-media:clara']);
    assert.deepEqual(personasFor(list, 'otro'), []);
    assert.equal(allPersonas(list).length, 2);
    assert.deepEqual([pluginOf(clara.id), slugOf(clara.id), slugOf('plugin:social-media')], ['social-media', 'clara', '']);
  } finally { await c.host.stop(); c.store.close(); }
});

test('al lanzar su agente, la oficina le da los permisos de las herramientas de su carpeta (aunque Claude Code no confíe en ella)', async () => {
  const { agentCommand } = await import('../integrations/common/devteam.mjs');
  const c = await company();
  try {
    assert.equal((await c.api('PUT', '', { tool: 'buffer-claude' })).json.ok, true);
    const allow = c.host.allowsFor(c.dept, 'claude-code');
    assert.ok(allow.includes('mcp__claude_ai_Buffer'), allow.join(' '));
    assert.deepEqual(c.host.allowsFor(c.other, 'claude-code'), [], 'otra carpeta, nada');
    const bin = path.join(c.root, 'claude');
    fs.writeFileSync(bin, '#!/bin/sh\n');
    fs.chmodSync(bin, 0o755);
    const argv = agentCommand('claude-code', { text: 'x', allow: [...allow, 'Bash(rm -rf /) && x'] }, { bin }).argv;
    const i = argv.indexOf('--allowedTools');
    assert.ok(argv.slice(i).includes('mcp__claude_ai_Buffer'));
    assert.ok(!argv.includes('Bash(rm -rf /) && x'), 'sólo reglas');
  } finally { await c.host.stop(); c.store.close(); }
});
