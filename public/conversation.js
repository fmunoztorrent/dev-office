// What you and someone have said to each other: one conversation for each one, wherever you talk to them. Their chat in the
// contacts (contacts-ui.js) and standing in front of them (face-ui.js) read this same one and write in it, so what you
// asked from one place is there in the other, and goes on.
//
//   linesOf(works)       what a conversation made of requests says (tested in Node)
//   nowOf(lines)         what is being said now: your last words and theirs (tested in Node)
//   greetingOf(…)        what someone says first when you go up to them (tested in Node)
//   createConversation() the conversations: their lines, writing in them, and what each line looks like
//
// What people say comes from an agent or from outside: it is written as text, or as the office's safe Markdown.

import { h } from './dom.js';
import { t } from './i18n.js';
import { renderMarkdown } from './markdown.js';
import { callWorks, resultPart } from './request-ui.js';

/** How many of what you asked someone are read: the conversation goes back that far. */
const WORKS = 12;

/**
 * What a conversation made of requests says, oldest first: [{ key, sign, who, text?, work?, ts }]. `key` is always the
 * same for a line; `sign` changes when it has to be drawn again (how far they are is not that: it is written in its place).
 */
export function linesOf(works) {
  return [...works].reverse().filter((w) => w.status !== 'cancelled').flatMap((w) => [
    { key: `${w.id}:you`, sign: 'you', who: 'you', text: w.asked || w.title, ts: w.createdAt },
    { key: `${w.id}:them`, sign: `${w.status}:${w.answers?.length || 0}`, who: 'them', work: w, ts: w.updatedAt },
  ]);
}

/** How a line of theirs is: 'thinking', 'asking' (they wait for you) or ''. */
export const moodOfLine = (x) => (!x || x.who !== 'them' ? '' : x.work ? { working: 'thinking', asking: 'asking' }[x.work.status] || '' : x.status === 'asking' ? 'thinking' : x.pick ? 'asking' : '');

/** What is being said now: { you, them }. Their question comes first, then what they are on, then the last thing said. */
export function nowOf(lines) {
  const at = (mood) => lines.findLastIndex((x) => moodOfLine(x) === mood);
  const i = [at('asking'), at('thinking'), lines.length - 1].find((n) => n >= 0) ?? -1;
  if (i < 0) return { you: null, them: null };
  if (lines[i].who === 'you') return { you: lines[i], them: null };
  return { you: lines.slice(0, i).findLast((x) => x.who === 'you') || null, them: lines[i] };
}

const short = (text) => { const x = String(text || '').replace(/\s+/g, ' ').trim().replace(/\.$/, ''); return x.length > 70 ? `${x.slice(0, 69).trimEnd()}…` : x; };
/** What you asked someone is told as that, and not as one more thing they did a moment later. */
const SAME = 60_000;
/**
 * What someone says first when you go up to them: the last thing they did. null: they are waiting for your answer (or about
 * to answer you), and that goes first. If not, { key, vars, tells }: `key`, one of the texts of `meet` in the locales;
 * `tells`, what there is if you want to hear more: 'talk' (what you last said to each other), 'note', 'did' or ''.
 * @param did  the last thing they did by themselves: { ts, kind: 'worked'|'seen', text, more: [what else there is to tell] }, or null
 */
export function greetingOf({ person, lines, did = null }) {
  const { you, them } = nowOf(lines), mood = moodOfLine(them), note = person.notes?.[0], more = !!did?.more?.length;
  const says = (key, what, tells) => ({ key, vars: { name: person.name, what: short(what) }, tells });
  if (mood === 'asking' || (mood && !them.work)) return null;
  if (note) return says('told', note.title, note.items?.length || note.acts?.length ? 'note' : '');
  if (mood) return says('doing', you?.text || them.work.title, 'talk');
  if (person.busy && person.now) return says('busy', person.now, more ? 'did' : '');
  const w = them?.work, last = lines.at(-1);
  if (last && !(did && did.ts > last.ts + SAME && (!w || w.seen))) return says(!w ? 'back' : w.status === 'failed' ? 'failed' : 'did', you?.text || w?.title || last.text, 'talk');
  if (did) return says(did.kind, did.text, more ? 'did' : '');
  return says(person.can ? 'free' : person.does ? 'button' : 'away', '', '');
}

/**
 * @param find     (id) => that person, as the contacts have them (`everyone` in main.js), or null
 * @param lines    (id) => what was said with someone of via 'talk': [{ who, text, ts, status, pick, guide }]
 * @param say      (id, text) => you write to one of 'talk'
 * @param office   () => the office you watch
 * @param ways     () => who else can help, when a line says to ask someone else (`guide`): [{ label, run }]
 * @param requests what you asked, while it goes on (request-ui.js)
 */
