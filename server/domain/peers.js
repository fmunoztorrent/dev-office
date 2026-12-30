// The other offices you are connected to: yourself at another job, a coworker's, someone who lends you a character. Only
// rules, over two repositories (repository.js) and what it is lent: the way there (server/peer-line.js), where a key is
// kept and where files go.
//
// You connect with the link of an invitation made there (server/domain/guests.js): that office says who you are to it and
// what you may ask, and may close it at any time. Here, whoever it lends you is one more character to ask (`works`, a kind
// of server/works.js): the conversation, their questions and their results are the same as with anyone.
//
// What comes from there was written elsewhere: `readRoom` and `readAsk` keep only what fits, and it is only ever data. What
// goes there is what you write to them, and nothing else: no result of yours, no archive, and only when it is you who asks
// (never a character by itself). Whoever is lent to you is not yours to lend: they are never offered to your guests.
//
//   an office   { v, id, name, base, hash, at, seen, problem: null | 'off' | 'closed', room }     (its key: in the keychain)
//   a request   { id: the work's, peer, character, can, ask: its id there, given: answers used, stop }

import { createHash, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { TALK } from '../../character-sdk/talk.js';
import { t } from '../../public/i18n.js';
import { memoryRepository } from './repository.js';

export const PEER_VERSION = 1;
/** What fits. `lostMs`: how long a request waits for an office that does not answer. */
export const PEER = Object.freeze({ offices: 20, name: 40, characters: 100, can: 12, doing: 50, files: 12, asked: 500, lostMs: 24 * 3600_000 });
export const ROLES = Object.freeze(['me', 'mate', 'guest']);

const TOKEN = /^[\w-]{43}$/;
const THERE = /^(manager|crew:[a-z][a-z0-9-]{1,39}|plugin:[a-z][a-z0-9-]{1,39}(:[a-z0-9][a-z0-9-]{0,59})?)$/, ABILITY = /^([a-z][\w-]{0,39})?$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const line = (v, max) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
const list = (v, max) => (Array.isArray(v) ? v.filter(isObj).slice(0, max) : []);
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const fail = (status, error) => ({ ok: false, status, error });

/** The link of an invitation: { base, token }, or null. Its key never goes in the clear out of this computer. */
export function readLink(text) {
  let u;
  try { u = new URL(String(text ?? '').trim()); } catch { return null; }
  const token = u.hash.slice(1), near = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  if (!TOKEN.test(token) || !u.pathname.endsWith('/g/') || u.username || u.password || !(u.protocol === 'https:' || (u.protocol === 'http:' && near))) return null;
  return { base: `${u.origin}${u.pathname}`, token };
}

/** What another office says of itself and of you, with only what fits; null when it is not that. */
export function readRoom(v) {
  if (!isObj(v) || !Array.isArray(v.characters)) return null;
  const seen = new Set();
  const characters = list(v.characters, PEER.characters).map((c) => ({
    id: typeof c.id === 'string' && THERE.test(c.id) ? c.id : '', name: line(c.name, 60), icon: line(c.icon, 8), does: line(c.does, 160), ready: c.ready === true,
    can: list(c.can, PEER.can).filter((a) => typeof a.id === 'string' && ABILITY.test(a.id)).map((a) => ({ id: a.id, label: line(a.label, 40) || a.id || '·' })),
  })).filter((c) => c.id && c.name && c.can.length && !seen.has(c.id) && seen.add(c.id));
  return { role: ROLES.includes(v.role) ? v.role : 'guest', auto: v.auto === true, left: num(v.left), characters, waits: num(v.waits), doing: list(v.doing, PEER.doing).map((x) => ({ place: line(x.place, 80), what: line(x.what, 160), at: num(x.at), ...(typeof x.now === 'boolean' ? { now: x.now } : {}) })).filter((x) => x.place) };
}

/** A request of yours as that office tells it, with only what fits; null when it is not that. */
export function readAsk(v) {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.status !== 'string') return null;
  const text = (x, max) => (typeof x === 'string' ? x : '').trim().slice(0, max), q = isObj(v.question) && text(v.question.text, TALK.ask);
  const options = q && Array.isArray(v.question.options) ? [...new Set(v.question.options.map((o) => line(o, TALK.option)).filter(Boolean))].slice(0, TALK.options) : [];
  return {
    id: v.id, status: v.status, progress: line(v.progress, TALK.progress), question: q ? { text: q, options: options.length > 1 ? options : null } : null, result: text(v.result, TALK.text), error: line(v.error, TALK.reason),
    files: list(v.files, PEER.files).filter((f) => Number.isInteger(f.n) && f.n >= 0 && line(f.name, 120)).map((f) => ({ n: f.n, name: line(f.name, 120), get: f.get === true || f.image === true })),
  };
}

