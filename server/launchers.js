// The agents this machine can run, and the relay of an instruction to one of them: which CLIs are
// installed (Claude Code, OpenCode, Pi, Codex), which models each one offers, and `relay()`, which
// hands a prompt to the one you pick, with the model you pick, in a new session (TaskHub, mode launch).
// What the REST API (/v1/launchers, /v1/instructions) and the MCP tools (list_agents, relay_instruction)
// share. An instruction either goes to work (`relay`: a new session) or comes back as text (`answer`). The office never runs the work itself: the chosen agent does.

import { spawn as spawnChild } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HARNESSES, HARNESS_IDS, harnessId, askCommand, RESUMABLE, which as whichBin } from '../integrations/common/devteam.mjs';
import { realDir } from './paths.js';
import { profilesFor, MODEL_ROLES } from '../public/models.js';
import { t as tr } from '../public/i18n.js';
import { MAIN_OFFICE } from './store.js';
import { childEnv } from './tasks.js';
import { agentFailure } from './humanize.js';

const MODEL = /^[\w.:@[\]/-]{1,80}$/;
const LIST_TTL = 60_000;
const FAIL_TTL = 5 * 60_000; // a CLI that hangs or fails is not asked again for a while
const LIST_TIMEOUT = 4000;
// Aliases each CLI understands on its own, whatever the provider's catalogue says today
const TEXT_MAX = 100_000; // one argument of the CLI's command line
const ANSWER_MAX = 200_000;
const TIMEOUT = { def: 120, max: 900 }; // seconds
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g;
const ALIASES = { 'claude-code': ['sonnet', 'opus', 'haiku'] };

// The CLIs that can say which models work on this machine, and how to read what they print:
// OpenCode, one `provider/model` per line; Pi, a table whose first two columns are provider and model.
const LISTINGS = {
  opencode: { argv: ['models'], parse: (out) => String(out).split(/\r?\n/).map((l) => l.trim()) },
  pi: { argv: ['--list-models'], parse: (out) => String(out).split(/\r?\n/).slice(1).map((l) => l.trim().split(/\s+/).slice(0, 2).join('/')) },
};

/** The executable an agent's CLI is (Claude Code's can be overridden for the tests and the dev sessions). */
const binOf = (h, env = process.env) => (h === 'claude-code' && env.DEV_TEAM_OFFICE_CLAUDE_BIN) || HARNESSES[h].bin;

export class Launchers {
  /**
   * @param hub       the TaskHub (it launches the session)
   * @param company   the offices (which one a folder belongs to)
   * @param prefs     () => the general settings (their model profiles are suggested as models)
   * @param find      (bin) => its path, or null (tests)
   * @param run       (exe, argv) => Promise<string>: what the CLI prints for its model listing (tests)
   * @param spawn     for the tests (the agent that answers)
   */
  constructor({ hub, company, prefs = () => ({}), env = process.env, find = whichBin, run = runCli, spawn = spawnChild, ledger = null } = {}) {
    Object.assign(this, { hub, company, prefs, env, find, run, spawn, ledger });
    this.cache = new Map();
  }

