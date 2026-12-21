// Tasks the user sends from the office to a coding agent. The office is the frontend: it delivers
// the task and shows its state; the agent does the work.
//
// - To an open session: Pi and OpenCode connect to the office (WebSocket, `register`) and
//   receive the task instantly. Claude Code has no such channel: the task is queued and its
//   `Stop` hook delivers it when Claude ends the current turn.
// - A new session of a registered agent (⚙ › Repositories, with its path): inside herdr, the office
//   opens the agent in a new pane (interactive, in sight) and sends it the prompt; outside herdr,
//   it opens its CLI in the background in that path (`claude -p`, `opencode run`, `pi -p`) with the
//   prompt or the command that starts its harness's pipeline. It orchestrates nothing: the harness
//   runs the pipeline; the office draws what its hooks or plugins report.
//
// Each task belongs to an office (the registered agent's, or the one of the session that receives it).

import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clip } from './roles.js';
import { sanitizeProject } from './pipeline.js';
import { agentCommand, officeSettings, modelArgs, effortArgs, EFFORTS, HARNESSES, which, e2eEnv, resumeArgs, piAgentDir } from '../integrations/common/devteam.mjs';
import { guideFor, guideText, autonomyOf, GUIDE_MARK } from './guides.js';
import { flowLines, levelOf, isLevel } from '../public/flow.js';
import { contextBlock } from './rag.js';
import { t as tr } from '../public/i18n.js';
import { MAIN_OFFICE } from './store.js';
import { claudeCompactEnv } from './compact.js';
import { agentFailure } from './humanize.js';

// The end of what a session printed that says why it failed (not a warning of one of its extensions).
const lastWords = (output) => { const why = agentFailure(output.slice(-20).join('\n')); return why ? `: ${clip(why, 200)}` : ''; };

export const AGENT_LABEL = { 'claude-code': 'Claude Code', opencode: 'OpenCode', pi: 'Pi', codex: 'Codex', antigravity: 'Antigravity' };
/**
 * The environment of an agent the office launches: its own, plus the Node the office runs with on the
 * PATH (a CLI written in Node, like pi, starts even if the office was opened without Node on the PATH),
 * and the office's Playwright reporter ($PW_TEST_REPORTER), so its end-to-end tests show live.
 */
/**
 * What an agent's CLI prints about itself, not about the work: Claude Code's notice that it ignores a folder's
 * permissions until you trust it interactively. It is not the agent's answer, so it stays out of the task's output
 * (and out of the work it becomes).
 */
export const CLI_NOISE = /^Ignoring \d+ permissions\.allow entries? from /;

// Pi marks its own session in the environment, and may leave the provider key of that session in it: a child
// agent must not inherit either (a stale key would override the login the user renewed later).
const PI_SESSION_ENV = ['PI_CODING_AGENT', 'PI_SESSION_ID', 'PI_SESSION_FILE', 'PI_PROVIDER', 'PI_MODEL', 'PI_REASONING_LEVEL'];
const PI_PROVIDER_KEYS = {
  'opencode-go': ['OPENCODE_API_KEY'], opencode: ['OPENCODE_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_OAUTH_TOKEN'],
  openai: ['OPENAI_API_KEY'], google: ['GEMINI_API_KEY'], openrouter: ['OPENROUTER_API_KEY'], deepseek: ['DEEPSEEK_API_KEY'],
};

/** What a child agent must not inherit: Pi's session markers, and (a Pi agent with its own login) its provider key. */
export function piScrubKeys({ agent = null, model = null } = {}) {
  const provider = String(model || process.env.PI_PROVIDER || '').split('/')[0].toLowerCase();
  const keys = [...PI_SESSION_ENV];
  if (agent === 'pi' && fs.existsSync(path.join(piAgentDir(), 'auth.json'))) keys.push(...(PI_PROVIDER_KEYS[provider] || []));
  return keys;
}

/** Removes the parent Pi session's markers (and, for a Pi agent with its own login, its provider key env). */
export function scrubPiEnv(env, { agent = null, model = null, blank = false } = {}) {
  for (const k of piScrubKeys({ agent, model })) { if (blank) env[k] = ''; else delete env[k]; }
  return env;
}

