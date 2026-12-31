// How a character and the office talk, whatever the character is inside. One may be a recipe the kernel runs, a plugin's
// own code, or an agent that calls one tool after another for half an hour: with the office they all say the same few
// things, and the office asks nothing else of them and shows nothing else of their inside.
//
//   the office → the character    a request: what is asked, what it starts from, who asks and what was answered so far
//   the character → the office    { say: 'progress', text }            how it is going, in words, as often as it wants
//                                 { say: 'ask', text, options? }       what only the person knows. One question at a time
//                                 { say: 'deliver', title?, text?, files?, data?, next? }   the result. It ends the request
//                                   … character?                       and somebody new, when that is what was asked for: they join the office
//                                 { say: 'fail', text }                it could not, and why. It ends the request
//
//   working ⇄ asking → done | failed | cancelled       (STATES; the last three are the end: what comes later is refused)
//
// A character that asks is not kept waiting: it ends its turn, and it is called again with the same request and the
// answer in `answers`. So a question may wait for days and survive a restart of the office.
//
// `by` says who asks, and only the office writes it (never what comes in a request): whoever answers can tell one person
// from another, and the office decides in one place who may ask whom (server/works.js).
//
// Pure data and checks, without dependencies: the office, a plugin's tests and anyone's tools read the same contract.

export const TALK_VERSION = 1;
export const STATES = Object.freeze(['working', 'asking', 'done', 'failed', 'cancelled']);
/** The ones that are not over. */
export const OPEN_STATES = Object.freeze(['working', 'asking']);
/** Who may ask: you (also through one of your agents), another character of the office, or someone from outside you invited. */
export const ASKERS = Object.freeze(['you', 'character', 'guest']);

/**
 * What fits. `asks`: questions in one request (past it, they decide or fail). `progress`: what is shown of each one; `said`: how many
 * are kept. `next`: what they suggest to ask them after a delivery (each one as long as an `option`). `why`: what you did not
 * like of one; `taste`: how many of those they are reminded of. `open`: requests of one character not over yet. `silentMs`: a routine that says nothing for this long is given up.
 */
export const TALK = Object.freeze({
  request: 8000, progress: 160, said: 20, ask: 700, options: 4, option: 40, asks: 5, answer: 2000, next: 3, why: 200, taste: 6,
  title: 200, text: 20_000, files: 12, job: 1700, data: 50_000, reason: 500, open: 10, silentMs: 12 * 60_000,
});

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const opt = (ok) => (v) => v === undefined || v === null || ok(v);
const size = (v) => { try { return JSON.stringify(v).length; } catch { return Infinity; } };

/**
 * Somebody new, made because the person asked for a character: who they are and the job one of the person's agents does each
 * time they are asked. They only work when asked, and get nothing else of the person's (server/newcomer.js).
 */
export const NEWCOMER = Object.freeze({
  name: [(v) => isText(v, 30), 'their first name, up to 30 characters'],
  does: [(v) => isText(v, 60), 'what they do, in a few words, up to 60 characters'],
  job: [(v) => isText(v, TALK.job), `how they do what they are asked and what they deliver, told to them, up to ${TALK.job} characters (longer: keep it in the archive and give its id in knowledge)`],
  description: [opt((v) => isText(v, 500)), 'one sentence, up to 500 characters'],
  action: [opt((v) => isText(v, 28)), 'their button: what you ask them, starting with a verb, up to 28 characters'],
  icon: [opt((v) => isText(v, 8)), 'one emoji'],
  sex: [opt((v) => ['f', 'm'].includes(v)), 'f | m'],
  knowledge: [opt((v) => isText(v, 60)), 'the id of the archive entry with all they know (k…): they read it before they start'],
});
const newcomerErrors = (c) => (isObj(c) ? [...Object.keys(c).filter((k) => !Object.hasOwn(NEWCOMER, k)).map((k) => `character.${k}: unknown (there are: ${Object.keys(NEWCOMER).join(', ')})`), ...Object.entries(NEWCOMER).filter(([k, [ok]]) => !ok(c[k])).map(([k, [, what]]) => `character.${k}: ${what}`)] : ['character: an object']);

