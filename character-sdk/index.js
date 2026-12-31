// The character SDK: what a character can do in the office, as data. A character is a recipe (a JSON object): who they
// are, what wakes them, and the steps they take each time. It has no code, so one can be written by talking to a model,
// read before it is hired, and shared as a file. The office's kernel (server/kernel.js) runs it and is the only one that
// touches anything: a recipe asks, by name, for what is in VERBS, and only for what you allowed (needsOf).
//
// The steps pass a list of items from one to the next, as they come from wherever they come. Nothing here knows about
// any service: a ticket, a mail, a price or a failed build are all "an item with fields".
//
//   { "sdk": 1, "id": "deadlines", "version": "1.0.0", "icon": "⏰", "name": { "en": "…", "es": "…" },
//     "description": …, "look": { "name": "Vera" },
//     "wakes": [{ "every": 30 }, { "at": "09:00", "days": [1,2,3,4,5] }, { "on": "service.down" }],
//     "does":  [{ "do": "read", "source": "calendar" }, { "do": "keep", "where": [{ "field": "due", "within": 24 }] },
//               { "do": "new", "key": "id" }, { "do": "notify", "title": "{count} due today", "line": "{title}" }] }
//
// How any character talks with the office (a request, its progress, a question, what it delivers) is in talk.js: the same
// for these, for a plugin's and for whoever has an agent inside.
//
// No dependencies and no DOM: the office, the tests and anyone's tools read the same contract. Types: index.d.ts.

export * from './talk.js';

export const SDK_VERSION = 1;
export const CHARACTER_ID = /^[a-z][a-z0-9-]{1,39}$/;

/** What happens in the office and can wake someone. Each one brings an item: { event, title, text, office, at, … }. */
export const EVENTS = Object.freeze(['service.up', 'service.down', 'task.done', 'task.failed', 'agent.waiting', 'archive.new']);
/** The other thing that wakes them: someone asks them something, in their words. It brings one item: { text, source }. */
export const REQUEST = 'request';
/** And the one that wakes whoever advises: the user is about to send something straight to an agent. They answer before it goes (`advise`). */
export const PROMPT = 'prompt';
/** What can be read of the office itself (the `office` verb). */
export const VIEWS = Object.freeze(['tasks', 'waiting', 'services', 'proposals', 'agents']);

/**
 * What a character does on the scene (the `act` verb). It never talks to a graphics engine: the game moves them
 * (public/sim.js, perform) and every engine draws them as it draws anyone, so an act works in all of them.
 */
export const ACTS = Object.freeze(['come', 'visit', 'board', 'coffee', 'cheer']);
export const PEOPLE = Object.freeze(['manager', 'backend', 'frontend', 'qa']);

/** Something of their own that the user's agents have, for the `agent` verb: 'mcp:<connection>' or 'skill:<name>'. */
export const USE = /^(mcp|skill):[\w.-]{1,80}(:[\w.-]{1,80})?$/;
export const USES = 6;
/** Its name for a person: 'mcp:claude_ai_Google_Calendar' → 'Google Calendar'. */
export const useName = (id) => String(id).replace(/^(mcp|skill):/, '').replace(/^claude_ai_/, '').replace(/^.*:/, '').replace(/_+/g, ' ').trim();

const FIELD = /^[\w$-]+(\.[\w$-]+)*$/;
const isStr = (v, max = 2000) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const like = (v, re) => typeof v === 'string' && re.test(v);
const field = (v) => isStr(v, 200) && FIELD.test(v);
const localized = (v, max) => isStr(v, max) || (isObj(v) && Object.keys(v).length > 0 && Object.values(v).every((x) => isStr(x, max)));
const message = {
  title: [true, (v) => localized(v, 300), 'a text; {count}, {summary} and any {field} of the first item'],
  line: [false, (v) => localized(v, 500), 'one per item: a text with its {fields}'],
};

/**
 * How a character looks to whoever uses it. It never brings a screen of its own: the game draws it from the recipe, the
 * same for all, so what keeps it simple is here. One main button (`action`); at most `asks` questions without an answer
 * already in them (`value`), the only ones in sight; and up to `inputs` in all, the rest folded away.
 */
