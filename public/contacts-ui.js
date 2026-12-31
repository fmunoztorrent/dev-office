// Contacts (💬, `w`): everyone there is, as the chats of a phone. One list for the team, whoever came up now, the
// departments' people, the characters that work for you and the experts; picking someone opens the conversation, where
// what you write is work for them. How each one is asked is not here: main.js says who there is and how to write to
// them, and what is said is not either: it is the same conversation you have in front of them (conversation.js).
//
//   a person  { id, look, name, title, now, state, busy, waits, last, via, … }: see `people` below
//
// It is a dialog of the game, so it is the same in every graphics engine: one that has a phone shows it on its screen.
// Someone at work moves on several times a second: only what changed is touched (`keep`, dom.js), so nothing blinks.

import { h, keep, put } from './dom.js';
import { t } from './i18n.js';
import { createPages } from './pages.js';
import { micButton } from './voice.js';
import { lastHeard } from './conversation.js';
import { callWorks } from './request-ui.js';
import { drawSprite } from './sprite.js';

const C = (k, v) => t(`contacts.${k}`, v);

/** The order of a phone: who waits for you, then whoever you talked to last, and the rest as they come. */
export function inOrder(people) {
  const at = (p) => p.last?.ts || 0;
  return people.map((p, i) => [p, i]).sort(([p, i], [q, j]) => (!!q.waits - !!p.waits) || at(q) - at(p) || i - j).map(([p]) => p);
}
const hour = (ts) => { const d = new Date(ts), today = d.toDateString() === new Date().toDateString(); return d.toLocaleString([], today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' }); };

/**
 * The end of a conversation: whoever is there stays there when something is said, the keyboard takes its place or it comes in
 * sight; whoever went up to read is never moved. Where you are is only believed while nothing changed its size (tested in Node).
 */
export function createEnd(box) {
  let there = true, due = true, tall = 0, high = 0;
  const same = () => box.scrollHeight === tall && box.clientHeight === high;
  return {
    get there() { return there; },
    /** You are taken to the end, now or as soon as it is in sight. */
    go() { there = due = true; },
    look() { if (box.clientHeight && !due && same()) there = box.scrollHeight - box.scrollTop - box.clientHeight < 60; },
    settle() {
      if (!box.clientHeight) return;
      if (there && (due || !same())) box.scrollTop = box.scrollHeight;
      due = false; tall = box.scrollHeight; high = box.clientHeight;
    },
  };
}

/**
 * @param people  () => everyone: { id, look, name, title, now: what they are on, why: what it is for, as a line, busy, waits: they ask you something,
 *                last: { text, ts } of the conversation, via: 'talk' | 'work', can: you can write to them, ph: what the box says,
 *                does: { label, run } the one button of who is not written to, notes: what they came to tell you
 *                ({ title, items, acts: [{ label, run }] }), about: { label, run }: who they are, agent: () => a node }
 * @param talk    what was said with each one, and writing to them (conversation.js)
 * @param voice   talking aloud (voice.js)
 * @param more    () => what goes under the list: [{ label, hint, icon, run }] (creating someone, who else there is)
 */
export function createContacts({ people, talk, more = () => [], voice = null }) {
  let dlg = null, ui = null, pages = null, at = null, end = null;
  let going = false, loaded = null; // what is older is on its way; whose conversation is read already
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
    dlg.addEventListener('close', () => voice?.hush());
    end = createEnd(ui.log);
    ui.log.addEventListener('scroll', () => { end.look(); reach(); }, { passive: true });
    // it comes in sight (on a phone, after it is drawn), the keyboard takes its place, or a picture arrives: the last thing is still there
    if (globalThis.ResizeObserver) new ResizeObserver(() => end.settle()).observe(ui.log);
    ui.log.addEventListener('load', () => end.settle(), true);
    document.body.append(dlg);
    pages = createPages({ dialog: dlg, pages: { list: [ui.list], detail: [ui.chat] }, back: 'list', word: () => t('ui.pageBack') });
  }
  /** Everyone, with the last thing you two said even if it ended long ago. */
  const known = () => people().map((p) => { const old = before.get(p.id); return old && !(p.last?.ts >= old.ts) ? { ...p, last: old } : p; });
  const remember = (list) => { for (const w of list) { const ts = w.updatedAt; if (w.status !== 'cancelled' && !(before.get(w.character)?.ts >= ts)) before.set(w.character, { text: w.question?.text || w.progress || w.title, ts }); } };
  const find = (id) => people().find((p) => p.id === id) || null;
  /** Draws a part again only if what it says changed: what you are pressing or reading stays where it is. */
  const once = (part, key, draw) => { if (drawn[part] === key) return false; drawn[part] = key; draw(); return true; };
  const face = (p, P) => { const c = h('canvas', { class: 'ct-face', 'aria-hidden': 'true' }); try { drawSprite(c, p.look, { P, bg: '#c9b48a', id: p.id }); } catch { /* no canvas: the name is enough */ } return c; };

  const looks = (p) => JSON.stringify(p.look);

  function drawList() {
    const all = inOrder(known());
    const row = (p) => h('li', {}, h('button', { type: 'button', class: 'ct-row', onclick: () => open(p.id) }, face(p, 3), h('span', { class: 'ct-main' }, h('b'), h('small')), h('span', { class: 'ct-side' }, h('time'), h('i'))));
    keep(ui.list, [
      ...more().map((x) => ({ key: `more:${x.label}`, sign: x.hint, make: () => h('li', {}, h('button', { type: 'button', class: 'ct-row ct-new', onclick: x.run }, h('span', { class: 'ct-plus', 'aria-hidden': 'true', text: x.icon }), h('span', { class: 'ct-main' }, h('b', { text: x.label }), h('small', { text: x.hint })))) })),
      ...all.map((p) => ({
        key: p.id, sign: looks(p), make: () => row(p),
        tune(li) {
          const b = li.firstChild, time = li.querySelector('time'), mark = li.querySelector('i'), how = p.waits ? 'waits' : p.busy ? 'busy' : '';
          b.classList.toggle('waits', !!p.waits); if (b.getAttribute('aria-pressed') !== String(p.id === at)) b.setAttribute('aria-pressed', String(p.id === at));
          put(li.querySelector('b'), p.name); put(li.querySelector('small'), p.last?.text || p.now || p.title);
          put(time, p.last ? hour(p.last.ts) : ''); if (time.hidden !== !p.last) time.hidden = !p.last;
          if (mark.dataset.how !== how) { mark.dataset.how = how; mark.hidden = !how; mark.className = p.waits ? 'ct-badge' : 'ct-on'; mark.textContent = p.waits ? '1' : ''; if (how) mark.setAttribute('aria-label', C(how)); }
        },
      })),
    ]);
  }

  // ---------------------------------------------------------------- the conversation

  const chip = (label, onclick) => h('button', { type: 'button', class: 'ct-chip', onclick, text: label });
  const bubble = (who, ts, ...inside) => h('li', { class: who }, ...inside, ts ? h('time', { text: hour(ts) }) : null);
  const note = (n) => bubble('them', n.ts, h('b', { text: n.title }), n.items?.length ? h('ul', {}, n.items.map((x) => h('li', {}, /^https?:\/\//.test(x.link || '') ? h('a', { href: x.link, target: '_blank', rel: 'noopener noreferrer', text: x.text }) : x.text))) : null, h('div', { class: 'ct-chips' }, n.acts.map((a) => chip(a.label, a.run))));

  function drawWho(p) {
    const agent = p.agent?.();
    const top = () => h('div', { class: 'ct-top' }, face(p, 3), h('div', { class: 'ct-main' }, h('b'), h('small'), h('small', { class: 'ct-why' }), h('span', { class: 'ct-agent' })), p.about ? h('button', { type: 'button', class: 's-mini', onclick: p.about.run, text: p.about.label }) : null);
    keep(ui.who, [{ key: p.id, sign: `${looks(p)}${p.about?.label}`, make: top, tune(e) {
      put(e.querySelector('b'), p.name); put(e.querySelector('small'), [p.title, p.now].filter(Boolean).join(' · '));
      const why = e.querySelector('.ct-why'), who = e.querySelector('.ct-agent'), says = agent?.outerHTML || '';
      put(why, p.why || ''); if (why.hidden !== !p.why) why.hidden = !p.why;
      if (who.dataset.said !== says) { who.dataset.said = says; who.hidden = !agent; who.replaceChildren(...(agent ? [agent] : [])); }
    } }]);
  }

  /** You are at the first thing there is (or everything fits): what was said before comes, and what you read stays where it is. */
  async function reach() {
    if (going || !at || !ui.log.clientHeight || (ui.log.scrollTop > 120 && ui.log.scrollHeight > ui.log.clientHeight)) return;
    going = true;
    const more = await talk.older(at).catch(() => false);
    going = false;
    if (more) reach();
  }

  function drawChat() {
    const p = at && find(at);
    dlg.classList.toggle('ct-none', !p);
    if (!p) { keep(ui.who, []); ui.foot.replaceChildren(); keep(ui.log, [{ key: 'none', make: () => h('li', { class: 'ct-empty', text: C('pick') }) }]); drawn.foot = null; drawn.with = null; return; }
    drawWho(p);
    const all = talk.of(p), notes = p.notes || [], was = drawn.with;
    if (was !== p.id) end.go(); else end.look();
    const top = ui.log.scrollTop, seen = end.there ? null : [...ui.log.children].find((e) => e.offsetTop + e.offsetHeight > top), y = seen?.offsetTop;
    const said = [
      ...all.map((x) => ({ key: `${p.id}|${x.key}`, sign: `${x.sign}${talk.how(x)}`, make: () => bubble(`${x.who}${x.status ? ` ${x.status}` : ''}`, x.ts, ...talk.told(x, fail)), tune: (e) => talk.tune(e, x), ts: x.ts })),
      // (what waits for you now is the last thing)
      ...notes.map((n, i) => ({ key: `${p.id}|note${i}`, sign: `${n.key || ''}${n.title}${n.items?.length}`, make: () => note(n), ts: n.now || !n.ts ? Infinity : n.ts })),
    ].sort((a, b) => (a.ts === b.ts ? 0 : a.ts - b.ts));
    keep(ui.log, [
      ...said,
      ...(all.length || notes.length ? [] : [{ key: `${p.id}|empty`, sign: p.name, make: () => h('li', { class: 'ct-empty', text: p.can ? C('hello', { name: p.name }) : p.does ? C('button', { name: p.name }) : C('away', { name: p.name }) }) }]),
    ]);
    drawn.with = p.id;
    hear(p, all);
    if (seen?.isConnected && seen.offsetTop !== y) ui.log.scrollTop = top + seen.offsetTop - y;
    end.settle();
    drawFoot(p);
  }

  /** What they have just answered is said aloud, if you talked to them (or always want to hear them): not what was there when you came. */
  const hear = (p, all) => { const { key, text } = lastHeard(all); voice?.heard(p.id, key, loaded === p.id ? text : ''); };

  /** Where you write; or the one button of who does always the same. The box is not drawn again while you write. */
  function drawFoot(p) {
    const q = talk.question(p), can = p.can || !!q;
    once('foot', JSON.stringify([p.id, can, q?.id, p.does?.label]), () => {
      ui.msg = h('p', { class: 'b-problem', role: 'status' });
      if (!can) { ui.foot.replaceChildren(...[ui.msg, p.does ? h('button', { type: 'button', class: 'btn', text: p.does.label, onclick: async (e) => { const b = e.currentTarget; b.disabled = true; fail(await p.does.run()); b.disabled = false; load(); } }) : null].filter(Boolean)); return; }
      const box = h('textarea', { rows: 1, maxlength: 8000, placeholder: q ? t('works.ui.other') : p.ph || C('write', { name: p.name }), 'aria-label': C('write', { name: p.name }) });
      const fit = () => { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight + 2, 140)}px`; };
      box.value = drafts.get(p.id) || '';
      box.addEventListener('input', () => { drafts.set(p.id, box.value); fit(); });
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      const go = (aloud) => { const text = box.value.trim(); if (!text) return; box.value = ''; drafts.delete(p.id); fit(); voice?.talkedTo(p.id, aloud); write(p, text); };
      const mic = micButton({ voice, box, send: go, fail });
      const form = h('form', { class: 'ct-write', onsubmit: (e) => { e.preventDefault(); go(false); } }, box, mic, h('button', { type: 'submit', class: 'btn ct-send', 'aria-label': t('ui.send'), text: '➤' }));
      ui.foot.replaceChildren(ui.msg, form);
      requestAnimationFrame(fit);
    });
  }
  const fail = (error) => { if (ui?.msg) ui.msg.textContent = error || ''; };

  async function write(p, text) {
    fail(''); end.go();
    const error = await talk.write(p, text);
    if (!error) { refresh(); return; }
    // (what you wrote is not lost: it goes back to the box, unless you are writing something else)
    if (at === p.id) { const box = ui.foot.querySelector('textarea'); if (box && !box.value) { box.value = text; drafts.set(p.id, text); } fail(error); } else drafts.set(p.id, text);
  }

  /** What you asked whoever you are with. */
  async function load() { const id = at, error = id && await talk.load(id); if (id === at) loaded = id; if (error && id === at) fail(error); if (id && id === at) reach(); }
  talk.on((id) => { remember(talk.works(id)); if (!dlg?.open) return; if (id && id === at) talk.read(id); refresh(); });

  /** Opens it: the list, or the conversation with someone (`words`: already written, for you to send). */
  function open(id = null, words = '') {
    build();
    if (id && words) { drafts.set(id, words); drawn.foot = null; }
    ui.title.textContent = C('title'); ui.close.setAttribute('aria-label', t('settings.close'));
    if (!dlg.open) {
      dlg.showModal();
      for (const k of Object.keys(drawn)) delete drawn[k];
      callWorks('GET', '?limit=60').then((out) => { remember(out.works || []); refresh(); });
    }
    if (id && find(id)) { at = id; end.go(); loaded = null; load(); }
    refresh();
    ui.list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    pages.go(id && at === id ? 'detail' : 'list');
    // (with a finger, the keyboard comes when you touch where you write)
    if (id && matchMedia('(hover: hover)').matches) ui.foot.querySelector('textarea')?.focus({ preventScroll: true });
  }
  function refresh() { if (!dlg?.open) return; drawList(); drawChat(); pages.refresh(); }
  return { open, refresh, /** The connection came back: what you are reading may have moved on meanwhile. */ again: () => { if (dlg?.open) load(); }, close: () => dlg?.close(), /** You are reading the conversation with them. */ with: (id) => !!dlg?.open && at === id };
}
