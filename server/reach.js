// The Claude Code sessions you have open, and how something you send reaches them. Claude Code has no channel of
// its own to receive a prompt, so its hook gives it two (integrations/claude-code/hook.mjs):
//   - at the end of a turn (Stop), it takes what is queued for it;
//   - while it is free, a hook of its own waits here in the background (a long poll): what arrives wakes the session.
// This desk knows which sessions are open, whether each one is working, and who is waiting. A session you have open
// can work whatever the terminal's `claude` says about being signed in (the desktop app signs in on its own).

import { insideDir } from './paths.js';

const HOLD_MS = 50_000; // how long a wait is held before it asks again
const GRACE_MS = 15_000; // between two waits it is still there
const BUSY_MS = 30 * 60_000; // a turn that says nothing for this long is not one any more
const WORKING = new Set(['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure']);

export class ClaudeReach {
  /** @param take  (session) => what is for that session right now ({ id, text }), or null */
  constructor({ take = () => null, holdMs = HOLD_MS, now = () => Date.now() } = {}) {
    Object.assign(this, { take, holdMs, now });
    this.sessions = new Map(); // session → { cwd, busy, at (its last event), waited (its last wait), reply }
  }

  #of(session) {
    let s = this.sessions.get(session);
    if (!s) this.sessions.set(session, s = { cwd: '', busy: false, at: 0, waited: 0, reply: null });
    return s;
  }
  #answer(s, out) {
    const { reply } = s;
    s.reply = null;
    if (reply) { clearTimeout(reply.timer); s.waited = this.now(); reply.resolve(out); }
  }

  /** A hook event of a session: is it working, free, or gone? (a subagent's events are not its turn) */
  onEvent({ session_id: session, hook_event_name: event, cwd, agent_id: sub } = {}) {
    if (!session || sub) return;
    if (event === 'SessionEnd') { const s = this.sessions.get(session); if (s) { this.#answer(s, { stop: true }); this.sessions.delete(session); } return; }
    if (!WORKING.has(event) && event !== 'Stop') return;
    const s = this.#of(session);
    if (cwd) s.cwd = cwd;
    s.at = this.now();
    s.busy = event !== 'Stop';
    if (s.busy) this.#answer(s, { stop: true }); // you are using it: it takes what is queued at its Stop
  }
  /** Its Stop took something: it goes on working. */
  took(session) { const s = this.#of(session); s.busy = true; s.at = this.now(); }

  /**
   * The background hook of a free session asks for work. Resolves with { task }, { again: true } (nothing yet) or
   * { stop: true } (another wait replaced it, or the session is working). `gone` is called with what forgets it.
   */
  wait(session, cwd, gone = () => {}) {
    const s = this.#of(session);
    if (cwd) s.cwd = cwd;
    this.#answer(s, { stop: true });
    return new Promise((resolve) => {
      const reply = { resolve, timer: setTimeout(() => { if (s.reply === reply) this.#answer(s, { again: true }); }, this.holdMs) };
      reply.timer.unref?.();
      s.reply = reply;
      s.waited = this.now();
      gone(() => { if (s.reply === reply) { clearTimeout(reply.timer); s.reply = null; } });
      this.flush(session);
    });
  }

  /** Something may be queued: whoever is free and waiting takes it now. */
  flush(session) {
    for (const [id, s] of session ? [[session, this.sessions.get(session)]] : this.sessions) {
      if (!s?.reply || s.busy) continue;
      const task = this.take(id);
      if (!task) continue;
      s.busy = true;
      s.at = this.now();
      this.#answer(s, { task });
    }
  }

  #isOpen(s) { return !!s && (!!s.reply || (s.busy ? this.now() - s.at < BUSY_MS : s.waited > 0 && this.now() - s.waited < GRACE_MS)); }
  /** Can this session take something, now or when its turn ends? */
  has(session) { return this.#isOpen(this.sessions.get(session)); }
  /** The open sessions, the latest used first: [{ session, cwd, busy }]. */
  list() {
    return [...this.sessions].filter(([, s]) => s.cwd && this.#isOpen(s)).sort((a, b) => b[1].at - a[1].at).map(([session, s]) => ({ session, cwd: s.cwd, busy: s.busy }));
  }
  /** The open session of a folder, or null: a free one first. */
  openIn(dir) {
    const here = this.list().filter((s) => insideDir(s.cwd, dir));
    return here.find((s) => !s.busy) || here[0] || null;
  }

  close() { for (const s of this.sessions.values()) this.#answer(s, { again: true }); }
}
