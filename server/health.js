// Whether an agent can work at all, before a task is sent to it: signed in on this machine, with credit. What the
// office knows comes from two places, and none of them spends anything:
//   - how that agent's last tasks ended (server/humanize.js, failureCause): signed out or out of credit is a warning
//     until one ends well, or for a few hours;
//   - its own CLI, when it can say it without a model: `claude auth status`. A sure "no" refuses the task with the
//     reason, instead of losing it a second later.
// Only the real office asks the CLIs (server/index.js, bin/dev-team-office.js); the tests give their own `probe`.

import { execFile, execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { t } from '../public/i18n.js';
import { HARNESSES, which } from '../integrations/common/devteam.mjs';

// how long a "signed in" is trusted, and a warning kept with nothing newer to say
const FRESH_MS = 10 * 60_000;
const WARNING_MS = 6 * 3600_000;
const LABEL = { 'claude-code': 'Claude Code', opencode: 'OpenCode', pi: 'Pi', codex: 'Codex', antigravity: 'Antigravity' };
// the CLIs that say whether they are signed in without spending anything
const ASK = { 'claude-code': ['auth', 'status'] };

const exeOf = (agent, bin) => bin || (agent === 'claude-code' && process.env.DEV_TEAM_OFFICE_CLAUDE_BIN) || which(HARNESSES[agent]?.bin);
const readIn = (out) => { try { const j = JSON.parse(out); return typeof j.loggedIn === 'boolean' ? j.loggedIn : null; } catch { return null; } };
/** Asks an agent's CLI if it is signed in: true, false, or null (it cannot tell). It exits with an error when it is not. */
export function askSignedIn(agent, bin) {
  const args = ASK[agent], exe = args && exeOf(agent, bin);
  if (!args || !exe) return null;
  try { return readIn(execFileSync(exe, args, { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] })); } catch (err) { return readIn(err.stdout); }
}
/** The same, without stopping the office while it answers. */
function lookSignedIn(agent, bin) {
  const args = ASK[agent], exe = args && exeOf(agent, bin);
  if (!args || !exe) return Promise.resolve(null);
  return new Promise((done) => execFile(exe, args, { encoding: 'utf8', timeout: 8000 }, (err, stdout) => done(readIn(stdout))));
}

export class AgentHealth extends EventEmitter {
  /**
   * @param probe  (agent, bin) => true | false | null: is it signed in? (null: nobody is asked)
   * @param look   the same as a promise, for the looks between tasks
   */
  constructor({ probe = null, look = null, now = () => Date.now() } = {}) {
    super();
    Object.assign(this, { probe, look, now });
    this.signed = new Map(); // agent → { in, at }
    this.last = new Map(); // agent → { cause, at }: how its last task failed, if that was not the work's fault
  }

  /** The one the real office uses. */
  static real() { return new AgentHealth({ probe: askSignedIn, look: lookSignedIn }); }

  /** A task of this agent ended: well, or for a cause. */
  ended(agent, status, cause, at = this.now()) {
    if (status === 'done') { this.last.delete(agent); if (this.signed.get(agent)?.in === false) this.signed.delete(agent); return; }
    if (status !== 'failed' || !['signin', 'credit'].includes(cause)) return;
    this.last.set(agent, { cause, at });
    if (cause === 'signin') this.signed.delete(agent); // what was known is not true any more
  }

  /** Looks again, without waiting (at the start, and now and then): the warning is there before you send anything. */
  async refresh(agents) {
    if (!this.look) return;
    for (const [agent, bin] of agents) {
      const is = await this.look(agent, bin);
      if (is === null) continue;
      const before = this.warning(agent);
      this.#knows(agent, is);
      if (this.warning(agent) !== before) this.emit('change');
    }
  }
  #knows(agent, is) {
    this.signed.set(agent, { in: is, at: this.now() });
    if (is && this.last.get(agent)?.cause === 'signin') this.last.delete(agent);
  }

  /** Why this agent cannot take a task right now, for sure; '' when it can, or nobody knows. */
  refusal(agent, bin) {
    if (!this.probe) return '';
    const known = this.signed.get(agent);
    if (known?.in && this.now() - known.at < FRESH_MS) return '';
    // a "no" is always asked again: you may have just signed in
    const is = this.probe(agent, bin);
    if (is !== null) this.#knows(agent, is);
    return is === false ? this.warning(agent) : '';
  }

  /** What to know before sending it something, in words; '' when there is nothing to say. */
  warning(agent) {
    const label = LABEL[agent] || agent;
    if (this.signed.get(agent)?.in === false) return t('health.signin', { agent: label });
    const l = this.last.get(agent);
    if (!l || this.now() - l.at > WARNING_MS) return '';
    return t(l.cause === 'signin' ? 'health.signin' : 'health.credit', { agent: label });
  }

  /** Every warning there is: [{ agent, text }]. */
  warnings() {
    return [...new Set([...this.signed.keys(), ...this.last.keys()])].map((agent) => ({ agent, text: this.warning(agent) })).filter((x) => x.text);
  }
}
