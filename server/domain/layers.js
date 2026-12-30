// A character made over another one: what comes with the office changed by you, or a new one that starts from any of them
// (one of yours too, and so on: a change over a change). A layer keeps only what you made different, so what you did not
// touch goes on following the one below: you change that one, or the office updates it, and this one has it too.
//
//   the one below (the office's, or yours, which may be a layer itself)
//   + changes  { <part of the recipe>: its value, or null: taken out }
//   = who works: `applyLayer`, checked each time (character-sdk); if the two no longer fit, the last whole one is used
//
// Only rules on values, as in own.js (the same idea for a character with code). Who keeps them is the kernel, in the
// user's space: nothing here ever writes on the one below.

import { printOf } from './own.js';

/** `deep`: how many can be one over another before a new one is kept whole; `before`: the changes that can be undone. */
export const LAYERS = Object.freeze({ deep: 8, before: 10 });
const PARTS = ['version', 'icon', 'name', 'description', 'action', 'look', 'inputs', 'wakes', 'does', 'thinks'];

/** What `next` has different from `base`, part by part. */
export function changesOf(base, next) {
  return Object.fromEntries(PARTS.filter((k) => printOf(base[k] ?? null) !== printOf(next[k] ?? null)).map((k) => [k, next[k] ?? null]));
}

/** The one below with your changes over it, under its own id. What is not a part of a recipe is left out. */
export function applyLayer(base, changes, id) {
  const out = { ...base, id };
  for (const k of PARTS) {
    if (!changes || typeof changes !== 'object' || !Object.hasOwn(changes, k)) continue;
    if (changes[k] === null || changes[k] === undefined) delete out[k]; else out[k] = changes[k];
  }
  return out;
}

/** A recipe and its layer as they were, the last one first. */
export const remember = (row, now) => [{ recipe: row.recipe || null, layer: row.layer || null, at: now }, ...(Array.isArray(row.before) ? row.before : [])].slice(0, LAYERS.before);

/** A row that does not lean on `id` any more (it is leaving): its layer is dropped, and its `recipe` is whole already. */
export function detach(row, id) {
  const free = (x) => (x?.layer?.over === id && row.id !== id ? { ...x, layer: null } : x);
  return { ...free(row), before: (row.before || []).map(free) };
}
