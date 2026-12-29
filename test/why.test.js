// What someone's work is for, in very few words (public/why.js), and how it reaches whatever draws the office.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WHY_MAX, shortWhy, whyOf } from '../public/why.js';
import { buildScene } from '../public/scene.js';
import { createSim } from '../public/sim.js';

test('lo que pediste se dice en pocas palabras enteras, y si dijiste para qué, eso', () => {
  for (const [said, short] of [
    ['Arregla el carrito', 'Arregla el carrito'],
    ['Hola, por favor quiero que arregles el carrito.', 'Que arregles el carrito'],
    ['Arregla el sitio para que se vea bien en el celular', 'Que se vea bien en el celular'],
    ['Change the header so that it reads well', 'It reads well'],
    ['1. Pagos con tarjeta\n2. Correos', 'Pagos con tarjeta'],
    ['Actualiza toda la documentación de los personajes y de los motores', 'Actualiza toda la documentación…'],
    ['https://x.test/abc', ''], ['', ''], [null, ''], ['sí', ''], ['ok, dale', ''], ['Continúa', ''], ['2', ''],
  ]) assert.equal(shortWhy(said), short, String(said));
  for (const long of ['palabra '.repeat(40), 'x'.repeat(400), '😀a b'.repeat(80), 'para que '.repeat(30)]) assert.ok([...shortWhy(long)].length <= WHY_MAX, long.slice(0, 20));
  assert.doesNotMatch(shortWhy('Agrega el pago con tarjeta para los clientes de la tienda'), / (los|de|la|para)…$/, 'no queda colgando');
});

test('la épica manda: la orden de la empresa, la rutina o el encargo del que salió', () => {
  const directives = [{ title: 'Vieja', text: 'Que se pueda pagar con tarjeta', status: 'done' }, { title: 'Pagos con tarjeta', text: 'Que se pueda pagar con tarjeta', status: 'running' }];
  assert.deepEqual(whyOf({ session: { title: '🏛 Que se pueda pagar con tarjeta' }, directives }), { kind: 'epic', text: 'Pagos con tarjeta' });
  assert.deepEqual(whyOf({ session: { title: '🔁 Loop «Subir la cobertura» · paso 1 de 3: escribe un test' }, loops: [{ name: 'Subir' }, { name: 'Subir la cobertura' }] }), { kind: 'epic', text: 'Subir la cobertura' });
  assert.deepEqual(whyOf({ session: { title: 'Arregla el menú' } }), { kind: 'task', text: 'Arregla el menú' });
  const works = [{ id: 'w-1', asked: 'La campaña de invierno' }, { id: 'w-2', parent: 'w-1', asked: '' }];
  assert.deepEqual(whyOf({ work: works[1], works }), { kind: 'epic', text: 'La campaña de invierno' });
  assert.deepEqual(whyOf({ work: { id: 'w-3', asked: '', title: 'Un post' } }), { kind: 'task', text: 'Un post' });
  const round = [{ id: 'a', parent: 'b', asked: 'uno' }, { id: 'b', parent: 'a', asked: 'dos' }];
  assert.ok(whyOf({ work: round[0], works: round }), 'un círculo no la cuelga');
  for (const nothing of [{}, { session: { title: '' } }, { session: { title: 'sí' } }]) assert.equal(whyOf(nothing), null, 'si nadie lo dijo, no se inventa');
});

test('la escena lo lleva por persona: el motor sólo lo dibuja', () => {
  const sim = createSim({ present: true, extras: false });
  const scene = buildScene(sim, { why: { backend: 'Pagos con tarjeta' } });
  assert.equal(scene.team.backend.why, 'Pagos con tarjeta');
  assert.equal(scene.team.qa.why, '');
});
