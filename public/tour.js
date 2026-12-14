// The tour: an order you give on the executive floor takes you to the office that took it and, when
// several did, the game goes from one to the next, with a sign that says only the order's title (like the
// song that is playing): the workers do each part, the sign does not tell them. It ends when the order
// ends, or when you go somewhere yourself. Without DOM: main.js gives it how to move and how to show the
// sign, and the tests give it their own clock.

/** How long the game stays in each office before going to the next one. */
export const TOUR_MS = 9000;

/** The offices of an order (their ids, in its order, once each) that the game knows. */
export function tourStops(ids, known = []) {
  return [...new Set(ids || [])].filter((id) => known.some((o) => o.id === id));
}

/**
 * @param go      (officeId) => takes the game to that office
 * @param sign    (title | null) => shows the sign with that title, or hides it
 * @param ms      how long in each office
 * @param timer   { set, clear }: setTimeout and clearTimeout (the tests give their own)
 */
export function createTour({ go, sign, ms = TOUR_MS, timer = { set: (f, t) => setTimeout(f, t), clear: (h) => clearTimeout(h) } }) {
  let cur = null; // { id, title, ids, i, handle }

  function step() {
    if (!cur) return;
    go(cur.ids[cur.i % cur.ids.length]);
    if (cur.ids.length > 1) cur.handle = timer.set(() => { if (cur) { cur.i++; step(); } }, ms);
  }

  function stop() {
    if (!cur) return;
    timer.clear(cur.handle);
    cur = null;
    sign(null);
  }

  return {
    /** An order just went out: { id, text, ids }. `known`: the offices the game has. Returns whether it started. */
    start(ev = {}, known = []) {
      const ids = tourStops(ev.ids, known);
      if (!ids.length) return false;
      stop();
      cur = { id: ev.id ?? null, title: String(ev.text ?? ''), ids, i: 0, handle: null };
      sign(cur.title);
      step();
      return true;
    },
    /** An order ended: if it is the one on tour, the tour ends (you stay where you are). */
    end(id) { if (cur && cur.id === id) stop(); },
    stop,
    get current() { return cur ? { id: cur.id, title: cur.title, ids: [...cur.ids], at: cur.ids[cur.i % cur.ids.length] } : null; },
  };
}
