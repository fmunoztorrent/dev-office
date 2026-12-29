// La pantalla de cada personaje como la quieres (public/sdk/screen.js, server/domain/layouts.js): lo que declara el
// personaje y lo que es tuyo no se mezclan, y lo que espera tu respuesta nunca se esconde.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SCREENS, arrange, checkLayout, checkScreen, fitLayout } from '../public/sdk/screen.js';
import { memoryRepository } from '../server/domain/repository.js';
import { LAYOUTS, Layouts } from '../server/domain/layouts.js';
import { proposeScreen, screenOfCharacter } from '../server/screen-maker.js';
import { checkManifest } from '../plugin-sdk/index.js';
import { startServer } from '../server/server.js';
import { openStore } from '../server/store.js';

const ROOT = path.join(import.meta.dirname, '..');
const BLOCKS = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', keep: true }, { id: 'c', label: 'C', folded: true }, { id: 'd', label: 'D', folds: false }];
const seen = (list) => list.map((b) => `${b.id}:${b.state}`).join(' ');

test('tu orden manda, y lo que no puede ser no pasa', () => {
  assert.equal(seen(arrange(BLOCKS)), 'a:shown b:shown c:folded d:shown');
  assert.equal(seen(arrange(BLOCKS, { order: ['d', 'c', 'b', 'a'], hidden: ['a', 'b'], folded: ['b', 'd'] })), 'd:shown c:shown b:shown a:hidden');
  // one that came with an update goes where its maker put it; one that is gone is not missed
  assert.equal(seen(arrange([...BLOCKS.slice(0, 2), { id: 'nuevo' }, ...BLOCKS.slice(2)], { order: ['c', 'b', 'ido', 'a', 'd'], folded: [] })), 'c:shown b:shown nuevo:shown a:shown d:shown');
  // never an empty screen, whatever it is given
  assert.equal(seen(arrange([{ id: 'x' }, { id: 'y' }], { hidden: ['x', 'y'] })), 'x:shown y:shown');
  for (const bad of [null, 3, [], { order: 'a', hidden: 7 }]) assert.equal(arrange(BLOCKS, bad).length, 4);
  // as it came is not yours
  assert.equal(fitLayout(BLOCKS, { order: ['a', 'b', 'c', 'd'], folded: ['c'] }), null);
  assert.deepEqual(fitLayout(BLOCKS, { folded: ['a', 'c'], main: 'otra' }, ['una']), { order: ['a', 'b', 'c', 'd'], hidden: [], folded: ['a', 'c'], main: '' });
});

test('las pantallas del juego y las de los plugins cumplen el contrato, y sus bloques existen de verdad', () => {
  const page = ['public/index.html', 'public/plugins.js', 'public/crew-ui.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8'));
  for (const [i, kind] of Object.keys(SCREENS).entries()) {
    assert.ok(checkScreen({ blocks: SCREENS[kind].map((b) => ({ ...b, label: 'x' })) }).ok, kind);
    for (const { id } of SCREENS[kind]) assert.match(page[i], new RegExp(`data-block="${id}"|'data-block': '${id}'|(block|part)\\('${id}'`), `${kind}: ${id}`);
  }
  const yt = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/youtube/plugin.json'), 'utf8'));
  assert.deepEqual(yt.screen.blocks.map((b) => b.id), eval(/TABS = (\[[^\]]*\])/.exec(fs.readFileSync(path.join(ROOT, 'plugins/youtube/client/desk.js'), 'utf8'))[1]));
  assert.match(checkManifest({ ...yt, screen: { blocks: [{ id: 'a' }, { id: 'a', label: 'x' }] } }).errors.join(), /label.*twice/);
});