export const INTERFACE = Object.freeze({ action: 28, asks: 3, inputs: 6, label: 80 });
/** What someone gets from a character, in the order it is told. */
export const GIVES = Object.freeze(['result', 'notice', 'work', 'note', 'scene', 'advice']);

/**
 * The verbs: everything a character can do. `needs(step)`: the permission it takes (null: none); `args`: what each one
 * takes, [required, check, what it is]. `writes`: it leaves something behind, so a trial only tells it; `gives`: what that is (GIVES).
 */
export const VERBS = Object.freeze({
  read: {
    does: 'gets items from a data source of the office', needs: (s) => `source:${s.source}`,
    args: {
      source: [true, (v) => isStr(v, 60), 'the id of a source'],
      query: [false, isObj, 'what its driver lets change at reading time'],
      items: [false, field, 'where the list is inside what it gives (data.issues); without it, the data itself'],
    },
  },
  office: {
    does: 'gets items from the office itself: tasks, what waits for the user, services, the archive\'s proposals, agents', needs: () => 'office',
    args: { what: [true, (v) => VIEWS.includes(v), VIEWS.join(' | ')] },
  },
  search: {
    does: 'gets entries of the company\'s archive', needs: () => 'archive:read',
    args: { query: [true, (v) => isStr(v, 300), 'the words to look for; {request}: what they were asked'], limit: [false, (v) => Number.isInteger(v) && v > 0 && v <= 50, '1 to 50'] },
  },
  new: {
    does: 'keeps only what was not seen before (remembered between runs). The first time it only learns what is already there',
    args: {
      key: [true, (v) => (Array.isArray(v) ? v.length > 0 && v.length <= 6 && v.every(field) : field(v)), 'the field that identifies an item, or several: ["id", "status"] also tells a change of status'],
      first: [false, (v) => ['quiet', 'all'].includes(v), 'quiet (the default) | all: also tell what was there the first time'],
    },
  },
  keep: {
    does: 'keeps only the items that pass every rule (any: true: one is enough), without a model',
    args: { where: [true, (v) => Array.isArray(v) && v.length > 0 && v.length <= 12, 'rules: { field, and one of is, not, has, in, over, under, exists, since, within }'], any: [false, (v) => typeof v === 'boolean', 'true | false'] },
  },
  first: {
    does: 'keeps the first ones, sorted by a field if it says so',
    args: { count: [true, (v) => Number.isInteger(v) && v > 0 && v <= 200, '1 to 200'], by: [false, field, 'a field'], desc: [false, (v) => typeof v === 'boolean', 'true: the highest first'] },
  },
  think: {
    does: 'the office\'s model picks the items that matter and adds a {note} to each, and a {summary} of them all. Only when rules are not enough: it costs',
    needs: () => 'think',
    args: { ask: [true, (v) => isStr(v, 2000), 'what to judge or to write'] },
  },
  notify: {
    does: 'tells the user: it waits for them in the office until they see it', needs: () => 'notify', writes: true, gives: 'notice',
    args: {
      ...message,
      link: [false, (v) => isStr(v, 500), 'the address of each item: https://…/{key}'],
      urgent: [false, (v) => typeof v === 'boolean', 'true: with a sound'],
    },
  },
  say: { does: 'says it in a bubble, at their desk', needs: () => null, writes: true, gives: 'scene', args: { title: message.title } },
  act: {
    does: 'does something on the scene: come (walks to where the user is, hand up), visit (goes to talk with someone of the team), board (goes to the whiteboard), coffee (goes for one), cheer (celebrates)', needs: () => null, writes: true, gives: 'scene',
    args: { what: [true, (v) => ACTS.includes(v), ACTS.join(' | ')], to: [false, (v) => PEOPLE.includes(v), `who they visit: ${PEOPLE.join(' | ')}`], title: [false, message.title[1], 'what they say there'] },
  },
  save: {
    does: 'keeps it in the company\'s archive', needs: () => 'archive:write', writes: true, gives: 'note',
    args: { ...message, kind: [false, (v) => ['note', 'decision', 'doc'].includes(v), 'note | decision | doc'] },
  },
  propose: {
    does: 'proposes work to the office. The user reads it and accepts it before any agent gets it', needs: () => 'propose', writes: true, gives: 'work',
    args: { ...message, title: [true, (v) => localized(v, 2000), 'the brief; {count}, {summary} and any {field} of the first item'] },
  },
  advise: {
    does: 'reads what the user is about to send straight to an agent and, only if it is worth stopping them, tells them in one sentence, with what the office has to do it better. It never changes nor stops what they wrote. Only for who wakes with { "on": "prompt" }, and it is all they do: it costs',
    needs: () => ['advise', 'think'], writes: true, gives: 'advice',
    args: {
      ask: [true, (v) => isStr(v, 2000), 'when to speak and what to look at'],
      about: [false, (v) => isStr(v, 200), 'the one subject they know about ("what things cost"). Several may advise: the one whose subject it is speaks, and who has none speaks of the rest'],
    },
  },
  agent: {
    does: 'hands it to one of the user\'s agents, which uses its own tools, one after another, for as long as it takes, asks if something is missing and delivers the result. Only for who is asked (every wake is { "on": "request" }) and only as the last step: it costs',
    needs: (s) => ['agent', ...(Array.isArray(s.uses) ? s.uses : []).map((u) => `use:${u}`)], writes: true, gives: 'result',
    args: {
      uses: [false, (v) => Array.isArray(v) && v.length > 0 && v.length <= USES && v.every((u) => like(u, USE)) && new Set(v).size === v.length, `what the job cannot be done without, of what the user's agents have: up to ${USES} ids (mcp:…, skill:…)`],
      ask: [true, (v) => isStr(v, 2000), 'the job: what to do and what to deliver. What they were asked and the items go with it'],
    },
  },
});

