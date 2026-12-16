// A plugin works by itself (server/plugins.js): with no department of its kinds it lives on the company's first floor,
// and any of its personas can take an agent CLI installed on this machine (`cli:<harness>`): the office makes her a
// folder of her own next to its data and registers that CLI there; her work goes to it, with no department behind.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { openStore } from '../server/store.js';
import { PluginHost, BUILTIN_DIR } from '../server/plugins.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-autonomy-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

async function office() {
  const root = tmp();
  const store = openStore(path.join(root, 'office.db'));
  const runs = [];
  const registry = { run: (x) => { runs.push(x); return { ok: true, task: { id: `t${runs.length}` } }; } };
  const hub = Object.assign(new EventEmitter(), { tasks: new Map() });
  const host = new PluginHost({ store, dirs: [BUILTIN_DIR], dataDir: path.join(root, 'plugin-data'), services: { registry, hub } });
  await host.start();
  return { root, store, host, runs };
}

test('sin un departamento de su tipo, un plugin vive en el primer piso de la empresa (nunca en ninguno)', async () => {
  const { store, host } = await office();
  try {
    assert.deepEqual(store.listOffices().map((o) => o.kind || 'dev'), ['dev'], 'sólo Desarrollo: ni I+D ni Marketing');
    for (const id of ['youtube', 'graphic-design', 'social-media']) assert.deepEqual(host.departmentsOf(id).map((o) => o.id), ['main'], id);
    assert.equal(host.workerOf('youtube', 'main').agent, null, 'todavía sin agente');
  } finally { store.close?.(); }
});

test('un agente instalado (cli:pi) le da una carpeta propia y su trabajo va ahí; otra vez el mismo, el mismo agente', async () => {
  const { root, store, host, runs } = await office();
  try {
    assert.equal(host.setAgent('youtube', 'cli:nope').status, 400, 'un CLI desconocido no es un agente');
    let r = host.setAgent('youtube', 'cli:pi');
    assert.equal(r.ok, true, r.error);
    const dir = path.join(root, 'plugin-agents', 'youtube');
    const agent = store.listAgents().find((a) => a.path === dir);
    assert.ok(agent, 'registrado en su carpeta');
    assert.equal(agent.harness, 'pi');
    assert.equal(agent.office, 'main');
    assert.ok(fs.existsSync(path.join(dir, 'README.md')));
    assert.equal(host.workerOf('youtube', 'main').agent.id, agent.id);
    r = host.setAgent('youtube', 'cli:pi');
    assert.equal(store.listAgents().filter((a) => a.path === dir).length, 1, 'no se registra dos veces');

    // another persona with another CLI: her own folder; an action of hers goes to her agent
    const out = host.addPersona('graphic-design', { name: 'Rocío', agent: 'cli:opencode' });
    assert.equal(out.ok, true, out.error);
    const hers = store.listAgents().find((a) => a.id === out.persona.agent);
    assert.equal(hers.path, path.join(root, 'plugin-agents', 'graphic-design.rocio'));
    assert.equal(hers.harness, 'opencode');
    const w = host.brief('graphic-design', { action: 'image', text: 'Un afiche', persona: 'rocio', office: 'main', from: 'tú' });
    assert.equal(w.ok, true, w.error);
    assert.equal(runs.at(-1).target, hers.id);
    // the plugin list says who works for each persona
    assert.equal(host.list().find((p) => p.id === 'graphic-design').others[0].worker, hers.id);
  } finally { store.close?.(); }
});

test('con la base en memoria no hay carpeta para un agente propio: lo dice', async () => {
  const store = openStore(':memory:');
  const host = new PluginHost({ store, dirs: [BUILTIN_DIR], services: {} });
  await host.start();
  const r = host.setAgent('youtube', 'cli:pi');
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
});
