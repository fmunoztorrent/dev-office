// What the user makes from the game: who does each part (the office, an agent with what it already has, or code), one
// character over another (server/domain/layers.js), and the space where all of it is kept (server/space.js).
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCharacter, needsOf, useName } from '../character-sdk/index.js';
import { createCapabilities, rulesFor, usesOf } from '../server/capabilities.js';
import { cast } from '../server/casting.js';
import { LAYERS } from '../server/domain/layers.js';
import { createHands } from '../server/hands.js';
import { Kernel } from '../server/kernel.js';
import { startServer } from '../server/server.js';
import { openStore } from '../server/store.js';

const tmp = (t) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-space-'))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const put = (dir, file, text) => { const at = path.join(dir, file); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, typeof text === 'string' ? text : JSON.stringify(text)); };
const maker = (id, more = {}) => ({ id, name: 'Correos', look: { name: 'Nora' }, wakes: [{ on: 'request' }], does: [{ do: 'agent', ask: 'Busca y resume.', uses: ['mcp:claude_ai_Gmail'] }], ...more });
const teller = (id, more = {}) => ({ id, name: 'Avisa', description: 'uno', look: { name: 'Ana' }, wakes: [{ every: 30 }], does: [{ do: 'office', what: 'tasks' }, { do: 'notify', title: 'x' }], ...more });
const kernelIn = (t) => { const store = openStore(':memory:'), kernel = new Kernel({ store }); t.after(async () => { await kernel.stop(0); store.close(); }); return { store, kernel }; };
const AGENTS = [{ agent: 'claude-code', uses: [{ id: 'mcp:claude_ai_Gmail', name: 'Gmail' }] }, { agent: 'pi', uses: [{ id: 'skill:pdf', name: 'pdf' }] }];
const PLAN = { id: 'invoicer', icon: '🧾', name: 'Facturas', description: 'Las emite', action: 'Emitir', look: { name: 'Nora' }, does: ['Emite'], spec: 'x' };
const says = (answers, asked = []) => async (q) => { asked.push(q); return { ok: true, json: answers.length > 1 ? answers.shift() : answers[0] }; };
const said = { messages: [{ who: 'you', text: 'resume mis correos' }] }, sources = { list: () => [] };

test('lo que tus agentes ya tienen se lee por su nombre: conexiones y skills, nunca una dirección ni una clave', (t) => {
  const home = tmp(t);
  put(home, '.claude.json', { mcpServers: { notas: { command: 'NO-DEBE-SALIR', env: { K: 'SECRETO' } }, 'dev-team-office': {} }, claudeAiMcpEverConnected: ['claude.ai Google Calendar'] });
  put(home, '.claude/skills/pdf/SKILL.md', '# NO-DEBE-SALIR');
  put(home, '.claude/plugins/cache/m/ventas/1.0.0/skills/embudo/SKILL.md', '# x');
  put(home, '.agents/skills/planillas/SKILL.md', '# x');
  const uses = usesOf('claude-code', { home });
  assert.deepEqual(uses.map((x) => x.id).sort(), ['mcp:claude_ai_Google_Calendar', 'mcp:notas', 'skill:pdf', 'skill:ventas:embudo']);
  assert.equal(useName('mcp:claude_ai_Google_Calendar'), 'Google Calendar');
  assert.ok(!/NO-DEBE|SECRETO/.test(JSON.stringify(uses)));
  assert.deepEqual(usesOf('codex', { home }).map((x) => x.id), ['skill:planillas']);
  const can = createCapabilities({ installed: () => ['claude-code', 'pi'], home, look: (a, o) => { if (a === 'pi') throw new Error('rota'); return usesOf(a, o); } });
  assert.deepEqual(can.list().map((x) => x.uses.length), [4, 0], 'una configuración rota no bota a las demás');
  assert.deepEqual([can.has('claude-code', ['mcp:notas']), can.has('pi', ['mcp:notas']), can.has('pi', [])], [true, false, true]);
});

test('primero un agente con lo que ya tiene: un programa sin motivo vuelve al modelo, y pedirlo con todas sus letras basta', async () => {
  const how = [{ what: 'Leer y resumir', by: 'agent' }], asked = [];
  const out = await cast(said, { ask: says([{ code: PLAN }, { say: 'Lo hace tu agente.', how, recipe: maker('mailer') }], asked), sources, agents: AGENTS });
  assert.deepEqual([out.recipe?.id, out.plan, out.how], ['mailer', null, [{ what: 'Leer y resumir', by: 'agent', why: '' }]]);
  assert.match(asked[0].user, /claude-code: mcp:claude_ai_Gmail/);
  assert.match(asked[1].user, /why neither the office nor an agent/);
  assert.equal((await cast(said, { ask: says([{ code: PLAN, how }]), sources, agents: AGENTS })).plan, null, 'si todo lo hace un agente, no hay programa');
  const why = await cast(said, { ask: says([{ code: PLAN, how: [{ what: 'Calcular el impuesto', by: 'code', why: 'tiene reglas propias' }] }]), sources, agents: AGENTS });
  assert.deepEqual([why.plan?.id, why.how[0].why], ['invoicer', 'tiene reglas propias']);
  assert.equal((await cast(said, { ask: says([{ code: PLAN, asked: true }]), sources, agents: AGENTS })).plan?.id, 'invoicer');
});

