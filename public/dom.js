// The one way the interface makes an element, for the parts that do not have theirs: a tag, its attributes (`class`,
// `text`, `on<event>` and anything else) and what goes inside. Null and false children are left out.
export function h(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (/^on[a-z]/.test(k)) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return e;
}

/**
 * Puts a list in `box` touching only what changed: what you are reading, pressing or looking at stays the same element, so
 * nothing blinks while the rest goes on.
 * @param items  [{ key, sign?, make: () => element, tune?: (element) => what changes in it all the time }]: made again when `sign` does
 * @returns whether anything was added, taken away or made again
 */
export function keep(box, items) {
  const had = (box.kept ??= new Map()), now = new Map();
  let changed = false, at = 0;
  for (const { key, sign = '', make, tune } of items) {
    let it = had.get(key);
    if (it?.sign !== sign || it.el.parentNode !== box) { it?.el.remove(); it = { sign, el: make() }; changed = true; }
    now.set(key, it); had.delete(key);
    tune?.(it.el);
  }
  const mine = new Set([...now.values()].map((x) => x.el));
  for (const e of [...box.children]) if (!mine.has(e)) { e.remove(); changed = true; }
  for (const el of mine) { if (box.children[at] !== el) { box.insertBefore(el, box.children[at] || null); changed = true; } at++; }
  box.kept = now;
  return changed;
}
/** Writes a text only if it is another one (`dataset.said`: an engine may have drawn over it). */
export const put = (el, text = '') => { if (el.dataset.said !== text) { el.dataset.said = text; el.textContent = text; } };

/**
 * A dialog of the game with its head (its name and its ✕), its body and its foot. It is made the first time it opens,
 * so a feature brings its own without a line in index.html. `app` and `who`: what it is, for the engines (dialogs.js): { dlg, body, foot, open(), close(), get isOpen() }.
 */
export function sheetDialog({ id, title, closeLabel, className = '', app = '', who = '' }) {
  let it = null;
  const make = () => {
    const x = h('button', { type: 'button', class: 'brief-x', 'aria-label': closeLabel(), onclick: () => dlg.close(), text: '✕' });
    const name = h('h2', { id: `${id}-title` });
    const body = h('div', { class: 'brief-body' }), foot = h('footer', { class: 'brief-foot' });
    const dlg = h('dialog', { id, class: `brief ${className}`.trim(), 'data-app': app || null, 'data-who': who || null, 'aria-labelledby': `${id}-title` }, h('div', { class: 'work-card' }, h('header', { class: 'brief-head' }, h('span', { class: 'pin', 'aria-hidden': 'true' }), name, x), body, foot));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    return { dlg, name, body, foot };
  };
  return {
    get body() { return (it ??= make()).body; },
    get foot() { return (it ??= make()).foot; },
    get dlg() { return (it ??= make()).dlg; },
    get isOpen() { return !!it?.dlg.open; },
    open() { it ??= make(); it.name.textContent = title(); if (!it.dlg.open) it.dlg.showModal(); return it; },
    close() { it?.dlg.close(); },
  };
}
