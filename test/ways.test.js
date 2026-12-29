// What the kit lends to an engine where somebody walks (public/sdk/ways.js) or that is too much for a phone
// (public/sdk/pace.js), against the office as it really is.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD } from '../public/scene.js';
import { KIT } from '../public/sdk/index.js';
import { BODY, ROOM } from '../public/sdk/ways.js';
import { QUALITIES } from '../public/sdk/pace.js';

const { groundOf, fits, stepOn, wayTo, along, createPace } = KIT;
const ground = groundOf(WORLD), START = { x: 40, y: 560 };
const edge = { ...ground, body: ground.body - 1e-6 }; // (a way may touch an edge: that is not going through it)
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Every bit of a way, walked. */
const walked = (from, way, each) => { let me = from; const left = [...way]; while (left.length) { me = along(me, left, 2); each(me); } return me; };
const random = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

test('nada se atraviesa, por largo que sea el paso', () => {
  assert.ok(ground.blocks.length > 20 && fits(START, ground));
  const next = random(7);
  let me = START;
  for (let i = 0; i < 5000; i++) {
    const a = next() * Math.PI * 2, d = next() * 40, to = stepOn(me, Math.cos(a) * d, Math.sin(a) * d, ground);
    assert.ok(fits(to, ground), JSON.stringify([me, to]));
    me = to;
  }
  const wall = { floor: { x0: 0, x1: 200, y0: 0, y1: 200 }, blocks: [{ x0: 0, x1: 200, y0: 100, y1: 104 }], body: BODY };
  assert.ok(stepOn({ x: 100, y: 50 }, 0, 1000, wall).y <= 100 - BODY, 'ni una pared delgada');
  // pushing at an angle slides; somebody left inside something walks out; a step of nothing, or a broken one, is none
  assert.ok(stepOn({ x: 100, y: 90 }, 10, 10, wall).x > 108);
  assert.ok(stepOn({ x: 100, y: 102 }, 0, -30, wall).y < 90);
  for (const d of [0, NaN, Infinity]) assert.deepEqual(stepOn(START, d, 0, ground), START);
});

test('de frente contra una esquina, la rodeas en vez de quedarte ahí', () => {
  const box = { floor: { x0: 0, x1: 300, y0: 0, y1: 300 }, blocks: [{ x0: 100, x1: 200, y0: 100, y1: 130 }], body: BODY };
  let me = { x: 105, y: 80 };
  for (let i = 0; i < 80; i++) me = stepOn(me, 0, 3, box);
  assert.ok(me.y > 200, JSON.stringify(me));
  me = { x: 150, y: 80 };
  for (let i = 0; i < 80; i++) me = stepOn(me, 0, 3, box);
  assert.ok(me.y < 100, 'en medio de algo largo, te detiene');
});

test('hay camino a cualquier lugar libre de la oficina, y no pasa por ningún mueble', () => {
  const next = random(3), { floor } = ground;
  let found = 0, tried = 0;
  while (tried < 60) {
    const to = { x: floor.x0 + next() * (floor.x1 - floor.x0), y: floor.y0 + next() * (floor.y1 - floor.y0) };
    if (!fits(to, ground)) continue;
    tried++;
    const way = wayTo(START, to, ground);
    if (!way) continue;
    found++;
    const end = walked(START, way, (p) => assert.ok(fits(p, edge), JSON.stringify([to, p])));
    assert.ok(gap(end, to) < 1e-6);
  }
  assert.ok(found >= 54, `${found} de ${tried}`);
});

test('sin camino lo dice, y a la gente se la rodea', () => {
  const room = (blocks) => ({ floor: { x0: 0, x1: 300, y0: 0, y1: 300 }, blocks, body: BODY }), a = { x: 150, y: 40 }, b = { x: 150, y: 260 };
  assert.equal(wayTo(a, b, room([{ x0: -20, x1: 320, y0: 140, y1: 150 }])), null);
  assert.equal(wayTo(a, { x: 150, y: 145 }, room([{ x0: 100, x1: 200, y0: 140, y1: 150 }])), null, 'adentro de un mueble');
  assert.deepEqual(wayTo(a, b, room([])), [b], 'derecho, si se puede');
  const other = { x: 150, y: 150 };
  const way = wayTo(a, b, room([]), { others: [other, { x: 152, y: 42 }] });
  assert.ok(way.length > 1);
  walked(a, way, (p) => assert.ok(gap(p, other) >= ROOM - 1e-6));
});

test('avanzar por un camino: lo que pasaste sale de él, y sin camino te quedas', () => {
  const way = [{ x: 10, y: 0 }, { x: 10, y: 10 }];
  assert.deepEqual(along({ x: 0, y: 0 }, way, 15), { x: 10, y: 5, heading: Math.PI / 2 });
  assert.equal(way.length, 1);
  assert.deepEqual(along({ x: 1, y: 2 }, [], 5), { x: 1, y: 2, heading: null });
});

/** `seconds` of frames, each as long as `ms(quality)` says; how many times it changed. */
const run = (pace, seconds, ms) => { let changes = 0; for (let t = 0; t < seconds * 1000;) { const d = ms(pace.quality); changes += pace.tick(d); t += d; } return changes; };

test('un celular que no alcanza dibuja con menos nitidez hasta que alcanza, y no parpadea entre dos', () => {
  const pace = createPace(), phone = (q) => 6 + 20 * q ** 2; // (part of a frame's time does not depend on the pixels)
  run(pace, 12, phone);
  assert.ok(pace.quality < 1 && phone(pace.quality) < 19.5, String(pace.quality));
  assert.ok(run(pace, 600, phone) <= 12);
});

test('si bajar no sirve, no se baja; una pausa no es lentitud; y con holgura vuelve la nitidez', () => {
  const saving = createPace();
  run(saving, 15, () => 33.4);
  assert.equal(saving.quality, 1);
  const paused = createPace();
  for (let i = 0; i < 600; i++) paused.tick(i % 60 ? 16.7 : 900);
  assert.equal(paused.quality, 1);
  const pace = createPace();
  run(pace, 12, (q) => Math.max(16.7, 30 * q));
  assert.equal(pace.quality, QUALITIES.at(-1));
  run(pace, 200, () => 16.7);
  assert.equal(pace.quality, 1);
  for (const bad of [NaN, -1, undefined]) assert.equal(pace.tick(bad), false);
});
