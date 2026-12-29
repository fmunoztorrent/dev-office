// An app of the office, as data: something you open (on the phone, above all) that is not someone. It asks you what it
// needs, puts one or several characters to work one after another, and gives you the result in the format it says. It has
// no code and no screen of its own: the game draws every app the same way, and what needs code is a character's
// (a plugin), which an app asks like anybody else.
//
//   { "sdk": 1, "id": "launch-post", "version": "1.0.0", "icon": "📣", "name": "Launch post", "action": "Write it",
//     "asks":  [{ "id": "topic", "type": "text", "label": "What is it about?" }],
//     "does":  [{ "do": "ask", "to": "crew:researcher", "text": "Find what people say about {topic}" },
//               { "do": "check", "text": "Go on with this?" },
//               { "do": "ask", "to": "plugin:social-media", "can": "draft", "text": "For next Friday" }],
//     "gives": { "as": "table", "fields": [{ "id": "title", "label": "Title" }, { "id": "url", "label": "Link", "type": "link" }] } }
//
// Each step goes on from what the one before left. What is written in a step may carry the answers ({topic}) and what
// was left ({last}). Who runs it is server/domain/apps.js, which only uses what you allowed (appNeeds).
//
// No dependencies and no DOM. Types: app.d.ts.

import { CHARACTER_ID, INTERFACE, SDK_VERSION, VERBS, checkRule, fieldOf, fill, passes } from './index.js';
import { CHARACTER_REF } from './talk.js';

/** The most of each thing. `asks`: steps that ask a character (each one spends); `rows` and `cell`: of a result with fields. */
export const APP = Object.freeze({ steps: 12, asks: 8, text: 4000, options: 12, option: 60, answer: 4000, fields: 8, like: 500, rows: 200, cell: 1000 });
export const ASK_TYPES = Object.freeze(['text', 'long', 'number', 'date', 'choice']);
/** How a result is shown: words, or items with their fields. */
export const FORMATS = Object.freeze(['text', 'list', 'table']);
export const FIELD_TYPES = Object.freeze(['text', 'number', 'date', 'link']);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v, max = 2000) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const localized = (v, max) => isStr(v, max) || (isObj(v) && Object.keys(v).length > 0 && Object.values(v).every((x) => isStr(x, max)));
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NAME = /^[a-z][a-zA-Z0-9]{0,30}$/;
const FIELD = /^[\w-]+(\.[\w-]+)*$/;
const words = (required, what) => [required, (v) => localized(v, APP.text), what];

/**
 * The steps. `needs(step)`: the permission it takes; `args`: [required, check, what it is]; `leaves`: what the next one
 * goes on from ('items', a list; 'text'), or nothing: what there was stays. `again`: doing it twice changes nothing.
 */
export const APP_VERBS = Object.freeze({
  ask: {
    does: 'asks a character for something and waits until they deliver it. If they can go on from what there was, they get it whole; if not, it goes with your words. They may ask the user questions meanwhile',
    needs: (s) => `ask:${s.to}`, leaves: 'text',
    args: { to: [true, (v) => typeof v === 'string' && CHARACTER_REF.test(v), 'who: the id of a character'], can: [false, (v) => typeof v === 'string' && /^([a-z][\w-]{0,39})?$/.test(v), 'the id of one of the things they can do'], text: words(false, 'what is asked'), count: [false, (v) => Number.isInteger(v) && v >= 1 && v <= 10, 'how many, 1 to 10'] },
  },
  write: { does: 'the office\'s own model writes or decides something with what there is, without tools: for a text, a summary, a choice. It costs', needs: () => 'think', leaves: 'text', again: true, args: { ask: words(true, 'what to write or decide') } },
  read: { does: VERBS.read.does, needs: VERBS.read.needs, leaves: 'items', again: true, args: VERBS.read.args },
  office: { does: VERBS.office.does, needs: VERBS.office.needs, leaves: 'items', again: true, args: VERBS.office.args },
  search: { does: VERBS.search.does, needs: VERBS.search.needs, leaves: 'items', again: true, args: { ...VERBS.search.args, query: [true, (v) => isStr(v, 300), 'the words to look for'] } },
  keep: { does: 'keeps only the items of the list that pass every rule (any: true: one is enough)', needs: () => null, again: true, args: VERBS.keep.args },
  first: { does: VERBS.first.does, needs: () => null, again: true, args: VERBS.first.args },
  check: { does: 'shows the user what there is so far and waits for their yes; they can add what to change, and it goes to the next one who is asked', needs: () => null, again: true, args: { text: words(true, 'the question') } },
  save: { does: 'keeps what there is in the company\'s archive', needs: VERBS.save.needs, args: { title: words(true, 'its title'), kind: VERBS.save.args.kind } },
  team: { does: 'gives work to the team (the manager says who does it). The user always reads it and says yes first. Only as the last step: how it goes is seen on the board', needs: () => 'team', args: { text: words(true, 'the work: what to do, for someone who was not here') } },
});

