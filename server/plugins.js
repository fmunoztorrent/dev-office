// Persona plugins: a character who brings a whole feature with them, like a WordPress plugin. You turn one on or
// off whenever you like (⚙ › Plugins, `dev-team-office plugins`, PUT /v1/plugins/<id>) and say in which
// departments it works; while it is on, its persona is on those floors, ready to be clicked.
//
// A plugin is a folder, and everything it needs is in it:
//
//   plugin.json              { id, version, name: {en, es}, description: {en, es}, icon, persona: { skill, look },
//                              departments: { kinds: [...] }, duties: [words], options: {...} }
// The contract is the plugin SDK (plugin-sdk/: index.d.ts, its checks and its test kit); docs/plugins.md tells it.
//
//   server/index.js          export default { setup(ctx) → { route, tools, snapshot, importUrl, onKnowledge, onWork, folder, sources, stop },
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
//
// One plugin, several personas: besides its own (slug ''), a plugin can have others (table plugin_personas). What
// makes a persona is her agent: her work goes to it, and it uses the connections it already has (its MCP servers,
// signed in with its own accounts: one community manager's Claude Code with one Buffer account, another's OpenCode
// with another). The office keeps no credentials of its own. Each persona has her name and look, her agent (never
// shared with another persona of the same plugin), her departments (null: the plugin's) and, only if she needs it,
// settings of her own (the plugin's state under her slug: ctx.as(slug).state; a plugin's tool falls back to its
// own persona's). Her tools file is tools/<id>.<slug>.md (her own's, tools/<id>.md).
//
// A character that changes while the office is open is brought up to date by itself (`look`): its folder, or the skill
// in its agent's folder, is another one, so its code is loaded again, the browsers get its new `rev` and the game shows
// it appear again.
//
// What you change of a character is yours, apart from what it brings (server/domain/own.js: the three layers), and kept
// in a repository (`own`). A skill in an agent's folder is only the two put together: what is changed there (by you, or
// by its agent when you ask it to be another way) is taken to yours, and no update of the plugin touches it.

import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { t, addLocales } from '../public/i18n.js';
import { localized, preflight } from './preflight.js';
import { SKILL_DIR, installConnector, connectorEntry, MCP_FILE } from './archive.js';
import { toolConnector, toolAllows, agyAllows, cleanTool, toolOf, howTo } from '../public/tool-kit.js';
import { Works, WORK_KIND } from './works.js';
import { departmentsDir } from './departments.js';
import { insideDir } from './paths.js';
import { LOOK_PALETTES } from '../public/sim.js';
import { ANTIGRAVITY_ALLOW_FILE } from '../integrations/common/devteam.mjs';
import { digest, glance, codeCopy, dropCopy, noteOf, writeNote, changedSince, readFiles, writeFiles } from './plugin-files.js';
import { changeOwn, backOwn, compose, split, ownRev, printOf, checkFiles } from './domain/own.js';
import { checkManifest, checkHooks, PLUGIN_ID as SDK_ID } from '../plugin-sdk/index.js';

export const BUILTIN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugins');
export const PLUGIN_ID = SDK_ID;
// an agent CLI installed on this machine, picked for a plugin's persona: `cli:<harness>` (pi, claude-code…)
const LOOK_MS = 2000; // how often the folders are looked at
const CLI_AGENT = /^cli:(claude-code|opencode|pi|codex|antigravity)$/;
const PERSONA_KEYS = ['name', 'sex', 'style', 'shirt', 'hair', 'glasses', 'skin', 'beard', 'personality', 'title', 'icon'];
const TOOL_NAME = /^[a-z][a-z0-9_]{1,63}$/;
// what of a plugin's folder the browser may load (never its server code)
const SERVED = /^(client|locales|assets)\/[\w./-]+\.(js|css|png|svg|jpg|webp|json)$/;

