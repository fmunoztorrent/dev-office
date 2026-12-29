// The plugin SDK: the one contract between Dev Team Office and its plugins. A plugin is a folder (plugin.json, a
// server part, a browser part, its texts and skills) that talks to the office only through this contract: the
// manifest it declares, the hooks it returns and the ports of the context it receives (index.d.ts has their types).
// Nothing here imports the office, and a plugin never needs to: its tests use ./testing.js instead.
//
// What is here:
//   SDK_VERSION                       the contract's version; a plugin says which one it was written for (plugin.json `sdk`)
//   definePlugin / defineClient /     identity helpers: they only give an editor the types (index.d.ts)
//   defineSource
//   checkNeeds(needs)                 what it needs of the computer: keys (only their names), programs, sites
//   checkManifest(manifest, { dir })  is plugin.json a valid one? { ok, errors, warnings }
//   checkServer(module) /             does a server part, a browser part, a data source driver keep the contract?
//   checkClient(module) /             { ok, errors } (the host refuses one that does not, and says why)
//   checkSource(driver)
//   checkPlugin(dir)                  all of a folder at once (scripts/check-plugin.mjs, `dev-team-office plugins check`)

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkScreen } from '../public/sdk/screen.js';

/** The contract's version. A plugin.json without `sdk` is taken as written for version 1. */
export const SDK_VERSION = 1;
export const PLUGIN_ID = /^[a-z][a-z0-9-]{1,39}$/;
/** What a server part may return from setup(ctx). Anything else is ignored (and checkServer warns). */
export const SERVER_HOOKS = ['route', 'tools', 'snapshot', 'importUrl', 'onKnowledge', 'onWork', 'folder', 'sources', 'ideas', 'request', 'stop'];
/** What a browser part may return from activate(ctx). */
export const CLIENT_HOOKS = ['settings', 'open', 'work', 'tip', 'onState', 'onWork', 'onEvent', 'deactivate'];
/** What a data source driver must have, and what it may. */
export const SOURCE_REQUIRED = ['kind', 'read'];
export const SOURCE_OPTIONAL = ['label', 'fields', 'check', 'describe', 'probe'];
/** What a plugin says it needs of the computer before it can work (plugin.json `needs`): it ends on screen, so it is short. */
export const NEEDS = { keys: 3, programs: 3, sites: 5, label: 40, help: 160 };
const LANGS = ['en', 'es'];

export const definePlugin = (server) => server;
export const defineClient = (client) => client;
export const defineSource = (driver) => driver;

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
// (what comes in a file may be anything: only a text is compared, and what is wrong is shown as it was written)
const like = (v, re) => typeof v === 'string' && re.test(v);
const as = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
const localized = (v) => isText(v) || (v && typeof v === 'object' && Object.values(v).some(isText));

/**
 * Checks what a plugin needs: { keys: [{ id, label, help?, url?, optional? }], programs: [{ id, url? }], sites: ['api.x.com'] }.
 * A key is only named here: its value is typed on the computer and never written in a file of the plugin.
 */
