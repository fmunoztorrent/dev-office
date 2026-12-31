// What a character can do, as a card any program can read: the game, an engine, an app of a phone, another agent. The same
// shape for everyone, whatever they are inside (someone of the team, a plugin's person, one made of data), so a program
// that puts characters to work one after another needs to know none of them by name.
//
//   cardOf(character)        a character of GET /v1/characters → their card
//   checkCard(card)          whether a card keeps the contract: { ok, errors }
//   nextOf(cards, kind)      who can go on from a result of a kind: [{ character, can }]
//   checkFlow(steps, cards)  whether some steps can follow one another, before anything starts: { ok, errors }
//
// Nothing here asks anybody for anything: that is host.cast.ask (public/cast.js) or POST /v1/works. Types: abilities.d.ts.

export const ABILITIES_VERSION = 1;
/** The most of each thing. What does not fit is cut in a card the office makes, and refused in one that comes from outside. */
export const CARD = Object.freeze({ name: 60, does: 160, reason: 160, label: 40, can: 12, takes: 12, max: 10, steps: 8, text: 8000 });
/** How something is asked: 'work', it ends in a result others can go on from; 'brief', the manager gives it to the team. */
export const DOORS = Object.freeze(['work', 'brief']);
/** An ability that starts from any kind of result. */
export const ANY = '*';

const KIND = /^[a-z][a-z0-9-]{0,39}$/;
const ACTION = /^([a-z][\w-]{0,39})?$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v, max) => typeof v === 'string' && !!v.trim() && v.length <= max;
const clip = (v, max) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s; };

/** The abilities of a character of the office. The visiting specialists and the rest of the team are reached through the manager. */
function abilitiesOf(c) {
  const one = (id, label, more = {}) => ({ id, label: clip(label, CARD.label) || id || '·', takes: [], makes: null, words: true, max: 1, door: 'work', ...more });
  if (c.id === 'manager') return [one('', c.asks || c.title || c.name, { door: 'brief' })];
  if (c.kind === 'crew') return c.asks ? [one('', c.asks, { takes: [ANY], makes: 'report', words: !!c.words })] : [];
  // lent by another office: words go there, and nothing made here
  if (c.kind === 'peer') return c.can.slice(0, CARD.can).map((a) => one(a.id, a.label, { makes: 'report' }));
  if (c.kind !== 'persona') return [];
  const list = (c.actions || []).slice(0, CARD.can).map((a) => {
    const takes = (a.takes || []).slice(0, CARD.takes);
    return one(a.id, a.label, { takes, makes: a.makes || 'work', words: a.words ?? !takes.length, max: Math.min(CARD.max, a.max || 1) });
  });
  // someone without actions of their own does what you say
  return list.length ? list : [one('', c.asks || c.title || c.name, { takes: [ANY], makes: 'report' })];
}

/** The card of a character of the office (GET /v1/characters). */
export function cardOf(c) {
  const can = abilitiesOf(c);
  return {
    v: ABILITIES_VERSION, id: c.id, name: clip(c.name, CARD.name) || c.id, icon: c.icon || '', kind: c.kind, does: clip(c.does, CARD.does),
    // whose hands do it: null, the agent of the project it goes to
    agent: c.agent ? { name: c.agent.name || '', harness: c.agent.harness || '' } : null,
    ready: can.length > 0 && c.available !== false, reason: c.available === false ? clip(c.why, CARD.reason) : '',
    can,
  };
}

