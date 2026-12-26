// The graphic add-ons: the engines that draw the office (engines/<id>, engine.json) and the themes that say how its
// people look and who they are (themes/<id>, theme.json). Installed and turned on or off like the plugins, each one
// in its own folder with everything it needs, so a folder is all there is to share (docs/engines.md):
//
//   engine.json | theme.json   what it is (public/sdk/manifest.js checks it)
//   client/index.js            its code, for the browser: export default { create(host) }
//   assets/                    what it loads (images, models, sounds)
//
// One engine draws and one theme dresses at a time (prefs.engine, prefs.theme): turning one on turns the other off.
// With none on there is always the base: the `canvas` engine and the `pixel` theme, which cannot be uninstalled.
//
// Where they are: the ones that come with the office (`builtin`) and yours (<data folder>/engines, /themes), where
// `install` copies a folder. Uninstalling one of those copies deletes it (only with the office's mark); one that comes
// with the office, or a folder you put there yourself, is only set aside, and can be installed again.
//
// The office never runs an add-on's code: it reads its manifest and serves its files to the browser.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { t, getLanguage } from '../public/i18n.js';
import { registerTheme, unregisterTheme, PIXEL } from '../public/themes.js';
import { checkEngineManifest, checkThemeManifest } from '../public/sdk/manifest.js';
import { insideDir } from './paths.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ADDON_TYPES = {
  engine: { dir: 'engines', manifest: 'engine.json', base: 'canvas', check: checkEngineManifest },
  theme: { dir: 'themes', manifest: 'theme.json', base: PIXEL, check: checkThemeManifest },
};
/** The mark of a copy the office made (`install`): its folder can be deleted, and only then. */
export const ADDON_MARK = '.dev-team-office.json';
// what of its folder the browser may load
const SERVED = /^(client|assets)\/[\w./-]+\.(js|css|json|png|svg|jpg|webp|gif|glb|gltf|bin|wasm|woff2|mp3|ogg)$/;
const MAX_BYTES = 100 * 1024 * 1024;

const localized = (v) => (v && typeof v === 'object' ? v[getLanguage()] ?? v.en ?? Object.values(v)[0] ?? '' : String(v ?? ''));
const ls = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
const originOf = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, ADDON_MARK), 'utf8')).from || null; } catch { return null; } };
const fail = (status, error) => ({ ok: false, status, error });

/** Reads an add-on's folder: { ok, manifest, errors }. */
export function readAddon(type, dir) {
  const T = ADDON_TYPES[type];
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(dir, T.manifest), 'utf8')); } catch (err) { return { ok: false, manifest: null, errors: [`${T.manifest}: ${err.message}`] }; }
  const errors = T.check(manifest).errors.map((e) => `${T.manifest}: ${e}`);
  // an engine is its code; a theme may be only its cast (its people, drawn the engine's own way)
  if (type === 'engine' && !fs.existsSync(path.join(dir, 'client', 'index.js'))) errors.push('client/index.js: missing');
  return { ok: !errors.length, manifest, errors };
}

/** How much a folder weighs, and whether it has links (they could point anywhere: they are not copied). */
function weigh(dir) {
  let bytes = 0, links = false;
  for (const x of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (x.isSymbolicLink()) links = true;
    else if (x.isFile()) bytes += fs.statSync(path.join(x.parentPath, x.name)).size;
  }
  return { bytes, links };
}

export class Addons {
  #removed;
  /**
   * @param base     the data folder (yours go in <base>/engines and <base>/themes), or null (a database in memory: none)
   * @param removed  { get(), set(list) }: the ones set aside ('engine:plan'), kept by the store
   */
  constructor({ base = null, removed }) {
    this.base = base;
    this.#removed = removed;
    this.scan();
  }

  /** The folder where yours of a type go (null: nowhere, with the database in memory). */
  folder(type) { return this.base ? path.join(this.base, ADDON_TYPES[type].dir) : null; }

