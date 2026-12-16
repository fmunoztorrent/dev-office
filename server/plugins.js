// Persona plugins: a character who brings a whole feature with them, like a WordPress plugin. You turn one on or
// off whenever you like (⚙ › Plugins, `dev-team-office plugins`, PUT /v1/plugins/<id>) and say in which
// departments it works; while it is on, its persona is on those floors, ready to be clicked.
//
// A plugin is a folder, and everything it needs is in it:
//
//   plugin.json              { id, version, name: {en, es}, description: {en, es}, icon, persona: { skill, look },
//                              departments: { kinds: [...] }, duties: [words], options: {...} }
//   server/index.js          export default { setup(ctx) → { route, tools, snapshot, importUrl, onKnowledge, folder, stop },
//                                             migrate(ctx) }   (all optional)
//   client/index.js          the browser part (public/plugins.js loads it): export default { activate(ctx) }
//   client/*.css, assets/    what the browser part needs (served at /plugins/<id>/…)
//   locales/en.js, es.js     its texts, kept under plugins.<id> (ctx.t)
//   skills/<name>/SKILL.md   installed in the folders of its departments' agents while it is on
//
// Its data is its own: its tables (plugin_<id>_…, made by itself or by ctx.state) and its folder (ctx.dataDir).
// Turning it off stops it, takes its skills out of the folders, its persona off the floors, its routes and MCP tools
// away; its data stays for when it comes back (purge drops it). The office never depends on a plugin: nothing in
// the core imports one, and a plugin that fails to load is listed with its error and left off.
//
// Where they are: the ones that come with the office (plugins/, `builtin`) and yours (<data folder>/plugins/<id>/).
// A built-in plugin is on the first time the office meets it, in the departments of its kinds; one of yours
// starts off (you turn it on). What the host keeps of each one is the `plugins` table: on or off, its
// departments (null: the ones of its kinds), its persona's look, if you changed it, and the agent that does its
// work (null: the department's own, never a code repository: `workerOf`).
//
// Its persona's work passes to the next one (server/works.js): an action of plugin.json says what it `takes` (the
// kinds of work it can start from: article, post, image…), what it `makes`, and `count` if you say how many.

import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { t, addLocales, getLanguage } from '../public/i18n.js';
import { SKILL_DIR, installConnector } from './archive.js';
import { toolConnector, toolAllows, cleanTool, toolOf, howTo } from '../public/tool-kit.js';
import { Works, WORK_KIND } from './works.js';
import { departmentsDir } from './departments.js';
import { insideDir } from './paths.js';

export const BUILTIN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugins');
export const PLUGIN_ID = /^[a-z][a-z0-9-]{1,39}$/;
const PERSONA_KEYS = ['name', 'sex', 'style', 'shirt', 'hair', 'glasses', 'skin', 'beard', 'personality', 'title'];
const TOOL_NAME = /^[a-z][a-z0-9_]{1,63}$/;
// what of a plugin's folder the browser may load (never its server code)
const SERVED = /^(client|locales|assets)\/[\w./-]+\.(js|css|png|svg|jpg|webp|json)$/;

/** The mark of a skill a plugin installed: its folder can be taken away (and only then). */
export const skillMark = (id) => `<!-- dev-team-office plugin: ${id} -->`;
const ARCHIVE_MARK = 'dev-team-office archive';

/** A SKILL.md with the plugin's mark after its front matter (so we know it is ours to update or take away). */
export function markSkill(text, id) {
  const src = String(text).replace(/\r\n/g, '\n');
  const m = src.match(/^---\n[\s\S]*?\n---\n/);
  return m ? `${m[0]}\n${skillMark(id)}\n${src.slice(m[0].length)}` : `${skillMark(id)}\n\n${src}`;
}

const localized = (v) => (v && typeof v === 'object' ? v[getLanguage()] ?? v.en ?? Object.values(v)[0] ?? '' : String(v ?? ''));
const ls = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

