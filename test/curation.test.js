// The office's own knowledge loop (server/curation.js) and its feed, the work log
// (server/conclusions.js): the office keeps a conclusion per finished task, and, when it is idle,
// proposes knowledge and guidelines you approve or discard (a discarded one is never asked again).
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { openStore, MAIN_OFFICE } from '../server/store.js';
import { ConclusionLog } from '../server/conclusions.js';
import { CurationDesk, fingerprintOf, similar, normalizeTarget } from '../server/curation.js';
import { Archive } from '../server/archive.js';
import { startServer } from '../server/server.js';

const withServer = async (config, fn) => {
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, ...config });
  try { await fn(server, server.url); } finally { await server.close(); }
};

/** A desk with an idle single office, no model, and a movable clock. */
function setup({ minGaps = 2, useModel = false } = {}) {
  const store = openStore(':memory:');
  store.setPrefs({ curation: { enabled: true, interval: 30, useModel, minGaps } });
  const sessions = new Map();
  const company = { ids: () => ['main'], get: () => ({ sessions }), info: () => ({ name: 'Oficina' }), ingest: () => {} };
  const archive = new Archive({ store, registry: {} });
  const desk = new CurationDesk({
    store, company, archive,
    hub: { tasks: new Map(), on() {} }, pipelines: { runs: new Map(), on() {} },
    now: () => 0, tickMs: 10_000, autostart: false,
  });
  return { store, archive, desk, company };
}

test('la conclusión de una tarea se guarda una sola vez, con lo aprendido; una no terminada no se guarda', () => {
  const store = openStore(':memory:');
  const log = new ConclusionLog({ store });
  assert.equal(log.record({ office: 'main', agent: 'pi', task: 'Arreglar el carrito', status: 'running' }), null);
  const id = log.record({ office: 'main', agent: 'pi', task: 'Arreglar el carrito', status: 'done', output: ['Listo', 'Decidimos usar cents en los montos'] });
  assert.ok(id);
  const rows = store.listWorkLog();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'done');
  assert.equal(rows[0].task, 'Arreglar el carrito');
  assert.match(rows[0].summary, /Terminado: Arreglar el carrito/);
  assert.ok(rows[0].learnings.some((l) => /cents/.test(l)));
});

test('al terminar una tarea en la API, la oficina deja su conclusión en la bitácora de trabajo', () => withServer({}, async (server, base) => {
  const ws = new (await import('ws')).default(base.replace('http', 'ws') + '/v1/ws');
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.type === 'task') ws.send(JSON.stringify({ type: 'task_update', id: m.id, status: 'done' }));
  });
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ type: 'register', agent: 'pi', session: 'pi-1', cwd: '/proj' }));
  const until = async (fn, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('timeout'); };
  await until(() => server.hub.snapshot().agents.length === 1);
  const res = await (await fetch(base + '/v1/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'pi', text: 'Agrega validación de email' }) })).json();
  assert.equal(res.ok, true);
  await until(() => server.store.listWorkLog().length === 1);
  assert.equal(server.store.listWorkLog()[0].task, 'Agrega validación de email');
  assert.equal(server.store.listWorkLog()[0].status, 'done');
  ws.close();
}));

test('las propuestas salen de las reglas: un vacío repetido → doc, una falla que se repite → nota', async () => {
  const { store, desk } = setup({ minGaps: 2 });
  store.recordGap({ query: 'cómo se hace el deploy', office: null, source: 'agent' });
  store.recordGap({ query: 'cómo se hace el deploy', office: null, source: 'agent' });
  store.recordGap({ query: 'cómo se hace el deploy', office: null, source: 'agent' });
  store.saveWorkLog({ id: 'w1', office: 'main', agent: 'pi', task: 'Arreglar el carrito', status: 'failed', detail: 'no compila', cause: 'agent' });
  store.saveWorkLog({ id: 'w2', office: 'main', agent: 'pi', task: 'Arreglar el pago', status: 'failed', detail: 'no compila', cause: 'agent' });
  // what is of the machine or the account is not a lesson, however many times it happens
  for (const id of ['w3', 'w4']) store.saveWorkLog({ id, office: 'main', agent: 'pi', task: `Subir ${id}`, status: 'failed', detail: 'Not logged in', cause: 'signin' });
  await desk.tick();
  const list = store.listSuggestions();
  const doc = list.find((s) => s.kind === 'doc');
  const note = list.find((s) => s.kind === 'note');
  assert.ok(doc, 'propone un doc por el vacío');
  assert.equal(doc.title, 'cómo se hace el deploy');
  assert.match(doc.rationale, /3 veces/);
  assert.ok(note, 'propone una nota por la falla repetida');
  assert.match(note.title, /no compila/);
  assert.match(note.body, /Arreglar el carrito[\s\S]*Arreglar el pago|Arreglar el pago[\s\S]*Arreglar el carrito/);
  assert.equal(list.length, 2);
});

