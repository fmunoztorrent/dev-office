// What you choose goes with you (public/carried.js): from one screen to the next one, through the office; and nothing you
// chose is lost while the office is away or will not let this screen save.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_KEEP, createCarried } from '../public/carried.js';
import { openStore } from '../server/store.js';

const box = (all = {}) => ({ all, getItem: (k) => all[k] ?? null, setItem: (k, v) => { all[k] = String(v); }, removeItem: (k) => { delete all[k]; } });
/** An office with its real settings, and a screen of it. */
const office = () => { const store = openStore(':memory:'); return { store, prefs: () => store.getPrefs(), save: async (p) => store.setPrefs(p).ok }; };

test('lo que eliges en una pantalla está en la otra', async () => {
  const o = office(), phone = createCarried({ store: box(), save: o.save }), pc = createCarried({ store: box(), save: o.save });
  phone.take(o.prefs()); pc.take(o.prefs());
  await phone.set('voice', 'always'); await phone.set('alerts', { sound: false, notify: false }); phone.of('paper').set('camera', 'eyes');
  await new Promise((r) => setTimeout(r, 5));
  const heard = []; pc.on((k) => heard.push(k)); pc.of('paper').on(() => heard.push('paper'));
  pc.take(o.prefs());
  assert.deepEqual([pc.get('voice'), pc.get('alerts').sound, pc.of('paper').get('camera'), pc.of('other').get('camera', 'x')], ['always', false, 'eyes', 'x']);
  assert.deepEqual(heard.sort(), ['alerts', 'kept', 'paper', 'voice']);
  heard.length = 0; pc.take(o.prefs());
  assert.deepEqual(heard, [], 'lo mismo otra vez no es un cambio');
});

test('sin oficina, o quien sólo mira: vale en este aparato, y llega cuando se puede', async () => {
  const o = office(), here = box(); let up = false;
  const c = createCarried({ store: here, save: async (p) => (up ? o.save(p) : false) });
  await c.set('voice', 'off');
  const again = createCarried({ store: here, save: async (p) => (up ? o.save(p) : false) });
  assert.equal(again.get('voice'), 'off', 'sigue después de recargar');
  up = true; again.take(o.prefs());
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([again.get('voice'), o.prefs().voice], ['off', 'off']);
});

test('lo que un navegador tenía de antes se conserva, pero no pisa lo que ya elegiste en la oficina', async () => {
  const o = office(), old = () => box({ 'dto.alerts': '{"sound":false,"notify":true}' });
  const a = createCarried({ store: old(), save: o.save }); a.take(o.prefs()); await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(o.prefs().alerts, { sound: false, notify: true });
  await a.set('alerts', { sound: true, notify: true });
  const b = createCarried({ store: old(), save: o.save }); b.take(o.prefs()); await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([b.get('alerts'), o.prefs().alerts], [{ sound: true, notify: true }, { sound: true, notify: true }]);
});

test('algo dañado, o donde nada se guarda: empieza como nuevo y no se cae', async () => {
  for (const v of ['{', '[]', '7', '{"alerts":5,"voice":{},"kept":[],"apart":"x"}']) assert.deepEqual(createCarried({ store: box({ 'dto.carried': v }) }).get('voice'), 'reply', v);
  const shut = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() {} };
  const c = createCarried({ store: shut, save: async () => { throw new Error('caída'); } });
  await c.set('voice', 'off'); assert.equal(c.get('voice'), 'off');
  const k = c.of('paper'); k.set('sound', true); k.set('sound', null); assert.equal(k.get('sound', 'nada'), 'nada');
  const mine = NO_KEEP(); mine.set('a', 1); assert.deepEqual([mine.get('a'), mine.get('b', 2)], [1, 2]);
});

test('la oficina sólo guarda lo que entiende, y un motor no llena la base', () => {
  const { store } = office();
  for (const bad of [{ voice: 'gritos' }, { alerts: 'sí' }, { alerts: { sound: 'fuerte' } }, { kept: [] }, { kept: { paper: 'x' } }, { kept: { paper: { a: { b: 1 } } } }, { kept: { paper: { a: 'x'.repeat(5000) } } }]) assert.equal(store.setPrefs(bad).ok, false, JSON.stringify(bad).slice(0, 80));
  assert.ok(store.setPrefs({ kept: { paper: { a: 1, b: 'x', c: true } } }).ok);
  assert.ok(store.setPrefs({ kept: { paper: { a: null } } }).ok);
  assert.deepEqual(store.getPrefs().kept.paper, { b: 'x', c: true });
  const many = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`k${i}`, i]));
  assert.equal(store.setPrefs({ kept: { paper: many } }).ok, false);
});