export function childEnv(extra = {}, opts = {}) {
  // its Playwright runs tell the office what they do (the e2e screen: server/e2e.js)
  const env = { ...process.env, ...e2eEnv(), ...extra };
  // the "Pi session with an owner" mark: if the office was opened from a Pi, what it launches is not its subagent
  scrubPiEnv(env, opts);
  const dir = path.dirname(process.execPath);
  const parts = (env.PATH || '').split(path.delimiter).filter(Boolean);
  if (!parts.includes(dir)) env.PATH = [...parts, dir].join(path.delimiter);
  return env;
}

const HARNESS_IDS = ['claude-code', 'opencode', 'pi', 'codex', 'antigravity'];
const TASKS_MAX = 50;
const TEXT_MAX = 4000;
const OUTPUT_LINES = 40;
// how long after herdr saw a pane idle the session's own end may still turn its task into failed
// (Pi retries a model error with backoff before giving up)
const PANE_VERDICT_MS = 120_000;
// how long a done task's pane stays before the office closes it
const PANE_CLOSE_MS = 5_000;

// A brief starts with its scope: the agent works only inside its project's folder, and only on what
// is asked (the stay-focused skill). The 📁 line is the office's: it is taken out of the board's title.
export const SCOPE_MARK = '📁 ';
export const scoped = (text, dir, guide = '', reads = []) => {
  // (reads: the folders it may read without changing anything: what its artifact uses, server/systems.js)
  const home = (p) => String(p).replace(os.homedir(), '~');
  const scope = dir ? `${SCOPE_MARK}${reads.length ? tr('task.scopeReads', { dir: home(dir), reads: reads.map(home).join(', ') }) : tr('task.scope', { dir: home(dir) })}` : '';
  // then, the instructions of its department, its systems and its project (server/guides.js)
  const head = [scope, guide].filter(Boolean).join('\n');
  return head ? `${head}\n\n${text}` : text;
};
/** OpenCode also gets the rule for real: reading or changing files outside the folder is denied. */
/** The agent's arguments plus the profile's model (unless the registered agent already sets one). */
const withModel = (agent, args, model) => (model && !args.some((a) => a === '--model' || a === '-m') ? [...args, ...modelArgs(agent, model)] : args);
const withEffort = (agent, args, effort) => {
  const extra = effortArgs(agent, effort);
  const flag = extra[0] === '-c' ? '-c' : extra[0];
  return (extra.length && !args.some((a) => a === flag) ? [...args, ...extra] : args);
};

export function fenced(agent, env = {}) {
  if (agent !== 'opencode') return env;
  let cfg = {};
  try { cfg = JSON.parse(env.OPENCODE_CONFIG_CONTENT || '{}') || {}; } catch { cfg = {}; }
  const permission = cfg.permission && typeof cfg.permission === 'object' ? cfg.permission : cfg.permission ? { '*': cfg.permission } : {};
  return { ...env, OPENCODE_CONFIG_CONTENT: JSON.stringify({ ...cfg, permission: { ...permission, external_directory: 'deny' } }) };
}

export class TaskHub extends EventEmitter {
  /**
   * @param company  the offices (server/company.js): where each event goes
   * @param store    the database (server/store.js): each task stays in the prompt history
   * @param herdr    server/herdr.js: inside herdr, new sessions open in a pane
   * @param prefs    () => the settings (herdr.launch, herdr.direction)
   */
  constructor(company, { cwd = process.cwd(), officeUrl, store, herdr = null, prefs = () => ({}), socket = null, conclusions = null, onTask = null, paneCloseMs = PANE_CLOSE_MS } = {}) {
    super();
    this.office = company;
    this.store = store;
    this.herdr = herdr;
    this.paneCloseMs = paneCloseMs;
    this.prefs = prefs;
    this.socket = socket;
    this.conclusions = conclusions; // server/conclusions.js: one entry per finished task
    this.onTask = onTask; // server/prompt-ledger.js: every tracked task change (session, status, result)
    this.boot = Date.now().toString(36); // task ids restart with the office; in the database they do not
    this.officeUrl = officeUrl;
    this.defaultCwd = cwd;
    this.conns = new Map(); // agents connected over WebSocket
    this.tasks = new Map();
    this.children = new Map(); // sessions launched by the office, by task id
    this.seq = 0;
  }

