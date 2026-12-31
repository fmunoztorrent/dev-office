// The office and the ones outside it: who comes in (server/domain/guests.js) and where you go in (server/domain/peers.js), each
// given what it needs of the office. The rules are theirs; here they are only put together.
import path from 'node:path';
import { Guests } from './domain/guests.js';
import { ME, PERSON } from './domain/orgs.js';
import { Peers } from './domain/peers.js';
import { WorkLog } from './domain/worklog.js';
import { createOrders, doingOf, foldersOf } from './orders.js';
import { keeper, peerLine } from './peer-line.js';
import { MAIN_OFFICE } from './store.js';
import { t } from '../public/i18n.js';

const EVERY_MS = 60_000; // how often it asks how the other offices are, with nobody looking

/**
 * @param cards  () => the card of everyone who is yours to lend: whoever another office lends you is not
 * @param brief  ({ text, from }, office) => what you would write on the whiteboard (server/people.js)
 * @param orgs   the organizations (server/domain/orgs.js): where somebody from your work is says what they see
 * @param waits  () => how many things wait for your answer
 */
export function linkOffices({ store, keys, works, cards, brief, clarify, hub, directives, company, orgs, waits }, { every = EVERY_MS, pace } = {}) {
  const orders = createOrders({ brief: (msg) => brief(msg, MAIN_OFFICE), clarify, hub, directives, moved: (from, order) => guests.moved(from, order) });
  // (a folder is of the deepest project it is in: one of yours inside another from work is itself)
  const projects = () => foldersOf(store);
  const doing = () => doingOf(company, projects());
  // (an order to several projects names them all: of one of those, only that there is one)
  const told = () => doing().filter((x) => x.now).map((x) => (x.what.startsWith('🏛') ? { ...x, what: t('orgs.wide') } : x));
  const log = new WorkLog({ repo: store.records('worklog'), shared: () => orgs.repo.all().flatMap((o) => o.projects || []) });
  const note = () => { try { log.note(told()); } catch { /* the next event says it again */ } };
  /** Your work, as somebody of your organizations sees it: from above you, what it is and what it was; from the side, that it moves. */
  const work = (id) => {
    const sight = orgs.sight(`${PERSON}${id}`), names = new Map(projects().map((p) => [p.id, p.name]));
    if (!sight.length) return [];
    const now = told(), above = sight.filter((x) => x.above).map((x) => x.project), side = sight.filter((x) => !x.above).map((x) => x.project);
    log.note(now);
    const live = (r) => now.some((x) => x.project === r.project && x.what === r.what);
    return [...log.of(above).map((r) => ({ place: names.get(r.project), what: r.what, at: r.at, now: live(r) })), ...now.filter((x) => side.includes(x.project)).map((x) => ({ place: names.get(x.project), at: x.at, now: true }))]
      .filter((x) => x.place).sort((a, b) => b.at - a.at).slice(0, 50);
  };
  const guests = new Guests({
    invites: store.records('invite'), asks: store.records('guest-ask'), works, orders, waits, work, doing,
    cards: () => cards().map((c) => ({ ...c, lend: works.lend(c.id).ok })),
  });
  const folder = store.file && store.file !== ':memory:' ? path.join(path.dirname(store.file), 'peers') : null;
  const peers = new Peers({
    offices: store.records('peer'), asked: store.records('peer-ask'), line: peerLine, keep: keeper(folder), mine: (token) => !!guests.enter(token), pace,
    keys: { get: (id) => keys.get(id, 'key'), set: (id, v) => keys.set(id, 'key', v), remove: (id) => keys.remove(id, 'key') },
  });
  works.use('peer', { ...peers.works, folder });
  const onTask = (id, ev) => { if (ev.kind === 'task') note(); };
  company.on('event', onTask);
  orgs.on('change', note); // (a project taken out takes what was written of it with it, right then)
  // whoever is let in no more has no place either
  const leave = (id) => { for (const o of orgs.of(`${PERSON}${id}`)) orgs.leave(o.id, `${PERSON}${id}`); };

  /**
   * An invitation; to somebody from your work, with their place: { org: its id, or new: its name and projects, title, above }.
   * All of it or nothing.
   */
  function invite({ place = null, ...said } = {}) {
    if (!place || said.role !== 'mate') return guests.invite(said);
    const made = place.org ? { ok: !!orgs.get(place.org), org: { id: place.org }, status: 404, error: t('orgs.err.unknown') } : orgs.create({ name: place.new });
    if (!made.ok) return { ok: false, status: made.status, error: made.error };
    const id = made.org.id, undo = (out) => { if (!place.org) orgs.remove(id); return out; };
    const own = place.org ? { ok: true } : orgs.own(id, place.projects || []);
    if (!own.ok) return undo(own);
    const out = guests.invite(said);
    if (!out.ok) return undo(out);
    const seat = orgs.seat(id, `${PERSON}${out.invitation.id}`, { title: place.title, above: place.above === true });
    if (!seat.ok) { guests.remove(out.invitation.id); leave(out.invitation.id); return undo(seat); }
    return out;
  }
  const remove = (id) => { const out = guests.remove(id); if (out.ok) leave(id); return out; };
  /** Somebody of an organization who is no character: you, or whoever you invited from your work. */
  const person = (id) => {
    if (id === ME) return { name: t('events.you'), icon: '🙂' };
    const i = id.startsWith(PERSON) && guests.invites.get(id.slice(PERSON.length));
    return i && i.role === 'mate' ? { name: i.name, icon: '👤', person: i.id } : null;
  };
  const people = () => guests.invites.all().filter((i) => i.role === 'mate').map((i) => ({ id: `${PERSON}${i.id}`, name: i.name }));
  const timer = every ? setInterval(() => { note(); peers.refreshAll(every - 10_000).catch(() => {}); }, every) : null;
  timer?.unref();
  return { guests, peers, invite, remove, person, people, resume: () => works.resume('peer'), close() { company.off('event', onTask); orgs.off('change', note); clearInterval(timer); peers.close(); } };
}