/** What a character may say: [the check of each field, what goes there]. */
const text = (max, what) => [(v) => isText(v, max), `${what}, up to ${max} characters`];
export const MESSAGES = Object.freeze({
  progress: { text: text(2000, `how it is going, for someone who does not program (the first ${TALK.progress} characters are shown)`) },
  ask: {
    text: text(TALK.ask, 'one question, for someone who does not program'),
    options: [opt((v) => Array.isArray(v) && v.length >= 2 && v.length <= TALK.options && v.every((x) => isText(x, TALK.option)) && new Set(v).size === v.length), `2 to ${TALK.options} different answers to pick from, up to ${TALK.option} characters each (they can always write another)`],
  },
  deliver: {
    title: [opt((v) => typeof v === 'string' && v.length <= 2000), 'a short title'],
    text: [opt((v) => typeof v === 'string'), 'the result, in Markdown'],
    files: [opt((v) => Array.isArray(v) && v.every((x) => typeof x === 'string')), 'a list of absolute paths'],
    data: [opt((v) => isObj(v) && size(v) <= TALK.data), `a JSON object of up to ${TALK.data / 1000} KB`],
    next: [opt((v) => Array.isArray(v) && v.length <= TALK.next && v.every((x) => isText(x, TALK.option)) && new Set(v).size === v.length), `up to ${TALK.next} different things the user may want to ask you next, as they would say them, up to ${TALK.option} characters each`],
    character: [opt(isObj), 'the character they asked you to make, if they did'],
  },
  fail: { text: text(2000, 'why, in words') },
});

/** Whether a message keeps the contract: { ok, errors }. What the contract does not know is an error, never ignored. */
export function checkMessage(m) {
  if (!isObj(m)) return { ok: false, errors: ['a message is an object'] };
  const kind = typeof m.say === 'string' && Object.hasOwn(MESSAGES, m.say) ? MESSAGES[m.say] : null;
  if (!kind) return { ok: false, errors: [`say: ${Object.keys(MESSAGES).join(' | ')}`] };
  const errors = [];
  for (const k of Object.keys(m)) if (k !== 'say' && !Object.hasOwn(kind, k)) errors.push(`${k}: unknown in ${m.say} (there are: ${Object.keys(kind).join(', ')})`);
  for (const [k, [ok, what]] of Object.entries(kind)) if (!ok(m[k])) errors.push(`${k}: ${what}`);
  if (m.say === 'deliver' && isObj(m.character)) errors.push(...newcomerErrors(m.character));
  if (m.say === 'deliver' && !errors.length && !(typeof m.text === 'string' && m.text.trim()) && !m.files?.length && !isObj(m.data)) errors.push('deliver: something of text, files or data');
  return { ok: !errors.length, errors };
}

export const CHARACTER_REF = /^(plugin:[a-z][a-z0-9-]{1,39}(:[a-z0-9][a-z0-9-]{0,59})?|crew:[a-z][a-z0-9-]{1,39}|peer:p-[a-z0-9]{1,20}\.[a-z][a-z0-9.-]{0,110})$/;

/**
 * Whether what someone asks for keeps the contract: { ok, errors }. `by` is not here on purpose: who asks is known by the
 * door they came through, never by what they say of themselves.
 */
export function checkRequest(r) {
  if (!isObj(r)) return { ok: false, errors: ['a request is an object'] };
  const errors = [];
  if (!(typeof r.character === 'string' && CHARACTER_REF.test(r.character))) errors.push('character: plugin:<id>, plugin:<id>:<persona>, crew:<id> or peer:<office>.<id>');
  if (!opt((v) => typeof v === 'string' && /^[a-z][\w-]{0,39}$/.test(v))(r.action)) errors.push('action: the id of one of their actions');
  if (!opt((v) => typeof v === 'string' && v.length <= TALK.request)(r.text)) errors.push(`text: what is asked, up to ${TALK.request} characters`);
  if (!opt((v) => Number.isInteger(v) && v > 0)(r.count)) errors.push('count: how many, a whole number');
  if (!opt((v) => typeof v === 'string' && v.length <= 60)(r.office)) errors.push('office: a department');
  if (!opt((v) => isObj(v) && (isText(v.work, 60) || isText(v.knowledge, 60) || Number.isInteger(v.knowledge)))(r.source)) errors.push('source: { work: "w-…" } or { knowledge: "k…" }');
  if (!opt((v) => typeof v === 'string' && /^w-[\w-]{1,60}$/.test(v))(r.after)) errors.push('after: the work of theirs it goes on from (w-…)');
  return { ok: !errors.length, errors };
}

/** What you may say of what they delivered: that you like it, that you do not, or nothing. */
export const MARKS = Object.freeze(['up', 'down']);

/** What has been said about a request, before anyone says anything. */
export const newTalk = (by) => ({ v: TALK_VERSION, by, said: [], question: null, answers: [] });
