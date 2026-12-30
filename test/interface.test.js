// The base interface as data (public/interface.js): what an engine may take over, every button of the game as an
// action, and how the game gives its parts away and takes them back.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ACTIONS, PLACES, OVERRIDES, EMPTY_STATE, NO_UI, MORE_BUTTON, TWICE, createInterface } from '../public/interface.js';
import { moreOf } from '../public/more-ui.js';
import { checkFrame, fixedAt, narrow, narrowRules } from '../public/frame.js';
import { t, ta } from '../public/i18n.js';
import { checkEngineManifest } from '../public/sdk/manifest.js';
import { defineRenderer, createRenderer, createHost } from '../public/sdk/index.js';
import { fakeCanvas } from '../public/sdk/conformance.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = read('public/index.html'), css = read('public/style.css'), main = read('public/main.js');

test('cada botón del juego es una acción: uno nuevo no se le olvida a un motor con su propia interfaz', () => {
  const covered = new Set(OVERRIDES.controls.map((s) => s.slice(1)));
  const known = new Set(ACTIONS.flatMap((a) => [a.button, a.chip]).filter(Boolean));
  const hud = [...html.matchAll(/<button id="([\w-]+)" class="([^"]*)"/g)].filter(([, , cls]) => /\bhud-btn\b|\bsvc-chip\b|\bask-chip\b/.test(cls)).map((m) => m[1]);
  assert.ok(hud.length >= 8, hud.join());
  for (const id of hud) assert.ok(id === MORE_BUTTON || known.has(id), `#${id} no tiene su acción en public/interface.js`);
  for (const id of known) assert.ok(html.includes(`id="${id}"`), `#${id} ya no existe`);
  // and what an engine hides is hidden whole, by the same list the stylesheet has
  for (const [part, list] of Object.entries(OVERRIDES)) for (const sel of list) {
    assert.ok(html.includes(`id="${sel.slice(1)}"`), sel);
    const rule = css.split('\n').find((l) => l.includes(`data-own~="${part}"]`) && l.includes(sel));
    assert.ok(rule, `${sel} no se esconde con ${part}`);
  }
  assert.ok(covered.has('dock'));
  // the page does every one of them, and each has its texts
  const block = main.slice(main.indexOf('actions: {'), main.indexOf('read: () => ({'));
  for (const a of ACTIONS) {
    assert.match(block, new RegExp(`\\n    ${a.id}: \\{ run`), a.id);
    assert.equal(ta(`interface.actions.${a.id}`).length, 2, a.id);
    assert.ok(t(`interface.actions.${a.id}.0`).length <= 12, `${a.id}: un nombre corto`);
  }
  // its keys are the page's
  for (const a of ACTIONS) if (a.key) assert.ok(main.includes(`k === '${a.key}'`) || main.includes(`e.key === '${a.key}'`), `la tecla ${a.key} de ${a.id}`);
  assert.equal(new Set(ACTIONS.map((a) => a.id)).size, ACTIONS.length);
});

