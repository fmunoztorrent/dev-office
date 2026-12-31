// The dialogs in pages of a phone (public/pages.js): which page you are in, and that every list that opens something is
// one, with its ← and its rules in style.css.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPages, pageFor } from '../public/pages.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** The little of an element that pages.js uses. */
function node(tag = 'div') {
  const cls = new Set(), on = {};
  const e = {
    tag, children: [], hidden: false, scrollTop: 9, parentElement: null, attrs: {}, textContent: '',
    classList: { toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    get childElementCount() { return e.children.length; },
    append(...x) { for (const c of x) { e.children.push(c); c.parentElement = e; } }, prepend(x) { e.children.unshift(x); x.parentElement = e; }, after(x) { e.next = x; },
    setAttribute(k, v) { e.attrs[k] = v; }, addEventListener(k, f) { on[k] = f; }, fire: (k, x) => on[k]?.(x),
    getClientRects: () => (e.hidden ? [] : [1]), focus() { e.focused = true; }, querySelector: () => e.children[0] || null,
  };
  return e;
}
function dialogOf() {
  const d = node('dialog'), head = node('header');
  d.append(head); d.ownerDocument = { createElement: node, activeElement: null }; d.querySelector = () => head;
  return { d, head };
}

test('with nothing to pick, the page is what the detail says about it', () => {
  assert.equal(pageFor('list', ['list', 'detail'], 'list', false), 'list');
  assert.equal(pageFor('list', ['list', 'detail'], 'list', true), 'detail');
  assert.equal(pageFor('nope', ['a', 'b'], '', false), 'a');
});

test('a list opens what you pick over it, and ← or Esc come back', () => {
  const { d, head } = dialogOf(), list = node('ul'), detail = node('section'), box = node();
  box.append(list, detail); list.append(node('li'));
  let left = 0;
  const pages = createPages({ dialog: d, pages: { list: [list], detail: [detail] }, back: 'list', word: () => 'Back', onBack: () => { left += 1; } });
  const arrow = head.children[0];
  assert.deepEqual([pages.at, arrow.hidden, detail.classList.contains('page-off')], ['list', true, true]);
  pages.go('detail');
  assert.deepEqual([pages.at, arrow.hidden, arrow.attrs['aria-label'], list.classList.contains('page-off'), detail.scrollTop], ['detail', false, 'Back', true, 0]);
  let stopped = false;
  d.fire('cancel', { target: d, preventDefault() { stopped = true; } });
  assert.deepEqual([pages.at, stopped, left], ['list', true, 1]);
  pages.go('detail'); arrow.onclick();
  assert.deepEqual([pages.at, left], ['list', 2], 'what was half done is let go');
  // in the list, Esc closes the dialog, as always
  stopped = false; d.fire('cancel', { target: d, preventDefault() { stopped = true; } });
  assert.equal(stopped, false);
  // nothing left in the list: what the detail says, and nowhere to go back to
  list.children.length = 0; pages.refresh();
  assert.deepEqual([pages.at, arrow.hidden], ['detail', true]);
});

test('the parts of a dialog are a tab each', () => {
  const { d, head } = dialogOf(), a = node(), b = node();
  const pages = createPages({ dialog: d, pages: { a: [a], b: [b] }, label: (id) => id.toUpperCase() });
  const tabs = head.next.children;
  assert.deepEqual(tabs.map((x) => [x.textContent, x.attrs['aria-selected']]), [['A', 'true'], ['B', 'false']]);
  tabs[1].onclick();
  assert.deepEqual([pages.at, a.classList.contains('page-off'), tabs[1].attrs['aria-selected']], ['b', true, 'true']);
});

test('only a narrow screen has pages', () => {
  const css = read('public/style.css');
  assert.match(css, /\.page-back, \.page-tabs \{ display: none; \}/);
  assert.equal(css.match(/\.page-off \{/g).length, 1);
  assert.match(css, /@media \(max-width: 720px\) \{\s*\.page-off \{ display: none !important; \}/);
  for (const f of ['floors-ui', 'loops-ui', 'services-ui', 'e2e-ui', 'crew-ui', 'board-ui', 'contacts-ui']) assert.match(read(`public/${f}.js`), /createPages\(\{/, f);
});
