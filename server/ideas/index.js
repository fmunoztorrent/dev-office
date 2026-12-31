// What to do next: the tasks the office recommends for whoever is free, each one ready to be given with one click.
//
// The desk knows nothing about where an idea comes from: a source brings them (server/ideas/<source>.js, or a plugin's
// `ideas` hook), and a new one is one more in the list. Listing them never costs anything: they come from what the
// office already knows and from the project's folder, without a model. Nothing starts until you give it.
//
// An idea: { id, role?, title, why, project?: { id, name }, check?: it only looks, it changes nothing, weight,
//            action: { type: 'order', text, target } | { type: 'resume', task } }
// `id` is always the same for the same idea: that is how it is remembered that you gave it or did not want it.

import { t } from '../../public/i18n.js';

const DAY = 24 * 3600_000;
/** How long an idea stays away once you answered it: given (it may be needed again) or not wanted. */
export const REST = { given: 14 * DAY, dismissed: 90 * DAY };
const MAX = 60;

export class IdeaDesk {
  #sources = new Map();
  #seen = new Map(); // office → the last list: what an id means

  /**
   * @param memory  { get(office) → { [id]: { how, at } }, set(office, all) }: what you already answered
   * @param run     { order({ text, role, target, office }), resume(task) }: how each kind of action goes out ({ ok, said?, error? })
   */
  constructor({ memory, run, now = () => Date.now(), log = () => {} }) {
    Object.assign(this, { memory, run, now, log });
  }

  /** A source of ideas: (o: { office }) → ideas. The same id again replaces it; null takes it out. */
  use(id, source) { if (source) this.#sources.set(id, source); else this.#sources.delete(id); return this; }

  #answered(office) {
    const all = this.memory.get(office) || {}, now = this.now();
    return Object.fromEntries(Object.entries(all).filter(([, x]) => now - x.at < (REST[x.how] || 0)));
  }

  #all(office) {
    const gone = this.#answered(office), out = new Map();
    for (const [source, make] of this.#sources) {
      let list = [];
      // one source that fails never takes the others with it
      try { list = make({ office }) || []; } catch (err) { this.log(`ideas ${source}: ${err.message}`); }
      for (const x of list) {
        if (!x?.id || !x.title || !this.run[x.action?.type]) continue;
        const id = `${source}:${x.id}`.slice(0, 200);
        if (!gone[id] && !out.has(id)) out.set(id, { weight: 0, ...x, id, source });
      }
    }
    const list = [...out.values()].sort((a, b) => b.weight - a.weight).slice(0, MAX);
    this.#seen.set(office, new Map(list.map((x) => [x.id, x])));
    return list;
  }

  /** The ideas of an office, the most useful first; `role`, only someone's. */
  list({ office, role = null }) {
    return this.#all(office).filter((x) => !role || x.role === role).map(({ action, weight, ...x }) => x);
  }

  #find(office, id) { return this.#seen.get(office)?.get(id) || this.#all(office).find((x) => x.id === id) || null; }
  #remember(office, id, how) { this.memory.set(office, { ...this.#answered(office), [id]: { how, at: this.now() } }); }

  /** You give it: it goes to work now. `role`: who you gave it to, if it was not theirs. */
  async assign(office, id, { role = null } = {}) {
    const x = this.#find(office, id);
    if (!x) return { ok: false, status: 404, error: t('ideas.gone') };
    const out = await this.run[x.action.type]({ ...x.action, role: role || x.role, office });
    if (out?.ok) this.#remember(office, id, 'given');
    return out?.ok ? { ok: true, said: out.said || t('ideas.onIt') } : { ok: false, error: out?.error || '?' };
  }

  /** Not wanted: it does not come back for a long while. */
  dismiss(office, id) {
    if (!this.#find(office, id)) return { ok: false, status: 404, error: t('ideas.gone') };
    this.#remember(office, id, 'dismissed');
    return { ok: true };
  }
}
