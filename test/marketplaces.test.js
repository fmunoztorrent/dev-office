// Your own sources of engines and themes (server/marketplaces.js): a git repository or a folder. Nothing goes out to the
// network: the repositories are made here, in a temporary folder, and cloned by their path.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openStore } from '../server/store.js';
import { parseSource } from '../server/marketplaces.js';
import { startServer } from '../server/server.js';

const tmp = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-market-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const engine = (dir, id, version = '1.0.0') => {
  fs.mkdirSync(path.join(dir, 'client'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'engine.json'), JSON.stringify({ id, name: `Motor ${id}`, description: 'Uno de prueba', version, sdk: 1, views: ['flat'], context: '2d' }));
  fs.writeFileSync(path.join(dir, 'client', 'index.js'), 'export default { create() { return { render() {} }; } };\n');
};
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_SYSTEM: os.devNull } });
const repoIn = (dir) => { git(dir, 'init', '-q'); git(dir, 'add', '.'); git(dir, 'commit', '-q', '-m', 'uno'); return pathToFileURL(dir).href; };

test('una fuente: qué es lo que escribiste, y nada que lleve una clave o una opción de git', (t) => {
  const dir = tmp(t);
  assert.deepEqual(parseSource('ana/motores'), { kind: 'git', source: 'https://github.com/ana/motores.git' });
  assert.deepEqual(parseSource('git@github.com:ana/motores.git'), { kind: 'git', source: 'git@github.com:ana/motores.git' });
  assert.deepEqual(parseSource(' https://git.example.com/ana/motores '), { kind: 'git', source: 'https://git.example.com/ana/motores' });
  assert.equal(parseSource('ssh://git@example.com/ana/motores').kind, 'git');
  assert.deepEqual(parseSource(dir), { kind: 'folder', source: dir });
  assert.deepEqual(parseSource('./', { cwd: dir }), { kind: 'folder', source: dir });
  for (const [text, error] of [
    ['https://ana:clave@example.com/x', 'credentials'], ['https://token@example.com/x', 'credentials'], ['https://example.com/x?token=1', 'credentials'],
    ['--upload-pack=x', 'badSource'], ['ext::sh -c x', 'badSource'], ['http://example.com/x', 'badSource'], ['ssh://-oProxyCommand=x/y', 'badSource'], ['', 'badSource'], ['a\nb/c', 'badSource'], ['/no/existe/de/verdad', 'noSource'],
  ]) assert.equal(parseSource(text).error, error, text);
});

test('una carpeta: se ve lo que tiene, se instala con las revisiones de siempre y quitarla no toca lo instalado', async (t) => {
  const base = tmp(t), src = tmp(t), out = tmp(t);
  engine(path.join(src, 'engines', 'nube'), 'nube'); engine(path.join(src, 'engines', 'canvas'), 'canvas'); engine(path.join(out, 'fuera'), 'fuera');
  fs.symlinkSync(path.join(out, 'fuera'), path.join(src, 'engines', 'fuera'));
  const store = openStore(path.join(base, 'office.db')), M = store.marketplaces;
  t.after(() => store.close());
  const added = await M.add(src);
  assert.equal(added.ok, true, added.error);
  const items = () => Object.fromEntries(M.list('es').find((m) => m.id === added.id).items.map((x) => [x.id, x.state]));
  assert.deepEqual(items(), { canvas: 'taken', nube: 'new' }, 'lo que un enlace trae de afuera no se ofrece');
  assert.equal((await M.add(src)).status, 409);
  assert.equal(M.install(added.id, 'engine', 'canvas').status, 409);
  assert.equal(M.install(added.id, 'engine', 'otro').status, 404);
  assert.equal(M.install(added.id, '__proto__', 'nube').status, 404);
  assert.equal(M.install(added.id, 'engine', 'nube').ok, true);
  assert.deepEqual(items(), { canvas: 'taken', nube: 'installed' });
  assert.equal(store.addons.list('engine').find((x) => x.id === 'nube').from, src);
  engine(path.join(src, 'engines', 'nube'), 'nube', '1.1.0');
  assert.equal(items().nube, 'update', 'una versión nueva se avisa; no se instala sola');
  assert.equal(store.addons.list('engine').find((x) => x.id === 'nube').version, '1.0.0');
  assert.equal(M.install(added.id, 'engine', 'nube').updated, true);
  assert.equal(M.remove(added.id).ok, true);
  assert.deepEqual(M.list(), []);
  assert.equal(store.addons.installed('engine', 'nube'), true);
  assert.ok(fs.existsSync(path.join(src, 'engines', 'nube', 'engine.json')), 'tu carpeta queda como estaba');
  assert.equal((await M.add(tmp(t))).status, 422, 'una carpeta sin motores no es una fuente');
});

