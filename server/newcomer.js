// Somebody new, because you asked a character for one («make me an expert in house plants»): whoever had the request delivers
// them with their work (deliver_work, `character`: NEWCOMER in character-sdk/talk.js), and they are hired there and then, so
// what you asked for is done and not left as instructions.
//
// Asking for them is your yes, and it only covers this much: they work when you ask them, one of your agents does it, in a folder
// of its own, and nothing else. What needs a permission of its own (a connection, a data source, working by themselves) is
// still made in Contacts, where you see it before.

import { CHARACTER_ID } from '../character-sdk/index.js';
import { t } from '../public/i18n.js';

/** The one permission they get: that one of your agents does what you ask them. */
const NEEDS = ['agent'];

const slug = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 36).replace(/-+$/, '');

/** Their recipe. `taken(id)`: whether there is somebody with that id already. */
export function recipeOf({ name, does, job, description, action, icon, sex, knowledge }, taken = () => false) {
  const base = [slug(name), 'someone'].find((x) => CHARACTER_ID.test(x));
  let id = base;
  for (let n = 2; taken(id); n++) id = `${base}-${n}`;
  return {
    sdk: 1, id, version: '1.0.0', icon: icon || '🧑', name: does, ...(description ? { description } : {}), action: action || t('crew.newcomer.action'),
    look: { name, ...(sex ? { sex } : {}) }, wakes: [{ on: 'request' }],
    does: [{ do: 'agent', ask: [job.trim(), knowledge ? t('crew.newcomer.knows', { id: knowledge }) : ''].filter(Boolean).join('\n\n') }],
  };
}

/** Makes and hires them: { ok, id, name } or { ok: false, status, error }. */
export function welcome({ kernel, store }, newcomer, { office = null } = {}) {
  if (!kernel) return { ok: false, status: 503, error: t('crew.newcomer.no') };
  if (newcomer.knowledge && !store.getKnowledge(newcomer.knowledge)) return { ok: false, status: 404, error: t('err.unknownKnowledge') };
  const recipe = recipeOf(newcomer, (id) => !!kernel.get(id));
  const made = kernel.save(recipe);
  if (!made.ok) return made;
  const hired = kernel.hire(recipe.id, { needs: NEEDS, office });
  if (!hired.ok) { kernel.remove(recipe.id); return hired; }
  return { ok: true, id: `crew:${recipe.id}`, name: newcomer.name };
}
