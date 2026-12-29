// The screens of the characters, on the office's side: which blocks each one has (the plugin's, or the game's own by kind of
// character) and how the office's model proposes a layout from your words. It only proposes: nothing is kept until you save.

import { getLanguage, t } from '../public/i18n.js';
import { SCREENS, checkLayout, arrange, fitLayout } from '../public/sdk/screen.js';

const KIND = { team: 'team', visitor: 'team', persona: 'persona', crew: 'crew' };

/** The screen of a character of GET /v1/characters: { name, blocks, mains }, or null. `declared`: the blocks its plugin says. */
export function screenOfCharacter(c, declared = null) {
  const kind = c && Object.hasOwn(KIND, c.kind) ? KIND[c.kind] : null;
  if (!kind) return null;
  const own = kind === 'persona' && declared;
  return {
    name: c.name,
    blocks: own || SCREENS[kind].map((b) => ({ ...b, label: t(`screens.blocks.${kind}.${b.id}`) })),
    // (a plugin that draws its own screen decides what comes first with the order of its blocks)
    mains: kind === 'persona' && !own ? (c.actions || []).map((a) => ({ id: a.id, label: a.label })) : [],
  };
}

const ids = { type: 'array', items: { type: 'string' } };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['say', 'order', 'hidden', 'folded', 'main'], properties: { say: { type: 'string' }, order: ids, hidden: ids, folded: ids, main: { type: 'string' } } };

/** What the model proposes for a screen (`screen`: as you have it; `base`: its blocks as they came): { ok, say, blocks, main } (as it would be), or { ok: false, status, error }. */
export async function proposeScreen({ text, screen, base }, ask) {
  const words = typeof text === 'string' ? text.trim().slice(0, 1000) : '';
  if (!words) return { ok: false, status: 400, error: t('screens.err.say') };
  const out = await ask({
    system: `You arrange the blocks of a screen of an app as its user asks. Answer with one JSON object: "say" (one short sentence for the user, in ${getLanguage() === 'es' ? 'Spanish, tú' : 'English'}, saying what changes or why it cannot; no ids), "order" (every block id, top to bottom), "hidden", "folded" (ids) and "main" (the id of the action that comes first, or ""). Use only the ids given. Change only what they ask and leave the rest as it is now. A block with "keep" can be moved, never hidden or folded; one with "folds": false cannot be folded: if they ask for that, say so. You can only move, hide, fold and choose the main action: anything else, say it cannot be done here.`,
    user: `BLOCKS NOW, top to bottom\n${JSON.stringify(screen.blocks)}\n\nACTIONS\n${JSON.stringify(screen.mains)}\nMAIN NOW: "${screen.main}"\n\nWHAT THE USER ASKS\n${words}`,
    schema: SCHEMA,
  });
  if (!out.ok) return { ok: false, status: out.error === 'off' ? 409 : 502, error: out.error === 'off' ? t('crew.err.noModel') : t('crew.err.model', { error: out.error }) };
  const { say = '', order, hidden, folded, main } = out.json && typeof out.json === 'object' ? out.json : {};
  const layout = { order, hidden, folded, main };
  if (!Array.isArray(order) || !checkLayout(layout).ok) return { ok: false, status: 502, error: t('screens.err.notUnderstood') };
  const fit = fitLayout(base, layout, screen.mains.map((m) => m.id));
  return { ok: true, say: String(say).trim().slice(0, 400), blocks: arrange(base, fit), main: fit?.main || '' };
}
