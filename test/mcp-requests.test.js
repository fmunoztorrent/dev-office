// Handing the office work over MCP, and knowing who is who: list_characters, send_brief, ask_character,
// follow_request, answer_questions and cancel_request (server/mcp.js, server/cast.js), against a real office on a
// random port with a fake agent: no real CLI ever runs.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/server.js';
import { createMcp } from '../server/mcp.js';
import { characters } from '../server/cast.js';
import { ALL_ROLE_IDS } from '../server/roles.js';
import { OFFICE_MCP_TOOLS } from '../integrations/common/devteam.mjs';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-mcpreq-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
process.env.HOME = tmp(); // never the real one

/** A fake Claude Code: asks when it reviews a brief about «envío», waits on «lento», delivers a persona's work. */
const AGENT = `#!/usr/bin/env node
const args = process.argv.slice(2);
const prompt = args.join(' ');
if (args.includes('plan')) { console.log(/envío/.test(prompt) ? 'P: ¿Para qué países?\\nP: ¿Desde qué monto?' : 'LISTO'); process.exit(0); }
if (/lento/.test(prompt)) await new Promise((r) => setTimeout(r, 60_000));
const work = prompt.match(/work: "(w-[\\w-]+)"/)?.[1];
if (work) await fetch(process.env.DEV_TEAM_OFFICE_URL + '/v1/works/' + work + '/deliver', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hecho: ' + work }) });
console.log(JSON.stringify({ type: 'result', result: 'terminado' }));
`;

async function office() {
  const root = tmp();
  const repo = path.join(root, 'tienda');
  const dept = path.join(root, 'departments', 'marketing');
  for (const d of [repo, dept]) fs.mkdirSync(d, { recursive: true });
  const bin = path.join(root, 'fake-agent.mjs');
  fs.writeFileSync(bin, AGENT);
  fs.chmodSync(bin, 0o755);
  const s = await startServer({ port: 0, socket: null, db: path.join(root, 'office.db'), weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } });
  const api = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const client = async (cwd) => {
    const mcp = createMcp({ base: s.url, socket: null, cwd, env: {} });
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } } });
    const call = async (name, args = {}) => {
      const { result } = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } });
      const text = result.content[0].text;
      const at = text.lastIndexOf('\n\n{\n');
      return { error: !!result.isError, text, json: at >= 0 ? JSON.parse(text.slice(at + 2)) : null };
    };
    return Object.assign(call, { mcp });
  };
  return { s, api, client, root, repo, dept, bin };
}
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); }
  throw new Error('timeout');
};

test('list_characters: qué hace cada uno, cuándo aparece y qué se le puede pedir', async () => {
  const o = await office();
  try {
    const call = await o.client(o.repo);
    let out = await call('list_characters');
    assert.equal(out.error, false, out.text);
    const by = (id) => out.json.characters.find((c) => c.id === id);
    for (const id of ALL_ROLE_IDS) {
      assert.ok(by(id), `falta ${id}`);
      for (const k of ['name', 'title', 'does', 'when']) assert.ok(by(id)[k] && !/^(cast|team)\./.test(by(id)[k]), `${id}.${k}`);
    }
    assert.deepEqual([by('qa').kind, by('devops').kind], ['team', 'visitor']);
    const designer = by('plugin:graphic-design');
    assert.equal(designer.name, 'Valentina');
    assert.deepEqual([designer.available, designer.agent], [false, null], 'nadie hace su trabajo todavía');
    assert.match(designer.why, /⚙ › Plugins/);
    assert.deepEqual(designer.actions.map((a) => [a.id, a.makes, a.max]), [['image', 'image', 1], ['post', 'image', 4], ['variations', 'image', 1]]);
    assert.deepEqual(out.json.others.map((x) => x.id), ['newcomer', 'extra']);
    assert.match(out.text, /Valentina/);

    // the name you gave them, and an expert of yours
    await o.api('PUT', '/v1/settings', { appearance: { qa: { name: 'Pepa' } } });
    o.s.store.saveExpert({ skill: 'stripe', topic: 'Pagos', look: { name: 'Bruno' } });
    out = await call('list_characters');
    assert.equal(by('qa').name, 'Pepa');
    assert.match(out.json.characters.find((c) => c.kind === 'expert').does, /stripe/);
    assert.equal((await call('list_characters', { office: 'no-existe' })).error, true);
    assert.equal((await fetch(`${o.s.url}/v1/characters?office=no-existe`)).status, 404);
    assert.equal(characters({ store: o.s.store }).some((c) => c.kind === 'persona'), false, 'sin plugins, sólo el equipo');
  } finally { await o.s.close(); }
});