export function createConversation({ find, lines, say, office = () => 'main', ways = () => [], requests }) {
  const works = new Map(), turns = new Map(), heard = new Set(), keys = new WeakMap();
  let count = 0;
  const tell = (id) => { for (const fn of heard) fn(id); };
  const keyOf = (x) => { if (!keys.has(x)) keys.set(x, `t${++count}`); return keys.get(x); };

  /** All that was said with someone, oldest first. */
  const of = (p) => (p.via === 'work' ? linesOf(works.get(p.id) || []) : lines(p.id).map((x) => ({ ...x, key: keyOf(x), sign: JSON.stringify([x.status, x.text, x.pick?.length || 0]), said: x })));
  /** The request that waits for what you write now, if there is one. */
  const question = (p) => (works.get(p.id) || []).find((w) => w.status === 'asking') || null;

  /** Reads what you asked someone: → the reason it could not, or ''. */
  async function load(id) {
    const p = find(id), n = (turns.get(id) || 0) + 1;
    if (p?.via !== 'work') return '';
    turns.set(id, n);
    const [, name, slug = ''] = id.split(':'), plugin = id.startsWith('plugin:');
    const out = await callWorks('GET', `?plugin=${encodeURIComponent(plugin ? name : id)}${plugin ? `&persona=${encodeURIComponent(slug)}` : ''}&limit=${WORKS}`);
    if (turns.get(id) !== n) return '';
    if (!out.works) return out.error || '';
    works.set(id, out.works);
    tell(id);
    return '';
  }
  /** You have it in front of you: how it ended is not news any more. */
  function read(id) {
    const news = (works.get(id) || []).find((w) => !w.open && !w.seen);
    if (!news) return;
    works.set(id, works.get(id).map((w) => (w.open ? w : { ...w, seen: true })));
    requests.seen(news);
  }
  /** You answer what they asked: they are on it at once, without waiting for the office; if it did not arrive, they ask again. → its reason, or ''. */
  async function answer(w, body) {
    const put = (next) => { const list = works.get(w.character); if (list) { works.set(w.character, list.map((x) => (x.id === w.id ? next : x))); tell(w.character); } };
    if (!(body.skip && w.question?.closing)) put({ ...w, status: 'working', question: null, progress: '' });
    const out = await callWorks('POST', `/${encodeURIComponent(w.id)}/answer`, body);
    if (out.ok) { requests.hear(out.work); return ''; }
    put(w);
    return out.error || '?';
  }
  /** You write to them: an answer, if they asked; if not, something new. → why it could not be sent, or ''. */
  async function write(p, text) {
    if (p.via !== 'work') { say(p.id, text); tell(p.id); return ''; }
    const q = question(p);
    if (q) return answer(q, { text });
    const out = await callWorks('POST', '', { character: p.id, text, office: office() });
    if (!out.ok) return out.error || '?';
    requests.hear(out.work);
    return '';
  }

  const chip = (label, onclick) => h('button', { type: 'button', class: 'ct-chip', onclick, text: label });
  const chips = (...all) => h('div', { class: 'ct-chips' }, ...all);
  const md = (text) => { const e = h('div', { class: 'md' }); e.innerHTML = renderMarkdown(text); return e; };
  const thinking = (text) => h('p', { class: 'rq-now' }, h('span', { class: 'rq-dot', 'aria-hidden': 'true' }), h('span', { class: 'ct-now', text }));
  /** What a line says, and what you can answer to it. `fail(error)`: where it is told when that does not work. */
  function told(x, fail = () => {}) {
    const w = x.work;
    if (!w) {
      const pick = x.said?.pick, choose = (o) => () => { x.said.pick = null; tell(''); o.run(); };
      return [x.status === 'asking' ? thinking(t('ui.btwThinking')) : h('p', { text: x.text }), pick ? chips(pick.map((o) => chip(o.label, choose(o)))) : x.guide ? chips(ways().map((o) => chip(o.label, o.run))) : null].filter(Boolean);
    }
    const act = (what, body) => async (e) => {
      const b = e.currentTarget; b.disabled = true;
      const out = await callWorks('POST', `/${encodeURIComponent(w.id)}/${what}`, body);
      if (out.ok) requests.hear(out.work); else { b.disabled = false; fail(out.error); }
    };
    if (w.status === 'working') return [thinking(w.progress || t('works.ui.now')), chips(chip(t('works.ui.stop'), act('cancel', {})))];
    if (w.status !== 'asking') return [resultPart(w, { changed: (next) => { requests.hear(next); load(w.character); } })];
    const q = w.question || { text: '' }, choose = (body) => async (e) => { e.currentTarget.disabled = true; fail(await answer(w, body)); };
    return [q.closing && w.text ? md(w.text) : h('p', { text: q.text }), chips((q.options || []).map((o) => chip(o, choose({ text: o }))), chip(t(`works.ui.${q.closing ? 'fine' : 'decide'}`), choose({ skip: true })))];
  }
  /** How far they are, written where it is: nothing else of the line moves. */
  function tune(el, x) {
    const now = x.work?.status === 'working' && el.querySelector('.ct-now'), text = now && (x.work.progress || t('works.ui.now'));
    if (now && now.dataset.said !== text) { now.dataset.said = text; now.textContent = text; }
  }

  requests.listen((w) => {
    const list = works.get(w.character), i = list ? list.findIndex((x) => x.id === w.id) : -1;
    if (w.removed) { if (i >= 0) works.set(w.character, list.filter((x) => x.id !== w.id)); }
    else if (i >= 0) works.set(w.character, list.with(i, w));
    else works.set(w.character, [w, ...(list || [])].slice(0, WORKS));
    tell(w.character);
  });

  return {
    of, question, load, read, write, told, tune,
    /** What you asked someone, the last one first. */
    works: (id) => works.get(id) || [],
    /** What someone is doing with you: 'thinking', 'asking' or ''. */
    mood(p) {
      if (p.via !== 'work') return moodOfLine(lines(p.id).at(-1));
      const open = requests.of(p.id);
      return open.some((w) => w.status === 'asking') ? 'asking' : open.length ? 'thinking' : '';
    },
    /** fn(id) when something is said with someone ('': it may be anyone). Returns how to stop. */
    on(fn) { heard.add(fn); return () => heard.delete(fn); },
  };
}
