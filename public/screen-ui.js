// The screen of each character as you want it (server/domain/layouts.js keeps it, public/sdk/screen.js is the contract). The
// game draws a screen as always and marks its parts with `data-block`; this puts them in your order, folds or hides them, and
// adds the button to arrange them. By hand or in your words, on the computer; on a phone you only see how it is.
//
//   dress(root, id)   root's blocks as you want that character's (id null: as they come, without the button)
//   mainOf(id)        the action you want first ('' none)

import { h, sheetDialog } from './dom.js';
import { t } from './i18n.js';
import { netError } from './net.js';
import { PHONE } from './pan.js';
import { STATES } from './sdk/screen.js';

const S = (k, v) => t(`screens.ui.${k}`, v);
const api = (method, path = '', body) => fetch(`/v1/screens${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

const came = new WeakMap(); // a parent → its blocks' ids as the game drew them

/** Puts the marked elements in the places they have among them; what is not marked does not move. */
function order(parent, nodes, ids) {
  const rank = (n) => { const i = ids.indexOf(n.dataset.block); return i < 0 ? ids.length : i; };
  const next = [...nodes].sort((a, b) => rank(a) - rank(b));
  if (next.every((n, i) => n === nodes[i])) return;
  const places = nodes.map((n) => { const c = document.createComment(''); parent.replaceChild(c, n); return c; });
  places.forEach((c, i) => parent.replaceChild(next[i], c));
}

function arrangeNodes(root, screen, opened) {
  const blocks = screen?.blocks || null;
  for (const b of root.querySelectorAll('.scr-fold')) b.remove();
  const by = new Map();
  for (const n of root.querySelectorAll('[data-block]')) by.set(n.parentElement, [...(by.get(n.parentElement) || []), n]);
  for (const [parent, nodes] of by) {
    if (!came.has(parent)) came.set(parent, nodes.map((n) => n.dataset.block));
    order(parent, nodes, screen?.moved ? blocks.map((b) => b.id) : came.get(parent));
    for (const n of nodes) {
      const b = blocks?.find((x) => x.id === n.dataset.block), state = b?.state || 'shown';
      n.classList.toggle('scr-off', state === 'hidden');
      if (n.tagName === 'DETAILS') { if (b) n.open = state !== 'folded' || opened.has(b.id); n.classList.remove('scr-shut'); continue; }
      n.classList.toggle('scr-shut', state === 'folded' && !opened.has(b.id));
      if (state !== 'folded') continue;
      const button = h('button', { type: 'button', class: 'scr-fold', 'aria-expanded': String(opened.has(b.id)), text: b.label, onclick: () => {
        const shut = n.classList.toggle('scr-shut');
        button.setAttribute('aria-expanded', String(!shut));
        if (shut) opened.delete(b.id); else opened.add(b.id);
      } });
      parent.insertBefore(button, n);
    }
  }
}

export function createScreens() {
  let yours = new Map(); // character id → its screen, only the ones you changed
  const opened = new Map(), live = new Map(); // what you unfolded, by character; root → whose screen it is now
  const box = sheetDialog({ id: 'screen-edit', app: 'settings', who: 'manager', className: 'scr-dlg', title: () => S('title', { name: st.screen?.name || '' }), closeLabel: () => t('settings.close') });
  const st = { screen: null, blocks: [], main: '', say: '', busy: false };
  const problem = h('p', { class: 'b-problem', role: 'status' });

  function dress(root, id) {
    if (!root) return;
    live.set(root, id);
    if (id && !opened.has(id)) opened.set(id, new Set());
    arrangeNodes(root, id ? yours.get(id) || null : null, opened.get(id) || new Set());
    const head = root.querySelector('.sheet-head, .brief-head, .lp-head');
    if (!head) return;
    let edit = head.querySelector('.scr-edit');
    if (!edit) { edit = h('button', { type: 'button', class: 'scr-edit' }, h('span', { 'aria-hidden': 'true', text: '✏️' })); head.insertBefore(edit, head.querySelector('.brief-x, .sheet-x')); }
    edit.hidden = !id || matchMedia(PHONE).matches;
    edit.title = S('open'); edit.setAttribute('aria-label', S('open'));
    edit.onclick = () => open(id);
  }

  async function refresh() {
    const out = await api('GET');
    if (!Array.isArray(out.screens)) return;
    yours = new Map(out.screens.map((s) => [s.id, s]));
    for (const [root, id] of [...live]) if (root.isConnected) dress(root, id); else live.delete(root);
  }

  // ---------------------------------------------------------------- arranging one

  async function open(id) {
    const out = await api('GET', `/${encodeURIComponent(id)}`);
    problem.textContent = out.screen ? '' : out.error || '?';
    take(out.screen || null);
    render();
    box.open();
  }
  function take(screen) { Object.assign(st, { screen, blocks: (screen?.blocks || []).map((b) => ({ ...b })), main: screen?.main || '', say: '' }); }

  const button = (text, onclick, cls) => h('button', { type: 'button', class: cls, text, onclick, disabled: st.busy });
  /** Keeps it, and closes: what you see behind is already how you left it. */
  async function keep(body, stay = false) {
    st.busy = true; problem.textContent = ''; render();
    const out = await api('PUT', `/${encodeURIComponent(st.screen.id)}`, body);
    st.busy = false;
    if (!out.ok) { problem.textContent = out.error || '?'; render(); return; }
    take(out.screen);
    await refresh();
    if (stay) render(); else box.close();
  }
  const layout = () => { const of = (s) => st.blocks.filter((b) => b.state === s).map((b) => b.id); return { order: st.blocks.map((b) => b.id), hidden: of('hidden'), folded: of('folded'), main: st.main }; };

  async function propose(input) {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    st.busy = true; problem.textContent = ''; st.say = S('thinking'); render(text);
    const out = await api('POST', `/${encodeURIComponent(st.screen.id)}/propose`, { text });
    st.busy = false; st.say = '';
    if (out.ok) { st.blocks = out.blocks; st.main = out.main; st.say = out.say; } else problem.textContent = out.error || '?';
    render(out.ok ? '' : text);
  }

  function row(b, i) {
    const move = (by) => () => {
      const [x] = st.blocks.splice(i, 1);
      st.blocks.splice(i + by, 0, x);
      render(null);
      const again = box.body.querySelectorAll('.scr-row')[i + by], all = [...again.querySelectorAll('.scr-move')];
      (all[by < 0 ? 0 : 1].disabled ? all[by < 0 ? 1 : 0] : all[by < 0 ? 0 : 1]).focus();
    };
    const arrow = (sign, by, key) => h('button', { type: 'button', class: 'scr-move', text: sign, 'aria-label': S(key, { block: b.label }), title: S(key, { block: b.label }), disabled: st.busy || !st.blocks[i + by], onclick: move(by) });
    const how = b.keep ? h('small', { class: 'scr-keep', text: S('keep') })
      : h('select', { 'aria-label': S('how', { block: b.label }), disabled: st.busy, onchange: (e) => { b.state = e.target.value; e.target.closest('li').className = `scr-row ${b.state}`; } },
        STATES.filter((s) => s !== 'folded' || b.folds !== false).map((s) => h('option', { value: s, text: S(`state.${s}`), selected: s === b.state })));
    return h('li', { class: `scr-row ${b.state}` }, arrow('↑', -1, 'up'), arrow('↓', 1, 'down'), h('b', { text: b.label }), how);
  }

  /** `text`: what the box of words says; null, what it said. */
  function render(text = '') {
    const was = box.body.querySelector('.scr-words input')?.value || '';
    if (!st.screen) { box.body.replaceChildren(problem); box.foot.replaceChildren(); return; }
    const words = h('input', { type: 'text', maxlength: 1000, placeholder: S('wordsHint', { block: st.blocks.at(-1)?.label || '' }), 'aria-label': S('words'), disabled: st.busy });
    words.value = text ?? was;
    box.body.replaceChildren(...[
      h('ol', { class: 'scr-list' }, st.blocks.map(row)),
      st.screen.mains.length ? h('label', { class: 'note' }, h('span', { text: S('main') }), h('select', { disabled: st.busy, onchange: (e) => { st.main = e.target.value; } },
        h('option', { value: '', text: S('mainNone') }), st.screen.mains.map((m) => h('option', { value: m.id, text: m.label, selected: m.id === st.main })))) : null,
      h('form', { class: 'note', onsubmit: (e) => { e.preventDefault(); propose(words); } }, h('span', { text: S('words') }), h('div', { class: 'scr-words' }, words, h('button', { type: 'submit', class: 'btn ghost', text: S('propose'), disabled: st.busy }))),
      st.say ? h('p', { class: 'scr-said', role: 'status', text: st.say }) : null, problem].filter(Boolean));
    box.foot.replaceChildren(...[
      st.screen.undo ? button(S('undo'), () => keep({ undo: true }, true), 'btn ghost') : null,
      st.screen.yours ? button(S('original'), () => keep({ original: true }, true), 'btn ghost') : null,
      button(S('save'), () => keep(layout()), 'btn')].filter(Boolean));
  }

  return { dress, refresh, open, mainOf: (id) => yours.get(id)?.main || '', blocksOf: (id) => yours.get(id)?.blocks || null };
}
