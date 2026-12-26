// The sources of graphic add-ons (engines and themes, server/addons.js): a git repository or a folder of yours with
// them inside. It is how an engine that is not published gets to an office: whoever can read the repository can add it.
//
//   marketplace.json (optional)   { "name", "description", "engines": ["engines/voxel"], "themes": [] }
//   engines/<id>/, themes/<id>/   the add-ons, each one its folder; without the file above they are looked for here,
//                                 and a source may also be the folder of a single add-on
//
// A repository is cloned with your git, and your git's own access (an SSH key, a credential helper): the office asks for
// no password, keeps none and refuses an address that carries one. A folder is read where it is.
//
// Nothing happens by itself: a source is added, updated and removed when you say so, and installing copies the add-on to
// yours with the same checks as any folder (Addons.install). Removing a source leaves what you installed from it.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { t } from '../public/i18n.js';
import { ADDON_MARK, ADDON_TYPES, readAddon } from './addons.js';
import { insideDir } from './paths.js';

const GIT_TIMEOUT = 90_000;
const MAX_ITEMS = 100;
const fail = (status, error) => ({ ok: false, status, error });
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const isDir = (dir) => { try { return fs.statSync(dir).isDirectory(); } catch { return false; } };
const localized = (v, lang) => (v && typeof v === 'object' ? v[lang] ?? v.en ?? Object.values(v)[0] ?? '' : String(v ?? ''));

/**
 * What a source is, from what you wrote: { kind: 'git', source } (https://, ssh://, git@host:path, file:// or owner/repo on
 * GitHub) or { kind: 'folder', source } (absolute), or { error }. A folder that exists wins over owner/repo.
 */
export function parseSource(text, { home = os.homedir(), cwd = null } = {}) {
  const s = String(text ?? '').trim();
  if (!s || s.length > 500 || /[\s\0]/.test(s.replaceAll(' ', '')) || s.startsWith('-')) return { error: 'badSource' };
  if (/^(https|ssh|file):\/\//i.test(s)) {
    let url;
    try { url = new URL(s); } catch { return { error: 'badSource' }; }
    // a password or a token would end up in the office's database and in git's configuration
    if (url.password || (url.username && url.protocol !== 'ssh:') || url.search) return { error: 'credentials' };
    if (url.host.startsWith('-') || (url.protocol !== 'file:' && !url.host) || url.pathname.length < 2 || / /.test(s)) return { error: 'badSource' };
    return { kind: 'git', source: s };
  }
  if (/^[\w.-]+@[\w][\w.-]*:[\w~/][\w./~-]*$/.test(s)) return { kind: 'git', source: s };
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z]:[\\/]/i.test(s)) return { error: 'badSource' };
  const dir = s === '~' || s.startsWith('~/') ? path.join(home, s.slice(1)) : path.isAbsolute(s) ? s : cwd ? path.resolve(cwd, s) : null;
  if (dir && isDir(dir)) return { kind: 'folder', source: path.resolve(dir) };
  if (/^[\w][\w.-]*\/[\w][\w.-]*$/.test(s)) return { kind: 'git', source: `https://github.com/${s.replace(/\.git$/, '')}.git` };
  return { error: 'noSource' };
}

/** git, without a shell, a question or your repository's environment. Rejects with what it said. */
function runGit(args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|CONFIG)/.test(k)));
  Object.assign(env, { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ALLOW_PROTOCOL: 'https:ssh:file', GIT_SSH_COMMAND: `${env.GIT_SSH_COMMAND || 'ssh'} -oBatchMode=yes` });
  return new Promise((ok, no) => {
    execFile('git', args, { env, timeout: GIT_TIMEOUT, maxBuffer: 1024 * 1024 }, (err, out, said) => {
      if (!err) return ok(out);
      no(new Error(err.code === 'ENOENT' ? t('addons.err.noGit') : String(said || err.message).trim().split('\n').filter((l) => !/^Cloning into/.test(l)).join(' ').slice(0, 300) || err.message));
    });
  });
}