/** The rules of `keep`: [the check of its value, whether it passes]. `since`/`within`: hours back / ahead from now. */
const RULES = {
  is: [(v) => v === null || ['string', 'number', 'boolean'].includes(typeof v), (x, v) => same(x, v)],
  not: [(v) => v === null || ['string', 'number', 'boolean'].includes(typeof v), (x, v) => !same(x, v)],
  has: [(v) => isStr(v, 200), (x, v) => fold(x).includes(fold(v))],
  in: [(v) => Array.isArray(v) && v.length > 0 && v.length <= 50, (x, v) => v.some((y) => same(x, y))],
  over: [(v) => typeof v === 'number', (x, v) => x !== null && x !== '' && Number(x) > v],
  under: [(v) => typeof v === 'number', (x, v) => x !== null && x !== '' && Number(x) < v],
  exists: [(v) => typeof v === 'boolean', (x, v) => (x !== undefined && x !== null && x !== '') === v],
  since: [(v) => typeof v === 'number' && v > 0, (x, v, now) => { const at = when(x); return at !== null && at <= now && at >= now - v * 3600_000; }],
  within: [(v) => typeof v === 'number' && v > 0, (x, v, now) => { const at = when(x); return at !== null && at >= now && at <= now + v * 3600_000; }],
};
const flat = (v) => (v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const fold = (v) => flat(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const same = (a, b) => (Array.isArray(a) ? a.some((x) => same(x, b)) : fold(a) === fold(b));
/** A date in ms: a timestamp (s or ms) or a text a Date reads; null if neither. */
function when(v) {
  if (typeof v === 'number' || /^\d{10,13}$/.test(String(v ?? ''))) { const n = Number(v); return n < 1e11 ? n * 1000 : n; }
  const ms = Date.parse(String(v ?? ''));
  return Number.isNaN(ms) ? null : ms;
}

// ---------------------------------------------------------------- the check

const HEX = /^#[0-9a-f]{6}$/i;
const ruleOf = (op) => (Object.hasOwn(RULES, op) ? RULES[op] : null);

/** What is wrong with a rule of `keep`, or null. `pending(value)`: its value comes later (an input). */
export function checkRule(r, pending = () => false) {
  const op = isObj(r) ? Object.keys(r).filter((k) => k !== 'field') : [];
  if (!isObj(r) || (!field(r.field) && !pending(r.field)) || op.length !== 1 || !ruleOf(op[0])) return { at: '', what: `{ field, and one of ${Object.keys(RULES).join(', ')} }` };
  return pending(r[op[0]]) || ruleOf(op[0])[0](r[op[0]]) ? null : { at: `.${op[0]}`, what: 'not a value for this rule' };
}

const GETS = ['read', 'office', 'search']; // the verbs that bring something by themselves
const wakesWith = (c, on) => (Array.isArray(c?.wakes) ? c.wakes : []).filter((w) => w?.on === on).length;
/** Whether they are asked in words ("translate this"): the game gives them a place to write. */
export const inWords = (c) => wakesWith(c, REQUEST) > 0;
/** Whether they only work when they are asked. */
const onlyAsked = (c) => inWords(c) && wakesWith(c, REQUEST) === c.wakes.length;
/** Whether they advise you before a prompt of yours goes: it is the only thing they do. */
export const advises = (c) => wakesWith(c, PROMPT) === 1 && c.wakes.length === 1 && Array.isArray(c.does) && c.does.length === 1 && c.does[0]?.do === 'advise';
/** Whether they have something to do when you ask, or only when something happens. */
export const onRequest = (c) => inWords(c) || (Array.isArray(c?.does) && GETS.includes(c.does[0]?.do));

/**
 * Whether a recipe keeps the contract: { ok, errors }, each error saying where and what goes there. What the contract does
 * not know is an error, never ignored: a character never seems to do something it does not.
 */
export function checkCharacter(c) {
  const errors = [];
  const bad = (where, what) => { errors.push(`${where}: ${what}`); };
  const only = (o, keys, where) => { for (const k of Object.keys(o)) if (!keys.includes(k)) bad(`${where}${where ? '.' : ''}${k}`, `unknown (there are: ${keys.join(', ')})`); };
  if (!isObj(c)) return { ok: false, errors: ['a character is an object'] };
  only(c, ['sdk', 'id', 'version', 'icon', 'name', 'description', 'action', 'look', 'inputs', 'wakes', 'does', 'thinks'], '');
  if (c.sdk !== undefined && c.sdk !== SDK_VERSION) bad('sdk', `${SDK_VERSION} is what this office reads`);
  if (!like(c.id, CHARACTER_ID)) bad('id', 'a-z, 0-9 and -, 2 to 40');
  if (c.version !== undefined && !like(c.version, /^\d+\.\d+\.\d+$/)) bad('version', '1.0.0');
  if (c.icon !== undefined && !(isStr(c.icon, 8))) bad('icon', 'one emoji');
  if (!localized(c.name, 60)) bad('name', 'what they do, in a few words: a text or { en, es }');
  if (c.description !== undefined && !localized(c.description, 500)) bad('description', 'a text or { en, es }');
  if (c.action !== undefined && !localized(c.action, INTERFACE.action)) bad('action', `their button: what you ask them, starting with a verb, up to ${INTERFACE.action} characters: a text or { en, es }`);
  else if (c.action !== undefined && !onRequest(c)) bad('action', `there is nothing to do when asked: they would have to wake with { on: "${REQUEST}" }, or start with one of ${GETS.join(', ')}`);
  if (!isObj(c.look) || !isStr(c.look.name, 30)) bad('look.name', "the character's first name");
  else {
    only(c.look, ['name', 'sex', 'style', 'shirt', 'hair', 'skin', 'glasses', 'beard'], 'look');
    if (c.look.sex !== undefined && !['f', 'm'].includes(c.look.sex)) bad('look.sex', 'f | m');
    for (const k of ['shirt', 'hair', 'skin']) if (c.look[k] !== undefined && !like(c.look[k], HEX)) bad(`look.${k}`, '#rrggbb');
  }
  if (c.thinks !== undefined && !(Number.isInteger(c.thinks) && c.thinks > 0 && c.thinks <= 200)) bad('thinks', 'how many times a day at most it asks the model: 1 to 200');

  const inputs = Array.isArray(c.inputs) ? c.inputs : [];
  if (c.inputs !== undefined && !Array.isArray(c.inputs)) bad('inputs', 'a list');
  if (inputs.length > INTERFACE.inputs) bad('inputs', `${INTERFACE.inputs} at most: the rest, decide it in the recipe`);
  if (inputs.filter((x) => isObj(x) && x.value === undefined).length > INTERFACE.asks) bad('inputs', `${INTERFACE.asks} at most without a value: give the others the answer most people would`);
  inputs.forEach((x, i) => {
    if (!isObj(x)) return bad(`inputs[${i}]`, 'an object');
    only(x, ['id', 'type', 'label', 'value'], `inputs[${i}]`);
    if (!like(x.id, /^[a-z][a-zA-Z0-9]{0,30}$/)) bad(`inputs[${i}].id`, 'a name: letters and digits');
    else if (inputs.findIndex((y) => y?.id === x.id) !== i) bad(`inputs[${i}].id`, `"${x.id}" is there twice`);
    if (!['source', 'text', 'number'].includes(x.type)) bad(`inputs[${i}].type`, 'source | text | number');
    if (!localized(x.label, INTERFACE.label)) bad(`inputs[${i}].label`, `what is asked, for someone who does not program, up to ${INTERFACE.label} characters: a text or { en, es }`);
  });
  const known = new Set(inputs.map((x) => x?.id));
  /** A value that is an input ("$where") is checked once it has its answer. */
  const pending = (v) => typeof v === 'string' && /^\$[a-z]\w*$/.test(v) && known.has(v.slice(1));

  if (!Array.isArray(c.wakes) || !c.wakes.length || c.wakes.length > 8) bad('wakes', 'a list: { every: minutes }, { at: "09:00", days?: [1..7] } or { on: event }');
  else c.wakes.forEach((w, i) => {
    const at = `wakes[${i}]`;
    if (!isObj(w)) return bad(at, 'an object');
    const kinds = ['every', 'at', 'on'].filter((k) => w[k] !== undefined);
    if (kinds.length !== 1) return bad(at, 'one of every, at or on');
    only(w, kinds[0] === 'at' ? ['at', 'days'] : kinds, at);
    if (kinds[0] === 'every' && !(Number.isInteger(w.every) && w.every >= 1 && w.every <= 1440) && !pending(w.every)) bad(`${at}.every`, 'minutes: 1 to 1440');
    if (kinds[0] === 'at' && !like(w.at, /^([01]\d|2[0-3]):[0-5]\d$/) && !pending(w.at)) bad(`${at}.at`, 'HH:MM, 24 hours');
    if (w.days !== undefined && !(Array.isArray(w.days) && w.days.length && w.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7))) bad(`${at}.days`, '1 (Monday) to 7 (Sunday)');
    if (kinds[0] === 'on' && !EVENTS.includes(w.on) && w.on !== REQUEST && w.on !== PROMPT) bad(`${at}.on`, [...EVENTS, REQUEST, PROMPT].join(' | '));
  });

  if (!Array.isArray(c.does) || !c.does.length || c.does.length > 20) bad('does', 'a list of 1 to 20 steps');
  else {
    c.does.forEach((s, i) => {
      const at = `does[${i}]`;
      if (!isObj(s)) return bad(at, 'an object');
      const verb = typeof s.do === 'string' && Object.hasOwn(VERBS, s.do) ? VERBS[s.do] : null;
      if (!verb) return bad(`${at}.do`, Object.keys(VERBS).join(' | '));
      only(s, ['do', ...Object.keys(verb.args)], at);
      for (const [k, [required, ok, what]] of Object.entries(verb.args)) {
        if (s[k] === undefined) { if (required) bad(`${at}.${k}`, `missing: ${what}`); } else if (!pending(s[k]) && !ok(s[k])) bad(`${at}.${k}`, what);
      }
      if (s.do === 'keep' && Array.isArray(s.where)) s.where.forEach((r, j) => {
        const wrong = checkRule(r, pending);
        if (wrong) bad(`${at}.where[${j}]${wrong.at}`, wrong.what);
      });
    });
    if (!c.does.some((s) => typeof s?.do === 'string' && Object.hasOwn(VERBS, s.do) && VERBS[s.do].writes)) bad('does', `nobody would notice: end with one of ${Object.keys(VERBS).filter((k) => VERBS[k].writes).join(', ')}`);
    if ((wakesWith(c, PROMPT) > 0 || c.does.some((s) => s?.do === 'advise')) && !advises(c)) bad('does', `advise and { on: "${PROMPT}" } go together and alone: one wake, one step`);
    const hands = c.does.findIndex((s) => s?.do === 'agent');
    if (hands >= 0 && hands !== c.does.length - 1) bad(`does[${hands}]`, 'agent goes last, once: the agent delivers the result');
    if (hands >= 0 && !onlyAsked(c)) bad(`does[${hands}]`, `agent spends: only for who works when asked, so every wake is { on: "${REQUEST}" } (otherwise, propose)`);
    if (!inWords(c) && c.does.some((s) => s?.do === 'search' && like(s.query, /\{request\}/))) bad('does', `{request}: nobody asks them in words, they would have to wake with { on: "${REQUEST}" }`);
    const wakesAlone = Array.isArray(c.wakes) && c.wakes.some((w) => w?.on);
    if (!wakesAlone && !GETS.includes(c.does[0]?.do)) bad('does[0]', `start with one of ${GETS.join(', ')}: only an event brings something of its own`);
  }
  return { ok: !errors.length, errors };
}

/** What you get from them, once each (GIVES): from what they do, so it never promises something else. */
export function givesOf(c) {
  // (whoever you ask answers you right there: it is not a notice)
  const of = (s) => { const g = VERBS[s.do]?.gives; return g === 'notice' && onlyAsked(c) ? 'result' : g; };
  return GIVES.filter((g) => (c.does || []).some((s) => of(s) === g));
}

/** What it needs you to allow, once each and in order: ['source:calendar', 'think', 'notify']. */
export const needsOf = (c) => [...new Set((c.does || []).flatMap((s) => VERBS[s.do]?.needs?.(s) ?? []))];

/** A recipe with its inputs answered: { recipe, missing: [ids] }. "$where" alone takes the answer as it is; "{$where}", inside a text. */
export function fillInputs(c, answers = {}) {
  const values = {}, missing = [];
  for (const x of Array.isArray(c.inputs) ? c.inputs.filter((x) => isStr(x?.id)) : []) {
    let v = answers[x.id] ?? x.value;
    if (x.type === 'number' && v !== undefined && v !== '') v = Number(v);
    if (v === undefined || v === null || v === '' || Number.isNaN(v)) missing.push(x.id); else values[x.id] = v;
  }
  const visit = (v) => {
    if (Array.isArray(v)) return v.map(visit);
    if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, visit(x)]));
    if (typeof v !== 'string') return v;
    const whole = /^\$([a-z]\w*)$/.exec(v);
    if (whole && Object.hasOwn(values, whole[1])) return values[whole[1]];
    return v.replace(/\{\$([a-z]\w*)\}/g, (m, id) => (Object.hasOwn(values, id) ? String(values[id]) : m));
  };
  return { recipe: { ...c, wakes: visit(c.wakes), does: visit(c.does) }, missing };
}

