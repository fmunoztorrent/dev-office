// The development flow by level (public/flow.js): a brief carries the process its risk deserves
// (simple, substantial, critical), the office suggests the level without a model and the whiteboard
// shows the one it was sent with. Every level splits the work into post-its and works with TDD.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, flowLines, levelInBrief, FLOW_MARK } from '../public/flow.js';
import { setLanguage } from '../public/i18n.js';
import { TaskHub } from '../server/tasks.js';
import { unguided } from '../server/guides.js';
import { Office } from '../server/office.js';

test('el nivel sale de las palabras del pedido y de cuántos repos toca', () => {
  const cases = [
    ['Corrige el typo del botón de pagar', 'simple'],
    ['Arregla el cobro duplicado', 'critical'],
    ['Corrige el typo del título', 'simple'],
    ['Cambia el color del encabezado', 'simple'],
    ['Agrega una funcionalidad de cupones al carrito', 'substantial'],
    ['Nuevo endpoint para cancelar pedidos', 'substantial'],
    ['Refactor del módulo de envíos', 'substantial'],
    ['Cambia el login para usar OAuth', 'critical'],
    ['Migración de datos de clientes a la tabla nueva', 'critical'],
    ['Hotfix en producción: el checkout se cae', 'critical'],
    ['Add a dark mode toggle to the settings feature', 'substantial'],
    ['Fix the README wording', 'simple'],
  ];
  for (const [text, level] of cases) assert.equal(levelOf(text).level, level, text);
  assert.equal(levelOf('Ajusta el margen', { repos: 2 }).level, 'substantial', 'varios repos: al menos sustancial');
  assert.equal(levelOf('- uno\n- dos\n- tres\n- cuatro').level, 'substantial', 'una lista de cosas');
  assert.equal(levelOf('Cambia el login').why, 'login', 'dice por qué');
  assert.equal(levelOf('Agrega el diseño de las tarjetas').level, 'simple', 'tarjetas de la interfaz no son de crédito');
});

test('cada nivel lleva su flujo: tareas como post-its y TDD siempre; tu aprobación sólo en lo crítico', () => {
  for (const level of ['simple', 'substantial', 'critical']) {
    const lines = flowLines(level);
    assert.ok(lines[0].startsWith(FLOW_MARK) && lines[0].endsWith(`[${level}]`), lines[0]);
    assert.ok(lines.slice(1).every((l) => l.startsWith('│ ')));
    const text = lines.join('\n');
    assert.match(text, /post-it/);
    assert.match(text, /qa red/);
    assert.equal(/✋/.test(text), level === 'critical', level);
    assert.equal(levelInBrief(`${text}\n\nArregla algo`), level);
  }
  assert.match(flowLines('substantial')[1], /backend architecture .* por cada tarea: qa red → implement → qa green → refactor/);
  assert.match(flowLines('critical')[1], /security audit/);
  assert.equal(levelInBrief('Arregla algo'), null);
  assert.equal(unguided(`${flowLines('simple').join('\n')}\n\nArregla algo`), 'Arregla algo', 'la pizarra muestra sólo el pedido');
  setLanguage('en');
  try { assert.equal(levelInBrief(flowLines('critical').join('\n')), 'critical', 'se lee en cualquier idioma'); } finally { setLanguage('es'); }
});

test('el encargo lleva el nivel que elegiste o el que sugieren sus palabras; un pipeline, no', () => {
  const hub = new TaskHub({ get: () => null }, {});
  assert.equal(levelInBrief(hub.brief('Corrige el typo del título', '/proj')), 'simple');
  assert.equal(levelInBrief(hub.brief('Corrige el typo del título', '/proj', { level: 'critical' })), 'critical');
  assert.equal(levelInBrief(hub.brief('Agrega cupones', '/proj', { level: 'nope' })), 'simple', 'un nivel que no existe: el sugerido');
  assert.equal(levelInBrief(hub.brief('Cambia el login', '/proj', { flow: false })), null);
});

test('la sesión guarda el nivel con que llegó el encargo (o el que reporta el agente) y la pizarra sólo el pedido', () => {
  const o = new Office();
  o.ingest('generic', { session: 's1', kind: 'task', text: `${flowLines('substantial').join('\n')}\n\nAgrega cupones` });
  assert.deepEqual([o.sessionSummary('s1').title, o.sessionSummary('s1').level], ['Agrega cupones', 'substantial']);
  o.ingest('generic', { session: 's1', kind: 'task', text: 'Cambia el login' });
  o.ingest('generic', { session: 's1', kind: 'task', text: 'Cambia el login', level: 'critical' });
  assert.equal(o.sessionSummary('s1').level, 'critical', 'el mismo pedido otra vez (el de la skill) trae el nivel que el hook no tenía');
  o.ingest('generic', { session: 's1', kind: 'task', text: 'Otra cosa', level: 'enorme' });
  assert.equal(o.sessionSummary('s1').level, null);
});
