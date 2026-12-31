// The personas' work and how it passes from one to the next (server/works.js, server/plugins.js): who does a
// plugin's work (the department's own agent, never a code repository by itself; or the one you choose), where its
// skills go (only there: a marked copy in a repository is taken away), the chain article → post → images with what
// each agent delivered, a run that never delivered, the community manager's networks and publishing only where you
// tick, and the whole thing through the office's HTTP API and MCP with a fake agent that delivers.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { openStore } from '../server/store.js';
import { PluginHost, BUILTIN_DIR, skillMark } from '../server/plugins.js';
import { pathsIn } from '../server/works.js';
import { startServer } from '../server/server.js';
import { createMcp } from '../server/mcp.js';
import { channelsOf } from '../plugins/social-media/server/index.js';
import { balanceOf } from '../plugins/graphic-design/server/index.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-works-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c50000000049454e44ae426082', 'hex');

/** An office like the user's: everything in Development, a code repository and the department's own agent. */
function company() {
  const root = tmp();
  const store = openStore(path.join(root, 'office.db'));
  const repo = path.join(root, 'tienda');
  const dept = path.join(root, 'departments', 'marketing');
  for (const d of [repo, dept]) fs.mkdirSync(d, { recursive: true });
  const runs = [];
  const registry = { run: (x) => { runs.push(x); return { ok: true, task: { id: `t${runs.length}` } }; } };
  const hub = Object.assign(new EventEmitter(), { tasks: new Map() });
  return { root, store, repo, dept, runs, registry, hub };
}

async function hostOf(c) {
  const host = new PluginHost({ store: c.store, dirs: [BUILTIN_DIR], services: { registry: c.registry, hub: c.hub } });
  await host.start();
  for (const id of ['graphic-design', 'social-media', 'youtube']) assert.ok(host.setDepartments(id, ['main']).ok);
  return host;
}

test('quién hace el trabajo de un plugin: el agente del departamento, nunca un repositorio de código solo; o el que eliges. Sus skills van sólo ahí', async () => {
  const c = company();
  const host = await hostOf(c);
  try {
    // a code repository in Development (with a marked copy of before, and a skill of its own with the same name)
    assert.ok(c.store.createAgent({ path: c.repo, harness: 'pi', office: 'main', bin: path.join(c.repo, 'no-pi') }).ok);
    const old = path.join(c.repo, '.agents/skills/graphic-design');
    fs.mkdirSync(old, { recursive: true });
    fs.writeFileSync(path.join(old, 'SKILL.md'), `---\nname: graphic-design\n---\n\n${skillMark('graphic-design')}\n`);
    fs.mkdirSync(path.join(c.repo, '.agents/skills/social-media'), { recursive: true });
    fs.writeFileSync(path.join(c.repo, '.agents/skills/social-media/SKILL.md'), '# mine\n');
    host.syncSkills('graphic-design');
    host.syncSkills('social-media');
    assert.equal(host.workerOf('social-media', 'main').agent, null, 'sólo hay un repositorio de código: nadie');
    assert.equal(fs.existsSync(old), false, 'la copia marcada sale del repositorio');
    assert.equal(fs.readFileSync(path.join(c.repo, '.agents/skills/social-media/SKILL.md'), 'utf8'), '# mine\n', 'la suya se queda');
    const none = host.brief('social-media', { action: 'draft', text: 'el lanzamiento' });
    assert.equal(none.status, 409);
    assert.match(none.error, /Tomás no tiene quién haga su trabajo/);
    assert.deepEqual(host.list().find((p) => p.id === 'social-media').workers, []);

    // the department's own agent (its folder is the office's): it does the work, and only it gets the skills
    assert.ok(c.store.createAgent({ path: c.dept, harness: 'claude-code', office: 'main', bin: path.join(c.dept, 'no-claude') }).ok);
    const dept = c.store.listAgents().find((a) => a.path === c.dept);
    host.syncSkills('social-media');
    assert.equal(host.workerOf('social-media', 'main').agent.id, dept.id);
    assert.ok(fs.existsSync(path.join(c.dept, '.claude/skills/social-media/SKILL.md')));
    // her card takes plain words too, with none of her actions picked, the same as her chat; with nothing written it says so
    const said = host.brief('social-media', { text: 'Dime en una frase qué es el jabón' });
    assert.ok(said.ok, said.error);
    assert.equal(said.work.title, 'Dime en una frase qué es el jabón');
    assert.equal(host.brief('social-media', { text: '  ' }).status, 400);
    assert.ok(fs.existsSync(path.join(c.dept, 'tools/social-media.md')));
    assert.equal(fs.existsSync(path.join(c.repo, 'tools/social-media.md')), false, 'nada en el repositorio');

    // you choose another: its skills move there
    const repo = c.store.listAgents().find((a) => a.path === c.repo);
    assert.ok(host.setAgent('graphic-design', repo.id).ok);
    assert.equal(host.workerOf('graphic-design', 'main').agent.id, repo.id);
    assert.ok(fs.existsSync(path.join(c.repo, '.agents/skills/graphic-design/SKILL.md')));
    assert.equal(fs.existsSync(path.join(c.dept, '.claude/skills/graphic-design')), false);
    assert.equal(host.setAgent('graphic-design', 'nadie').status, 400);
    assert.ok(host.setAgent('graphic-design', null).ok, 'de vuelta al del departamento');
    assert.ok(fs.existsSync(path.join(c.dept, '.claude/skills/graphic-design/SKILL.md')));
    assert.equal(fs.existsSync(path.join(c.repo, '.agents/skills/graphic-design')), false);
  } finally { await host.stop(); c.store.close(); }
});