const LISTS = ['read', 'office', 'search'];
const verbOf = (s) => (isObj(s) && has(APP_VERBS, s.do) ? APP_VERBS[s.do] : null);
/** The step whose result is the app's, or null (it only leaves work to the team, or something in the archive). */
const lastMade = (app) => [...app.does].reverse().find((s) => verbOf(s)?.leaves) || null;
const shaped = (app) => !!app.gives && app.gives.as !== 'text';
/** The {names} in what is written in a step. */
function namesIn(v, out = []) {
  if (typeof v === 'string') for (const m of v.matchAll(/\{([\w$-]+(?:\.[\w$-]+)*)\}/g)) out.push(m[1]);
  else if (Array.isArray(v)) v.forEach((x) => namesIn(x, out));
  else if (isObj(v)) Object.values(v).forEach((x) => namesIn(x, out));
  return out;
}

/** Whether an app keeps the contract: { ok, errors }. It never throws, and what it does not know is an error. */
export function checkApp(a) {
  if (!isObj(a)) return { ok: false, errors: ['an app is an object'] };
  const errors = [], bad = (where, what) => { errors.push(`${where}: ${what}`); };
  const only = (o, keys, where) => { for (const k of Object.keys(o)) if (!keys.includes(k)) bad(`${where}${where ? '.' : ''}${k}`, `unknown (there are: ${keys.join(', ')})`); };
  only(a, ['sdk', 'id', 'version', 'icon', 'name', 'description', 'action', 'asks', 'does', 'gives'], '');
  if (a.sdk !== undefined && a.sdk !== SDK_VERSION) bad('sdk', `${SDK_VERSION} is what this office reads`);
  if (!(typeof a.id === 'string' && CHARACTER_ID.test(a.id))) bad('id', 'a-z, 0-9 and -, 2 to 40');
  if (a.version !== undefined && !(typeof a.version === 'string' && /^\d+\.\d+\.\d+$/.test(a.version))) bad('version', '1.0.0');
  if (a.icon !== undefined && !isStr(a.icon, 8)) bad('icon', 'one emoji');
  if (!localized(a.name, 30)) bad('name', 'up to 30 characters: a text or { en, es }');
  if (a.description !== undefined && !localized(a.description, 300)) bad('description', 'a text or { en, es }');
  if (!localized(a.action, INTERFACE.action)) bad('action', `its button, starting with a verb, up to ${INTERFACE.action} characters: a text or { en, es }`);

  const asks = Array.isArray(a.asks) ? a.asks : [];
  if (a.asks !== undefined && !Array.isArray(a.asks)) bad('asks', 'a list');
  if (asks.length > INTERFACE.inputs) bad('asks', `${INTERFACE.inputs} at most: the rest, decide it in the app`);
  if (asks.filter((x) => isObj(x) && x.value === undefined && !x.optional).length > INTERFACE.asks) bad('asks', `${INTERFACE.asks} at most without a value: give the others the answer most people would, or make them optional`);
  asks.forEach((x, i) => {
    const at = `asks[${i}]`;
    if (!isObj(x)) return bad(at, 'an object');
    only(x, ['id', 'type', 'label', 'hint', 'options', 'value', 'optional'], at);
    if (!(typeof x.id === 'string' && NAME.test(x.id)) || x.id === 'last') bad(`${at}.id`, 'a name: letters and digits (last is taken)');
    else if (asks.findIndex((y) => y?.id === x.id) !== i) bad(`${at}.id`, `"${x.id}" is there twice`);
    if (!ASK_TYPES.includes(x.type)) bad(`${at}.type`, ASK_TYPES.join(' | '));
    if (!localized(x.label, INTERFACE.label)) bad(`${at}.label`, `the question, for someone who does not program, up to ${INTERFACE.label} characters: a text or { en, es }`);
    if (x.hint !== undefined && !localized(x.hint, INTERFACE.label)) bad(`${at}.hint`, 'an example of an answer: a text or { en, es }');
    if (x.optional !== undefined && typeof x.optional !== 'boolean') bad(`${at}.optional`, 'true | false');
    const list = Array.isArray(x.options) && x.options.length >= 2 && x.options.length <= APP.options && x.options.every((o) => isStr(o, APP.option)) && new Set(x.options).size === x.options.length;
    if (x.type === 'choice' ? !list : x.options !== undefined) bad(`${at}.options`, x.type === 'choice' ? `2 to ${APP.options} different answers, up to ${APP.option} characters each` : 'only for a choice');
    else if (x.value !== undefined && ASK_TYPES.includes(x.type) && answerOf(x, x.value) === undefined) bad(`${at}.value`, 'not an answer to this question');
  });
  const known = new Set(asks.map((x) => x?.id).filter((x) => typeof x === 'string'));
  /** A value that is a whole answer ({days}) is checked once there is one. */
  const pending = (v) => { const m = typeof v === 'string' && /^\{(\w+)\}$/.exec(v); return !!m && known.has(m[1]); };

  if (!Array.isArray(a.does) || !a.does.length || a.does.length > APP.steps) { bad('does', `a list of 1 to ${APP.steps} steps`); return { ok: false, errors }; }
  let left = null; // what there is to go on from
  a.does.forEach((s, i) => {
    const at = `does[${i}]`, verb = verbOf(s);
    if (!isObj(s)) return bad(at, 'an object');
    if (!verb) return bad(`${at}.do`, Object.keys(APP_VERBS).join(' | '));
    only(s, ['do', 'when', ...Object.keys(verb.args)], at);
    for (const [k, [required, ok, what]] of Object.entries(verb.args)) {
      if (s[k] === undefined) { if (required) bad(`${at}.${k}`, `missing: ${what}`); } else if (!(pending(s[k]) && !['to', 'can', 'source', 'what'].includes(k)) && !ok(s[k])) bad(`${at}.${k}`, what);
    }
    const { do: _, to, can, source, ...said } = s;
    for (const n of namesIn(said)) {
      const [root] = n.split('.');
      if (!known.has(root) && root !== 'last') bad(at, `{${n}}: there is no such answer (there are: ${[...known, 'last'].join(', ')})`);
      else if (root === 'last' && !left) bad(at, '{last}: nothing was left before this step');
    }
    if (s.when !== undefined) {
      const wrong = checkRule(s.when);
      if (wrong) bad(`${at}.when${wrong.at}`, wrong.what); else if (!known.has(s.when.field)) bad(`${at}.when.field`, `one of the answers: ${[...known].join(', ')}`);
    }
    if (s.do === 'keep' && Array.isArray(s.where)) s.where.forEach((r, j) => { const wrong = checkRule(r, pending); if (wrong) bad(`${at}.where[${j}]${wrong.at}`, wrong.what); });
    if (['keep', 'first'].includes(s.do) && left !== 'items') bad(at, `${s.do} takes a list: it goes after ${LISTS.join(', ')}`);
    if (['check', 'save'].includes(s.do) && !left) bad(at, 'there is nothing yet: it goes after a step that leaves something');
    if (s.do === 'ask' && !left && s.text === undefined) bad(`${at}.text`, 'the first one needs to know what is asked');
    if (s.do === 'team' && i !== a.does.length - 1) bad(at, 'team goes last');
    if (s.do === 'check' && i === a.does.length - 1) bad(at, 'after a yes, something has to follow');
    if (verb.leaves) left = verb.leaves;
  });
  if (a.does.filter((s) => s?.do === 'ask').length > APP.asks) bad('does', `${APP.asks} characters asked at most`);

  if (a.gives !== undefined) {
    const g = a.gives;
    if (!isObj(g)) bad('gives', '{ as, fields | like }');
    else {
      only(g, ['as', 'fields', 'like'], 'gives');
      if (!FORMATS.includes(g.as)) bad('gives.as', FORMATS.join(' | '));
      if (g.like !== undefined && !isStr(g.like, APP.like)) bad('gives.like', `how the result has to be, in words, up to ${APP.like} characters`);
      if (g.as === 'text' ? g.fields !== undefined : !(Array.isArray(g.fields) && g.fields.length >= 1 && g.fields.length <= APP.fields)) bad('gives.fields', g.as === 'text' ? 'only for a list or a table' : `1 to ${APP.fields}: { id, label, type? }`);
      else (g.fields || []).forEach((f, i) => {
        const at = `gives.fields[${i}]`;
        if (!isObj(f)) return bad(at, 'an object');
        only(f, ['id', 'label', 'type'], at);
        if (!(isStr(f.id, 60) && FIELD.test(f.id)) || g.fields.findIndex((y) => y?.id === f.id) !== i) bad(`${at}.id`, 'the name of the field, once');
        if (!localized(f.label, 40)) bad(`${at}.label`, 'up to 40 characters: a text or { en, es }');
        if (f.type !== undefined && !FIELD_TYPES.includes(f.type)) bad(`${at}.type`, FIELD_TYPES.join(' | '));
      });
      if (g.as !== 'text' && !left) bad('gives', 'no step leaves anything to show');
    }
  }
  return { ok: !errors.length, errors };
}