test('una receta sólo nombra lo que un mismo agente tiene', async () => {
  const both = maker('mailer', { does: [{ do: 'agent', ask: 'x', uses: ['mcp:claude_ai_Gmail', 'skill:pdf'] }] }), asked = [];
  assert.equal((await cast(said, { ask: says([{ recipe: both }], asked), sources, agents: AGENTS })).recipe, null);
  assert.match(asked[1].user, /no agent has/);
  assert.ok(!checkCharacter(maker('mailer', { does: [{ do: 'agent', ask: 'x', uses: ['Bash(rm:*)'] }] })).ok);
  assert.ok(!checkCharacter(maker('mailer', { does: [{ do: 'agent', ask: 'x', uses: [] }] })).ok);
});

test('cada conexión es un permiso: sin él no se usa, y el agente sólo recibe las que diste, en la carpeta de ese personaje', async (t) => {
  const { kernel } = kernelIn(t), root = tmp(t), sent = [];
  const hub = { submit: (x) => { sent.push(x); return { ok: true, task: { id: 't1' } }; } };
  const hands = createHands({ hub, root, installed: () => ['pi', 'claude-code'], can: (a, uses) => a === 'claude-code' || !uses.length, mayUse: (id) => kernel.mayUse(id) });
  kernel.services.hand = (x) => hands.hand(x);
  assert.deepEqual(needsOf(maker('mailer')), ['agent', 'use:mcp:claude_ai_Gmail']);
  kernel.save(maker('mailer'));
  assert.match(kernel.get('mailer').needs[1].text, /Gmail/);
  assert.equal(kernel.hire('mailer', { needs: ['agent'] }).status, 409);
  assert.deepEqual(hands.allowsFor(path.join(root, 'mailer'), 'claude-code'), []);
  assert.ok(kernel.hire('mailer', { needs: ['agent', 'use:mcp:claude_ai_Gmail'] }).ok);
  assert.deepEqual(hands.allowsFor(path.join(root, 'mailer'), 'claude-code'), ['mcp__claude_ai_Gmail']);
  assert.deepEqual([hands.allowsFor(path.join(root, 'otro'), 'claude-code'), hands.allowsFor(os.tmpdir(), 'claude-code'), rulesFor('pi', ['mcp:x'])], [[], [], []]);
  const request = { id: 'w-1', text: 'los de hoy', by: { name: 'Tú' } };
  assert.equal((await kernel.answer('mailer', request)).task, 't1');
  assert.deepEqual(sent.map((x) => x.agent), ['claude-code'], 'el que tiene la conexión, aunque otro esté primero');
  assert.match(sent[0].text, /la conexión Gmail/);
  assert.equal(createHands({ hub, root, installed: () => ['pi'], can: () => false }).hand({ id: 'a', name: 'A', title: 'x', ask: 'y', uses: ['skill:pdf'], request }).status, 409);
  assert.deepEqual([hands.another(['mcp:claude_ai_Gmail'], ['claude-code']), hands.another([], ['claude-code'])], [false, true]);
  kernel.rest('mailer');
  assert.deepEqual(kernel.mayUse('mailer'), [], 'en pausa no usa nada');
});

test('cambiar a uno de la oficina deja lo suyo intacto: tu cambio va encima, se deshace, y despedirlo no lo borra', (t) => {
  const { kernel } = kernelIn(t), came = kernel.get('secretary').recipe;
  const out = kernel.save({ ...came, icon: '🧪', look: { ...came.look, name: 'Eva' } });
  assert.deepEqual([out.ok, out.character.yours, out.character.changed, out.character.look.name], [true, false, true, 'Eva']);
  assert.deepEqual(Object.keys(kernel.store.getCrew('secretary').layer.changes).sort(), ['icon', 'look'], 'sólo lo distinto es tuyo');
  assert.equal(kernel.own.get('secretary').icon, came.icon);
  // la oficina se actualiza: lo que no cambiaste llega igual
  kernel.own.set('secretary', { ...came, description: 'nueva' });
  assert.deepEqual([kernel.get('secretary').description, kernel.get('secretary').icon], ['nueva', '🧪']);
  kernel.remove('secretary');
  assert.deepEqual([kernel.get('secretary').status, kernel.get('secretary').icon], ['candidate', '🧪']);
  assert.equal(kernel.original('secretary').character.changed, false);
  assert.equal(kernel.undo('secretary').character.icon, '🧪');
  assert.equal(kernel.undo('secretary').character.changed, false);
  assert.equal(kernel.undo('secretary').status, 404);
});

