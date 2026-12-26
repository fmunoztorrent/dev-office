// The internal architecture of a repository (server/internals.js), put on the map (server/architecture.js)
// and shown when you open a repository (public/architecture.js): its modules, what each imports or uses,
// and the detail of a module. Read from folders, with no model and no tokens.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectInternals, clearInternalCache } from '../server/internals.js';
import { architecture, architectureText } from '../server/architecture.js';
import { archView, layoutArch, archNeighbors } from '../public/architecture.js';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-int-')));
const put = (dir, file, text = '') => { const p = path.join(dir, file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };

test('una monorepo: cada paquete es un módulo y sus imports entre ellos son las flechas', () => {
  const dir = tmp();
  put(dir, 'package.json', JSON.stringify({ name: 'shop', private: true, workspaces: ['packages/*'] }));
  put(dir, 'packages/ui/package.json', JSON.stringify({ name: '@shop/ui', main: 'index.ts' }));
  put(dir, 'packages/ui/index.ts', 'export const Button = 1;\n');
  put(dir, 'packages/web/package.json', JSON.stringify({ name: '@shop/web' }));
  put(dir, 'packages/web/src/main.ts', "import { Button } from '@shop/ui';\nimport { format } from './format';\nconsole.log(Button, format);\n");
  put(dir, 'packages/web/src/format.ts', 'export const format = (x: string) => x.trim();\n');
  // lo que no es arquitectura no cuenta
  put(dir, 'node_modules/x/index.js', 'import "../../../packages/ui/index.ts";\n');
  put(dir, 'test/ui.test.ts', "import { Button } from '@shop/ui';\n");

  const a = detectInternals(dir);
  assert.deepEqual(a.roots.map((r) => r.path), ['']);
  assert.deepEqual(a.modules.map((m) => [m.name, m.path, m.group]).sort(), [
    ['ui', 'packages/ui', ''], ['web', 'packages/web', ''],
  ]);
  assert.deepEqual(a.edges.map((e) => [e.from, e.to, e.via, e.count]), [['packages/web', 'packages/ui', 'import', 1]]);
});

test('una librería plana: cada archivo de lib es un módulo y el alias de tsconfig dice quién importa a quién', () => {
  const dir = tmp();
  put(dir, 'package.json', JSON.stringify({ name: 'chat', dependencies: { next: '16' } }));
  put(dir, 'tsconfig.json', `{
    // a comment, and a path with /* inside a string
    "compilerOptions": { "paths": { "@/*": ["./*"] } },
  }`);
  put(dir, 'app/robots.ts', "export default function robots() { return {}; }\n");
  put(dir, 'app/api/webhook/route.ts', "import { handle } from '@/lib/a';\nimport { b } from '@/lib/b';\nexport const POST = () => handle(b);\n");
  put(dir, 'lib/a.ts', "import { b } from './b';\nexport const handle = (x: string) => x + b;\n");
  put(dir, 'lib/b.ts', "export const b = 'b';\n");
  put(dir, 'lib/c.ts', "export const c = 'c';\n");
  put(dir, 'lib/d.ts', "export const d = 'd';\n");
  put(dir, 'app/robots.test.ts', "import { handle } from '@/lib/a';\n");

  const a = detectInternals(dir);
  assert.deepEqual(a.modules.map((m) => m.name).sort(), ['a', 'app', 'b', 'c', 'd']);
  assert.equal(a.modules.find((m) => m.name === 'app').path, 'app');
  const edge = (from, to) => a.edges.find((e) => e.from === from && e.to === to);
  assert.equal(edge('app', 'lib/a.ts').count, 1);
  assert.equal(edge('app', 'lib/b.ts').count, 1);
  assert.equal(edge('lib/a.ts', 'lib/b.ts').count, 1);
  assert.equal(a.modules.some((m) => /test/.test(m.path)), false, 'las pruebas no son módulos');
});

test('un proyecto Swift: un módulo usa los tipos que declara otro (sin imports relativos)', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'ios', 'Shop.xcodeproj'), { recursive: true });
  put(dir, 'ios/App/ShopApp.swift', 'import SwiftUI\nstruct ShopApp { let m = Perfume(); let v = HomeView() }\n');
  put(dir, 'ios/Model/Perfume.swift', 'struct Perfume { let name = "x" }\n');
  put(dir, 'ios/Views/HomeView.swift', 'import SwiftUI\nstruct HomeView { let engine = Recommender() }\n');
  put(dir, 'ios/Engine/Recommender.swift', 'struct Recommender { let p = Perfume() }\n');
  const a = detectInternals(dir);
  assert.deepEqual(a.roots.map((r) => r.path), ['ios']);
  const names = a.modules.map((m) => [m.name, m.kind]).sort();
  assert.deepEqual(names, [['App', 'entry'], ['Engine', 'service'], ['Model', 'data'], ['Views', 'ui']]);
  const edge = (from, to) => a.edges.find((e) => e.from === from && e.to === to);
  assert.equal(edge('ios/Engine', 'ios/Model').via, 'reference');
  assert.ok(edge('ios/Views', 'ios/Engine'));
  assert.ok(edge('ios/App', 'ios/Views'));
});

