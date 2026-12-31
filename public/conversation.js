// What you and someone have said to each other: one conversation for each one, wherever you talk to them. Their chat in the
// contacts (contacts-ui.js) and standing in front of them (face-ui.js) read this same one and write in it, so what you
// asked from one place is there in the other, and goes on.
//
//   linesOf(works)       what a conversation made of requests says (tested in Node)
//   nowOf(lines)         what is being said now: your last words and theirs (tested in Node)
//   greetingOf(…)        what someone says first when you go up to them (tested in Node)
//   nextOf(line, own)    what you may want to say after what they delivered (tested in Node)
//   createConversation() the conversations: their lines, writing in them, what you think of them, and what each line looks like
//
// What people say comes from an agent or from outside: it is written as text, or as the office's safe Markdown.

import { h } from './dom.js';
import { t, ta } from './i18n.js';
import { renderMarkdown } from './markdown.js';
import { callWorks, resultPart } from './request-ui.js';

/** How many of what you asked someone are read at first, and how many more each time you go up (`older`), to what the office gives. */
const WORKS = 12, MORE = 24, MOST = 500;

/**
 * What a conversation made of requests says, the oldest first and the last thing said at the end, whatever it answers: [{ key, sign, who, text?, work?, ts }]. `key` is always the
 * same for a line; `sign` changes when it has to be drawn again (how far they are is not that: it is written in its place).
 */
export function linesOf(works) {
  return [...works].reverse().filter((w) => w.status !== 'cancelled').flatMap((w) => [
    { key: `${w.id}:you`, sign: 'you', who: 'you', text: w.asked || w.title, ts: w.createdAt },
    { key: `${w.id}:them`, sign: `${w.status}:${w.answers?.length || 0}`, who: 'them', work: w, ts: w.updatedAt },
  ]).sort((a, b) => a.ts - b.ts);
}

/** How a line of theirs is: 'thinking', 'asking' (they wait for you) or ''. */
export const moodOfLine = (x) => (!x || x.who !== 'them' ? '' : x.work ? { working: 'thinking', asking: 'asking' }[x.work.status] || '' : x.status === 'asking' ? 'thinking' : x.pick ? 'asking' : '');

/** What is being said now: { you, them }. Their question comes first, then what they are on, then the last thing said. */
export function nowOf(lines) {
  const at = (mood) => lines.findLastIndex((x) => moodOfLine(x) === mood);
  const i = [at('asking'), at('thinking'), lines.length - 1].find((n) => n >= 0) ?? -1;
  if (i < 0) return { you: null, them: null };
  if (lines[i].who === 'you') return { you: lines[i], them: null };
  // (what they answer is not always the last thing you said)
  const w = lines[i].work;
  return { you: (w && lines.find((x) => x.key === `${w.id}:you`)) || lines.slice(0, i).findLast((x) => x.who === 'you') || null, them: lines[i] };
}

/** The words of the last thing they said to you, and which one it is: to say it aloud, once. */
export function lastHeard(lines) {
  const x = nowOf(lines).them, w = x?.work;
  if (!x || moodOfLine(x) === 'thinking') return { key: '', text: '' };
  return { key: `${x.key}:${w ? `${w.status}${w.answers?.length || 0}` : x.sign}`, text: w ? (w.status === 'asking' ? w.question?.text : w.text || w.error) || '' : x.text || '' };
}

/** What you could say after what they delivered: what they suggest and, if nothing, what is usually asked of something like it. */
export function nextOf(x) {
  const w = x?.work, usual = w ? { image: 'image', publication: '', channels: '' }[w.kind] ?? 'work' : 'talk';
  return w?.follow?.length ? w.follow : usual ? ta(`contacts.next.${usual}`) : [];
}
/** Whether it is something you can have an opinion of: what they delivered, or what they answered to a question. */
export const isResult = (x) => x?.who === 'them' && (x.work ? x.work.status === 'done' : x.status === 'answered' && !!x.said?.ask);
/** What can be wrong with it: said with a touch, and it is done again from there. */
export const WRONG = ['long', 'other', 'missing'];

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
  if (mood === 'asking' || note?.now || (mood && !them.work)) return null;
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
 * @param past     (id) => brings to `lines` what was said with someone of 'talk' before this page opened → why it could not, or ''
 * @param say      (id, text) => you write to one of 'talk'
 * @param office   () => the office you watch
 * @param mark     (id of what you asked, { mark, why }) => you say what you think of an answer of the team's
 * @param voice    their voice (voice.js), to hear a message
 * @param ways     () => who else can help, when a line says to ask someone else (`guide`): [{ label, run }]
 * @param open     (id) => you go and talk to someone else: whoever they made because you asked for them
 * @param requests what you asked, while it goes on (request-ui.js)
 */