/** The office itself says that key opens nothing (server/guest-door.js), and not something on the way to it. */
const shut = (out) => out.status === 404 && out.body?.door === true;

/** Who someone of another office is here: `peer:<the office>.<their id there>`, and back. */
const idHere = (peer, there) => `peer:${peer}.${there.replace(/:/g, '.')}`;
const idThere = (id) => { const [, peer, there] = /^(?:peer:)?(p-[\w-]+)\.(.+)$/.exec(String(id)) || []; return peer ? { peer, there: there.replace(/\./g, ':') } : null; };

export class Peers extends EventEmitter {
  /**
   * @param offices, asked  where they are kept (repository.js)
   * @param keys   { get(id), set(id, value) → { ok }, remove(id) }: the key of each one
   * @param line   ({ base, token, method, path, body, file }) → { ok, status, body } | { ok: false, off: true }: the way there; it never throws
   * @param mine   (token) => whether that link is of this same office
   * @param keep   (work, name, bytes) → the path of a file that was brought, or null
   */
  constructor({ offices = memoryRepository(), asked = memoryRepository(), keys, line: way, mine = () => false, keep = () => null, now = Date.now, pace = [2500, 5000, 15_000] } = {}) {
    super();
    Object.assign(this, { offices, asked, keys, way, mine, keep, now, pace, closed: false });
  }
  close() { this.closed = true; }

  // ---------------------------------------------------------------- the offices