test('un SDK dentro de un módulo es un módulo propio (public/sdk) de tipo SDK, y su carpeta hermana plugin-sdk también', () => {
  const dir = tmp();
  put(dir, 'package.json', JSON.stringify({ name: 'desk' }));
  put(dir, 'public/main.js', "import { createRenderer } from './sdk/index.js';\nconsole.log(createRenderer);\n");
  put(dir, 'public/scene.js', 'export const scene = {};\n');
  put(dir, 'public/sdk/index.js', "import { scene } from '../scene.js';\nexport const createRenderer = () => scene;\n");
  put(dir, 'public/sdk/conformance.js', 'export const check = () => true;\n');
  put(dir, 'plugin-sdk/index.js', 'export const checkPlugin = () => true;\n');
  const a = detectInternals(dir);
  assert.deepEqual(a.modules.map((m) => [m.name, m.path, m.kind, m.files]).sort(), [
    ['plugin-sdk', 'plugin-sdk', 'sdk', 1],
    ['public', 'public', 'ui', 2],
    ['public/sdk', 'public/sdk', 'sdk', 2],
  ]);
  assert.equal(a.modules.find((m) => m.path === 'public/sdk').src, 2);
  assert.ok(a.edges.some((e) => e.from === 'public' && e.to === 'public/sdk' && e.count === 1), 'la app importa el SDK');
  assert.ok(a.edges.some((e) => e.from === 'public/sdk' && e.to === 'public' && e.count === 1), 'el SDK usa la escena de la app');
});

