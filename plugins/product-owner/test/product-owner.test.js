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
    await tool('product_prompt').run({ product: webP.id, text: 'Revisa los enlaces' });
    assert.equal(ctx.calls.runs.at(-1).session, undefined, 'sin pedir sesión nueva: sigue la abierta');
    await assert.rejects(tool('product_prompt').run({ product: 'nada', text: 'x' }));

    // removing the product: its PO leaves, the project stays registered
    assert.equal((await live.route(request('DELETE', `/products/${webP.id}`))).json.ok, true);
    assert.deepEqual((await live.route(request('GET', ''))).json.products.map((p) => p.name), ['Perfumes']);
    assert.equal(ctx.personas().length, 2, 'Martina y Rocío');
    assert.equal(ctx.agents.list().length, 2);
  } finally { fs.rmSync(web, { recursive: true, force: true }); fs.rmSync(app, { recursive: true, force: true }); }
});

const shop = { id: 'web-pi', name: 'Web', path: '/x/web', harness: 'pi' };
/** An office with one product (its PO, Camila), and its conversation. */
async function withShop(o = {}) {
  const ctx = fakeContext(manifest, { registered: [shop], ...o });
  ctx.state.set('products', [shop.id]);
  const live = await server.setup(ctx);
  const say = (body) => live.route(request('POST', `/products/${shop.id}/prompt`, body));
  const talk = async () => (await live.route(request('GET', ''))).json.products[0].talk;
  return { ctx, live, say, talk };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

test('una pregunta a una PO se responde en la conversación, sin crear una tarea; un encargo sí es una tarea', async () => {
  let finish;
  const { ctx, say, talk } = await withShop({ answer: () => new Promise((r) => { finish = r; }) });
  let out = await say({ text: '¿Qué le falta para salir a producción?' });
  assert.equal(out.status, 202);
  assert.equal(out.json.as, 'ask');
  assert.equal('done' in out, false, 'la respuesta llega después: un teléfono no espera');
  assert.equal(ctx.calls.runs.length, 0, 'ninguna tarea');
  assert.equal(ctx.calls.answers[0].target, shop.id);
  assert.equal((await talk())[0].status, 'asking');
  assert.equal((await say({ text: '¿Y el pago?' })).status, 409, 'una pregunta a la vez');
  finish({ ok: true, answer: 'Falta el pago.' });
  await settle();
  assert.deepEqual((await talk()).map((x) => [x.q, x.status, x.a]), [['¿Qué le falta para salir a producción?', 'answered', 'Falta el pago.']]);
  assert.equal(ctx.calls.send.at(-1).kind, 'answered');
  // the follow-up knows what was said
  await say({ text: '¿Cuánto toma eso?' });
  assert.match(ctx.calls.answers[1].text, /Falta el pago\./);
  finish({ ok: true, answer: 'Dos días.' });
  await settle();
  // work: a task, which knows the last answer («do it»), with your words as its title
  out = await say({ text: 'Hazlo' });
  assert.equal(out.json.as, 'do');
  assert.match(ctx.calls.runs[0].text, /^Hazlo\n[^]*Dos días\./);
  assert.equal(ctx.calls.runs[0].title, '🧭 Hazlo');
  assert.equal((await talk()).at(-1).status, 'sent');
  await say({ text: 'Agrega pagos', fresh: true });
  assert.equal(ctx.calls.runs[1].text, 'Agrega pagos', 'en una sesión nueva: tal cual');
});

test('si no se sabe si es pregunta o encargo, responde, y con un botón pasa a tarea', async () => {
  const { ctx, say, talk } = await withShop({ intent: () => ({ intent: 'do', certain: false }), answer: () => ({ ok: true, answer: 'Es el formulario.' }) });
  assert.equal((await say({ text: 'El login está roto' })).json.as, 'ask');
  await settle();
  assert.equal(ctx.calls.runs.length, 0);
  const [asked] = await talk();
  assert.equal((await say({ line: asked.id })).json.as, 'do');
  assert.match(ctx.calls.runs[0].text, /^El login está roto\n[^]*Es el formulario\./);
  // said outright, the words are not read
  assert.equal((await say({ text: '¿Arreglas el login?', as: 'do' })).json.as, 'do');
  const long = await say({ text: 'x'.repeat(3900), as: 'do' });
  assert.equal(long.json.ok, true);
  assert.ok(ctx.calls.runs.every((r) => r.text.length <= 4000), 'cabe en una tarea');
});

test('una respuesta que no llega se dice, y una pregunta que la oficina cortó no queda pensando', async () => {
  const { ctx, live, say, talk } = await withShop({ answer: () => ({ ok: false, error: 'sin créditos' }) });
  await say({ text: '¿Cómo va?' });
  await settle();
  assert.deepEqual((await talk()).map((x) => [x.status, x.error]), [['failed', 'sin créditos']]);
  await assert.rejects(live.tools.find((x) => x.name === 'product_prompt').run({ product: shop.id, text: '¿Cómo va?' }), /sin créditos/);
  ctx.state.set(`talk:${shop.id}`, [{ id: 'a', q: '¿Cómo va?', status: 'asking', at: 1 }]);
  const again = await server.setup(ctx);
  assert.equal((await again.route(request('GET', ''))).json.products[0].talk[0].status, 'failed');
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
  fs.writeFileSync(pi, '#!/bin/sh\necho "Va bien."\n', { mode: 0o755 });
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
    // a question: answered by the same agent (its own executable), and the board does not change
    const asked = await call('POST', `/products/${encodeURIComponent(mine.id)}/prompt`, { text: '¿Cómo va la tienda?' });
    assert.equal(asked.as, 'ask', asked.error);
    let line;
    for (let i = 0; i < 100 && line?.status !== 'answered'; i++) {
      await new Promise((r) => setTimeout(r, 50));
      line = (await call('GET', '')).products[0].talk.find((x) => x.id === asked.line);
    }
    assert.equal(line.a, 'Va bien.', line.error);
    assert.equal((await (await fetch(`${base}/v1/tasks`)).json()).tasks.length, tasks.length, 'ninguna tarea nueva');
  } finally { await srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
