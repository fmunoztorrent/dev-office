// Contacts (💬, `w`): everyone there is, as the chats of a phone. One list for the team, whoever came up now, the
// departments' people, the characters that work for you and the experts; picking someone opens the conversation, where
// what you write is work for them. How each one is asked is not here: main.js says who there is and how to write to
// them, and what you ask a character is the same for all of them (request-ui.js, character-sdk/talk.js).
//
//   a person  { id, look, name, title, now, state, busy, waits, last, via, … }: see `people` below
//
// It is a dialog of the game, so it is the same in every graphics engine: one that has a phone shows it on its screen.
// What people say comes from an agent or from outside: it is written as text, or as the office's safe Markdown.

import { h } from './dom.js';
import { t } from './i18n.js';
import { renderMarkdown } from './markdown.js';
import { createPages } from './pages.js';
import { callWorks, resultPart } from './request-ui.js';
import { drawSprite } from './sprite.js';

const C = (k, v) => t(`contacts.${k}`, v);
/** How many of what you asked someone are read: the conversation goes back that far. */
const WORKS = 12;

/** The order of a phone: who waits for you, then whoever you talked to last, and the rest as they come. */
export function inOrder(people) {
  const at = (p) => p.last?.ts || 0;
  return people.map((p, i) => [p, i]).sort(([p, i], [q, j]) => (!!q.waits - !!p.waits) || at(q) - at(p) || i - j).map(([p]) => p);
}
/** What a conversation made of requests says, oldest first: [{ key, who, text?, work?, ts }]. */
export function linesOf(works) {
  return [...works].reverse().filter((w) => w.status !== 'cancelled').flatMap((w) => [
    { key: `${w.id}:you`, who: 'you', text: w.asked || w.title, ts: w.createdAt },
    { key: `${w.id}:${w.status}:${w.answers?.length || 0}:${w.progress || ''}`, who: 'them', work: w, ts: w.updatedAt },
  ]);
}
const hour = (ts) => { const d = new Date(ts), today = d.toDateString() === new Date().toDateString(); return d.toLocaleString([], today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' }); };

/**
 * @param people  () => everyone: { id, look, name, title, now: what they are on, why: what it is for, as a line, busy, waits: they ask you something,
 *                last: { text, ts } of the conversation, via: 'talk' | 'work', can: you can write to them, ph: what the box says,
 *                does: { label, run } the one button of who is not written to, notes: what they came to tell you
 *                ({ title, items, acts: [{ label, run }] }), about: { label, run }: who they are, agent: () => a node }
 * @param lines   (id) => what was said with someone of 'talk': [{ who, text, ts, status, pick }]
 * @param say     (id, text) => you write to one of 'talk'
 * @param office  () => the office you watch
 * @param more    () => what goes under the list: [{ label, hint, icon, run }] (creating someone, who else there is)
 * @param requests what you asked, while it goes on (request-ui.js)
 */
export function createContacts({ people, lines, say, office = () => 'main', more = () => [], requests }) {
  let dlg = null, ui = null, pages = null, at = null, works = [], asked = 0;
  const before = new Map(); // id → the last thing you two said, when nothing of it is going on
  const drafts = new Map(), drawn = {};

  function build() {
    if (dlg) return;
    ui = { list: h('ul', { class: 'ct-list' }), chat: h('section', { class: 'ct-chat' }), who: h('div', { class: 'ct-who' }), log: h('ol', { class: 'ct-log', 'aria-live': 'polite' }), foot: h('div', { class: 'ct-foot' }) };
    ui.title = h('h2', { id: 'contacts-title' });
    ui.close = h('button', { type: 'button', class: 'brief-x', onclick: () => dlg.close(), text: '✕' });
    ui.chat.append(ui.who, ui.log, ui.foot);
    dlg = h('dialog', { id: 'contacts', 'data-app': 'contacts', class: 'brief ct-dlg', 'aria-labelledby': 'contacts-title' },
      h('div', { class: 'lp-card' }, h('header', { class: 'brief-head' }, h('span', { class: 'pin', 'aria-hidden': 'true' }), ui.title, ui.close), h('div', { class: 'lp-panes' }, ui.list, ui.chat)));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    pages = createPages({ dialog: dlg, pages: { list: [ui.list], detail: [ui.chat] }, back: 'list', word: () => t('ui.pageBack') });
  }
  /** Everyone, with the last thing you two said even if it ended long ago. */
  const known = () => people().map((p) => { const old = before.get(p.id); return old && !(p.last?.ts >= old.ts) ? { ...p, last: old } : p; });
  const keep = (list) => { for (const w of list) { const ts = w.updatedAt; if (w.status !== 'cancelled' && !(before.get(w.character)?.ts >= ts)) before.set(w.character, { text: w.question?.text || w.progress || w.title, ts }); } };
  const find = (id) => people().find((p) => p.id === id) || null;
  /** Draws a part again only if what it says changed: what you are pressing or reading stays where it is. */
  const once = (part, key, draw) => { if (drawn[part] === key) return false; drawn[part] = key; draw(); return true; };
  const face = (p, P) => { const c = h('canvas', { class: 'ct-face', 'aria-hidden': 'true' }); try { drawSprite(c, p.look, { P, bg: '#c9b48a', id: p.id }); } catch { /* no canvas: the name is enough */ } return c; };

  function drawList() {
    const all = inOrder(known()), extra = more();
    once('list', JSON.stringify([at, extra.map((x) => x.label), all.map((p) => [p.id, p.name, p.title, p.now, p.busy, p.waits, p.last, p.look.shirt])]), () => {
      const row = (p) => h('li', {}, h('button', { type: 'button', class: `ct-row${p.waits ? ' waits' : ''}`, 'aria-pressed': String(p.id === at), onclick: () => open(p.id) },
        face(p, 3),
        h('span', { class: 'ct-main' }, h('b', { text: p.name }), h('small', { text: p.last?.text || p.now || p.title })),
        h('span', { class: 'ct-side' }, p.last ? h('time', { text: hour(p.last.ts) }) : null, p.waits ? h('i', { class: 'ct-badge', 'aria-label': C('waits'), text: '1' }) : p.busy ? h('i', { class: 'ct-on', 'aria-label': C('busy') }) : null)));
      const top = ui.list.scrollTop, on = ui.list.contains(document.activeElement) ? [...ui.list.querySelectorAll('button')].indexOf(document.activeElement) : -1;
      ui.list.replaceChildren(...extra.map((x) => h('li', {}, h('button', { type: 'button', class: 'ct-row ct-new', onclick: x.run }, h('span', { class: 'ct-plus', 'aria-hidden': 'true', text: x.icon }), h('span', { class: 'ct-main' }, h('b', { text: x.label }), h('small', { text: x.hint }))))), ...all.map(row));
      ui.list.scrollTop = top;
      if (on >= 0) ui.list.querySelectorAll('button')[on]?.focus({ preventScroll: true });
    });
  }

  // ---------------------------------------------------------------- the conversation

  const act = (path, body) => async (e) => {
    const b = e.currentTarget; b.disabled = true;
    const out = await callWorks('POST', path, body);
    if (out.ok) requests.hear(out.work); else { b.disabled = false; fail(out.error); }
  };
  const chip = (label, onclick) => h('button', { type: 'button', class: 'ct-chip', onclick, text: label });
  const md = (text) => { const e = h('div', { class: 'md' }); e.innerHTML = renderMarkdown(text); return e; };
  /** What someone says of a request: how it goes, their question with its answers, or how it ended. */
  function told(w) {
    const to = (what) => `/${encodeURIComponent(w.id)}/${what}`;
    if (w.status === 'working') return [h('p', { class: 'rq-now' }, h('span', { class: 'rq-dot', 'aria-hidden': 'true' }), h('span', { text: w.progress || t('works.ui.now') })), h('div', { class: 'ct-chips' }, chip(t('works.ui.stop'), act(to('cancel'), {})))];
    if (w.status !== 'asking') return [resultPart(w, { changed: (x) => { requests.hear(x); load(); } })];
    const q = w.question || { text: '' };
    return [q.closing && w.text ? md(w.text) : h('p', { text: q.text }), h('div', { class: 'ct-chips' }, (q.options || []).map((x) => chip(x, act(to('answer'), { text: x }))), chip(t(`works.ui.${q.closing ? 'fine' : 'decide'}`), act(to('answer'), { skip: true })))];
  }
  const bubble = (who, ts, ...inside) => h('li', { class: who }, ...inside, ts ? h('time', { text: hour(ts) }) : null);
  const notes = (p) => (p.notes || []).map((n) => bubble('them', n.ts, h('b', { text: n.title }), n.items?.length ? h('ul', {}, n.items.map((x) => h('li', {}, /^https?:\/\//.test(x.link || '') ? h('a', { href: x.link, target: '_blank', rel: 'noopener noreferrer', text: x.text }) : x.text))) : null, h('div', { class: 'ct-chips' }, n.acts.map((a) => chip(a.label, a.run)))));

  /** The request that waits for what you write now, if there is one. */
  const question = () => works.find((w) => w.status === 'asking') || null;

  function drawChat() {
    const p = at && find(at);
    dlg.classList.toggle('ct-none', !p);
    if (!p) { once('chat', 'none', () => { ui.who.replaceChildren(); ui.foot.replaceChildren(); ui.log.replaceChildren(h('li', { class: 'ct-empty', text: C('pick') })); }); drawn.who = drawn.foot = null; return; }
    const agent = p.agent?.();
    once('who', JSON.stringify([p.id, p.name, p.title, p.now, p.why, p.look.shirt, agent?.textContent]), () => ui.who.replaceChildren(...[face(p, 3), h('div', { class: 'ct-main' }, h('b', { text: p.name }), h('small', { text: [p.title, p.now].filter(Boolean).join(' · ') }), p.why ? h('small', { text: p.why }) : null, agent), p.about ? h('button', { type: 'button', class: 's-mini', onclick: p.about.run, text: p.about.label }) : null].filter(Boolean)));
    const all = p.via === 'work' ? linesOf(works) : lines(p.id);
    const end = ui.log.scrollHeight - ui.log.scrollTop - ui.log.clientHeight < 60, was = drawn.with;
    const news = once('chat', JSON.stringify([p.id, all.map((x) => x.key || [x.who, x.text, x.status, !!x.pick]), (p.notes || []).map((n) => [n.title, n.items?.length])]), () => ui.log.replaceChildren(...[
      ...all.map((x) => (x.work ? bubble('them', x.ts, ...told(x.work)) : bubble(`${x.who}${x.status ? ` ${x.status}` : ''}`, x.ts, h('p', { text: x.status === 'asking' ? t('ui.btwThinking') : x.text }), x.pick ? h('div', { class: 'ct-chips' }, x.pick.map((o) => chip(o.label, () => { x.pick = null; o.run(); }))) : null))),
      ...notes(p),
      all.length || p.notes?.length ? null : h('li', { class: 'ct-empty', text: p.can ? C('hello', { name: p.name }) : p.does ? C('button', { name: p.name }) : C('away', { name: p.name }) }),
    ].filter(Boolean)));
    drawn.with = p.id;
    if (news && (end || was !== p.id)) ui.log.scrollTop = ui.log.scrollHeight;
    drawFoot(p);
  }

  /** Where you write; or the one button of who does always the same. The box is not drawn again while you write. */
  function drawFoot(p) {
    const q = question(), can = p.can || !!q;
    once('foot', JSON.stringify([p.id, can, q?.id, p.does?.label]), () => {
      ui.msg = h('p', { class: 'b-problem', role: 'status' });
      if (!can) { ui.foot.replaceChildren(...[ui.msg, p.does ? h('button', { type: 'button', class: 'btn', text: p.does.label, onclick: async (e) => { const b = e.currentTarget; b.disabled = true; fail(await p.does.run()); b.disabled = false; load(); } }) : null].filter(Boolean)); return; }
      const box = h('textarea', { rows: 1, maxlength: 8000, placeholder: q ? t('works.ui.other') : p.ph || C('write', { name: p.name }), 'aria-label': C('write', { name: p.name }) });
      const fit = () => { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight + 2, 140)}px`; };
      box.value = drafts.get(p.id) || '';
      box.addEventListener('input', () => { drafts.set(p.id, box.value); fit(); });
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      const form = h('form', { class: 'ct-write', onsubmit: (e) => { e.preventDefault(); const text = box.value.trim(); if (text) { box.value = ''; drafts.delete(p.id); fit(); write(p, text, q); } } }, box, h('button', { type: 'submit', class: 'btn ct-send', 'aria-label': t('ui.send'), text: '➤' }));
      ui.foot.replaceChildren(ui.msg, form);
      requestAnimationFrame(fit);
    });
  }
  const fail = (error) => { if (ui?.msg) ui.msg.textContent = error || ''; };

  async function write(p, text, q) {
    fail('');
    if (p.via !== 'work') { say(p.id, text); refresh(); return; }
    const out = q ? await callWorks('POST', `/${encodeURIComponent(q.id)}/answer`, { text }) : await callWorks('POST', '', { character: p.id, text, office: office() });
    if (out.ok) { requests.hear(out.work); load(); return; }
    // (what you wrote is not lost: it goes back to the box, unless you are writing something else)
    if (at === p.id) { const box = ui.foot.querySelector('textarea'); if (box && !box.value) { box.value = text; drafts.set(p.id, text); } fail(out.error || '?'); } else drafts.set(p.id, text);
  }

  /** What you asked whoever you are with. */
  async function load() {
    const p = at && find(at), n = ++asked;
    if (p?.via !== 'work') { works = []; return; }
    const [, id, slug = ''] = p.id.split(':');
    const out = await callWorks('GET', `?plugin=${encodeURIComponent(p.id.startsWith('plugin:') ? id : p.id)}${p.id.startsWith('plugin:') ? `&persona=${encodeURIComponent(slug)}` : ''}&limit=${WORKS}`);
    if (n !== asked) return;
    if (!out.works) { if (out.error) fail(out.error); return; }
    works = out.works;
    keep(works);
    const news = works.find((w) => !w.open && !w.seen);
    if (news && dlg?.open) requests.seen(news);
    refresh();
  }
  requests.listen((w) => { keep([w]); if (dlg?.open && w.character === at) load(); });

  /** Opens it: the list, or the conversation with someone. */
  function open(id = null) {
    build();
    ui.title.textContent = C('title'); ui.close.setAttribute('aria-label', t('settings.close'));
    if (!dlg.open) {
      dlg.showModal();
      for (const k of Object.keys(drawn)) delete drawn[k];
      callWorks('GET', '?limit=60').then((out) => { keep(out.works || []); refresh(); });
    }
    if (id && find(id)) { if (id !== at) works = []; at = id; load(); }
    refresh();
    ui.list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    pages.go(id && at === id ? 'detail' : 'list');
    // (with a finger, the keyboard comes when you touch where you write)
    if (id && matchMedia('(hover: hover)').matches) ui.foot.querySelector('textarea')?.focus({ preventScroll: true });
  }
  function refresh() { if (!dlg?.open) return; drawList(); drawChat(); pages.refresh(); }
  return { open, refresh, /** The connection came back: what you are reading may have moved on meanwhile. */ again: () => { if (dlg?.open) load(); }, close: () => dlg?.close(), /** You are reading the conversation with them. */ with: (id) => !!dlg?.open && at === id };
}