for (const [name, repo] of [['memoria', () => memoryRepository()], ['la base', () => openStore(':memory:').records('layout')]]) {
  test(`lo tuyo se guarda aparte, se deshace y vuelve a como venía (${name})`, () => {
    let blocks = BLOCKS, n = 0;
    const kept = repo(), l = new Layouts({ repo: kept, screenOf: (id) => (id === 'x' ? { name: 'Equis', blocks, mains: [{ id: 'ir', label: 'Ir' }] } : null) });
    l.on('change', () => n++);
    assert.equal(l.change('nadie', { order: [] }).status, 404);
    for (const bad of [null, [], {}, { order: 'a' }, { hidden: ['a', 'a'] }, { main: 4 }]) assert.equal(l.change('x', bad).status, 400, JSON.stringify(bad));
    assert.equal(l.change('x', { undo: true }).status, 409);
    const { screen } = l.change('x', { order: ['c', 'a', 'b', 'd'], hidden: ['a', 'b'], main: 'ir' });
    assert.deepEqual([seen(screen.blocks), screen.main, screen.yours, screen.moved, screen.undo], ['c:shown a:hidden b:shown d:shown', 'ir', true, true, true]);
    l.change('x', { order: ['c', 'a', 'b', 'd'], hidden: ['a'], main: 'ir' });
    assert.equal(n, 1, 'lo mismo no es un cambio');
    // the character is updated: yours stays, with the new one in its place
    blocks = [...BLOCKS, { id: 'e', label: 'E' }];
    assert.equal(seen(l.get('x').blocks), 'c:shown a:hidden b:shown d:shown e:shown');
    assert.equal(l.change('x', { original: true }).screen.yours, false);
    assert.deepEqual(l.list(), []);
    assert.equal(l.change('x', { undo: true }).screen.main, 'ir');
    for (let i = 0; i < 30; i++) l.change('x', { folded: i % 2 ? ['a'] : ['a', 'e'] });
    assert.equal(kept.get('x').before.length, LAYOUTS.before);
    // damaged by hand: as if there were none
    kept.save({ id: 'x', layout: { order: 7 }, before: 'no' });
    assert.deepEqual([l.get('x').yours, l.get('x').undo], [false, false]);
  });
}

test('con tus palabras: propone sin guardar nada, y una respuesta rara no llega a la pantalla', async () => {
  const l = new Layouts({ screenOf: () => ({ name: 'X', blocks: BLOCKS, mains: [] }) });
  l.change('x', { order: ['d', 'a', 'b', 'c'] });
  const ask = (json, error) => proposeScreen({ text: 'esconde todo', screen: l.get('x'), base: BLOCKS }, async (q) => { assert.match(q.user, /esconde todo/); return error ? { ok: false, error } : { ok: true, json }; });
  const good = await ask({ say: 'Listo.', order: ['c', 'b', 'a', 'd'], hidden: ['a', 'b'], folded: [], main: 'inventada' });
  assert.deepEqual([good.ok, seen(good.blocks), good.main], [true, 'c:shown b:shown a:hidden d:shown', '']);
  assert.equal(seen((await ask({ say: '', order: ['a', 'b', 'c', 'd'], hidden: [], folded: ['c'], main: '' })).blocks), 'a:shown b:shown c:folded d:shown', 'como venía');
  for (const bad of [null, {}, { order: 'a' }, { order: [1] }]) assert.equal((await ask(bad)).status, 502);
  assert.equal((await ask(null, 'off')).status, 409);
  assert.equal((await proposeScreen({ text: ' ', screen: l.get('x'), base: BLOCKS }, () => assert.fail('no se pregunta'))).status, 400);
  assert.equal(l.get('x').blocks[0].id, 'd');
  assert.equal(screenOfCharacter({ kind: 'expert', name: 'x' }), null);
  assert.equal(checkLayout({ order: ['constructor'] }).ok, true);
});

test('con la oficina de verdad: sigue ahí al reiniciar, y cada personaje tiene la suya', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-screens-')), db = path.join(dir, 'office.db');
  const start = () => startServer({ port: 0, socket: null, db, weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, kernel: { autostart: false } });
  let s = await start();
  const api = async (method, p, body) => (await fetch(`${s.url}/v1/screens${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  try {
    assert.deepEqual((await api('GET', '')).screens, []);
    const yt = (await api('GET', '/plugin%3Ayoutube')).screen;
    assert.deepEqual([yt.blocks.map((b) => b.label), yt.mains], [['Buscar', 'Playlists', 'Galería', 'Artículos'], []]);
    assert.ok((await api('PUT', '/plugin%3Ayoutube', { order: ['articles', 'search', 'playlists', 'gallery'], hidden: ['gallery'] })).ok);
    const tomas = (await api('GET', '/plugin%3Asocial-media')).screen;
    assert.ok(tomas.mains.length && tomas.blocks[0].label);
    assert.ok((await api('PUT', '/plugin%3Asocial-media', { main: tomas.mains.at(-1).id })).screen.yours);
    assert.ok((await api('PUT', '/manager', { folded: ['lately', 'actions'] })).ok);
    assert.equal((await api('GET', '/crew%3Anadie')).ok, false);
    const before = (await api('GET', '')).screens;
    assert.deepEqual(before.map((x) => x.id), ['plugin:youtube', 'plugin:social-media', 'manager']);
    assert.equal(before[2].blocks.find((b) => b.id === 'actions').state, 'shown');
    await s.close();
    s = await start();
    assert.deepEqual((await api('GET', '')).screens, before);
  } finally { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