// ---------------------------------------------------------------- items

/** A field of an item: 'author.name', 'labels.0'. */
export const fieldOf = (item, name) => String(name).split('.').reduce((v, k) => (v !== null && typeof v === 'object' && Object.hasOwn(v, k) ? v[k] : undefined), item);

/** A text with its {fields} in place. One that is not there is left out. */
export const fill = (text, data) => String(text).replace(/\{([\w$-]+(?:\.[\w$-]+)*)\}/g, (_, k) => {
  const v = fieldOf(data, k);
  return Array.isArray(v) && v.every((x) => typeof x !== 'object') ? v.join(', ') : flat(v);
}).replace(/[ \t]{2,}/g, ' ').trim();

/** Whether an item passes the rules of `keep`. */
export function passes(item, { where, any = false }, now = Date.now()) {
  const one = (r) => { const op = Object.keys(r).find((k) => k !== 'field'); return RULES[op][1](fieldOf(item, r.field), r[op], now); };
  return any ? where.some(one) : where.every(one);
}

/** What a source gave, as a list of items: its rows, the list at `path`, or the data itself. A text is one item: { text }. */
export function itemsOf(read, path = '') {
  let data = path ? read.data : read.rows || read.data;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch { /* a plain text */ } }
  if (path) data = fieldOf(data, path) ?? fieldOf({ data }, path);
  const list = Array.isArray(data) ? data : data === undefined || data === null || data === '' ? [] : [data];
  return list.map((x) => (isObj(x) ? x : { text: flat(x) }));
}

