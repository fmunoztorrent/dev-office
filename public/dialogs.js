// What the game opens, described: so an engine can dress a dialog as something of its world without knowing how the
// page is written. A dialog says what it is with attributes, where it is made, and this turns them into the plain
// description every engine gets (host.ui.dialogs; its types, `Dialog` and `DialogForm`, in public/sdk/index.d.ts):
//
//   data-app="brief"     on the <dialog>: the action it belongs to (ACTIONS, interface.js), and so its icon and its color
//   data-who="manager"   on the <dialog>: who of the team receives you in it
//   data-form="…"        on what holds some fields: they can be asked a few at a time. Its value, any of FORM_WORDS
//   data-form-foot       on the row of its buttons, when it is not the dialog's own foot
//   data-empty           on a tab with nothing in it
//   data-raw             on what somebody wrote or said: nobody draws over it
//
// The engine finds the parts by `data-part` (PARTS, and NAMED for the buttons, tabs and choices), which is put here: the names of the page's classes are the game's.
// What an engine adds inside a dialog says `data-engine`, and the game does not count it.

import { ACTIONS, NO_UI } from './interface.js';

/** The parts of a dialog, and where the game has them. */
export const PARTS = Object.freeze({
  head: '.brief-head, .bv-head, .lift-head',
  title: ':is(.brief-head, .bv-head, .lift-head) h2',
  close: '.brief-x, .bv-x, .lift-x',
  body: '.brief-body',
  foot: '.brief-foot, .bv-foot',
});
/** What there can be several of in a dialog, and where the game has them: they carry their name in `data-part` too. */
export const NAMED = Object.freeze({
  action: '.btn, .primary',
  tabs: '.tabs, .mr-tabs, .e2e-tabs',
  choices: '.pr-opts',
});
/** What a button is for, in its `data-tone`: the first that fits; none, `main`. */
const TONES = [['danger', '.danger'], ['quiet', '.ghost']];
/**
 * How a form is asked: `each` question by itself; `keep`, its other buttons are there all the time; `stays`, the game
 * draws it again while you fill it in, and you stay where you were; `extra`, its first button adds something (the last
 * of the others is how you leave without sending).
 */
export const FORM_WORDS = Object.freeze(['each', 'keep', 'stays', 'extra']);
/** Where the interface has its own words, and what in it is somebody's (a document, a conversation, what an agent wrote). */
export const WORDS = Object.freeze({
  where: 'dialog, .cfg, .sheet, .btw-card, .rug-menu, .tour, .e2e-mini, .setup-note, .desk-tip, .pulse, .coach-card',
  raw: '[data-raw], .talk, .ar-read, .ar-body, .ask-thread, .btw-a, .btw-q, .bv-postit, .daily-body li, .pr-q, .inbox-text span, .sheet-history, .sheet-did, .sheet-say, .po-thread, .pw-text, .pw-tile-text, .pw-title, .pw-tile-title, .skill-read, .svc-term, [contenteditable], input, textarea, select, option, script, style, svg, pre, code',
});
const TELLS = '[role="status"], .b-problem, style', LEAD = 'span, small, h3, h4, legend, .fl-label';
const GROUPS = new Map(ACTIONS.map((a) => [a.id, a.group]));

/** Where a form has its buttons: in it, or the nearest beside it. */
function footOf(box) {
  for (let e = box; e; e = e.tagName === 'DIALOG' ? null : e.parentElement) {
    const f = [...e.children].find((x) => x.matches('[data-form-foot], [data-part="foot"]') && !x.contains(box));
    if (f) return f;
  }
  return null;
}

/** A form of a dialog as it is now, or null: it has no button to send it. */
export function formOf(box) {
  const foot = footOf(box), mine = (e) => !e.matches('[data-engine]');
  const buttons = foot ? [...foot.querySelectorAll('button')].filter(mine) : [];
  const send = buttons.find((b) => b.matches('[type="submit"]')) || buttons.find((b) => b.matches('.primary, .btn:not(.ghost)'));
  if (!send) return null;
  const words = (box.dataset.form || '').split(/\s+/), has = (w) => words.includes(w);
  const others = [...foot.children].filter((e) => e !== send && e.tagName === 'BUTTON' && mine(e));
  return {
    el: box, foot, send, each: has('each'), keep: has('keep'), stays: has('stays'),
    leave: others.length > (has('extra') ? 1 : 0) ? others.at(-1) : null,
    parts: [...box.children].filter((e) => e !== foot && !e.hidden && mine(e) && !e.matches(TELLS)).map((e) => ({ el: e, lead: e.matches(LEAD) })),
  };
}

/** @param about  (app) => what that action is for, in a line */
export function describeDialog(el, about = () => '') {
  const parts = {};
  for (const [name, where] of Object.entries(PARTS)) {
    parts[name] = el.querySelector(where);
    if (parts[name]) parts[name].dataset.part = name;
  }
  for (const [name, where] of Object.entries(NAMED)) {
    for (const e of el.querySelectorAll(where)) {
      if (e.matches('[data-engine]')) continue;
      e.dataset.part = name;
      if (name === 'action') e.dataset.tone = TONES.find(([, is]) => e.matches(is))?.[0] || 'main';
    }
  }
  const app = el.dataset.app || '';
  return {
    id: el.id || 'dialog', el, app, group: GROUPS.get(app) || 'work', who: el.dataset.who || null, about: GROUPS.has(app) ? about(app) : '',
    title: parts.title?.textContent.trim() || '', parts,
    forms: [...el.querySelectorAll('[data-form]')].map(formOf).filter(Boolean),
    close: () => (parts.close ? parts.close.click() : el.close()),
  };
}

/**
 * The dialogs, for the engines: { open(), on(fn), words }. `fn(what, dialog)` is told when one opens ('open', already
 * open ones too), when something in it changes ('change') and when it closes ('close').
 */
export function createDialogs({ about, page = globalThis.document } = {}) {
  if (!page?.body || typeof MutationObserver === 'undefined') return { ...NO_UI.dialogs, words: WORDS };
  const heard = new Set(), known = new Set(), of = (el) => describeDialog(el, about);
  const all = () => [...page.querySelectorAll('dialog[open]')];
  const tell = (what, el, to = heard) => {
    const d = of(el);
    for (const fn of [...to]) { try { fn(what, d); } catch (e) { console.error('dialogs:', e); } }
  };
  const watch = new MutationObserver((list) => {
    const now = new Set(all()), touched = new Set();
    for (const m of list) { const d = m.target.nodeType === 1 && m.target.closest('dialog'); if (d) touched.add(d); }
    for (const d of [...known]) if (!now.has(d)) { known.delete(d); tell('close', d); }
    for (const d of now) if (!known.has(d)) { known.add(d); tell('open', d); } else if (touched.has(d)) tell('change', d);
  });
  return {
    open: () => all().map(of),
    on(fn) {
      if (!heard.size) { known.clear(); for (const d of all()) known.add(d); watch.observe(page.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'hidden'] }); }
      heard.add(fn);
      for (const d of all()) tell('open', d, [fn]);
      return () => { heard.delete(fn); if (!heard.size) watch.disconnect(); };
    },
    words: WORDS,
  };
}
