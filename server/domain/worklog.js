// What you worked on in your organizations' projects, for whoever may see it there (server/domain/orgs.js, `sightOf`): the last
// days, a line for each thing you asked your agents. Only those projects are ever written down, and only while they are an
// organization's: what you did before is not told, and taking a project out takes its lines away.
//
//   a line  { id, project, what, from, at }

import { createHash } from 'node:crypto';
import { memoryRepository } from './repository.js';

export const LOG = Object.freeze({ days: 14, lines: 500 });
const DAY = 24 * 3600_000;

export class WorkLog {
  /** @param shared  () => the ids of the projects that are of an organization */
  constructor({ repo = memoryRepository(), shared = () => [], now = Date.now } = {}) { Object.assign(this, { repo, shared, now }); }

  /** What is being done now: [{ project, session, what, at, now }] (server/orders.js). What had already ended when it was shared is not told. */
  note(doing) {
    const mine = new Set(this.shared());
    for (const x of doing) {
      if (!x.now || !mine.has(x.project) || !x.what) continue;
      const id = createHash('sha256').update(JSON.stringify([x.project, x.session, x.what])).digest('hex').slice(0, 24), old = this.repo.get(id);
      if (!old || x.at - old.at > 60_000) this.repo.save({ id, project: x.project, what: x.what, from: old?.from ?? x.at, at: x.at });
    }
    this.#tidy(mine);
  }
  #tidy(mine) {
    const rows = this.repo.all().sort((a, b) => b.at - a.at);
    rows.forEach((r, i) => { if (i >= LOG.lines || r.at < this.now() - LOG.days * DAY || !mine.has(r.project)) this.repo.remove(r.id); });
  }
  /** The lines of some projects, the last first. */
  of(projects) { this.#tidy(new Set(this.shared())); return this.repo.all().filter((r) => projects.includes(r.project)).sort((a, b) => b.at - a.at); }
}
