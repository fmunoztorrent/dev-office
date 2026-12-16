// The plugin SDK (plugin-sdk/): its checks, its template and its test kit, and that the host keeps the contract
// (every port of PluginContext in index.d.ts is in the context a plugin receives).

import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../server/store.js';
import { PluginHost } from '../server/plugins.js';
import { checkManifest, checkHooks, checkSource, checkPlugin, SDK_VERSION } from '../plugin-sdk/index.js';
import { scaffold } from '../plugin-sdk/scaffold.js';
import { fakeContext, setupWith, request } from '../plugin-sdk/testing.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-sdk-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('plugin.json: lo que falta o está mal se dice, y uno de un SDK más nuevo no entra', () => {
  assert.equal(checkManifest({ id: 'ok-one', version: '1.0.0', name: { en: 'A', es: 'A' } }).ok, true);
  const bad = checkManifest({ id: 'Bad', name: '', sdk: SDK_VERSION + 1, actions: [{ id: 'x' }, { id: 'x', label: 'a', prompt: 'b' }] });
  assert.equal(bad.ok, false);
  for (const want of [/^id "Bad"/, /^sdk 2: written for a newer office/, /^name:/, /actions\[0\]\.label/, /actions\[1\]\.id "x" twice/]) assert.ok(bad.errors.some((e) => want.test(e)), `${want}: ${bad.errors.join(' | ')}`);
  assert.match(checkManifest({ id: 'a-b', name: 'x' }, { dir: '/x/other' }).errors[0], /folder's name/);
});

test('los ganchos: sólo los del contrato, cada uno de su tipo', () => {
  assert.equal(checkHooks({ route() {}, tools: [], stop() {} }).ok, true);
  const r = checkHooks({ route: 5, tools: {}, whatever() {} });
  assert.deepEqual(r.errors, ['route: a function', 'tools: a list']);
  assert.match(r.warnings[0], /"whatever" is not in the contract/);
  assert.equal(checkSource({ kind: 'csv', read() {} }).ok, true);
  assert.equal(checkSource({ kind: 'X!', fields: [{ key: '1a' }] }).errors.length, 3);
});

test('el anfitrión no enciende un plugin que rompe el contrato, y dice por qué', async () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'broken', 'server'), { recursive: true });
  fs.writeFileSync(path.join(root, 'broken', 'plugin.json'), JSON.stringify({ id: 'broken', version: '1.0.0', name: 'Broken' }));
  fs.writeFileSync(path.join(root, 'broken', 'server', 'index.js'), 'export default { setup: () => ({ route: "nope" }) };');
  const store = openStore(':memory:');
  const host = new PluginHost({ store, dirs: [root] });
  try {
    await host.start();
    const out = await host.setEnabled('broken', true);
    assert.equal(out.ok, false);
    assert.match(host.list()[0].error, /route: a function/);
  } finally { await host.stop(); store.close(); }
});

test('cada puerto de PluginContext (index.d.ts) está en el contexto que el anfitrión le da a un plugin, y en el del kit de pruebas', async () => {
  const dts = fs.readFileSync(new URL('../plugin-sdk/index.d.ts', import.meta.url), 'utf8');
  const body = dts.slice(dts.indexOf('export interface PluginContext {'), dts.indexOf('/** What setup(ctx) returns'));
  const ports = [...body.matchAll(/^ {2}(\w+)[?(:]/gm)].map((m) => m[1]);
  assert.ok(ports.length > 25 && ports.includes('knowledge') && ports.includes('sources'), ports.join(','));
  const root = tmp();
  fs.mkdirSync(path.join(root, 'probe', 'server'), { recursive: true });
  fs.writeFileSync(path.join(root, 'probe', 'plugin.json'), JSON.stringify({ id: 'probe', version: '1.0.0', name: 'Probe' }));
  fs.writeFileSync(path.join(root, 'probe', 'server', 'index.js'), 'export let seen = null; export default { setup(ctx) { globalThis.__probe = ctx; } };');
  const store = openStore(':memory:');
  const host = new PluginHost({ store, dirs: [root], services: { archive: { save: () => ({ ok: true }) }, registry: { run: () => ({ ok: true }) } } });
  try {
    await host.start();
    assert.ok((await host.setEnabled('probe', true)).ok);
    const ctx = globalThis.__probe;
    assert.deepEqual(ports.filter((k) => !(k in ctx)), [], 'el anfitrión');
    assert.deepEqual(ports.filter((k) => !(k in fakeContext({ id: 'probe' }))), [], 'el kit de pruebas');
    assert.equal(ctx.office('main')?.id, 'main');
    assert.deepEqual(await ctx.sources.read('x'), { ok: false, error: 'no sources' });
  } finally { delete globalThis.__probe; await host.stop(); store.close(); }
});

test('plugins new: un plugin nuevo cumple el contrato y sus propios tests pasan con el kit', async () => {
  const root = tmp();
  const out = scaffold(root, 'acme-reports', { name: 'Acme' });
  assert.ok(out.ok, out.error);
  assert.deepEqual((await checkPlugin(out.dir)).errors, []);
  assert.equal(scaffold(root, 'acme-reports').ok, false, 'nunca encima de una carpeta');
  assert.equal(scaffold(root, 'Mal').ok, false);
  const manifest = JSON.parse(fs.readFileSync(path.join(out.dir, 'plugin.json'), 'utf8'));
  const { live, ctx } = await setupWith(await import(path.join(out.dir, 'server', 'index.js')), manifest, { texts: { 'plugins.acme-reports.hello': 'hola {name}' } });
  assert.equal((await live.route(request('GET', '/hello'))).json.text, 'hola Acme');
  assert.equal(ctx.calls.changed, 0);
  // the host loads it too
  const store = openStore(':memory:');
  const host = new PluginHost({ store, dirs: [root] });
  try {
    await host.start();
    assert.ok((await host.setEnabled('acme-reports', true)).ok);
    assert.deepEqual(host.tools().map((x) => x.name), ['acme_reports_hello']);
  } finally { await host.stop(); store.close(); }
});
