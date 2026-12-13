// A character's sheet (public/sheet.js): what you can do with each one. The manager (the orchestrator)
// is always there to ask; the rest only while they work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sheetActions, waitHolder } from '../public/sheet.js';

test('cada personaje propone lo que tiene sentido pedirle', () => {
  const manager = [{ ask: 'teamHow' }, { ask: 'blocked' }, { ask: 'built' }, { go: 'daily' }, { go: 'architecture' }];
  assert.deepEqual(sheetActions('manager', { idle: true }), manager, 'el manager contesta aunque no trabaje');
  assert.deepEqual(sheetActions('backend'), [{ ask: 'doing' }, { ask: 'left' }]);
});

test('alguien que no está trabajando no tiene nada que contar: sin acciones', () => {
  assert.deepEqual(sheetActions('backend', { idle: true }), []);
  assert.deepEqual(sheetActions('new:s1:x', { idle: true }), []);
  assert.deepEqual(sheetActions(null), []);
});

test('quien te trae lo que espera un agente (pedir login, un permiso) muestra eso, no sus preguntas de siempre ni una daily', () => {
  const team = { manager: {}, backend: {} };
  assert.equal(waitHolder(null, team), 'manager');
  assert.equal(waitHolder('backend', team), 'backend');
  assert.equal(waitHolder('devops', team), 'manager', 'un especialista de visita no tiene ficha fija');
  assert.deepEqual(sheetActions('manager', { waiting: true }), []);
  assert.deepEqual(sheetActions('manager').map((a) => a.ask || a.go), ['teamHow', 'blocked', 'built', 'daily', 'architecture']);
});
