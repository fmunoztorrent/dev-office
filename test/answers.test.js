// The sheet's questions the office answers by itself (public/answers.js): what someone is doing, how
// much is left, how the team is going and what is blocked, from what the game knows; null when it does
// not know (then an agent is asked).
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localAnswer, LOCAL_ASKS } from '../public/answers.js';

const todos = [{ content: 'Test del cupón', status: 'completed' }, { content: 'Validar el código', status: 'in_progress' }, { content: 'Mostrar el descuento', status: 'pending' }, { content: 'Documentar', status: 'pending' }];

test('qué estás haciendo: lo que hace ahora y lo último del registro; sin nada, que lo conteste el agente', () => {
  assert.equal(localAnswer('doing', { person: { state: 'working', text: 'corriendo los tests' }, lines: [{ text: 'Lee 3 archivos' }] }), 'Ahora estoy corriendo los tests. Antes: Lee 3 archivos.');
  assert.equal(localAnswer('doing', { person: { state: 'idle', text: '' }, lines: [{ text: 'Lee 3 archivos' }] }), 'Ahora no estoy haciendo nada; lo último: Lee 3 archivos.');
  assert.equal(localAnswer('doing', { person: { state: 'idle' } }), null);
});

test('qué estás haciendo: el requerimiento en el que trabaja, con su título, y lo que hace ahora', () => {
  assert.equal(
    localAnswer('doing', { person: { state: 'working', text: 'corriendo los tests' }, lines: [{ text: 'Lee 3 archivos' }], session: { title: 'Añadir cupones', todos } }),
    'Trabajo en «Añadir cupones». Ahora estoy corriendo los tests. Antes: Lee 3 archivos.',
  );
  const long = 'Arreglar el carrito '.repeat(10);
  assert.ok(localAnswer('doing', { person: { state: 'working', text: 'leyendo' }, session: { title: `  ${long}\n  con descuentos` } }).includes(`«${long.trim().slice(0, 89)}…»`));
  assert.equal(localAnswer('doing', { person: { state: 'idle', text: '' }, lines: [{ text: 'Lee 3 archivos' }], session: { title: 'Añadir cupones' } }), 'Ahora no estoy haciendo nada; lo último: Lee 3 archivos.');
});

test('cuánto te falta: del plan de la sesión', () => {
  assert.equal(localAnswer('left', { session: { todos } }), 'Vamos 1 de 4. Ahora: Validar el código. Después: Mostrar el descuento; Documentar.');
  assert.equal(localAnswer('left', { session: { todos: todos.map((x) => ({ ...x, status: 'completed' })) } }), 'Nada: los 4 pasos del plan están hechos.');
  assert.equal(localAnswer('left', { session: { todos: [] } }), null, 'sin plan, lo sabe el agente');
});

test('cómo va el equipo y qué está bloqueado: de la gente de la oficina y de lo que te espera', () => {
  const people = [{ name: 'Diego', state: 'working', text: 'escribiendo el endpoint' }, { name: 'Ana', state: 'idle' }, { name: 'Sofía', state: 'red', text: 'el test del cupón' }];
  assert.equal(localAnswer('teamHow', { people, session: { todos } }), '2 trabajando: Diego, escribiendo el endpoint; Sofía, el test del cupón. El plan va 1 de 4.');
  assert.equal(localAnswer('teamHow', { people: [{ name: 'Ana', state: 'idle' }] }), 'Nadie está trabajando ahora.');
  assert.equal(localAnswer('blocked', { people, prompts: 1 }), 'Sí: Sofía (tests en rojo: el test del cupón). 1 pregunta(s) de los agentes te esperan (✋).');
  assert.equal(localAnswer('blocked', { people: [] }), 'Nada bloqueado: nadie te espera.');
});

test('las preguntas que necesitan entender el proyecto siguen yendo a un agente', () => {
  for (const key of ['problem', 'undefined', 'built', 'risks']) {
    assert.equal(LOCAL_ASKS.has(key), false);
    assert.equal(localAnswer(key, { people: [] }), null);
  }
});