test('en un celular: un botón principal, pocos a la vista y el resto en «Más»; la página cumple lo mismo que les dice a los motores', () => {
  const at = (place) => ACTIONS.filter((a) => (a.place || 'more') === place);
  assert.equal(at('main').length, PLACES.main);
  assert.ok(at('sight').length > 0 && at('sight').length <= PLACES.sight);
  for (const a of ACTIONS) assert.ok(Object.hasOwn(PLACES, a.place || 'more'), a.id);
  const dock = html.slice(html.indexOf('id="dock"'));
  const inDock = [...dock.slice(0, dock.indexOf('</div>')).matchAll(/<button id="([\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(new Set(inDock), new Set([...at('sight').map((a) => a.button), MORE_BUTTON]));
  const ui = createInterface({ actions: Object.fromEntries(ACTIONS.map((a) => [a.id, { run() {} }])), read: () => ({}), t: (k) => k });
  assert.deepEqual(ui.state().actions.filter((a) => a.place !== 'more').map((a) => [a.id, a.place]), [['prompt', 'main'], ['ideas', 'sight'], ['contacts', 'sight'], ['activity', 'sight']]);
});

test('«Más» tiene, explicado, todo lo que no está a la vista: una acción nueva llega sola', () => {
  const state = ACTIONS.map((a) => ({ ...a, label: a.id, hint: '', count: 0, hidden: a.id === 'e2e', on: false }));
  const shown = ['prompt', 'ideas', 'contacts', 'activity', 'settings'];
  const got = moreOf(state, shown).flatMap((g) => g.actions.map((a) => a.id));
  const opened = Object.keys(TWICE);
  assert.deepEqual(new Set([...got, ...shown, ...opened, 'e2e']), new Set(ACTIONS.map((a) => a.id)), 'nada se pierde');
  assert.equal(new Set(got).size, got.length);
  // what is shown has its button in sight
  for (const id of shown) assert.ok(ACTIONS.find((a) => a.id === id).button, id);
  assert.deepEqual(moreOf([...state, { id: 'nueva', group: 'work', label: 'Nueva', hint: '' }], shown)[0].actions.at(-1).id, 'nueva');
  // without its tabs, the map room is the way in
  assert.ok(moreOf(state.filter((a) => a.id !== 'orders'), shown).flatMap((g) => g.actions).some((a) => a.id === 'maproom'));
});

/** Just enough page for own(). */
function fakePage(t) {
  const attrs = () => { const m = new Map(); return { m, setAttribute: (k, v) => m.set(k, v), getAttribute: (k) => m.get(k) ?? null, toggleAttribute: (k, on) => (on ? m.has(k) || m.set(k, '') : m.delete(k)) }; };
  const links = [], before = [globalThis.document, globalThis.requestAnimationFrame], frames = [];
  globalThis.document = { documentElement: attrs(), head: { append: (x) => links.push(x) }, createElement: () => ({ ...attrs(), remove() { links.splice(links.indexOf(this), 1); } }) };
  globalThis.requestAnimationFrame = (fn) => frames.push(fn);
  t.after(() => { [globalThis.document, globalThis.requestAnimationFrame] = before; });
  return { screen: attrs(), links, root: globalThis.document.documentElement, frame: () => frames.splice(0).forEach((f) => f()) };
}

test('el estado y las acciones: lo que un motor ve y lo que puede pedir', (tt) => {
  const page = fakePage(tt), did = [];
  let asking = [];
  const go = () => did.push('answer');
  const gui = createInterface({
    t,
    actions: { board: { run: (x) => did.push(['board', x]) }, prompts: { run: () => did.push('prompts'), count: () => asking.length, hidden: () => !asking.length }, departments: { run() {}, go: (id) => did.push(['office', id]) } },
    read: () => ({ lang: 'es', offices: [{ id: 'main', name: 'Desarrollo' }], attention: asking }),
  });
  let told = 0;
  const off = gui.on(() => told++);
  assert.deepEqual(gui.state().actions.map((a) => [a.id, a.hidden, a.count]), [['board', false, 0], ['prompts', true, 0], ['departments', false, 0]]);
  assert.equal(gui.state().actions[0].label, 'Tareas');
  assert.equal(gui.run('prompts'), false, 'escondida, no se pide');
  asking = [{ key: 'p:1', who: 'Claude', what: '¿Sigo?', since: 1, label: 'Responder', go }];
  gui.changed(); gui.changed(); page.frame();
  assert.equal(told, 1, 'muchos cambios se avisan una vez');
  assert.deepEqual(gui.state().attention, [{ key: 'p:1', who: 'Claude', what: '¿Sigo?', since: 1, label: 'Responder', person: null }]);
  assert.deepEqual([gui.run('prompts'), gui.run('answer', 'p:1'), gui.run('answer', 'otra'), gui.run('office', 'main'), gui.run('office', 'x'), gui.run('toString')], [true, true, false, true, false, false]);
  assert.deepEqual(did, ['prompts', 'answer', ['office', 'main']]);
  off(); gui.changed(); page.frame();
  assert.equal(told, 1);
});

test('desde otra parte: lo que se hace en el computador se ve y dice dónde, y nunca se hace desde ahí', () => {
  const did = [], told = []; let away = true;
  const gui = createInterface({ t, away: () => away, elsewhere: (a) => told.push(a), actions: { invite: { run: () => did.push('invite') }, contacts: { run: () => did.push('contacts') } }, read: () => ({}) });
  assert.equal(gui.state().away, true);
  assert.deepEqual(gui.state().actions.map((a) => [a.id, a.at, a.hidden]).sort(), [['contacts', '', false], ['invite', 'computer', false]]);
  assert.deepEqual([gui.run('invite'), gui.run('contacts')], [true, true]);
  assert.deepEqual([did, told], [['contacts'], [{ id: 'invite', label: t('interface.actions.invite.0') }]]);
  // «Más» los junta al final, y en el computador cada uno está con los suyos
  const all = [{ id: 'invite', group: 'people', at: 'computer' }, { id: 'contacts', group: 'people' }], groups = (x) => moreOf(all, [], x).map((g) => [g.id, g.actions.map((b) => b.id)]);
  assert.deepEqual(groups(true), [['people', ['contacts']], ['computer', ['invite']]]);
  assert.deepEqual(groups(false), [['people', ['invite', 'contacts']]]);
  away = false; gui.run('invite');
  assert.deepEqual(did, ['contacts', 'invite']);
});

test('los ajustes en una pantalla angosta: una lista, como en un celular, y cada sección es una página', () => {
  const code = read('public/settings-ui.js');
  assert.match(code, /'#settings'/); assert.doesNotMatch(html, /id="cfg-jump"/, 'ya no hay un menú desplegable para llegar');
  assert.match(css, /\.cfg\[data-home\] \.cfg-nav \{ display: grid; grid-auto-rows: max-content/, 'ningún grupo aplasta al otro');
  assert.doesNotMatch(css, /\.cfg-group \{[^}]*overflow: hidden/);
  // desde otra parte, ningún camino (el menú, un enlace, una dirección) abre lo que se hace en el computador
  for (const way of [/if \(tab && saidThere\(section\)\) return;/, /SETTINGS_SECTIONS\.includes\(id\) && saidThere\(id\)/, /!SETTINGS_SECTIONS\.includes\(section\) \|\| saidThere\(section\)/]) assert.match(code, way);
});

test('ceder partes y recuperarlas: al irse el motor, todo vuelve a ser del juego', (tt) => {
  const page = fakePage(tt);
  const gui = createInterface({ t, actions: {}, read: () => ({}) });
  assert.deepEqual(gui.own(page.screen, { id: 'x3', overrides: ['controls', 'look'], look: '/engines/x3/client/look.css' }), { look: true });
  assert.equal(page.screen.getAttribute('data-own'), 'controls look');
  assert.equal(page.root.getAttribute('data-look'), 'x3');
  assert.equal(page.links.length, 1);
  gui.own(page.screen, { id: 'x3', overrides: ['controls', 'look'], look: '/engines/x3/client/look.css' });
  assert.equal(page.links.length, 1);
  assert.deepEqual(gui.own(page.screen, { id: 'canvas', overrides: [] }), { look: false });
  assert.deepEqual([page.screen.getAttribute('data-own'), page.root.getAttribute('data-look'), page.links.length, gui.owner], [null, null, 0, null]);
});

test('el manifiesto y el SDK: sólo lo que la interfaz base define', () => {
  const ok = { id: 'voxel', sdk: 1, version: '1.0.0', name: 'Voxel', description: 'x', views: ['vista'] };
  assert.equal(checkEngineManifest({ ...ok, overrides: ['controls', 'look'], look: 'client/look.css' }).ok, true);
  assert.match(checkEngineManifest({ ...ok, overrides: ['settings'] }).errors.join(), /overrides/);
  assert.match(checkEngineManifest({ ...ok, overrides: ['toString'] }).errors.join(), /overrides/);
  assert.match(checkEngineManifest({ ...ok, overrides: ['look'] }).errors.join(), /look/);
  assert.match(checkEngineManifest({ ...ok, overrides: ['look'], look: '../style.css' }).errors.join(), /look/);
  assert.throws(() => defineRenderer({ id: 'voxel', create() {}, overrides: ['todo'] }), /overrides/);
  const host = createHost(fakeCanvas());
  assert.equal(host.ui, NO_UI);
  assert.deepEqual(host.ui.state(), EMPTY_STATE);
  assert.throws(() => createRenderer({ id: 'voxel', overrides: ['portraits'], create: () => ({ draw() {} }) }, host), /portrait/);
});

test('un lugar del motor para lo que abre el juego: qué se acepta, y las reglas de una pantalla angosta', () => {
  assert.deepEqual(checkFrame({ width: 360.4, height: 700, radius: [0, 0, 20, 20], transform: 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,-3.5e-7,2,0,1) translate(0px, 44px)' }),
    { width: 360, height: 700, radius: '0.0px 0.0px 20.0px 20.0px', transform: 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,-3.5e-7,2,0,1) translate(0px, 44px)' });
  for (const bad of [null, {}, { width: 100, height: 700 }, { width: 360, height: NaN }, { width: Infinity, height: 700 }, { width: 360, height: 700, transform: 'none; background: url(x)' }]) assert.equal(checkFrame(bad), null);
  // (an iPhone with its keyboard up, as measured: it scrolls 116 and what is fixed does not know)
  assert.deepEqual(fixedAt({ pageLeft: 0, pageTop: 116, offsetLeft: 0, offsetTop: 116 }, { scrollX: 0, scrollY: 116 }), { x: 0, y: -116 });
  assert.deepEqual(fixedAt({ pageLeft: 0, pageTop: 40, offsetLeft: 0, offsetTop: 0 }, { scrollX: 0, scrollY: 40 }), { x: 0, y: 0 });
  assert.equal(narrow('(max-width: 720px)', 360), true);
  assert.equal(narrow('screen and (max-width: 720px)', 721), false);
  assert.equal(narrow('(max-width: 720px) and (orientation: landscape)', 360), false);
  assert.equal(narrow('(prefers-reduced-motion: reduce)', 360), false);
  const rule = (selectorText, cssText) => ({ selectorText, style: { cssText } });
  const css = narrowRules([
    { cssRules: [rule('.a', 'color: red;'), { media: { mediaText: '(max-width: 600px)' }, cssRules: [rule('.b, .c', 'padding: 0px;')] }, { media: { mediaText: '(min-width: 900px)' }, cssRules: [rule('.d', 'top: 0px;')] }] },
    { get cssRules() { throw new Error('SecurityError'); } },
  ], 360);
  assert.match(css, /:is\(\.b, \.c\) \{ padding: 0px; \}/);
  assert.doesNotMatch(css, /\.a|\.d/);
});

test('lo abierto: se sabe qué hay, se cierra lo de arriba, y el lugar se devuelve al irse el motor', (tt) => {
  const page = fakePage(tt), open = { feed: true, sheet: true }, frames = [], people = [];
  const panel = (id) => ({ open: () => open[id], close: () => { open[id] = false; } });
  const gui = createInterface({ t, actions: {}, read: () => ({}), person: (id) => people.push(id), panels: { feed: panel('feed'), sheet: panel('sheet') }, frame: { set: (p) => { frames.push(p); return !!p; } } });
  assert.deepEqual(gui.opened(), ['feed', 'sheet']);
  assert.equal(gui.close(), true); assert.deepEqual(gui.opened(), ['feed']);
  assert.equal(gui.close(), true); assert.equal(gui.close(), false);
  assert.equal(gui.run('person', 'qa'), true); assert.equal(gui.run('person'), false); assert.deepEqual(people, ['qa']);
  gui.own(page.screen, { id: 'x3', overrides: ['controls'] }); frames.length = 0;
  assert.equal(gui.frame({ width: 300, height: 500 }), true);
  gui.own(page.screen, { id: 'canvas', overrides: [] });
  assert.equal(frames.at(-1), null);
  assert.deepEqual([NO_UI.opened(), NO_UI.close(), NO_UI.frame()], [[], false, false]);
});