/** What it needs you to allow, once each and in order: ['ask:crew:researcher', 'source:calendar', 'think']. */
export function appNeeds(app) {
  const last = lastMade(app);
  // (whoever is asked may not deliver it in the format: then the office's model puts it in it)
  return [...new Set([...app.does.map((s) => verbOf(s)?.needs(s) ?? null), shaped(app) && last?.do === 'ask' ? 'think' : null].filter(Boolean))];
}

// ---------------------------------------------------------------- the answers

/** An answer as its question takes it; '' when there is none, undefined when it is not one. */
export function answerOf(x, v) {
  if (v === undefined || v === null || v === '') return '';
  if (x.type === 'number') { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN; return Number.isFinite(n) ? n : undefined; }
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s) return '';
  if (x.type === 'choice') return x.options.includes(s) ? s : undefined;
  if (x.type === 'date') return DATE.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined;
  return s.length <= APP.answer ? s : undefined;
}

/** What you filled in: { values, missing: [ids], wrong: [ids] }. */
export function answersOf(app, given = {}) {
  const values = {}, missing = [], wrong = [];
  for (const x of app.asks || []) {
    const v = answerOf(x, isObj(given) && Object.hasOwn(given, x.id) ? given[x.id] : x.value);
    if (v === undefined) wrong.push(x.id); else if (v === '' && !x.optional) missing.push(x.id);
    values[x.id] = v ?? '';
  }
  return { values, missing, wrong };
}