/** Reads a plugin's folder: { ok, manifest } or { ok: false, error }. */
export function readManifest(dir) {
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')); } catch (err) { return { ok: false, error: `plugin.json: ${err.message}` }; }
  if (!m || typeof m !== 'object') return { ok: false, error: 'plugin.json: not an object' };
  if (!PLUGIN_ID.test(String(m.id || ''))) return { ok: false, error: `plugin.json: id "${m.id}" (a-z, 0-9 and -)` };
  if (m.id !== path.basename(dir)) return { ok: false, error: `plugin.json: id "${m.id}" is not its folder's name` };
  return { ok: true, manifest: m };
}

export class PluginHost extends EventEmitter {
  /**
   * @param store     the database (server/store.js): the `plugins` table, and the core a plugin works with
   * @param dirs      where to look for plugins: [builtin, yours] (yours: <data>/plugins)
   * @param dataDir   where each plugin keeps its files (<dataDir>/<id>), or null (a database in memory: none)
   * @param services  what the office lends a plugin (ctx): archive, registry, hub, company, say, floor, url…
   * @param options   per plugin, for its setup (the tests give YouTube a fake fetch): { youtube: {...} }
   */
  constructor({ store, dirs = null, dataDir = null, services = {}, options = {}, log = () => {} }) {
    super();
    const base = store.file && store.file !== ':memory:' ? path.dirname(store.file) : null;
    this.store = store;
    this.dirs = dirs || [BUILTIN_DIR, ...(base ? [path.join(base, 'plugins')] : [])];
    this.dataDir = dataDir !== null ? dataDir : base ? path.join(base, 'plugin-data') : null;
    this.services = services;
    this.options = options;
    this.log = log;
    this.found = new Map();   // id → { id, dir, manifest, builtin, error, module, locales }
    this.live = new Map();    // id → what its setup returned (it is on)
    // its persona's work, and how it passes to the next one
    this.works = new Works({ store, host: this, hub: services.hub || null });
    this.works.on('change', (w) => this.#workChanged(w));
  }

  // ---------------------------------------------------------------- finding them

  /** Looks for the plugins in its folders (the first one with an id wins: a built-in one cannot be replaced). */
  async discover() {
    this.found.clear();
    for (const [i, root] of this.dirs.entries()) {
      for (const d of ls(root).filter((x) => x.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
        const dir = path.join(root, d.name);
        if (!fs.existsSync(path.join(dir, 'plugin.json'))) continue;
        const r = readManifest(dir);
        const id = r.ok ? r.manifest.id : d.name;
        if (this.found.has(id)) continue;
        const p = { id, dir, manifest: r.manifest || { id }, builtin: i === 0 && root === this.dirs[0] && path.resolve(root) === path.resolve(BUILTIN_DIR), error: r.ok ? null : r.error, module: null };
        if (r.ok) await this.#loadLocales(p);
        this.found.set(id, p);
      }
    }
    return [...this.found.keys()];
  }

  async #loadLocales(p) {
    const dicts = {};
    for (const lang of ['en', 'es']) {
      const file = path.join(p.dir, 'locales', `${lang}.js`);
      if (!fs.existsSync(file)) continue;
      try { dicts[lang] = (await import(pathToFileURL(file).href)).default; } catch (err) { p.error = `locales/${lang}.js: ${err.message}`; }
    }
    addLocales(`plugins.${p.id}`, dicts);
  }

  async #module(p) {
    if (p.module) return p.module;
    const file = path.join(p.dir, 'server', 'index.js');
    p.module = fs.existsSync(file) ? (await import(pathToFileURL(file).href)).default || {} : {};
    return p.module;
  }

  // ---------------------------------------------------------------- its state (the host's table)

  /** On or off, its departments and its persona: what the table says, or what a plugin starts with. */
  state(id) {
    const p = this.found.get(id);
    const row = this.store.getPlugin(id);
    if (row) return row;
    return { id, enabled: !!p?.builtin && !p.error, departments: null, persona: null, known: false };
  }

