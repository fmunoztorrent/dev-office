// The work log: the office keeps one conclusion per finished task or pipeline run, not every
// instruction. What was asked, how it ended and what was learned is what the knowledge loop
// (server/curation.js) reads to propose knowledge and guidelines. The raw event log stays for the
// standup and the narrator; the conclusion is the digested version.

import { EventEmitter } from 'node:events';
import { clip } from './roles.js';
import { suggestLearnings } from './retro.js';

const TERMINAL = new Set(['done', 'failed', 'cancelled']);

/**
 * The learnings of a finished piece of work (server/retro.js): lines of its output that tell
 * something learned or decided, plus why it failed.
 */
export const learningsOf = ({ status, detail = '', output = [] }) => suggestLearnings({ status, detail, output });

/**
 * Records the conclusions of the office's tasks and pipeline runs into the database (the `work_log`
 * table). TaskHub and PipelineHub call `record` when a piece of work reaches a terminal status, once.
 */
export class ConclusionLog extends EventEmitter {
  /**
   * @param store the database (server/store.js): saveWorkLog / listWorkLog
   */
  constructor({ store }) {
    super();
    this.store = store;
    this.seq = 0;
  }

  /**
   * One finished piece of work: { office, project, agent, task, status, detail, output, source, cause }
   * (`cause`: why it failed, server/humanize.js).
   * Returns the id, or null when it is not a terminal status or there is nothing to say.
   */
  record({ office, project = null, agent = '', task = '', status, detail = '', output = [], source = 'task', cause = '' } = {}) {
    if (!TERMINAL.has(status)) return null;
    const text = String(task ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    if (!text) return null;
    const learnings = learningsOf({ status, detail: clip(detail, 200), output });
    const id = `w${Date.now().toString(36)}${(++this.seq).toString(36)}`;
    const out = this.store.saveWorkLog({ id, office, project, agent, task: text, status, detail, learnings, source, cause });
    if (out.ok) this.emit('recorded', id);
    return out.ok ? id : null;
  }
}