export class Marketplaces {
  #saved; #git; #busy = new Set();
  /**
   * @param base    the data folder: the repositories' copies go in <base>/marketplaces (null, with the database in memory: only folders)
   * @param addons  server/addons.js, what installs
   * @param saved   { get(), set(list) }: the sources, [{ id, kind, source, at }], kept by the store
   */
  constructor({ base = null, addons, saved, git = runGit }) { this.base = base; this.addons = addons; this.#saved = saved; this.#git = git; }

  get #root() { return this.base ? path.join(this.base, 'marketplaces') : null; }
  /** Where a source's add-ons are read from. */
  #dirOf(m) { return m.kind === 'folder' ? m.source : path.join(this.#root || os.tmpdir(), m.id); }

  /** The add-ons in a folder: [{ type, dir, manifest, error }]. Only what is really inside of it. */
  #read(root) {
    const said = readJson(path.join(root, 'marketplace.json')), out = [];
    if (!isDir(root)) return { said, items: out };
    const real = fs.realpathSync(root);
    for (const [type, T] of Object.entries(ADDON_TYPES)) {
      let dirs = Array.isArray(said?.[T.dir]) ? said[T.dir].filter((d) => typeof d === 'string') : null;
      if (!dirs) {
        const folder = path.join(root, T.dir);
        dirs = isDir(folder) ? fs.readdirSync(folder).filter((d) => !d.startsWith('.')).sort().map((d) => path.join(T.dir, d)) : [];
        if (fs.existsSync(path.join(root, T.manifest))) dirs.push('.');
      }
      for (const d of dirs.slice(0, MAX_ITEMS)) {
        const dir = path.resolve(root, d);
        if (!fs.existsSync(path.join(dir, T.manifest)) || !insideDir(fs.realpathSync(dir), real)) continue;
        const r = readAddon(type, dir);
        if (r.manifest?.id && !out.some((x) => x.type === type && x.manifest.id === r.manifest.id)) out.push({ type, dir, manifest: r.manifest, error: r.errors[0] || null });
      }
    }
    return { said, items: out };
  }