  /** The departments it works in: the ones you chose, or (null) every department of its kinds. */
  departmentsOf(id) {
    const offices = this.store.listOffices();
    const st = this.state(id);
    if (Array.isArray(st.departments)) return offices.filter((o) => st.departments.includes(o.id));
    const kinds = this.found.get(id)?.manifest?.departments?.kinds || [];
    return offices.filter((o) => kinds.includes(o.kind || 'dev'));
  }

  /** Its persona as the game draws it: { id: 'plugin:<id>', plugin, skill, topic, look }. */
  persona(id) {
    const p = this.found.get(id);
    const P = p?.manifest?.persona;
    if (!P) return null;
    const own = this.state(id).persona || {};
    const T = (k) => t(`plugins.${id}.persona.${k}`);
    const look = { ...(P.look || {}), title: T('title') === `plugins.${id}.persona.title` ? '' : T('title'), ...own };
    return { id: `plugin:${id}`, plugin: id, skill: P.skill || null, topic: T('topic') === `plugins.${id}.persona.topic` ? '' : T('topic'), look, actions: this.actions(id) };
  }

  /**
   * Its persona's quick actions (plugin.json `actions`), each in the user's language: { id, label, prompt, takes,
   * makes, count }. `takes`: the kinds of work it can start from (another persona's: an article, a post…); `makes`:
   * the kind of work it gives; `count`: { max, prompt } when you say how many ("{n}" in its prompt).
   */
  actions(id) {
    const list = this.found.get(id)?.manifest?.actions;
    const kinds = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(String).filter((k) => WORK_KIND.test(k));
    return (Array.isArray(list) ? list : []).filter((a) => a && /^[a-z][\w-]{0,39}$/.test(String(a.id || ''))).map((a) => ({
      id: a.id, label: localized(a.label) || a.id, prompt: localized(a.prompt), takes: kinds(a.takes), makes: kinds(a.makes)[0] || 'work',
      count: a.count && Number(a.count.max) > 1 ? { max: Math.min(10, Math.round(Number(a.count.max))), prompt: localized(a.count.prompt) || '{n}' } : null,
    }));
  }

  /** Who can go on from a work of a kind: the actions of the plugins that are on that take it. */
  nextFor(kind) {
    const out = [];
    for (const id of this.live.keys()) {
      for (const a of this.actions(id)) {
        if (!a.takes.includes(kind)) continue;
        out.push({ plugin: id, action: a.id, label: a.label, icon: this.found.get(id)?.manifest?.icon || '🧩', name: this.persona(id)?.look?.name || '', count: a.count?.max || 0 });
      }
    }
    return out;
  }

  /**
   * The agent that does a plugin's work in a department (or in the first of its departments that has one):
   *   1. the one you chose for it (⚙ › Plugins), wherever it is;
   *   2. the department's own agent: the one whose folder the office made (departments/<id>/ next to the database);
   *   3. in a department that is not software (marketing, research…), its first agent.
   * Never a code repository by itself: a plugin in Development with only repos has none until you choose one.
   * { office, agent } (agent null: nobody yet) or { error, status }.
   */
  workerOf(id, office = null) {
    const mine = this.departmentsOf(id);
    const dept = office ? mine.find((o) => o.id === office) : null;
    if (office && !dept) return { error: t('plugin.err.department', { id }), status: mine.length ? 400 : 409 };
    const agents = this.store.listAgents();
    const chosen = this.state(id).agent && agents.find((a) => a.id === this.state(id).agent);
    if (chosen) return { office: dept || mine.find((o) => o.id === chosen.office) || mine[0] || null, agent: chosen };
    const home = departmentsDir(this.store);
    for (const o of dept ? [dept] : mine) {
      const here = agents.filter((a) => a.office === o.id);
      const agent = (home && here.find((a) => insideDir(a.path, home))) || ((o.kind || 'dev') !== 'dev' ? here[0] : null);
      if (agent) return { office: o, agent };
    }
    return { office: dept || mine[0] || null, agent: null };
  }

