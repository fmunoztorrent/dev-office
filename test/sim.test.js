// The office's own life (public/sim.js), in simulated time: each character decides what to do
// based on their needs and personality.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSim, faceOf, assignees, TECH, WORKERS, LINGER_MS, SPOT, TEAM, SKULL, PIZZA, CAFE, CAFE_SEATS, ARCHIVE_ROOM, ARCHIVE_SPOT, PARTITION, RACK, SOFA, TV, HOT_DESKS, ENTRANCE, TAG_MS, SAY, readMs } from '../public/sim.js';
import { ACTS } from '../character-sdk/index.js';
import { buildScene } from '../public/scene.js';
import { Screen } from '../tui/screen.js';
import { computeLayout, drawFrame } from '../tui/view.js';

/** An office with its own clock and randomness: runs minutes in milliseconds, always the same. */
const CLEAR = { kind: 'clear', clouds: 0.05, precip: 0, wind: 5, temp: 20, lat: -33.45, lon: -70.65, sunrise: 7, sunset: 20, source: 'test' };
// present: the workers start in the office and stay (office life); { present: false } to see them come and go
function office(seed = 7, { hour = 10, weather = CLEAR, present = true, linger = present ? Infinity : LINGER_MS } = {}) {
  let t = 0;
  const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const morning = new Date(2026, 9, 16, Math.floor(hour), Math.round((hour % 1) * 60)).getTime(); // fixed time: lunch does not depend on when the tests run
  const sim = createSim({ clock: () => t, random, wall: () => morning + t, present, linger });
  sim.setWeather(weather); // the weather, fixed: so it does not depend on the machine's time zone
  const said = [];
  for (const a of Object.values(sim.agents)) {
    const say = a.say.bind(a);
    a.say = (text, ...rest) => { said.push({ t, who: a.id, text, scene: a.scene }); say(text, ...rest); };
  }
  const run = (seconds, every) => {
    for (let i = 0; i < seconds * 20; i++) {
      t += 50;
      every?.(i, t);
      sim.step(0.05, t);
    }
  };
  return { sim, said, run, now: () => t };
}

test('el manager es el único fijo: los trabajadores llegan por el ascensor cuando hay trabajo y se van tras un rato sin trabajo', () => {
  const { sim, run } = office(3, { present: false });
  const m = sim.agents.manager, be = sim.agents.backend;
  assert.deepEqual(Object.keys(TEAM).sort(), ['backend', 'frontend', 'manager', 'qa']);
  assert.deepEqual(WORKERS, ['backend', 'frontend', 'qa']);
  run(5);
  assert.ok(m.seated && !m.hidden, 'el manager está desde el principio');
  for (const id of WORKERS) assert.ok(sim.agents[id].offsite && sim.agents[id].hidden && !sim.agents[id].seated, `${id} todavía no llega`);
  // work for the backend: he comes in by the office's door and sits at his desk
  sim.handle({ kind: 'tool_start', role: 'backend', tool: 'Edit', text: 'Editando api.js', ok: true });
  assert.ok(!be.offsite && !be.hidden, 'llega');
  assert.ok(Math.hypot(be.x - ENTRANCE.spot.x, be.y - ENTRANCE.spot.y) < 1, 'por la puerta');
  assert.equal(sim.entrance.doorAt, 5000, 'se abre la puerta');
  run(40);
  assert.ok(be.seated && be.x === TEAM.backend.seat.x, 'y se sienta en su escritorio');
  assert.ok(sim.agents.frontend.offsite && sim.agents.qa.offsite, 'los que no tienen trabajo no vienen');
  assert.ok(sim.journal.some((j) => j.kind === 'arrive' && j.who === 'backend'));
  sim.handle({ kind: 'turn_end', role: 'backend', text: 'Listo' });
  // a while without work: he says goodbye and goes home by the door
  run(LINGER_MS / 1000 + 60);
  assert.ok(sim.journal.some((j) => j.kind === 'leave' && j.who === 'backend'), 'se va');
  assert.ok(be.offsite && be.hidden, 'ya no está');
  assert.ok(!m.offsite && !m.hidden, 'el manager se queda');
  // more work: back again
  sim.handle({ kind: 'thinking', role: 'backend', text: 'Pensando' });
  run(40);
  assert.ok(be.seated && !be.offsite, 'vuelve con trabajo');
  assert.equal(sim.journal.filter((j) => j.kind === 'arrive' && j.who === 'backend').length, 2);
});

test('trabajando no se va: mientras su turno sigue abierto, se queda aunque pase el rato', () => {
  const { sim, run } = office(3, { present: false });
  sim.handle({ kind: 'tool_start', role: 'qa', tool: 'Bash', text: 'Ejecutando npm test', ok: true, session: 's1' });
  run(LINGER_MS / 1000 + 60, (i) => { if (i % 600 === 0) sim.handle({ kind: 'tool_start', role: 'qa', tool: 'Bash', text: 'Ejecutando npm test', ok: true, session: 's1' }); });
  assert.ok(!sim.agents.qa.offsite, 'sigue en la oficina');
  assert.ok(!sim.journal.some((j) => j.kind === 'leave'));
});

test('los que están en la oficina cotorrean entre ellos y con el manager', () => {
  const { sim, said, run } = office();
  run(10 * 60);
  const chats = sim.journal.filter((j) => j.kind === 'deskchat' || j.kind === 'gossip');
  assert.ok(chats.length >= 2, `conversaron ${chats.length} veces`);
  for (const c of chats) assert.ok([c.who, ...c.with].every((id) => [...TECH, 'manager'].includes(id)), 'el cotorreo es del equipo');
  assert.ok(said.length >= 8);
});

test('un requerimiento: el manager lo lee en la pizarra, llama a quien le toca y se lo reparte', () => {
  const { sim, said, run } = office(3, { present: false });
  run(5);
  sim.handle({ kind: 'dispatch', text: 'Para Claude Code: Nueva pantalla de pagos con su endpoint' });
  sim.handle({ kind: 'task', text: 'Nueva pantalla de pagos con su endpoint' }); // the same request, reported by the agent
  let atBoard = false;
  const managerAtDevs = new Set();
  run(90, () => {
    const m = sim.agents.manager;
    if (!m.seated && Math.hypot(m.x - (SPOT.board.x - 70), m.y - SPOT.board.y) < 4) atBoard = true;
    for (const r of ['frontend', 'backend']) if (!m.seated && Math.hypot(m.x - (TEAM[r].seat.x + 62), m.y - (TEAM[r].seat.y - 6)) < 4) managerAtDevs.add(r);
  });
  const reqs = sim.journal.filter((j) => j.kind === 'requirement');
  assert.equal(reqs.length, 1, 'el encargo y el prompt del agente son un solo requerimiento');
  assert.deepEqual(reqs[0].to, ['frontend', 'backend']);
  assert.ok(atBoard, 'el manager lo lee en la pizarra');
  assert.deepEqual(sim.journal.filter((j) => j.kind === 'arrive').map((j) => j.who).sort(), ['backend', 'frontend'], 'los llamó y llegaron');
  assert.ok(sim.agents.qa.offsite, 'a QA no le toca');
  assert.deepEqual([...managerAtDevs].sort(), ['backend', 'frontend'], 'el manager fue a cada uno');
  assert.deepEqual(sim.journal.filter((j) => j.kind === 'assign').map((j) => j.with[0]), ['frontend', 'backend']);
  assert.ok(said.some((s) => s.who === 'manager' && /Lucía, esto es para ti/.test(s.text)));
  assert.ok(sim.agents.manager.seated && sim.agents.frontend.seated && sim.agents.backend.seated, 'y quedan en sus puestos');
});

