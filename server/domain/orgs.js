// The organizations: groups of characters with who reports to whom. Only rules, over a repository (repository.js): it
// knows nothing of the database, of the routes or of what a character is inside.
//
// Being in an organization is a relation and nothing else. The character is never copied, moved or changed: it stays
// its owner's, with what it can do and what it was allowed, in as many organizations as they want. Leaving one, or
// deleting it, only takes the relation away. `owner` says whose the character is, and only the office writes it: today
// it is always you, and a character somebody else brings one day needs no other shape.
//
// There are people in it too: you (`you`) and whoever you invited from your work (`person:<their invitation>`). And an
// organization says which projects are its own (`projects`). From those two comes what each one sees of your work (`sightOf`):
// whoever is above you, near or far, what you work on in its projects; anybody else in it, that they are moving. A project that
// is in no organization is yours, and nobody learns that there is one.
//
// An organization: { v, id, name, projects?: [ids], members: [{ character, title, reportsTo, owner: { kind, id } }], at }

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { t } from '../../public/i18n.js';
import { memoryRepository } from './repository.js';

export const ORG_VERSION = 1;
/** What fits. `deep`: levels from the top to the last one. */
export const ORG = Object.freeze({ name: 60, title: 60, members: 200, orgs: 50, deep: 12, projects: 100 });
/** You, in an organization; and whoever you invited to it. */
export const ME = 'you', PERSON = 'person:';
/** Whose a character may be. */
export const OWNERS = Object.freeze(['you', 'guest']);
export const YOU = Object.freeze({ kind: 'you', id: 'you' });

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v, max) => typeof v === 'string' && !!v.trim() && v.length <= max;
const clean = (v, max) => String(typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);
const REF = /^[a-z][\w:.-]{0,99}$/i;
const fail = (status, error) => ({ ok: false, status, error });

/** From someone up to the top: [their boss, the boss's boss…]. It stops at a circle instead of going round. */
export function chainOf(members, character) {
  const by = new Map(members.map((m) => [m.character, m])), up = [];
  for (let at = by.get(character)?.reportsTo; at && by.has(at) && !up.includes(at) && at !== character; at = by.get(at).reportsTo) up.push(at);
  return up;
}

/** Everyone under someone, near or far. */
export const under = (members, character) => members.filter((m) => m.character !== character && chainOf(members, m.character).includes(character)).map((m) => m.character);

/** What somebody sees of your work, by where they are: [{ project, above }]. Out of the organization, or without you in it, nothing. */
export function sightOf(orgs, character) {
  const out = new Map();
  for (const o of orgs) {
    if (!o.members.some((m) => m.character === character) || !o.members.some((m) => m.character === ME)) continue;
    const above = chainOf(o.members, ME).includes(character);
    for (const project of o.projects || []) out.set(project, above || out.get(project) || false);
  }
  return [...out].map(([project, above]) => ({ project, above }));
}

/** The members as a tree: [{ ...member, reports: [...] }]. */
export function treeOf(members) {
  const kids = (boss) => members.filter((m) => (m.reportsTo || null) === boss).map((m) => ({ ...m, reports: kids(m.character) }));
  return kids(null);
}

