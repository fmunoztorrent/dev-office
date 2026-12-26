// The product owners: one per product (a folder, its agent, and its PO, a persona of the plugin) and a prompt straight
// to one, with the SDK's test kit (nothing runs) and against a real office on port 0 (an agent that is a script doing nothing).

import '../../../test/es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupWith, fakeContext, request } from '../../../plugin-sdk/testing.js';
import { checkManifest } from '../../../plugin-sdk/index.js';
import server from '../server/index.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dto-po-'));

test('un PO por producto: cada producto es una carpeta, su agente y su PO (un personaje del plugin); el prompt va directo', async () => {
  assert.equal(checkManifest(manifest, { dir: 'product-owner' }).ok, true);
  const web = tmp(), app = tmp();
  try {
    const { live, ctx } = await setupWith(server, manifest);
    let out = await live.route(request('POST', '/products', { name: 'Mi web', path: 'relativa', harness: 'pi' }));
    assert.equal(out.status, 400, 'una ruta completa');
    out = await live.route(request('POST', '/products', { name: 'Mi web', path: path.join(web, 'no-existe') }));
    assert.equal(out.status, 400, 'una carpeta que existe');
    out = await live.route(request('POST', '/products', { name: 'Mi web', path: web, harness: 'rm' }));
    assert.equal(out.status, 400, 'un agente conocido');
    out = await live.route(request('POST', '/products', { name: 'Mi web', path: web }));
    assert.equal(out.status, 201);
    const webP = out.json.product;
    assert.equal(webP.harness, 'pi', 'Pi por defecto');
    assert.equal(webP.po.name, 'Camila', 'su PO: el primer nombre libre');
    // its PO is a persona of the plugin whose agent is the product's project, with the product in her title
    const camila = ctx.personas().find((x) => x.slug === webP.po.slug);
    assert.equal(camila.agent, webP.id);
    assert.equal(camila.look.title, 'plugins.product-owner.poOf');
    // the same folder and agent again: the same product and the same PO
    const again = await live.route(request('POST', '/products', { name: 'Otra', path: `${web}/`, harness: 'pi' }));
    assert.equal(again.json.product.po.slug, webP.po.slug);
    // another product, with the PO you name
    out = await live.route(request('POST', '/products', { name: 'Perfumes', path: app, po: 'Rocío' }));
    assert.equal(out.json.product.po.name, 'Rocío');
    const list = (await live.route(request('GET', ''))).json.products;
    assert.deepEqual(list.map((p) => [p.name, p.po.name]), [['Mi web', 'Camila'], ['Perfumes', 'Rocío']]);

    assert.equal((await live.route(request('POST', `/products/${webP.id}/prompt`, { text: '  ' }))).status, 400);
    assert.equal((await live.route(request('POST', '/products/nada/prompt', { text: 'x' }))).status, 404);
    out = await live.route(request('POST', `/products/${webP.id}/prompt`, { text: 'Agrega una página de contacto', fresh: true }));
    assert.equal(out.status, 202);
    const run = ctx.calls.runs.at(-1);
    assert.equal(run.target, webP.id);
    assert.equal(run.text, 'Agrega una página de contacto', 'tal cual');
    assert.equal(run.session, null, 'una sesión nueva');
    assert.match(run.from, /^Camila · Mi web$/);
    assert.equal(ctx.calls.send.at(-1).persona, webP.po.slug, 'lo cuenta su PO, en su escritorio');

    // the MCP tools: the list, and the same prompt
    const tool = (n) => live.tools.find((x) => x.name === n);
    assert.match(tool('list_products').run().text, /Mi web \(pi, PO Camila\)/);
    tool('product_prompt').run({ product: webP.id, text: 'Revisa los enlaces' });
    assert.equal(ctx.calls.runs.at(-1).session, undefined, 'sin pedir sesión nueva: sigue la abierta');
    assert.throws(() => tool('product_prompt').run({ product: 'nada', text: 'x' }));

    // removing the product: its PO leaves, the project stays registered
    assert.equal((await live.route(request('DELETE', `/products/${webP.id}`))).json.ok, true);
    assert.deepEqual((await live.route(request('GET', ''))).json.products.map((p) => p.name), ['Perfumes']);
    assert.equal(ctx.personas().length, 2, 'Martina y Rocío');
    assert.equal(ctx.agents.list().length, 2);
  } finally { fs.rmSync(web, { recursive: true, force: true }); fs.rmSync(app, { recursive: true, force: true }); }
});