test('lo que el agente te pide lo trae el manager a la pizarra, con la mano arriba', () => {
  const { sim, said, run } = office(5);
  const m = sim.agents.manager;
  const atBoard = () => !m.seated && Math.hypot(m.x - (SPOT.board.x - 70), m.y - SPOT.board.y) < 4;
  sim.handle({ kind: 'waiting', role: 'manager', text: 'Claude necesita permiso para usar Bash' });
  sim.handle({ kind: 'waiting', role: 'manager', text: 'Claude necesita permiso para usar Bash' }); // a repeated notice
  let went = false;
  run(20, () => { if (atBoard()) went = true; });
  assert.ok(went, 'Marco fue a la pizarra');
  assert.equal(said.filter((s) => s.who === 'manager' && /Necesitamos tu OK/.test(s.text)).length, 1, 'una sola vez');
  assert.ok(m.handUp && sim.banner?.tone === 'warn', 'y espera tu OK con la mano arriba');
  run(10);
  sim.handle({ kind: 'tool_start', role: 'backend', tool: 'AskUserQuestion', text: 'Te pregunta: ¿Postgres o SQLite?' });
  went = false;
  run(15, () => { if (atBoard()) went = true; });
  assert.ok(went, 'y vuelve con la pregunta');
  assert.ok(said.some((s) => s.who === 'backend' && /Te tengo una pregunta/.test(s.text)), 'quien pregunta lo dice');
  assert.ok(said.some((s) => s.who === 'manager' && /El agente te pregunta algo/.test(s.text)));
});

test('trabajando, los técnicos a veces van a consultar al manager (no siempre)', () => {
  const { sim, said, run } = office(5);
  // Diego and Andrés work all the time; Lucía does nothing
  run(10 * 60, (i) => {
    if (i % 40 === 0) {
      sim.handle({ kind: 'tool_start', role: 'backend', tool: 'Edit', text: 'Editando api.js', ok: true });
      sim.handle({ kind: 'tool_start', role: 'qa', tool: 'Bash', text: 'Ejecutando npm test', ok: true });
    }
  });
  const consults = sim.journal.filter((j) => j.kind === 'consult');
  const by = (id) => consults.filter((c) => c.who === id).length;
  assert.ok(by('backend') >= 1 && by('qa') >= 1, `Diego ${by('backend')}, Andrés ${by('qa')}`);
  assert.ok(by('backend') <= 10 && by('qa') <= 10, 'a veces, no a cada rato');
  assert.equal(by('frontend'), 0, 'quien no trabaja no tiene dudas');
  assert.ok(consults.every((c) => TECH.includes(c.who)));
  // the manager answers
  assert.ok(said.filter((s) => s.who === 'manager').length >= consults.length);
  assert.ok(said.some((s) => s.who === 'backend' && /^Marco, /.test(s.text)));
});

test('QA a veces sueña con calaveras y los devs con pizza (con su factor de azar)', () => {
  const { sim, said, run } = office(4);
  run(30 * 60);
  const dreams = (who) => sim.journal.filter((j) => j.kind === 'dream' && j.who === who);
  assert.ok(dreams('qa').length >= 1 && dreams('qa').every((d) => d.dream === 'skull'), `QA: ${dreams('qa').length}`);
  for (const dev of ['backend', 'frontend']) assert.ok(dreams(dev).length >= 1 && dreams(dev).every((d) => d.dream === 'pizza'), `${dev}: ${dreams(dev).length}`);
  // sometimes: not all the time, and not everyone at the same pace
  for (const who of ['qa', 'backend', 'frontend']) assert.ok(dreams(who).length <= 14, `${who} soñó ${dreams(who).length} veces en 30 minutos`);
  assert.equal(dreams('manager').length, 0);
  assert.ok(said.some((s) => s.who === 'qa' && /💀/.test(s.text)) && said.some((s) => s.who === 'backend' && /🍕/.test(s.text)));
  for (const sprite of [SKULL, PIZZA]) assert.ok(sprite.every((row) => row.length === sprite[0].length));
});

test('a las 13:00 el equipo se va a almorzar a la cafetería (salvo quien está trabajando) y después vuelve', () => {
  const { sim, said, run, now } = office(6, { hour: 12 + 58 / 60 });
  let maxAtTables = 0;
  let foods = new Set();
  const seats = [...CAFE_SEATS.back, ...CAFE_SEATS.front];
  const { x: tx, y: ty, w: tw } = CAFE.table;
  const crossed = [];
  run(4 * 60, (i) => {
    if (i % 40 === 0) sim.handle({ kind: 'tool_start', role: 'backend', tool: 'Edit', text: 'Editando api.js', ok: true });
    const perched = Object.values(sim.agents).filter((a) => a.perch && seats.some((s) => s.x === a.x && s.y === a.y));
    maxAtTables = Math.max(maxAtTables, perched.length);
    for (const a of perched) foods.add(a.food);
    // nobody crosses the table: each chair is reached from behind or from the front
    for (const a of Object.values(sim.agents)) if (!a.perch && a.x > tx - tw / 2 && a.x < tx + tw / 2 && a.y > ty + 2 && a.y < ty + 44) crossed.push(`${a.id}@${Math.round(a.x)},${Math.round(a.y)}`);
  });
  assert.ok(sim.journal.some((j) => j.kind === 'lunch'), 'a las 13:00 salen a almorzar');
  assert.ok(sim.lunch, 'siguen almorzando');
  assert.equal(maxAtTables, 3, 'todos sentados a la mesa de la cafetería…');
  assert.deepEqual(crossed, [], 'nadie camina por encima de la mesa');
  // the manager, behind the table (facing us); the workers, in front (from behind)
  assert.ok(sim.agents.manager.cafeSeat?.row === 'back' && !sim.agents.manager.back);
  for (const id of ['frontend', 'qa']) assert.ok(sim.agents[id].cafeSeat?.row === 'front' && sim.agents[id].back, id);
  assert.ok(!sim.agents.backend.perch && sim.agents.backend.food === '🥪', '…menos Diego, que el agente lo tiene trabajando');
  assert.ok(foods.has('🍕') && foods.has('🍝'));
  assert.ok(said.some((s) => s.who === 'manager' && /almorzar|comer|almuerzo/i.test(s.text)));
  // if the agent needs her, Lucía leaves lunch and goes back to her spot
  sim.handle({ kind: 'tool_start', role: 'frontend', tool: 'Edit', text: 'Editando App.vue', ok: true });
  run(20);
  assert.ok(sim.agents.frontend.seated && !sim.agents.frontend.lunch);
  // by 14:00 at the latest, everyone is back
  run(60 * 60);
  assert.ok(sim.journal.some((j) => j.kind === 'lunchend'));
  assert.ok(!sim.lunch && Object.values(sim.agents).every((a) => !a.lunch && !a.cafeSeat && (!a.perch || a.back)), `${now()}`); // on the sofa (watching TV) is not lunch
  assert.equal(sim.journal.filter((j) => j.kind === 'lunch').length, 1, 'se almuerza una vez al día');
});