/** Whether an organization keeps the contract: { ok, errors }. It never throws, whatever it is given. */
export function checkOrg(o) {
  if (!isObj(o)) return { ok: false, errors: ['an organization is an object'] };
  const errors = [], must = (ok, what) => { if (!ok) errors.push(what); };
  must(o.v === ORG_VERSION, `v: ${ORG_VERSION}`);
  must(isText(o.id, 60), 'id: its id');
  must(isText(o.name, ORG.name), `name: up to ${ORG.name} characters`);
  must(o.projects === undefined || (Array.isArray(o.projects) && o.projects.length <= ORG.projects && o.projects.every((x) => isText(x, 200)) && new Set(o.projects).size === o.projects.length), `projects: the ids of up to ${ORG.projects}, once`);
  if (!Array.isArray(o.members) || o.members.length > ORG.members) return { ok: false, errors: [...errors, `members: a list of up to ${ORG.members}`] };
  const ids = new Set(o.members.map((m) => (isObj(m) ? m.character : null)));
  must(ids.size === o.members.length, 'members: each character once');
  o.members.forEach((m, i) => {
    const at = `members[${i}]`;
    if (!isObj(m)) { errors.push(`${at}: an object`); return; }
    must(typeof m.character === 'string' && REF.test(m.character), `${at}.character: the id of a character`);
    must(typeof m.title === 'string' && m.title.length <= ORG.title, `${at}.title: up to ${ORG.title} characters`);
    must(m.reportsTo === null || (typeof m.reportsTo === 'string' && m.reportsTo !== m.character && ids.has(m.reportsTo)), `${at}.reportsTo: another member, or null`);
    must(isObj(m.owner) && typeof m.owner.kind === 'string' && OWNERS.includes(m.owner.kind) && isText(m.owner.id, 60), `${at}.owner: whose they are`);
  });
  if (errors.length) return { ok: false, errors };
  for (const m of o.members) {
    const up = chainOf(o.members, m.character);
    must(!up.length || o.members.find((x) => x.character === up.at(-1)).reportsTo === null, `${m.character}: nobody reports to someone under them`);
    must(up.length < ORG.deep, `${m.character}: up to ${ORG.deep} levels`);
  }
  return { ok: !errors.length, errors };
}

export class Orgs extends EventEmitter {
  /**
   * @param repo   where they are kept (repository.js)
   * @param known  (character id) => { name, icon } of someone there is, or null
   * @param projects  () => [{ id, name, dir }]: the projects of the office
   * @param people    () => [{ id, name }]: whom you invited from your work, that may be in one
   */
  constructor({ repo = memoryRepository(), known = () => null, projects = () => [], people = () => [], now = Date.now } = {}) {
    super();
    Object.assign(this, { repo, known, projects, people, now });
  }

  /** As the clients see it: each one with their name, and what a person sees of your work (`sees`: work | moves | null). Someone who is no longer in the office stays, marked `gone`. */
  view(o) {
    if (!o) return null;
    const members = o.members.map((m) => { const c = this.known(m.character); return { ...m, name: c?.name || m.character, icon: c?.icon || '', gone: !c, sees: m.character.startsWith(PERSON) ? { true: 'work', false: 'moves' }[sightOf([o], m.character)[0]?.above] ?? null : null }; });
    const all = this.projects();
    return { ...o, members, tree: treeOf(members), projects: (o.projects || []).map((id) => { const p = all.find((x) => x.id === id); return { id, name: p?.name || '', gone: !p }; }) };
  }

  list() { return this.repo.all().map((o) => this.view(o)); }
  get(id) { return this.view(this.repo.get(id)); }
  /** The organizations someone is in: [{ id, name, title, reportsTo }]. */
  of(character) { return this.repo.all().flatMap((o) => o.members.filter((m) => m.character === character).map((m) => ({ id: o.id, name: o.name, title: m.title, reportsTo: m.reportsTo }))); }