/** The fields an item has, with their type and never their value: { 'author.name': 'string', labels: 'list' }. */
export function shapeOf(item, max = 60) {
  const out = {};
  const visit = (v, name, depth) => {
    if (Object.keys(out).length >= max) return;
    if (isObj(v) && depth < 4) { for (const [k, x] of Object.entries(v)) visit(x, name ? `${name}.${k}` : k, depth + 1); return; }
    if (name) out[name] = Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v;
  };
  visit(item, '', 0);
  return out;
}

/** The contract in words, for a model that writes a recipe (server/casting.js) and for GET /v1/crew/sdk. */
export function sdkText() {
  const verb = ([id, v]) => [`- ${id}: ${v.does}.`, ...Object.entries(v.args).map(([k, [required, , what]]) => `    ${k}${required ? '' : ' (optional)'}: ${what}`)].join('\n');
  return [
    'VERBS (the steps in "does", each { "do": verb, … }). Steps pass a list of items along; when none is left, the run ends in silence.',
    ...Object.entries(VERBS).map(verb), '',
    `RULES of keep: is, not, has (contains, no accents or case), in (a list), over, under (numbers), exists (true/false), since (hours back from now), within (hours ahead from now).`,
    `WAKES: { "every": minutes } | { "at": "HH:MM", "days": [1..7, Monday is 1] } | { "on": ${EVENTS.map((e) => `"${e}"`).join(' | ')} } (an event brings one item: event, title, text, office, at).`,
    `ASKED IN WORDS: { "on": "${REQUEST}" } is for who does something when the user asks ("translate this", "find me a hotel"). It brings one item, { text } with what was asked; {text} of that item, or {request} in any title and in search.query, are those words, and think and agent get them too. What notify says is then the answer. With more than one or two steps, or with tools (files, the web, a program), end with agent: what happens inside is theirs, and they tell the office how it goes, ask and deliver.`,
    `BEFORE A PROMPT: { "on": "${PROMPT}" } is for who reads what the user is about to send straight to an agent and advises them. It is their only wake, and { "do": "advise" } their only step.`,
    `INTERFACE: the game draws the character, always the same way. "action" (optional, up to ${INTERFACE.action} characters): their main button, what the user asks them, starting with a verb ("See what is pending"); only when they wake with "${REQUEST}" or does[0] is one of ${GETS.join(', ')}. "inputs": ${INTERFACE.inputs} at most, and ${INTERFACE.asks} at most without a "value". Those are the only ones in sight, so give a value to everything with an answer that suits most people, and never ask for a field's name, an id or a format.`,
    'TEXTS: {field} or {nested.field} of the item; {count} and {summary} in titles; {note} is what think wrote on an item. Asked in words, {note} is the whole answer (the translation, the letter, the list): tell it with { "do": "notify", "title": "{note}" }, never only {summary}, and in "ask" of think say what to write.',
  ].join('\n');
}