test('a veces el servidor se incendia y el equipo técnico lo apaga y lo repara', () => {
  const { sim, said, run } = office(21);
  run(5);
  assert.ok(sim.ignite());
  let carried = false, maxLevel = 0;
  const phases = new Set();
  run(70, () => {
    if (sim.agents.backend.carry === 'ext') carried = true;
    if (sim.fire) { phases.add(sim.fire.phase); maxLevel = Math.max(maxLevel, sim.fire.level); }
  });
  assert.ok(carried, 'Diego tomó el extintor');
  assert.deepEqual([...phases], ['burning', 'fighting', 'repair', 'done']);
  assert.equal(maxLevel, 1);
  assert.equal(sim.fire, null);
  assert.equal(sim.extinguisher, 'floor', 'y lo devolvió');
  const repaired = sim.journal.find((j) => j.kind === 'repaired');
  assert.ok(repaired && repaired.who === 'backend' && repaired.with.includes('frontend') && !repaired.with.includes('manager'));
  assert.ok(said.some((s) => s.who === 'manager' && /al rack/.test(s.text)) && said.some((s) => s.who === 'backend' && /arriba/.test(s.text)));
  assert.ok(sim.particles.length >= 0 && Object.values(sim.agents).every((a) => a.seated), 'todos de vuelta');
  assert.ok(sim.particles.every((p) => p.y < 600));
  // and on its own, by chance: in an hour it happens at some point, but not all the time
  const { sim: s2, run: run2 } = office(31);
  run2(60 * 60, (i) => { if (i % 60 === 0) s2.handle({ kind: 'tool_start', role: 'backend', tool: 'Bash', text: 'npm run build', ok: true }); });
  const fires = s2.journal.filter((j) => j.kind === 'fire').length;
  assert.ok(fires >= 1 && fires <= 7, `${fires} incendios en una hora`);
  assert.ok(s2.journal.filter((j) => j.kind === 'repaired').length >= fires - 1);
  assert.ok(RACK.w > 0);
});

test('lo que hace el harness se ve en la oficina: tests rojos → pesadillas de QA; verde → calma', () => {
  const { sim, said, run } = office(17);
  run(3);
  sim.agents.qa.mind.dream = 0; // no pending dreams: whatever happens is because of the tests
  sim.handle({ kind: 'tool_start', role: 'qa', tool: 'Bash', text: 'npm test', ok: true });
  sim.handle({ kind: 'tool_end', role: 'qa', tool: 'Bash', text: '3 tests fallaron', ok: false });
  run(6);
  const nightmare = sim.journal.find((j) => j.kind === 'dream' && j.who === 'qa');
  assert.ok(nightmare && nightmare.dream === 'skull' && nightmare.cause === 'fallaron los tests', JSON.stringify(nightmare));
  assert.match(nightmare.text, /pesadilla/);
  assert.ok(said.some((s) => s.who === 'qa' && /💀/.test(s.text)));
  // in RED (TDD) failing is expected: no nightmare
  const { sim: tdd, run: runTdd } = office(17);
  runTdd(3);
  tdd.agents.qa.mind.dream = 0;
  tdd.handle({ kind: 'phase', role: 'qa', phase: 'red', text: 'tests del carrito' });
  tdd.handle({ kind: 'tool_end', role: 'qa', tool: 'Bash', phase: 'red', text: 'falla como se esperaba', ok: false });
  runTdd(6);
  assert.ok(!tdd.journal.some((j) => j.kind === 'dream' && j.who === 'qa'));
  // and when they pass, it goes away
  sim.agents.qa.dream = { kind: 'skull', start: 0, until: Infinity };
  sim.handle({ kind: 'tool_end', role: 'qa', tool: 'Bash', text: 'npm test', ok: true });
  run(3);
  assert.equal(sim.agents.qa.dream, null);
});

test('lo que hace el harness se ve en la oficina: el subagente de backend teclea; errores seguidos incendian el servidor', () => {
  const { sim, run } = office(19);
  run(3);
  for (const role of ['backend']) sim.handle({ kind: 'tool_start', role, session: 'main', tool: 'Edit', text: 'En lo suyo' }); // the role's own character is busy: a newcomer comes
  sim.handle({ kind: 'subagent_start', role: 'backend', subId: 's1', text: 'Implementar el endpoint de pagos' });
  run(20);
  const diego = sim.agents.backend;
  const [nuevo] = sim.ghosts;
  assert.ok(nuevo?.seated && nuevo.badges.has('s1'), 'llegó alguien nuevo de backend, sentado en un puesto temporal con la carpeta del subagente');
  assert.deepEqual([nuevo.role, nuevo.cfg.seat], ['backend', HOT_DESKS[0]]);
  sim.handle({ kind: 'tool_start', role: 'backend', subId: 's1', tool: 'Edit', text: 'Editando pagos.js', ok: true });
  assert.equal(nuevo.state, 'working', 'y teclea él');
  // a streak of backend errors overheats the rack until it catches fire
  let fired = false;
  for (let i = 0; i < 8 && !fired; i++) {
    sim.handle({ kind: 'tool_end', role: 'backend', tool: 'Bash', text: 'npm run build: error', ok: false });
    run(6);
    fired = sim.journal.some((j) => j.kind === 'fire');
  }
  const fire = sim.journal.find((j) => j.kind === 'fire');
  assert.ok(fire, 'se incendió');
  assert.equal(fire.cause, 'demasiados errores seguidos');
  assert.ok(sim.journal.some((j) => j.kind === 'consult' && j.who === 'backend') || diego.mind.doubt >= 0.9 || sim.journal.some((j) => j.kind === 'fire'), 'quedó con dudas');
});

test('lo que hace el harness se ve en la oficina: al terminar la tarea, festejo y a veces pizza', () => {
  const { sim: s2, run: run2 } = office(3);
  run2(3);
  s2.handle({ kind: 'done', text: 'Pagos listos' });
  run2(20);
  assert.ok(s2.journal.some((j) => j.kind === 'dream' && j.dream === 'pizza' && j.cause === 'terminaron la tarea'));
});

test('el fin de turno se dibuja tranquilo: sin festejo, sin confetti, el personaje dice su línea', () => {
  const { sim, said, run } = office(13);
  run(3);
  sim.handle({ kind: 'turn_end', role: 'manager', text: 'x' });
  assert.equal(sim.banner, null, 'sin banner de festejo');
  assert.ok(!sim.particles.some((p) => p.kind === 'confetti'), 'sin partículas de confetti');
  assert.ok(said.some((s) => s.who === 'manager' && s.text === 'x'), 'el manager dice el texto del evento');
  // without text, it falls back to the i18n's calm line (the same as closing a phase)
  sim.handle({ kind: 'turn_end', role: 'manager' });
  assert.ok(said.some((s) => s.who === 'manager' && s.text === '✔ Termino mi turno'));
  assert.ok(!sim.particles.some((p) => p.kind === 'confetti'), 'sigue sin confetti');
});

