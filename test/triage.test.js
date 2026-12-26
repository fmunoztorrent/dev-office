// The triage of direct prompts (server/triage.js): clear words stay with the rules; only an
// ambiguous prompt asks the lightweight model, and any error or doubt falls back to the rules.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TriageDesk, normalizeTriage, triagePrompt, TRIAGE_MAX, TRIAGE_SCHEMA, TRIAGE_TIMEOUT } from '../server/triage.js';
import { startServer } from '../server/server.js';

/** A fetch that answers `reply(url, body)` and keeps what it was asked. */
function fakeFetch(reply) {
  const calls = [];
  const fn = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    const [status, json] = reply(url, body, calls.length);
    return { ok: status < 400, status, json: async () => json };
  };
  return Object.assign(fn, { calls });
}

test('las reglas claras no llaman al modelo; lo ambiguo sí, con el esquema y el timeout corto', async () => {
  const calls = [];
  const intel = { enabled: true, ask: async (args) => { calls.push(args); return { ok: true, json: { intent: 'ask', confidence: 0.91 }, model: 'm' }; } };
  const desk = new TriageDesk({ intelligence: intel });
  assert.deepEqual(await desk.classify({ text: 'Perfecto, ejecuta el plan', attached: false }), { ok: true, intent: 'do', confidence: 1, source: 'rules' });
  assert.equal(calls.length, 0, 'una orden clara no gasta modelo');
  assert.deepEqual(await desk.classify({ text: '¿Qué hace el login?', attached: false }), { ok: true, intent: 'ask', confidence: 1, source: 'rules' });
  assert.equal(calls.length, 0, 'una pregunta clara tampoco');
  const out = await desk.classify({ text: 'El login está roto', attached: false });
  assert.deepEqual(out, { ok: true, intent: 'ask', confidence: 0.91, source: 'model' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].schema, TRIAGE_SCHEMA);
  assert.equal(calls[0].timeout, TRIAGE_TIMEOUT);
  assert.match(calls[0].system, /ask: wants information/);
});

test('modelo apagado, fallido, inválido o poco seguro: cae a la regla', async () => {
  assert.deepEqual(await new TriageDesk({ intelligence: { enabled: false, ask: async () => { throw new Error('no'); } } }).classify({ text: 'El login está roto', attached: false }), { ok: true, intent: 'do', confidence: 0, source: 'rules' });
  const low = new TriageDesk({ intelligence: { enabled: true, ask: async () => ({ ok: true, json: { intent: 'ask', confidence: 0.2 } }) } });
  assert.deepEqual(await low.classify({ text: 'El login está roto', attached: false }), { ok: true, intent: 'do', confidence: 0, source: 'rules' });
  const bad = new TriageDesk({ intelligence: { enabled: true, ask: async () => ({ ok: true, json: { intent: 'otro', confidence: 0.9 } }) } });
  assert.deepEqual(await bad.classify({ text: 'El login está roto', attached: false }), { ok: true, intent: 'do', confidence: 0, source: 'rules' });
  const err = new TriageDesk({ intelligence: { enabled: true, ask: async () => ({ ok: false, error: 'timeout' }) } });
  assert.deepEqual(await err.classify({ text: 'El login está roto', attached: true }), { ok: true, intent: 'ask', confidence: 0, source: 'rules' });
  const desk = new TriageDesk();
  assert.equal((await desk.classify({ text: '   ' })).status, 400);
  assert.equal((await desk.classify({ text: 'x'.repeat(TRIAGE_MAX + 1) })).status, 413);
  assert.deepEqual(normalizeTriage({ intent: 'do', confidence: 4 }), { intent: 'do', confidence: 1 });
  assert.equal(normalizeTriage({ intent: 'x', confidence: 1 }), null);
  assert.match(triagePrompt({ text: 'hola', attached: false }).system, /No input is attached/);
});

test('POST /v1/triage: usa el modelo de inteligencia para lo ambiguo y cae a las reglas sin él', async () => {
  const f = fakeFetch(() => [200, { choices: [{ message: { content: JSON.stringify({ intent: 'ask', confidence: 0.88 }) } }] }]);
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, curation: { autostart: false }, intelligence: { fetch: f, env: {} } });
  const call = (method, p, body) => fetch(`${server.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    await call('PUT', '/v1/settings', { prefs: { intelligence: { provider: 'openai', url: 'http://fake.local/v1', model: 'flash', timeout: 30 } } });
    // a clear work order is resolved by rules: the model is not called
    let r = await call('POST', '/v1/triage', { text: 'Perfecto, ejecuta el plan', attached: false });
    assert.deepEqual([r.status, r.body], [200, { ok: true, intent: 'do', confidence: 1, source: 'rules' }]);
    assert.equal(f.calls.length, 0);
    // ambiguous: the model breaks the tie (the rule default would have been do)
    r = await call('POST', '/v1/triage', { text: 'El login está roto', attached: false });
    assert.deepEqual([r.status, r.body.ok, r.body.intent, r.body.source, r.body.confidence], [200, true, 'ask', 'model', 0.88]);
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].url, 'http://fake.local/v1/chat/completions');
    // with the model off, the rules' default stands
    await call('PUT', '/v1/settings', { prefs: { intelligence: { provider: 'off' } } });
    r = await call('POST', '/v1/triage', { text: 'El login está roto', attached: false });
    assert.deepEqual([r.status, r.body.intent, r.body.source], [200, 'do', 'rules']);
    assert.equal(f.calls.length, 1, 'apagado no llama a la API');
    r = await call('POST', '/v1/triage', { text: '' });
    assert.equal(r.status, 400);
  } finally { await server.close(); }
});