test('la arquitectura interna va al grafo, al nivel del repositorio y a los vecinos de un módulo', () => {
  const dir = tmp();
  put(dir, 'package.json', JSON.stringify({ name: 'shop' }));
  put(dir, 'tsconfig.json', JSON.stringify({ compilerOptions: { paths: { '@/*': ['./*'] } } }));
  put(dir, 'app/route.ts', "import { a } from '@/lib/a';\nimport { b } from '@/lib/b';\nexport const r = a + b;\n");
  put(dir, 'lib/a.ts', "import { b } from './b';\nexport const a = b;\n");
  put(dir, 'lib/b.ts', "export const b = 'b';\n");
  put(dir, 'lib/c.ts', "export const c = 'c';\n");
  put(dir, 'lib/d.ts', "export const d = 'd';\n");
  clearInternalCache();
  const store = openStore(':memory:');
  try {
    const agent = store.createAgent({ path: dir, harness: 'claude-code', name: 'Shop', bin: '/nonexistent/claude' }).agent;
    const g = architecture(store);
    const repo = g.nodes.find((n) => n.id === `repo:${agent.id}`);
    assert.equal(repo.moduleCount, 5);
    assert.equal(repo.internalEdges, 3);
    const modules = g.nodes.filter((n) => n.type === 'module' && n.repo === agent.id);
    assert.deepEqual(modules.map((m) => m.name).sort(), ['a', 'app', 'b', 'c', 'd']);
    const app = modules.find((m) => m.name === 'app');
    const a = modules.find((m) => m.name === 'a');
    const b = modules.find((m) => m.name === 'b');
    const imports = g.edges.filter((e) => e.kind === 'imports' && e.repo === agent.id);
    assert.ok(imports.some((e) => e.from === app.id && e.to === a.id && e.count === 1));
    assert.ok(imports.some((e) => e.from === a.id && e.to === b.id && e.count === 1));
    // el texto que leen los agentes lo dice
    assert.match(architectureText(g), /internal modules: app → a, b; a → b; /);
    // abrir el repositorio dibuja sus módulos, no las relaciones con la oficina
    const view = archView(g, { type: 'repo', id: agent.id }, { labels: { modules: (n) => `${n} módulos`, internal: 'Módulos internos', moduleKind: (k) => k, files: (n) => `${n} archivos`, imports: (n, via) => `${via === 'reference' ? 'usa' : 'importa'} ×${n}` } });
    assert.deepEqual(view.lanes.map((l) => [l.kind, l.label]), [['module', 'Módulos internos']]);
    assert.equal(view.nodes.length, 5);
    assert.equal(view.nodes.every((n) => n.type === 'module'), true);
    assert.ok(view.edges.every((e) => e.kind === 'imports'));
    assert.ok(view.edges.some((e) => e.from === app.id && e.to === a.id && e.label === 'importa ×1'));
    // el dibujo cabe y no pisa nada
    const l = layoutArch(view);
    for (let i = 0; i < l.nodes.length; i++) for (let j = i + 1; j < l.nodes.length; j++) {
      const x = l.nodes[i], y = l.nodes[j];
      assert.ok(x.x + x.w <= y.x || y.x + y.w <= x.x || x.y + x.h <= y.y || y.y + y.h <= x.y);
    }
    // los vecinos de un módulo: lo que importa, quién lo importa y su repositorio
    const nb = archNeighbors(g, a.id);
    assert.deepEqual(nb.imports.map((x) => x.node.name), ['b']);
    assert.deepEqual(nb.importedBy.map((x) => x.node.name), ['app']);
    assert.equal(nb.repo.name, 'Shop');
    // el panel del repositorio conserva sus relaciones de siempre
    const rnb = archNeighbors(g, `repo:${agent.id}`);
    assert.deepEqual(rnb.uses, []);
    // el módulo se puede abrir desde la API del grafo
    const repoView = archView(g, { type: 'company' });
    assert.equal(repoView.nodes.some((n) => n.type === 'module'), false, 'fuera del repositorio no se mezclan sus módulos');
  } finally { store.close(); }
});

test('la API devuelve los módulos internos de cada repositorio', async () => {
  const dir = tmp();
  put(dir, 'package.json', JSON.stringify({ name: 'api' }));
  put(dir, 'tsconfig.json', JSON.stringify({ compilerOptions: { paths: { '@/*': ['./*'] } } }));
  put(dir, 'app/route.ts', "import { a } from '@/lib/a';\nexport const r = a;\n");
  put(dir, 'lib/a.ts', "import { b } from './b';\nexport const a = b;\n");
  put(dir, 'lib/b.ts', "export const b = 1;\n");
  put(dir, 'lib/c.ts', "export const c = 2;\n");
  put(dir, 'lib/d.ts', "export const d = 3;\n");
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false });
  try {
    const call = (method, p, body) => fetch(server.url + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    const agent = (await call('POST', '/v1/agents', { path: dir, harness: 'claude-code', name: 'api', bin: '/nonexistent/claude' })).agent;
    const g = await call('GET', '/v1/architecture');
    assert.equal(g.status, 200);
    const repo = g.nodes.find((n) => n.id === `repo:${agent.id}`);
    assert.equal(repo.moduleCount, 5);
    const mods = g.nodes.filter((n) => n.type === 'module' && n.repo === agent.id);
    assert.deepEqual(mods.map((m) => m.name).sort(), ['a', 'app', 'b', 'c', 'd']);
    assert.ok(g.edges.some((e) => e.kind === 'imports' && e.repo === agent.id && e.count === 1));
  } finally { await server.close(); }
});
