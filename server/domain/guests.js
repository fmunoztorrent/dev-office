// The guests: people from outside who may ask some of your characters for some of the things they can do. Only rules, over
// two repositories (repository.js) and three functions it is lent; how a guest gets here (this computer, a relay on the
// internet, an app) is somebody else's: server/guest-door.js.
//
// An invitation says who, which abilities of which characters, how many requests a day and until when. Its key is shown
// once; only its hash is kept. What a guest can do is exactly what is in it: nothing new a character learns is theirs
// until you say so. They see their own requests and results, never anybody else's, nor who else there is.
//
// What a guest writes comes from outside and an agent would act on it, on your computer and with your credit: so a
// request waits for your yes, unless you turn that off in their invitation (`auto`).
//
//   an invitation  { v, id, name, grants: [{ character, can: [ability ids] }], auto, perDay, until, closed, hash, at, seen }
//   a request      { id, invite, character, can, label, name, icon, text, at, status: waiting | sent | declined, work }

import { EventEmitter } from 'node:events';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { t } from '../../public/i18n.js';
import { memoryRepository } from './repository.js';

export const INVITE_VERSION = 1;
/** What fits. `waiting`: requests of one guest you have not answered yet; `kept`: how many of theirs are remembered. */
export const GUEST = Object.freeze({ name: 60, text: 2000, grants: 30, can: 12, perDay: 10, mostPerDay: 100, waiting: 3, kept: 200, invites: 100 });
const DAY = 24 * 3600_000;
const TOKEN = /^[\w-]{43}$/;
const CHARACTER = /^[a-z][\w:.-]{0,99}$/i, ABILITY = /^([a-z][\w-]{0,39})?$/;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v, max) => typeof v === 'string' && !!v.trim() && v.length <= max;
const fail = (status, error) => ({ ok: false, status, error });
const hashOf = (token) => createHash('sha256').update(String(token)).digest('hex');
const same = (a, b) => { const [x, y] = [Buffer.from(a), Buffer.from(b)]; return x.length === y.length && timingSafeEqual(x, y); };

/** Whether what you say of an invitation keeps the contract: { ok, errors }. It never throws. */
export function checkInvite(d) {
  if (!isObj(d)) return { ok: false, errors: ['an invitation is an object'] };
  const errors = [], must = (ok, what) => { if (!ok) errors.push(what); };
  must(isText(d.name, GUEST.name), `name: who it is for, up to ${GUEST.name} characters`);
  must(typeof d.auto === 'boolean', 'auto: true or false');
  must(Number.isInteger(d.perDay) && d.perDay >= 1 && d.perDay <= GUEST.mostPerDay, `perDay: 1 to ${GUEST.mostPerDay}`);
  must(d.until === null || (Number.isFinite(d.until) && d.until > 0), 'until: a time in ms, or null');
  if (!Array.isArray(d.grants) || !d.grants.length || d.grants.length > GUEST.grants) return { ok: false, errors: [...errors, `grants: 1 to ${GUEST.grants} characters`] };
  const seen = new Set();
  d.grants.forEach((g, i) => {
    if (!isObj(g)) { errors.push(`grants[${i}]: an object`); return; }
    must(typeof g.character === 'string' && CHARACTER.test(g.character) && !seen.has(g.character), `grants[${i}].character: the id of a character, once`);
    seen.add(g.character);
    must(Array.isArray(g.can) && g.can.length > 0 && g.can.length <= GUEST.can && g.can.every((x) => typeof x === 'string' && ABILITY.test(x)), `grants[${i}].can: the ids of what they may ask for`);
  });
  return { ok: !errors.length, errors };
}

export class Guests extends EventEmitter {
  /**
   * @param invites, asks  where they are kept (repository.js)
   * @param cards          () => everyone's card (public/sdk/abilities.js)
   * @param works          { create, get, answer, cancel, file }: who takes a request to a character (server/works.js)
   */
  constructor({ invites = memoryRepository(), asks = memoryRepository(), cards = () => [], works, now = Date.now } = {}) {
    super();
    Object.assign(this, { invites, asks, cards, works, now });
  }

  // ---------------------------------------------------------------- yours: who may come in, and to what