  /** Looks at its folders again (the first one with an id wins: one of the office's cannot be replaced). */
  scan() {
    const gone = [...(this.found?.keys() || [])];
    this.found = new Map(); // 'type:id' → { type, id, dir, manifest, builtin, error }
    for (const [type, T] of Object.entries(ADDON_TYPES)) {
      for (const [root, builtin] of [[path.join(ROOT, T.dir), true], [this.folder(type), false]]) {
        if (!root) continue;
        for (const d of ls(root).filter((x) => x.isDirectory() && !x.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name))) {
          const dir = path.join(root, d.name);
          if (!fs.existsSync(path.join(dir, T.manifest))) continue;
          const r = readAddon(type, dir);
          // its folder is its id: what installs, serves and uninstalls it goes by the folder
          const error = r.errors[0] || (r.manifest.id !== d.name ? `${T.manifest}: id "${r.manifest.id}" must be the folder's name (${d.name})` : null);
          const key = `${type}:${d.name}`;
          if (d.name === PIXEL && type === 'theme') continue;
          if (!this.found.has(key)) this.found.set(key, { type, id: d.name, dir, manifest: r.manifest || { id: d.name }, builtin, error });
        }
      }
    }
    this.#syncThemes(gone);
  }

  /** The themes' casts, for whoever names the people in this process (the server, the terminal). */
  #syncThemes(before = []) {
    for (const x of this.found.values()) if (x.type === 'theme') { if (this.usable('theme', x.id)) registerTheme(x.manifest); else unregisterTheme(x.id); }
    for (const key of before) if (key.startsWith('theme:') && !this.found.has(key)) unregisterTheme(key.slice(6));
  }

  installed(type, id) { return id === ADDON_TYPES[type].base || (this.found.has(`${type}:${id}`) && !this.#removed.get().includes(`${type}:${id}`)); }
  /** Whether it can be turned on: installed and without errors. The base always can. */
  usable(type, id) { return id === ADDON_TYPES[type].base || (this.installed(type, id) && !this.found.get(`${type}:${id}`).error); }
  /** The ids there are of a type, the base first (installed or not). */
  ids(type) { const base = ADDON_TYPES[type].base; return [base, ...[...this.found.values()].filter((x) => x.type === type && x.id !== base).map((x) => x.id)]; }

  /** What the interfaces see of each one of a type. `active`: the id of the one that is on. */
  list(type, active = null) {
    const base = ADDON_TYPES[type].base;
    return this.ids(type).map((id) => {
      const x = this.found.get(`${type}:${id}`);
      const m = x?.manifest || {};
      return {
        id, type, version: m.version || '', icon: m.icon || (type === 'theme' ? '🧑' : '🎨'), name: localized(m.name) || (id === PIXEL ? t('addons.pixel.name') : id),
        description: localized(m.description) || (id === PIXEL ? t('addons.pixel.description') : ''), author: m.author || '', license: m.license || '', homepage: m.homepage || '',
        preview: x && m.preview ? `/${ADDON_TYPES[type].dir}/${id}/${m.preview}` : null,
        base: id === base, builtin: x ? x.builtin : true, installed: this.installed(type, id), active: id === active, error: x?.error || null,
        from: x && !x.builtin ? originOf(x.dir) : null,
        client: !!x && fs.existsSync(path.join(x.dir, 'client', 'index.js')),
        ...(type === 'engine' ? { views: m.views || [], context: m.context || '2d', sdk: m.sdk || 1, overrides: m.overrides || [], look: m.look ? `/engines/${id}/${m.look}?v=${encodeURIComponent(m.version || '')}` : null } : { cast: m.cast || {} }),
      };
    });
  }

  /** Installs again one that was set aside. { ok } or { ok: false, status, error }. */
  restore(type, id) {
    if (id !== ADDON_TYPES[type].base && !this.found.has(`${type}:${id}`)) return fail(404, t('addons.err.unknown', { id }));
    this.#removed.set(this.#removed.get().filter((x) => x !== `${type}:${id}`));
    this.#syncThemes();
    return { ok: true, id };
  }

  /**
   * Installs one from a folder: checked and copied to yours. The same id again updates it, if the office made that
   * copy; never over one of the office's or a folder of yours. `from`: the source it came from (marketplaces.js). { ok, id, updated } or { ok: false, status, error }.
   */
  install(type, from, { from: origin = null } = {}) {
    const root = this.folder(type);
    if (!root) return fail(400, t('addons.err.noFolder'));
    const src = path.resolve(String(from));
    const r = readAddon(type, src);
    if (!r.ok) return fail(400, r.errors.join('; '));
    const id = r.manifest.id;
    if (id === ADDON_TYPES[type].base || this.found.get(`${type}:${id}`)?.builtin) return fail(409, t('addons.err.builtin', { id }));
    const dir = path.join(root, id);
    // it is already there: nothing to copy
    if (fs.existsSync(dir) && insideDir(src, dir) && insideDir(dir, src)) { this.scan(); return { ...this.restore(type, id), updated: false }; }
    const updated = fs.existsSync(dir);
    if (updated && !fs.existsSync(path.join(dir, ADDON_MARK))) return fail(409, t('addons.err.yours', { dir }));
    const w = weigh(src);
    if (w.links) return fail(400, t('addons.err.links'));
    if (w.bytes > MAX_BYTES) return fail(400, t('addons.err.big', { mb: MAX_BYTES / 1024 / 1024 }));
    // copied next to it and put in place at the end: a copy that fails half way leaves the old one
    const tmp = path.join(root, `.${id}.${process.pid}.tmp`);
    try {
      fs.mkdirSync(root, { recursive: true });
      fs.cpSync(src, tmp, { recursive: true, filter: (f) => !['node_modules', '.git'].includes(path.basename(f)) });
      fs.writeFileSync(path.join(tmp, ADDON_MARK), `${JSON.stringify({ type, id, version: r.manifest.version, ...(origin && { from: origin }) }, null, 2)}\n`);
      if (updated) fs.rmSync(dir, { recursive: true });
      fs.renameSync(tmp, dir);
    } catch (err) {
      fs.rmSync(tmp, { recursive: true, force: true });
      return fail(500, t('err.saveFailed', { error: err.message }));
    }
    this.scan();
    return { ...this.restore(type, id), updated };
  }

  /** Uninstalls one: a copy the office made is deleted; the others are set aside. Never the base. */
  uninstall(type, id) {
    if (id === ADDON_TYPES[type].base) return fail(409, t('addons.err.base', { id }));
    const x = this.found.get(`${type}:${id}`);
    if (!x) return fail(404, t('addons.err.unknown', { id }));
    const copy = !x.builtin && fs.existsSync(path.join(x.dir, ADDON_MARK));
    if (copy) {
      try { fs.rmSync(x.dir, { recursive: true }); } catch (err) { return fail(500, t('err.saveFailed', { error: err.message })); }
      this.#removed.set(this.#removed.get().filter((k) => k !== `${type}:${id}`));
    } else this.#removed.set([...new Set([...this.#removed.get(), `${type}:${id}`])]);
    this.scan();
    return { ok: true, id, deleted: copy };
  }

  /** A file of an installed add-on the browser may load, or null. */
  file(type, id, rel) {
    const x = this.found.get(`${type}:${id}`);
    if (!x || !this.usable(type, id) || !SERVED.test(rel) || rel.split('/').includes('..')) return null;
    const file = path.join(x.dir, rel);
    return fs.existsSync(file) && insideDir(fs.realpathSync(file), x.dir) ? file : null;
  }
}
