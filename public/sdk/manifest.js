// The manifests of the graphic add-ons: what a folder must say of itself to be installed (engine.json, theme.json).
// Plain checks over plain data, without files or DOM: the office (server/addons.js), the CLI (`engines check`) and
// the tests make the same ones, and a marketplace can too.
//
//   engines/<id>/engine.json   { id, sdk, version, icon, name, description, author?, license?, homepage?, preview?,
//                                views: [ids], context?: '2d' | 'webgl' | 'webgl2',
//                                overrides?: [parts of the interface it brings its own of], look?: 'client/….css' }
//   themes/<id>/theme.json     { id, sdk, version, icon, name, description, …, cast: { everyone?, team?, visitors?,
//                                expert?, newcomers? } }
//
// name and description: a text, or one per language ({ en, es }). The code of both goes in client/index.js.

import { OVERRIDES } from '../interface.js';

export const ADDON_SDK = 1;
export const ADDON_ID = /^[a-z][a-z0-9-]{1,30}$/;
export const CONTEXTS = ['2d', 'webgl', 'webgl2'];
export const CAST_TEAM = ['manager', 'frontend', 'backend', 'qa'];
export const CAST_VISITORS = ['devops', 'security'];

const COLOR = /^#[0-9a-f]{6}$/i;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const like = (v, re) => typeof v === 'string' && re.test(v); // (what comes in a file may be anything)
const text = (v) => (typeof v === 'string' && v.trim().length > 0 && v.length <= 400);
const localizedText = (v) => text(v) || (isObj(v) && text(v.en) && Object.values(v).every(text));

function common(m, errors) {
  if (!isObj(m)) { errors.push('it must be an object'); return false; }
  if (!like(m.id, ADDON_ID)) errors.push('id: lowercase letters, digits and dashes, starting with a letter');
  if (!Number.isInteger(m.sdk) || m.sdk < 1) errors.push('sdk: the version of the SDK it was written for (1)');
  else if (m.sdk > ADDON_SDK) errors.push(`sdk: it was written for SDK ${m.sdk}; this office has ${ADDON_SDK}`);
  if (!like(m.version, VERSION)) errors.push('version: like 1.0.0');
  if (!localizedText(m.name)) errors.push('name: a text, or { en, es }');
  if (!localizedText(m.description)) errors.push('description: a text, or { en, es }');
  for (const k of ['icon', 'author', 'license']) if (m[k] !== undefined && !text(m[k])) errors.push(`${k}: a text`);
  if (m.homepage !== undefined && !like(m.homepage, /^https?:\/\/\S+$/)) errors.push('homepage: an http(s) address');
  if (m.preview !== undefined && !like(m.preview, /^assets\/[\w./-]+\.(png|jpg|webp|svg)$/)) errors.push('preview: an image in assets/');
  return true;
}

/** Checks an engine.json: { ok, errors: [text] }. */
export function checkEngineManifest(m) {
  const errors = [];
  if (common(m, errors)) {
    if (!Array.isArray(m.views) || !m.views.length || m.views.some((v) => !like(v, ADDON_ID))) errors.push('views: a list of ids (the first is its default)');
    if (m.overrides !== undefined && (!Array.isArray(m.overrides) || m.overrides.some((o) => typeof o !== 'string' || !Object.hasOwn(OVERRIDES, o)))) errors.push(`overrides: a list of ${Object.keys(OVERRIDES).join(', ')}`);
    if (m.look !== undefined && !like(m.look, /^client\/[\w./-]+\.css$/)) errors.push('look: a stylesheet in client/');
    if (Array.isArray(m.overrides) && m.overrides.includes('look') !== (m.look !== undefined)) errors.push('look: the stylesheet and «look» in overrides go together');
    if (m.context !== undefined && !CONTEXTS.includes(m.context)) errors.push(`context: ${CONTEXTS.join(', ')}`);
  }
  return { ok: !errors.length, errors };
}

function checkLook(where, look, errors) {
  if (!isObj(look)) { errors.push(`${where}: an object`); return; }
  for (const k of ['shirt', 'pants', 'hair', 'skin', 'eyes']) if (look[k] !== undefined && !like(look[k], COLOR)) errors.push(`${where}.${k}: a color like #22a68e`);
  for (const k of ['long', 'beard', 'glasses']) if (look[k] !== undefined && typeof look[k] !== 'boolean') errors.push(`${where}.${k}: true or false`);
  if (look.sex !== undefined && !['f', 'm'].includes(look.sex)) errors.push(`${where}.sex: f or m`);
  if (look.name !== undefined && (!text(look.name) || look.name.length > 40)) errors.push(`${where}.name: up to 40 characters`);
}

/** Checks a theme.json: { ok, errors: [text] }. */
export function checkThemeManifest(m) {
  const errors = [];
  if (common(m, errors)) {
    if (!isObj(m.cast)) errors.push('cast: who its people are ({ team, visitors, expert, newcomers })');
    else {
      for (const [group, ids] of [['team', CAST_TEAM], ['visitors', CAST_VISITORS]]) {
        if (m.cast[group] === undefined) continue;
        if (!isObj(m.cast[group])) { errors.push(`cast.${group}: an object, by role`); continue; }
        for (const [role, look] of Object.entries(m.cast[group])) {
          if (!ids.includes(role)) errors.push(`cast.${group}.${role}: not a role (${ids.join(', ')})`);
          else checkLook(`cast.${group}.${role}`, look, errors);
        }
      }
      for (const k of ['expert', 'everyone']) if (m.cast[k] !== undefined) checkLook(`cast.${k}`, m.cast[k], errors);
      if (m.cast.newcomers !== undefined && (!Array.isArray(m.cast.newcomers) || !m.cast.newcomers.length || m.cast.newcomers.some((n) => !text(n) || n.length > 40))) errors.push('cast.newcomers: a list of names');
    }
  }
  return { ok: !errors.length, errors };
}