  /** The agents that do its work (one per department, without repeating): where its skills and tools go. */
  workers(id) {
    const out = new Map();
    for (const o of this.departmentsOf(id)) { const w = this.workerOf(id, o.id); if (w.agent) out.set(w.agent.id, w.agent); }
    return [...out.values()];
  }

  /** The agent that does its work (null: the department's own). Its skills move to it. */
  setAgent(id, agentId) {
    if (!this.found.has(id)) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    const agent = agentId ? this.store.listAgents().find((a) => a.id === String(agentId)) : null;
    if (agentId && !agent) return { ok: false, status: 400, error: t('err.unknownAgent', { agent: agentId }) };
    this.store.savePlugin(id, { agent: agent?.id || null });
    if (this.live.has(id)) this.syncSkills(id);
    this.emit('change', id);
    return { ok: true, plugin: this.list().find((x) => x.id === id) };
  }

  /**
   * A brief to its persona, from her floor: one of her actions (its prompt first) and what you wrote, to the agent that
   * does her work (`workerOf`), with her skill. It is a work (server/works.js): what the agent delivers can go on to
   * another persona. { ok, work, task, agent, office } or { ok: false, status, error }.
   */
  brief(id, { action = '', text = '', office = null, from, source = null, count = null } = {}) {
    return this.works.create({ plugin: id, action, text, office, by: from, from: source, count });
  }

