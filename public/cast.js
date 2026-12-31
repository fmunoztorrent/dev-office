// The characters, lent to whatever draws the office (host.cast): what each one can do, asking them for it and how it goes.
// With it an engine makes its own things out of the people (an app where one's result goes to the next one)
// without knowing any of them, or how the office is asked. The cards are the contract's (sdk/abilities.js).
//
// Asking starts a real agent, which spends: the first thing asked needs you to have just pressed something, and what goes on
// from a result is counted, so no engine can start work by itself or go round forever. Their questions and permissions are
// always answered in the game's own dialog (`open`).

import { CARD, cardOf, checkFlow, nextOf } from './sdk/abilities.js';

/** A host.cast with nobody behind it. */
export const NO_CAST = Object.freeze({ list: () => [], refresh: async () => [], next: () => [], check: () => ({ ok: false, errors: ['nobody is here'] }), ask: async () => ({ ok: false, error: 'nobody is here' }), jobs: () => [], open: () => false, on: () => () => {} });

const no = (error) => ({ ok: false, error });
/** A work, as an engine sees it. */
export const jobOf = (w) => ({ id: w.id, character: w.character, title: w.title || '', status: w.status, makes: w.kind || null, progress: w.progress || '', from: w.parent || null });

/**
 * @param fetchJson (method, path, body) => the office's answer
 * @param t         the game's texts
 * @param office    () => the department on screen
 * @param requests  what you asked and is not over (request-ui.js): { listen, open }
 * @param pressed   () => whether you have just pressed something
 */
export function createCast({ fetchJson, t, office = () => null, requests, pressed = () => globalThis.navigator?.userActivation?.isActive ?? true }) {
  let cards = [], coming = null, askedFor = null, stale = false;
  const jobs = new Map(), depth = new Map(), heard = new Set(), going = new Set();
  const tell = () => { for (const fn of [...heard]) { try { fn(); } catch (e) { console.error('cast:', e); } } };
  requests?.listen((w) => {
    if (w.removed) jobs.delete(w.id); else jobs.set(w.id, jobOf(w));
    for (const id of [...jobs.keys()].slice(0, Math.max(0, jobs.size - 60))) jobs.delete(id);
    tell();
  });

  /** Reads them again: who there is, or who can, changed. */
  function refresh() {
    const here = office() || '';
    if (coming && askedFor === here) { stale = true; return coming; } // (what is on its way may be from before)
    askedFor = here;
    const mine = coming = fetchJson('GET', `/v1/characters${here ? `?office=${encodeURIComponent(here)}` : ''}`).then((out) => {
      if (coming !== mine) return cards;
      coming = null;
      if (stale) { stale = false; return refresh(); }
      if (Array.isArray(out?.characters)) { cards = out.characters.map(cardOf); tell(); }
      return cards;
    }, () => { if (coming === mine) { coming = null; stale = false; } return cards; });
    return mine;
  }

  /** Asks one of them: { character, can, text, count, from: a finished job's id }. → { ok, id, door } or { ok: false, error }. */
  async function ask({ character, can = '', text = '', count = null, from = null } = {}) {
    if (!cards.length) await refresh();
    const step = { character, can, text, count }, card = cards.find((c) => c.id === character), ability = card?.can.find((a) => a.id === can);
    if (!from) {
      const { ok, errors } = checkFlow([step], cards);
      if (!ok) return no(errors[0]);
      if (!pressed()) return no(t('cast.press'));
    } else {
      const job = jobs.get(from);
      if (!job || job.status !== 'done') return no(t('cast.notDone'));
      if (!ability || !card.ready || !nextOf([card], job.makes).some((x) => x.can.id === can)) return no(t('cast.cannot', { name: card?.name || character }));
      if ((depth.get(from) || 1) >= CARD.steps) return no(t('cast.long', { n: CARD.steps }));
    }
    // the same thing asked twice before the office answers is one thing
    const key = JSON.stringify([step, from]);
    if (going.has(key)) return no(t('cast.going'));
    going.add(key);
    try {
      const out = ability.door === 'brief' ? await fetchJson('POST', '/v1/briefs', { text, ...(office() ? { office: office() } : {}) })
        : await fetchJson('POST', '/v1/works', { character, text, office: office() || undefined, ...(can ? { action: can } : {}), ...(count ? { count } : {}), ...(from ? { source: { work: from } } : {}) });
      if (!out?.ok) return no(out?.error || '?');
      if (ability.door === 'brief') return { ok: true, id: null, door: 'brief' };
      depth.set(out.work.id, from ? (depth.get(from) || 1) + 1 : 1);
      if (!jobs.has(out.work.id)) jobs.set(out.work.id, jobOf(out.work));
      return { ok: true, id: out.work.id, door: 'work' };
    } catch (e) { return no(String(e?.message || e)); } finally { going.delete(key); }
  }

  const port = {
    list: () => cards.map((c) => structuredClone(c)), refresh: () => refresh().then(port.list),
    next: (kind) => structuredClone(nextOf(cards, kind)), check: (steps) => checkFlow(steps, cards),
    ask, jobs: () => [...jobs.values()].map((j) => ({ ...j })),
    open(id) { if (!jobs.has(id)) return false; requests.open(id); return true; },
    on(fn) { heard.add(fn); return () => heard.delete(fn); },
  };
  return port;
}