  /** What there is of an add-on here: 'new' | 'installed' | 'update' | 'taken' (the office's own, or a folder of yours). */
  #stateOf({ type, manifest }) {
    const x = this.addons.found.get(`${type}:${manifest.id}`);
    if (manifest.id === ADDON_TYPES[type].base || x?.builtin) return { state: 'taken', installed: null };
    if (!x) return { state: 'new', installed: null };
    if (!fs.existsSync(path.join(x.dir, ADDON_MARK))) return { state: 'taken', installed: x.manifest.version || '' };
    return { state: x.manifest.version === manifest.version ? 'installed' : 'update', installed: x.manifest.version || '' };
  }

  /** The sources with what each one has. */
  list(lang = 'en') {
    return this.#saved.get().map((m) => {
      const dir = this.#dirOf(m), { said, items } = this.#read(dir);
      return {
        id: m.id, kind: m.kind, source: m.source, at: m.at, name: localized(said?.name, lang).slice(0, 80) || m.id, description: localized(said?.description, lang).slice(0, 300),
        error: isDir(dir) ? null : t('addons.err.sourceGone', { source: m.source }),
        items: items.map((x) => ({
          type: x.type, id: x.manifest.id, name: localized(x.manifest.name, lang) || x.manifest.id, description: localized(x.manifest.description, lang), icon: x.manifest.icon || (x.type === 'theme' ? '🧑' : '🎨'),
          version: x.manifest.version || '', overrides: x.manifest.overrides || [], error: x.error, ...this.#stateOf(x),
        })),
      };
    });
  }

  #idFor(source) {
    const name = path.basename(source.replace(/[\\/]+$/, '').replace(/\.git$/, '')).split(':').pop().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 40) || 'source';
    const taken = new Set(this.#saved.get().map((m) => m.id));
    let id = name.length > 1 ? name : `${name}-source`;
    for (let n = 2, first = id; taken.has(id); n++) id = `${first}-${n}`;
    return id;
  }

  /** Clones into its place at the end: a clone that fails leaves the one there was. */
  async #clone(source, id) {
    const root = this.#root, tmp = path.join(root, `.${id}.${process.pid}.tmp`), dir = path.join(root, id);
    fs.mkdirSync(root, { recursive: true });
    fs.rmSync(tmp, { recursive: true, force: true });
    try {
      // links are written as plain files: nothing in it points out of it
      await this.#git(['-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null', 'clone', '--quiet', '--depth', '1', '--single-branch', '--no-tags', '--', source, tmp]);
      if (!this.#read(tmp).items.length) return fail(422, t('addons.err.empty', { source }));
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(tmp, dir);
      return { ok: true };
    } catch (err) {
      return fail(502, t('addons.err.clone', { source, error: err.message }));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }

  /** One thing at a time with each source. */
  async #alone(key, work) {
    if (this.#busy.has(key)) return fail(409, t('addons.err.busy'));
    this.#busy.add(key);
    try { return await work(); } finally { this.#busy.delete(key); }
  }

  /** Adds a source: { ok, id } or { ok: false, status, error }. */
  async add(text, { cwd = null } = {}) {
    const s = parseSource(text, { cwd });
    if (s.error) return fail(400, t(`addons.err.${s.error}`));
    const same = this.#saved.get().find((m) => m.source === s.source);
    if (same) return fail(409, t('addons.err.sourceThere', { id: same.id }));
    if (s.kind === 'git' && !this.#root) return fail(400, t('addons.err.noFolder'));
    return this.#alone(s.source, async () => {
      const id = this.#idFor(s.source);
      if (s.kind === 'folder') { if (!this.#read(s.source).items.length) return fail(422, t('addons.err.empty', { source: s.source })); } else {
        const out = await this.#clone(s.source, id);
        if (!out.ok) return out;
      }
      this.#saved.set([...this.#saved.get(), { id, kind: s.kind, source: s.source, at: Date.now() }]);
      return { ok: true, id };
    });
  }

  #find(id) { return this.#saved.get().find((m) => m.id === id) || null; }

  /** Brings what a repository has now (a folder is always as it is). What is installed is not touched. */
  async update(id) {
    const m = this.#find(id);
    if (!m) return fail(404, t('addons.err.noMarketplace', { id }));
    if (m.kind === 'folder') return isDir(m.source) ? { ok: true, id } : fail(404, t('addons.err.sourceGone', { source: m.source }));
    return this.#alone(m.source, async () => {
      const out = await this.#clone(m.source, id);
      if (!out.ok) return out;
      this.#saved.set(this.#saved.get().map((x) => (x.id === id ? { ...x, at: Date.now() } : x)));
      return { ok: true, id };
    });
  }

  /** Takes a source away, and the office's copy of its repository. Your folder, and what you installed, stay. */
  remove(id) {
    const m = this.#find(id);
    if (!m) return fail(404, t('addons.err.noMarketplace', { id }));
    if (this.#busy.has(m.source)) return fail(409, t('addons.err.busy'));
    if (m.kind === 'git' && this.#root) fs.rmSync(this.#dirOf(m), { recursive: true, force: true });
    this.#saved.set(this.#saved.get().filter((x) => x.id !== id));
    return { ok: true, id };
  }

  /** Which sources have an add-on: their ids. */
  having(type, id) { return this.#saved.get().filter((m) => this.#read(this.#dirOf(m)).items.some((x) => x.type === type && x.manifest.id === id)).map((m) => m.id); }

  /** Installs (or updates) one of a source's add-ons: what Addons.install says. */
  install(from, type, id) {
    const m = this.#find(from);
    if (!m) return fail(404, t('addons.err.noMarketplace', { id: from }));
    const x = Object.hasOwn(ADDON_TYPES, type) && this.#read(this.#dirOf(m)).items.find((i) => i.type === type && i.manifest.id === id);
    if (!x) return fail(404, t('addons.err.unknown', { id }));
    return this.addons.install(type, x.dir, { from: m.source });
  }
}
