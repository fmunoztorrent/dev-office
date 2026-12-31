// The sheet's questions the office answers by itself (public/answers.js): what someone is doing, how
// much is left, how the team is going and what is blocked, from what the game knows; null when it does
// not know (then an agent is asked).
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localAnswer, LOCAL_ASKS } from '../public/answers.js';

const todos = [{ content: 'Test del cupón', status: 'completed' }, { content: 'Validar el código', status: 'in_progress' }, { content: 'Mostrar el descuento', status: 'pending' }, { content: 'Documentar', status: 'pending' }];

test('qué estás haciendo: el objetivo, no el archivo que tiene abierto', () => {
  const plan = [{ content: 'Ver el sitio', status: 'completed' }, { content: 'Arreglar el sitio para que se vea bien en el celular', status: 'in_progress' }];
  const person = { state: 'working', text: 'Leyendo style.css' };
  const said = localAnswer('doing', { person, lines: [{ text: 'Lee 3 archivos' }], session: { title: 'Mejora la página de inicio', todos: plan } });
  assert.equal(said, 'Estoy arreglando el sitio para que se vea bien en el celular. Es el paso 2 de 2. Es para lo que pediste: «Mejora la página de inicio».');
  assert.equal(localAnswer('doing', { person, session: { title: 'Mejora la página de inicio' } }), 'Estoy trabajando en lo que pediste: «Mejora la página de inicio».');
  assert.equal(localAnswer('doing', { person, session: { title: '', todos: [{ content: 'Tests del cupón', status: 'in_progress' }] } }), 'Estoy en esto: Tests del cupón.');
  assert.equal(localAnswer('doing', { person: { ...person, goal: 'Revisar los accesos' }, session: { title: 'Otra cosa', todos: plan } }), 'Estoy en esto: Revisar los accesos.', 'un subagente, lo suyo');
  assert.match(localAnswer('doing', { person: { state: 'working', text: '' }, lines: [{ text: 'Lee 3 archivos' }], session: { title: '', todos: plan } }), /^Estoy arreglando el sitio/, 'recién abierta la página, sin el paso a la vista');
  const long = 'Arreglar el carrito '.repeat(10);
  assert.ok(localAnswer('doing', { person, session: { title: `  ${long}\n  con descuentos` } }).includes(`«${long.trim().slice(0, 89)}…»`));
});

test('qué estás haciendo: si nadie dijo el objetivo, el paso que se ve; sin trabajo, lo último; sin nada, el agente', () => {
  assert.equal(localAnswer('doing', { person: { state: 'working', text: 'corriendo los tests' }, lines: [{ text: 'Lee 3 archivos' }] }), 'Estoy corriendo los tests. Antes: Lee 3 archivos.');
  assert.equal(localAnswer('doing', { person: { state: 'idle', text: '' }, lines: [{ text: 'Lee 3 archivos' }], session: { title: 'Añadir cupones' } }), 'Ahora no estoy haciendo nada; lo último: Lee 3 archivos.');
  assert.equal(localAnswer('doing', { person: { state: 'idle' } }), null);
});

test('cuánto te falta: del plan de la sesión', () => {
  assert.equal(localAnswer('left', { session: { todos } }), 'Vamos 1 de 4. Ahora: Validar el código. Después: Mostrar el descuento; Documentar.');
  assert.equal(localAnswer('left', { session: { todos: todos.map((x) => ({ ...x, status: 'completed' })) } }), 'Nada: los 4 pasos del plan están hechos.');
  assert.equal(localAnswer('left', { session: { todos: [] } }), null, 'sin plan, lo sabe el agente');
});

test('cómo va el equipo y qué está bloqueado: de la gente de la oficina y de lo que te espera', () => {
  const people = [{ name: 'Diego', state: 'working', text: 'escribiendo el endpoint' }, { name: 'Ana', state: 'idle' }, { name: 'Sofía', state: 'red', text: 'el test del cupón' }];
  assert.equal(localAnswer('teamHow', { people, session: { todos } }), '2 trabajando: Diego, escribiendo el endpoint; Sofía, el test del cupón. El plan va 1 de 4.');
  const same = 'arreglando el sitio';
  assert.equal(localAnswer('teamHow', { people: [{ name: 'Diego', state: 'working', text: 'Leyendo a.js', goal: same }, { name: 'Andrés', state: 'working', text: 'Corriendo los tests', goal: same }] }), '2 trabajando: Diego y Andrés, arreglando el sitio.');
  assert.equal(localAnswer('teamHow', { people: [{ name: 'Ana', state: 'idle' }] }), 'Nadie está trabajando ahora.');
  assert.equal(localAnswer('blocked', { people, prompts: 1 }), 'Sí: Sofía (tests en rojo: el test del cupón). Los agentes esperan tu respuesta a 1 pregunta (✋).');
  assert.equal(localAnswer('blocked', { people: [] }), 'Nada bloqueado: nadie te espera.');
});

test('las preguntas que necesitan entender el proyecto siguen yendo a un agente', () => {
  for (const key of ['problem', 'undefined', 'built', 'risks']) {
    assert.equal(LOCAL_ASKS.has(key), false);
    assert.equal(localAnswer(key, { people: [] }), null);
  }
});