  #view({ hash, base, ...o }) { return { ...o, where: new URL(base).host, characters: o.room.characters.map((c) => ({ ...c, id: idHere(o.id, c.id) })), room: undefined, role: o.room.role, auto: o.room.auto, left: o.room.left, doing: o.room.doing, waits: o.room.waits }; }
  list() { return this.offices.all().map((o) => this.#view(o)); }

  /** Asks an office who you are there: { ok, room } or why not, in words. */
  async #look(base, token) {
    const out = await this.way({ base, token, method: 'GET', path: 'v1/me' });
    if (out.off) return { ...fail(502, t('peers.err.off')), problem: 'off' };
    const room = out.ok && readRoom(out.body);
    // (a wrong key, one that was closed and an address that is no office say the same)
    return room ? { ok: true, room } : { ...fail(400, t('peers.err.closed')), problem: shut(out) ? 'closed' : 'off' };
  }

  /** Connects with a link; with the id of one there is, it is its new link. */
  async connect({ link, name } = {}, id = null) {
    const to = readLink(link), old = id && this.offices.get(id), called = line(name, PEER.name) || old?.name;
    if (id && !old) return fail(404, t('peers.err.unknown'));
    if (!to) return fail(400, t('peers.err.link'));
    if (!called) return fail(400, t('peers.err.name'));
    if (this.mine(to.token)) return fail(409, t('peers.err.same'));
    const hash = createHash('sha256').update(to.token).digest('hex'), all = this.offices.all();
    if (all.some((o) => o.hash === hash && o.id !== id)) return fail(409, t('peers.err.already'));
    if (!old && all.length >= PEER.offices) return fail(409, t('peers.err.many', { n: PEER.offices }));
    const out = await this.#look(to.base, to.token);
    if (!out.ok) return out;
    const row = { v: PEER_VERSION, at: this.now(), ...old, id: old?.id || `p-${randomUUID().slice(0, 8)}`, name: called, base: to.base, hash, seen: this.now(), problem: null, room: out.room };
    const kept = await this.keys.set(row.id, to.token);
    if (!kept.ok) return kept;
    this.offices.save(row);
    this.emit('change');
    return { ok: true, office: this.#view(row) };
  }
  rename(id, { name } = {}) {
    const o = this.offices.get(id);
    if (!o) return fail(404, t('peers.err.unknown'));
    if (!line(name, PEER.name)) return fail(400, t('peers.err.name'));
    this.offices.save({ ...o, name: line(name, PEER.name) });
    this.emit('change');
    return { ok: true, office: this.#view(this.offices.get(id)) };
  }
  async remove(id) {
    if (!this.offices.remove(id)) return fail(404, t('peers.err.unknown'));
    for (const r of this.asked.all()) if (r.peer === id) this.asked.remove(r.id);
    await this.keys.remove(id);
    this.emit('change');
    return { ok: true };
  }

  /** How things are there now. What could not be told to it before is told now. */
  async refresh(id) {
    const o = this.offices.get(id), token = o && await this.keys.get(id);
    if (!o) return;
    const out = token ? await this.#look(o.base, token) : { problem: 'closed' }, now = this.offices.get(id);
    if (this.closed || !now || now.hash !== o.hash) return; // (let go, or given another link, meanwhile)
    const next = { ...now, problem: out.problem || null, ...(out.room ? { room: out.room, seen: this.now() } : {}) };
    this.offices.save(next);
    if (JSON.stringify([next.problem, next.room]) !== JSON.stringify([now.problem, now.room])) this.emit('change');
    if (out.room) for (const r of this.asked.all()) if (r.peer === id && r.stop) await this.#stop(r);
  }
  /** All of them; one that was looked at in the last `ms` is left. */
  async refreshAll(ms = 0) { await Promise.all(this.offices.all().filter((o) => o.problem || this.now() - o.seen >= ms).map((o) => this.refresh(o.id))); }

  // ---------------------------------------------------------------- who they lend you

  /** As the characters of the office (server/cast.js). */
  characters() {
    return this.offices.all().flatMap((o) => o.room.characters.map((c) => ({
      id: idHere(o.id, c.id), name: c.name, title: o.name, kind: 'peer', icon: c.icon, does: c.does, when: '', peer: o.id, mine: o.room.role === 'me', can: c.can,
      available: !o.problem && c.ready, why: o.problem ? t(`peers.why.${o.problem}`, { name: o.name }) : c.ready ? '' : t('peers.why.busy'),
    })));
  }
  #who(id) {
    const at = idThere(id), o = at && this.offices.get(at.peer), c = o?.room.characters.find((x) => x.id === at.there);
    return c ? { o, c } : null;
  }

  /** They are asked like anyone (server/works.js, `use`). */
  get works() {
    return {
      far: true, only: ['you'],
      find: (id) => {
        const x = this.#who(id);
        if (!x) return fail(404, t('peers.why.gone'));
        if (x.o.problem === 'closed') return fail(409, t('peers.why.closed', { name: x.o.name }));
        return { ok: true, name: x.c.name, icon: x.c.icon, office: null, action: x.c.can[0].label, words: true, actions: x.c.can, alone: true };
      },
      who: (id) => { const x = this.#who(id); return x ? { name: x.c.name, icon: x.c.icon } : { name: t('peers.someone') }; },
      start: (id, request, say) => this.#ask(id, request, say),
      cancel: (work) => { const r = this.asked.get(work); if (r) return this.#stop(r); },
    };
  }

  async #call(peer, method, path, body, file = false) {
    const o = this.offices.get(peer), token = o && await this.keys.get(peer);
    const out = token ? await this.way({ base: o.base, token, method, path, body, file }) : { ok: false, status: 404, body: { door: true } };
    // (a relay that has just started has no guests yet, and a page of somebody else is not an office: it is as if it were off)
    return !file && (!out.body || (out.status === 404 && !shut(out))) ? { ...out, off: true } : out;
  }
  /** What you no longer want is told there; if it cannot be now, when it answers again. */
  async #stop(r) {
    const out = r.ask ? await this.#call(r.peer, 'POST', `v1/asks/${r.ask}/cancel`, {}) : { ok: true };
    if (out.off) this.asked.save({ ...r, stop: true }); else this.asked.remove(r.id);
  }

  /** Which of the things they can do: the one you named, the only one, or the one you pick when they ask. */
  #which(c, request) {
    const can = request.action ? c.can.find((a) => a.id === request.action) : c.can.length === 1 ? c.can[0] : null;
    if (can) return { can, given: 0 };
    for (const [i, { answer }] of request.answers.entries()) {
      const hit = c.can.find((a, n) => fold(a.label) === fold(answer) || String(n + 1) === answer.trim()) || (answer === t('works.decide') ? c.can[0] : null);
      if (hit) return { can: hit, given: i + 1 };
    }
    const few = c.can.length <= TALK.options;
    return { ask: { say: 'ask', text: few ? t('peers.which') : `${t('peers.whichNumber')}\n${c.can.map((a, n) => `${n + 1}. ${a.label}`).join('\n')}`.slice(0, TALK.ask), options: few ? c.can.map((a) => a.label) : null } };
  }

  /** The whole of a request to another office, from the start or from where it was: → how it ends its turn (talk.js). */
  async #ask(id, request, { progress, still, signal }) {
    const who = this.#who(id), say = (text) => ({ say: 'fail', text });
    if (!who) return say(t('peers.why.gone'));
    let row = this.asked.get(request.id), said = '', turns = 0, lost = 0;
    const tell = (text) => { if (text && text !== said) { said = text; progress(text); } else still(); };
    if (!row) {
      const { can, given, ask } = this.#which(who.c, request);
      if (ask) return ask;
      row = { id: request.id, peer: who.o.id, character: who.c.id, can: can.id, ask: null, given, stop: false };
      this.asked.save(row);
      for (const old of this.asked.all().slice(0, -PEER.asked)) this.asked.remove(old.id);
    }
    const over = () => this.closed || signal.aborted;
    for (;;) {
      if (over()) return null;
      const answer = request.answers.length > row.given ? request.answers.at(-1).answer : null;
      // (`ref`: asked twice because its answer got lost, it is the same request there)
      const out = !row.ask ? await this.#call(row.peer, 'POST', 'v1/asks', { character: row.character, can: row.can, text: request.text, ref: request.id })
        : answer !== null ? await this.#call(row.peer, 'POST', `v1/asks/${row.ask}/answer`, answer === t('works.decide') ? { skip: true } : { text: answer })
          : await this.#call(row.peer, 'GET', `v1/asks/${row.ask}`);
      const x = out.ok && readAsk(out.body?.ask);
      if (over()) { if (x && !row.ask && !this.asked.get(row.id)) await this.#stop({ ...row, ask: x.id }); return null; } // (stopped while it was on its way there)
      if (out.off || out.status >= 500) {
        lost ||= this.now();
        if (this.now() - lost > PEER.lostMs) return say(t('peers.err.off'));
        tell(t('peers.lost', { name: who.o.name }));
      } else if (!x) {
        // an answer it already had is not a problem: what it says now is
        if (row.ask && answer !== null && out.status === 409) { row.given = request.answers.length; this.asked.save(row); continue; }
        return say(line(out.body?.error, TALK.reason) || t('peers.err.closed'));
      } else {
        lost = 0;
        if (!row.ask || answer !== null) { Object.assign(row, { ask: x.id, given: row.ask ? request.answers.length : row.given }); this.asked.save(row); }
        if (x.status === 'done') return this.#bring(row, x);
        if (x.status === 'failed') return say(x.error || t('guests.page.failed'));
        if (['cancelled', 'declined'].includes(x.status)) return say(t(`peers.ended.${x.status}`, { name: who.o.name }));
        if (x.status === 'asking' && x.question) return { say: 'ask', text: x.result && x.result.length <= TALK.ask ? x.result : x.question.text, options: x.question.options };
        tell(x.status === 'waiting' ? t('peers.waiting', { name: who.o.name }) : x.progress);
      }
      const ms = this.pace[lost || x?.status === 'waiting' ? 2 : turns++ < 20 ? 0 : 1];
      await new Promise((r) => { const tm = setTimeout(done, ms); function done() { clearTimeout(tm); signal.removeEventListener('abort', done); r(); } signal.addEventListener('abort', done); });
    }
  }

  /** What they delivered, with its files brought here; the ones that cannot come are named. */
  async #bring(row, x) {
    const files = [], left = [];
    for (const f of x.files) {
      const out = f.get ? await this.#call(row.peer, 'GET', `v1/asks/${row.ask}/files/${f.n}`, undefined, true) : null;
      const at = out?.ok && Buffer.isBuffer(out.body) ? this.keep(row.id, `${f.n}-${f.name}`, out.body) : null;
      if (at) files.push(at); else left.push(f.name);
    }
    const text = [x.result, left.length ? t('peers.left', { files: left.join(', ') }) : ''].filter(Boolean).join('\n\n') || t('works.noDelivery');
    return { say: 'deliver', text, files };
  }
}