/** Whether a card keeps the contract: { ok, errors }. It never throws, whatever it is given. */
export function checkCard(card) {
  if (!isObj(card)) return { ok: false, errors: ['a card is an object'] };
  const errors = [], must = (ok, what) => { if (!ok) errors.push(what); };
  must(card.v === ABILITIES_VERSION, `v: ${ABILITIES_VERSION}`);
  must(isText(card.id, 100), 'id: who they are');
  must(isText(card.name, CARD.name), `name: up to ${CARD.name} characters`);
  must(typeof card.does === 'string' && card.does.length <= CARD.does, `does: what they do, up to ${CARD.does} characters`);
  must(card.agent === null || (isObj(card.agent) && typeof card.agent.harness === 'string'), 'agent: { name, harness }, or null');
  must(typeof card.ready === 'boolean', 'ready: true or false');
  must(typeof card.reason === 'string' && card.reason.length <= CARD.reason, `reason: why not, up to ${CARD.reason} characters`);
  if (!Array.isArray(card.can) || card.can.length > CARD.can) return { ok: false, errors: [...errors, `can: a list of up to ${CARD.can}`] };
  const ids = new Set();
  card.can.forEach((a, i) => {
    const at = `can[${i}]`;
    if (!isObj(a)) { errors.push(`${at}: an object`); return; }
    must(typeof a.id === 'string' && ACTION.test(a.id) && !ids.has(a.id), `${at}.id: a short id of its own ('' when it is the only one)`);
    ids.add(a.id);
    must(isText(a.label, CARD.label), `${at}.label: up to ${CARD.label} characters`);
    must(Array.isArray(a.takes) && a.takes.length <= CARD.takes && a.takes.every((k) => typeof k === 'string' && (k === ANY || KIND.test(k))), `${at}.takes: kinds of result, or ['${ANY}']`);
    must(a.makes === null || (typeof a.makes === 'string' && KIND.test(a.makes)), `${at}.makes: a kind of result, or null`);
    must(typeof a.words === 'boolean', `${at}.words: whether it needs yours`);
    must(Number.isInteger(a.max) && a.max >= 1 && a.max <= CARD.max, `${at}.max: 1 to ${CARD.max}`);
    must(typeof a.door === 'string' && DOORS.includes(a.door), `${at}.door: ${DOORS.join(' | ')}`);
  });
  return { ok: !errors.length, errors };
}

const takes = (can, kind) => can.takes.includes(ANY) || can.takes.includes(kind);

/** Who can go on from a result of a kind ('image', 'post', 'report'…): only who is ready. */
export const nextOf = (cards, kind) => (Array.isArray(cards) ? cards : []).filter((c) => c.ready).flatMap((c) => c.can.filter((a) => kind && takes(a, kind)).map((can) => ({ character: c.id, can })));

/**
 * Whether some steps can follow one another: [{ character, can: 'an ability's id', text, count }]. Each one starts from what
 * the one before made. { ok, errors }: each error says which step (from 1) and what to change.
 */
export function checkFlow(steps, cards) {
  if (!Array.isArray(steps) || !steps.length || steps.length > CARD.steps) return { ok: false, errors: [`steps: a list of 1 to ${CARD.steps}`] };
  const errors = [], who = new Map((Array.isArray(cards) ? cards : []).map((c) => [c.id, c]));
  let made; // what the step before gives (undefined: not known, it was wrong)
  steps.forEach((s, i) => {
    const at = `step ${i + 1}`, before = made;
    made = undefined;
    if (!isObj(s)) { errors.push(`${at}: an object`); return; }
    const c = typeof s.character === 'string' ? who.get(s.character) : null;
    if (!c) { errors.push(`${at}: nobody has that id`); return; }
    if (!c.ready) { errors.push(`${at}: ${c.name} cannot now${c.reason ? `: ${c.reason}` : ''}`); return; }
    const can = c.can.find((a) => a.id === (s.can ?? ''));
    if (!can) { errors.push(`${at}: ${c.name} can: ${c.can.map((a) => a.id || "''").join(', ')}`); return; }
    made = can.makes;
    if (s.text !== undefined && s.text !== null && !(typeof s.text === 'string' && s.text.length <= CARD.text)) errors.push(`${at}: text, up to ${CARD.text} characters`);
    const words = typeof s.text === 'string' && !!s.text.trim();
    if (s.count !== undefined && s.count !== null && !(Number.isInteger(s.count) && s.count >= 1 && s.count <= can.max)) errors.push(`${at}: count, 1 to ${can.max}`);
    if (i && before === null) errors.push(`${at}: the one before leaves nothing to go on from`);
    else if (i && before && !takes(can, before)) errors.push(`${at}: «${can.label}» does not start from ${before}${can.takes.length ? ` (it takes ${can.takes.join(', ')})` : ''}`);
    if (!words && (can.words || (!i && can.takes.length))) errors.push(`${at}: it needs your words, in text`);
  });
  return { ok: !errors.length, errors };
}
