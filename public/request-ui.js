// What you asked a character, while it goes on: the same card for all of them, because they all talk the same way
// (character-sdk/talk.js), whatever they are inside. How it is going, their question with its answers, what they delivered
// or why they could not.
//
//   talkPart(work)        what is going on now and what you can do about it (null: it is over)
//   resultPart(work)      how it ended
//   createRequests()      the ones that are not over or you have not seen: the banner (`attention`), who raises a hand
//                         (`raised`) and the dialog of one (`open`)
//
// What a character says comes from an agent or from outside: it is written as text, or as the office's safe Markdown.

import { h, sheetDialog } from './dom.js';
import { t } from './i18n.js';
import { renderMarkdown } from './markdown.js';
import { netError } from './net.js';

const W = (k, v) => t(`works.ui.${k}`, v);
const drafts = new Map(); // what you were writing to each one: a redraw does not take it
export const callWorks = (method, path = '', body) => fetch(`/v1/works${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  .then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));
const at = (w, what = '') => `/${encodeURIComponent(w.id)}${what}`;

/** A work's files: its images as thumbnails (click: full size), the rest by name. */
export function filesOf(w) {
  if (!w.files?.length) return null;
  return h('div', { class: 'pw-files' }, w.files.map((f) => (f.image
    ? h('a', { href: f.url, target: '_blank', rel: 'noopener', title: f.path }, h('img', { src: f.url, alt: f.name, loading: 'lazy' }))
    : h('code', { title: f.path, text: f.name }))));
}
const said = (text) => { const e = h('div', { class: 'pw-text md' }); e.innerHTML = renderMarkdown(text); return e; };

/** While it goes on: what they are doing (and stopping it), or their question and your answer. `changed(work)` after you act. */
export function talkPart(w, { changed = () => {} } = {}) {
  if (!w.open) return null;
  const problem = h('p', { class: 'b-problem', role: 'status' });
  const box = h('div', { class: `rq ${w.status}` });
  const act = (what, body) => async () => {
    for (const b of box.querySelectorAll('button')) b.disabled = true;
    const out = await callWorks('POST', at(w, `/${what}`), body?.() ?? {});
    if (out.ok) { drafts.delete(w.id); changed(out.work); return; }
    problem.textContent = out.error || '?';
    for (const b of box.querySelectorAll('button')) b.disabled = false;
  };
  if (w.status === 'working') {
    box.append(h('p', { class: 'rq-now', 'aria-live': 'polite' }, h('span', { class: 'rq-dot', 'aria-hidden': 'true' }), h('span', { text: w.progress || W('now') })),
      h('button', { type: 'button', class: 'btn ghost', onclick: act('cancel'), text: W('stop') }), problem);
    return box;
  }
  const q = w.question || { text: '' };
  const text = h('textarea', { rows: 2, maxlength: 2000, placeholder: W('other'), 'aria-label': W('answer') });
  text.value = drafts.get(w.id) || '';
  text.addEventListener('input', () => drafts.set(w.id, text.value));
  const send = act('answer', () => ({ text: text.value }));
  // with answers to pick from, writing another one is a step further: one thing to do in sight
  text.hidden = !!q.options && !text.value;
  const reply = h('button', { type: 'button', class: text.hidden ? 'rq-quiet' : 'btn', text: W(text.hidden ? 'orOther' : 'answer'), onclick: () => {
    if (!text.hidden) return text.value.trim() ? send() : text.focus();
    text.hidden = false; reply.className = 'btn'; reply.textContent = W('answer');
    text.focus();
  } });
  box.append(...[
    q.closing && w.text ? said(w.text) : null,
    q.closing && w.text ? null : h('p', { class: 'rq-q', text: q.text }),
    q.options ? h('div', { class: 'rq-options' }, q.options.map((x) => h('button', { type: 'button', class: 'btn ghost', onclick: act('answer', () => ({ text: x })), text: x }))) : null,
    text, problem,
    h('div', { class: 'rq-do' }, reply,
      h('button', { type: 'button', class: q.options ? 'rq-quiet' : 'btn ghost', onclick: act('answer', () => ({ skip: true })), text: W(q.closing ? 'fine' : 'decide') })),
  ].filter(Boolean));
  return box;
}

/** How it ended: what they delivered, or why not (and asking again, if nothing else does it). */
export function resultPart(w, { changed = () => {} } = {}) {
  if (w.open) return null;
  if (w.status === 'done') return h('div', { class: 'rq done' }, w.text ? said(w.text) : null, filesOf(w));
  const problem = h('p', { class: 'b-problem', role: 'status' });
  const again = h('button', { type: 'button', class: 'btn ghost', text: W('again'), onclick: async () => {
    again.disabled = true;
    const out = await callWorks('POST', '', { character: w.character, action: w.action || undefined, text: w.asked || '', source: w.from || undefined });
    again.disabled = false;
    if (out.ok) changed(out.work); else problem.textContent = out.error || '?';
  } });
  return h('div', { class: `rq ${w.status}` }, h('p', { class: 'rq-why', text: w.error || t(`works.status.${w.status}`) }), again, problem);
}

/**
 * The requests that are not over, and the ones that ended and you have not seen.
 *   onChange  () => the banner and the hands up changed
 *   talk      (character) => opens the conversation with them (false: there is none)
 */
export function createRequests({ onChange = () => {}, talk = () => false } = {}) {
  /** What someone tells you is seen in the conversation with them, where you can answer it; without one, on its own. */
  const meet = (w) => talk(w.character) || open(w.id);
  let live = new Map(), shown = null;
  const listeners = new Set();
  const dialog = sheetDialog({ id: 'request', className: 'rq-dlg', title: () => (shown ? `${shown.icon} ${shown.who}` : ''), closeLabel: () => t('settings.close') });
  const waiting = (w) => w.status === 'asking', news = (w) => ['done', 'failed'].includes(w.status) && !w.seen;
  const keep = (w) => { if (w.open || news(w)) live.set(w.id, w); else live.delete(w.id); };

  const calls = () => [...live.values()].filter((w) => waiting(w) || news(w)).map((w) => `${w.id}:${w.status}`).join();

  /** You are looking at how it ended: it leaves the banner, here and on your other screens. */
  function seen(w) {
    if (!w || w.open || w.seen) return;
    for (const x of [...live.values()]) if (x.character === w.character && news(x)) live.delete(x.id);
    onChange();
    callWorks('POST', at(w, '/seen'));
  }
  function draw() {
    if (!shown || !dialog.isOpen) return;
    const changed = (w) => { const other = w?.id !== shown.id; hear(w); if (other) { shown = w; draw(); } };
    dialog.body.replaceChildren(h('p', { class: 'fl-dim', text: `${W('asked')}: ${shown.asked || shown.title}` }), talkPart(shown, { changed }) || resultPart(shown, { changed }));
    dialog.foot.hidden = true;
    seen(shown);
  }
  /** Something happened with one: → how it goes now, if that is news ('asking' | 'done' | 'failed'), or null. */
  function hear(w) {
    if (!w?.id) return null;
    const before = live.get(w.id)?.status, was = calls();
    if (w.removed) live.delete(w.id); else keep(w);
    if (shown?.id === w.id) {
      if (w.removed) dialog.close();
      else { const typing = w.status === shown.status && dialog.body.contains(document.activeElement); shown = w; if (!typing) draw(); }
    }
    if (calls() !== was) onChange(); // (how it is going changes nothing of the banner)
    for (const fn of listeners) fn(w);
    return !w.removed && before !== w.status && (waiting(w) || news(w)) ? w.status : null;
  }
  async function open(id) {
    const out = await callWorks('GET', `/${encodeURIComponent(id)}`);
    if (!out.work) return;
    shown = out.work;
    dialog.open();
    draw();
  }
  return {
    set(list) {
      live = new Map();
      for (const w of Array.isArray(list) ? list : []) keep(w);
      // (the connection came back: the one you are looking at may have ended meanwhile, and nobody told this screen)
      if (dialog.isOpen && shown?.open) callWorks('GET', at(shown)).then((out) => { if (out.work) hear(out.work); });
      onChange();
    },
    hear, open, seen,
    /** Whoever draws them elsewhere (a character's own dialog) hears each change. */
    listen(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** All of them. */
    list: () => [...live.values()],
    /** What someone is on now. */
    of: (character) => [...live.values()].filter((w) => w.character === character && w.open),
    /** Who has a question for you, as the game knows them (its residents' ids). */
    raised: () => [...new Set([...live.values()].filter(waiting).map((w) => w.character))],
    /** The questions, each one; and what ended, one line for each character (the last one). */
    attention() {
      const last = new Map();
      for (const w of [...live.values()].filter(news).sort((a, b) => a.updatedAt - b.updatedAt)) last.set(w.character, w);
      return [
        ...[...live.values()].filter(waiting).map((w) => ({ key: `w:${w.id}:${w.answers.length}`, who: w.who, what: (w.question?.text || w.title).replace(/\s+/g, ' '), since: w.updatedAt, label: W('answer'), person: w.character, go: () => meet(w) })),
        ...[...last.values()].map((w) => ({ key: `w:${w.id}:${w.status}`, who: w.who, what: W(w.status === 'done' ? 'ready' : 'couldNot', { title: w.title }), since: w.updatedAt, label: W('see'), quiet: true, person: w.character, go: () => meet(w) })),
      ];
    },
  };
}
