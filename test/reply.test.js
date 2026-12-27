// A task in the background that ends asking you something, answered from the office: from the phone, not the computer
// (server/questions.js, TaskHub.reply).
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closingQuestion } from '../server/questions.js';
import { startServer } from '../server/server.js';

const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('timeout'); };

test('la pregunta con que termina: con sus opciones, y nunca una cortesía ni una pregunta del medio', () => {
  assert.equal(closingQuestion('Listo el cambio.\n\n**¿Lo publico ahora?**'), '**¿Lo publico ahora?**');
  assert.equal(closingQuestion('Hay dos caminos.\n\n¿Cuál prefieres?\n1. Rápido\n2. Completo\n'), '¿Cuál prefieres?\n1. Rápido\n2. Completo');
  assert.match(closingQuestion('No pude correrlo: necesito tu aprobación para `npm publish`.'), /npm publish/);
  assert.match(closingQuestion('I am waiting for your approval to run it.'), /approval/);
  for (const s of ['', 'Listo.', '¿Por qué fallaba? Por el puerto.\n\nQuedó arreglado.', 'Listo. ¿Necesitas algo más?', 'Done. Anything else I can help with?', 'Cambios:\n- uno\n- dos']) assert.equal(closingQuestion(s), '', s);
  assert.ok(closingQuestion(`${'a '.repeat(2000)}¿sigo?`).endsWith('¿sigo?'));
});

/** An agent that writes down how it was called and ends asking (its first time). */
function fakeAgent(dir) {
  const bin = path.join(dir, 'agent.mjs');
  fs.writeFileSync(bin, `#!${process.execPath}
import fs from 'node:fs';
const log = ${JSON.stringify(path.join(dir, 'calls.jsonl'))};
const first = !fs.existsSync(log);
fs.appendFileSync(log, JSON.stringify(process.argv.slice(2)) + '\\n');
console.log(first ? 'Preparé la versión.\\n\\n¿La publico?' : 'Publicada.');
`, { mode: 0o755 });
  return { bin, calls: () => fs.readFileSync(path.join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
}

for (const harness of ['claude-code', 'pi']) {
  test(`${harness}: termina preguntando, contestas y sigue desde ahí`, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-reply-'));
    const agent = fakeAgent(dir);
    const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, herdr: false, loops: { autostart: false } });
    const post = async (p, b) => { const r = await fetch(server.url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
    const tasks = async () => (await (await fetch(`${server.url}/v1/tasks`)).json()).tasks;
    try {
      server.setPrefs({ autonomy: { clarify: false } });
      const reg = await post('/v1/agents', { path: dir, harness, name: 'Tienda', bin: agent.bin, office: 'main' });
      assert.equal(server.registry.run({ target: reg.agent.id, session: null, text: 'Prepara la versión' }).ok, true);
      const asked = await until(async () => (await tasks()).find((x) => x.question));
      assert.equal(asked.question, '¿La publico?');

      assert.equal((await post(`/v1/tasks/${asked.id}/reply`, { text: ' ' })).status, 400);
      const out = await post(`/v1/tasks/${asked.id}/reply`, { text: 'Sí, publícala' });
      assert.equal(out.ok, true, out.error);
      assert.equal((await tasks()).find((x) => x.id === asked.id).question, undefined, 'ya no te espera');
      assert.equal((await post(`/v1/tasks/${asked.id}/reply`, { text: 'otra vez' })).status, 400, 'una sola respuesta');
      await until(async () => (await tasks()).find((x) => x.id === out.task.id)?.status === 'done');
      const [one, two] = agent.calls();
      if (harness === 'claude-code') {
        const id = one[one.indexOf('--session-id') + 1];
        assert.match(id, /^[\da-f-]{36}$/);
        assert.deepEqual(two.slice(0, 4), ['-p', 'Sí, publícala', '--resume', id], 'la misma sesión');
        assert.equal(two.includes('--session-id'), false);
        // answering gives no permission it did not have
        assert.deepEqual(two.filter((a) => /mode|skip/i.test(a)), one.filter((a) => /mode|skip/i.test(a)));
      } else {
        assert.equal(two.includes('--session'), false, 'el id de la oficina no es de Pi');
        assert.match(two.at(-1), /Prepara la versión[\s\S]*¿La publico\?[\s\S]*Sí, publícala$/);
      }
    } finally { await server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
}

test('dejar la pregunta sin contestar: deja de llamarte y nada se lanza', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-reply-'));
  const agent = fakeAgent(dir);
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, herdr: false, loops: { autostart: false } });
  const { hub } = server;
  try {
    const { task } = hub.submit({ text: 'x', agent: 'pi', mode: 'launch', cwd: dir, launch: { bin: agent.bin } });
    await until(() => hub.snapshot().tasks.find((x) => x.id === task.id).question);
    assert.equal(hub.dismiss(task.id).ok, true);
    assert.equal(hub.snapshot().tasks.find((x) => x.id === task.id).question, undefined);
    assert.equal(agent.calls().length, 1);
  } finally { await server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('⌨ a Pi después de una tarea suya: sigue con lo que dijo, sin pedirle a su CLI una sesión que no conoce', async () => {
  const { Launchers } = await import('../server/launchers.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-reply-'));
  const agent = fakeAgent(dir);
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, herdr: false, loops: { autostart: false } });
  const { hub, company } = server;
  try {
    const { task } = hub.submit({ text: 'Prepara la versión', agent: 'pi', mode: 'launch', cwd: dir, launch: { bin: agent.bin } });
    await until(() => hub.view(task.id).status === 'done');
    company.ingest('pi', { session: `pi-${task.id}`, cwd: dir, kind: 'turn_end' });
    const l = new Launchers({ hub, company, prefs: () => ({}), env: {}, find: () => agent.bin, run: async () => '' });
    const out = await l.prompt({ text: 'publícala', agent: 'pi', cwd: dir });
    assert.deepEqual([out.ok, out.continued], [true, 'resumed'], out.error);
    await until(() => hub.view(out.task.id).status === 'done');
    const two = agent.calls()[1];
    assert.equal(two.includes('--session'), false);
    assert.match(two.at(-1), /¿La publico\?[\s\S]*publícala$/);
  } finally { await server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