test('un repositorio: se clona, se actualiza cuando lo pides y un fallo deja lo que había', async (t) => {
  const base = tmp(t), repo = path.join(tmp(t), 'motores');
  engine(path.join(repo, 'extra', 'nube'), 'nube');
  fs.writeFileSync(path.join(repo, 'marketplace.json'), JSON.stringify({ name: { en: 'Mine', es: 'Los míos' }, engines: ['extra/nube', '../../etc', 'extra/nada'] }));
  const url = repoIn(repo), store = openStore(path.join(base, 'office.db')), M = store.marketplaces;
  t.after(() => store.close());
  const added = await M.add(url);
  assert.equal(added.ok, true, added.error);
  assert.equal(added.id, 'motores');
  assert.equal(M.list('es')[0].name, 'Los míos');
  assert.deepEqual(M.list('es')[0].items.map((x) => x.id), ['nube']);
  engine(path.join(repo, 'extra', 'nube'), 'nube', '2.0.0'); git(repo, 'commit', '-qam', 'dos');
  assert.equal(M.list()[0].items[0].version, '1.0.0');
  assert.equal((await M.update('motores')).ok, true);
  assert.equal(M.list()[0].items[0].version, '2.0.0');
  assert.equal(M.install('motores', 'engine', 'nube').ok, true);
  fs.renameSync(repo, `${repo}-lejos`);
  const failed = await M.update('motores');
  assert.equal(failed.status, 502);
  assert.equal(M.list()[0].items[0].version, '2.0.0');
  assert.deepEqual(fs.readdirSync(path.join(base, 'marketplaces')), ['motores'], 'sin copias a medias');
  M.remove('motores');
  assert.deepEqual(fs.readdirSync(path.join(base, 'marketplaces')), []);
  assert.equal(store.addons.installed('engine', 'nube'), true);
});

test('por la API: agregar, instalar, encender y quitar', async (t) => {
  const base = tmp(t), src = tmp(t);
  engine(path.join(src, 'engines', 'nube'), 'nube');
  const office = await startServer({ port: 0, departments: { dir: path.join(base, 'departments') }, db: path.join(base, 'office.db'), socket: null, weather: false });
  t.after(() => office.close());
  const url = office.url;
  const call = async (method, p, b) => { const r = await fetch(url + p, { method, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
  const added = await call('POST', '/v1/marketplaces', { source: src });
  assert.equal(added.ok, true, added.error);
  assert.equal((await call('GET', '/v1/marketplaces')).marketplaces[0].items[0].state, 'new');
  assert.equal((await call('POST', `/v1/marketplaces/${added.id}/install`, { type: 'engine', id: 'nube' })).marketplaces[0].items[0].state, 'installed');
  assert.equal((await call('PUT', '/v1/engines/nube', { active: true })).engine.active, true);
  assert.equal((await fetch(`${url}/engines/nube/client/index.js`)).status, 200);
  assert.equal((await call('POST', '/v1/marketplaces', { source: 'https://ana:x@example.com/y' })).status, 400);
  assert.equal((await call('POST', `/v1/marketplaces/nada/update`, {})).status, 404);
  assert.equal((await call('DELETE', `/v1/marketplaces/${added.id}`)).marketplaces.length, 0);
  assert.equal((await call('GET', '/v1/engines')).engines.find((x) => x.id === 'nube').active, true);
});