export function createConversation({ find, lines, past = async () => '', say, office = () => 'main', ways = () => [], open = () => {}, requests, mark = async () => ({ ok: false }), voice = null }) {
  const works = new Map(), turns = new Map(), heard = new Set(), keys = new WeakMap(), dropped = new Set();
  const wanted = new Map(), whole = new Set(); // how far back each one is read, and with whom there is nothing older
  let count = 0;
  const tell = (id) => { for (const fn of heard) fn(id); };
  const keyOf = (x) => { if (!keys.has(x)) keys.set(x, `t${++count}`); return keys.get(x); };

  /** All that was said with someone, oldest first. */
  const of = (p) => {
    const all = p.via === 'work' ? linesOf(works.get(p.id) || []) : lines(p.id).map((x) => ({ ...x, key: keyOf(x), sign: JSON.stringify([x.status, x.text, x.pick?.length || 0]), said: x }));
    // (`with`: who said it, and whether it is the last thing said: only there you are offered how to go on)
    return all.map((x, i) => ({ ...x, with: p, last: i === all.length - 1 }));
  };
  const opinion = (x) => (x.work ? x.work.mark : x.said?.mark) || null;
  /** How a line looks besides what it says: what you thought of it, and whether it is the last one. */
  const how = (x) => (isResult(x) ? JSON.stringify([opinion(x), x.last, dropped.has(x.key), !!voice?.canSpeak()]) : '');
  /** The request that waits for what you write now, if there is one. */
  const question = (p) => (works.get(p.id) || []).find((w) => w.status === 'asking') || null;

  /** Reads what you asked someone: → the reason it could not, or ''. */
  async function load(id) {
    const p = find(id), n = (turns.get(id) || 0) + 1;
    if (!p) return '';
    if (p.via !== 'work') { const error = await past(id); tell(id); return error; }
    turns.set(id, n);
    const limit = wanted.get(id) || WORKS;
    const [, name, slug = ''] = id.split(':'), plugin = id.startsWith('plugin:');
    const out = await callWorks('GET', `?plugin=${encodeURIComponent(plugin ? name : id)}${plugin ? `&persona=${encodeURIComponent(slug)}` : ''}&limit=${limit}`);
    if (turns.get(id) !== n) return '';
    if (!out.works) return out.error || '';
    works.set(id, out.works);
    whole[out.works.length < limit || limit >= MOST ? 'add' : 'delete'](id);
    tell(id);
    return '';
  }
  /** You went up to the first thing that is read: what was said before it. → whether there was more to ask for. */
  async function older(id) {
    if (find(id)?.via !== 'work' || whole.has(id) || !works.has(id)) return false;
    const was = wanted.get(id) || WORKS;
    wanted.set(id, Math.min(MOST, was + MORE));
    if (await load(id)) { wanted.set(id, was); return false; }
    return true;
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
  async function write(p, text, after = null) {
    if (p.via !== 'work') { say(p.id, text, after); tell(p.id); return ''; }
    const q = question(p);
    if (q) return answer(q, { text });
    const out = await callWorks('POST', '', { character: p.id, text, office: office(), after: after || undefined });
    if (!out.ok) return out.error || '?';
    requests.hear(out.work);
    return '';
  }

  /**
   * What you can say of a result: null when it is not one. { mark: what you said of it ('up' | 'down' | null), like(), dislike(),
   * undo(), wrong: [{ label, run }] (you said you do not like it, and not why), next: [{ label, run }] (going on from it) }.
   */
  function after(x, fail = () => {}) {
    if (!isResult(x)) return null;
    const w = x.work, p = x.with, id = w ? w.id : x.said.ask, was = opinion(x);
    const put = (m) => {
      if (!w) { x.said.mark = m; tell(p.id); return; }
      const list = works.get(w.character); if (list) works.set(w.character, list.map((y) => (y.id === w.id ? { ...y, mark: m } : y))); tell(w.character);
    };
    const say_ = async (v, why = '') => {
      put(v ? { v, why } : null); // (here at once)
      const out = await (w ? callWorks('POST', `/${encodeURIComponent(id)}/react`, { mark: v, why }) : mark(id, { mark: v, why }));
      if (!out.ok) { put(was); fail(out.error); } else if (w) requests.hear(out.work);
    };
    const go = (text) => write(p, text, id).then((error) => { if (error) fail(error); });
    const can = x.last && p.can !== false && !(w && question(p));
    return {
      mark: was?.v || null, like: () => say_('up'), dislike: () => { dropped.delete(x.key); say_('down'); }, undo: () => say_(null),
      wrong: can && was?.v === 'down' && !was.why && !dropped.has(x.key) ? [...WRONG.map((k) => ({ label: t(`contacts.wrong.${k}.0`), run: () => { say_('down', t(`contacts.wrong.${k}.0`)); go(t(`contacts.wrong.${k}.1`)); } })), { label: t('contacts.wrong.no'), run: () => { dropped.add(x.key); tell(p.id); } }] : [],
      next: [...(w?.made && find(w.made.character) ? [{ label: t('contacts.talkTo', { name: w.made.name }), run: () => open(w.made.character) }] : []), ...(can ? nextOf(x).map((label) => ({ label, run: () => go(label) })) : [])],
    };
  }

  const chip = (label, onclick) => h('button', { type: 'button', class: 'ct-chip', onclick, text: label });
  const chips = (...all) => h('div', { class: 'ct-chips' }, ...all);
  const md = (text) => { const e = h('div', { class: 'md' }); e.innerHTML = renderMarkdown(text); return e; };
  const thinking = (text) => h('p', { class: 'rq-now' }, h('span', { class: 'rq-dot', 'aria-hidden': 'true' }), h('span', { class: 'ct-now', text }));
  /** 👍 👎 and 🔊 under what they gave you, and what you may want to say next, as in any chat. */
  function under(x, fail) {
    const a = after(x, fail);
    if (!a) return [];
    const b = (icon, label, on, run) => h('button', { type: 'button', class: 'ct-react', 'aria-pressed': String(!!on), 'aria-label': label, title: label, onclick: run, text: icon });
    const hear = voice?.canSpeak() ? b('🔊', t('voice.hear'), false, () => (voice.speaking === x.with.id ? voice.hush() : voice.speak(x.with.id, x.work ? x.work.text : x.text))) : null;
    const ways = a.wrong.length ? a.wrong : a.next;
    return [h('div', { class: 'ct-reacts' }, b('👍', t('contacts.like'), a.mark === 'up', a.mark === 'up' ? a.undo : a.like), b('👎', t('contacts.dislike'), a.mark === 'down', a.mark === 'down' ? a.undo : a.dislike), hear),
      a.wrong.length ? h('p', { class: 'ct-ask', text: t('contacts.wrong.ask') }) : null, ways.length ? chips(ways.map((o) => chip(o.label, once(o.run)))) : null].filter(Boolean);
  }
  /** A chip is pressed once: the ones beside it wait too. */
  const once = (run) => (e) => { for (const b of e.currentTarget.parentElement.children) b.disabled = true; run(); };
  /** What a line says, and what you can answer to it. `fail(error)`: where it is told when that does not work. `bare`: only what they say. */
  function told(x, fail = () => {}, bare = false) { return [...says(x, fail), ...(bare ? [] : under(x, fail))]; }
  function says(x, fail) {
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
    else works.set(w.character, [w, ...(list || [])].slice(0, (wanted.get(w.character) || WORKS) + 1));
    tell(w.character);
  });

  return {
    of, how, question, load, older, read, write, told, tune, after,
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
