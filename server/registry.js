// The agents the office can send a prompt to. The office is the frontend: each agent is a
// backend with its own "harness engineering" (Errementari, gentle-pi, commands, .devteam/
// pipelines…) and it is THAT harness that runs the pipeline.
//
// - Registered (⚙ › Repositories, the maintainer): a full path + the CLI that serves it (Claude
//   Code, OpenCode, Pi). Saved in the SQLite database (server/store.js).
// - Connected: any open agent session (Pi/OpenCode over WebSocket, Claude Code through its
//   hook), even if its path is not registered.
//
// For each one we detect what its harness brings (detectHarness) and where its pipeline starts.
// run() sends the prompt through that entry: to a session open in that path or to a new session.

import { EventEmitter } from 'node:events';
import path from 'node:path';
import { clip } from './roles.js';
import { detectHarness, invocation, HARNESSES, which } from '../integrations/common/devteam.mjs';
import { t as tr } from '../public/i18n.js';
import { MAIN_OFFICE } from './store.js';
import { profilesFor, profileModel } from '../public/models.js';
import { insideDir as inside } from './paths.js';

const DETECT_TTL = 4000;
const AGENT_NAME = { 'claude-code': 'Claude Code', opencode: 'OpenCode', pi: 'Pi', codex: 'Codex', antigravity: 'Antigravity' };

export class AgentRegistry extends EventEmitter {
  /**
   * @param getAgents () => the registered agents ([{ id, name, path, harness, office, bin?, args? }])
   * @param office    the offices (server/company.js)
   */
  constructor({ getAgents, hub, pipelines, office, prefs = () => ({}) }) {
    super();
    this.getAgents = getAgents;
    this.prefs = prefs;
    this.office = office;
    this.hub = hub;
    this.pipelines = pipelines;
    this.cache = new Map();
    hub.on('change', () => this.changed());
    pipelines.on('change', () => this.changed());
  }

  // the database may be closing (the office shuts down while the agents disconnect)
  #agents() { try { return this.getAgents(); } catch { return []; } }

