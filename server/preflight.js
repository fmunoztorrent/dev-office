// Before a character starts working: whether everything can be done from the game, or something has to be done on the
// computer first, and what. It is known before anything is written (a plan says what it needs: server/workshop.js) and
// looked at again each time a plugin is turned on (server/plugins.js).

import { which } from '../integrations/common/devteam.mjs';
import { getLanguage } from '../public/i18n.js';

/** A text of a plugin.json, in your language. */
export const localized = (v) => (v && typeof v === 'object' ? v[getLanguage()] ?? v.en ?? Object.values(v)[0] ?? '' : String(v ?? ''));

/**
 * What it needs, and what is still missing.
 * @param needs  plugin.json's `needs` (plugin-sdk, checkNeeds)
 * @param has    (key id) => you already gave that key
 * @returns {{ way: 'turnOn' | 'computer', keys, programs, sites, missing }}  `turnOn`: only your yes on the computer
 */
export function preflight(needs, { has = () => false, find = which } = {}) {
  const words = (x) => ({ id: x.id, label: localized(x.label) || x.id, help: localized(x.help), url: x.url || '', optional: !!x.optional });
  const keys = (needs?.keys || []).map((x) => ({ kind: 'key', ...words(x), has: !!has(x.id) }));
  const programs = (needs?.programs || []).map((x) => ({ kind: 'program', ...words(x), has: !!find(x.id) }));
  const missing = [...keys, ...programs].filter((x) => !x.has && !x.optional);
  return { way: missing.length ? 'computer' : 'turnOn', keys, programs, sites: needs?.sites || [], missing };
}