  /** Saves the prompt in the library (server/prompt-ledger.js), when the prompt log is wired. */
  #record(out, text, { title, from, mode } = {}) {
    if (!out?.ok || !out.task || !this.ledger) return;
    const task = this.hub.tasks?.get?.(out.task.id) || out.task;
    try { this.ledger.track?.(task, { prompt: text, title, from, mode }); } catch { /* the library never blocks a prompt */ }
  }

  /**
   * The CLI's own model listing, when it has one (OpenCode, Pi); null if it does not or it failed. It is
   * remembered (longer when it failed) and calls that arrive while it runs share the same answer.
   */
  async #listed(h, exe) {
    const how = LISTINGS[h];
    if (!how) return null;
    const hit = this.cache.get(h);
    if (hit && hit.exe === exe && (hit.pending || Date.now() - hit.at < (hit.models ? LIST_TTL : FAIL_TTL))) return hit.pending || hit.models;
    const entry = { exe, at: Date.now(), models: null };
    entry.pending = (async () => {
      try {
        const ids = how.parse(await this.run(exe, how.argv)).filter((l) => l.includes('/') && MODEL.test(l));
        entry.models = ids.length ? ids : null;
      } catch { /* it has no listing here: any name its CLI accepts goes */ }
      entry.at = Date.now();
      delete entry.pending;
      return entry.models;
    })();
    this.cache.set(h, entry);
    return entry.pending;
  }

  /**
   * Every agent the office knows how to launch, with whether it is installed here and its models:
   * [{ id, name, bin, path, available, models: [{ id, source }], modelsExact }]. `modelsExact`: the list
   * is the CLI's own (a model outside it is refused); otherwise it is only what the office suggests.
   */
  list() {
    const models = this.prefs()?.models;
    // (all at once: each one's listing takes its time)
    return Promise.all(HARNESS_IDS.map(async (h) => {
      const bin = binOf(h, this.env);
      const exe = this.find(bin);
      const listed = exe ? await this.#listed(h, exe) : null;
      const seen = new Set();
      const add = (arr, id, source) => { if (id && !seen.has(id)) { seen.add(id); arr.push({ id, source }); } };
      const list = [];
      (listed || []).forEach((m) => add(list, m, 'cli'));
      // without the CLI's own list, what the office suggests: its profiles' models and the CLI's aliases
      if (!listed) {
        for (const [pid, p] of profilesFor(models, h)) for (const r of MODEL_ROLES) add(list, p.roles?.[r], `profile:${pid}`);
        (ALIASES[h] || []).forEach((m) => add(list, m, 'alias'));
      }
      return { id: h, name: HARNESSES[h].label, bin, path: exe || null, available: !!exe, models: list, modelsExact: !!listed };
    }));
  }

  /** Which agents are installed here, by id: only that, so it is known at once (`list` asks each one for its models). */
  installed() { return HARNESS_IDS.filter((h) => this.find(binOf(h, this.env))); }

  /** Where Claude Code is here, or null: the agent that can work in a closed room (server/sealed.js). */
  claude() { return this.find(binOf('claude-code', this.env)) || null; }

  /** The folder an instruction runs in: a registered project (id or path), a folder, or the office's own. */
  #cwd({ project, cwd, agents }) {
    if (project) {
      const hit = agents.find((a) => a.id === project) || agents.find((a) => path.resolve(a.path) === path.resolve(String(project)));
      if (hit) return hit.path;
    }
    return cwd || (project && /[/~]/.test(project) ? project : null) || this.hub.defaultCwd;
  }

  /**
   * Hands an instruction to the agent you pick, with the model you pick.
   * @param agent    claude-code | opencode | pi | codex (it must be installed here)
   * @param model    what its CLI takes (`anthropic/claude-sonnet-5-5`, `sonnet`…); without it, the agent's own
   * @param project  a registered project's id or path (its folder and its department), or `cwd` for a folder
   * @param agents   the registered projects ([{ id, path }]), to resolve `project`
   */
  async relay({ text, agent, model, project, cwd, title, from, level, agents = [] } = {}) {
    const picked = await this.#pick({ agent, model });
    if (!picked.ok) return picked;
    const { h, m } = picked;
    const dir = this.#cwd({ project, cwd, agents });
    const office = this.company?.officeForPath?.(path.resolve(String(dir).replace(/^~(?=$|\/)/, os.homedir()))) || MAIN_OFFICE;
    const out = this.hub.submit({ text, title, agent: h, mode: 'launch', cwd: dir, model: m || null, from: from || 'API', office, level });
    if (out.ok) this.#record(out, text, { title, from, mode: 'work' });
    return out.ok ? { ...out, agent: h, model: m || null, office } : { ...out, status: 400 };
  }

  /**
   * A prompt you type straight to an agent (the dock's ⌨): it goes as you wrote it, to the agent you pick (the
   * first one installed by default), in its folder (a registered project's, or the office's). The office decides whether it continues
   * a context: the session of that agent open there (its extension takes it), or its last one there if it was
   * recent and not mid-turn (resumed by its id); otherwise a new session.
   */
  async prompt({ text, agent, model, cwd, project, from, agents = [], fresh = false, title } = {}) {
    const all = await this.list();
    const h = harnessId(agent) || all.find((x) => x.available)?.id;
    if (!h) return { ok: false, status: 409, error: tr('err.noAgentInstalled') };
    const picked = await this.#pick({ agent: h, model });
    if (!picked.ok) return picked;
    const dir = this.#cwd({ project, cwd, agents });
    const real = realDir(path.resolve(String(dir).replace(/^~(?=$|\/)/, os.homedir())));
    const office = this.company?.officeForPath?.(real) || MAIN_OFFICE;
    const base = { text, agent: h, from: from || 'API', office, model: picked.m || null };
    if (!fresh) {
      // open there: its extension takes the prompt in that same session (Pi, OpenCode)
      const live = this.hub.liveAgents?.().find((c) => c.agent === h && c.session && c.cwd && realDir(c.cwd) === real);
      if (live) {
        const out = this.hub.submit({ ...base, session: live.session, mode: 'session' });
        if (out.ok) { this.#record(out, text, { title, from, mode: 'prompt' }); return { ...out, agent: h, office, continued: 'live', session: live.session }; }
      }
      // its last session there, if recent: resumed with its context
      const last = RESUMABLE.has(h) ? this.company?.recentSession?.(h, real) : null;
      // (Pi goes by an id of the office's own, which its CLI does not know: it is told what it was asked and what it said)
      const before = last && h === 'pi' ? [...(this.hub.tasks?.values() || [])].findLast((x) => x.session === last.id && x.status === 'done' && !x.repliedBy) : null;
      if (before && (!picked.m || picked.m === before.model)) {
        const out = this.hub.reply(before.id, text);
        if (out.ok) { this.#record(out, text, { title, from, mode: 'prompt' }); return { ...out, agent: h, office, continued: 'resumed', session: last.id }; }
      }
      if (last && h !== 'pi') {
        const out = this.hub.submit({ ...base, mode: 'launch', cwd: dir, raw: true, resume: last.id });
        if (out.ok) this.#record(out, text, { title, from, mode: 'prompt' });
        return out.ok ? { ...out, agent: h, office, continued: 'resumed', session: last.id } : { ...out, status: 400 };
      }
    }
    const out = this.hub.submit({ ...base, mode: 'launch', cwd: dir, raw: true });
    if (out.ok) this.#record(out, text, { title, from, mode: 'prompt' });
    return out.ok ? { ...out, agent: h, office, continued: null } : { ...out, status: 400 };
  }

  /** Whether an agent (and its model) can be picked to run something here: { ok, agent, model, bin } or { ok: false, error }. */
  async check({ agent, model } = {}) {
    const out = await this.#pick({ agent, model });
    return out.ok ? { ok: true, agent: out.h, model: out.m || null, bin: out.exe || null } : out;
  }

  /** The agent must be a known one, installed here, and the model one its CLI takes. */
  async #pick({ agent, model }) {
    const h = harnessId(agent);
    if (!h) return { ok: false, status: 400, error: tr('err.agentPick', { agents: HARNESS_IDS.join(', ') }) };
    const all = await this.list();
    const me = all.find((x) => x.id === h);
    if (!me.available) {
      return { ok: false, status: 409, error: tr('err.agentMissing', { agent: me.name, bin: me.bin, available: all.filter((x) => x.available).map((x) => x.id).join(', ') || '—' }), available: all.filter((x) => x.available).map((x) => x.id) };
    }
    const m = String(model ?? '').trim();
    if (m && !MODEL.test(m)) return { ok: false, status: 400, error: tr('err.modelBad', { model: m }) };
    if (m && me.modelsExact && !me.models.some((x) => x.id === m)) return { ok: false, status: 400, error: tr('err.modelUnknown', { model: m, agent: me.name }), models: me.models.map((x) => x.id) };
    return { ok: true, h, m, exe: me.path };
  }

  /**
   * The agent's answer to an instruction, as text: the instruction goes as it is (the office adds no scope, flow
   * or project context), read-only and in a neutral folder, and the call waits for the answer. It is the
   * agent's CLI as a text generator; the game does not count it as work. For the agent to DO the work, use `relay`.
   * @param timeout seconds to wait (120 by default, 900 at most)
   * @param own     { bin }: a registered project's own executable. Apart, because the first argument may be a request's body.
   */
  async answer({ text, agent, model, cwd, timeout, title, from } = {}, { bin } = {}) {
    text = String(text ?? '').trim();
    if (!text) return { ok: false, status: 400, error: tr('err.taskEmpty') };
    if (text.length > TEXT_MAX) return { ok: false, status: 413, error: tr('err.taskTooLong', { n: TEXT_MAX }) };
    const picked = bin && harnessId(agent) ? { ok: true, h: harnessId(agent), m: String(model ?? '').trim(), exe: null } : await this.#pick({ agent, model });
    if (!picked.ok) return picked;
    const { h, m, exe } = picked;
    const dir = cwd ? path.resolve(String(cwd).replace(/^~(?=$|\/)/, os.homedir())) : os.tmpdir();
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return { ok: false, status: 400, error: tr('err.noDir', { dir }) };
    const cmd = askCommand(h, { question: text, model: m || undefined, ...(bin ? { bin } : { exe }) });
    if (cmd.error) return { ok: false, status: 409, error: cmd.error };
    const seconds = Math.min(TIMEOUT.max, Math.max(1, Number(timeout) || TIMEOUT.def));
    const started = Date.now();
    return new Promise((resolve) => {
      let out = '', err = '', child, done = false;
      const end = (v) => { if (done) return; done = true; clearTimeout(timer); resolve({ ...v, agent: h, model: m || null, ms: Date.now() - started }); };
      const timer = setTimeout(() => { try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child?.kill('SIGTERM'); } catch { /* gone */ } } end({ ok: false, status: 504, error: tr('err.answerTimeout', { n: seconds }) }); }, seconds * 1000);
      timer.unref?.();
      try {
        child = this.spawn(cmd.exe, cmd.argv, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: childEnv({ DEV_TEAM_OFFICE_BTW: '1', DEV_TEAM_OFFICE_LAUNCHED: '1' }) });
      } catch (e) { return end({ ok: false, status: 502, error: e.message }); }
      child.stdout?.on('data', (d) => { if (out.length < ANSWER_MAX) out += d; });
      child.stderr?.on('data', (d) => { if (err.length < 20_000) err += d; });
      child.on('error', (e) => end({ ok: false, status: 502, error: e.message }));
      child.on('close', (code) => {
        // OpenCode prints a "> agent · model" header line before the answer
        const answer = out.replace(ANSI, '').replace(/\r/g, '').replace(/^\s*>[^\n]*·[^\n]*\n/, '').trim();
        if (code === 0 && answer) {
          try { this.ledger?.answer?.({ prompt: text, result: answer, agent: h, model: m || null, cwd: dir, title, from }); } catch { /* the library never blocks an answer */ }
          return end({ ok: true, answer });
        }
        end({ ok: false, status: 502, error: agentFailure(`${err}\n${out}`) || tr('err.answerEmpty', { agent: HARNESSES[h].label, code }) });
      });
    });
  }
}

// `opencode models`: one id per line. Short timeout: a hung CLI must not hold the game's agent list.
function runCli(exe, argv) {
  return new Promise((resolve, reject) => {
    const child = spawnChild(exe, argv, { stdio: ['ignore', 'pipe', 'ignore'], timeout: LIST_TIMEOUT });
    let out = '';
    child.stdout.on('data', (d) => { out += d; if (out.length > 200_000) child.kill(); });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`exit ${code}`))));
  });
}