/** A step with the answers in place. "{days}" alone is the answer as it is (a number stays one); inside a text, its words. */
export function fillStep(v, data) {
  if (Array.isArray(v)) return v.map((x) => fillStep(x, data));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillStep(x, data)]));
  if (typeof v !== 'string') return v;
  const whole = /^\{(\w+)\}$/.exec(v);
  return whole && Object.hasOwn(data, whole[1]) ? data[whole[1]] : fill(v, data);
}

/** Whether a step goes, with these answers. */
export const goes = (step, values) => !step.when || passes(values, { where: [step.when] });

// ---------------------------------------------------------------- the result, in its format

const cell = (type, v) => {
  if (v === undefined || v === null || v === '') return null;
  if (type === 'number') { const n = Number(v); return typeof v !== 'object' && Number.isFinite(n) ? n : null; }
  const s = (typeof v === 'object' ? (Array.isArray(v) && v.every((x) => typeof x !== 'object') ? v.join(', ') : JSON.stringify(v)) : String(v)).slice(0, APP.cell);
  if (type === 'link') { try { return ['https:', 'http:'].includes(new URL(s).protocol) ? s : null; } catch { return null; } }
  return s;
};

/** Some items with only the fields asked for, each of its type; null when they are not in the format. */
export function inFormat(items, fields) {
  if (!Array.isArray(items)) return null;
  const rows = items.slice(0, APP.rows).filter(isObj).map((x) => Object.fromEntries(fields.map((f) => [f.id, cell(f.type, Object.hasOwn(x, f.id) ? x[f.id] : fieldOf(x, f.id))]))).filter((r) => Object.values(r).some((v) => v !== null));
  return rows.length || !items.length ? rows : null;
}

