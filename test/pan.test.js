// On a phone, the office you move with a finger (public/pan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OFFICE, PHONE, SLOP, clampPan, createPan, officeSize, panBounds, panTo } from '../public/pan.js';
import { WORLD_W, H } from '../public/sim.js';

const upright = { width: 402, height: 700 }, side = { width: 760, height: 340 };

test('the office is not shrunk to a phone: it covers the screen, with something to see in every direction', () => {
  assert.deepEqual([OFFICE.width, OFFICE.height], [WORLD_W, H]);
  for (const screen of [upright, side, { width: 820, height: 1180 }]) {
    const size = officeSize(screen);
    assert.ok(size.width >= screen.width && size.height >= screen.height);
    assert.ok(size.width >= OFFICE.width * OFFICE.zoom);
    assert.ok(Math.abs(size.width / size.height - WORLD_W / H) < 0.01, 'its own shape');
  }
  for (const screen of [upright, side]) { const { x, y } = panBounds(screen, officeSize(screen)); assert.ok(x[0] < x[1] && y[0] < y[1]); }
});

test('it stops at its edges, and what the interface covers can be brought out', () => {
  const size = officeSize(upright), pad = { top: 60, bottom: 90 }, b = panBounds(upright, size, pad);
  assert.deepEqual(clampPan({ x: 999, y: 999 }, b), { x: 0, y: 60 });
  assert.deepEqual(clampPan({ x: -9999, y: -9999 }, b), { x: 402 - size.width, y: 700 - size.height - 90 });
});

test('someone goes to the middle of what is free, or as near as the edges let', () => {
  const size = officeSize(upright), pad = { top: 60, bottom: 300 }, at = panTo({ x: 0.5, y: 0.5 }, upright, size, pad);
  assert.equal(at.x + size.width / 2, 201); assert.equal(at.y + size.height / 2, (60 + 400) / 2);
  assert.equal(panTo({ x: 0, y: 0.5 }, upright, size, pad).x, 0);
});

/** A page with just what createPan uses. */
function page(t, matches = true) {
  const frames = [], were = { matchMedia: globalThis.matchMedia, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame };
  Object.assign(globalThis, { matchMedia: (q) => ({ matches: q === PHONE ? matches : true }), requestAnimationFrame: (f) => frames.push(f), cancelAnimationFrame() {} });
  t.after(() => Object.assign(globalThis, were));
  const vars = {}, attrs = new Set(), on = {};
  const screen = { clientWidth: 402, clientHeight: 700, style: { setProperty: (k, v) => { vars[k] = v; } }, toggleAttribute: (a, yes) => { if (yes) attrs.add(a); else attrs.delete(a); } };
  const canvas = { addEventListener: (type, fn) => { on[type] = fn; }, setPointerCapture() {} };
  const fire = (type, x, y, timeStamp = 0) => { const e = { type, pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, timeStamp, stopped: false, preventDefault() {}, stopImmediatePropagation() { e.stopped = true; } }; on[type](e); return e; };
  return { screen, canvas, vars, attrs, fire, run: () => { for (const f of frames.splice(0)) f(performance.now() + 1000); } };
}

test('a finger moves it both ways and selects nobody; a tap is still a tap', (t) => {
  const p = page(t);
  createPan({ screen: p.screen, canvas: p.canvas, start: () => ({ x: 0.5, y: 0.5 }) });
  assert.ok(p.attrs.has('data-pan'));
  const x = parseInt(p.vars['--pan-x'], 10), y = parseInt(p.vars['--pan-y'], 10);
  p.fire('pointerdown', 200, 300); p.fire('pointermove', 200 + SLOP - 2, 300); p.fire('pointerup', 200 + SLOP - 2, 300);
  assert.equal(p.fire('click', 206, 300).stopped, false, 'a trembling finger is a tap');
  assert.equal(parseInt(p.vars['--pan-x'], 10), x);
  p.fire('pointerdown', 200, 300); p.fire('pointermove', 260, 260, 100); p.fire('pointerup', 260, 260, 400);
  assert.deepEqual([p.vars['--pan-x'], p.vars['--pan-y']], [`${x + 60}px`, `${y - 40}px`]);
  assert.equal(p.fire('click', 260, 260).stopped, true);
  assert.equal(p.fire('click', 260, 260).stopped, false, 'only that one');
});

test('on a computer, or with an engine that fills any shape, the office stays as it was', (t) => {
  const p = page(t, false);
  assert.equal(createPan({ screen: p.screen, canvas: p.canvas }).on, false); assert.ok(!p.attrs.has('data-pan'));
  const q = page(t), pan = createPan({ screen: q.screen, canvas: q.canvas, start: () => ({ x: 0.5, y: 0.5 }) });
  pan.allow(false); assert.ok(!q.attrs.has('data-pan')); pan.allow(true); assert.ok(q.attrs.has('data-pan'));
});

test('whoever you pick far away is brought into sight', (t) => {
  const p = page(t), pan = createPan({ screen: p.screen, canvas: p.canvas, pad: () => ({ top: 60, bottom: 300 }), start: () => ({ x: 0.5, y: 0.5 }) });
  pan.show({ x: 0.95, y: 0.9 }); p.run();
  const size = officeSize(upright), x = parseInt(p.vars['--pan-x'], 10) + 0.95 * size.width, y = parseInt(p.vars['--pan-y'], 10) + 0.9 * size.height;
  assert.ok(x > 0 && x < 402 && y > 60 && y < 400, `${x}, ${y}`);
});

test('the script and the stylesheet agree on what a phone is', () => {
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  for (const q of PHONE.split(', ')) assert.ok(css.includes(`@media ${q} {`), q);
});