test('el fin de un subagente no festeja: nota chica de subtarea, sin confetti y sin saltos', () => {
  const { sim, said, run } = office(17);
  run(3);
  const analyst = sim.agents.qa;
  const jumpBefore = analyst.jumpUntil;
  sim.handle({ kind: 'subagent_end', role: 'qa', subId: 's', text: 'x' });
  assert.ok(!sim.particles.some((p) => p.kind === 'confetti'), 'sin confetti: el festejo grande es del merge');
  assert.ok(sim.particles.some((p) => p.kind === 'check'), 'una notita chica con ✔ (check)');
  assert.equal(analyst.jumpUntil, jumpBefore, 'no salta: terminó una subtarea, no el cierre');
  assert.ok(said.some((s) => s.who === 'qa' && /✔/.test(s.text)), 'el diálogo conserva el ✔ de subtarea');
});

test('release y done festejan distinto: 🚀 el deploy real, 🎉 el merge', () => {
  const { sim, run } = office(31);
  run(3);
  sim.handle({ kind: 'phase', role: 'manager', phase: 'release', text: 'v1.4.0' });
  assert.ok(sim.banner.text.startsWith('🚀 Deploy'), `el deploy usa 🚀 Deploy: ${sim.banner.text}`);
  assert.ok(!sim.banner.text.startsWith('🎉'), 'el deploy no usa el 🎉 del merge');
  assert.ok(sim.particles.some((p) => p.kind === 'confetti'), 'el deploy festeja con confetti');
  sim.handle({ kind: 'done', text: 'merge' });
  assert.ok(sim.banner.text.startsWith('🎉'), `el merge usa 🎉: ${sim.banner.text}`);
  assert.ok(sim.particles.some((p) => p.kind === 'confetti'), 'el merge festeja con confetti');
});

test('a quién le toca cada requerimiento', () => {
  assert.deepEqual(assignees('Arreglar el bug del login'), ['backend', 'qa']);
  assert.deepEqual(assignees('Cambiar la paleta y el logo'), ['frontend']);
  assert.deepEqual(assignees('Nueva página de perfil'), ['frontend']);
  assert.deepEqual(assignees('Investigar opciones de arquitectura'), ['backend']);
});

test('reset deja a todos en su puesto, sin conversaciones ni sueños', () => {
  const { sim, run } = office(9);
  run(4 * 60);
  sim.ignite();
  run(3);
  sim.reset();
  assert.equal(sim.fire, null);
  for (const a of Object.values(sim.agents)) {
    assert.ok(a.seated && !a.queue.length && !a.scene && !a.dream && !a.hidden && !a.lunch && !a.perch);
    assert.deepEqual([a.x, a.y], [a.cfg.seat.x, a.cfg.seat.y]);
  }
  assert.equal(sim.scenes.length, 0);
});

test('la terminal dibuja los sueños: la calavera y la pizza', () => {
  const { sim, run, now } = office(2);
  run(1);
  const L = computeLayout(280, 70); // large: the dream in pixel art (when small it goes as an emoji)
  const model = { selected: null, log: [], sessions: new Map(), connection: { ok: true, label: '' }, endpoints: [], tasks: { tasks: [], agents: [] }, pipelines: [], targets: [] };
  const render = (kind) => {
    sim.agents.qa.dream = { kind, start: now() - 1000, until: now() + 10_000 };
    const scr = new Screen({ colorMode: 'truecolor' });
    scr.resize(280, 70);
    drawFrame(scr, L, sim, model, now());
    return scr.flush();
  };
  // the dream's colors show up in the output (the pizza's pepperoni, the skull's grey)
  assert.match(render('pizza'), /214;40;40/);
  assert.match(render('skull'), /201;204;214/);
  for (const sp of [SKULL, PIZZA]) assert.ok(sp.every((row) => row.length === sp[0].length));
  // in a small terminal, as an emoji
  const small = new Screen({ colorMode: 'truecolor' });
  small.resize(100, 30);
  sim.agents.qa.dream = { kind: 'skull', start: now() - 1000, until: now() + 10_000 };
  drawFrame(small, computeLayout(100, 30), sim, model, now());
  assert.match(small.flush(), /💀/);
});

test('el clima de afuera: cuando cambia, se anota y alguien lo comenta; los truenos asustan', () => {
  const { sim, said, run } = office(21);
  run(5);
  sim.setWeather({ ...CLEAR, kind: 'rain', clouds: 1, precip: 0.7 });
  run(6);
  const news = sim.journal.filter((j) => j.kind === 'weather');
  assert.equal(news.length, 1);
  assert.match(news[0].text, /llover/);
  assert.ok(said.some((x) => /llov|paraguas|lluvia/i.test(x.text)), 'alguien comenta la lluvia');
  // drizzle and rain are the same for commenting: it is not repeated
  sim.setWeather({ ...CLEAR, kind: 'drizzle', clouds: 0.9, precip: 0.3 });
  run(2);
  assert.equal(sim.journal.filter((j) => j.kind === 'weather').length, 1);
  // with a storm, the thunder
  sim.setWeather({ ...CLEAR, kind: 'storm', clouds: 1, precip: 1 });
  const shaken = new Set();
  run(120, () => { for (const a of Object.values(sim.agents)) if (a.shakeUntil > 0) shaken.add(a.id); });
  assert.ok(shaken.size >= 1, 'algún trueno asustó a alguien');
  assert.match(sim.journal.filter((j) => j.kind === 'weather').at(-1).text, /tormenta/);
  assert.equal(sim.weather.kind, 'storm');
  // without weather from the server, it is simulated
  sim.setWeather(null);
  assert.equal(sim.weather.source, 'simulado');
});

test('la tele: se sientan en el sofá de espaldas, sin atravesar la tele, y vuelven; el trabajo los saca', () => {
  const { sim, run } = office(5);
  run(2);
  const d = sim.agents.backend;
  assert.ok(sim.watchTV('backend', { cause: 'prueba' }));
  // through the lower aisle you pass behind the TV; what you cannot do is go down through it
  const tv = { x0: TV.x - TV.w / 2, x1: TV.x + TV.w / 2, y0: 470, y1: TV.feet };
  let crossed = false, sat = false;
  run(30, () => {
    if (d.x > tv.x0 && d.x < tv.x1 && d.y > tv.y0 && d.y < tv.y1) crossed = true;
    if (d.back && d.perch && d.y === SOFA.y && SOFA.seats.includes(d.x)) sat = true;
  });
  assert.ok(sat, 'se sentó en el sofá, de espaldas');
  assert.ok(!crossed, 'no atraviesa la tele');
  assert.match(sim.journal.find((j) => j.kind === 'tv').text, /Diego se sienta a ver tele 📺 \(prueba\)/);
  // one more: takes another sofa spot
  assert.ok(sim.watchTV('qa'));
  run(20);
  assert.ok(sim.agents.qa.back && sim.agents.qa.x !== d.x);
  // if the agent needs them, they leave the TV and go back to their spot (from the side)
  sim.handle({ kind: 'tool_start', role: 'backend', tool: 'Edit', text: 'Editando api.js', ok: true });
  run(15, () => { if (d.x > tv.x0 && d.x < tv.x1 && d.y > tv.y0 && d.y < tv.y1) crossed = true; });
  assert.ok(d.seated && !d.back && d.tvSeat === null);
  assert.ok(!crossed);
  run(60);
  assert.ok(sim.agents.qa.seated && !sim.agents.qa.back, 'al rato, el resto también vuelve');
});