test('pedirle algo al head of product: el impacto en la arquitectura y aviso para ir a hablar con el manager', async () => {
  const map = { targets: ['web-pi'], departments: [{ id: 'main', projects: [{ id: 'web-pi', name: 'Web', impacted: true }] }] };
  const directives = { plan: ({ text }) => ({ ok: true, map, text: `impacto de ${text}` }) };
  const { live, ctx } = await setupWith(server, manifest, { directives });
  assert.equal((await live.route(request('POST', '/ask', { text: '   ' }))).status, 400);
  const out = await live.route(request('POST', '/ask', { text: 'Agrega pagos a la tienda' }));
  assert.equal(out.status, 200);
  assert.equal(out.json.ok, true);
  assert.deepEqual(out.json.map.targets, ['web-pi']);
  assert.equal(out.json.text, 'impacto de Agrega pagos a la tienda');
  assert.equal(ctx.calls.send.at(-1).kind, 'ask');
  assert.equal(ctx.calls.send.at(-1).text, 'Agrega pagos a la tienda');
  assert.equal(ctx.calls.runs.length, 0, 'no manda trabajo a ningún agente de producto');
  // sin el plan de la oficina, se dice el error
  const bare = await setupWith(server, manifest);
  assert.equal((await bare.live.route(request('POST', '/ask', { text: 'algo' }))).status, 400);
});

test('la lista de antes (un solo PO) pasa a un PO por producto, una vez', async () => {
  const ctx = fakeContext(manifest, { registered: [{ id: 'web-pi', name: 'Web', path: '/x/web', harness: 'pi' }, { id: 'bot-pi', name: 'Bot', path: '/x/bot', harness: 'pi' }] });
  ctx.state.set('products', ['web-pi', 'bot-pi', 'ya-no-esta']);
  const live = await server.setup(ctx);
  assert.equal(ctx.state.get('products'), null);
  const list = (await live.route(request('GET', ''))).json.products;
  assert.deepEqual(list.map((p) => [p.id, p.po.name]), [['web-pi', 'Camila'], ['bot-pi', 'Ignacio']]);
});

test('PO en una oficina de verdad: registra el producto, su PO tiene escritorio y el prompt sale al agente del producto, sin el manager', async () => {
  const { startServer } = await import('../../../server/server.js');
  const dir = tmp();
  const pi = path.join(dir, 'pi-falso');
  fs.writeFileSync(pi, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const app = path.join(dir, 'app');
  fs.mkdirSync(app);
  const srv = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, loops: { autostart: false } });
  try {
    const base = srv.url;
    const call = async (method, sub, body) => (await fetch(`${base}/v1/plugins/product-owner/api${sub}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
    const added = await call('POST', '/products', { name: 'Perfumes', path: app, harness: 'pi' });
    assert.equal(added.ok, true, added.error);
    // its PO is a persona of the plugin at her own desk, in the game's list of personas
    const plugin = (await (await fetch(`${base}/v1/plugins`)).json()).plugins.find((p) => p.id === 'product-owner');
    assert.ok(plugin.others.some((x) => x.id === `plugin:product-owner:${added.product.po.slug}` && x.look.title === 'PO de Perfumes' && x.offices.includes('main')), JSON.stringify(plugin.others));
    // the project is the office's now (with a fake Pi: nothing real runs)
    const agents = (await (await fetch(`${base}/v1/agents`)).json()).agents;
    const mine = agents.find((a) => a.id === added.product.id);
    assert.ok(mine, 'registrado');
    await fetch(`${base}/v1/agents/${encodeURIComponent(mine.id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bin: pi }) });
    const sent = await call('POST', `/products/${encodeURIComponent(mine.id)}/prompt`, { text: 'Arregla el login' });
    assert.equal(sent.ok, true, sent.error);
    const tasks = (await (await fetch(`${base}/v1/tasks`)).json()).tasks;
    const task = tasks.find((x) => x.id === sent.task.id);
    assert.equal(task.agent, 'pi');
    assert.equal(fs.realpathSync(task.cwd), fs.realpathSync(app));
    assert.equal(task.text.includes('Arregla el login'), true);
  } finally { await srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
