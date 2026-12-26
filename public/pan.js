// On a phone, the office at a size you can touch: it is drawn bigger than the screen and you move over it with a
// finger, in any direction. An engine that fills any shape by itself (the SDK's `fluid`) does not need it.
//
//   officeSize, panBounds, clampPan, panTo   the math, without a page (tested in Node)
//   createPan                                the finger, and where the office is (CSS variables of the screen)

/** The office's size, and how big it is at least on a phone: a person is about a finger tall. */
export const OFFICE = { width: 1216, height: 760, zoom: 1.25 };
/** A phone: held upright, or on its side (the same as the stylesheet's, at its end). */
export const PHONE = '(orientation: portrait) and (max-width: 820px), (orientation: landscape) and (max-height: 520px) and (pointer: coarse)';
/** How far a finger moves before it is a drag and not a tap. */
export const SLOP = 8;

/** The office's size on that screen: it always covers it. */
export function officeSize(screen) {
  const k = Math.max(OFFICE.zoom, screen.width / OFFICE.width, screen.height / OFFICE.height);
  return { width: Math.round(OFFICE.width * k), height: Math.round(OFFICE.height * k) };
}

/**
 * How far the office moves. `pad`: what the interface covers at each side, so that what is under it can be brought out.
 * @returns { x: [min, max], y: [min, max] } of its top left corner
 */
export function panBounds(screen, size, pad = {}) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = pad;
  return { x: [Math.min(left, screen.width - size.width - right), left], y: [Math.min(top, screen.height - size.height - bottom), top] };
}
export const clampPan = (at, bounds) => ({ x: Math.max(bounds.x[0], Math.min(bounds.x[1], at.x)), y: Math.max(bounds.y[0], Math.min(bounds.y[1], at.y)) });

/** Where the office goes so that a point of it (fractions) is in the middle of what is free of the screen. */
export function panTo(point, screen, size, pad = {}) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = pad;
  return clampPan({
    x: (left + screen.width - right) / 2 - point.x * size.width,
    y: (top + screen.height - bottom) / 2 - point.y * size.height,
  }, panBounds(screen, size, pad));
}

/**
 * @param screen  the game's screen (its size is what you see); the office's canvas is `canvas`, inside it
 * @param pad     () => { top, right, bottom, left }: what the interface covers now, in pixels
 * @param start   () => the point of the office (fractions) to start on, or null while it is not known
 */
export function createPan({ screen, canvas, pad = () => ({}), start = () => null }) {
  const phone = matchMedia(PHONE), calm = matchMedia('(prefers-reduced-motion: reduce)');
  let allowed = true, on = false, placed = false, size = { ...OFFICE }, was = null, at = { x: 0, y: 0 };
  let finger = null;   // { id, x, y, from, moved, vx, vy, t }
  let glide = 0;       // the frame of the movement that goes on by itself
  let dragged = false; // the finger that just left was moving the office: its click is not one

  const seen = () => ({ width: screen.clientWidth, height: screen.clientHeight });
  function place(to) {
    at = clampPan(to, panBounds(seen(), size, pad()));
    screen.style.setProperty('--pan-x', `${Math.round(at.x)}px`);
    screen.style.setProperty('--pan-y', `${Math.round(at.y)}px`);
  }
  const stop = () => { cancelAnimationFrame(glide); glide = 0; };

  /** The screen changed (its size, how it is held, the engine): the point in the middle stays in the middle. */
  function fit() {
    const mid = placed ? { x: (was.width / 2 - at.x) / size.width, y: (was.height / 2 - at.y) / size.height } : null;
    on = allowed && phone.matches;
    screen.toggleAttribute('data-pan', on);
    if (!on) { stop(); finger = null; placed = false; return; }
    const now = seen();
    if (!now.width || !now.height) return;
    size = officeSize(now); was = now;
    screen.style.setProperty('--pan-w', `${size.width}px`);
    screen.style.setProperty('--pan-h', `${size.height}px`);
    const first = mid || start();
    placed = !!first;
    if (!first) { stop(); glide = requestAnimationFrame(fit); } // the office is not drawn yet
    place(!mid && first ? panTo(first, now, size, pad()) : first ? { x: now.width / 2 - first.x * size.width, y: now.height / 2 - first.y * size.height } : { x: (now.width - size.width) / 2, y: (now.height - size.height) / 2 });
  }

  /** Goes there little by little (at once, for who asks for less movement). */
  function go(to) {
    stop();
    const from = { ...at }, t0 = performance.now(), took = calm.matches ? 1 : 320;
    const step = (now) => {
      const k = Math.max(0, Math.min(1, (now - t0) / took)), e = 1 - (1 - k) ** 3;
      place({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
      glide = k < 1 ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  }

  canvas.addEventListener('pointerdown', (e) => {
    dragged = false;
    if (!on || !e.isPrimary || e.button) { finger = null; return; }
    stop();
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { ...at }, moved: false, lx: e.clientX, ly: e.clientY, vx: 0, vy: 0, t: e.timeStamp };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!finger || e.pointerId !== finger.id) return;
    const dx = e.clientX - finger.x, dy = e.clientY - finger.y;
    if (!finger.moved) {
      if (Math.hypot(dx, dy) < SLOP) return;
      finger.moved = dragged = true;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* it already left */ }
    }
    const dt = Math.max(1, e.timeStamp - finger.t);
    finger.vx = finger.vx * 0.6 + ((e.clientX - finger.lx) / dt) * 0.4;
    finger.vy = finger.vy * 0.6 + ((e.clientY - finger.ly) / dt) * 0.4;
    Object.assign(finger, { lx: e.clientX, ly: e.clientY, t: e.timeStamp });
    place({ x: finger.from.x + dx, y: finger.from.y + dy });
  });
  const leave = (e) => {
    if (!finger || e.pointerId !== finger.id) return;
    const { moved, vx, vy, t } = finger;
    finger = null;
    // let go while moving: it goes on a little (not if the finger had stopped)
    if (moved && e.type === 'pointerup' && !calm.matches && e.timeStamp - t < 60 && Math.hypot(vx, vy) > 0.1) go(clampPan({ x: at.x + vx * 180, y: at.y + vy * 180 }, panBounds(seen(), size, pad())));
  };
  canvas.addEventListener('pointerup', leave);
  canvas.addEventListener('pointercancel', leave);
  // (before the game's own: what was a drag selects nobody)
  canvas.addEventListener('click', (e) => { if (dragged) { dragged = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  phone.addEventListener?.('change', fit);
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(screen);
  fit();

  return {
    get on() { return on; },
    /** The engine that draws fills any shape by itself (false: this one moves the office). */
    allow(yes) { if (allowed !== !!yes) { allowed = !!yes; fit(); } },
    /** Brings a point of the office (fractions) into what is free of the screen, if it is not there (null: only back inside its edges). */
    show(point) {
      if (!on) return;
      const now = seen(), p = pad();
      if (!point) { go(clampPan(at, panBounds(now, size, p))); return; }
      const x = at.x + point.x * size.width, y = at.y + point.y * size.height;
      if (x > 40 && x < now.width - (p.right || 0) - 40 && y > (p.top || 0) + 50 && y < now.height - (p.bottom || 0) - 30) return;
      go(panTo(point, now, size, p));
    },
  };
}