export function checkNeeds(needs, at = 'needs') {
  const errors = [];
  if (needs === undefined) return errors;
  if (!needs || typeof needs !== 'object' || Array.isArray(needs)) return [`${at}: an object { keys, programs, sites }`];
  for (const k of Object.keys(needs)) if (!['keys', 'programs', 'sites'].includes(k)) errors.push(`${at}.${k}: only keys, programs and sites`);
  const words = (v) => (v && typeof v === 'object' ? Object.values(v) : [v]);
  for (const [k, id] of [['keys', /^[a-z][a-z0-9-]{0,39}$/], ['programs', /^[a-zA-Z0-9][\w.+-]{0,39}$/]]) {
    const list = needs[k];
    if (list === undefined) continue;
    if (!Array.isArray(list)) { errors.push(`${at}.${k}: a list`); continue; }
    if (list.length > NEEDS[k]) errors.push(`${at}.${k}: ${NEEDS[k]} at most`);
    const ids = new Set();
    for (const [i, x] of list.entries()) {
      const here = `${at}.${k}[${i}]`;
      if (!x || typeof x !== 'object' || Array.isArray(x)) { errors.push(`${here}: an object`); continue; }
      if (!like(x.id, id)) errors.push(`${here}.id "${as(x.id)}"`);
      else if (ids.has(x.id)) errors.push(`${here}.id "${x.id}" twice`);
      ids.add(x.id);
      if (k === 'keys' && !localized(x.label)) errors.push(`${here}.label: what it is called, for the user`);
      for (const w of ['label', 'help']) if (x[w] !== undefined && (!localized(x[w]) || words(x[w]).some((v) => typeof v !== 'string' || v.length > NEEDS[w]))) errors.push(`${here}.${w}: a text of ${NEEDS[w]} letters at most`);
      if (x.url !== undefined && !like(x.url, /^https:\/\/[^\s"'<>]{3,300}$/)) errors.push(`${here}.url: an https address`);
      if (x.optional !== undefined && typeof x.optional !== 'boolean') errors.push(`${here}.optional: true or false`);
      for (const w of ['value', 'secret', 'key', 'token']) if (w in x) errors.push(`${here}.${w}: a key's value is never written here`);
    }
  }
  if (needs.sites !== undefined && (!Array.isArray(needs.sites) || needs.sites.length > NEEDS.sites || !needs.sites.every((x) => like(x, /^[a-z0-9.-]{3,100}$/)))) errors.push(`${at}.sites: up to ${NEEDS.sites} names like api.example.com`);
  return errors;
}

/**
 * Checks a plugin.json. `dir`: its folder, whose name must be its id.
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}
 */
export function checkManifest(m, { dir = null } = {}) {
  const errors = [], warnings = [];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { ok: false, errors: ['plugin.json: not an object'], warnings };
  if (!like(m.id, PLUGIN_ID)) errors.push(`id "${as(m.id)}": a-z, 0-9 and -, 2 to 40 characters, starting with a letter`);
  if (dir && m.id && m.id !== path.basename(dir)) errors.push(`id "${as(m.id)}" is not its folder's name (${path.basename(dir)})`);
  const sdk = m.sdk ?? 1;
  if (!Number.isInteger(sdk) || sdk < 1) errors.push(`sdk ${JSON.stringify(m.sdk)}: the contract's version, a whole number`);
  else if (sdk > SDK_VERSION) errors.push(`sdk ${sdk}: written for a newer office (this one speaks ${SDK_VERSION})`);
  if (m.version !== undefined && !like(m.version, /^\d+\.\d+\.\d+/)) errors.push(`version "${as(m.version)}": semver (1.0.0)`);
  if (m.version === undefined) warnings.push('version: without one, the browser may keep an old copy of its client');
  if (!localized(m.name)) errors.push('name: its name, as text or { en, es }');
  for (const k of ['name', 'description']) {
    if (m[k] && typeof m[k] === 'object') for (const l of LANGS) if (!isText(m[k][l])) warnings.push(`${k}.${l}: missing (the office speaks ${LANGS.join(' and ')})`);
  }
  if (m.persona !== undefined) {
    const p = m.persona;
    if (!p || typeof p !== 'object') errors.push('persona: an object { skill, look }');
    else {
      if (p.skill !== undefined && !like(p.skill, /^[a-z0-9][a-z0-9-]{0,59}$/)) errors.push(`persona.skill "${as(p.skill)}": a skill's name`);
      if (!p.look || !isText(p.look.name)) errors.push('persona.look.name: her name');
    }
  }
  if (m.departments !== undefined && (!m.departments || !Array.isArray(m.departments.kinds))) errors.push('departments: { kinds: [...] }');
  errors.push(...checkNeeds(m.needs));
  if (m.screen !== undefined) errors.push(...checkScreen(m.screen).errors);
  if (m.duties !== undefined && (!Array.isArray(m.duties) || !m.duties.every(isText))) errors.push('duties: a list of words');
  if (m.actions !== undefined) {
    if (!Array.isArray(m.actions)) errors.push('actions: a list');
    else {
      const ids = new Set();
      for (const [i, a] of m.actions.entries()) {
        const at = `actions[${i}]`;
        if (!a || typeof a !== 'object') { errors.push(`${at}: an object`); continue; }
        if (!like(a.id, /^[a-z][a-z0-9-]{0,39}$/)) errors.push(`${at}.id "${as(a.id)}"`);
        else if (ids.has(a.id)) errors.push(`${at}.id "${a.id}" twice`);
        ids.add(a.id);
        if (!localized(a.label)) errors.push(`${at}.label: its button's text`);
        if (a.own !== undefined && typeof a.own !== 'boolean') errors.push(`${at}.own: true when the plugin's own code does it (its request hook), not her agent`);
        if (a.own !== true && !localized(a.prompt)) errors.push(`${at}.prompt: what it asks her agent`);
        if (a.takes !== undefined && (!Array.isArray(a.takes) || !a.takes.every(isText))) errors.push(`${at}.takes: the kinds of work it starts from`);
        if (a.makes !== undefined && !isText(a.makes)) errors.push(`${at}.makes: the kind of work it makes`);
      }
    }
  }
  return { ok: !errors.length, errors, warnings };
}

/** Checks a server part's module (`export default { setup(ctx), migrate?(ctx) }`) without running it. */
export function checkServer(mod) {
  const errors = [], warnings = [];
  const def = mod?.default ?? mod;
  if (!def || typeof def !== 'object') return { ok: false, errors: ['server/index.js: export default { setup(ctx) }'], warnings };
  if (typeof def.setup !== 'function') errors.push('server: setup(ctx) is missing');
  if (def.migrate !== undefined && typeof def.migrate !== 'function') errors.push('server: migrate must be a function');
  return { ok: !errors.length, errors, warnings };
}

/** Checks what setup(ctx) returned: only known hooks, each of the right type. */
export function checkHooks(live, known = SERVER_HOOKS) {
  const errors = [], warnings = [];
  if (live == null) return { ok: true, errors, warnings };
  if (typeof live !== 'object') return { ok: false, errors: ['setup(ctx) returns an object of hooks (or nothing)'], warnings };
  for (const [k, v] of Object.entries(live)) {
    if (!known.includes(k)) { warnings.push(`hook "${k}" is not in the contract: the office ignores it`); continue; }
    if (k === 'tools' || k === 'sources') { if (!Array.isArray(v)) errors.push(`${k}: a list`); continue; }
    if (typeof v !== 'function') errors.push(`${k}: a function`);
  }
  return { ok: !errors.length, errors, warnings };
}

/** Checks a browser part's module (`export default { activate(ctx) }`). */
export function checkClient(mod) {
  const def = mod?.default ?? mod;
  const errors = [];
  if (!def || typeof def !== 'object' || typeof def.activate !== 'function') errors.push('client/index.js: export default { activate(ctx) }');
  return { ok: !errors.length, errors, warnings: [] };
}

/**
 * Checks a data source driver: { kind, read(config, query, io) → { ok, data, ... } }, plus its form (`fields`) and
 * an optional `check(config)` of the configuration.
 */
export function checkSource(d) {
  const errors = [], warnings = [];
  if (!d || typeof d !== 'object') return { ok: false, errors: ['a source driver is an object'], warnings };
  if (!like(d.kind, /^[a-z][a-z0-9-]{1,39}$/)) errors.push(`kind "${as(d.kind)}": a-z, 0-9 and -`);
  if (typeof d.read !== 'function') errors.push('read(config, query, io) is missing');
  if (d.check !== undefined && typeof d.check !== 'function') errors.push('check must be a function');
  if (d.fields !== undefined) {
    if (!Array.isArray(d.fields)) errors.push('fields: a list of { key, label, type }');
    else for (const f of d.fields) if (!f || !like(f.key, /^[a-zA-Z][\w]{0,39}$/)) errors.push(`fields: key "${as(f?.key)}"`);
  }
  if (!localized(d.label)) warnings.push('label: how it is called in the switch');
  return { ok: !errors.length, errors, warnings };
}

/** Checks a whole plugin folder (it imports its modules, but runs nothing). */
export async function checkPlugin(dir) {
  const out = { ok: true, errors: [], warnings: [] };
  const add = (r, where = '') => { out.errors.push(...r.errors.map((e) => `${where}${e}`)); out.warnings.push(...r.warnings.map((e) => `${where}${e}`)); };
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')); } catch (err) { return { ok: false, errors: [`plugin.json: ${err.message}`], warnings: [] }; }
  add(checkManifest(manifest, { dir }), 'plugin.json: ');
  const server = path.join(dir, 'server', 'index.js');
  if (fs.existsSync(server)) {
    try { add(checkServer(await import(pathToFileURL(server).href))); } catch (err) { out.errors.push(`server/index.js: ${err.message}`); }
  }
  const client = path.join(dir, 'client', 'index.js');
  if (fs.existsSync(client)) {
    // a browser module may touch `document` when it loads: only its shape is read, as text
    const text = fs.readFileSync(client, 'utf8');
    if (!/export\s+default\b/.test(text) || !/\bactivate\s*\(/.test(text)) out.errors.push('client/index.js: export default { activate(ctx) }');
  }
  for (const l of LANGS) if (!fs.existsSync(path.join(dir, 'locales', `${l}.js`))) out.warnings.push(`locales/${l}.js: missing`);
  const skills = path.join(dir, 'skills');
  if (fs.existsSync(skills)) {
    for (const s of fs.readdirSync(skills, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      if (!fs.existsSync(path.join(skills, s.name, 'SKILL.md'))) out.errors.push(`skills/${s.name}: no SKILL.md`);
    }
  }
  if (manifest?.persona?.skill && !fs.existsSync(path.join(skills, manifest.persona.skill, 'SKILL.md'))) out.warnings.push(`persona.skill "${manifest.persona.skill}": not in skills/`);
  out.ok = !out.errors.length;
  return out;
}