test('mientras el agente espera tu OK, uno se toma un café y otro se pone a ver tele', () => {
  const { sim, run } = office(9);
  run(2);
  sim.handle({ kind: 'waiting', role: 'manager', text: '¿Apruebas el plan?' });
  run(10);
  const tv = sim.journal.find((j) => j.kind === 'tv');
  assert.ok(tv && /esperan tu OK/.test(tv.text));
});

test('sin clima real, el clima simulado (y el sol) es el de la ciudad de la oficina, no el de la zona', () => {
  const sim = createSim({ zone: 'America/Santiago', wall: () => Date.UTC(2026, 11, 21, 15) });
  assert.equal(sim.weather.place, 'Santiago');
  const santiago = sim.weather.sunset;
  sim.setPlace({ name: 'Punta Arenas', lat: -53.16, lon: -70.91 });
  assert.deepEqual([sim.weather.place, sim.weather.lat], ['Punta Arenas', -53.16]);
  assert.ok(sim.weather.sunset > santiago + 0.5, 'en el sur, en verano, el sol se pone más tarde');
  sim.setPlace(null);
  assert.equal(sim.weather.place, 'Santiago');
});

test('las charlas hablan de lo que pasa: quién hace qué, cómo va el tablero y quién se trabó', () => {
  const { sim, said, run } = office(9);
  sim.setBoard({ title: 'Envío gratis', todos: [{ content: 'tests', status: 'completed' }, { content: 'shipping()', status: 'in_progress' }] });
  for (let i = 0; i < 12; i++) {
    sim.handle({ kind: 'tool_start', role: 'backend', tool: 'Bash', text: 'Corriendo los tests' });
    if (i === 6) sim.handle({ kind: 'tool_end', role: 'frontend', tool: 'Edit', ok: false, text: 'Falló' });
    for (const id of ['manager', 'qa']) sim.agents[id].mind.social = 2;
    run(20);
  }
  const chat = said.filter((s) => ['manager', 'qa'].includes(s.who)).map((s) => s.text);
  assert.ok(chat.some((x) => /Diego anda corriendo los tests|Vamos 1 de 2 en el tablero/.test(x)), chat.join(' | '));
  assert.ok(!chat.some((x) => /\$ /.test(x)), 'nunca un comando');
});

test('cada subagente es alguien nuevo que llega, trabaja en un puesto temporal y se va al terminar', () => {
  const { sim, said, run } = office(4);
  run(2);
  for (const role of ['backend', 'qa', 'frontend']) sim.handle({ kind: 'tool_start', role, session: 'main', tool: 'Edit', text: 'En lo suyo' }); // the role's own character is busy: a newcomer comes
  for (const [subId, role] of [['a', 'backend'], ['b', 'qa'], ['c', 'frontend']]) sim.handle({ kind: 'subagent_start', role, subId, text: `parte ${subId}` });
  const [a, b, c] = sim.ghosts;
  assert.deepEqual([a.x, a.y, a.fade, a.seated], [ENTRANCE.spot.x, ENTRANCE.spot.y, 0, false], 'entra por la puerta, todavía invisible');
  assert.ok(sim.entrance.doorAt >= 0, 'se abre la puerta de la oficina');
  run(25);
  assert.deepEqual([a.cfg.seat, b.cfg.seat, c.cfg.seat], HOT_DESKS.slice(0, 3), 'un escritorio para cada uno');
  assert.ok(c.seated && c.desk === 2, 'nadie queda en la mesa de reuniones');
  assert.ok(a.fade === 1 && a.seated && a.cfg.shirt === TEAM.backend.shirt && a.cfg.name !== TEAM.backend.name, 'otra persona, con la camisa de su rol');
  assert.ok(said.some((x) => x.who === 'manager' && x.text.startsWith(`${a.cfg.name}, `)), 'Marco le lleva la tarjeta');
  sim.handle({ kind: 'tool_start', role: 'backend', subId: 'a', tool: 'Bash', text: 'Corriendo los tests' });
  assert.equal(a.state, 'working');
  assert.ok(!sim.agents.backend.history.some((h) => h.text === 'Corriendo los tests'), 'Diego no: el trabajo del subagente es del nuevo');
  sim.handle({ kind: 'subagent_end', role: 'backend', subId: 'a', text: 'listo' });
  assert.ok(a.leaving, 'se va');
  assert.ok(!/me voy/.test(a.bubble?.text) && /me voy/.test(a.nextLine?.text), 'la despedida espera a que se lea lo anterior');
  run(2);
  assert.match(a.bubble?.text || '', /me voy/, 'y se despide');
  run(30);
  assert.ok(!sim.ghosts.includes(a), 'se fue (por el ascensor, y su escritorio con él)');
  assert.equal(sim.ghosts.length, 2);
  sim.handle({ kind: 'done', role: 'manager', text: 'Terminado' });
  run(35);
  assert.equal(sim.ghosts.length, 0, 'al terminar la tarea se van todos');
  assert.ok(sim.journal.some((j) => j.kind === 'newcomer') && sim.journal.some((j) => j.kind === 'farewell'));
});

test('los extras aparecen según la necesidad: el primer subagente de un rol lo toma su personaje si está libre', () => {
  const { sim, run } = office(9);
  run(2);
  // Diego (backend) is free: the first backend subagent is his, nobody comes up
  sim.handle({ kind: 'subagent_start', role: 'backend', subId: 'b1', session: 's', text: 'el endpoint' });
  assert.equal(sim.ghosts.length, 0, 'sin extras: Diego estaba libre');
  assert.ok(sim.agents.backend.badges.has('b1'), 'Diego lo tiene');
  sim.handle({ kind: 'tool_start', role: 'backend', subId: 'b1', session: 's', tool: 'Edit', text: 'Editando el endpoint' });
  assert.equal(sim.agents.backend.history[0].text, 'Editando el endpoint', 'sus herramientas son de Diego');
  // a second one while Diego is busy: now a newcomer comes in by the door
  sim.handle({ kind: 'subagent_start', role: 'backend', subId: 'b2', session: 's', text: 'la migración' });
  assert.deepEqual(sim.ghosts.map((g) => g.subId), ['b2'], 'Diego ya estaba ocupado: llega un extra');
  // Diego's ends: he is free again, and the next one is his
  sim.handle({ kind: 'subagent_end', role: 'backend', subId: 'b1', session: 's', text: 'listo' });
  assert.ok(!sim.agents.backend.badges.has('b1'));
  sim.handle({ kind: 'turn_end', role: 'manager', session: 's' });
  run(30);
  sim.handle({ kind: 'subagent_start', role: 'backend', subId: 'b3', session: 's', text: 'otra' });
  assert.ok(!sim.ghosts.some((g) => g.subId === 'b3'), 'libre otra vez: es de Diego');
});

