// How you want the screen of each character: which blocks, in which order, folded or hidden, and the action that comes first.
// Only rules, over a repository (repository.js). What a screen has is the character's (public/sdk/screen.js: the contract)
// and arrives through `screenOf`; here there is only what is yours, so no update of a character ever writes in it.
//
// A record: { id: '<character>', layout: { order, hidden, folded, main } or null (as it came), at, before: [layout, …] }

import { EventEmitter } from 'node:events';
import { t } from '../../public/i18n.js';
import { arrange, checkLayout, fitLayout } from '../../public/sdk/screen.js';
import { memoryRepository } from './repository.js';

export const LAYOUTS = Object.freeze({ before: 10 });
const fail = (status, error) => ({ ok: false, status, error });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export class Layouts extends EventEmitter {
  /**
   * @param repo      where they are kept
   * @param screenOf  (character id) => { name, blocks: [{ id, label, keep, folded, folds }], mains: [{ id, label }] }, or null
   */
  constructor({ repo = memoryRepository(), screenOf = () => null, now = Date.now } = {}) {
    super();
    Object.assign(this, { repo, screenOf, now });
  }

  /** (what is kept could have been damaged by hand: it is then as if there were none) */
  #own(id) {
    const r = this.repo.get(id), good = (l) => l === null || checkLayout(l).ok;
    return { layout: r && good(r.layout) ? r.layout : null, before: Array.isArray(r?.before) ? r.before.filter(good) : [] };
  }

  /** The screen of someone as you have it, or null: who has none cannot be arranged. */
  get(id) {
    const screen = this.screenOf(id);
    if (!screen) return null;
    const { layout, before } = this.#own(id), mains = screen.mains || [];
    const fit = layout && fitLayout(screen.blocks, layout, mains.map((m) => m.id));
    return { id, name: screen.name, blocks: arrange(screen.blocks, fit), mains, main: fit?.main || '', yours: !!fit,
      // (only then is the order yours: a screen may have its own for each moment)
      moved: !!fit && fit.order.some((x, i) => x !== arrange(screen.blocks)[i].id), undo: before.length > 0 };
  }

  /** The ones you changed. */
  list() { return this.repo.all().map((r) => this.get(r.id)).filter((s) => s?.yours); }

  /** Yours from now on: a layout, { original: true } (as it came) or { undo: true } (as you had it before). */
  change(id, body) {
    const screen = this.screenOf(id);
    if (!screen) return fail(404, t('screens.err.none'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, t('screens.err.bad', { errors: 'layout' }));
    const { layout: was, before } = this.#own(id);
    if (body.undo === true) {
      if (!before.length) return fail(409, t('screens.err.noUndo'));
      return this.#keep(id, before[0], before.slice(1));
    }
    const c = body.original === true ? { ok: true } : checkLayout(body);
    if (!c.ok) return fail(400, t('screens.err.bad', { errors: c.errors.join('; ') }));
    if (body.original !== true && !['order', 'hidden', 'folded', 'main'].some((k) => k in body)) return fail(400, t('screens.err.bad', { errors: 'order, hidden, folded, main' }));
    const next = body.original === true ? null : fitLayout(screen.blocks, body, (screen.mains || []).map((m) => m.id));
    if (same(was, next)) return { ok: true, screen: this.get(id) };
    return this.#keep(id, next, [was, ...before].slice(0, LAYOUTS.before));
  }

  #keep(id, layout, before) {
    this.repo.save({ id, layout, at: this.now(), before });
    this.emit('change', id);
    return { ok: true, screen: this.get(id) };
  }
}