/** The mark of a skill a plugin installed: its folder can be taken away (and only then). */
export const skillMark = (id) => `<!-- dev-team-office plugin: ${id} -->`;
/** A persona's slug (the plugin's own is ''). */
const PERSONA_SLUG = /^[a-z0-9][a-z0-9-]{0,23}$/;
/** Another persona's own look, the same every time for her slug (her shirt, hair, skin and glasses). */
function variantOf(slug) {
  let h = 2166136261;
  for (const c of String(slug)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const pick = (list, k) => list[(h >>> k) % list.length];
  return { shirt: pick(LOOK_PALETTES.shirt, 0), hair: pick(LOOK_PALETTES.hair, 5), skin: pick(LOOK_PALETTES.skin, 10), glasses: ((h >>> 15) & 3) === 0 };
}
/** Where a persona's tools file goes, in her agent's folder. */
const toolsFile = (id, slug = '') => `${id}${slug ? `.${slug}` : ''}.md`;
const ARCHIVE_MARK = 'dev-team-office archive';

/** A SKILL.md with the plugin's mark after its front matter (so we know it is ours to update or take away). */
export function markSkill(text, id) {
  const src = String(text).replace(/\r\n/g, '\n');
  const m = src.match(/^---\n[\s\S]*?\n---\n/);
  return m ? `${m[0]}\n${skillMark(id)}\n${src.slice(m[0].length)}` : `${skillMark(id)}\n\n${src}`;
}

/** A module's address. One of yours may have been written again since (the workshop fixes it): the time it was, so it is read again. */
const fresh = (p, file) => `${pathToFileURL(file).href}${p.builtin ? '' : `?t=${Math.round(fs.statSync(file).mtimeMs)}`}`;
/** A skill's files, but for the blank lines the mark and yours leave around. */
const tidy = (files) => ({ ...files, 'SKILL.md': files['SKILL.md'].replace(/\n{2,}/g, '\n\n').trim() });
const ls = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

/** Its code (what runs in the office and in the browser), apart from what is only data (its plugin.json, its skills). */
const digestCode = (dir) => ['server', 'client', 'locales'].map((x) => digest(path.join(dir, x))).join('.');

/** Reads a plugin's folder: { ok, manifest } or { ok: false, error }. */
export function readManifest(dir) {
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')); } catch (err) { return { ok: false, error: `plugin.json: ${err.message}` }; }
  // the SDK's contract (plugin-sdk): the same check `dev-team-office plugins check` and scripts/check-plugin.mjs make
  const c = checkManifest(m, { dir });
  if (!c.ok) return { ok: false, error: `plugin.json: ${c.errors[0]}` };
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
  #addedMcp = new Set();   // dir\0harness\0name: MCP servers this office added to a folder's config
  #addedAllow = new Set(); // dir\0rule: Claude Code permission rules it added

  constructor({ store, dirs = null, dataDir = null, services = {}, options = {}, log = () => {} }) {
    super();
    const base = store.file && store.file !== ':memory:' ? path.dirname(store.file) : null;
    this.store = store;
    this.dirs = dirs || [BUILTIN_DIR, ...(base ? [path.join(base, 'plugins')] : [])];
    this.dataDir = dataDir !== null ? dataDir : base ? path.join(base, 'plugin-data') : null;
    this.services = services;
    this.options = options;
    this.log = log;
    this.keys = services.keys || null; // server/keys.js
    this.given = new Map();   // id → the values of its keys that it asked for (they never go out: #hide)
    this.found = new Map();   // id → { id, dir, manifest, builtin, error, module, locales }
    this.live = new Map();    // id → what its setup returned (it is on)
    this.own = services.own || store.records('own'); // what is yours of each one (server/domain/repository.js)
    this.edited = new Map();  // id → the installed skills somebody is changing, as they were in the last look
    // its persona's work, and how it passes to the next one
    this.works = new Works({ store, host: this, hub: services.hub || null });
    this.works.on('change', (w, extra) => this.#workChanged(w, extra));
  }

  // ---------------------------------------------------------------- finding them

  /** Looks for the plugins in its folders (the first one with an id wins: a built-in one cannot be replaced). */
  async discover() {
    this.found.clear();
    for (const [i, root] of this.dirs.entries()) {
      for (const d of ls(root).filter((x) => x.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
        await this.#meet(path.join(root, d.name), i === 0 && path.resolve(root) === path.resolve(BUILTIN_DIR));
      }
    }
    return [...this.found.keys()];
  }

  async #meet(dir, builtin) {
    if (!fs.existsSync(path.join(dir, 'plugin.json'))) return;
    const r = readManifest(dir);
    const id = r.ok ? r.manifest.id : path.basename(dir);
    if (this.found.has(id)) return;
    const p = { id, dir, manifest: r.manifest || { id }, builtin, error: r.ok ? null : r.error, module: null, rev: digest(dir), code: digestCode(dir), seen: glance(dir), from: dir };
    if (r.ok) await this.#loadLocales(p);
    this.found.set(id, p);
  }

  /** Where yours are (null, with a database in memory). */
  get home() { return this.dirs.find((d) => path.resolve(d) !== path.resolve(BUILTIN_DIR)) || null; }
  /** One that has just arrived in your folder (server/workshop.js): known from now on, and off. */
  async adopt(dir) { await this.#meet(dir, false); this.emit('change', path.basename(dir)); }
  /** …and one that goes back: it was never on. */
  forget(id) { if (this.live.has(id)) return; this.found.delete(id); this.emit('change', id); }
  /** One of its keys was given or taken away. */
  keysChanged(id) { this.given.delete(id); this.emit('change', id); }

  /** What it needs of the computer, and what is missing (server/preflight.js). */
  needs(id) { return preflight(this.found.get(id)?.manifest?.needs, { has: (k) => !!this.keys?.has(id, k), find: this.services.find }); }

  async #loadLocales(p) {
    const dicts = {};
    for (const lang of ['en', 'es']) {
      const file = path.join(p.from, 'locales', `${lang}.js`);
      if (!fs.existsSync(file)) continue;
      try { dicts[lang] = (await import(fresh(p, file))).default; } catch (err) { p.error = `locales/${lang}.js: ${err.message}`; }
    }
    addLocales(`plugins.${p.id}`, dicts);
  }

  async #module(p) {
    if (p.module) return p.module;
    const file = path.join(p.from, 'server', 'index.js');
    p.module = fs.existsSync(file) ? (await import(fresh(p, file))).default || {} : {};
    return p.module;
  }

  // ---------------------------------------------------------------- when one changes with the office open

  /** Which one of itself a persona is: another folder, or something else of yours, and she is not the same. */
  #revOf(id, slug = '') { return [this.found.get(id)?.rev, ownRev(this.ownOf(id, slug))].filter(Boolean).join('.'); }

  /** The skills somebody changed in its agents' folders since the office wrote them ('' when none). */
  #touched(id) {
    return [...this.#folders(id).keys()].filter(changedSince).map((dir) => `${dir}|${glance(dir)}`).join('\n');
  }

  /**
   * Looks at the folders once: a plugin that is another one (and stopped being written: the same in two looks) is
   * loaded again. One that comes with the office, by itself; one of yours with other code waits until you turn it off
   * and on, because the office does not run code nobody accepted. Returns the ids that changed.
   */
  async look() {
    if (this.looking || this.stopped) return [];
    this.looking = true;
    const out = [];
    try {
      for (const p of [...this.found.values()]) {
        if (this.stopped) break;
        const seen = glance(p.dir);
        if (seen && seen !== p.seen) {
          if (p.next !== seen) { p.next = seen; continue; } // still being written, maybe
          p.seen = seen;
          p.next = null;
          if (digest(p.dir) !== p.rev && await this.#renew(p, { ask: !p.builtin })) { out.push(p.id); this.emit('change', p.id); continue; }
        }
        const touched = this.live.has(p.id) ? this.#touched(p.id) : '';
        if (touched && this.edited.get(p.id) !== touched) { this.edited.set(p.id, touched); continue; } // still being written, maybe
        this.edited.delete(p.id);
        if (!touched || this.stopped) continue;
        const was = printOf(this.#owns(p.id));
        this.syncSkills(p.id);
        if (printOf(this.#owns(p.id)) !== was) { out.push(p.id); this.#tellOf(p, 'plugin.mine.taken', { name: localized(p.manifest.name) || p.id }); this.emit('change', p.id); }
      }
    } catch (err) { this.log(`plugins: ${err.message}`); } finally { this.looking = false; }
    return out;
  }

  /** Keeps looking, while the office is open. */
  watch(ms = LOOK_MS) {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.look(), ms);
    this.timer.unref?.();
  }

  /** A plugin as its folder is now. What does not load (it is half written, it has an error) leaves the one there was. */
  async #renew(p, { ask = false } = {}) {
    const name = localized(p.manifest?.name) || p.id, r = readManifest(p.dir), rev = digest(p.dir);
    if (!r.ok) { this.#tellOf(p, 'plugin.notRenewed', { name, error: r.error }); return false; }
    const code = digestCode(p.dir);
    if (ask && code !== p.code) { if (this.state(p.id).enabled) this.#tellOf(p, 'plugin.codeWaits', { name }); return false; }
    const next = { ...p, manifest: r.manifest, error: null, module: null, rev, code };
    next.from = codeCopy(p.dir);
    const was = this.live.has(p.id), on = was || (!!p.error && this.state(p.id).enabled); // (one that failed gets another try)
    try {
      await this.#loadLocales(next);
      if (next.error) throw new Error(next.error);
      if (on) await this.#module(next);
      if (this.stopped) throw new Error('closing');
      if (was) await this.#deactivate(p.id);
      this.found.set(p.id, next);
      if (on) { const out = await this.#activate(next, { first: false }); if (!out.ok) throw new Error(next.error); }
    } catch (err) {
      dropCopy(next.from);
      this.found.set(p.id, p);
      if (this.stopped) return false;
      await this.#loadLocales(p);
      if (was && !this.live.has(p.id)) await this.#activate(p, { first: false });
      this.#tellOf(p, 'plugin.notRenewed', { name, error: err.message });
      return false;
    }
    if (p.from !== p.dir) dropCopy(p.from);
    this.#tellOf(next, 'plugin.renewed', { name });
    return true;
  }

  /** Said in the office's log, for whoever is looking. */
  #tellOf(p, key, vars) { const text = t(key, vars); this.log(text); this.services.say?.(text); }

  // ---------------------------------------------------------------- its state (the host's table)

  /** On or off, its departments and its persona: what the table says, or what a plugin starts with. */
  state(id) {
    const p = this.found.get(id);
    const row = this.store.getPlugin(id);
    if (row) return row;
    return { id, enabled: !!p?.builtin && !p.error, departments: null, persona: null, known: false };
  }

  /** The departments it works in: the ones you chose, or (null) every department of its kinds. */
  departmentsOf(id, slug = '') {
    const offices = this.store.listOffices();
    const mine = slug ? this.store.getPluginPersona(id, slug) : null;
    if (Array.isArray(mine?.departments)) return offices.filter((o) => mine.departments.includes(o.id));
    const st = this.state(id);
    if (Array.isArray(st.departments)) return offices.filter((o) => st.departments.includes(o.id));
    const kinds = this.found.get(id)?.manifest?.departments?.kinds || [];
    const of = offices.filter((o) => kinds.includes(o.kind || 'dev'));
    // no department of its kinds (you removed them): it works by itself, on the company's first floor
    return of.length ? of : offices.slice(0, 1);
  }

  /**
   * An agent CLI installed on this machine, for one of its personas: `cli:<harness>` → a project of her own, a folder
   * the office makes (<plugin-agents>/<id>[.<slug>], next to its data) with that CLI registered there, on her first
   * department. The same folder and CLI again: the same agent. { ok, agentId } or { ok: false, status, error }.
   */
  #cliAgent(id, slug, value) {
    const harness = CLI_AGENT.exec(String(value || ''))?.[1];
    if (!harness) return { ok: true, agentId: value };
    if (!this.dataDir) return { ok: false, status: 400, error: t('plugin.err.noFolder') };
    const dir = path.join(path.dirname(this.dataDir), 'plugin-agents', slug ? `${id}.${slug}` : id);
    const had = this.store.listAgents().find((a) => a.harness === harness && insideDir(a.path, dir) && insideDir(dir, a.path));
    if (had) return { ok: true, agentId: had.id };
    fs.mkdirSync(dir, { recursive: true });
    const readme = path.join(dir, 'README.md');
    const who = this.persona(id, slug)?.look?.name || this.found.get(id)?.manifest?.name;
    if (!fs.existsSync(readme)) fs.writeFileSync(readme, `# ${localized(who) || id}

${t('plugin.agentFolder', { plugin: localized(this.found.get(id)?.manifest?.name) || id })}
`);
    const office = this.departmentsOf(id, slug)[0]?.id || this.store.listOffices()[0]?.id;
    const name = `${localized(who) || id} · ${harness}`.slice(0, 60);
    const register = this.services.register || ((x) => this.store.createAgent(x));
    const out = register({ name, path: dir, harness, office });
    return out.ok ? { ok: true, agentId: out.agent.id } : { ok: false, status: 400, error: out.error || '?' };
  }

  /**
   * A persona as the game draws it: { id: 'plugin:<id>' (another one: 'plugin:<id>:<slug>'), plugin, slug, skill,
   * topic, look }. The plugin's own by default; null for a slug it does not have.
   */
  persona(id, slug = '') {
    const p = this.found.get(id);
    const P = p?.manifest?.persona;
    if (!P) return null;
    const other = slug ? this.store.getPluginPersona(id, slug) : null;
    if (slug && !other) return null;
    const own = (other ? other.look : this.state(id).persona) || {};
    const T = (k) => t(`plugins.${id}.persona.${k}`);
    // the plugin's own icon is her badge in the game unless the persona (or you) gives her another
    const icon = P.icon || p?.manifest?.icon || '';
    // another persona is someone else at her own desk: unless you gave her a look, hers comes from her slug
    const look = { ...(icon ? { icon } : {}), ...(P.look || {}), ...(other ? variantOf(slug) : {}), title: T('title') === `plugins.${id}.persona.title` ? '' : T('title'), ...own };
    return { id: slug ? `plugin:${id}:${slug}` : `plugin:${id}`, plugin: id, slug, rev: this.#revOf(id, slug), skill: P.skill || null, topic: T('topic') === `plugins.${id}.persona.topic` ? '' : T('topic'), look, actions: this.actions(id) };
  }

  /**
   * All its personas: its own (slug '') first, then the others. Each: { slug, id, name, look, agent (the one you
   * chose, or null), worker (who does her work now, or null), departments }.
   */
  personasOf(id) {
    if (!this.found.has(id)) return [];
    return ['', ...this.store.listPluginPersonas(id).map((x) => x.slug)].map((slug) => {
      const agent = this.workerOf(id, null, slug).agent;
      const x = this.persona(id, slug);
      const chosen = slug ? this.store.getPluginPersona(id, slug).agent : this.state(id).agent;
      return {
        slug, id: x?.id || (slug ? `plugin:${id}:${slug}` : `plugin:${id}`), name: x?.look?.name || '', look: x?.look || {}, agent: chosen || null,
        mine: this.mineOf(id, slug), worker: agent?.id || null, harness: agent?.harness || null, departments: this.departmentsOf(id, slug).map((o) => o.id),
      };
    });
  }

  /**
   * Its persona's quick actions (plugin.json `actions`), each in the user's language: { id, label, prompt, takes,
   * makes, count }. `takes`: the kinds of work it can start from (another persona's: an article, a post…); `makes`:
   * the kind of work it gives; `count`: { max, prompt } when you say how many ("{n}" in its prompt).
   */
  /** The blocks of the screen it draws itself (plugin.json `screen`, public/sdk/screen.js), in your language; null: the game's own. */
  screen(id) {
    const blocks = this.found.get(id)?.manifest?.screen?.blocks;
    return Array.isArray(blocks) ? blocks.map((b) => ({ ...b, label: localized(b.label) || b.id })) : null;
  }
  actions(id) {
    const list = this.found.get(id)?.manifest?.actions;
    const kinds = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(String).filter((k) => WORK_KIND.test(k));
    return (Array.isArray(list) ? list : []).filter((a) => a && /^[a-z][\w-]{0,39}$/.test(String(a.id || ''))).map((a) => ({
      id: a.id, label: localized(a.label) || a.id, prompt: localized(a.prompt), own: !!a.own, takes: kinds(a.takes), makes: kinds(a.makes)[0] || 'work',
      count: a.count && Number(a.count.max) > 1 ? { max: Math.min(10, Math.round(Number(a.count.max))), prompt: localized(a.count.prompt) || '{n}' } : null,
    }));
  }

  /** Who can go on from a work of a kind: the actions of the plugins that are on that take it. */
  nextFor(kind) {
    const out = [];
    for (const id of this.live.keys()) {
      for (const a of this.actions(id)) {
        if (!a.takes.includes(kind)) continue;
        for (const slug of ['', ...this.store.listPluginPersonas(id).map((x) => x.slug)]) {
          out.push({ plugin: id, persona: slug, action: a.id, label: a.label, icon: this.found.get(id)?.manifest?.icon || '🧩', name: this.persona(id, slug)?.look?.name || '', count: a.count?.max || 0 });
        }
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
  workerOf(id, office = null, slug = '') {
    const mine = this.departmentsOf(id, slug);
    const dept = office ? mine.find((o) => o.id === office) : null;
    if (office && !dept) return { error: t('plugin.err.department', { id }), status: mine.length ? 400 : 409 };
    const agents = this.store.listAgents();
    const want = slug ? this.store.getPluginPersona(id, slug)?.agent : this.state(id).agent;
    const chosen = want && agents.find((a) => a.id === want);
    if (chosen) return { office: dept || mine.find((o) => o.id === chosen.office) || mine[0] || null, agent: chosen };
    // another persona works only with the agent you gave her (the department's would be her own persona's)
    if (slug) return { office: dept || mine[0] || null, agent: null };
    const home = departmentsDir(this.store);
    for (const o of dept ? [dept] : mine) {
      const here = agents.filter((a) => a.office === o.id);
      const agent = (home && here.find((a) => insideDir(a.path, home))) || ((o.kind || 'dev') !== 'dev' ? here[0] : null);
      if (agent) return { office: o, agent };
    }
    return { office: dept || mine[0] || null, agent: null };
  }

  /** The agents that do its work (every persona's, one per department, without repeating): where its skills go. */
  workers(id) { return [...new Map(this.seats(id).map((x) => [x.agent.id, x.agent])).values()]; }

  /** Who does each persona's work: [{ slug, agent }] (an agent does only one persona's work of a plugin). */
  seats(id) {
    const out = [], taken = new Set();
    for (const slug of ['', ...this.store.listPluginPersonas(id).map((x) => x.slug)]) {
      for (const o of this.departmentsOf(id, slug)) {
        const w = this.workerOf(id, o.id, slug);
        if (!w.agent || taken.has(w.agent.id)) continue;
        taken.add(w.agent.id);
        out.push({ slug, agent: w.agent });
      }
    }
    return out;
  }

  /** The agent is already another persona's (of this plugin): her name, or null. */
  #agentTaken(id, agentId, slug) {
    if (!agentId) return null;
    for (const x of this.personasOf(id)) if (x.slug !== slug && (x.agent === agentId || x.worker === agentId)) return x.name || x.slug || id;
    return null;
  }

  /** The agent that does its work (null: the department's own). Its skills move to it. */
  setAgent(id, agentId) {
    if (!this.found.has(id)) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    const cli = this.#cliAgent(id, '', agentId);
    if (!cli.ok) return cli;
    agentId = cli.agentId;
    const agent = agentId ? this.store.listAgents().find((a) => a.id === String(agentId)) : null;
    if (agentId && !agent) return { ok: false, status: 400, error: t('err.unknownAgent', { agent: agentId }) };
    const taken = this.#agentTaken(id, agent?.id, '');
    if (taken) return { ok: false, status: 409, error: t('plugin.err.agentTaken', { name: taken }) };
    this.store.savePlugin(id, { agent: agent?.id || null });
    if (this.live.has(id)) this.syncSkills(id);
    this.emit('change', id);
    return { ok: true, plugin: this.list().find((x) => x.id === id) };
  }

  // ---------------------------------------------------------------- its other personas

  /**
   * Another persona of the plugin: { slug?, name, look?, agent, departments? }. Her slug comes from her name if you
   * do not give it; her agent is required and cannot be another persona's of this plugin.
   * { ok, persona } or { ok: false, status, error }.
   */
  addPersona(id, b = {}) {
    if (!this.found.has(id)) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    if (!this.found.get(id).manifest?.persona) return { ok: false, status: 400, error: t('plugin.err.noPersona', { id }) };
    const name = String(b.name ?? b.look?.name ?? '').trim().slice(0, 40);
    if (!name) return { ok: false, status: 400, error: t('plugin.err.personaName') };
    const slug = String(b.slug || name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'persona');
    if (!PERSONA_SLUG.test(slug)) return { ok: false, status: 400, error: t('plugin.err.personaSlug', { slug }) };
    if (this.store.getPluginPersona(id, slug)) return { ok: false, status: 409, error: t('plugin.err.personaExists', { slug }) };
    if (this.store.listPluginPersonas(id).length >= 12) return { ok: false, status: 400, error: t('plugin.err.personaMax', { n: 12 }) };
    const checked = this.#personaPatch(id, slug, { ...b, look: { ...(b.look || {}), name } });
    if (!checked.ok) return checked;
    if (!checked.patch.agent) return { ok: false, status: 400, error: t('plugin.err.personaAgent') };
    this.store.savePluginPersona(id, slug, checked.patch);
    if (this.live.has(id)) this.syncSkills(id);
    this.emit('change', id);
    return { ok: true, persona: this.personasOf(id).find((x) => x.slug === slug) };
  }

  /** Changes another persona: { name?, look?, agent?, departments? }. */
  updatePersona(id, slug, b = {}) {
    if (!slug) return { ok: false, status: 400, error: t('plugin.err.personaOwn') };
    if (!this.store.getPluginPersona(id, slug)) return { ok: false, status: 404, error: t('plugin.err.personaUnknown', { slug }) };
    const cur = this.store.getPluginPersona(id, slug);
    const checked = this.#personaPatch(id, slug, { ...b, look: b.look || b.name !== undefined ? { ...cur.look, ...(b.look || {}), ...(b.name !== undefined ? { name: String(b.name).trim().slice(0, 40) } : {}) } : undefined });
    if (!checked.ok) return checked;
    if (checked.patch.look && !checked.patch.look.name) return { ok: false, status: 400, error: t('plugin.err.personaName') };
    if ('agent' in checked.patch && !checked.patch.agent) return { ok: false, status: 400, error: t('plugin.err.personaAgent') };
    this.store.savePluginPersona(id, slug, checked.patch);
    if (this.live.has(id)) this.syncSkills(id);
    this.emit('change', id);
    return { ok: true, persona: this.personasOf(id).find((x) => x.slug === slug) };
  }

  /** Removes another persona: her settings go with her; her works stay. */
  removePersona(id, slug) {
    if (!slug) return { ok: false, status: 400, error: t('plugin.err.personaOwn') };
    if (!this.store.deletePluginPersona(id, slug)) return { ok: false, status: 404, error: t('plugin.err.personaUnknown', { slug }) };
    const table = `plugin_${id.replace(/-/g, '_')}_state`;
    if (this.tables(id).includes(table)) this.store.db.prepare(`DELETE FROM "${table}" WHERE key LIKE ?`).run(`%@${slug}`);
    if (this.live.has(id)) this.syncSkills(id);
    this.emit('change', id);
    return { ok: true };
  }

  #personaPatch(id, slug, b) {
    const patch = {};
    if (b.look !== undefined) patch.look = Object.fromEntries(Object.entries(b.look || {}).filter(([k, v]) => PERSONA_KEYS.includes(k) && v !== undefined && v !== null && v !== '').map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 80) : v]));
    if (b.agent !== undefined) {
      // an agent CLI of this machine: her own folder and agent (a new persona's slug is already known here)
      const cli = this.#cliAgent(id, slug, b.agent);
      if (!cli.ok) return cli;
      b = { ...b, agent: cli.agentId };
      const agent = b.agent ? this.store.listAgents().find((a) => a.id === String(b.agent)) : null;
      if (b.agent && !agent) return { ok: false, status: 400, error: t('err.unknownAgent', { agent: b.agent }) };
      const taken = this.#agentTaken(id, agent?.id, slug);
      if (taken) return { ok: false, status: 409, error: t('plugin.err.agentTaken', { name: taken }) };
      patch.agent = agent?.id || null;
    }
    if (b.departments !== undefined) {
      if (b.departments !== null && !Array.isArray(b.departments)) return { ok: false, status: 400, error: t('err.unknownOffice', { office: String(b.departments) }) };
      const known = new Set(this.store.listOffices().map((o) => o.id));
      const list = b.departments === null ? null : [...new Set(b.departments.map(String))];
      const bad = list?.find((x) => !known.has(x));
      if (bad) return { ok: false, status: 400, error: t('err.unknownOffice', { office: bad }) };
      patch.departments = list;
    }
    return { ok: true, patch };
  }

  /**
   * A brief to its persona, from her floor: one of her actions (its prompt first) and what you wrote, to the agent that
   * does her work (`workerOf`), with her skill. It is a work (server/works.js): what the agent delivers can go on to
   * another persona. { ok, work, task, agent, office } or { ok: false, status, error }.
   */
  brief(id, { action = '', text = '', office = null, from, source = null, count = null, persona = '' } = {}) {
    // no action picked: asked in words, the same as from their chat
    const character = action ? '' : `plugin:${id}${persona ? `:${persona}` : ''}`;
    return this.works.create({ character, plugin: id, persona, action, text, office, by: from, from: source, count });
  }

  /** A work changed: its plugin hears it (`onWork`) and the browsers get it. */
  #workChanged(w, { said, seen } = {}) {
    if (!w) return;
    const work = w.removed ? { id: w.id, plugin: w.plugin, removed: true } : this.works.view(this.store.getWork(w.id));
    this.services.broadcast?.({ type: 'work', work });
    if (seen || w.plugin.includes(':')) return; // you saw it (the work is the same), or it is not a plugin's: whoever it is of hears it in server.js
    const live = this.live.get(w.plugin);
    if (live && typeof live.onWork === 'function') this.#safe(w.plugin, () => live.onWork(w));
    this.services.broadcast?.({ type: 'plugin', id: w.plugin, event: { kind: 'work', work, said } });
  }

  /** What the clients see of each plugin. */
  list() {
    return [...this.found.values()].map((p) => {
      const st = this.state(p.id);
      const m = p.manifest;
      const on = this.live.has(p.id);
      return {
        id: p.id, version: m.version || '0.0.0', rev: p.rev, icon: m.icon || '🧩', name: localized(m.name) || p.id, description: localized(m.description),
        builtin: p.builtin, enabled: !!st.enabled, running: on, error: p.error || null,
        departments: this.departmentsOf(p.id).map((o) => o.id), chosen: Array.isArray(st.departments), kinds: m.departments?.kinds || [],
        // workers: who does its own persona's work (each other persona's is in `personas`)
        agent: st.agent || null, workers: p.error ? [] : this.seats(p.id).filter((x) => !x.slug).map((x) => x.agent.id),
        persona: this.persona(p.id), personas: p.error ? [] : this.personasOf(p.id),
        // the other personas as the game draws them, each with the departments she works in (her desk is there)
        others: p.error ? [] : this.store.listPluginPersonas(p.id).map((x) => ({ ...this.persona(p.id, x.slug), offices: this.departmentsOf(p.id, x.slug).map((o) => o.id), worker: this.workerOf(p.id, null, x.slug).agent?.id || null })).filter((x) => x.id),
        client: fs.existsSync(path.join(p.dir, 'client', 'index.js')), needs: m.needs && !p.error ? this.needs(p.id) : null,
        skills: [...this.#skills(p).keys()], tables: this.tables(p.id),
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

  /** Drops department ids that no longer exist from explicit lists (an older deletion, or an imported database). */
  #cleanDepartments() {
    const known = new Set(this.store.listOffices().map((o) => o.id));
    for (const p of this.found.values()) {
      const st = this.store.getPlugin(p.id);
      if (st && Array.isArray(st.departments)) {
        const next = st.departments.filter((id) => known.has(id));
        if (next.length !== st.departments.length) this.store.savePlugin(p.id, { departments: next });
      }
      for (const x of this.store.listPluginPersonas(p.id)) {
        if (!Array.isArray(x.departments)) continue;
        const next = x.departments.filter((id) => known.has(id));
        if (next.length !== x.departments.length) this.store.savePluginPersona(p.id, x.slug, { departments: next });
      }
    }
  }

  /** Finds the plugins and turns on the ones that are on (a built-in one met for the first time: on). */
  async start() {
    await this.discover();
    this.#cleanDepartments();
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
    let p = this.found.get(id);
    if (!p) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    // it changed while it was on, or off: turning it on is accepting it as it is now
    if (on && !this.live.has(id) && digest(p.dir) !== p.rev) { await this.#renew(p); p = this.found.get(id); }
    if (on && p.error) return { ok: false, status: 400, error: p.error };
    const { missing } = on && !this.live.has(id) ? this.needs(id) : { missing: [] };
    if (missing.length) return { ok: false, status: 409, error: t('plugin.err.needs', { list: missing.map((x) => x.label).join(', ') }), missing };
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

  /**
   * A department was deleted (`raw`: what store.deleteOffice already detached from explicit lists). Returns
   * every plugin that was associated with it (explicitly or because it worked there automatically), with
   * its localized name and its personas' names, for the user's notice: [{ id, name, personas }].
   */
  officeDeleted(office, raw = []) {
    const kind = office?.kind || 'dev';
    const explicit = new Map((Array.isArray(raw) ? raw : []).map((x) => [x.id, x]));
    const out = [];
    for (const p of this.found.values()) {
      const st = this.store.getPlugin(p.id);
      const exp = explicit.get(p.id);
      const auto = !!st && st.departments === null && (p.manifest?.departments?.kinds || []).includes(kind);
      if (!exp && !auto) continue;
      const personas = (exp?.personas || []).map((slug) => this.persona(p.id, slug)?.look?.name || slug);
      out.push({ id: p.id, name: localized(p.manifest?.name) || p.id, personas });
    }
    return out;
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
    this.keys?.drop(id); // (it says nothing back: what is not there is already gone)
    for (const x of this.store.listPluginPersonas(id)) this.store.deletePluginPersona(id, x.slug);
    this.emit('change', id);
    return { ok: true, dropped: tables };
  }

  async #activate(p, { first }) {
    try {
      const mod = await this.#module(p);
      const ctx = this.#context(p);
      if (typeof mod.migrate === 'function') await mod.migrate(ctx, { first });
      const live = (typeof mod.setup === 'function' ? await mod.setup(ctx) : null) || {};
      const hooks = checkHooks(live);
      if (!hooks.ok) throw new Error(hooks.errors.join('; '));
      this.live.set(p.id, p.manifest.needs?.keys?.length ? this.#discreet(p.id, live) : live);
      p.error = null;
      this.syncSkills(p.id);
      return { ok: true };
    } catch (err) {
      p.error = err.message;
      this.log(`plugin ${p.id}: ${err.message}`);
      return { ok: false, status: 500, error: t('plugin.err.failed', { id: p.id, error: err.message }) };
    }
  }

  /** What a plugin says, without the values of its keys: it may put one in a text by mistake, or a service in its error. */
  #hide(id, v) {
    const values = [...(this.given.get(id) || [])];
    if (!values.length || v === undefined || v === null) return v;
    const text = JSON.stringify(v);
    const clean = values.reduce((s, x) => s?.split(JSON.stringify(x).slice(1, -1)).join('•••'), text);
    return clean === text || clean === undefined ? v : JSON.parse(clean);
  }

  /** The hooks of one that has keys, with everything that comes out of them looked at (#hide). */
  #discreet(id, live) {
    const hide = (v) => this.#hide(id, v);
    const over = (fn) => async (...a) => { try { return hide(await fn(...a)); } catch (err) { throw Object.assign(new Error(hide(String(err?.message ?? err))), { status: err?.status }); } };
    return {
      ...live,
      ...(live.route ? { route: over((q) => live.route(q)) } : {}),
      ...(live.request ? { request: over((q, line) => live.request(q, { ...line, progress: (x) => line.progress(hide(x)) })) } : {}),
      ...(live.snapshot ? { snapshot: () => hide(live.snapshot()) } : {}),
      ...(live.stop ? { stop: () => live.stop() } : {}),
      ...(live.tools ? { tools: live.tools.map((x) => ({ ...x, run: over((...a) => x.run(...a)) })) } : {}),
    };
  }

  async #deactivate(id) {
    const live = this.live.get(id);
    if (!live) return;
    this.live.delete(id);
    this.services.kernel?.drop(id);
    try { await live.stop?.(); } catch (err) { this.log(`plugin ${id}: ${err.message}`); }
    this.syncSkills(id);
  }

  async stop() { this.stopped = true; clearInterval(this.timer); for (const p of this.found.values()) if (p.from !== p.dir) dropCopy(p.from); this.works.close(); for (const id of [...this.live.keys()]) { const live = this.live.get(id); this.live.delete(id); try { await live.stop?.(); } catch { /* closing */ } } }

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
    // a persona's settings are her own keys in its table (`key@slug`); its own persona's, the plain keys
    const stateOf = (slug) => {
      const k = (key) => (slug ? `${key}@${slug}` : String(key));
      return {
        get(key, fallback = null) { kv(); const r = host.store.db.prepare(`SELECT value FROM "${table}" WHERE key = ?`).get(k(key)); if (!r) return fallback; try { return JSON.parse(r.value); } catch { return fallback; } },
        set(key, value) { kv(); host.store.db.prepare(`INSERT INTO "${table}" (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`).run(k(key), JSON.stringify(host.#hide(id, value))); return value; },
      };
    };
    const mine = (key) => !!p.manifest.needs?.keys?.some((x) => x.id === key);
    const out = (fn) => (...a) => fn(...a.map((x) => this.#hide(id, x)));
    return {
      id, dir: p.dir, manifest: p.manifest,
      /** The keys it named in `needs.keys`: what you typed on the computer (server/keys.js), or null. */
      keys: {
        has: (key) => mine(key) && !!this.keys?.has(id, key),
        get: async (key) => {
          const v = mine(key) ? await this.keys?.get(id, key) ?? null : null;
          if (v && v.length >= 6) this.given.set(id, (this.given.get(id) || new Set()).add(v));
          return v;
        },
      },
      options: { ...(p.manifest.options || {}), ...(this.options[id] || {}) },
      /** Its texts (plugins.<id>.…) and the office's. */
      t: (key, vars) => t(`plugins.${id}.${key}`, vars), tr: t,
      /** The database: its own tables are plugin_<id>_… (purge drops them). */
      db: this.store.db,
      /** A key → JSON value table of its own (plugin_<id>_state). Its own persona's settings. */
      state: stateOf(''),
      /** Its personas: [{ slug, id, name, look, agent, worker, departments }] (its own first, slug ''). */
      personas: () => this.personasOf(id),
      /**
       * Another persona of its own, made by the plugin (the product owner: one per product): { name, agent, look?,
       * departments?, slug? }, the same checks as ⚙ › Plugins (her agent cannot be another persona's). And removing one.
       */
      addPersona: (o = {}) => this.addPersona(id, o),
      removePersona: (slug) => this.removePersona(id, String(slug || '')),
      /**
       * One persona (null: a slug it does not have): { slug, persona(), state (her settings: her own keys in its
       * table), agentOf(office), departments() }. Its own is as('').
       */
      as: (slug = '') => {
        slug = String(slug || '');
        if (slug && !this.store.getPluginPersona(id, slug)) return null;
        return { slug, persona: () => this.persona(id, slug), state: stateOf(slug), agentOf: (office) => this.workerOf(id, office?.id || office || null, slug).agent || null, departments: () => this.departmentsOf(id, slug) };
      },
      /** Its folder for files (null with a database in memory). */
      dataDir: this.dataDir ? path.join(this.dataDir, id) : null,
      // ---- the SDK's ports (plugin-sdk/index.d.ts, PluginContext): what a plugin uses of the office, and nothing else
      /** The archive: what the company knows. */
      knowledge: {
        save: out((entry, opts) => S.archive.save(entry, opts)),
        get: (eid) => this.store.getKnowledge(eid),
        list: (q = {}) => this.store.listKnowledge(q),
        byOrigin: (origin) => this.store.findKnowledgeByOrigin(origin),
      },
      /** The company's departments: one by its id or name, or all. */
      office: (x) => this.store.getOffice(String(x)) || this.store.findOffice?.(String(x)) || null,
      offices: () => this.store.listOffices(),
      /**
       * The agents: the registered projects (a folder and the agent that works there), registering one, a prompt to
       * one (`registry.run`: straight to it, without the manager's review) and the tasks the office is following.
       * `intent`: whether a text asks something or asks for work; `answer`: a project's agent answers it, read-only and
       * in its folder, without a task.
       */
      agents: {
        list: () => S.registry.targets().filter((x) => x.registered).map(({ id, name, path: dir, harness, office, exists, available, sessions }) => ({ id, name, path: dir, harness, office, exists, available, live: sessions.some((s) => s.live) })),
        register: (o = {}) => (S.register ? S.register({ name: o.name, path: o.path, harness: o.harness, office: o.office }) : { ok: false, error: 'no registry' }),
        run: out((o) => S.registry.run(o)),
        intent: async (text) => {
          const out = await S.triage?.classify({ text, attached: false }).catch(() => null);
          return out?.ok ? { intent: out.intent, certain: out.confidence > 0 } : { intent: 'ask', certain: false };
        },
        answer: out(async ({ target, text, title, from, timeout } = {}) => {
          const a = this.store.listAgents().find((x) => x.id === target);
          if (!a || !S.launchers) return { ok: false, error: t('err.targetUnknown') };
          const out = await S.launchers.answer({ text, agent: a.harness, cwd: a.path, title, from, timeout }, { bin: a.bin || undefined });
          return out.ok ? { ok: true, answer: out.answer } : { ok: false, error: out.error };
        }),
        tasks: () => S.hub?.snapshot?.()?.tasks || [],
      },
      /** The data sources you plugged in (server/sources.js): read one as raw input for an action. */
      sources: {
        list: () => S.sources?.list?.() || [],
        read: (sid, q) => (S.sources ? S.sources.read(sid, q) : Promise.resolve({ ok: false, error: 'no sources' })),
      },
      // the office's internals: still here for old plugins, never part of the contract (they may change)
      store: this.store, archive: S.archive, registry: S.registry, hub: S.hub, company: S.company,
      get directives() { return S.directives; },
      /** The departments it works in, and the agent of one (its first registered one). */
      departments: () => this.departmentsOf(id),
      /** The agent that does its work in a department (`workerOf`), or null. */
      agentOf: (office) => this.workerOf(id, office?.id || office || null).agent || null,
      /** Its personas' work (server/works.js): a brief of its own as a work (`persona`: whose), and the ones it has. */
      works: {
        create: (o = {}) => this.works.create({ ...this.#hide(id, o), character: '', plugin: id, by: o.by ? String(o.by) : { kind: 'character', id: `plugin:${id}`, name: this.persona(id)?.look?.name || id } }),
        // any work (a post's images are the designer's): the works pass from one persona to the next
        get: (wid) => this.works.get(wid),
        list: (o = {}) => this.works.list({ plugin: id, ...o }),
      },
      persona: () => this.persona(id),
      /** Its folder files (tools/<id>.md…) changed: written again in its departments' folders. */
      resync: () => (this.live.has(id) ? this.syncSkills(id) : []),
      /** The tool kit (public/tool-kit.js): a tool of its own, checked and told to its agent. */
      kit: { cleanTool, toolOf, howTo },
      /** Its clock: fn every so many minutes while the plugin is on (the kernel's). Returns what stops it. */
      every: (minutes, fn) => S.kernel?.every(id, minutes, fn) || (() => {}),
      /** Tells you something: it waits for you in the office until you see it ({ title, items: [{ text, link }], urgent }). */
      notify: out(({ title, items = [], urgent = false, office = null } = {}) => { const who = this.persona(id)?.look?.name || p.manifest.id; return !!S.kernel?.notify({ crew: `plugin:${id}`, who, icon: p.manifest.icon || '🧩', title, items, urgent, office }); }),
      /** Its persona says something on its floors (and it goes to the log with `log`). */
      say: out((text, extra = {}) => S.broadcast?.({ type: 'plugin', id, event: { kind: 'say', text, ts: Date.now(), ...extra } })),
      /** Anything for its browser part. */
      send: out((event) => S.broadcast?.({ type: 'plugin', id, event })),
      /** Its state changed: the browsers get its snapshot again. */
      changed: () => S.broadcast?.({ type: 'plugin', id, event: { kind: 'state', state: this.#safe(id, () => this.live.get(id)?.snapshot?.()) ?? null } }),
      log: out((text) => S.say?.(text)),
      floor: (where, kind, extra) => S.floor?.(where, kind, extra),
      /** An address of its own on this office (its routes: /v1/plugins/<id>/api…). */
      url: (sub = '') => `${S.base?.() || 'http://127.0.0.1'}/v1/plugins/${id}/api${sub}`,
    };
  }

  #safe(id, fn) { try { return fn(); } catch (err) { this.log(`plugin ${id}: ${err.message}`); return undefined; } }

  // ---------------------------------------------------------------- its skills, in its departments' folders

  /** The ones it brings: name → its files. */
  #skills(p) {
    const root = path.join(p.dir, 'skills');
    return new Map(ls(root).filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'SKILL.md'))).map((d) => [d.name, readFiles(path.join(root, d.name))]));
  }

  /** What is yours of a persona, or null. */
  ownOf(id, slug = '') { return this.own.get(slug ? `${id}.${slug}` : id); }
  /** Whether something of it is as you wanted it, over what it brings. */
  changedOf(id) { return this.#owns(id).some(([, own]) => ownRev(own)); }
  #owns(id) { return ['', ...this.store.listPluginPersonas(id).map((x) => x.slug)].map((slug) => [slug, this.ownOf(id, slug)]).filter(([, own]) => own); }

  /** The same, as it is shown: { instructions, skills: [{ name, news }], at, undo }. `news`: the one it brings changed since. */
  mineOf(id, slug = '') {
    const own = this.ownOf(id, slug), brings = this.found.has(id) ? this.#skills(this.found.get(id)) : new Map();
    return {
      instructions: own?.instructions || '', at: own?.at || 0, undo: !!own?.before?.length,
      skills: Object.entries(own?.skills || {}).map(([name, x]) => ({ name, news: brings.has(name) && printOf(brings.get(name)) !== x.from })),
    };
  }

  /**
   * You change what is yours of a persona: { instructions } (what you want of her, over what she brings), { undo: true }
   * (as it was before the last change) or { original: true } (as she comes; what was yours can still be brought back).
   */
  setMine(id, slug = '', b = {}) {
    if (!this.found.has(id)) return { ok: false, status: 404, error: t('plugin.err.unknown', { id }) };
    if (slug && !this.store.getPluginPersona(id, slug)) return { ok: false, status: 404, error: t('plugin.err.personaUnknown', { slug }) };
    if (this.live.has(id)) this.syncSkills(id); // what was changed in the folders meanwhile, first
    const key = slug ? `${id}.${slug}` : id, own = this.ownOf(id, slug);
    if (b?.undo) {
      const back = backOwn(own, Date.now());
      if (!back) return { ok: false, status: 409, error: t('plugin.mine.noBefore') };
      this.own.save(back);
    } else {
      if (!b?.original && typeof b?.instructions !== 'string') return { ok: false, status: 400, error: t('plugin.mine.nothing') };
      const r = changeOwn(own, key, b.original ? { instructions: '', skills: {} } : { instructions: b.instructions.trim() }, Date.now());
      if (!r.ok) return { ok: false, status: 400, error: r.errors[0], errors: r.errors };
      if (r.changed) this.own.save(r.own);
    }
    if (this.live.has(id)) this.syncSkills(id);
    this.emit('change', id);
    return { ok: true, mine: this.mineOf(id, slug) };
  }

  /** What you want of a persona whose plugin brings no skill to say it in (it goes in her briefs). */
  wants(id, slug = '') {
    const own = this.ownOf(id, slug), p = this.found.get(id);
    return own?.instructions && p && !this.#skills(p).size && !Object.keys(own.skills).length ? own.instructions : '';
  }

  /** Every folder where a skill of its may be, in any agent: folder → { name, agent }. */
  #folders(id) {
    const p = this.found.get(id), out = new Map();
    const names = new Set([...this.#skills(p).keys(), ...this.#owns(id).flatMap(([, own]) => Object.keys(own.skills))]);
    for (const a of this.store.listAgents()) {
      const base = SKILL_DIR[a.harness];
      if (base) for (const name of names) { const dir = path.join(a.path, base, name); if (!out.has(dir)) out.set(dir, { name, agent: a.id }); }
    }
    return out;
  }

  /** A skill that was changed where it is installed is yours from now on. False when it cannot be kept (it stays there as it is). */
  #take(p, dir, name) {
    const note = noteOf(dir), key = String(note?.who || p.id), had = this.own.get(key);
    const now = readFiles(dir);
    if (typeof now['SKILL.md'] !== 'string') return true; // taken away: it comes back
    now['SKILL.md'] = now['SKILL.md'].replace(`\n${skillMark(p.id)}\n`, '');
    const { files, instructions } = split(now), brings = this.#skills(p).get(name);
    if (!checkFiles(files).ok) return false;
    const skills = { ...(had?.skills || {}) };
    const same = (x) => !!x && printOf(tidy(x)) === printOf(tidy(files));
    if (same(brings)) delete skills[name];
    else if (!same(skills[name]?.files)) skills[name] = { from: brings ? printOf(brings) : '', files };
    const r = changeOwn(had, key, { skills, ...(instructions === null ? {} : { instructions }) }, Date.now());
    if (r.ok && r.changed) this.own.save(r.own);
    return r.ok;
  }

  /**
   * Leaves in the folders of the agents that do its work (on: `workers`) its skills as they are for each persona: what
   * the plugin brings and what is yours, together. It takes them away from every other agent's folder (off, a
   * department it left, another agent chosen). What was changed in one of them is taken to yours first. Only a skill
   * folder with its mark (or the archive's: the one the office installed before plugins) is written over; only one with
   * its mark is taken away. One of the project's own is left alone.
   */
  syncSkills(id) {
    const p = this.found.get(id);
    if (!p) return [];
    const seats = this.live.has(id) ? this.seats(id) : [];
    const files = new Map(seats.map(({ agent: a, slug }) => [path.join(a.path, 'tools', toolsFile(id, slug)), { a, slug }]));
    const out = [], stuck = new Set();
    for (const [dir, { name }] of this.#folders(id)) {
      try { if (changedSince(dir) && !this.#take(p, dir, name)) stuck.add(dir); } catch (err) { stuck.add(dir); this.log(`plugin ${id}: ${err.message}`); }
    }
    // (by folder: two agents of one folder, one Claude Code and one OpenCode, share what is in it)
    const brings = this.#skills(p), want = new Map();
    for (const { agent: a, slug } of seats) {
      const own = this.ownOf(id, slug), base = SKILL_DIR[a.harness];
      if (base) for (const name of new Set([...brings.keys(), ...Object.keys(own?.skills || {})])) {
        const dir = path.join(a.path, base, name);
        if (!want.has(dir)) want.set(dir, { who: slug ? `${id}.${slug}` : id, files: compose(brings.get(name), own, name, t('plugin.mine.heading')) });
      }
    }
    for (const [to, { name, agent }] of this.#folders(id)) {
      const file = path.join(to, 'SKILL.md'), say = (x) => out.push({ agent, skill: name, ...x });
      try {
        const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
        const marked = !!cur?.includes(skillMark(id)), ours = marked || !!cur?.includes(ARCHIVE_MARK), w = want.get(to);
        if (stuck.has(to)) { say({ ok: true, action: 'kept' }); continue; }
        if (w) {
          if (cur !== null && !ours) { say({ ok: false, reason: 'exists' }); continue; }
          const from = printOf(w.files), note = noteOf(to);
          if (cur === null || note?.from !== from || note.who !== w.who) {
            writeFiles(to, { ...w.files, 'SKILL.md': markSkill(w.files['SKILL.md'], id) });
            writeNote(to, w.who, from);
          }
          say({ ok: true, action: 'installed' });
        } else if (marked) {
          fs.rmSync(to, { recursive: true, force: true });
          say({ ok: true, action: 'removed' });
        }
      } catch (err) { say({ ok: false, reason: 'error', error: err.message }); }
    }
    // each persona's tools file in her agent's folder; a marked one nobody wants any more goes
    for (const { agent: a, slug } of seats) { const f = this.#syncFolder(id, a, slug); if (f) out.push(f); }
    // what an earlier tool needed and none needs now (another tool picked, a plugin off) leaves each folder
    for (const dir of new Set(this.store.listAgents().map((a) => a.path))) { try { out.push(...this.#reconcile(dir)); } catch { /* the folder's own */ } }
    const dirs = new Set(this.store.listAgents().map((a) => path.join(a.path, 'tools')));
    const mine = new RegExp(`^${id.replace(/[-]/g, '\\-')}(\\.[a-z0-9-]+)?\\.md$`);
    for (const dir of dirs) {
      for (const name of ls(dir).filter((d) => d.isFile() && mine.test(d.name)).map((d) => d.name)) {
        const file = path.join(dir, name);
        if (files.has(file)) continue;
        try {
          if (!fs.readFileSync(file, 'utf8').startsWith(skillMark(id))) continue;
          fs.rmSync(file, { force: true });
          if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
          out.push({ file, ok: true, action: 'removed' });
        } catch (err) { out.push({ file, ok: false, reason: 'error', error: err.message }); }
      }
    }
    return out;
  }

  /**
   * What its tools need in a department's folder (its `folder(agent)`: { doc, tools }): tools/<id>.md, the file its
   * skill reads (rewritten while it keeps its mark; one without it is yours and stays), each MCP tool's server in the
   * folder's MCP config, and the permissions they need in Claude Code. Off (or a department it left): its
   * tools/<id>.md goes away; an MCP server or a permission stays (they may be yours too).
   */
  #syncFolder(id, a, slug = '') {
    const file = path.join(a.path, 'tools', toolsFile(id, slug));
    const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    const ours = cur !== null && cur.startsWith(skillMark(id));
    try {
      const live = this.live.get(id);
      // her persona: the plugin uses her settings (`as(slug)`); one that knows no personas, its own
      const want = typeof live?.folder === 'function' ? this.#safe(id, () => live.folder(a, this.context(id).as(slug))) : null;
      if (!want?.doc) return null;
      if (cur !== null && !ours) return { agent: a.id, file, ok: false, reason: 'exists' };
      const text = `${skillMark(id)}\n${want.doc}\n`;
      if (cur !== text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
      const tools = (Array.isArray(want.tools) ? want.tools : []).filter(Boolean);
      for (const tool of tools) {
        const c = toolConnector(tool);
        // what it adds is remembered: only that is taken back when no tool wants it (#reconcile)
        if (c && ['created', 'updated'].includes(installConnector(c, { dir: a.path, harness: a.harness }).action)) this.#addedMcp.add(`${a.path}\0${a.harness}\0${c.name}`);
      }
      if (a.harness === 'claude-code') for (const x of allowIn(a.path, [...new Set(tools.flatMap(toolAllows))])) this.#addedAllow.add(`${a.path}\0${x}`);
      return { agent: a.id, file, ok: true, action: cur === text ? 'same' : cur === null ? 'created' : 'updated' };
    } catch (err) { return { agent: a.id, file, ok: false, reason: 'error', error: err.message }; }
  }

  /**
   * What the tools of the plugins that are on want in a folder now: each harness's MCP servers ({ harness → { name →
   * entry } }) and permissions (Claude Code's, Antigravity's).
   */
  #wanted(dir) {
    const mcp = {}, claude = new Set(), agy = new Set();
    for (const id of this.live.keys()) {
      const live = this.live.get(id);
      if (typeof live?.folder !== 'function') continue;
      for (const { slug, agent } of this.seats(id)) {
        if (!insideDir(dir, agent.path) || !insideDir(agent.path, dir)) continue;
        const want = this.#safe(id, () => live.folder(agent, this.context(id).as(slug)));
        for (const tool of (Array.isArray(want?.tools) ? want.tools : []).filter(Boolean)) {
          const c = toolConnector(tool);
          if (c && MCP_FILE[agent.harness] && agent.harness !== 'codex') (mcp[agent.harness] ||= {})[c.name] = connectorEntry(c, agent.harness);
          if (agent.harness === 'claude-code') toolAllows(tool).forEach((x) => claude.add(x));
          if (agent.harness === 'antigravity') agyAllows(tool).forEach((x) => agy.add(x));
        }
      }
    }
    return { mcp, claude: [...claude], agy: [...agy] };
  }

  /**
   * A folder as its plugins' tools want it now. The office keeps what it wrote there (store.getWritten) and takes back
   * only that, when no tool wants it any more: an MCP server still as it wrote it, a permission rule it added. What you
   * wrote, or changed, stays. Antigravity's allow file is the office's own: it is written whole (gone when empty).
   */
  #reconcile(dir) {
    const out = [];
    const want = this.#wanted(dir);
    const had = this.store.getWritten(dir) || { mcp: {}, claude: [] };
    // Antigravity's own file: exactly what is wanted
    const agyFile = path.join(dir, ANTIGRAVITY_ALLOW_FILE);
    if (want.agy.length) allowAgy(dir, want.agy, { exact: true });
    else if (fs.existsSync(agyFile)) { fs.rmSync(agyFile, { force: true }); out.push({ file: agyFile, ok: true, action: 'removed' }); }
    // MCP servers it wrote that nobody wants, if they are still as it wrote them
    for (const [harness, names] of Object.entries(had.mcp || {})) {
      const file = path.join(dir, MCP_FILE[harness] || '');
      if (!MCP_FILE[harness] || harness === 'codex' || !fs.existsSync(file)) continue;
      let data;
      try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
      const key = harness === 'opencode' ? 'mcp' : 'mcpServers';
      let changed = false;
      for (const [name, entry] of Object.entries(names || {})) {
        if (want.mcp[harness]?.[name] || !data[key]?.[name] || JSON.stringify(data[key][name]) !== JSON.stringify(entry)) continue;
        delete data[key][name];
        changed = true;
        out.push({ file, server: name, ok: true, action: 'removed' });
      }
      if (!changed) continue;
      if (!Object.keys(data[key]).length) delete data[key];
      const rest = Object.keys(data).filter((k) => k !== '$schema');
      if (!rest.length) fs.rmSync(file, { force: true });
      else fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
    }
    // Claude Code's permission rules it added that nobody wants
    const gone = (had.claude || []).filter((x) => !want.claude.includes(x));
    if (gone.length) {
      const file = path.join(dir, '.claude', 'settings.json');
      try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        const allow = data.permissions?.allow;
        if (Array.isArray(allow) && allow.some((x) => gone.includes(x))) {
          data.permissions.allow = allow.filter((x) => !gone.includes(x));
          fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
          out.push({ file, ok: true, action: 'updated', removed: gone });
        }
      } catch { /* none, or not ours to fix */ }
    }
    // what it wrote this time: what is wanted and was not there before it (yours is never in the ledger)
    const mcp = {};
    for (const [harness, names] of Object.entries(want.mcp)) mcp[harness] = Object.fromEntries(Object.entries(names).filter(([n]) => had.mcp?.[harness]?.[n] || this.#wroteMcp(dir, harness, n, names[n])));
    const claude = want.claude.filter((x) => (had.claude || []).includes(x) || this.#addedAllow.has(`${dir}\0${x}`));
    this.store.setWritten(dir, { mcp, claude });
    return out;
  }

  /** An MCP server in a folder's config exactly as the office writes it (it wrote it, or it is the same). */
  #wroteMcp(dir, harness, name, entry) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, MCP_FILE[harness]), 'utf8'));
      return JSON.stringify(data[harness === 'opencode' ? 'mcp' : 'mcpServers']?.[name]) === JSON.stringify(entry) && this.#addedMcp.has(`${dir}\0${harness}\0${name}`);
    } catch { return false; }
  }

  // ---------------------------------------------------------------- what the office asks of the plugins that are on

  /**
   * What the tools of the plugins that are on need in a folder, for the agent of that harness who works there (one
   * of their personas' workers): Claude Code's or Antigravity's permission rules. The office passes them when it
   * launches that agent (Claude Code ignores a folder's own settings until you trust it; agy has none per folder).
   */
  allowsFor(dir, harness) {
    const out = new Set();
    if (!dir) return [];
    for (const id of this.live.keys()) {
      const live = this.live.get(id);
      if (typeof live?.folder !== 'function') continue;
      for (const { slug, agent } of this.seats(id)) {
        if (agent.harness !== harness || !insideDir(dir, agent.path) || !insideDir(agent.path, dir)) continue;
        const want = this.#safe(id, () => live.folder(agent, this.context(id).as(slug)));
        for (const tool of (Array.isArray(want?.tools) ? want.tools : []).filter(Boolean)) {
          (harness === 'antigravity' ? agyAllows(tool) : harness === 'claude-code' ? toolAllows(tool) : []).forEach((x) => out.add(x));
        }
      }
    }
    return [...out];
  }

  /** The data source drivers the plugins that are on bring (their `sources` hook). */
  sourceDrivers() { return [...this.live.values()].flatMap((live) => (Array.isArray(live?.sources) ? live.sources : [])); }

  /**
   * What the plugins that are on propose to do in a department (their `ideas` hook), for the office's own list
   * (server/ideas): given, it is a work of its persona, like one of her actions.
   */
  ideas(office) {
    return [...this.live].flatMap(([id, live]) => {
      if (typeof live?.ideas !== 'function' || !this.departmentsOf(id).some((o) => o.id === office)) return [];
      return (this.#safe(id, () => live.ideas({ office })) || []).filter((x) => x?.id && x.title && x.text).slice(0, 5).map((x) => ({
        id: `${id}:${x.id}`, who: this.persona(id, x.persona || '')?.look?.name || '', title: String(x.title), why: String(x.why || ''), check: !!x.check, weight: 40,
        action: { type: 'work', plugin: id, action: x.action || '', text: String(x.text), persona: x.persona || '' },
      }));
    });
  }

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

  /**
   * A file of a plugin the browser may load (its client, its texts, its assets), or null. `@<rev>/…` is the same file:
   * another address for each revision, so the browser reads all of its modules again when it changes.
   */
  file(id, path_) {
    const p = this.found.get(id), rel = String(path_).replace(/^@[\w.-]*\//, '');
    if (!p || p.error || !SERVED.test(rel) || rel.includes('..')) return null;
    const file = path.resolve(p.dir, rel);
    return file.startsWith(path.resolve(p.dir) + path.sep) && fs.existsSync(file) ? file : null;
  }
}

/** Adds permissions to a folder's .claude/settings.json (never removes one, never breaks a file it cannot read). */
/**
 * An Antigravity agent's permissions (ANTIGRAVITY_ALLOW_FILE in its folder: the office's own file), added to what is
 * there, or (`exact`) as they are now.
 */
function allowAgy(dir, allow, { exact = false } = {}) {
  if (!allow.length) return 'none';
  const file = path.join(dir, ANTIGRAVITY_ALLOW_FILE);
  let had = [];
  try { had = JSON.parse(fs.readFileSync(file, 'utf8')).allow || []; } catch { /* none yet */ }
  const next = exact ? [...allow] : [...had, ...allow.filter((x) => !had.includes(x))];
  if (JSON.stringify(next) === JSON.stringify(had)) return 'same';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ about: 'Written by Dev Team Office: what the tools of its plugins need when it launches Antigravity here.', allow: next }, null, 2)}\n`);
  return 'updated';
}

/** Returns the rules it added (the ones that were missing). */
function allowIn(dir, allow) {
  if (!allow.length) return [];
  const file = path.join(dir, '.claude', 'settings.json');
  let data = {};
  if (fs.existsSync(file)) {
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; }
  }
  const have = new Set(data.permissions?.allow || []);
  const missing = allow.filter((x) => !have.has(x));
  if (!missing.length) return [];
  data.permissions = { ...(data.permissions || {}), allow: [...have, ...missing] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return missing;
}