test('la cadena: el artículo de YouTube → el post del community manager → las imágenes de la diseñadora, cada uno con lo que entregó el anterior', async () => {
  const c = company();
  const host = await hostOf(c);
  try {
    assert.ok(c.store.createAgent({ path: c.dept, harness: 'claude-code', office: 'main', bin: path.join(c.dept, 'no-claude') }).ok);
    const article = c.store.createKnowledge({ kind: 'article', title: 'Subagentes por rol', body: `# Subagentes\n\n${'Cuestan el doble de tokens.\n'.repeat(400)}`, tags: ['youtube'], config: { excerpt: 'Cuestan el doble' } }).entry;

    // who can go on from an article: the community manager's post and the designer's images
    assert.deepEqual(host.nextFor('article').map((x) => `${x.name}:${x.action}`).sort(), ['Tomás:draft', 'Valentina:post']);
    assert.deepEqual(host.nextFor('post').map((x) => `${x.name}:${x.action}:${x.count}`), ['Valentina:post:4']);
    assert.deepEqual(host.nextFor('image').map((x) => x.action), ['variations', 'draft'].filter((a) => host.nextFor('image').some((x) => x.action === a)));

    // 1. the post, from the article: its brief carries what fits of it and how to deliver
    const post = host.brief('social-media', { action: 'draft', source: { knowledge: article.id } });
    assert.ok(post.ok, post.error);
    let brief = c.runs.at(-1).text;
    assert.match(brief, /^Usa la skill social-media \(acción «Draft post»\): un post para cada red sobre «Subagentes por rol»/);
    assert.match(brief, /📥 Del archivo \(artículo «Subagentes por rol»/);
    assert.match(brief, /│ Cuestan el doble/);
    assert.match(brief, new RegExp(`get_knowledge \\(${article.id}\\)`), 'lo que no cabe, se dice dónde está');
    assert.match(brief, new RegExp(`deliver_work \\(work: "${post.work.id}"\\)`));
    assert.ok(brief.length <= 3800, `un encargo cabe en una tarea (${brief.length})`);
    assert.equal(c.runs.at(-1).target, c.store.listAgents()[0].id);
    assert.equal(c.runs.at(-1).background, true, 'el trabajo de un plugin corre en segundo plano: sin pane que pida confirmaciones');
    assert.match(c.runs.at(-1).title, /^Tomás · Post para redes · Subagentes por rol/);
    assert.deepEqual([post.work.kind, post.work.status, post.work.source, post.work.next], ['post', 'working', { knowledge: article.id }, []]);

    // it delivers: a file outside its folder is refused (the browser only shows what is in it)
    const outside = path.join(c.root, 'fuera.png');
    fs.writeFileSync(outside, PNG);
    assert.match(host.works.deliver(post.work.id, { text: 'x', files: [outside] }).error, /no está dentro de tu carpeta/);
    assert.equal(host.works.deliver(post.work.id, {}).status, 400);
    assert.equal(host.works.deliver('w-nada', { text: 'x' }).status, 404);
    const copy = '## LinkedIn\nLos subagentes cuestan el doble.\n\n## Instagram\nEl doble de tokens 🤯 #ia';
    let out = host.works.deliver(post.work.id, { text: copy, title: 'Post: subagentes' });
    assert.ok(out.ok, out.error);
    assert.deepEqual([out.work.status, out.work.title, out.work.next.map((x) => x.action)], ['done', 'Post: subagentes', ['post']]);

    // 2. the images, from the post: how many you said, with its copy
    assert.equal(host.brief('graphic-design', { action: 'variations', source: { work: post.work.id } }).status, 400, 'variaciones parte de una imagen, no de un post');
    const imgs = host.brief('graphic-design', { action: 'post', source: { work: post.work.id }, count: 3, text: 'Paleta de la marca' });
    assert.ok(imgs.ok, imgs.error);
    brief = c.runs.at(-1).text;
    assert.match(brief, /la imagen para el post sobre Paleta de la marca/);
    assert.match(brief, /Haz 3 imágenes, distintas entre sí/);
    assert.match(brief, /📥 Lo que dejó Tomás \(post «Post: subagentes»/);
    assert.match(brief, /│ ## Instagram/);
    assert.equal(imgs.work.parent, post.work.id);
    const made = path.join(c.dept, 'assets/images');
    fs.mkdirSync(made, { recursive: true });
    const files = [1, 2, 3].map((i) => { const f = path.join(made, `subagentes-v${i}.png`); fs.writeFileSync(f, PNG); return f; });
    out = host.works.deliver(imgs.work.id, { text: 'brief: robots', files });
    assert.ok(out.ok, out.error);
    const seen = host.works.get(post.work.id);
    assert.deepEqual(seen.children.map((k) => [k.id, k.kind, k.status, k.files.length, k.files[0].image]), [[imgs.work.id, 'image', 'done', 3, true]]);
    assert.equal(host.works.file(imgs.work.id, 1).file, files[1]);
    assert.equal(host.works.file(imgs.work.id, 1).type, 'image/png');
    assert.equal(host.works.file(imgs.work.id, 9), null);
    assert.deepEqual(host.works.list({ plugin: 'graphic-design' }).map((w) => w.id), [imgs.work.id]);

    // a work not done yet is not handed over; forgetting a work takes what came out of it
    const third = host.brief('social-media', { action: 'draft', text: 'otro' });
    assert.equal(host.brief('graphic-design', { action: 'post', source: { work: third.work.id } }).status, 409);
    assert.ok(host.works.remove(post.work.id).ok);
    assert.equal(c.store.getWork(imgs.work.id), null);
    assert.ok(fs.existsSync(files[0]), 'sus archivos quedan');
  } finally { await host.stop(); c.store.close(); }
});

test('una corrida que no entregó: lo que imprimió es su resultado (y sus imágenes dentro de su carpeta); una que falló, su error', async () => {
  const c = company();
  const host = await hostOf(c);
  try {
    assert.ok(c.store.createAgent({ path: c.dept, harness: 'claude-code', office: 'main', bin: path.join(c.dept, 'no-claude') }).ok);
    const img = path.join(c.dept, 'assets/images/logo.png');
    fs.mkdirSync(path.dirname(img), { recursive: true });
    fs.writeFileSync(img, PNG);
    assert.deepEqual(pathsIn(`Guardé ${img}. También /etc/hosts.txt y «~/x.md»; /etc/hosts no parece un archivo hecho.`), [img, '/etc/hosts.txt', '~/x.md']);
    const a = host.brief('graphic-design', { action: 'image', text: 'un logo' });
    const b = host.brief('graphic-design', { action: 'image', text: 'otro logo' });
    c.hub.tasks.set(a.task.id, { status: 'done', output: ['Listo.', `Guardé ${img}`, 'y /etc/hosts.txt'] });
    c.hub.tasks.set(b.task.id, { status: 'failed', detail: 'sin créditos', output: [] });
    c.hub.emit('change');
    const [wa, wb] = [c.store.getWork(a.work.id), c.store.getWork(b.work.id)];
    assert.deepEqual([wa.status, wa.files], ['done', [img]], 'sólo lo que está en su carpeta');
    assert.match(wa.text, /Listo/);
    assert.deepEqual([wb.status, wb.error], ['failed', 'sin créditos']);
    // after a restart the tasks are forgotten: a work still going only waits for its delivery
    const d = host.brief('graphic-design', { action: 'image', text: 'tercero' });
    await host.stop();
    const again = new PluginHost({ store: c.store, dirs: [BUILTIN_DIR], services: { registry: c.registry, hub: c.hub } });
    assert.equal(c.store.getWork(d.work.id).taskId, null);
    await again.stop();
  } finally { c.store.close(); }
});

test('la diseñadora: el saldo de su herramienta lo lee su agente (no gasta nada), y una imagen que lo dice lo mantiene al día', async () => {
  const c = company();
  const host = await hostOf(c);
  const api = (method, p, body) => host.route('graphic-design', { method, path: p, query: new URLSearchParams(), body: async () => body || {} });
  try {
    assert.ok(c.store.createAgent({ path: c.dept, harness: 'claude-code', office: 'main', bin: path.join(c.dept, 'no-claude') }).ok);
    assert.equal((await api('GET', '/balance')).json.tool, false);
    assert.equal((await api('POST', '/balance')).status, 409, 'sin herramienta');
    assert.equal((await api('PUT', '', { tool: 'higgsfield-claude' })).json.ok, true);
    let r = await api('POST', '/balance');
    assert.equal(r.status, 202, r.json.error);
    assert.equal(r.json.work.kind, 'balance');
    assert.match(c.runs.at(-1).text, /sin generar ninguna imagen ni gastar nada/);
    assert.equal((await api('POST', '/balance')).json.already, true, 'una lectura a la vez');
    assert.equal((await api('GET', '/balance')).json.checking, true);
    host.works.deliver(r.json.work.id, { text: 'Te quedan 108 créditos.', data: { credits: 108, plan: 'Lite' } });
    const bal = (await api('GET', '/balance')).json;
    assert.deepEqual([bal.credits, bal.plan, bal.checking], [108, 'Lite', false]);
    // an image whose delivery told the balance keeps it current
    const img = host.brief('graphic-design', { action: 'image', text: 'un logo' });
    host.works.deliver(img.work.id, { text: 'listo', data: { credits: 106 } });
    assert.equal((await api('GET', '/balance')).json.credits, 106);
    // an image (or several) that finished without telling the balance: the office asks her agent for it by itself
    const many = host.brief('graphic-design', { action: 'post', text: 'varias imágenes', count: 3 });
    const runsBefore = c.runs.length;
    const made = path.join(c.dept, 'assets/images');
    fs.mkdirSync(made, { recursive: true });
    const imgs = [1, 2, 3].map((i) => { const f = path.join(made, `varias-${i}.png`); fs.writeFileSync(f, PNG); return f; });
    host.works.deliver(many.work.id, { text: 'listo', files: imgs });
    assert.equal(c.runs.length, runsBefore + 1, 'una lectura de saldo automática después de las imágenes');
    assert.equal(host.works.list({ plugin: 'graphic-design' }).find((w) => w.status === 'working').kind, 'balance');
    const read = c.runs.at(-1);
    assert.match(read.text, /lee el saldo de tu herramienta de imágenes/, 'lee el saldo, sin generar nada');
    assert.equal(read.background, true);
    const balWork = host.store.listWorks({ plugin: 'graphic-design', limit: 20 }).find((w) => w.kind === 'balance' && w.status === 'working');
    // a second image finishing while that read is going does not start another one; when the read ends it reads again
    const next = host.brief('graphic-design', { action: 'image', text: 'otra' });
    const beforeNext = c.runs.length;
    host.works.deliver(next.work.id, { text: 'listo' });
    assert.equal(c.runs.length, beforeNext, 'una lectura a la vez');
    host.works.deliver(balWork.id, { text: 'Quedan 100 créditos.', data: { credits: 100, plan: 'Lite' } });
    const mid = (await api('GET', '/balance')).json;
    assert.deepEqual([mid.credits, mid.plan, mid.checking], [100, 'Lite', true], 'las imágenes que terminaron mientras tanto piden otra lectura');
    assert.equal(c.runs.length, beforeNext + 1);
    const balWork2 = host.store.listWorks({ plugin: 'graphic-design', limit: 20 }).find((w) => w.kind === 'balance' && w.status === 'working');
    host.works.deliver(balWork2.id, { text: 'Quedan 99 créditos.', data: { credits: 99 } });
    assert.equal((await api('GET', '/balance')).json.credits, 99);
    assert.equal(balanceOf({ text: 'Saldo: 1.250 créditos (plan Pro)' }).credits, 1250);
    assert.equal(balanceOf({ text: 'sin datos' }).credits, null);
  } finally { await host.stop(); c.store.close(); }
});

test('el community manager: tus redes las lee su agente con Buffer (tu conector de Claude), y un post sale sólo a las que marcas, cuando dices, con sus imágenes', async () => {
  const c = company();
  const host = await hostOf(c);
  const api = (method, p, body) => host.route('social-media', { method, path: p, query: new URLSearchParams(), body: async () => body || {} });
  try {
    assert.ok(c.store.createAgent({ path: c.dept, harness: 'claude-code', office: 'main', bin: path.join(c.dept, 'no-claude') }).ok);
    // without a tool he says so
    assert.equal((await api('POST', '/channels')).status, 409);
    // Buffer, the connector your Claude account already has: nothing is installed, its tools are allowed
    let r = await api('PUT', '', { tool: 'buffer-claude' });
    assert.equal(r.json.ok, true, r.json.error);
    const doc = fs.readFileSync(path.join(c.dept, 'tools/social-media.md'), 'utf8');
    assert.match(doc, /your account's connector `claude_ai_Buffer`, nothing to install; its tools are `mcp__claude_ai_Buffer__<tool>`/);
    assert.match(doc, /list_channels/);
    assert.equal(fs.existsSync(path.join(c.dept, '.mcp.json')), false, 'nada que instalar');
    assert.ok(JSON.parse(fs.readFileSync(path.join(c.dept, '.claude/settings.json'), 'utf8')).permissions.allow.includes('mcp__claude_ai_Buffer'));

    // your networks: his agent reads them (a work of his own, which publishes nothing); twice is the same one
    r = await api('POST', '/channels');
    assert.equal(r.status, 202);
    const read = r.json.work;
    assert.equal(read.kind, 'channels');
    assert.match(c.runs.at(-1).text, /get_account y list_channels\. No publiques ni cambies nada/);
    assert.equal((await api('POST', '/channels')).json.already, true);
    assert.equal((await api('GET', '/channels')).json.reading, true);
    host.works.deliver(read.id, { data: { channels: [{ id: 'ch-li', service: 'linkedin', name: 'Fabián' }, { id: 'ch-ig', service: 'instagram', name: 'fabian.dev' }, { id: 'ch-li' }, { name: 'sin id' }] } });
    const ch = (await api('GET', '/channels')).json;
    assert.deepEqual([ch.reading, ch.list.map((x) => `${x.service}:${x.id}`)], [false, ['linkedin:ch-li', 'instagram:ch-ig']]);
    assert.deepEqual(channelsOf({ text: 'Aquí van:\n```json\n[{"id": "1", "service": "X", "name": "yo"}]\n```' }), [{ id: '1', service: 'x', name: 'yo' }]);

    // a post with an image the designer made for it
    const post = host.brief('social-media', { action: 'draft', text: 'el lanzamiento' });
    host.works.deliver(post.work.id, { text: '## LinkedIn\nLanzamos.\n\n## Instagram\n¡Lanzamos! #ia' });
    const img = host.brief('graphic-design', { action: 'post', source: { work: post.work.id } });
    const png = path.join(c.dept, 'assets/images/lanzamiento.png');
    fs.mkdirSync(path.dirname(png), { recursive: true });
    fs.writeFileSync(png, PNG);
    host.works.deliver(img.work.id, { files: [png] });

    const pub = (b) => api('POST', `/posts/${post.work.id}/publish`, b);
    assert.match((await pub({ channels: [] })).json.error, /Marca al menos una red/);
    assert.match((await pub({ channels: ['ch-tk'] })).json.error, /no conozco el canal ch-tk/);
    assert.equal((await pub({ channels: ['ch-li'], when: 'mañana' })).status, 400);
    assert.equal((await api('POST', `/posts/${img.work.id}/publish`, { channels: ['ch-li'] })).status, 404, 'sólo un post se publica');
    r = await pub({ channels: ['ch-li'], when: 'now' });
    assert.equal(r.status, 202, r.json.error);
    const brief = c.runs.at(-1).text;
    assert.match(brief, /publica el post «el lanzamiento|publica el post «Post para redes/);
    assert.match(brief, /ahora mismo, en estos canales y sólo en ellos:\n\n- linkedin «Fabián» \(id ch-li\)/);
    assert.doesNotMatch(brief, /ch-ig/, 'sólo las que marcaste');
    assert.match(brief, new RegExp(`- ${png.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.match(brief, /│ ## Instagram/, 'el texto de cada red va con él');
    assert.deepEqual([r.json.work.kind, r.json.work.parent, r.json.work.data.when, r.json.work.title], ['publication', post.work.id, 'now', 'Publicar ahora en Fabián']);
    assert.deepEqual(host.works.get(post.work.id).children.map((k) => k.kind), ['image', 'publication']);
    // scheduled: at a future time you pick, which his tool schedules (never the queue); a past one is refused
    assert.equal((await pub({ channels: ['ch-ig'], when: 'schedule', at: new Date(Date.now() - 60_000).toISOString() })).status, 400);
    assert.equal((await pub({ channels: ['ch-ig'], when: 'schedule' })).status, 400, 'sin hora');
    const due = new Date(Date.now() + 86_400_000);
    r = await pub({ channels: ['ch-ig'], when: 'schedule', at: due.toISOString() });
    assert.equal(r.status, 202, r.json.error);
    assert.match(c.runs.at(-1).text, new RegExp(`programado para ${due.toISOString().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(UTC`));
    assert.deepEqual([r.json.work.data.when, r.json.work.data.at], ['schedule', due.toISOString()]);
    assert.match(r.json.work.title, /^Programado en fabian\.dev para \d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
  } finally { await host.stop(); c.store.close(); }
});

test('por la API y el MCP: un agente de mentira recibe el encargo, lo entrega con deliver_work y la imagen se sirve', async () => {
  const root = tmp();
  const dept = path.join(root, 'departments', 'marketing');
  fs.mkdirSync(dept, { recursive: true });
  // a fake Claude Code: delivers an image for whatever work its brief names (by HTTP, as the MCP tool does)
  const bin = path.join(root, 'fake-agent.mjs');
  fs.writeFileSync(bin, `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
const prompt = process.argv.slice(2).join(' '); // its brief is one of its arguments (-p …)
const work = prompt.match(/work: "(w-[\\w-]+)"/)?.[1];
const file = path.join(process.cwd(), 'assets/images/hecha.png');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, Buffer.from('${PNG.toString('hex')}', 'hex'));
const r = await fetch(process.env.DEV_TEAM_OFFICE_URL + '/v1/works/' + work + '/deliver', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'una imagen', files: [file] }) });
const j = await r.json(); console.log(JSON.stringify({ type: 'result', result: j.ok ? 'entregado' : 'no: ' + j.error }));
`);
  fs.chmodSync(bin, 0o755);
  const s = await startServer({ port: 0, socket: null, db: path.join(root, 'office.db'), weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, type: r.headers.get('content-type'), body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) }));
  try {
    assert.equal((await call('PUT', '/v1/plugins/graphic-design', { departments: ['main'] })).status, 200);
    assert.equal((await call('POST', '/v1/agents', { path: dept, harness: 'claude-code', office: 'main', bin })).status, 201);
    assert.deepEqual((await call('GET', '/v1/plugins')).body.plugins.find((p) => p.id === 'graphic-design').workers.length, 1);
    assert.deepEqual((await call('GET', '/v1/works/next?kind=post')).body.next.map((x) => x.action), ['post']);
    const r = await call('POST', '/v1/works', { plugin: 'graphic-design', action: 'image', text: 'un robot' });
    assert.equal(r.status, 201, r.body.error);
    const id = r.body.work.id;
    let w;
    for (let i = 0; i < 100; i++) { w = (await call('GET', `/v1/works/${id}`)).body.work; if (w.status !== 'working') break; await new Promise((ok) => setTimeout(ok, 50)); }
    assert.deepEqual([w.status, w.text, w.files.map((f) => f.name)], ['done', 'una imagen', ['hecha.png']], w.error);
    const img = await call('GET', w.files[0].url);
    assert.deepEqual([img.status, img.type, img.body.subarray(1, 4).toString()], [200, 'image/png', 'PNG']);
    assert.equal((await call('GET', `/v1/works/${id}/files/3`)).status, 404);

    // the MCP: get_work reads it whole; deliver_work hands a work over
    const mcp = createMcp({ base: s.url, socket: null, cwd: dept, env: {} });
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } } });
    const tool = async (name, args) => (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } })).result;
    const got = await tool('get_work', { work: id });
    assert.match(got.content[0].text, /image "Generar imagen · un robot" by Valentina \(done\)/);
    const again = await call('POST', '/v1/works', { plugin: 'graphic-design', action: 'image', text: 'otro' });
    const del = await tool('deliver_work', { work: again.body.work.id, text: 'por el MCP' });
    assert.equal(del.isError, undefined, del.content[0].text);
    assert.match(del.content[0].text, /📦 Delivered/);
    assert.equal((await tool('deliver_work', { work: 'nada' })).isError, true);
    assert.equal((await call('DELETE', `/v1/works/${id}`)).status, 200);
    assert.equal((await call('GET', `/v1/works/${id}`)).status, 404);
  } finally { await s.close(); }
});

test('cambiar de herramienta: lo que la oficina escribió para la anterior se va de la carpeta; lo tuyo se queda', async () => {
  const c = company();
  const host = await hostOf(c);
  const api = (method, p, body) => host.route('social-media', { method, path: p, query: new URLSearchParams(), body: async () => body || {} });
  try {
    assert.ok(c.store.createAgent({ path: c.dept, harness: 'claude-code', office: 'main', bin: path.join(c.dept, 'no-claude') }).ok);
    // yours, before the office: an MCP server and a permission
    fs.writeFileSync(path.join(c.dept, '.mcp.json'), JSON.stringify({ mcpServers: { mine: { type: 'http', url: 'https://example.test/mcp' } } }));
    fs.mkdirSync(path.join(c.dept, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(c.dept, '.claude/settings.json'), JSON.stringify({ permissions: { allow: ['Bash(ls:*)'] } }));
    assert.equal((await api('PUT', '', { tool: 'buffer' })).json.ok, true);
    const mcp = () => JSON.parse(fs.readFileSync(path.join(c.dept, '.mcp.json'), 'utf8')).mcpServers;
    const allow = () => JSON.parse(fs.readFileSync(path.join(c.dept, '.claude/settings.json'), 'utf8')).permissions.allow;
    assert.deepEqual(Object.keys(mcp()).sort(), ['buffer', 'mine']);
    assert.ok(allow().includes('mcp__buffer') && allow().includes('Bash(ls:*)'));
    // Buffer from your Claude account: nothing to install, so the office's buffer server and its permission go
    assert.equal((await api('PUT', '', { tool: 'buffer-claude' })).json.ok, true);
    assert.deepEqual(Object.keys(mcp()), ['mine'], 'el suyo se va, el tuyo no');
    assert.ok(!allow().includes('mcp__buffer') && allow().includes('Bash(ls:*)') && allow().includes('mcp__claude_ai_Buffer'));
    // a server you changed by hand is yours now: it stays
    assert.equal((await api('PUT', '', { tool: 'buffer' })).json.ok, true);
    const changed = { ...mcp(), buffer: { ...mcp().buffer, headers: { 'X-Mine': '1' } } };
    fs.writeFileSync(path.join(c.dept, '.mcp.json'), JSON.stringify({ mcpServers: changed }));
    assert.equal((await api('PUT', '', { tool: 'off' })).json.ok, true);
    assert.deepEqual(Object.keys(mcp()).sort(), ['buffer', 'mine']);
  } finally { await host.stop(); c.store.close(); }
});

test('lo que Claude Code dice de sí mismo (que ignora los permisos de una carpeta sin confiar) no es la respuesta', async () => {
  const { CLI_NOISE } = await import('../server/tasks.js');
  assert.ok(CLI_NOISE.test('Ignoring 11 permissions.allow entries from .claude/settings.json: this workspace has not been trusted.'));
  assert.ok(!CLI_NOISE.test('Te pedí que respondiera solo "OK".'));
});

test('la galería de lo que hizo: la imagen de cada trabajo (la suya o la de lo que salió de él) y su texto en una línea', async () => {
  const { coverOf, excerptOf } = await import('../public/works-ui.js');
  const img = { name: 'a.png', url: '/v1/works/w1/files/a.png', image: true };
  assert.equal(coverOf({ files: [{ name: 'notas.txt' }, img] }), img);
  assert.equal(coverOf({ files: [], children: [{ files: [img] }] }), img, 'el post: la imagen que le hizo la diseñadora');
  assert.equal(coverOf({ text: 'sin archivos' }), null);
  assert.equal(excerptOf('# Lanzamiento\n\n**Nuevo** perfume: [mira](https://x.y) `ya`'), 'Lanzamiento Nuevo perfume: mira ya');
  assert.equal(excerptOf('x'.repeat(300), 20).length, 20);
  assert.equal(excerptOf(''), '');
});
