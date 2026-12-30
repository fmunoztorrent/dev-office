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
 */
export function createFace({ sheet, find, talk, all, card, aloud }) {
  let who = null, hello = null, said = null, ready = false, turn = 0;
  const box = h('div', { class: 'face', 'aria-live': 'polite' });
  const about = h('button', { type: 'button', class: 's-mini face-card', onclick: () => { const p = who && find(who); if (p) card(p); } });
  sheet.querySelector('.sheet-head').after(box);
  sheet.querySelector('.sheet-x').before(about);
  const problem = h('p', { class: 'b-problem', role: 'status' });
  const fail = (error) => { problem.textContent = error || ''; };

  /** What they greet you with: the same one while you are with them. */
  function greet(p, lines) {
    const g = greetingOf({ person: p, lines });
    if (!g) return null;
    const ways = ta(`contacts.meet.${g.key}`, g.vars);
    return ways[(new Date().getDate() + p.name.length) % ways.length];
  }
  /** The words of a line, to say them aloud. */
  const words = (x) => (x.work ? (x.work.status === 'working' ? '' : x.work.question?.text || x.work.text || x.work.error || '') : x.status === 'asking' ? '' : x.text).replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();

  function draw() {
    const p = who && find(who);
    if (!p) { close(); return; }
    about.hidden = !p.about; if (p.about && about.textContent !== p.about.label) about.textContent = p.about.label;
    if (!ready) { keep(box, []); return; }
    const lines = talk.of(p);
    if (hello && lines.at(-1)?.key !== hello.after) hello = null; // (something was said: the greeting is over)
    const { you, them } = hello ? { you: null, them: null } : nowOf(lines);
    const before = lines.length > (you ? 1 : 0) + (them ? 1 : 0);
    const news = keep(box, [
      ...(you ? [{ key: you.key, make: () => h('p', { class: 'face-you', title: you.text, text: `${t('ui.you')}: ${you.text}` }) }] : []),
      ...(hello ? [{ key: 'hello', sign: hello.text, make: () => h('div', { class: 'face-says' }, h('p', { text: hello.text })) }] : []),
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
    talk.read(p.id);
  }

  /** You are in front of someone (null: of nobody). */
  async function open(id) {
    const n = ++turn;
    if (!id || !find(id)) { close(); return; }
    who = id; said = null; hello = null; ready = false; fail('');
    sheet.toggleAttribute('data-face', true);
    draw();
    const error = await talk.load(id);
    if (n !== turn) return;
    const p = find(id);
    if (!p) { close(); return; }
    const lines = talk.of(p), text = greet(p, lines);
    if (text) { hello = { text, after: lines.at(-1)?.key }; aloud(id, text); }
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
