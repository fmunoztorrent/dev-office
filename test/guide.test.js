// What helps someone find their way (public/coach.js, welcome.js, connect-ui.js): where the card goes, the practice
// task and the line that connects the agents. The rest is seen in the browser.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardPlace } from '../public/coach.js';
import { practiceEvents, wasSeen } from '../public/welcome.js';
import { fixOf } from '../public/connect-ui.js';
import { createSim } from '../public/sim.js';
import { t, ta } from '../public/i18n.js';

const room = { width: 1280, height: 800 }, card = { width: 380, height: 190 };
const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

test('la tarjeta nunca tapa lo que señala, y siempre cabe en la pantalla', () => {
  const phone = { width: 402, height: 874 }, small = { width: 378, height: 190 };
  for (const [size, c, hole] of [
    [room, card, { x: 340, y: 360, width: 110, height: 110 }], [room, card, { x: 780, y: 130, width: 480, height: 380 }],
    [room, card, { x: 575, y: 670, width: 130, height: 40 }], [room, card, { x: 0, y: 0, width: 90, height: 780 }],
    [phone, small, { x: 140, y: 400, width: 120, height: 116 }], [phone, small, { x: 8, y: 320, width: 386, height: 460 }],
  ]) {
    const p = cardPlace(hole, c, size), at = { ...p, ...c };
    assert.ok(apart(at, hole), `${JSON.stringify(hole)} → ${JSON.stringify(p)}`);
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + c.width <= size.width && p.y + c.height <= size.height, JSON.stringify(p));
  }
  const alone = cardPlace(null, card, room);
  assert.ok(alone.y > room.height / 2, 'sin nada que señalar, abajo');
});

test('la tarea de práctica se ve en el juego como una de verdad y deja a la persona libre', () => {
  const list = practiceEvents('frontend', { does: ta('welcome.practice.does'), task: t('welcome.practice.task') });
  assert.equal(list.at(-1)[1].kind, 'turn_end');
  assert.ok(list.reduce((n, [ms]) => n + ms, 0) < 12_000, 'corta');
  assert.ok(list.every(([, ev]) => ev.session === 'practice' && ev.role === 'frontend'));
  let now = 0;
  const sim = createSim({ present: true, linger: Infinity, extras: false, clock: () => now });
  for (const [, ev] of list.slice(0, -1)) sim.handle(ev);
  assert.equal(sim.agents.frontend.state, 'working');
  assert.equal(sim.agents.frontend.text, ta('welcome.practice.does').at(-1));
  sim.handle(list.at(-1)[1]);
  for (let i = 0; i < 400; i++) { now += 50; sim.step(0.05, now); }
  assert.notEqual(sim.agents.frontend.state, 'working');
});

test('sin dónde recordarlo, el recorrido no sale en cada visita', () => { assert.equal(wasSeen(), true); });

test('conectar los agentes: una sola línea, para uno o para varios', () => {
  assert.equal(fixOf([{ id: 'pi', label: 'Pi', fix: 'dev-team-office setup --only pi' }]), 'dev-team-office setup --only pi');
  assert.equal(fixOf([{ id: 'pi' }, { id: 'codex' }]), 'dev-team-office setup --only pi,codex');
});