test('aprobar guarda en el archivo; descartar no se vuelve a pedir, ni con otras palabras', async () => {
  const { store, archive, desk } = setup();
  store.recordGap({ query: 'usar cents en los montos', office: null });
  store.recordGap({ query: 'usar cents en los montos', office: null });
  await desk.tick();
  const s = store.listSuggestions()[0];
  assert.ok(s);
  const ap = desk.approve(s.id);
  assert.equal(ap.ok, true, ap.error);
  assert.equal(ap.applied, 'archive');
  assert.equal(store.listSuggestions()[0].status, 'approved');
  assert.equal(archive.list().some((k) => k.title === s.title), true);
  // the same idea, rephrased, is not proposed again after a discard
  const s2 = store.saveSuggestion({ fingerprint: fingerprintOf('doc', 'company', 'montos siempre en centavos'), kind: 'doc', title: 'montos siempre en centavos', body: '', target: 'company' }).suggestion;
  desk.discard(s2.id);
  assert.equal(store.isDismissed(fingerprintOf('doc', 'company', 'montos siempre en centavos')), true);
  store.recordGap({ query: 'los montos en centavos', office: null });
  store.recordGap({ query: 'los montos en centavos', office: null });
  await desk.tick();
  assert.equal(store.listSuggestions({ status: 'pending' }).length, 0, 'no vuelve a proponer la idea descartada');
});

test('quitar una aprobada la marca descartada: no se vuelve a proponer', async () => {
  const { store, desk } = setup();
  store.recordGap({ query: 'formato de commits', office: null });
  store.recordGap({ query: 'formato de commits', office: null });
  await desk.tick();
  const s = store.listSuggestions()[0];
  desk.approve(s.id);
  assert.equal(store.listSuggestions()[0].status, 'approved');
  desk.discard(s.id); // quitar y no volver a proponer
  assert.equal(store.listSuggestions()[0].status, 'discarded');
  assert.equal(store.isDismissed(s.fingerprint), true);
  store.recordGap({ query: 'formato de commits', office: null });
  store.recordGap({ query: 'formato de commits', office: null });
  await desk.tick();
  assert.equal(store.listSuggestions({ status: 'pending' }).length, 0);
});

test('una directriz aprobada se suma a los estándares de la empresa', async () => {
  const { store, desk } = setup();
  const s = store.saveSuggestion({ fingerprint: fingerprintOf('guideline', 'company', 'cada endpoint documentado'), kind: 'guideline', title: 'cada endpoint documentado', body: 'Cada endpoint se documenta en OpenAPI.', target: 'company' }).suggestion;
  const ap = desk.approve(s.id);
  assert.equal(ap.ok, true, ap.error);
  assert.equal(ap.applied, 'standards');
  assert.match(store.getPrefs().standards, /Cada endpoint se documenta en OpenAPI/);
});

test('no mira si la oficina está ocupada (tarea abierta o sesión a mitad de turno)', async () => {
  const { store, desk, company } = setup();
  store.recordGap({ query: 'x', office: null });
  store.recordGap({ query: 'x', office: null });
  desk.hub.tasks.set('t1', { office: 'main', status: 'running' });
  assert.equal(desk.officeIdle('main'), false);
  await desk.tick();
  assert.equal(store.listSuggestions().length, 0, 'no propone mientras trabaja');
  desk.hub.tasks.delete('t1');
  company.get().sessions.set('s1', { id: 's1', status: 'active', lastAt: Date.now() });
  assert.equal(desk.officeIdle('main'), false);
  company.get().sessions.get('s1').status = 'done';
  assert.equal(desk.officeIdle('main'), true);
});

test('con modelo, sus propuestas se suman a las de las reglas', async () => {
  const { store, desk } = setup({ useModel: true });
  desk.intelligence = {
    get enabled() { return true; },
    ask: async () => ({ ok: true, json: { proposals: [{ kind: 'term', title: 'SKU', body: 'El código del producto.', target: 'company', rationale: 'se usa en todas partes' }] } }),
  };
  store.recordGap({ query: 'SKU', office: null });
  store.recordGap({ query: 'SKU', office: null });
  await desk.tick();
  const list = store.listSuggestions();
  assert.ok(list.some((s) => s.kind === 'term' && s.title === 'SKU'), 'suma la propuesta del modelo');
  assert.ok(list.some((s) => s.kind === 'doc'), 'y la de las reglas');
});

test('la huella y la similitud identifican la misma idea', () => {
  assert.equal(fingerprintOf('note', 'company', 'Usar cents'), fingerprintOf('note', 'company', 'usar  cents'));
  assert.equal(similar('usar cents en los montos', 'montos en cents usar'), true);
  assert.equal(similar('usar cents en los montos', 'el endpoint de login'), false);
  const store = openStore(':memory:');
  assert.equal(normalizeTarget('company', store), 'company');
  assert.equal(normalizeTarget('main', store), 'office:main');
});
