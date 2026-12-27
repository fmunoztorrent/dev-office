// A guided walk over the page: one card at a time, next to the thing it talks about, which stays lit while the rest
// dims. It never blocks: what is lit is real and is used right there. It knows nothing of the office, so any part can
// have its own walk: the steps are data.
//
//   { id, title, text, at: () => a rect of the page | null, when?: () => boolean, enter?(), next?: its button's text,
//     go?: { text, run() } (another way to go on), soft?: what is lit is the main thing to press, not the card's button, face?(canvas), until?: (done) => stop }
//
// `at` null: nothing to point at (an engine that draws its own buttons): the card goes at the bottom, on its own.
import { h } from './dom.js';

const GAP = 14, EDGE = 12;

/** Where the card goes so that it covers nothing of what it points at: { x, y } inside `room`. Pure. */
export function cardPlace(hole, card, room) {
  const keepX = (x) => Math.max(EDGE, Math.min(x, room.width - card.width - EDGE)), keepY = (y) => Math.max(EDGE, Math.min(y, room.height - card.height - EDGE));
  const bottom = { x: keepX((room.width - card.width) / 2), y: keepY(room.height - card.height - 96) };
  if (!hole) return bottom;
  const cx = keepX(hole.x + hole.width / 2 - card.width / 2), cy = keepY(hole.y + hole.height / 2 - card.height / 2);
  const ways = [
    { x: cx, y: hole.y + hole.height + GAP, ok: hole.y + hole.height + GAP + card.height + EDGE <= room.height },
    { x: cx, y: hole.y - GAP - card.height, ok: hole.y - GAP - card.height >= EDGE },
    { x: hole.x - GAP - card.width, y: cy, ok: hole.x - GAP - card.width >= EDGE },
    { x: hole.x + hole.width + GAP, y: cy, ok: hole.x + hole.width + GAP + card.width + EDGE <= room.width },
  ];
  // no room beside it: over the emptier end of the screen
  const way = ways.find((w) => w.ok) || (hole.y > room.height - hole.y - hole.height ? { x: cx, y: EDGE } : bottom);
  return { x: way.x, y: way.y };
}

/**
 * @param root    where it goes (the game's screen: what it measures is inside it)
 * @param words   () => { aria, step(n, of), next, skip, end }
 * @param onEnd   (finished) => it is over: to the end, or left halfway
 */
export function createCoach({ root, words, onEnd = () => {} }) {
  let steps = [], at = -1, box = null, stop = null, timer = null, back = null;

  const place = () => {
    if (!box) return;
    const step = steps[at], room = root.getBoundingClientRect();
    const r = step.at?.() || null;
    // (what it points at may be partly out of the screen: only what is seen is lit)
    const left = r && Math.max(r.left - room.left, 0), top = r && Math.max(r.top - room.top, 0);
    const hole = r && r.width > 0 ? { x: left, y: top, width: Math.min(r.right - room.left, room.width) - left, height: Math.min(r.bottom - room.top, room.height) - top } : null;
    const lit = hole && hole.width > 0 && hole.height > 0 ? hole : null;
    box.root.classList.toggle('unlit', !lit);
    if (lit) for (const [k, v] of Object.entries({ left: lit.x, top: lit.y, width: lit.width, height: lit.height })) box.hole.style[k] = `${Math.round(v)}px`;
    const p = cardPlace(lit, { width: box.card.offsetWidth, height: box.card.offsetHeight }, room);
    box.card.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
  };

  function leave() { stop?.(); stop = null; }
  function show(i) {
    leave();
    while (i < steps.length && steps[i].when && !steps[i].when()) i++;
    if (i >= steps.length) return end(true);
    at = i;
    const s = steps[i], w = words(), last = !steps.slice(i + 1).some((x) => !x.when || x.when());
    s.enter?.();
    const face = s.face ? h('canvas', { class: 'coach-face', width: 64, height: 100, 'aria-hidden': 'true' }) : null;
    const next = h('button', { type: 'button', class: s.go || s.soft ? 'btn ghost' : 'btn', text: s.next || (last ? w.end : w.next), onclick: () => (s.onNext ? s.onNext() : show(at + 1)) });
    box.card.replaceChildren(...[
      h('div', { class: 'coach-head' }, face, h('div', {}, h('h2', { id: 'coach-title', text: s.title }), h('p', { text: s.text }))),
      h('div', { class: 'coach-foot' },
        h('span', { class: 'coach-count', text: w.step(i + 1, steps.length) }),
        last ? null : h('button', { type: 'button', class: 'coach-skip', text: w.skip, onclick: () => end(false) }), next,
        s.go ? h('button', { type: 'button', class: 'btn', text: s.go.text, onclick: () => { end(true); s.go.run(); } }) : null)].filter(Boolean));
    if (face) s.face(face);
    stop = s.until?.(() => { if (steps[at] === s) show(at + 1); }) || null;
    place();
    next.focus({ preventScroll: true });
  }
  function end(finished) {
    if (!box) return;
    leave();
    clearInterval(timer);
    removeEventListener('resize', place); removeEventListener('keydown', key, true);
    box.root.remove(); box = null; at = -1;
    if (!document.querySelector('dialog[open]')) back?.focus?.({ preventScroll: true });
    onEnd(finished);
  }
  const key = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); e.stopImmediatePropagation(); end(false); } };

  return {
    start(list) {
      if (box) return false;
      steps = list.filter((s) => !s.when || s.when()); // (how many there are does not change on the way)
      back = document.activeElement;
      const hole = h('div', { class: 'coach-hole', 'aria-hidden': 'true' }), card = h('section', { class: 'coach-card', role: 'dialog', 'aria-labelledby': 'coach-title', 'aria-label': words().aria });
      box = { hole, card, root: h('div', { class: 'coach', id: 'coach' }, hole, card) };
      root.append(box.root);
      addEventListener('resize', place); addEventListener('keydown', key, true);
      timer = setInterval(place, 200); // (people walk, cards slide in)
      show(0);
      requestAnimationFrame(() => requestAnimationFrame(() => box?.root.classList.add('moves'))); // (it does not come flying in from a corner)
      return true;
    },
    go(id) { const i = steps.findIndex((s) => s.id === id); if (box && i >= 0) show(i); },
    end: () => end(false),
    get step() { return at >= 0 ? steps[at].id : null; },
  };
}
