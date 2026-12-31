// The graphic add-ons (server/addons.js, public/addons.js): engines and themes in folders of their own, installed and
// turned on or off like the plugins; the canvas engine and the pixel theme are always there, and draw when there is
// no other.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { ADDON_MARK } from '../server/addons.js';
import { checkAddon, scaffold } from '../server/addon-kit.js';
import { checkEngineManifest, checkThemeManifest } from '../public/sdk/manifest.js';
import { getRenderer, unregisterRenderer, registerThemeArt, themeArt, dropThemeArt, createRenderer, createHost } from '../public/sdk/index.js';
import { fakeCanvas, sampleScenes } from '../public/sdk/conformance.js';
import { createAddons } from '../public/addons.js';
import { BASE_ENGINE } from '../public/game.js';
import { getTheme, listThemes } from '../public/themes.js';
import { currentTheme, setTheme, defaultLook } from '../public/sim.js';

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-addons-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const quiet = { port: 0, socket: null, weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } };

test('los que vienen con la oficina: su carpeta lo trae todo y ninguno importa nada del juego', async () => {
  const root = new URL('../', import.meta.url).pathname;
  const store = openStore(':memory:');
  assert.deepEqual(store.addons.ids('engine'), ['canvas']);
  assert.deepEqual(store.addons.ids('theme'), ['pixel', 'anime']);
  for (const x of store.addons.found.values()) {
    assert.equal(x.error, null, x.id);
    const r = await checkAddon(x.type, x.dir);
    assert.deepEqual(r.errors, [], x.id);
    for (const f of fs.readdirSync(path.join(x.dir, 'client'))) {
      for (const [, from] of fs.readFileSync(path.join(x.dir, 'client', f), 'utf8').matchAll(/^(?:import|export)\b[^'\n]*from '([^']+)'/gm)) assert.match(from, /^\.\/[\w-]+\.js$/, `${x.id}/${f} importa ${from}`);
    }
  }
  // the game registers the base engine by itself, with what its engine.json says
  const base = JSON.parse(fs.readFileSync(path.join(root, 'engines/canvas/engine.json'), 'utf8'));
  assert.equal(BASE_ENGINE, base.id);
  assert.deepEqual([...getRenderer('canvas').views], base.views);
  store.close();
});

test('el manifiesto dice qué le falta', () => {
  const ok = { id: 'voxel', sdk: 1, version: '1.0.0', name: 'Voxel', description: { en: 'x', es: 'y' }, views: ['vista'] };
  assert.match(checkEngineManifest({ ...ok, id: '../x', views: ['orbit'] }).errors.join(), /id:/);
  assert.match(checkEngineManifest({ ...ok, sdk: 9, views: ['orbit'] }).errors.join(), /SDK 9/);
  assert.match(checkEngineManifest({ ...ok, views: [] }).errors.join(), /views/);
  assert.match(checkEngineManifest({ ...ok, views: ['orbit'], homepage: 'javascript:alert(1)' }).errors.join(), /homepage/);
  assert.equal(checkEngineManifest(null).ok, false);
  const theme = { ...ok, cast: { team: { backend: { name: 'Leo', shirt: 'red' }, jefe: {} } } };
  assert.match(checkThemeManifest(theme).errors.join(), /cast\.team\.backend\.shirt.*cast\.team\.jefe/);
});

test('instalar, encender, actualizar y desinstalar: el base siempre está, y es el que queda', async (t) => {
  const dir = tmp(t);
  const store = openStore(path.join(dir, 'data', 'office.db'));
  t.after(() => { store.close(); setTheme('pixel'); });
  const A = store.addons;
  const src = scaffold('engine', path.join(dir, 'src'), 'voxel', { name: 'Voxel' }).dir;
  assert.deepEqual((await checkAddon('engine', src)).errors, [], 'el andamio cumple el contrato');
  assert.match(store.setPrefs({ engine: 'voxel' }).error, /engine/, 'todavía no está instalado');
  assert.deepEqual(A.install('engine', src), { ok: true, id: 'voxel', updated: false });
  assert.equal(store.setPrefs({ engine: 'voxel' }).prefs.engine, 'voxel');
  assert.ok(A.file('engine', 'voxel', 'client/index.js'));
  for (const bad of ['engine.json', 'client/../engine.json', '../../office.db', ADDON_MARK]) assert.equal(A.file('engine', 'voxel', bad), null, bad);
  // the same id again updates the office's copy
  const m = JSON.parse(fs.readFileSync(path.join(src, 'engine.json'), 'utf8'));
  fs.writeFileSync(path.join(src, 'engine.json'), JSON.stringify({ ...m, version: '0.2.0' }));
  assert.equal(A.install('engine', src).updated, true);
  assert.equal(A.list('engine').find((x) => x.id === 'voxel').version, '0.2.0');
  // uninstalled: its copy goes, the original stays, and the base one draws even though the setting named it
  assert.deepEqual(A.uninstall('engine', 'voxel'), { ok: true, id: 'voxel', deleted: true });
  assert.ok(fs.existsSync(src));
  assert.equal(store.getPrefs().engine, 'canvas');
  // the base one and the office's: never replaced, never deleted
  assert.equal(A.uninstall('engine', 'canvas').status, 409);
  assert.equal(A.uninstall('theme', 'pixel').status, 409);
  const copy = path.join(dir, 'src', 'anime');
  fs.cpSync(new URL('../themes/anime', import.meta.url).pathname, copy, { recursive: true });
  assert.equal(A.install('theme', copy).status, 409);
  assert.deepEqual(A.uninstall('theme', 'anime'), { ok: true, id: 'anime', deleted: false });
  assert.ok(fs.existsSync(new URL('../themes/anime/theme.json', import.meta.url)));
  assert.equal(A.usable('theme', 'anime'), false);
  assert.equal(A.file('theme', 'anime', 'client/index.js'), null);
  assert.equal(A.restore('theme', 'anime').ok, true);
  assert.equal(A.usable('theme', 'anime'), true);
  // a folder you put there yourself is never deleted, nor written over
  const mine = scaffold('engine', A.folder('engine'), 'casero').dir;
  A.scan();
  assert.equal(A.install('engine', scaffold('engine', path.join(dir, 'otro'), 'casero').dir).status, 409);
  assert.deepEqual(A.uninstall('engine', 'casero'), { ok: true, id: 'casero', deleted: false });
  assert.ok(fs.existsSync(mine));
  // links are not copied
  fs.symlinkSync('/etc/hosts', path.join(src, 'client', 'hosts.js'));
  assert.equal(A.install('engine', src).status, 400);
});

test('por la API: se encienden, se desinstalan y la oficina lo cuenta; sus archivos se sirven sólo instalados', async (t) => {
  const dir = tmp(t);
  scaffold('engine', path.join(dir, 'engines'), 'voxel');
  const server = await startServer({ ...quiet, db: path.join(dir, 'office.db') });
  t.after(async () => { await server.close(); setTheme('pixel'); });
  const call = (method, p, body) => fetch(`${server.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const get = async (p) => (await fetch(`${server.url}${p}`)).status;
  const active = async (kind) => (await call('GET', `/v1/${kind}`)).body[kind].filter((x) => x.active).map((x) => x.id);
  assert.deepEqual(await active('engines'), ['canvas']);
  assert.equal((await call('PUT', '/v1/engines/voxel', { active: true })).body.engine.active, true);
  assert.deepEqual(await active('engines'), ['voxel'], 'uno a la vez');
  assert.equal(server.fullState().prefs.engine, 'voxel');
  await call('PUT', '/v1/engines/voxel', { active: false });
  assert.deepEqual(await active('engines'), ['canvas'], 'sin ninguno, el base');
  await call('PUT', '/v1/engines/canvas', { active: false });
  assert.deepEqual(await active('engines'), ['canvas'], 'el base no se apaga');
  assert.equal((await call('PUT', '/v1/engines/canvas', { installed: false })).status, 409);
  assert.equal((await call('PUT', '/v1/engines/nada', { active: true })).status, 404);
  // the anime theme: on, and then uninstalled while it is on
  await call('PUT', '/v1/themes/anime', { active: true });
  assert.equal(currentTheme(), 'anime');
  assert.equal(await get('/themes/anime/client/index.js'), 200);
  const said = [];
  server.bus.on('addons', () => said.push(server.fullState().themes.find((x) => x.id === 'anime').installed));
  await call('PUT', '/v1/themes/anime', { installed: false });
  assert.deepEqual([server.fullState().prefs.theme, currentTheme(), defaultLook('backend').name], ['pixel', 'pixel', 'Diego']);
  assert.equal(said.at(-1), false);
  assert.equal(await get('/themes/anime/client/index.js'), 404);
  assert.equal((await call('PUT', '/v1/themes/anime', { active: true })).status, 409);
  await call('PUT', '/v1/themes/anime', { installed: true });
  assert.deepEqual(await active('themes'), ['pixel'], 'instalado de nuevo, apagado');
  assert.ok(getTheme('anime'));
  assert.equal(await get('/engines/canvas/client/index.js'), 200, 'el juego importa el motor base de su carpeta');
  assert.equal(await get('/engines/canvas/engine.json'), 404);
});

/** A game that only keeps which engine draws. */
const fakeGame = (starts = () => true) => ({ on: 'canvas', setRenderer(id) { if (!id) { this.on = 'canvas'; return true; } if (!starts(id)) return false; this.on = id; return true; } });
const engine = (id, over = {}) => ({ id, name: id, version: '1.0.0', sdk: 1, views: ['vista'], installed: true, error: null, ...over });

test('en el navegador: sólo se carga lo encendido, y si falla dibuja el base y se dice una vez', async (t) => {
  t.after(() => { for (const id of ['uno', 'dos', 'malo']) unregisterRenderer(id); });
  const game = fakeGame(), urls = [], errors = [];
  let slow = null;
  const load = async (url) => {
    urls.push(url);
    if (url.includes('/malo/')) throw new Error('404');
    if (url.includes('/uno/') && slow) await slow;
    return { default: { create: () => ({ draw() {} }) } };
  };
  const addons = createAddons({ game, load, onError: (x) => errors.push(x) });
  const engines = [engine('canvas'), engine('uno'), engine('dos'), engine('malo'), engine('fuera', { installed: false })];
  await addons.set({ engines });
  await addons.use({ engine: 'canvas', theme: 'pixel' });
  assert.deepEqual([game.on, urls], ['canvas', []]);
  await addons.use({ engine: 'dos', theme: 'pixel' });
  assert.deepEqual([game.on, urls], ['dos', ['/engines/dos/client/index.js?v=1.0.0']]);
  await addons.use({ engine: 'malo', theme: 'pixel' });
  await addons.use({ engine: 'malo', theme: 'pixel' });
  assert.equal(game.on, 'canvas');
  assert.equal(errors.length, 1);
  assert.equal(urls.filter((u) => u.includes('malo')).length, 1, 'no insiste');
  // one that fails while it draws: the game says so
  await addons.use({ engine: 'dos', theme: 'pixel' });
  addons.engineFailed('dos', new Error('boom'));
  assert.equal(game.on, 'canvas');
  assert.match(errors.at(-1), /boom/);
  await addons.use({ engine: 'fuera', theme: 'pixel' });
  assert.equal(game.on, 'canvas', 'sin instalar no se usa');
  // turned off while it was loading: it does not come in late
  let go; slow = new Promise((r) => { go = r; });
  const pending = addons.use({ engine: 'uno', theme: 'pixel' });
  await addons.use({ engine: 'canvas', theme: 'pixel' });
  go(); await pending;
  assert.equal(game.on, 'canvas');
  // ?renderer=dos: this screen, whatever the settings say
  const other = fakeGame();
  const only = createAddons({ game: other, load, only: 'dos' });
  await only.set({ engines });
  await only.use({ engine: 'canvas', theme: 'pixel' });
  assert.equal(other.on, 'dos');
});

test('un estilo: su elenco se conoce enseguida, su dibujo se carga al encenderlo y se va con él', async (t) => {
  t.after(() => { dropThemeArt('retro'); setTheme('pixel'); });
  const art = { default: { create: ({ theme }) => ({ height: 50, person() {}, who: theme.cast.team.backend.name }) } };
  const addons = createAddons({ game: fakeGame(), load: async () => art });
  const themes = [engine('pixel'), { ...engine('retro'), client: true, cast: { team: { backend: { name: 'Leo', sex: 'm' } } } }];
  await addons.set({ themes });
  assert.ok(listThemes().includes('retro'));
  assert.equal(themeArt('retro'), null);
  setTheme('retro');
  assert.deepEqual([defaultLook('backend').name, defaultLook('qa').name], ['Leo', 'Andrés'], 'a quien no nombra, el de siempre');
  await addons.use({ engine: 'canvas', theme: 'retro' });
  assert.equal(themeArt('retro').who, 'Leo');
  await addons.use({ engine: 'canvas', theme: 'pixel' });
  assert.equal(themeArt('retro'), null);
  await addons.set({ themes: [themes[0], { ...themes[1], installed: false }] });
  assert.equal(getTheme('retro'), null);
});

test('el motor base dibuja a la gente con el estilo, y si su dibujo falla sigue en pixel art', () => {
  const r = createRenderer(getRenderer('canvas'), createHost(fakeCanvas(), { width: 1216, height: 760, view: 'flat', theme: 'roto' }));
  const [scene] = sampleScenes();
  let drawn = 0;
  registerThemeArt('roto', { height: 60, person() { if (++drawn > 2) throw new Error('boom'); } });
  const error = console.error;
  console.error = () => {};
  try { r.draw(scene); r.draw(scene); } finally { console.error = error; dropThemeArt('roto'); }
  assert.equal(drawn, 3, 'al fallar no se usa más');
});

test('la CLI: instalar desde una carpeta, encender, apagar y desinstalar', (t) => {
  const dir = tmp(t);
  const env = { ...process.env, HOME: dir, DEV_TEAM_OFFICE_DB: path.join(dir, 'data', 'office.db'), DEV_TEAM_OFFICE_LANG: 'es', DEV_TEAM_OFFICE_URL: 'http://127.0.0.1:9', PORT: '9' };
  const run = (...a) => execFileSync(process.execPath, [new URL('../bin/dev-team-office.js', import.meta.url).pathname, ...a], { env, encoding: 'utf8' });
  const src = scaffold('engine', path.join(dir, 'src'), 'voxel', { name: 'Voxel' }).dir;
  assert.match(run('engines'), /● 🎨 canvas/);
  assert.match(run('engines', 'install', src), /Instalado: voxel/);
  assert.match(run('engines', 'on', 'voxel'), /● .*voxel/);
  assert.match(run('engines', 'check', 'voxel'), /✔ voxel/);
  assert.match(run('engines', 'off'), /● 🎨 canvas/);
  assert.match(run('engines', 'uninstall', 'voxel'), /Desinstalado: voxel/);
  assert.doesNotMatch(run('engines'), /voxel/);
  assert.match(run('themes', 'on', 'anime'), /● .*anime/);
  assert.match(run('themes', 'uninstall', 'anime'), /Desinstalado/);
  assert.match(run('themes'), /● .*pixel[\s\S]*· .*anime.*sin instalar/);
  assert.match(run('themes', 'install', 'anime'), /Instalado: anime/);
  assert.match(run('themes', 'new', 'retro'), /Listo: retro/);
  assert.match(run('themes', 'check', 'retro'), /✔ retro/);
});