  #open(i) { return !i.closed && !(i.until && i.until < this.now()); }
  /** Whether anybody may come in now: with nobody invited, the door does not exist. */
  get any() { return this.invites.all().some((i) => this.#open(i)); }

  /** What may be given: abilities that end in a result. A brief for the whole team is not one. */
  offers() {
    return this.cards().map((c) => ({ id: c.id, name: c.name, icon: c.icon, does: c.does, ready: c.ready, can: c.can.filter((a) => a.door === 'work' && a.words).map(({ id, label }) => ({ id, label })) })).filter((c) => c.can.length);
  }

  /** (never its hash) */
  #invite({ hash, ...i }) {
    const cards = this.cards();
    return { ...i, open: this.#open(i), who: i.grants.map((g) => { const c = cards.find((x) => x.id === g.character); return { character: g.character, name: c?.name || g.character, icon: c?.icon || '', gone: !c }; }) };
  }
  list() { return this.invites.all().map((i) => this.#invite(i)); }
  /** What waits for your yes, the oldest first. */
  waiting() { return this.asks.all().filter((a) => a.status === 'waiting').map((a) => ({ ...a, guest: this.invites.get(a.invite)?.name || '' })); }

  #check(d) {
    const { ok, errors } = checkInvite(d);
    if (!ok) return { ...fail(400, t(!isText(d.name, GUEST.name) ? 'guests.err.name' : !d.grants?.length ? 'guests.err.who' : 'guests.err.shape')), errors };
    // only what somebody can do now
    const offers = this.offers();
    return d.grants.every((g) => { const c = offers.find((x) => x.id === g.character); return c && g.can.every((x) => c.can.some((a) => a.id === x)); }) ? { ok: true } : fail(400, t('guests.err.cannot'));
  }

  /** { ok, invitation, token }: the token, this once. */
  invite({ name, grants, auto = false, perDay = GUEST.perDay, until = null } = {}) {
    const said = { name: typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : name, grants, auto, perDay, until };
    const out = this.#check(said);
    if (!out.ok) return out;
    if (this.invites.all().length >= GUEST.invites) return fail(409, t('guests.err.many', { n: GUEST.invites }));
    return this.#key({ v: INVITE_VERSION, id: `g-${randomUUID().slice(0, 8)}`, ...said, grants: grants.map((g) => ({ character: g.character, can: [...new Set(g.can)] })), closed: false, at: this.now(), seen: null });
  }
  /** Another key for the same invitation: the one before stops working. It opens it again if it was closed. */
  renew(id) { const i = this.invites.get(id); return i ? this.#key({ ...i, closed: false }) : fail(404, t('guests.err.unknown')); }
  #key(i) {
    const token = randomBytes(32).toString('base64url');
    const row = { ...i, hash: hashOf(token) };
    this.invites.save(row);
    this.emit('change');
    return { ok: true, invitation: this.#invite(row), token };
  }

  change(id, patch = {}) {
    const i = this.invites.get(id);
    if (!i) return fail(404, t('guests.err.unknown'));
    const next = { ...i };
    for (const k of ['name', 'grants', 'auto', 'perDay', 'until']) if (patch?.[k] !== undefined) next[k] = patch[k];
    // what they already had stays theirs while its character is away; what is new is checked
    const out = patch?.grants === undefined ? checkInvite(next) : this.#check(next);
    if (!out.ok) return out.error ? out : fail(400, t('guests.err.shape'));
    this.invites.save(next);
    this.emit('change');
    return { ok: true, invitation: this.#invite(next) };
  }

  /** They cannot come in any more, and what they had waiting is not for anyone. What is already being done goes on: it is yours to stop. */
  close(id) {
    const i = this.invites.get(id);
    if (!i) return fail(404, t('guests.err.unknown'));
    this.invites.save({ ...i, closed: true });
    for (const a of this.#of(id)) if (a.status === 'waiting') this.asks.save({ ...a, status: 'declined' });
    this.emit('change');
    return { ok: true };
  }
  remove(id) {
    if (!this.invites.remove(id)) return fail(404, t('guests.err.unknown'));
    for (const a of this.#of(id)) this.asks.remove(a.id);
    this.emit('change');
    return { ok: true };
  }

  /** Your yes or your no to a request that waits. A yes that could not start says why, and it keeps waiting. */
  decide(id, yes) {
    const a = this.asks.get(id);
    if (a?.status !== 'waiting') return fail(404, t('guests.err.gone'));
    const i = this.invites.get(a.invite);
    if (yes) {
      if (!i || !this.#open(i)) return fail(409, t('guests.err.closed'));
      const out = this.#send(i, a);
      if (!out.ok) return out;
    } else this.asks.save({ ...a, status: 'declined' });
    this.emit('change');
    return { ok: true };
  }

  /** To the character, as any other request; the office says it comes from a guest (`by`), never what they wrote. */
  #send(i, a) {
    if (!this.#granted(i, a.character, a.can)) return fail(409, t('guests.err.cannot'));
    const out = this.works.create({ character: a.character, action: a.can, text: a.text, by: { kind: 'guest', id: i.id, name: i.name } });
    if (!out.ok) return fail(out.status || 409, out.error);
    this.asks.save({ ...a, status: 'sent', work: out.work.id });
    return { ok: true };
  }

  // ---------------------------------------------------------------- theirs

  #of(invite) { return this.asks.all().filter((a) => a.invite === invite); }
  #granted(i, character, can) {
    const g = i.grants.find((x) => x.character === character), c = g && this.offers().find((x) => x.id === character);
    const ability = g?.can.includes(can) && c?.can.find((a) => a.id === can);
    return ability ? { c, ability } : null;
  }

  /** Whose key it is, or null: a wrong one, one that was closed and one that ran out are the same from outside. */
  enter(token) {
    if (typeof token !== 'string' || !TOKEN.test(token)) return null;
    const hash = hashOf(token);
    let found = null;
    for (const i of this.invites.all()) if (same(i.hash, hash)) found = i;
    if (!found || !this.#open(found)) return null;
    const at = this.now();
    if (!found.seen || at - found.seen > 60_000) this.invites.save({ ...found, seen: at });
    return new Guest(this, found.id);
  }

  /** What one guest sees and does: always about their own invitation, read again each time. */
  room(id) {
    const i = this.invites.get(id);
    const mine = this.#of(id), today = mine.filter((a) => a.at > this.now() - DAY).length;
    return {
      name: i.name, auto: i.auto, left: Math.max(0, i.perDay - today),
      characters: this.offers().map((c) => ({ ...c, can: c.can.filter((a) => i.grants.some((g) => g.character === c.id && g.can.includes(a.id))) })).filter((c) => c.can.length),
      asks: mine.reverse().slice(0, 50).map((a) => this.#seen(a)),
    };
  }

  /** A request as its guest sees it: nothing of the office's inside (paths, agents, why something failed). */
  #seen(a) {
    const { id, name, icon, label, text, at } = a, base = { id, name, icon, label, text, at, status: a.status, progress: '', question: null, result: '', files: [] };
    if (a.status !== 'sent') return base;
    const w = this.works.get(a.work);
    if (!w) return { ...base, status: 'cancelled' };
    const done = w.status === 'done';
    return {
      ...base, status: w.status, progress: w.progress || '', question: w.question ? { text: w.question.text, options: w.question.options || null } : null,
      result: done || w.question?.closing ? w.text || '' : '',
      files: done ? (w.files || []).map((f, n) => ({ n, name: f.name, image: !!f.image })) : [],
    };
  }

  ask(id, { character, can = '', text } = {}) {
    const i = this.invites.get(id), words = typeof text === 'string' ? text.trim() : '';
    if (!words) return fail(400, t('guests.err.words'));
    if (words.length > GUEST.text) return fail(400, t('guests.err.long', { n: GUEST.text }));
    const ok = typeof character === 'string' && typeof can === 'string' && this.#granted(i, character, can);
    if (!ok) return fail(403, t('guests.err.notYours'));
    const mine = this.#of(id);
    if (mine.filter((a) => a.at > this.now() - DAY).length >= i.perDay) return fail(429, t('guests.err.today', { n: i.perDay }));
    if (mine.filter((a) => a.status === 'waiting').length >= GUEST.waiting) return fail(429, t('guests.err.waiting'));
    const a = { id: `q-${randomUUID().slice(0, 8)}`, invite: id, character, can, label: ok.ability.label, name: ok.c.name, icon: ok.c.icon, text: words, at: this.now(), status: 'waiting', work: null };
    this.asks.save(a);
    // one that cannot start now waits for you like the rest, and you see why when you say yes
    if (i.auto) this.#send(i, a);
    for (const old of mine.slice(0, Math.max(0, mine.length + 1 - GUEST.kept))) this.asks.remove(old.id);
    this.emit('change');
    return { ok: true, ask: this.#seen(this.asks.get(a.id)) };
  }

  /** The work of a request of theirs, or null. */
  #work(id, ask) { const a = this.asks.get(ask); return a && a.invite === id && a.work ? a : null; }
  answer(id, ask, { text, skip } = {}) {
    const a = this.#work(id, ask);
    if (!a) return fail(404, t('guests.err.gone'));
    if (typeof text === 'string' && text.length > GUEST.text) return fail(400, t('guests.err.long', { n: GUEST.text }));
    const out = this.works.answer(a.work, { text: typeof text === 'string' ? text : '', skip: skip === true });
    return out.ok ? { ok: true, ask: this.#seen(a) } : fail(out.status === 409 ? 409 : 400, t('guests.err.answer'));
  }
  cancel(id, ask) {
    const a = this.asks.get(ask);
    if (!a || a.invite !== id) return fail(404, t('guests.err.gone'));
    if (a.status === 'waiting') { this.asks.save({ ...a, status: 'cancelled' }); this.emit('change'); } else if (a.work) this.works.cancel(a.work);
    return { ok: true, ask: this.#seen(this.asks.get(ask)) };
  }
  /** An image they were given: { file, type }, or null. */
  file(id, ask, n) {
    const a = this.#work(id, ask);
    return a && this.works.get(a.work)?.status === 'done' ? this.works.file(a.work, n) : null;
  }
}

/** Someone who came in: what they may do, and only as themselves. */
class Guest {
  constructor(guests, id) { Object.assign(this, { guests, id }); }
  room() { return this.guests.room(this.id); }
  ask(b) { return this.guests.ask(this.id, b); }
  answer(ask, b) { return this.guests.answer(this.id, ask, b); }
  cancel(ask) { return this.guests.cancel(this.id, ask); }
  file(ask, n) { return this.guests.file(this.id, ask, n); }
}