test('send_brief: el manager lo revisa y pregunta; follow_request lo cuenta, answer_questions lo manda a trabajar', async () => {
  const o = await office();
  try {
    const call = await o.client(o.repo);
    assert.equal((await call('send_brief', { text: 'algo' })).error, true, 'sin proyectos no hay a quién darlo');
    assert.ok((await o.api('POST', '/v1/agents', { path: o.repo, harness: 'claude-code', office: 'main', name: 'tienda', bin: o.bin })).ok);
    assert.equal((await call('send_brief', { text: ' ' })).error, true);
    assert.match((await call('send_brief', { text: 'x', model: 'opus' })).text, /agent/);
    assert.equal((await call('send_brief', { text: 'x', office: 'no-existe' })).error, true);

    const sent = await call('send_brief', { text: 'Agrega envío gratis' });
    assert.equal(sent.error, false, sent.text);
    assert.deepEqual([sent.json.kind, sent.json.target], ['review', 'tienda']);
    const asked = await until(async () => { const r = await call('follow_request', { id: sent.json.id }); return r.json.status === 'asking' && r; });
    assert.match(asked.text, /1\. ¿Para qué países\?\n2\. ¿Desde qué monto\?/);
    assert.equal((await call('follow_request')).json.asking[0].id, sent.json.id);

    assert.equal((await call('answer_questions', { id: sent.json.id })).error, true, 'sin respuestas no se inventa nada');
    assert.equal((await call('answer_questions', { id: sent.json.id, answers: ['a', 'b', 'c'] })).error, true);
    const go = await call('answer_questions', { id: sent.json.id, answers: ['Chile', ''] });
    assert.equal(go.error, false, go.text);
    assert.equal((await call('follow_request', { id: sent.json.id })).json.task, go.json.id, 'el encargo dice en qué tarea quedó');
    const done = await until(async () => { const r = await call('follow_request', { id: go.json.id }); return r.json.status === 'done' && r; });
    assert.match(done.text, /terminado/);
    assert.deepEqual((await call('follow_request')).json.going, [], 'el encargo que ya pasó a trabajo no sigue en curso');
    assert.equal((await call('answer_questions', { id: sent.json.id, skip: true })).error, true, 'ya no pregunta');

    // one that runs for long: cancelled
    const slow = await call('send_brief', { text: 'Algo lento' });
    const task = await until(async () => (await call('follow_request', { id: slow.json.id })).json.task);
    assert.ok((await call('follow_request')).json.going.some((x) => x.id === task));
    const stop = await call('cancel_request', { id: task });
    assert.equal(stop.error, false, stop.text);
    assert.equal((await call('follow_request', { id: task })).json.status, 'cancelled');
    for (const id of ['t9999', 'cnada', 'dnada', 'w-nada', '../x', '']) assert.equal((await call('cancel_request', { id })).error, true, id);
    assert.equal((await call('follow_request', { id: 't9999' })).error, true);
  } finally { await o.s.close(); }
});

