// The agents this machine can run, and the relay of an instruction to one of them: which CLIs are
// installed (Claude Code, OpenCode, Pi, Codex), which models each one offers, and `relay()`, which
// hands a prompt to the one you pick, with the model you pick, in a new session (TaskHub, mode launch).
// What the REST API (/v1/launchers, /v1/instructions) and the MCP tools (list_agents, relay_instruction)
// share. The office never runs the work itself: the chosen agent does.

import { spawn as spawnChild } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { HARNESSES, HARNESS_IDS, harnessId, which as whichBin } from '../integrations/common/devteam.mjs';
import { profilesFor, MODEL_ROLES } from '../public/models.js';
import { t as tr } from '../public/i18n.js';
import { MAIN_OFFICE } from './store.js';

const MODEL = /^[\w.:@[\]/-]{1,80}$/;
const LIST_TTL = 60_000;
const FAIL_TTL = 5 * 60_000; // a CLI that hangs or fails is not asked again for a while
const LIST_TIMEOUT = 4000;
// Aliases each CLI understands on its own, whatever the provider's catalogue says today
const ALIASES = { 'claude-code': ['sonnet', 'opus', 'haiku'] };

// The CLIs that can say which models work on this machine, and how to read what they print:
// OpenCode, one `provider/model` per line; Pi, a table whose first two columns are provider and model.
const LISTINGS = {
  opencode: { argv: ['models'], parse: (out) => String(out).split(/\r?\n/).map((l) => l.trim()) },
  pi: { argv: ['--list-models'], parse: (out) => String(out).split(/\r?\n/).slice(1).map((l) => l.trim().split(/\s+/).slice(0, 2).join('/')) },
};

/** The executable an agent's CLI is (Claude Code's can be overridden for the tests and the dev sessions). */
export const binOf = (h, env = process.env) => (h === 'claude-code' && env.DEV_TEAM_OFFICE_CLAUDE_BIN) || HARNESSES[h].bin;

export class Launchers {
  /**
   * @param hub       the TaskHub (it launches the session)
   * @param company   the offices (which one a folder belongs to)
   * @param prefs     () => the general settings (their model profiles are suggested as models)
   * @param find      (bin) => its path, or null (tests)
   * @param run       (exe, argv) => Promise<string>: what the CLI prints for its model listing (tests)
   */
  constructor({ hub, company, prefs = () => ({}), env = process.env, find = whichBin, run = runCli } = {}) {
    Object.assign(this, { hub, company, prefs, env, find, run });
    this.cache = new Map();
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
  async list() {
    const models = this.prefs()?.models;
    const out = [];
    for (const h of HARNESS_IDS) {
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
      out.push({ id: h, name: HARNESSES[h].label, bin, path: exe || null, available: !!exe, models: list, modelsExact: !!listed });
    }
    return out;
  }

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
    const h = harnessId(agent);
    if (!h) return { ok: false, status: 400, error: tr('err.agentPick', { agents: HARNESS_IDS.join(', ') }) };
    const all = await this.list();
    const me = all.find((x) => x.id === h);
    if (!me.available) {
      return { ok: false, status: 409, error: tr('err.agentMissing', { agent: me.name, bin: me.bin, available: all.filter((x) => x.available).map((x) => x.id).join(', ') || '—' }), available: all.filter((x) => x.available).map((x) => x.id) };
    }
    const m = String(model ?? '').trim().replace(/^~(?=$|\/)/, os.homedir());
    if (m && !MODEL.test(m)) return { ok: false, status: 400, error: tr('err.modelBad', { model: m }) };
    if (m && me.modelsExact && !me.models.some((x) => x.id === m)) return { ok: false, status: 400, error: tr('err.modelUnknown', { model: m, agent: me.name }), models: me.models.map((x) => x.id) };
    const dir = this.#cwd({ project, cwd, agents });
    const office = this.company?.officeForPath?.(path.resolve(String(dir).replace(/^~(?=$|\/)/, os.homedir()))) || MAIN_OFFICE;
    const out = this.hub.submit({ text, title, agent: h, mode: 'launch', cwd: dir, model: m || null, from: from || 'API', office, level });
    return out.ok ? { ...out, agent: h, model: m || null, office } : { ...out, status: 400 };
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
