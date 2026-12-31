// What someone is working on, said as a person would (public/goal.js): from the plan's step in progress or from
// what you asked; and the progress questions you write by hand.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { intentOf } from '../public/ask.js';
import { askKey, doingOf, goalLine, goalOf } from '../public/goal.js';

test('un paso del plan se dice como lo que está haciendo', () => {
  for (const [step, said] of [
    ['Arreglar el sitio para que se vea bien en el celular', 'arreglando el sitio para que se vea bien en el celular'],
    ['Leer el pedido y guardar el cambio.', 'leyendo el pedido y guardando el cambio'],
    ['Ajustar el menú para abrir y cerrar', 'ajustando el menú para abrir y cerrar'],
    ['Corregir el carrito', 'corrigiendo el carrito'], ['Construir la página', 'construyendo la página'], ['Convertir las fotos', 'convirtiendo las fotos'],
    ['Definir los criterios', 'definiendo los criterios'], ['Seguir con los tests', 'siguiendo con los tests'], ['Reducir el peso', 'reduciendo el peso'],
    ['Ver cómo contestan', 'viendo cómo contestan'], ['Asegurarse de que abre', 'asegurándose de que abre'], ['Distinguir los casos', 'distinguiendo los casos'],
    ['Escribir la guía', 'escribiendo la guía'], ['Requerir la clave', 'requiriendo la clave'], ['Abrir el menú', 'abriendo el menú'],
  ]) assert.equal(doingOf({ content: step }), said);
  assert.equal(doingOf({ content: 'Sitio mobile', activeForm: 'Arreglando el sitio' }), 'arreglando el sitio', 'las palabras del agente');
  for (const other of ['Que cuenten su objetivo', 'Taller de pagos', 'Tests del cupón', 'Fix the cart']) assert.equal(doingOf({ content: other }), '', other);
});

test('in English, only with the verbs a step begins with', () => {
  assert.equal(doingOf('Fix the site on phones and write the tests', 'en'), 'fixing the site on phones and writing the tests');
  assert.equal(doingOf('Run the suite', 'en'), 'running the suite');
  assert.equal(doingOf('Site on phones', 'en'), '');
});

test('el objetivo: el paso en curso y lo que pediste; sin plan, lo que pediste; sin nada, no se sabe', () => {
  const todos = [{ content: 'Ver el sitio', status: 'completed' }, { content: 'Arreglar el menú', status: 'in_progress' }];
  assert.deepEqual(goalOf({ title: 'Que se vea bien en mobile', todos }), { doing: 'arreglando el menú', step: 'Arreglar el menú', n: 2, total: 2, asked: 'Que se vea bien en mobile' });
  assert.equal(goalLine({ title: 'Que se vea bien', todos }), 'arreglando el menú');
  assert.equal(goalLine({ title: 'Que se vea bien en mobile' }), 'en «Que se vea bien en mobile»');
  assert.equal(goalOf({ title: '', todos: [] }), null);
});

test('las preguntas de avance escritas a mano se reconocen; las demás van al agente', () => {
  for (const q of ['¿Qué estás haciendo?', 'que estas haciendo', 'Hola Diego, ¿en qué estás trabajando?', 'En qué vas', '¿Cómo vas?', "What's the team doing?", 'What are you working on?']) assert.ok(askKey(q), q);
  assert.equal(askKey('¿Cuánto te falta?'), 'left');
  assert.equal(askKey('¿Cómo va el equipo?'), 'teamHow');
  for (const q of ['¿Qué estás haciendo con la base de datos?', '¿Cómo vas a resolver el login?', '¿Qué problema resuelve este proyecto?', 'Arregla el menú', '']) assert.equal(askKey(q), null, q);
});

test('«en qué vas» en el prompt directo es una pregunta, no un trabajo', () => {
  assert.equal(intentOf('En qué vas', { attached: false }), 'ask');
  assert.equal(intentOf('Arregla el menú', { attached: false }), 'do');
});