test('al terminar el turno del agente se van sus nuevos, aunque el fin de un subagente nunca haya llegado', () => {
  const { sim, run } = office(6);
  for (const role of ['qa', 'backend']) sim.handle({ kind: 'tool_start', role, session: 'main', tool: 'Edit', text: 'En lo suyo' }); // the role's own character is busy: a newcomer comes
  sim.handle({ kind: 'subagent_start', role: 'qa', subId: 'x', session: 'pi-1', text: 'tests' });
  sim.handle({ kind: 'subagent_start', role: 'backend', subId: 'y', session: 'otra', text: 'api' });
  run(15);
  sim.handle({ kind: 'turn_end', role: 'manager', session: 'pi-1' });
  run(20);
  assert.deepEqual(sim.ghosts.map((g) => g.subId), ['y'], 'sólo los de esa sesión');
});

test('nadie atraviesa paredes ni entra al archivo: a la cafetería se entra por el hueco de las jardineras, y cada uno vuelve a su puesto', () => {
  const { sim, run } = office(21, { hour: 12 + 58 / 60 }); // lunch: everyone walks to the café
  for (const [subId, role] of [['n1', 'backend'], ['n2', 'qa']]) sim.handle({ kind: 'subagent_start', role, subId, text: subId });
  const last = new Map();
  const bad = [];
  const gap = (y) => PARTITION.every(([y0, y1]) => y < y0 || y > y1);
  run(180, () => {
    for (const a of [...Object.values(sim.agents), ...sim.ghosts]) {
      const p = last.get(a) || { x: a.x, y: a.y };
      // into the archive's room: nobody (it is behind glass)
      if (a.x > ARCHIVE_ROOM.x && a.y < ARCHIVE_ROOM.front - 4 && !a.hidden) bad.push(`${a.id} en el archivo (${Math.round(a.x)}, ${Math.round(a.y)})`);
      // across the café's planters (x = CAFE.x - 6): only through their gaps
      const wall = CAFE.x - 6;
      if ((p.x < wall) !== (a.x < wall) && a.y > ARCHIVE_ROOM.front && !gap(a.y)) bad.push(`${a.id} por las jardineras en y=${Math.round(a.y)}`);
      last.set(a, { x: a.x, y: a.y });
    }
  });
  assert.deepEqual(bad, []);
  assert.ok(sim.journal.some((j) => j.kind === 'lunch'));
  run(65 * 60);
  for (const a of Object.values(sim.agents)) assert.ok(a.seated || a.queue.length, `${a.id} volvió`);
});

test('lo que entra al archivo lo cuenta el manager junto a su vidrio (o desde su escritorio si está ocupado)', () => {
  const { sim, said, run } = office(3);
  run(2);
  sim.archiveNews('Guardé la decisión «Usar Postgres»', '📄');
  run(20);
  assert.ok(said.some((s) => s.who === 'manager' && /Usar Postgres/.test(s.text)));
  const m = sim.agents.manager;
  assert.ok(m.seated || m.queue.length, 'y vuelve');
  // busy: says it from the desk, without walking
  sim.handle({ kind: 'tool_start', role: 'manager', tool: 'Task', text: 'Coordinando', ok: true });
  const before = said.length;
  sim.archiveNews('Instalé la skill pdf');
  assert.ok(said.slice(before).some((s) => s.who === 'manager' && /skill pdf/.test(s.text)));
  assert.ok(ARCHIVE_SPOT.x < ARCHIVE_ROOM.x, 'se para del lado de la oficina');
});

test('el ánimo sale de señales reales: errores seguidos estresan a quien los cometió; un acierto se lo pasa', () => {
  const { sim, said, run } = office();
  const fail = () => sim.handle({ kind: 'tool_end', role: 'backend', tool: 'Bash', ok: false, text: 'npm run build' });
  fail(); fail();
  assert.equal(sim.agents.backend.stress.n, 2);
  assert.ok(!said.some((s) => s.who === 'backend' && /😰/.test(s.text)), 'dos errores todavía no');
  fail();
  assert.equal(sim.agents.backend.stress.n, 3);
  assert.ok(said.some((s) => s.who === 'backend' && /😰/.test(s.text)), 'al tercero lo dice');
  run(20);
  assert.ok(sim.agents.backend.stress, 'sigue estresado un rato');
  sim.handle({ kind: 'tool_end', role: 'backend', tool: 'Bash', ok: true, text: 'npm run build' });
  assert.equal(sim.agents.backend.stress, null, 'funcionó: se le pasa');
  // without new errors it wears off by itself
  fail();
  run(6 * 60);
  assert.equal(sim.agents.backend.stress, null);
});

test('el ánimo sale de señales reales: con poco contexto el manager y quien trabaja se cansan; al compactar, como nuevos', () => {
  const { sim, said, run } = office();
  sim.setContext(0.8);
  assert.equal(sim.fatigue, null);
  sim.handle({ kind: 'tool_start', role: 'frontend', tool: 'Edit', text: 'Editando el checkout' });
  sim.setContext(0.12);
  assert.deepEqual(sim.fatigue, { left: 0.12 });
  assert.ok(said.some((s) => s.who === 'manager' && /12%/.test(s.text)), 'el manager avisa que queda poco');
  run(1);
  assert.equal(sim.agents.manager.tired, true);
  assert.equal(sim.agents.frontend.tired, true, 'quien trabaja también');
  assert.equal(sim.agents.qa.tired, false, 'quien no, no');
  sim.setContext(0.1);
  assert.equal(said.filter((s) => s.who === 'manager' && /contexto/.test(s.text)).length, 1, 'lo dice una vez');
  sim.setContext(0.9); // compacted
  assert.equal(sim.fatigue, null);
  run(1);
  assert.equal(sim.agents.manager.tired, false);
  assert.ok(said.some((s) => s.who === 'manager' && /(compactado|Memoria fresca)/.test(s.text)));
});

// The badge over each character: it comes with what their agent does and goes when that session's turn
// ends (another session's turn does not take it away), or after a while without news.
test('el badge sobre cada personaje: llega con lo que hace su agente y se va al terminar su turno', () => {
  const { sim, run } = office();
  sim.handle({ kind: 'tool_start', session: 's1', role: 'backend', tool: 'Edit', text: 'Editando el carrito', badge: '✏️ cart.js' });
  sim.handle({ kind: 'tool_start', session: 's2', role: 'qa', tool: 'Bash', text: 'Corriendo los tests', badge: '🧪 tests' });
  assert.equal(sim.agents.backend.badge, '✏️ cart.js');
  assert.equal(sim.agents.qa.badge, '🧪 tests');
  sim.handle({ kind: 'turn_end', session: 's1', role: 'manager', text: 'termina su turno' });
  assert.equal(sim.agents.backend.badge, null, 'su sesión terminó el turno');
  assert.equal(sim.agents.qa.badge, '🧪 tests', 'la otra sesión sigue');
  // a newcomer (a subagent) wears its own
  for (const role of ['frontend']) sim.handle({ kind: 'tool_start', role, session: 'main', tool: 'Edit', text: 'En lo suyo' }); // the role's own character is busy: a newcomer comes
  sim.handle({ kind: 'subagent_start', session: 's2', role: 'frontend', subId: 'sub-1', agentType: 'ex-frontend', text: 'La pantalla de pago', badge: '👥 ex-frontend' });
  assert.equal(sim.ghosts[0].badge, '👥 ex-frontend');
  // without news it goes away by itself
  run(TAG_MS / 1000 + 5);
  assert.equal(sim.agents.qa.badge, null);
});