  // ---------------------------------------------------------------- agentes conectados

  /**
   * A plugin/extension introduces itself (and does it again when it changes session).
   * info: { agent, session, cwd, pid, can: ['task','pipeline'], project: { dir, name, pipelines } }
   */
  register(conn, info = {}) {
    const agent = String(info.agent || 'agente').slice(0, 30);
    let c = this.conns.get(conn.id);
    if (!c) {
      c = { id: conn.id, agent, sessions: new Set(), session: null, cwd: '', pid: null, can: [], project: null, connectedAt: Date.now(), send: conn.send };
      this.conns.set(conn.id, c);
    }
    c.agent = agent;
    c.cwd = clip(info.cwd || c.cwd, 300);
    c.pid = Number(info.pid) || c.pid;
    if (Array.isArray(info.can)) c.can = info.can.filter((x) => typeof x === 'string').slice(0, 10);
    if (info.project) c.project = sanitizeProject(info.project, c.cwd);
    if (info.session) { c.session = clip(info.session, 100); c.sessions.add(c.session); }
    // its office: the one it states (the office passes it when opening it), its session's or its path's
    if (c.session && !this.office.officeOfSession?.(c.session)) {
      this.office.bindSession?.(c.session, (info.office && this.office.has?.(info.office) && info.office) || this.office.officeForPath?.(c.cwd) || MAIN_OFFICE);
    }
    this.#changed();
    return { ok: true, id: c.id };
  }

  unregister(connId) {
    if (!this.conns.delete(connId)) return;
    for (const t of this.tasks.values()) if (t.connId === connId && ['sent', 'running'].includes(t.status) && t.mode === 'session') this.#set(t, 'failed', tr('task.disconnected'));
    this.#changed();
  }

  liveAgents() { return [...this.conns.values()]; }

  /** Sends a message to a connected agent's session. false if it is not connected. */
  sendToSession(session, msg) {
    const c = [...this.conns.values()].find((x) => x.sessions.has(session));
    if (!c) return false;
    c.send(msg);
    return true;
  }

