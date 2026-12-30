// Face to face: you go up to someone in the office and talk. It is the same conversation as in the contacts
// (conversation.js), told as when you have a person in front of you: what they say now, not a list of messages; their
// question with its answers; and, if there is nothing pending, how they receive you. Who they are and all you have said
// before are one button away. It goes in someone's card (#sheet), so an engine has nothing new to learn.

import { h, keep } from './dom.js';
import { t, ta } from './i18n.js';
import { greetingOf, nowOf } from './conversation.js';

const F = (k, v) => t(`contacts.${k}`, v);

/**
 * @param sheet  the card it goes in
 * @param find   (id) => that person, as the contacts have them, or null
 * @param talk   the conversations (conversation.js)
 * @param all    (id) => opens all that you have said
 * @param card   (person) => opens who they are
 * @param aloud  (id, text) => they say it in the office too
 * @param leave  () => you have heard enough: the talk is over
 */
export function createFace({ sheet, find, talk, all, card, aloud, leave }) {
  let who = null, hello = null, more = null, said = null, ready = false, turn = 0;
  const box = h('div', { class: 'face', 'aria-live': 'polite' });
  const about = h('button', { type: 'button', class: 's-mini face-card', onclick: () => { const p = who && find(who); if (p) card(p); } });
  sheet.querySelector('.sheet-head').after(box);
  sheet.querySelector('.sheet-x').before(about);
  const problem = h('p', { class: 'b-problem', role: 'status' });
  const fail = (error) => { problem.textContent = error || ''; };

  /** The first thing they say, and whether there is more to tell: the same one while you are with them. */
  function greet(p, lines) {
    const g = greetingOf({ person: p, lines, did: p.did?.() || null });
    if (!g) return null;
    const ways = ta(`contacts.meet.${g.key}`, g.vars), first = ways[(new Date().getDate() + p.name.length) % ways.length];
    return { text: [first, g.tells ? t('contacts.meet.more') : p.can && t('contacts.meet.need')].filter(Boolean).join(' '), tells: g.tells, after: mark(lines) };
  }
  const mark = (lines) => { const x = lines.at(-1); return x ? `${x.key}:${x.sign}` : ''; };
  /** Their words come out little by little, as in an adventure game; a click brings the rest. All of them are there from the start for who listens to the page. */
  function spoken(text) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return h('p', { text });
    const out = h('span'), rest = h('span', { class: 'face-rest', text }), p = h('p', {}, out, rest);
    let n = 0;
    const to = (k) => { n = Math.min(k, text.length); out.textContent = text.slice(0, n); rest.textContent = text.slice(n); };
    const timer = setInterval(() => { to(n + 2); if (n >= text.length || (n > 8 && !p.isConnected)) clearInterval(timer); }, 34);
    p.onclick = () => to(text.length);
    return p;
  }
  const option = (label, onclick) => h('button', { type: 'button', class: 'ct-chip', text: label, onclick });
  const hearMore = () => { more = hello.tells === 'talk' ? null : { what: hello.tells, after: hello.after }; hello = null; draw(); };
  /** What there is to tell besides what you have said to each other: what they came to tell you, or what they did. */
  function tale(p) {
    const note = more.what === 'note' && p.notes?.[0], did = note ? null : p.did?.();
    const list = note ? note.items.map((x) => x.text) : (did?.more || []).map((x) => `${x[0].toUpperCase()}${x.slice(1)}`);
    return { key: 'tale', sign: JSON.stringify([note?.title, list]), make: () => h('div', { class: 'face-says' },
      note ? h('p', { text: note.title }) : null, list.length ? h('ul', { class: 'face-did' }, ...list.map((text) => h('li', { text }))) : null,
      note?.acts?.length ? h('div', { class: 'ct-chips' }, ...note.acts.map((a) => option(a.label, () => { more = null; a.run(); draw(); }))) : null) };
  }
  /** The words of a line, to say them aloud. */
  const words = (x) => (x.work ? (x.work.status === 'working' ? '' : x.work.question?.text || x.work.text || x.work.error || '') : x.status === 'asking' ? '' : x.text).replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();

  function draw() {
    const p = who && find(who);
    if (!p) { close(); return; }
    about.hidden = !p.about; if (p.about && about.textContent !== p.about.label) about.textContent = p.about.label;
    if (!ready) { keep(box, []); return; }
    const lines = talk.of(p);
    if (hello && mark(lines) !== hello.after) hello = null; // (something was said: the greeting is over)
    if (more && mark(lines) !== more.after) more = null;
    const { you, them } = hello || more ? { you: null, them: null } : nowOf(lines);
    const before = lines.length > (you ? 1 : 0) + (them ? 1 : 0);
    const news = keep(box, [
      ...(you ? [{ key: you.key, make: () => h('p', { class: 'face-you', title: you.text, text: `${t('ui.you')}: ${you.text}` }) }] : []),
      ...(hello ? [{ key: 'hello', sign: hello.text, make: () => h('div', { class: 'face-says face-hello' }, spoken(hello.text), hello.tells ? h('div', { class: 'ct-chips' }, option(t('contacts.meet.yes'), hearMore), option(t('contacts.meet.no'), leave)) : null) }] : []),
      ...(more ? [tale(p)] : []),
      ...(them ? [{ key: them.key, sign: them.sign, make: () => h('div', { class: `face-says ${them.status || ''}`.trim() }, ...talk.told(them, fail)), tune: (e) => talk.tune(e, them) }] : []),
      ...(p.does && !p.can && !them ? [{ key: 'does', sign: p.does.label, make: () => h('button', { type: 'button', class: 'btn', text: p.does.label, onclick: async (e) => { const b = e.currentTarget; b.disabled = true; fail(await p.does.run()); b.disabled = false; talk.load(p.id); } }) }] : []),
      { key: 'problem', make: () => problem },
      ...(before ? [{ key: 'all', sign: t('contacts.all'), make: () => h('button', { type: 'button', class: 'face-all', text: F('all'), onclick: () => all(who) }) }] : []),
    ]);
    if (news) box.scrollTop = 0;
    // what they have just said, they say it: it is heard once
    const line = them && `${them.key}:${them.sign}`;
    if (line && said !== null && line !== said && words(them)) aloud(who, words(them));
    said = line || '';
    if (!hello && !more) talk.read(p.id); // (what they only announced is still news)
  }

  /** You are in front of someone (null: of nobody). */
  async function open(id) {
    const n = ++turn;
    if (!id || !find(id)) { close(); return; }
    who = id; said = null; hello = null; more = null; ready = false; fail('');
    sheet.toggleAttribute('data-face', true);
    draw();
    const error = await talk.load(id);
    if (n !== turn) return;
    const p = find(id);
    if (!p) { close(); return; }
    hello = greet(p, talk.of(p));
    if (hello) aloud(id, hello.text);
    ready = true; draw(); fail(error);
  }
  function close() { who = null; turn++; sheet.toggleAttribute('data-face', false); }

  /** You say something to them: true, it went. */
  async function write(text) {
    const p = who && find(who), id = who;
    if (!p) return false;
    fail('');
    const error = await talk.write(p, text);
    if (error && who === id) fail(error);
    return !error;
  }
  talk.on((id) => { if (who && (!id || id === who)) draw(); });
  return { open, close, write, refresh: () => { if (who) draw(); }, /** Who you are with. */ get who() { return who; }, /** The connection came back. */ again: () => { if (who) talk.load(who); } };
}