test('un turno abierto sigue "trabajando" aunque no lleguen eventos; al cerrarse queda libre', () => {
  const { sim, run } = office();
  const be = sim.agents.backend;
  sim.handle({ kind: 'tool_start', role: 'backend', tool: 'Bash', session: 's1', text: 'Compilando' });
  run(30); // far beyond the 6 s a tool shows
  assert.equal(be.state, 'working', 'a long tool call is still work, not "free"');
  sim.handle({ kind: 'turn_end', role: 'backend', session: 's1' });
  run(30);
  assert.equal(be.state, 'idle', 'the turn ended: now they are free');
});

test('una herramienta que falla no deja al personaje "bloqueado"', () => {
  const { sim, run } = office();
  const be = sim.agents.backend;
  sim.handle({ kind: 'tool_start', role: 'backend', tool: 'Bash', session: 's1', text: 'npm test' });
  sim.handle({ kind: 'tool_end', role: 'backend', tool: 'Bash', session: 's1', ok: false, text: 'falló' });
  run(2);
  assert.notEqual(be.state, 'blocked');
});

test('una burbuja dura lo que se tarda en leerla, y una línea nueva no borra la anterior sin dejarla leer', () => {
  const { sim, run } = office();
  const tl = sim.agents.backend;
  run(1);
  // the time to read: a long line stays longer, never less than what it asks for, and not forever
  assert.ok(readMs('Listo') < readMs('Revisé el flujo de pago completo y encontré dos casos sin test'));
  assert.equal(readMs('ok', 5000), 5000);
  assert.equal(readMs('x'.repeat(5000)), SAY.max);
  tl.say('Revisé el flujo de pago completo y encontré dos casos sin test');
  const long = tl.bubble.until - tl.bubble.at;
  tl.bubble = null;
  tl.say('Listo');
  assert.ok(tl.bubble.until - tl.bubble.at < long);
  // a new line right away waits for the current one (the latest one waiting wins)
  tl.bubble = null;
  tl.say('Primero esto');
  tl.say('Después esto');
  tl.say('Y al final esto');
  assert.equal(tl.bubble.text, 'Primero esto', 'la de recién no se pisa');
  assert.equal(tl.nextLine.text, 'Y al final esto');
  run(SAY.min / 1000 + 0.2);
  assert.equal(tl.bubble.text, 'Y al final esto', 'y aparece cuando ya se leyó la anterior');
  // the same line again only keeps it up; an error does not wait
  const until = tl.bubble.until;
  tl.say('Y al final esto');
  assert.ok(tl.bubble.until >= until && !tl.nextLine);
  tl.say('¡Se cayó el build!', 4000, 'error');
  assert.equal(tl.bubble.text, '¡Se cayó el build!');
});

test('en una conversación hablan de a uno: el siguiente contesta cuando el anterior ya se leyó', () => {
  const { said, run } = office(11);
  run(12 * 60);
  const lines = said.filter((l) => l.scene);
  assert.ok(lines.length >= 8, `conversaron (${lines.length} líneas)`);
  let checked = 0;
  for (let i = 1; i < lines.length; i++) {
    const [a, b] = [lines[i - 1], lines[i]];
    if (a.scene !== b.scene || a.who === b.who) continue;
    checked++;
    assert.ok(b.t - a.t >= readMs(a.text, 2600) * 0.85 + 200, `«${a.text}» → «${b.text}» a los ${b.t - a.t} ms`);
  }
  assert.ok(checked >= 3, `respuestas revisadas: ${checked}`);
});

test('la oficina tranquila tiene vida: llega gente del edificio (tele, café, charla), nunca a un escritorio, y se va cuando llega el equipo', async () => {
  const { EXTRAS } = await import('../public/sim.js');
  const { buildScene } = await import('../public/scene.js');
  const { sim, run } = office(11, { present: false });
  run(5);
  assert.equal(sim.extras.length, 0, 'no llegan de golpe');
  // only the manager is here: the office wants company
  const seen = new Set();
  let most = 0;
  run(300, () => {
    most = Math.max(most, sim.extras.filter((e) => !e.leaving).length);
    for (const e of sim.extras) {
      assert.equal(e.desk, -1, 'nunca toman un escritorio');
      assert.ok(!e.seated, 'nunca se sientan a trabajar');
      if (e.tvSeat != null && e.back) seen.add('tv');
      if (e.coffeeAt != null) seen.add('coffee');
      if (e.scene?.kind === 'extrachat') seen.add('chat');
    }
  });
  assert.equal(most, EXTRAS.max, `hasta ${EXTRAS.max} con la oficina casi vacía`);
  assert.ok(seen.size >= 3, `hacen vida de oficina: ${[...seen].join(', ')}`);
  // they are in the scene, as their own kind (not the team, not a newcomer)
  const scene = buildScene(sim, { now: 305_000 });
  assert.ok(scene.visitors.some((v) => v.kind === 'extra'));
  assert.ok(Object.keys(scene.team).every((id) => !id.startsWith('extra:')));
  // the team comes with work: the office fills up, and the extras leave by the door
  for (const role of ['backend', 'frontend', 'qa']) sim.handle({ kind: 'tool_start', role, tool: 'Edit', text: 'Editando', ok: true });
  run(120);
  assert.equal(sim.extras.length, 0, 'con el equipo completo, se fueron todos');
  assert.ok(sim.agents.backend.seated && !sim.agents.backend.offsite, 'el equipo trabaja en su escritorio');
});

test('sin extras: createSim({ extras: false }) deja la oficina sólo con su gente', () => {
  let t = 0;
  const sim = createSim({ clock: () => t, random: () => 0.5, extras: false });
  for (let i = 0; i < 2000; i++) { t += 50; sim.step(0.05, t); }
  assert.equal(sim.extras.length, 0);
});

test('deliberate: la head of product va al manager, conversa y vuelve a su escritorio', () => {
  let t = 0;
  const sim = createSim({ clock: () => t, random: () => 0.5, present: true, extras: false });
  sim.setResidents([{ id: 'plugin:product-owner', skill: 'product', look: { name: 'Martina', sex: 'f', title: 'Head of product' } }]);
  const g = sim.resident('plugin:product-owner');
  assert.ok(g, 'la residente está en su escritorio');
  const home = { x: g.x, y: g.y };
  assert.equal(sim.deliberate('plugin:product-owner', 'manager', [['Martina', 'Quiero agregar pagos'], ['manager', 'Veamos la arquitectura']]), true);
  const said = new Set();
  for (let i = 0; i < 500; i++) { t += 50; sim.step(0.05, t); for (const a of [g, sim.agents.manager]) if (a.bubble) said.add(a.bubble.text); }
  assert.ok(said.has('Quiero agregar pagos'), 'ella dice lo que necesita');
  assert.ok(said.has('Veamos la arquitectura'), 'el manager le contesta');
  assert.deepEqual([Math.round(g.x), Math.round(g.y), g.seated], [Math.round(home.x), Math.round(home.y), true], 'vuelve a su escritorio');
});