test('send_brief que toca varios proyectos: una directiva, que también se sigue y se cancela', async () => {
  const o = await office();
  try {
    const other = path.join(o.root, 'bodega');
    fs.mkdirSync(other);
    for (const p of [o.repo, other]) fs.writeFileSync(path.join(p, 'cupones.js'), 'export const cupones = []; // vencen, carrito\n'); // its words reach both
    for (const [name, p] of [['tienda', o.repo], ['bodega', other]]) assert.ok((await o.api('POST', '/v1/agents', { path: p, harness: 'claude-code', office: 'main', name, bin: o.bin })).ok);
    const call = await o.client(o.root);
    const sent = await call('send_brief', { text: 'Que el carrito acepte cupones (lento)' });
    assert.equal(sent.error, false, sent.text);
    assert.equal(sent.json.kind, 'directive');
    const d = await call('follow_request', { id: sent.json.id });
    assert.match(d.text, /- tienda: /);
    assert.match(d.text, /- bodega: /);
    assert.ok((await call('follow_request')).json.going.some((x) => x.id === sent.json.id));
    assert.equal((await call('cancel_request', { id: sent.json.id })).error, false);
    assert.equal((await call('follow_request', { id: sent.json.id })).json.status, 'cancelled');
  } finally { await o.s.close(); }
});

test('ask_character: un trabajo de una persona, y encadenar el siguiente desde lo que dejó', async () => {
  const o = await office();
  try {
    const call = await o.client(o.root);
    for (const id of ['graphic-design', 'social-media']) await o.api('PUT', `/v1/plugins/${id}`, { departments: ['main'] });
    assert.match((await call('ask_character', { character: 'Valentina', action: 'image', text: 'un robot' })).text, /no tiene quién haga su trabajo/);
    assert.ok((await o.api('POST', '/v1/agents', { path: o.dept, harness: 'claude-code', office: 'main', bin: o.bin })).ok);
    const cast = (await call('list_characters', { office: 'main' })).json.characters;
    assert.equal(cast.find((c) => c.name === 'Tomás').available, true);

    assert.match((await call('ask_character', { character: 'Nadie', action: 'image' })).text, /Valentina \[plugin:graphic-design\]/);
    assert.match((await call('ask_character', { character: 'Tomás', action: 'image', text: 'x' })).text, /draft, schedule, report/);
    assert.equal((await call('ask_character', { character: 'Tomás', action: 'draft', text: 'x', from: '../x' })).error, true);
    const inWords = await call('ask_character', { character: 'Valentina', text: 'un robot' });
    assert.deepEqual([inWords.error, inWords.json?.kind], [false, 'image'], inWords.text);

    const post = await call('ask_character', { character: 'tomás', action: 'draft', text: 'el lanzamiento' });
    assert.equal(post.error, false, post.text);
    await until(async () => (await call('follow_request', { id: post.json.id })).json.status === 'done');
    const img = await call('ask_character', { character: 'plugin:graphic-design', action: 'post', from: post.json.id, count: 2 });
    assert.equal(img.error, false, img.text);
    const seen = await until(async () => { const r = await call('follow_request', { id: img.json.id }); return r.json.status === 'done' && r; });
    assert.equal(seen.json.parent, post.json.id);

    const slow = await call('ask_character', { character: 'Valentina', action: 'image', text: 'algo lento' });
    assert.equal((await call('cancel_request', { id: slow.json.id })).error, false);
    await until(async () => (await call('follow_request', { id: slow.json.id })).json.status === 'cancelled');
    assert.match((await call('cancel_request', { id: slow.json.id })).text, /not in progress/);
  } finally { await o.s.close(); }
});

test('las que mandan trabajo se anuncian como tales y no se le dan solas a un agente que lanza la oficina', () => {
  const mcp = createMcp({ base: 'http://127.0.0.1:9' });
  const of = (n) => mcp.tools.find((x) => x.name === n);
  for (const n of ['send_brief', 'ask_character', 'answer_questions', 'cancel_request']) {
    assert.deepEqual([of(n).annotations.readOnlyHint, of(n).annotations.destructiveHint], [false, true], n);
    assert.equal(OFFICE_MCP_TOOLS.includes(n), false, n);
  }
  for (const n of ['list_characters', 'follow_request']) assert.equal(of(n).annotations.readOnlyHint, true, n);
});