  #connFor(task) {
    const live = [...this.conns.values()].filter((c) => c.agent === task.agent);
    if (task.session) return live.find((c) => c.sessions.has(task.session)) || null;
    return live.sort((a, b) => b.connectedAt - a.connectedAt)[0] || null;
  }

  /**
   * A brief as its agent gets it: the 📁 scope (scope: false, without it) and the instructions of
   * the project in `dir` and of its department, on top of the text.
   */
  brief(text, dir, { office = null, scope = true, autonomous = true, reads = [], level = null, flow = true } = {}) {
    // autonomous: it works to the end on its own, and asks only what only you can answer (a pipeline
    // already is: its stages and gates say how far it goes)
    const g = guideFor(this.store, dir, office);
    const auto = autonomous && autonomyOf(this.store, g.office).autonomous ? `${GUIDE_MARK}${tr('guide.autonomous')}` : '';
    // and what the archive knows about it (the glossary terms it mentions, the most relevant chunks)
    const archive = this.store?.listKnowledge ? contextBlock(this.store, text, { office: g.department?.id || office, project: g.project?.path || dir || null }) : '';
    // the development flow of its level (flow.js): the one you chose, or the one its words suggest
    const steps = flow ? flowLines(isLevel(level) ? level : levelOf(text).level).join('\n') : '';
    // the data sources plugged into the switch that its agent may read (MCP read_source)
    const plugged = this.sources?.briefBlock?.(g.department?.id || office) || '';
    return scoped(text, scope ? dir : null, [auto, steps, guideText(g), archive, plugged].filter(Boolean).join('\n'), reads);
  }

  // ---------------------------------------------------------------- tareas

  /**
   * @param title   short text for the office (the board); by default, the text itself
   * @param command, args  if the task is a harness command (`/task …`): the agent runs it
   *                as a command (OpenCode) or expands it (Pi, Claude); `text` is "/command args"
   * @param launch  { bin, args } of the registered agent, for a new session (mode: 'launch')
   * @param meta    { agentId, entry } for the history: which registered agent and through which entry
   * @param reads   folders it may read without changing them (the artifacts its artifact uses)
   */
  submit({ text, title, agent, session, mode, cwd, from, command, args, launch, meta, office, model, effort, reads, level, resume, raw, background = false } = {}) {
    text = String(text ?? '').trim();
    if (!text) return { ok: false, error: tr('err.taskEmpty') };
    if (text.length > TEXT_MAX) return { ok: false, error: tr('err.taskTooLong', { n: TEXT_MAX }) };
    session = session ? clip(session, 100) : null;
    agent = agent || (session && this.office.sessionSource(session)) || null;
    if (agent === 'claude') agent = 'claude-code';
    if (!agent) return { ok: false, error: tr('err.taskNoAgent') };

    const task = {
      id: `t${++this.seq}`, text, title: clip(title || text, 300), agent, session, mode: mode === 'launch' ? 'launch' : 'session',
      command: command ? clip(command, 60) : null, args: command ? String(args ?? '').slice(0, TEXT_MAX) : null,
      cwd: null, status: 'new', detail: '', output: [], from: clip(from || tr('events.office'), 30), createdAt: Date.now(), updatedAt: Date.now(),
      agentId: meta?.agentId || null, entry: meta?.entry || null,
      office: office || (session && this.office.officeOfSession?.(session)) || MAIN_OFFICE, pane: null,
      reads: (Array.isArray(reads) ? reads : []).map((x) => clip(String(x), 300)).slice(0, 10),
      level: isLevel(level) ? level : null, // the flow's level you chose (null: the one its words suggest)
    };

    if (task.mode === 'launch') {
      if (!HARNESS_IDS.includes(agent)) return { ok: false, error: tr('err.cantLaunch', { agent }) };
      task.cwd = path.resolve(String(cwd || this.defaultCwd).replace(/^~(?=$|\/)/, os.homedir()));
      if (!fs.statSync(task.cwd, { throwIfNoEntry: false })?.isDirectory()) return { ok: false, error: tr('err.noDir', { dir: task.cwd }) };
      // the agent works in its project's folder, and only on what is asked (a harness command goes as is)
      // a prompt you type straight to an agent (raw) goes as you wrote it; a brief carries its scope and flow
      task.prompt = task.command || raw ? text : this.brief(text, task.cwd, { office: task.office, reads: task.reads, level: task.level });
      task.resume = resume ? clip(String(resume), 200) : null; // the session it continues (its context), if any
      task.model = model ? clip(model, 80) : null; // the model profile's (null: the agent's own)
      task.effort = EFFORTS.includes(String(effort || '').toLowerCase()) ? String(effort).toLowerCase() : null; // its reasoning effort (null: the agent's own)
      // what the tools you set up for that folder need (server/plugins.js, allowsFor)
      task.allow = this.allowsFor?.(task.cwd, agent) || [];
      const cmd = agentCommand(agent, { text: task.prompt, command: task.command, args: task.args, model: task.model, effort: task.effort, reads: task.reads, cwd: task.cwd, allow: task.allow, resume: task.resume }, launch || {});
      if (cmd.error) return { ok: false, error: cmd.code === 'missing' ? tr('err.notInstalled', { bin: cmd.bin }) : tr('err.cantLaunch', { agent }) };
      this.#add(task);
      this.#dispatchEvent(task);
      // Antigravity: always in the background (its pane launch is not mapped yet: HARNESSES.antigravity)
      if (this.inPanes && !HARNESSES[agent]?.background && !background) this.#launchInPane(task, launch || {});
      else this.#launch(task, cmd);
      return { ok: true, task: this.#public(task) };
    }

    const conn = this.#connFor(task);
    if (!conn && agent !== 'claude-code') {
      return { ok: false, error: tr('err.noSession', { agent: AGENT_LABEL[agent] || agent }) };
    }
    if (!conn && !session) return { ok: false, error: tr('err.pickClaude') };
    this.#add(task);
    this.#dispatchEvent(task);
    if (conn) this.#deliver(task, conn);
    else this.#set(task, 'queued', tr('task.queuedClaude'));
    return { ok: true, task: this.#public(task) };
  }

  /** Do new sessions open in herdr panes? (inside herdr, unless it is turned off in ⚙) */
  get inPanes() { return !!this.herdr?.available && this.prefs()?.herdr?.launch !== false; }

  // Inside herdr: the agent opens in a new, interactive pane and gets the task as its prompt.
  // From there it orchestrates its own work (and may open more panes); the task ends when its turn ends.
  async #launchInPane(task, { bin, args }) {
    const label = AGENT_LABEL[task.agent] || task.agent;
    const env = { DEV_TEAM_OFFICE_URL: this.officeUrl, DEV_TEAM_OFFICE_OFFICE: task.office, ...(this.socket ? { DEV_TEAM_OFFICE_SOCKET: this.socket } : {}) };
    // the Pi extension adopts this session id: so the task knows which session is doing it
    if (task.agent === 'pi') { env.DEV_TEAM_OFFICE_SESSION = `pi-${task.id}`; task.session = env.DEV_TEAM_OFFICE_SESSION; }
    // a Claude Code compacts by itself at your threshold (server/compact.js)
    if (task.agent === 'claude-code') Object.assign(env, claudeCompactEnv(this.prefs()));
    // a pane inherits herdr's environment: blank out a stale parent Pi session/key rather than leaving it set.
    // The pane's shell may re-export them from the user's dotfiles, so herdr also un-sets them in the pane (and
    // a custom executable gets `env -u` before it, which the shell cannot override).
    const scrub = piScrubKeys({ agent: task.agent, model: task.model });
    scrubPiEnv(env, { agent: task.agent, model: task.model, blank: true });
    this.#set(task, 'running', tr('task.inPane', { agent: label, pane: '…' }));
    try {
      const prefs = this.prefs() || {};
      const { pane } = await this.herdr.launchAgent({
        harness: task.agent, cwd: task.cwd, prompt: task.prompt || task.text, bin, args: [...resumeArgs(task.agent, task.resume), ...withEffort(task.agent, withModel(task.agent, Array.isArray(args) ? args : [], task.model), task.effort), ...(task.agent === 'pi' && !(Array.isArray(args) ? args : []).some((a) => a === '--approve' || a === '--no-approve') ? ['--approve'] : []), ...officeSettings(task.agent, task.reads, undefined, task.allow)], env: fenced(task.agent, env), scrub,
        direction: prefs.herdr?.direction, office: task.office, officeName: this.officeName?.(task.office) || '',
        role: 'manager', title: task.title, taskId: task.id, label: `${label} · ${path.basename(task.cwd)}`,
      });
      task.pane = pane;
      this.office.bindPane?.(pane, task.office);
      if (task.session) this.office.bindSession?.(task.session, task.office);
      this.#set(task, 'running', tr('task.inPane', { agent: label, pane }));
    } catch (err) {
      const pane = err.pane || task.pane;
      if (err.code && pane) {
        // S3: the retry did not start the turn either → the task fails with the pane and the code.
        task.pane = pane;
        const detail = tr('task.paneNoTurn', { pane, code: err.code });
        this.#set(task, 'failed', detail);
        this.#releasePaneRole(pane, task.office, err.code);
      } else {
        this.#set(task, 'failed', tr('err.herdrFailed', { error: err.message }));
      }
    }
  }

  /** S4: when a pane task fails, the role herdr tracks for that pane goes back to idle. */
  #releasePaneRole(pane, office, code) {
    const role = this.herdr?.tracked?.get(pane)?.role || 'manager';
    this.office.ingest('generic', { session: 'office', office, kind: 'turn_end', role, text: tr('task.paneNoTurn', { pane, code }) });
  }

  /** A pane's agent ended its turn (herdr sees it idle or done): its task is done. */
  paneSettled(pane) {
    const t = [...this.tasks.values()].find((x) => x.pane === pane && x.status === 'running');
    if (!t) return;
    t.paneDoneAt = Date.now(); // herdr's guess: the session's own end, if it comes soon after, has the last word
    this.#set(t, 'done', tr('task.paneIdle', { pane }));
  }

  /**
   * The session ended its turn (its own event, without depending on herdr recognizing the agent):
   * what was sent to it, in its pane or to the open session, is done, or failed if the turn ended in
   * an error (`error`: the provider refused the model's answer). Without a pane, what was launched in
   * the background is closed by its exit code (the error, if any, waits for it), and Claude gets the
   * task right at its Stop.
   */
  sessionSettled(session, error = null) {
    if (!session) return;
    const now = Date.now();
    for (const t of this.tasks.values()) {
      if (t.session !== session) continue;
      // herdr may see the pane idle before the session's own end arrives: the session's verdict wins, once
      if (t.status === 'done' && t.paneDoneAt) {
        if (error && now - t.paneDoneAt < PANE_VERDICT_MS) this.#fail(t, error);
        t.paneDoneAt = 0;
        continue;
      }
      if (t.status !== 'running') continue;
      if (!t.pane && t.mode !== 'session') { t.turnError = error || null; continue; }
      if (!t.pane && t.agent === 'claude-code') continue;
      if (error) this.#fail(t, error);
      else this.#set(t, 'done', tr('task.finished'));
    }
  }

  /** The agent's turn ended in an error: the task failed, with the reason (the event that told it is already in the log). */
  #fail(t, error) { this.#set(t, 'failed', clip(error, 200) || tr('task.failedDefault')); }

  /** The session opened by a pane's agent (it arrives with its first event). */
  paneSession(pane, session) {
    const t = [...this.tasks.values()].find((x) => x.pane === pane && !x.session);
    if (t) { t.session = clip(session, 100); this.#changed(); this.#notify(t); }
  }

  // A new session of the agent, in its directory. The task goes as a single argument, without a shell.
  #launch(task, { exe, argv }) {
    const env = childEnv({ DEV_TEAM_OFFICE_LAUNCHED: '1', ...(this.officeUrl ? { DEV_TEAM_OFFICE_URL: this.officeUrl } : {}) }, { agent: task.agent, model: task.model });
    delete env.DEV_TEAM_OFFICE_SESSION_ALIAS;
    // the Pi extension adopts this session id: so the task knows which session is doing it
    if (task.agent === 'pi') { env.DEV_TEAM_OFFICE_SESSION = `pi-${task.id}`; task.session = env.DEV_TEAM_OFFICE_SESSION; } else delete env.DEV_TEAM_OFFICE_SESSION;
    Object.assign(env, fenced(task.agent, env));
    if (task.agent === 'claude-code') Object.assign(env, claudeCompactEnv(this.prefs()));
    let child;
    try {
      child = spawn(exe, argv, { cwd: task.cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    } catch (err) {
      this.#set(task, 'failed', err.message);
      return;
    }
    this.children.set(task.id, child);
    this.#set(task, 'running', tr('task.runningIn', { exe: path.basename(exe), dir: task.cwd.replace(os.homedir(), '~') }));
    const collect = (chunk) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        if (!line.trim() || CLI_NOISE.test(line)) continue;
        task.output.push(clip(line, 300));
        if (task.output.length > OUTPUT_LINES) task.output.shift();
      }
      this.#changed();
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', (err) => this.#set(task, 'failed', err.message));
    child.on('close', (code, signal) => {
      this.children.delete(task.id);
      if (task.status === 'cancelled') return this.#changed();
      // its turn ended in a model error: the reason, not the exit code (an agent may exit with 0 anyway)
      if (task.turnError && !signal) this.#fail(task, task.turnError);
      else if (code === 0) this.#set(task, 'done', tr('task.finished'));
      else this.#set(task, 'failed', signal ? tr('task.killed', { signal }) : tr('task.exitCode', { code, last: lastWords(task.output) }));
    });
  }

  /** Kills the sessions launched by the office (when it closes). */
  stopAll() {
    for (const child of this.children.values()) { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already finished */ } }
  }

  #deliver(task, conn) {
    task.connId = conn.id;
    task.session ||= conn.session;
    this.#set(task, 'sent', tr('task.sentTo', { agent: AGENT_LABEL[conn.agent] || conn.agent }));
    conn.send({ type: 'task', id: task.id, text: task.command ? task.text : this.brief(task.text, conn.cwd, { office: task.office, reads: task.reads, level: task.level }), session: task.session, ...(task.command ? { command: task.command, args: task.args } : {}) });
  }

  /** The agent's answer: accepted | done | failed | rejected. */
  update(connId, { id, status, error, detail } = {}) {
    const t = this.tasks.get(String(id));
    if (!t || (t.connId !== undefined && t.connId !== connId)) return { ok: false, error: tr('err.unknownTask') };
    if (status === 'accepted') {
      this.#set(t, 'running', clip(detail, 200) || tr('task.accepted'));
      this.#startedEvent(t);
    } else if (status === 'done') this.#set(t, 'done', tr('task.finished'));
    else if (status === 'failed' || status === 'rejected') {
      this.#set(t, 'failed', clip(error || tr('task.failedDefault'), 200));
      this.office.ingest('generic', { session: t.session || 'office', office: t.office, kind: 'error', role: 'manager', text: tr('task.failedEvent', { agent: AGENT_LABEL[t.agent] || t.agent, detail: t.detail }) });
    }
    return { ok: true };
  }

  /** For Claude Code's Stop hook: the next queued task for that session. */
  takeForClaude(session) {
    const t = [...this.tasks.values()].find((x) => x.agent === 'claude-code' && x.status === 'queued' && x.session === session);
    if (!t) return null;
    this.#set(t, 'running', tr('task.claudeTook'));
    this.#startedEvent(t);
    return t;
  }

  cancel(id) {
    const t = this.tasks.get(String(id));
    if (!t) return { ok: false, error: tr('err.unknownTask') };
    if (['queued', 'sent'].includes(t.status)) { this.#set(t, 'cancelled', tr('task.cancelled')); return { ok: true }; }
    const child = this.children.get(t.id);
    if (child) {
      this.#set(t, 'cancelled', tr('task.cancelled'));
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already finished */ }
      return { ok: true };
    }
    return { ok: false, error: tr('err.cantCancel', { status: tr(`taskStatus.${t.status}`) }) };
  }

  // ---------------------------------------------------------------- estado

  #add(task) {
    this.tasks.set(task.id, task);
    if (this.tasks.size > TASKS_MAX) {
      const old = [...this.tasks.values()].find((t) => !['running', 'queued', 'sent'].includes(t.status));
      if (old) this.tasks.delete(old.id);
    }
  }

  #set(task, status, detail) {
    task.status = status;
    task.detail = detail || '';
    task.updatedAt = Date.now();
    this.#save(task);
    // a finished task leaves its conclusion in the work log (what the knowledge loop reads), once
    if (!task.concluded && ['done', 'failed', 'cancelled'].includes(status)) {
      task.concluded = true;
      try {
        this.conclusions?.record({ office: task.office, project: task.cwd || null, agent: task.agent, task: task.text, status, detail: task.detail, output: task.output || [], source: 'task' });
      } catch { /* the conclusion cannot break the delivery */ }
    }
    if (status === 'done' && task.pane) this.#closePaneLater(task);
    if (status === 'done' && task.pane) this.#capturePane(task);
    this.#changed();
    this.#notify(task);
  }

  /** Tells the prompt log (if any) about a task whose session, status, output or result changed. */
  #notify(task) {
    try { this.onTask?.(task); } catch { /* the prompt log never breaks a task */ }
  }

  /** A task in a herdr pane has no stdout: when it ends, its last screen lines are its result. */
  #capturePane(task) {
    if (!this.herdr?.read || !task.pane || task.resultCaptured || task.output?.length) return;
    task.resultCaptured = true;
    const pane = task.pane;
    setTimeout(() => {
      Promise.resolve().then(() => this.herdr.read(pane, 120)).then((text) => {
        const clean = String(text ?? '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim();
        if (!clean) return;
        task.result = clean.slice(-12000);
        this.#notify(task);
      }).catch(() => {});
    }, 120).unref?.();
  }

  /**
   * A task's pane closes once its task is done. The grace lets the agent's own end-of-turn hook finish
   * (and a late error turn it into failed); a failed task keeps its pane so you can see why, and a pane
   * you started a new turn in, or that another task now uses, stays.
   */
  #closePaneLater(task) {
    if (!this.herdr || task.paneClosing) return;
    const pane = task.pane;
    task.paneClosing = setTimeout(async () => {
      task.paneClosing = null;
      if (task.status !== 'done' || task.pane !== pane) return;
      const tracked = this.herdr.tracked?.get(pane);
      if (!tracked || tracked.main || tracked.status === 'working') return;
      if ([...this.tasks.values()].some((x) => x !== task && x.pane === pane && ['running', 'queued', 'sent'].includes(x.status))) return;
      try { await this.herdr.closePane(pane); } catch { return; }
      this.herdr.tracked.delete(pane);
      this.herdr.emit?.('close', tracked);
    }, this.paneCloseMs);
    task.paneClosing.unref?.();
  }

  #save(t) {
    try {
      this.store?.savePrompt({ id: `${this.boot}-${t.id}`, agentId: t.agentId, agent: t.agent, entry: t.entry, text: t.title, session: t.session, mode: t.mode, cwd: t.cwd, status: t.status, detail: t.detail });
    } catch { /* the history cannot break the delivery */ }
  }

  #changed() { this.emit('change', this.snapshot()); }

  // The office animates it: the PO takes the card to the whiteboard.
  #dispatchEvent(task) {
    this.office.ingest('generic', {
      session: 'office', office: task.office, kind: 'dispatch', agent: task.agent, mode: task.mode, from: task.from,
      text: tr(task.mode === 'launch' ? 'task.dispatchNew' : 'task.dispatch', { agent: AGENT_LABEL[task.agent] || task.agent, title: task.title }),
    });
  }

  // The target session gets the task as its new request (the board changes its title).
  #startedEvent(task) {
    if (task.session) this.office.ingest(task.agent, { session: task.session, office: task.office, kind: 'task', text: task.title });
  }

  #public(t) {
    return {
      id: t.id, text: t.title, agent: t.agent, model: t.model || null, agentId: t.agentId, entry: t.entry, session: t.session, mode: t.mode, cwd: t.cwd, command: t.command, status: t.status, detail: t.detail, office: t.office, pane: t.pane,
      output: t.mode === 'launch' ? t.output.slice(-12) : undefined, from: t.from, createdAt: t.createdAt, updatedAt: t.updatedAt,
    };
  }

  /** A connected agent's office: its session's, or its path's. */
  connOffice(c) { return (c.session && this.office.officeOfSession?.(c.session)) || this.office.officeForPath?.(c.cwd) || MAIN_OFFICE; }

  /** @param office only that office's (without an office: everything) */
  /** One task as the clients see it, with all the output it kept and its result (or null). */
  view(id) {
    const task = this.tasks.get(String(id));
    return task ? { ...this.#public(task), output: task.output, result: task.result || '' } : null;
  }
  snapshot(office) {
    const mine = (o) => !office || (o || MAIN_OFFICE) === office;
    return {
      tasks: [...this.tasks.values()].filter((t) => mine(t.office)).slice(-20).map((t) => this.#public(t)),
      agents: [...this.conns.values()].filter((c) => mine(this.connOffice(c))).map((c) => ({ id: c.id, agent: c.agent, session: c.session, cwd: c.cwd, pid: c.pid, can: c.can, project: c.project?.name || null, connectedAt: c.connectedAt })),
      // New sessions: the office opens the agent's CLI (if it is installed).
      launchers: HARNESS_IDS.map((agent) => ({ agent, available: !!which(agent === 'claude-code' && process.env.DEV_TEAM_OFFICE_CLAUDE_BIN || HARNESSES[agent].bin) })),
      defaultCwd: this.defaultCwd,
    };
  }
}
