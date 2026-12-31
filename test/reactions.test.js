// What you say of what they gave you (server/works.js, server/asks.js), through the office's HTTP API: it stays with the
// work, they are reminded of it the next time, you go on from it, and none of it reaches who is not of the office.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer } from '../server/server.js';
import { TALK } from '../character-sdk/talk.js';
import { needsOf } from '../character-sdk/index.js';

const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('timeout'); };

/** An office with a model that says what the test wants, one character who writes, and one who advises. */
async function open(t) {
  const m = { heard: [], says: () => ({ summary: 'Aquí va.', items: [{ n: 1, note: 'Texto entero.' }] }) };
  const web = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => { const x = JSON.parse(b || '{}'), text = (x.messages || []).map((y) => y.content).join('\n'); m.heard.push(text); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(m.says(text)) } }] })); }); }).listen(0, '127.0.0.1');
  await new Promise((r) => { web.once('listening', r); });
  const app = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, loops: { autostart: false }, kernel: { autostart: false } });
  t.after(async () => { await app.close(); web.close(); });
  const call = (method, u, b) => fetch(app.url + u, { method, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }).then((r) => r.json());
  assert.ok((await call('PUT', '/v1/settings', { prefs: { intelligence: { provider: 'openai', url: `http://127.0.0.1:${web.address().port}/v1`, model: 'fake' } } })).ok);
  const nora = { id: 'nora', name: 'Redactora', look: { name: 'Nora' }, wakes: [{ on: 'request' }], does: [{ do: 'think', ask: 'Escribe lo que te pidan' }, { do: 'notify', title: '{note}' }] };
  assert.ok((await call('POST', '/v1/crew', nora)).ok);
  assert.ok((await call('POST', '/v1/crew/nora/hire', { needs: needsOf(nora) })).ok);
  const ask = async (text, more = {}) => {
    const out = await call('POST', '/v1/works', { character: 'crew:nora', text, ...more });
    assert.ok(out.ok, out.error);
    return until(async () => { const { works } = await call('GET', '/v1/works'); const w = works.find((x) => x.id === out.work.id); return w && !w.open && w; });
  };
  return { m, app, call, ask };
}

test('te gustó o no: queda con el trabajo, se puede deshacer, y se lo recuerda la próxima vez', async (t) => {
  const { m, call, ask } = await open(t);
  const w = await ask('Un saludo para mis clientes');
  assert.equal(w.status, 'done');
  const react = (id, b) => call('POST', `/v1/works/${id}/react`, b);
  assert.deepEqual((await react(w.id, { mark: 'down', why: '  Muy\n largo  ' })).work.mark, { v: 'down', why: 'Muy largo' });
  const second = await ask('Otro saludo');
  assert.match(m.heard.at(-1), /Un saludo para mis clientes/); assert.match(m.heard.at(-1), /Muy largo/);
  assert.equal((await react(w.id, { mark: null })).work.mark, null);
  await ask('Y otro más');
  assert.doesNotMatch(m.heard.at(-1), /Muy largo/, 'lo que deshiciste no se le dice');
  assert.equal((await react(w.id, { mark: 'up', why: 'x'.repeat(5000) })).work.mark.why.length <= TALK.why, true);
  for (const [id, b] of [['w-nada', { mark: 'up' }], [w.id, { mark: 'meh' }], [w.id, { mark: { v: 'up' } }]]) assert.equal((await react(id, b)).ok, false, JSON.stringify(b));
  assert.equal(second.after, null);
  const last = (await call('GET', '/v1/works')).works.find((x) => x.id === w.id);
  assert.equal(last.updatedAt, w.updatedAt, 'decir si te gustó no le cambia la hora: en el chat sigue en su lugar');
});

test('seguir desde lo que te entregó: lo recibe entero; de otro personaje o inventado, no', async (t) => {
  const { m, call, ask } = await open(t);
  const w = await ask('Un saludo');
  const next = await ask('Hazlo más corto', { after: w.id });
  assert.equal(next.after, w.id);
  assert.match(m.heard.at(-1), /Texto entero\./);
  assert.equal((await call('POST', '/v1/works', { character: 'crew:nora', text: 'x', after: 'w-nada' })).ok, false);
  assert.equal((await call('POST', '/v1/works', { character: 'crew:nadie', text: 'x', after: w.id })).ok, false);
});

test('lo que te gusta no llega al pedido de un invitado, ni un invitado sigue desde lo tuyo', async (t) => {
  const { app, call, ask } = await open(t);
  const w = await ask('SECRETO de mis clientes');
  await call('POST', `/v1/works/${w.id}/react`, { mark: 'down', why: 'SECRETO también' });
  const by = { kind: 'guest', id: 'g', name: 'Eva' }, { works } = app.plugins;
  assert.equal(works.create({ character: 'crew:nora', text: 'sigue', by, after: w.id }).ok, false);
  const out = works.create({ character: 'crew:nora', text: 'hola', by });
  assert.doesNotMatch(JSON.stringify([out, out.work && app.store?.getWork?.(out.work.id)]), /SECRETO/);
});

test('quien te aconseja: contratada, lee antes de que salga; despedida o en pausa, nadie lee nada', async (t) => {
  const { m, call } = await open(t);
  const look = (text) => call('POST', '/v1/advise', { text, agent: 'claude-code' });
  m.says = (all) => (/discreet counselor/.test(all) ? { say: 'Mejor Nora.', ways: [/(w\d+) \[character\] Nora/.exec(all)?.[1], 'w999'] } : {});
  assert.deepEqual((await look('arregla el botón del pie')).say, '', 'sin contratarla, no lee');
  assert.equal(m.heard.length, 0);
  const card = (await call('GET', '/v1/crew')).crew.find((c) => c.id === 'counselor');
  assert.ok((await call('POST', '/v1/crew/counselor/hire', { needs: card.needs.map((n) => n.id) })).ok);
  const said = await look('arregla el botón del pie');
  assert.deepEqual([said.say, said.ways.map((x) => x.id)], ['Mejor Nora.', ['crew:nora']]);
  assert.deepEqual((await call('GET', '/v1/tasks')).tasks || [], [], 'aconsejar no manda nada');
  assert.ok((await call('POST', '/v1/crew/counselor/rest')).ok);
  const n = m.heard.length; assert.equal((await look('arregla el botón del pie')).say, ''); assert.equal(m.heard.length, n);
});

test('varios te aconsejan: habla el del tema, y el modelo se consulta una vez', async (t) => {
  const { m, call } = await open(t);
  for (const id of ['counselor', 'counselor-costs', 'counselor-risks', 'counselor-plans']) {
    const card = (await call('GET', '/v1/crew')).crew.find((c) => c.id === id);
    assert.ok((await call('POST', `/v1/crew/${id}/hire`, { needs: card.needs.map((n) => n.id) })).ok, id);
  }
  m.says = (all) => ({ who: /(c\d) Clara/.exec(all)?.[1], say: 'Eso no se puede deshacer: guarda una copia antes.', ways: [] });
  const n = m.heard.length, out = await call('POST', '/v1/advise', { text: 'borra los clientes antiguos', agent: 'claude-code' });
  assert.deepEqual([out.who.id, out.who.name, out.ways, m.heard.length - n], ['counselor-risks', 'Clara', [], 1]);
});
