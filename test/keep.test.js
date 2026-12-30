// Lists that change while you look at them (keep, public/dom.js): only what changed is touched, so nothing blinks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keep, put } from '../public/dom.js';

/** The little of an element that `keep` uses. */
class Box {
  children = []; parentNode = null; dataset = {}; moves = 0;
  insertBefore(e, next) { e.remove(); const i = next ? this.children.indexOf(next) : this.children.length; this.children.splice(i, 0, e); e.parentNode = this; this.moves++; }
  remove() { const p = this.parentNode; if (p) { p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } }
}
const list = (box, names, tuned = []) => keep(box, names.map(([key, sign]) => ({ key, sign, make: () => Object.assign(new Box(), { key, sign }), tune: () => tuned.push(key) })));

test('lo que no cambió es el mismo elemento, aunque el resto siga', () => {
  const box = new Box(), tuned = [];
  assert.equal(list(box, [['a', '1'], ['b', '1']]), true);
  const [a, b] = box.children, moves = box.moves;
  assert.equal(list(box, [['a', '1'], ['b', '1']], tuned), false, 'nada que tocar');
  assert.deepEqual([box.children[0] === a, box.children[1] === b, box.moves, tuned], [true, true, moves, ['a', 'b']]);
  assert.equal(list(box, [['a', '1'], ['b', '2'], ['c', '1']]), true);
  assert.equal(box.children[0], a);
  assert.deepEqual(box.children.map((e) => e.key + e.sign), ['a1', 'b2', 'c1']);
});

test('cambian de orden, se van y vuelven', () => {
  const box = new Box();
  list(box, [['a'], ['b'], ['c']]);
  const [a, , c] = box.children;
  list(box, [['c'], ['a']]);
  assert.deepEqual([box.children.length, box.children[0] === c, box.children[1] === a], [2, true, true]);
  list(box, []);
  assert.equal(box.children.length, 0);
  list(box, [['a']]);
  assert.equal(box.children.length, 1);
});

test('un texto se escribe sólo si es otro', () => {
  let n = 0;
  const e = { dataset: {}, set textContent(_) { n++; } };
  put(e, 'x'); put(e, 'x'); put(e, 'y');
  assert.equal(n, 2);
});