  #keep(o) {
    const { ok } = checkOrg(o);
    if (!ok) return fail(400, t('orgs.err.shape'));
    this.repo.save(o);
    this.emit('change');
    return { ok: true, org: this.view(o) };
  }
  #with(id, fn) { const o = this.repo.get(id); return o ? fn(o) : fail(404, t('orgs.err.unknown')); }
  #who(o, character, fn) { const m = o.members.find((x) => x.character === character); return m ? fn(m) : fail(404, t('orgs.err.notIn')); }

  create({ name } = {}) {
    if (!clean(name, ORG.name)) return fail(400, t('orgs.err.name'));
    if (this.repo.all().length >= ORG.orgs) return fail(409, t('orgs.err.many', { n: ORG.orgs }));
    return this.#keep({ v: ORG_VERSION, id: `o-${randomUUID().slice(0, 8)}`, name: clean(name, ORG.name), members: [], at: this.now() });
  }
  rename(id, { name } = {}) { return this.#with(id, (o) => (clean(name, ORG.name) ? this.#keep({ ...o, name: clean(name, ORG.name) }) : fail(400, t('orgs.err.name')))); }
  /** Which projects are its own: what whoever is above you in it sees you work on. */
  own(id, projects) {
    return this.#with(id, (o) => {
      const all = this.projects().map((p) => p.id), had = o.projects || [];
      if (!Array.isArray(projects) || !projects.every((p) => all.includes(p) || had.includes(p))) return fail(400, t('orgs.err.project'));
      return this.#keep({ ...o, projects: [...new Set(projects)] });
    });
  }
  /** What somebody sees of your work: [{ project, above }]. */
  sight(character) { return sightOf(this.repo.all(), character); }

  /** Only the organization goes: its characters are where they were. */
  remove(id) { return this.#with(id, () => { this.repo.remove(id); this.emit('change'); return { ok: true }; }); }

  /** Someone joins. `owner` is the office's to say, never what a request brings. */
  join(id, { character, title = '', reportsTo = null } = {}, owner = YOU) {
    return this.#with(id, (o) => {
      if (typeof character !== 'string' || !this.known(character)) return fail(404, t('orgs.err.who'));
      if (o.members.some((m) => m.character === character)) return fail(409, t('orgs.err.already'));
      if (o.members.length >= ORG.members) return fail(409, t('orgs.err.full', { n: ORG.members }));
      if (reportsTo && !o.members.some((m) => m.character === reportsTo)) return fail(400, t('orgs.err.boss'));
      // (someone another office lends you is that office's; your own other office's are yours)
      const who = this.known(character);
      if (who.peer && !who.mine) owner = { kind: 'guest', id: who.peer };
      if (who.person) owner = { kind: 'guest', id: who.person };
      o.members.push({ character, title: clean(title, ORG.title), reportsTo: reportsTo || null, owner: { kind: owner.kind, id: owner.id } });
      return this.#keep(o);
    });
  }

  /** Somebody from your work joins you there: above you (over whoever was at the top of yours), or next to you. */
  seat(id, character, { title = '', above = false } = {}) {
    return this.#with(id, (o) => {
      const was = structuredClone(o), undo = (out) => { this.repo.save(was); this.emit('change'); return out; }; // (all of it or nothing)
      if (!o.members.some((m) => m.character === ME)) { const me = this.join(id, { character: ME }); if (!me.ok) return me; }
      const up = chainOf(this.repo.get(id).members, ME), out = this.join(id, { character, title, reportsTo: above ? null : up[0] || null });
      if (!out.ok) return undo(out);
      if (!above) return out;
      const put = this.change(id, up.at(-1) || ME, { reportsTo: character });
      return put.ok ? put : undo(put);
    });
  }

  /** Another title or another boss. */
  change(id, character, { title, reportsTo } = {}) {
    return this.#with(id, (o) => this.#who(o, character, (m) => {
      if (title !== undefined) m.title = clean(title, ORG.title);
      if (reportsTo !== undefined) {
        if (reportsTo && !o.members.some((x) => x.character === reportsTo)) return fail(400, t('orgs.err.boss'));
        if (reportsTo && (reportsTo === character || under(o.members, character).includes(reportsTo))) return fail(409, t('orgs.err.circle'));
        m.reportsTo = reportsTo || null;
      }
      return this.#keep(o);
    }));
  }

  /** Someone leaves: whoever reported to them reports to their boss. The character itself is not touched. */
  leave(id, character) {
    return this.#with(id, (o) => this.#who(o, character, (m) => this.#keep({ ...o, members: o.members.filter((x) => x !== m).map((x) => (x.reportsTo === character ? { ...x, reportsTo: m.reportsTo } : x)) })));
  }
}