test('al abrir la página, quien estaba trabajando recuerda en qué y de qué sesión', () => {
  const sim = createSim({ present: true, linger: Infinity });
  sim.restore({ backend: { status: 'working', text: 'Leyendo pagos.js', session: 's1' }, qa: { status: 'idle', text: '' } }, []);
  assert.deepEqual([sim.agents.backend.state, sim.agents.backend.text, sim.agents.backend.restored], ['working', 'Leyendo pagos.js', 's1']);
  assert.equal(sim.agents.qa.restored, undefined);
});

test('lo que un personaje hace en la escena: cada acto del SDK lo mueve el juego, llega a la escena y vuelve a su escritorio', () => {
  for (const what of ACTS) {
    const { sim, run } = office(3);
    sim.setResidents([{ id: 'crew:ana', look: { name: 'Ana', sex: 'f' } }]);
    const a = sim.resident('crew:ana');
    const home = { x: a.x, y: a.y };
    assert.equal(sim.perform('crew:ana', { what, to: 'qa', text: 'hola' }), true, what);
    let moved = false, spoke = false, hand = false;
    run(60, () => { const v = buildScene(sim).visitors.concat(buildScene(sim).experts || []).find((x) => x.cfg.name === 'Ana'); if (!v) return; moved ||= Math.hypot(v.x - home.x, v.y - home.y) > 40; spoke ||= v.bubble?.text === 'hola'; hand ||= v.handUp; });
    assert.equal(moved, what !== 'cheer', `${what}: camina`);
    assert.equal(spoke, true, `${what}: habla`);
    assert.equal(hand, what === 'come', `${what}: la mano`);
    assert.deepEqual([Math.round(a.x), Math.round(a.y), a.handUp], [Math.round(home.x), Math.round(home.y), false], `${what}: vuelve`);
  }
  const { sim } = office(3);
  assert.equal(sim.perform('crew:nadie', { what: 'come' }), false);
  sim.setResidents([{ id: 'crew:ana', look: { name: 'Ana' } }]);
  assert.equal(sim.perform('crew:ana', { what: 'volar' }), false);
  sim.raise(['crew:ana']);
  assert.equal(sim.resident('crew:ana').raised, true);
});

test('la mesa de reuniones ocupa su lugar: en la daily, la retro y una celebración nadie queda ni camina sobre ella, ni en una de sus sillas', () => {
  const table = buildScene(office().sim, { now: 0 }).world.props.find((p) => p.id === 'meeting-table');
  // (its top is an oval; a body is some 9 px wide)
  const over = (a) => ((a.x - table.x) / (table.w / 2 + 4)) ** 2 + ((a.y - table.y) / (table.d / 2 + 4)) ** 2 < 1;
  const chairs = [[-75, -40], [-25, -42], [25, -42], [75, -40], [-108, 0], [108, 0], [-100, 42], [100, 42]].map(([x, y]) => ({ x: table.x + x, y: table.y + y }));
  const roles = Object.keys(TEAM), lines = roles.filter((r) => r !== 'manager').map((role) => ({ role, text: 'Dejó listo el carrito' }));
  for (const seed of [3, 7, 21]) for (const ev of [{ kind: 'standup', text: 'La daily', lines }, { kind: 'retro', text: 'La retro', lines: ['Una cosa', 'Otra'] }, { kind: 'commit', text: 'feat: x' }]) {
    const { sim, run } = office(seed);
    run(4);
    sim.handle(ev);
    let gathered = 0;
    run(60, () => {
      const team = Object.values(sim.agents).filter((a) => !a.hidden);
      for (const a of team) assert.ok(!over(a), `${ev.kind}: ${a.id} está en la mesa (${Math.round(a.x)}, ${Math.round(a.y)})`);
      const here = team.filter((a) => !a.seated && !a.walking && Math.abs(a.x - table.x) < 130 && Math.abs(a.y - table.y) < 70);
      gathered = Math.max(gathered, here.length);
      for (const a of here) {
        for (const c of chairs) assert.ok(Math.hypot(a.x - c.x, a.y - c.y) > 18, `${ev.kind}: ${a.id} está en una silla`);
        for (const b of here) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 30, `${a.id} y ${b.id}, uno encima del otro`);
      }
    });
    if (ev.kind !== 'commit') assert.equal(gathered, roles.length, `${ev.kind}: están todos`);
  }
});

test('un residente que se actualizó reaparece: se desvanece donde está y vuelve a su escritorio como es ahora; el idioma o su cuerpo no lo hacen reaparecer', async () => {
  const { buildScene } = await import('../public/scene.js');
  let t = 0;
  const sim = createSim({ clock: () => t, random: () => 0.5, wall: () => t });
  const run = (ms) => { for (let i = 0; i < ms / 50; i++) { t += 50; sim.step(0.05, t); } };
  const ana = (rev, look = {}) => [{ id: 'crew:ana', rev, look: { name: 'Ana', shirt: '#111111', ...look } }];
  const seen = () => buildScene(sim, { now: t }).visitors.find((v) => v.expert === 'crew:ana');
  sim.setResidents(ana('a'));
  run(500);
  assert.equal(seen().respawn, null, 'llegar no es reaparecer');
  sim.setResidents(ana('a', { title: 'Researcher', body: 'x' }));
  assert.equal(seen().respawn, null);
  sim.setResidents(ana('b', { shirt: '#222222' }));
  run(400);
  const going = seen();
  assert.ok(going.fade < 1 && going.fade > 0 && going.respawn.at > t);
  assert.equal(going.cfg.shirt, '#111111', 'se va la de antes');
  sim.setResidents(ana('c', { shirt: '#333333' })); // changed again on the way
  run(700);
  assert.equal(seen().cfg.shirt, '#333333', 'y vuelve la última');
  assert.deepEqual([seen().x, seen().y], [seen().cfg.seat.x, seen().cfg.seat.y]);
  run(1500);
  assert.deepEqual([seen().fade, seen().respawn], [1, null]);
  assert.match(seen().bubble.text, /Volví/);
  assert.equal(sim.journal.filter((j) => j.kind === 'respawn').length, 1);
  sim.setResidents([]);
  assert.equal(seen(), undefined);
});

test('de quien sólo se sabe el id sale siempre la misma cara, y no la misma para todos', () => {
  assert.deepEqual(faceOf('peer:p-a.crew.lupe'), faceOf('peer:p-a.crew.lupe'));
  const faces = Array.from({ length: 20 }, (_, i) => faceOf(`peer:p-a.crew.x${i}`));
  assert.ok(faces.every((f) => [f.shirt, f.hair, f.skin].every((c) => /^#[0-9a-f]{6}$/i.test(c))));
  assert.ok(new Set(faces.map((f) => JSON.stringify(f))).size > 10);
});
