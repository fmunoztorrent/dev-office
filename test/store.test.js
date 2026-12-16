// The office's SQLite database (server/store.js): agents maintainer, settings and history.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../server/store.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dto-store-'));

test('agentes: crear, validar, no repetir, editar y eliminar', () => {
  const store = openStore(':memory:');
  const dir = tmp();
  let r = store.createAgent({ path: dir, harness: 'claude' });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual([r.agent.name, r.agent.path, r.agent.harness], [path.basename(dir), dir, 'claude-code']);
  assert.match(r.agent.id, /-claude-code$/);
  const id = r.agent.id;

  // the same path with the same CLI is not repeated; with another CLI it is
  assert.match(store.createAgent({ path: dir, harness: 'claude-code' }).error, /ya está registrado/);
  assert.equal(store.createAgent({ path: dir, harness: 'opencode', name: 'Otro' }).ok, true);

  for (const [bad, rx] of [
    [{ path: 'relativa', harness: 'pi' }, /ruta completa/],
    [{ path: '/no/existe/nunca', harness: 'pi' }, /no existe/],
    [{ path: dir, harness: 'emacs' }, /elige el agente/],
    [{ harness: 'pi' }, /falta la ruta/],
    [{ path: dir, harness: 'pi', args: [1, 2] }, /args/],
  ]) assert.match(store.createAgent(bad).error, rx, JSON.stringify(bad));

  r = store.updateAgent(id, { name: 'Errementari', args: '--permission-mode auto', bin: '/opt/claude' });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual([r.agent.id, r.agent.name, r.agent.args, r.agent.bin, r.agent.harness], [id, 'Errementari', ['--permission-mode', 'auto'], '/opt/claude', 'claude-code']);
  assert.equal(store.updateAgent('nada', {}).status, 404);
  assert.deepEqual(store.listAgents().map((a) => a.name), ['Errementari', 'Otro']);
  assert.equal(store.deleteAgent(id).ok, true);
  assert.equal(store.deleteAgent(id).ok, false);
  assert.deepEqual(store.listAgents().map((a) => a.name), ['Otro']);
});

test('apariencia e historial de prompts', () => {
  const store = openStore(':memory:');
  assert.deepEqual(store.getAppearance(), {});
  assert.equal(store.setAppearance({ back: { name: 'Tito', shirt: '#AA0000' } }).ok, true);
  assert.deepEqual(store.getAppearance(), { backend: { name: 'Tito', shirt: '#aa0000' } }); // an alias, to its role
  assert.match(store.setAppearance({ qa: { shirt: 'rojo' } }).error, /color/);
  assert.equal(store.setAppearance({ backend: null }).ok, true);
  assert.deepEqual(store.getAppearance(), {});

  store.savePrompt({ id: 'b-t1', agentId: 'erre', agent: 'claude-code', entry: 'errementari:feature', text: 'Login', mode: 'launch', status: 'running' });
  store.savePrompt({ id: 'b-t1', agentId: 'erre', agent: 'claude-code', text: 'Login', status: 'done', detail: 'terminada' });
  store.savePrompt({ id: 'b-t2', agentId: 'otro', agent: 'pi', text: 'X', status: 'sent' });
  const [p] = store.listPrompts({ agentId: 'erre' });
  assert.deepEqual([p.text, p.entry, p.status, p.detail, p.mode], ['Login', 'errementari:feature', 'done', 'terminada', 'launch']);
  assert.equal(store.listPrompts().length, 2);
});

test('en disco: permisos 0600, migraciones y lo que había en config.json', () => {
  const dir = tmp();
  const file = path.join(dir, 'office.db');
  const project = tmp();
  const legacy = path.join(dir, 'config.json');
  fs.writeFileSync(legacy, JSON.stringify({ appearance: { qa: { name: 'Andrea' } }, agents: [{ path: project, harness: 'pi', name: 'Viejo' }] }));
  process.env.DEV_TEAM_OFFICE_CONFIG = legacy;
  try {
    let store = openStore(file);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(store.getAppearance(), { qa: { name: 'Andrea' } });
    assert.deepEqual(store.listAgents().map((a) => [a.name, a.harness]), [['Viejo', 'pi']]);
    store.close();
    // opening it again does not import again or lose anything
    fs.writeFileSync(legacy, JSON.stringify({ agents: [{ path: project, harness: 'opencode' }] }));
    store = openStore(file);
    assert.equal(store.listAgents().length, 1);
    store.close();
    const db = new DatabaseSync(file);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 22);
    db.close();
    assert.ok(fs.existsSync(legacy)); // the old config.json is not deleted
  } finally {
    delete process.env.DEV_TEAM_OFFICE_CONFIG;
  }
});