/** The items somebody delivered: in their data ({ items }), or as JSON in what they wrote; null when there are none. */
export function itemsIn({ data = null, text = '' } = {}) {
  if (Array.isArray(data?.items)) return data.items;
  const block = /```(?:json)?\s*\n([\s\S]*?)```/.exec(text)?.[1] ?? text;
  try { const v = JSON.parse(block); return Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : null; } catch { return null; }
}

/** The contract in words, for a model that writes an app (server/app-maker.js) and for GET /v1/apps/sdk. */
export function appText() {
  const verb = ([id, v]) => [`- ${id}: ${v.does}.`, ...Object.entries(v.args).map(([k, [required, , what]]) => `    ${k}${required ? '' : ' (optional)'}: ${what}`)].join('\n');
  return [
    'STEPS (in "does", each { "do": step, … }), one after another; each goes on from what the one before left.',
    ...Object.entries(APP_VERBS).map(verb), '',
    'Any step can have "when": a rule about one answer, { "field": the id of a question, and one of is, not, has, in, over, under, exists }: without it, the step is left out.',
    'RULES of keep: is, not, has (contains), in (a list), over, under (numbers), exists (true/false), since (hours back from now), within (hours ahead from now).',
    `ASKS: { "id": letters and digits, "type": ${ASK_TYPES.join(' | ')}, "label": the question, "hint": an example (optional), "options": the answers of a choice, "value": the answer most people would give (optional), "optional": true }. ${INTERFACE.inputs} at most, and ${INTERFACE.asks} at most that have to be answered. Those are the only ones in sight.`,
    'TEXTS: {id of a question} is its answer, {last} what the step before left. "{id}" alone, as the value of a rule or of count, is the answer itself.',
    `GIVES: { "as": "text", "like": how it has to be, in words } or { "as": "list" | "table", "fields": [{ "id", "label", "type": ${FIELD_TYPES.join(' | ')} }], "like" }. After a list (read, office, search), each field's id is the name of a field of its items. Without "gives", what there is, as text.`,
  ].join('\n');
}