  /** A work changed: its plugin hears it (`onWork`) and the browsers get it. */
  #workChanged(w) {
    if (!w) return;
    const live = this.live.get(w.plugin);
    if (live && typeof live.onWork === 'function') this.#safe(w.plugin, () => live.onWork(w));
    this.services.broadcast?.({ type: 'plugin', id: w.plugin, event: { kind: 'work', work: w.removed ? { id: w.id, removed: true } : this.works.view(this.store.getWork(w.id)) } });
  }

  /** What the clients see of each plugin. */
  list() {
    return [...this.found.values()].map((p) => {
      const st = this.state(p.id);
      const m = p.manifest;
      const on = this.live.has(p.id);
      return {
        id: p.id, version: m.version || '0.0.0', icon: m.icon || '🧩', name: localized(m.name) || p.id, description: localized(m.description),
        builtin: p.builtin, enabled: !!st.enabled, running: on, error: p.error || null,
        departments: this.departmentsOf(p.id).map((o) => o.id), chosen: Array.isArray(st.departments), kinds: m.departments?.kinds || [],
        agent: st.agent || null, workers: p.error ? [] : this.workers(p.id).map((a) => a.id),
        persona: this.persona(p.id), client: fs.existsSync(path.join(p.dir, 'client', 'index.js')),
        skills: this.#skills(p).map((s) => s.name), tables: this.tables(p.id),
        state: on ? this.#safe(p.id, () => this.live.get(p.id).snapshot?.()) ?? null : null,
      };
    });
  }

  /** Its own tables (plugin_<id>_…): what purge drops. */
  tables(id) {
    const prefix = `plugin_${String(id).replace(/-/g, '_')}_`;
    return this.store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND substr(name, 1, ?) = ?").all(prefix.length, prefix).map((r) => r.name);
  }

  // ---------------------------------------------------------------- on and off

  /** Finds the plugins and turns on the ones that are on (a built-in one met for the first time: on). */
  async start() {
    await this.discover();
    for (const p of this.found.values()) {
      if (p.error) continue;
      const known = !!this.store.getPlugin(p.id);
      if (!known) this.store.savePlugin(p.id, { enabled: !!p.builtin, departments: null });
      if (this.state(p.id).enabled) await this.#activate(p, { first: !known });
    }
    return this.list();
  }

  /** Turns a plugin on or off. { ok, plugin } or { ok: false, status, error }. */
  async setEnabled(id, on) {
    const p = this.found.get(id);
    if (!p) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    if (on && p.error) return { ok: false, status: 400, error: p.error };
    this.store.savePlugin(id, { enabled: !!on });
    if (on && !this.live.has(id)) { const r = await this.#activate(p, { first: false }); if (!r.ok) { this.store.savePlugin(id, { enabled: false }); return r; } }
    if (!on) await this.#deactivate(id);
    this.emit('change', id);
    return { ok: true, plugin: this.list().find((x) => x.id === id) };
  }

  /** The departments it works in (null: the ones of its kinds). */
  setDepartments(id, ids) {
    if (!this.found.has(id)) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    let list = null;
    if (Array.isArray(ids)) {
      const known = new Set(this.store.listOffices().map((o) => o.id));
      list = [...new Set(ids.map(String))];
      const bad = list.find((x) => !known.has(x));
      if (bad) return { ok: false, status: 400, error: t('err.unknownOffice', { office: bad }) };
    }
    this.store.savePlugin(id, { departments: list });
    if (this.live.has(id)) this.syncSkills(id);
    this.emit('change', id);
    return { ok: true, plugin: this.list().find((x) => x.id === id) };
  }

  /** Its persona's look over the plugin's own (only the keys a look has; null: back to the plugin's). */
  setPersona(id, look) {
    if (!this.found.has(id)) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    const clean = look && typeof look === 'object' ? Object.fromEntries(Object.entries(look).filter(([k, v]) => PERSONA_KEYS.includes(k) && v !== undefined && v !== null && v !== '').map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 80) : v])) : null;
    this.store.savePlugin(id, { persona: clean && Object.keys(clean).length ? clean : null });
    this.emit('change', id);
    return { ok: true, plugin: this.list().find((x) => x.id === id) };
  }

  /** Drops what a plugin that is off keeps: its tables, its folder and the host's row. */
  purge(id) {
    if (!this.found.has(id)) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    if (this.live.has(id)) return { ok: false, status: 409, error: t('plugin.err.purgeOn') };
    const tables = this.tables(id);
    for (const name of tables) this.store.db.exec(`DROP TABLE IF EXISTS "${name}"`);
    const dir = this.dataDir && path.join(this.dataDir, id);
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    this.store.savePlugin(id, { enabled: false, departments: null, persona: null });
    this.emit('change', id);
    return { ok: true, dropped: tables };
  }

  async #activate(p, { first }) {
    try {
      const mod = await this.#module(p);
      const ctx = this.#context(p);
      if (typeof mod.migrate === 'function') await mod.migrate(ctx, { first });
      const live = (typeof mod.setup === 'function' ? await mod.setup(ctx) : null) || {};
      this.live.set(p.id, live);
      p.error = null;
      this.syncSkills(p.id);
      return { ok: true };
    } catch (err) {
      p.error = err.message;
      this.log(`plugin ${p.id}: ${err.message}`);
      return { ok: false, status: 500, error: t('plugin.err.failed', { id: p.id, error: err.message }) };
    }
  }

  async #deactivate(id) {
    const live = this.live.get(id);
    if (!live) return;
    this.live.delete(id);
    try { await live.stop?.(); } catch (err) { this.log(`plugin ${id}: ${err.message}`); }
    this.syncSkills(id);
  }

  async stop() { this.stopped = true; this.works.close(); for (const id of [...this.live.keys()]) { const live = this.live.get(id); this.live.delete(id); try { await live.stop?.(); } catch { /* closing */ } } }

  // ---------------------------------------------------------------- what it lends a plugin

  /** What a found plugin gets lent (ctx), without turning it on: for its own tests and tools. */
  context(id) {
    const p = this.found.get(id);
    if (!p) throw new Error(t('plugin.err.unknown', { id }));
    return this.#context(p);
  }

  #context(p) {
    const id = p.id;
    const S = this.services;
    const table = `plugin_${id.replace(/-/g, '_')}_state`;
    let made = false;
    const kv = () => { if (!made) { this.store.db.exec(`CREATE TABLE IF NOT EXISTS "${table}" (key TEXT PRIMARY KEY, value TEXT NOT NULL)`); made = true; } };
    const host = this;
    return {
      id, dir: p.dir, manifest: p.manifest, options: { ...(p.manifest.options || {}), ...(this.options[id] || {}) },
      /** Its texts (plugins.<id>.…) and the office's. */
      t: (key, vars) => t(`plugins.${id}.${key}`, vars), tr: t,
      /** The database: its own tables are plugin_<id>_… (purge drops them). */
      db: this.store.db,
      /** A key → JSON value table of its own (plugin_<id>_state). */
      state: {
        get(key, fallback = null) { kv(); const r = host.store.db.prepare(`SELECT value FROM "${table}" WHERE key = ?`).get(String(key)); if (!r) return fallback; try { return JSON.parse(r.value); } catch { return fallback; } },
        set(key, value) { kv(); host.store.db.prepare(`INSERT INTO "${table}" (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`).run(String(key), JSON.stringify(value)); return value; },
      },
      /** Its folder for files (null with a database in memory). */
      dataDir: this.dataDir ? path.join(this.dataDir, id) : null,
      store: this.store, archive: S.archive, registry: S.registry, hub: S.hub, company: S.company,
      /** The departments it works in, and the agent of one (its first registered one). */
      departments: () => this.departmentsOf(id),
      /** The agent that does its work in a department (`workerOf`), or null. */
      agentOf: (office) => this.workerOf(id, office?.id || office || null).agent || null,
      /** Its persona's work (server/works.js): a brief of its own as a work, and the ones it has. */
      works: {
        create: (o = {}) => this.works.create({ ...o, plugin: id }),
        // any work (a post's images are the designer's): the works pass from one persona to the next
        get: (wid) => this.works.get(wid),
        list: (o = {}) => this.works.list({ plugin: id, ...o }),
      },
      persona: () => this.persona(id),
      /** Its folder files (tools/<id>.md…) changed: written again in its departments' folders. */
      resync: () => (this.live.has(id) ? this.syncSkills(id) : []),
      /** The tool kit (public/tool-kit.js): a tool of its own, checked and told to its agent. */
      kit: { cleanTool, toolOf, howTo },
      /** Its persona says something on its floors (and it goes to the log with `log`). */
      say: (text, extra = {}) => S.broadcast?.({ type: 'plugin', id, event: { kind: 'say', text, ts: Date.now(), ...extra } }),
      /** Anything for its browser part. */
      send: (event) => S.broadcast?.({ type: 'plugin', id, event }),
      /** Its state changed: the browsers get its snapshot again. */
      changed: () => S.broadcast?.({ type: 'plugin', id, event: { kind: 'state', state: this.#safe(id, () => this.live.get(id)?.snapshot?.()) ?? null } }),
      log: (text) => S.say?.(text),
      floor: (where, kind, extra) => S.floor?.(where, kind, extra),
      /** An address of its own on this office (its routes: /v1/plugins/<id>/api…). */
      url: (sub = '') => `${S.base?.() || 'http://127.0.0.1'}/v1/plugins/${id}/api${sub}`,
    };
  }

  #safe(id, fn) { try { return fn(); } catch (err) { this.log(`plugin ${id}: ${err.message}`); return undefined; } }

  // ---------------------------------------------------------------- its skills, in its departments' folders

  #skills(p) {
    const root = path.join(p.dir, 'skills');
    return ls(root).filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'SKILL.md'))).map((d) => ({ name: d.name, dir: path.join(root, d.name) }));
  }

  /**
   * Puts its skills in the folders of the agents that do its work (on: `workers`), and takes them away from every
   * other agent's folder (off, a department it left, another agent chosen). Only a skill folder with its mark (or
   * the archive's: the one the office installed before plugins) is written over; only one with its mark is taken
   * away. One of the project's own is left alone.
   */
  syncSkills(id) {
    const p = this.found.get(id);
    if (!p) return [];
    const want = new Set(this.live.has(id) ? this.workers(id).map((a) => a.id) : []);
    const out = [];
    for (const a of this.store.listAgents()) {
      const base = SKILL_DIR[a.harness];
      if (!base) continue;
      const on = want.has(a.id);
      for (const s of this.#skills(p)) {
        const to = path.join(a.path, base, s.name);
        const file = path.join(to, 'SKILL.md');
        const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
        const ours = cur !== null && (cur.includes(skillMark(id)) || cur.includes(ARCHIVE_MARK));
        try {
          if (on) {
            if (cur !== null && !ours) { out.push({ agent: a.id, skill: s.name, ok: false, reason: 'exists' }); continue; }
            copySkill(s.dir, to, id);
            out.push({ agent: a.id, skill: s.name, ok: true, action: 'installed' });
          } else if (ours && cur.includes(skillMark(id))) {
            fs.rmSync(to, { recursive: true, force: true });
            out.push({ agent: a.id, skill: s.name, ok: true, action: 'removed' });
          }
        } catch (err) { out.push({ agent: a.id, skill: s.name, ok: false, reason: 'error', error: err.message }); }
      }
      const f = this.#syncFolder(id, a, on);
      if (f) out.push(f);
    }
    return out;
  }

  /**
   * What its tools need in a department's folder (its `folder(agent)`: { doc, tools }): tools/<id>.md, the file its
   * skill reads (rewritten while it keeps its mark; one without it is yours and stays), each MCP tool's server in the
   * folder's MCP config, and the permissions they need in Claude Code. Off (or a department it left): its
   * tools/<id>.md goes away; an MCP server or a permission stays (they may be yours too).
   */
  #syncFolder(id, a, on) {
    const file = path.join(a.path, 'tools', `${id}.md`);
    const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    const ours = cur !== null && cur.startsWith(skillMark(id));
    try {
      if (!on) {
        if (!ours) return null;
        fs.rmSync(file, { force: true });
        if (!fs.readdirSync(path.dirname(file)).length) fs.rmdirSync(path.dirname(file));
        return { agent: a.id, file, ok: true, action: 'removed' };
      }
      const live = this.live.get(id);
      const want = typeof live?.folder === 'function' ? this.#safe(id, () => live.folder(a)) : null;
      if (!want?.doc) return null;
      if (cur !== null && !ours) return { agent: a.id, file, ok: false, reason: 'exists' };
      const text = `${skillMark(id)}\n${want.doc}\n`;
      if (cur !== text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
      const tools = (Array.isArray(want.tools) ? want.tools : []).filter(Boolean);
      for (const tool of tools) { const c = toolConnector(tool); if (c) installConnector(c, { dir: a.path, harness: a.harness }); }
      if (a.harness === 'claude-code') allowIn(a.path, [...new Set(tools.flatMap(toolAllows))]);
      return { agent: a.id, file, ok: true, action: cur === text ? 'same' : cur === null ? 'created' : 'updated' };
    } catch (err) { return { agent: a.id, file, ok: false, reason: 'error', error: err.message }; }
  }

  // ---------------------------------------------------------------- what the office asks of the plugins that are on

  /** The personas of the plugins that are on, with the departments they work in. */
  personas() {
    return [...this.live.keys()].map((id) => { const x = this.persona(id); return x && { ...x, offices: this.departmentsOf(id).map((o) => o.id) }; }).filter(Boolean);
  }

  /** The words that send an order of the executive floor to a department (its plugins' duties). */
  dutyWords(officeId) {
    const out = [];
    for (const id of this.live.keys()) {
      const words = this.found.get(id)?.manifest?.duties;
      if (Array.isArray(words) && this.departmentsOf(id).some((o) => o.id === officeId)) out.push(...words.map(String));
    }
    return out;
  }

  /** The MCP tools of the plugins that are on: [{ plugin, name, title, description, inputSchema }]. */
  tools() {
    const out = [];
    for (const [id, live] of this.live) {
      for (const x of Array.isArray(live.tools) ? live.tools : []) {
        if (!TOOL_NAME.test(String(x?.name || '')) || typeof x.run !== 'function') continue;
        out.push({ plugin: id, name: x.name, title: x.title || x.name, description: x.description || '', inputSchema: x.inputSchema || { type: 'object', properties: {} } });
      }
    }
    return out;
  }

  /** Runs a plugin's MCP tool: { ok, text, data } or { ok: false, status, error }. */
  async callTool(name, args = {}, meta = {}) {
    for (const [id, live] of this.live) {
      const x = (Array.isArray(live.tools) ? live.tools : []).find((y) => y.name === name);
      if (!x) continue;
      try { const r = await x.run(args || {}, meta); return { ok: true, plugin: id, text: r?.text ?? '', data: r?.data ?? null }; } catch (err) { return { ok: false, status: err.status || 400, error: err.message }; }
    }
    return { ok: false, status: 404, error: t('plugin.err.tool', { name }) };
  }

  /** A request to a plugin's own routes (/v1/plugins/<id>/api<path>): what its `route` answers, or null. */
  async route(id, req) {
    const live = this.live.get(id);
    if (!live) return { status: this.found.has(id) ? 409 : 404, json: { ok: false, error: t(this.found.has(id) ? 'plugin.err.off' : 'plugin.err.unknown', { id }) } };
    if (typeof live.route !== 'function') return null;
    return (await live.route(req)) || null;
  }

  /** A URL into the archive by the first plugin that takes it (a YouTube video's), or null. */
  async importUrl(url, opts = {}) {
    for (const live of this.live.values()) {
      if (typeof live.importUrl !== 'function') continue;
      const out = await live.importUrl(url, opts);
      if (out) return out;
    }
    return null;
  }

  /** An archive entry was saved: the plugins that listen hear it. */
  knowledge(entry, created) { for (const [id, live] of this.live) if (typeof live.onKnowledge === 'function') this.#safe(id, () => live.onKnowledge(entry, created)); }

  /** A file of a plugin the browser may load (its client, its texts, its assets), or null. */
  file(id, rel) {
    const p = this.found.get(id);
    if (!p || p.error || !SERVED.test(rel) || rel.includes('..')) return null;
    const file = path.resolve(p.dir, rel);
    return file.startsWith(path.resolve(p.dir) + path.sep) && fs.existsSync(file) ? file : null;
  }
}

/** Adds permissions to a folder's .claude/settings.json (never removes one, never breaks a file it cannot read). */
function allowIn(dir, allow) {
  if (!allow.length) return 'none';
  const file = path.join(dir, '.claude', 'settings.json');
  let data = {};
  if (fs.existsSync(file)) {
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return 'invalid'; }
  }
  const have = new Set(data.permissions?.allow || []);
  const missing = allow.filter((x) => !have.has(x));
  if (!missing.length) return 'same';
  data.permissions = { ...(data.permissions || {}), allow: [...have, ...missing] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return 'updated';
}

/** Copies a skill's folder, with the plugin's mark in its SKILL.md. */
function copySkill(from, to, id) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  for (const d of ls(from)) {
    const src = path.join(from, d.name), dst = path.join(to, d.name);
    if (d.isDirectory()) copySkill(src, dst, id);
    else if (d.name === 'SKILL.md') fs.writeFileSync(dst, markSkill(fs.readFileSync(src, 'utf8'), id));
    else fs.copyFileSync(src, dst);
  }
}