test('migración 3: una base de la versión 2 conserva sus agentes, admite Codex y guarda las preguntas btw', () => {
  const dir = tmp();
  const file = path.join(dir, 'office.db');
  const project = tmp();
  // a database like the one version 0.4 left (user_version 2, the CHECK without codex)
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE agents (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, harness TEXT NOT NULL CHECK (harness IN ('claude-code', 'opencode', 'pi')), bin TEXT, args TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (path, harness));
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE prompts (id TEXT PRIMARY KEY, agent_id TEXT, agent TEXT NOT NULL, entry TEXT, text TEXT NOT NULL, session TEXT, mode TEXT NOT NULL, cwd TEXT, status TEXT NOT NULL, detail TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, timezone TEXT, location TEXT, position INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    INSERT INTO offices VALUES ('main', '', NULL, NULL, 0, 1, 1), ('pagos', 'Pagos', 'Europe/Madrid', NULL, 1, 1, 1);
    ALTER TABLE agents ADD COLUMN office_id TEXT NOT NULL DEFAULT 'main';
    PRAGMA user_version = 2;`);
  old.prepare("INSERT INTO agents (id, name, path, harness, created_at, updated_at, office_id) VALUES ('web-pi', 'Web', ?, 'pi', 1, 2, 'pagos')").run(project);
  old.close();

  const store = openStore(file);
  try {
    assert.deepEqual(store.listAgents().map((a) => [a.id, a.harness, a.office, a.path]), [['web-pi', 'pi', 'pagos', project]]);
    const codex = store.createAgent({ path: project, harness: 'codex' });
    assert.equal(codex.ok, true, codex.error);
    assert.equal(codex.agent.harness, 'codex');
    store.saveAsk({ id: 'q1', office: 'pagos', agent: 'codex', question: '¿Qué hace el equipo?', status: 'asking' });
    store.saveAsk({ id: 'q1', office: 'pagos', agent: 'codex', question: '¿Qué hace el equipo?', answer: 'Cobros con QR', status: 'answered' });
    assert.deepEqual(store.listAsks({ office: 'pagos' }).map((q) => [q.id, q.status, q.answer]), [['q1', 'answered', 'Cobros con QR']]);
    assert.deepEqual(store.listAsks({ office: 'main' }), []);
  } finally { store.close(); }
  const db = new DatabaseSync(file);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 22);
  db.close();
});

test('la vista de la oficina: la frontal de siempre por defecto, y la cenital (isométrica) a elección', () => {
  const store = openStore(':memory:');
  assert.equal(store.getPrefs().view.mode, 'flat');
  assert.equal(store.setPrefs({ view: { mode: 'iso' } }).prefs.view.mode, 'iso');
  assert.equal(store.getPrefs().view.office, 'main', 'cambiar la vista no cambia la oficina que se mira');
  assert.equal(store.setPrefs({ view: { mode: '3d' } }).ok, false);
  assert.equal(store.getPrefs().view.mode, 'iso');
  store.close();
});

test('los personajes retirados (PO, analista, tech lead, diseñadora) no pisan a nadie y se borran de la base', () => {
  const store = openStore(':memory:');
  // an old settings file: its retired characters are ignored, not moved onto the manager, backend or frontend
  const r = store.setAppearance({ manager: { name: 'Marco' }, po: { name: 'Fabián' }, analyst: { name: 'Vale' }, tl: { name: 'Tomás' }, designer: { name: 'Camila' }, 'tech-lead': { name: 'X' } });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(store.getAppearance(), { manager: { name: 'Marco' } });
  // a personality that no longer exists (the dreamer) leaves the role's own
  assert.equal(store.setAppearance({ frontend: { name: 'Lu', personality: 'dreamer' } }).ok, true);
  assert.deepEqual(store.getAppearance().frontend, { name: 'Lu' });

  // what an earlier version saved: cleaned when the database opens, in every office, theme and expert
  const dir = tmp();
  const file = path.join(dir, 'office.db');
  openStore(file).db.close();
  const db = new DatabaseSync(file);
  const put = (key, value) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
  put('appearance', { po: { name: 'Fabián' }, manager: { name: 'Marco', personality: 'dreamer' }, qa: { name: 'Andy' } });
  put('appearance@anime', { designer: { name: 'Camila' }, backend: { name: 'Dee' } });
  db.prepare("INSERT INTO experts (id, skill, look, topic, actions, created_at, updated_at) VALUES ('x', 'kafka', ?, '', '[]', 0, 0)").run(JSON.stringify({ name: 'Ana', personality: 'dreamer' }));
  db.close();
  const again = openStore(file);
  assert.deepEqual(again.getAppearance(), { manager: { name: 'Marco' }, qa: { name: 'Andy' } });
  assert.deepEqual(again.getAppearance(undefined, 'anime'), { backend: { name: 'Dee' } });
  assert.equal(again.getExpert('x').look.personality, undefined);
  again.db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('una base que migró otra rama: se niega al abrirla si le falta algo, y la última migración se puede repetir', () => {
  const dir = tmp();
  const file = path.join(dir, 'office.db');
  openStore(file).close();
  const at = (sql) => { const db = new DatabaseSync(file); db.exec(sql); db.close(); };
  const version = () => { const db = new DatabaseSync(file); const v = db.prepare('PRAGMA user_version').get().user_version; db.close(); return v; };
  const top = version();

  // another branch's migration N already ran (here: the counter one behind): it runs again and keeps what there is
  at(`INSERT INTO activity (day, kind, what, last_at) VALUES ('2026-12-01', 'ui', 'settings:general', 1); PRAGMA user_version = ${top - 1}`);
  let store = openStore(file);
  assert.equal(store.listActivity().length, 1, 'activity kept what it had');
  store.close();
  assert.equal(version(), top);

  // a newer or other branch's database with all this code needs (and more): it opens
  at(`CREATE TABLE from_the_future (id TEXT); PRAGMA user_version = ${top + 1}`);
  openStore(file).close();

  // the counter says up to date, but its migration N was another one's: a table is missing → a clear error
  at('DROP TABLE activity');
  assert.throws(() => openStore(file), (err) => /activity/.test(err.message) && err.message.includes(file) && /DEV_TEAM_OFFICE_DB/.test(err.message));
  // …and a missing column too
  at(`CREATE TABLE activity (id INTEGER PRIMARY KEY, day TEXT, kind TEXT)`);
  assert.throws(() => openStore(file), /activity\.what/);
  assert.equal(version(), top + 1, 'refusing it changes nothing in the database');
});