  #detect(dir) {
    const hit = this.cache.get(dir);
    if (hit && Date.now() - hit.at < DETECT_TTL) return hit.info;
    let info;
    try { info = detectHarness(dir); } catch (err) { info = { dir, name: path.basename(dir), exists: false, harnesses: [], kinds: [], entries: [], roles: {}, error: err.message }; }
    this.cache.set(dir, { at: Date.now(), info });
    return info;
  }

  /** Open sessions: connected Pi/OpenCode and Claude Code sessions announced by their hook. */
  #sessions() {
    const live = this.hub.liveAgents().filter((c) => c.session).map((c) => ({ agent: c.agent, session: c.session, cwd: c.cwd, live: true }));
    // the Claude Code sessions you have open: they take it when free, or when their turn ends (server/reach.js)
    for (const s of this.hub.reach?.list() || []) if (!live.some((l) => l.session === s.session)) live.push({ agent: 'claude-code', session: s.session, cwd: s.cwd, live: true });
    const hooked = this.pipelines.hosts().filter((h) => !h.live && !live.some((l) => l.session === h.session)).map((h) => ({ agent: h.agent, session: h.session, cwd: h.cwd, live: false }));
    return [...live, ...hooked];
  }

  #sessionOffice(s) { return this.office?.officeOfSession?.(s.session) || this.office?.officeForPath?.(s.cwd) || MAIN_OFFICE; }

  /**
   * What the whiteboard dialog offers: each agent with its harness's entries.
   * @param office only that office's (without an office: all)
   */
  targets(office) {
    const sessions = this.#sessions();
    const used = new Set();
    const describe = ({ id, name, dir, harness, registered, own, office: where }) => {
      const info = this.#detect(dir);
      const mine = own.map((s) => ({ session: s.session, agent: s.agent, live: s.live, label: `${AGENT_NAME[s.agent] || s.agent} · ${tr(s.live ? 'targets.openSession' : 'targets.claudeTurn')}` }));
      const harnessOk = (e) => e.harnesses.includes(harness) || own.some((s) => e.harnesses.includes(s.agent));
      return {
        id, name, path: dir, harness, registered, exists: info.exists, office: where,
        available: !!which(harness === 'claude-code' && process.env.DEV_TEAM_OFFICE_CLAUDE_BIN || HARNESSES[harness]?.bin),
        kinds: info.kinds, roles: info.roles,
        entries: info.entries.filter(harnessOk).map((e) => ({ ...e, harnesses: undefined })),
        sessions: mine,
      };
    };
    const out = [];
    for (const a of this.#agents()) {
      const own = sessions.filter((s) => inside(s.cwd, a.path) && (s.agent === a.harness || !a.harness));
      own.forEach((s) => used.add(s.session));
      if (office && (a.office || MAIN_OFFICE) !== office) continue;
      out.push({ ...describe({ id: a.id, name: a.name, dir: a.path, harness: a.harness, registered: true, own, office: a.office || MAIN_OFFICE }), bin: a.bin || null, args: a.args || null, instructions: a.instructions || '', ownKind: a.kind || null });
    }
    // sessions open outside the registered paths: they can be sent a prompt too
    for (const s of sessions) {
      if (used.has(s.session) || !s.cwd) continue;
      const where = this.#sessionOffice(s);
      if (office && where !== office) continue;
      out.push(describe({ id: `session:${s.session}`, name: path.basename(s.cwd), dir: s.cwd, harness: s.agent, registered: false, own: [s], office: where }));
    }
    return out;
  }

  target(id) { return this.targets().find((t) => t.id === id) || null; }

  /**
   * Sends a prompt to an agent through an entry of its harness.
   * msg: { target, entry, text, session?: id | null (null = new session), from }
   */
  /**
   * The model profile for a brief: the one chosen (`profile`), otherwise the active one; 'none', or a
   * profile not made for that agent: the agent's own model (null).
   */
  profileFor(profile, harness) {
    const models = this.prefs()?.models;
    const id = profile === undefined || profile === null || profile === '' ? models?.active : profile;
    if (!id || id === 'none') return null;
    return profilesFor(models, harness).find(([pid]) => pid === id)?.[1] || null;
  }

  /**
   * `agent` / `model`: who you picked to run it (an installed agent CLI: claude-code, pi, opencode, codex) and with
   * which model, instead of the project's own agent. Another agent than the open session's starts a new session
   * in the project's folder; the same one with a model of its own too (an open session keeps its model). `bin`: the
   * picked agent's executable, as the office found it (server/launchers.js).
   */
  run({ target, entry = 'prompt', text, session, from, profile, title: label, reads, level, agent: pick = null, model: pickModel = null, effort: pickEffort = null, bin: pickBin = null, background = false } = {}) {
    text = String(text ?? '').trim();
    if (!text) return { ok: false, error: tr('err.promptEmpty') };
    const t = this.targets().find((x) => x.id === target);
    if (!t) return { ok: false, error: tr('err.targetUnknown') };
    const e = t.entries.find((x) => x.id === entry);
    if (!e) return { ok: false, error: tr('err.noEntry', { name: t.name, entry }) };
    const own = session === null ? null : t.sessions.find((x) => x.session === session) || (session === undefined ? t.sessions.find((x) => x.live) : null);
    if (session && !own) return { ok: false, error: tr('err.sessionGone') };
    // the agent you picked: its open session there only if it is that agent and no model of yours was asked for
    const s = (pick && (!own || own.agent !== pick || pickModel)) || (own && pickEffort) ? null : own;
    if (s) this.office?.setAgentRoles(s.session, t.roles); // which subagent of the harness is which character

    // .devteam/ pipeline: an open session runs it, inside itself
    if (e.devteam) {
      if (!s) return { ok: false, error: tr('err.needsSession', { label: e.label, agent: AGENT_NAME[t.harness] || t.harness, path: t.path }) };
      const prof = this.profileFor(profile, s.agent);
      return this.pipelines.start({ session: s.session, agent: s.agent, pipeline: e.devteam, task: text, from, models: prof?.roles || null, meta: { agentId: t.registered ? t.id : null, entry: e.id } });
    }
    const inv = invocation(e, text);
    const title = clip(label || `${e.id === 'prompt' ? '' : `${e.label}: `}${text}`, 300);
    const meta = { agentId: t.registered ? t.id : null, entry: e.id };
    if (s) return this.hub.submit({ text: inv.text, title, agent: s.agent, session: s.session, command: inv.command, args: inv.args, from, meta, office: t.office, reads, level });
    if (pick && pick !== t.harness) {
      // another agent than the project's: a new session of it in the project's folder (its own command, not the project's)
      if (!t.exists) return { ok: false, error: tr('err.noPath', { path: t.path }) };
      return this.hub.submit({ text, title, agent: pick, mode: 'launch', cwd: t.path, launch: pickBin ? { bin: pickBin } : undefined, model: pickModel || null, effort: pickEffort || null, from, meta: { ...meta, picked: pick }, office: t.office, reads, level, background });
    }
    if (!t.registered) return { ok: false, error: tr('err.sessionGone') };
    if (!t.exists) return { ok: false, error: tr('err.noPath', { path: t.path }) };
    const a = this.#agents().find((x) => x.id === t.id);
    // a new session starts with the profile's model (an open one keeps its own)
    const model = pickModel || profileModel(this.profileFor(profile, t.harness), 'default');
    return this.hub.submit({ text: inv.text, title, agent: t.harness, mode: 'launch', cwd: t.path, command: inv.command, args: inv.args, launch: { bin: a?.bin, args: a?.args }, model, effort: pickEffort || null, from, meta, office: t.office, reads, level, background });
  }

  /** Forgets what was detected in a folder (what it brings changed: its team, its commands). */
  forget(dir) { this.cache.delete(dir); }

  // several changes in a row (a session that registers moves tasks and pipelines) → a single notice
  changed() {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => { this.pending = false; this.emit('change', this.targets()); });
  }
}