test('uno sobre otro, y otro sobre ése: lo que no tocaste sigue al de abajo; si el de abajo se va, cada uno queda entero', (t) => {
  const { kernel, store } = kernelIn(t);
  kernel.save(teller('uno'));
  assert.ok(kernel.save(teller('dos', { look: { name: 'Bea' } }), { over: 'uno' }).ok);
  assert.ok(kernel.save(teller('tres', { look: { name: 'Bea' }, icon: '🧪' }), { over: 'dos' }).ok);
  assert.deepEqual([kernel.get('tres').over.name, kernel.save(teller('cuatro'), { over: 'nadie' }).status], ['Bea', 404]);
  kernel.save(teller('uno', { description: 'cambió' }));
  assert.deepEqual(['dos', 'tres'].map((id) => [kernel.get(id).description, kernel.get(id).look.name]), [['cambió', 'Bea'], ['cambió', 'Bea']]);
  // un permiso nuevo del de abajo no se hereda: quien trabaja se detiene y te lo pide
  assert.ok(kernel.hire('tres', { needs: ['office', 'notify'] }).ok);
  kernel.save(teller('uno', { description: 'cambió', does: [{ do: 'office', what: 'tasks' }, { do: 'propose', title: 'x' }] }));
  assert.equal(kernel.get('tres').status, 'asks');
  kernel.remove('uno');
  assert.deepEqual([kernel.get('dos').over, kernel.get('dos').description, kernel.get('tres').over.id], [null, 'cambió', 'dos']);
  kernel.save(teller('uno', { description: 'otro con su nombre' }));
  assert.equal(kernel.get('dos').description, 'cambió', 'uno nuevo con el mismo nombre no es el que se fue');
  // muchos, uno sobre otro, y una base dañada: nadie da vueltas para siempre
  let last = 'dos', alone = 0;
  for (let i = 0; i < LAYERS.deep + 3; i++) { assert.ok(kernel.save(teller(`p${i}`, { icon: `${i}` }), { over: last }).ok); last = `p${i}`; if (!kernel.get(last).over) alone++; }
  assert.equal(alone, 1, 'pasado el tope, uno queda entero por su cuenta');
  store.saveCrew({ ...store.getCrew('dos'), layer: { over: 'tres', changes: {} } });
  assert.ok(kernel.get('tres') && kernel.get('dos') && kernel.save(teller('dos')).ok);
});

test('todo lo que creas queda en tu espacio: se ve entero, sobrevive a un reinicio y nada de la oficina cambia', async (t) => {
  const dir = tmp(t), db = path.join(dir, 'office.db'), root = path.join(import.meta.dirname, '..');
  const print = () => ['characters', 'apps', 'plugins'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).sort()
    .reduce((h, f) => h.update(f).update(fs.readFileSync(f)), crypto.createHash('sha256')).digest('hex');
  const open = async () => {
    const app = await startServer({ port: 0, socket: null, db, weather: false, places: false, loops: { autostart: false }, kernel: { autostart: false }, keys: { place: 'file' }, launchers: { find: () => null }, plugins: { watch: false } });
    return { app, call: (m, u, b) => fetch(app.url + u, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }).then((r) => r.json()) };
  };
  const before = print();
  let o = await open();
  assert.deepEqual((await o.call('GET', '/v1/space')).items, []);
  await o.call('POST', '/v1/crew', teller('uno'));
  assert.equal((await o.call('POST', '/v1/crew', { ...teller('dos', { look: { name: 'Bea' } }), over: 'uno' })).character.over.name, 'Ana');
  const { character } = await o.call('GET', '/v1/crew/secretary');
  await o.call('POST', '/v1/crew', { ...character.recipe, icon: '🧪' });
  const { app: ask } = await o.call('GET', '/v1/apps/ask-the-team');
  assert.ok((await o.call('POST', '/v1/apps', { ...ask.recipe, icon: '🧪' })).ok);
  await o.app.close();
  o = await open();
  t.after(() => o.app.close());
  const space = await o.call('GET', '/v1/space');
  assert.equal(space.place, dir);
  assert.deepEqual(space.items.map((x) => [x.kind, x.id, x.over]), [['character', 'uno', ''], ['character', 'dos', 'Ana'], ['change', 'secretary', ''], ['change', 'ask-the-team', '']]);
  assert.equal((await o.call('POST', '/v1/crew/secretary/original')).character.changed, false);
  assert.equal((await o.call('POST', '/v1/crew/secretary/undo')).character.icon, '🧪');
  assert.equal((await o.call('POST', '/v1/crew/cast', { over: 'nadie', messages: said.messages })).ok, false);
  assert.equal(print(), before, 'lo que trae la oficina no se toca');
});
