// Who brings the database up to date: an office when it starts, or a command when nobody else has it open. Saying
// something (a command's help) never creates or changes it. Everything in a temp folder: never the user's office.
import './es.js';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { MIGRATIONS } from '../server/migrations.js';
import { openStore, savedLanguage } from '../server/store.js';
import { startServer } from '../server/server.js';
import { createMcp } from '../server/mcp.js';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'dev-team-office.js');
const TOP = MIGRATIONS.length;
const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-upgrade-')); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const version = (file) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('PRAGMA user_version').get().user_version; } finally { db.close(); } };
/** A database one version behind, in Spanish, as an earlier office left it. */
function behind() {
  const file = path.join(tmp(), 'office.db');
  const store = openStore(file);
  store.setPrefs({ lang: 'es' });
  store.close();
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA user_version = ${TOP - 1}`);
  db.close();
  return file;
}
/** Somebody has it open, like an office does. */
const holding = (file) => { const db = new DatabaseSync(file); db.prepare('SELECT count(*) FROM settings').get(); return db; };
function cli(file, ...args) {
  const env = { PATH: process.env.PATH, HOME: path.dirname(file), LANG: 'en_US.UTF-8', DEV_TEAM_OFFICE_DB: file, DEV_TEAM_OFFICE_SOCKET: path.join(path.dirname(file), 'o.sock'), DEV_TEAM_OFFICE_WEATHER: 'off', DEV_TEAM_OFFICE_PORT: '1' };
  const r = spawnSync(process.execPath, [CLI, ...args], { env, encoding: 'utf8', timeout: 20000 });
  return { code: r.status, out: r.stdout, err: r.stderr.replace(/^.*(ExperimentalWarning|--trace-warnings).*\n/gm, '') };
}

test('pedir la ayuda sólo lee el idioma: no crea la base ni la pone al día', () => {
  const none = path.join(tmp(), 'office.db');
  assert.match(cli(none, '--help').out, /dev-team-office/);
  assert.equal(cli(none, 'status').code, 1);
  assert.equal(fs.existsSync(none), false, 'sin base, no la crea');

  const file = behind(), was = version(file);
  assert.match(cli(file, '--help').out, /Inicia la oficina/, 'en el idioma guardado');
  cli(file, 'status');
  assert.equal(version(file), was);
  assert.equal(savedLanguage(file), 'es');
  // a file that is not a database: the default one, and never an error
  const usual = savedLanguage(none);
  fs.writeFileSync(none, 'esto no es una base');
  assert.equal(savedLanguage(none), usual);
});

test('con la oficina abierta, nadie más pone al día la base; solo, sí', () => {
  const file = behind(), was = version(file), office = holding(file);
  assert.throws(() => openStore(file), (err) => err.code === 'ERR_OFFICE_DB' && /restart/.test(err.message));
  // from a command: said in one line, without a stack
  const r = cli(file, 'config');
  assert.equal(r.code, 1);
  assert.match(r.err, /^tus datos son de una versión anterior .*No se cambió nada\n$/);
  assert.equal(version(file), was);
  // up to date there is nothing to refuse, whoever has it open
  office.close();
  assert.equal(cli(file, 'config').code, 0);
  assert.equal(version(file), TOP);
  const again = holding(file);
  openStore(file).close();
  again.close();
});

test('la oficina que inicia la pone al día, también si un agente la tiene abierta', async () => {
  const file = behind(), agent = holding(file);
  const server = await startServer({ port: 0, socket: null, db: file, weather: false, loops: { autostart: false }, kernel: { autostart: false } });
  try { assert.equal(version(file), TOP); } finally { await server.close(); agent.close(); }
});

test('una segunda oficina en el mismo puerto se va sin tocar la base', async () => {
  const file = behind(), was = version(file);
  const taken = net.createServer();
  await new Promise((r) => taken.listen(0, '127.0.0.1', r));
  try {
    await assert.rejects(startServer({ port: taken.address().port, socket: null, db: file, weather: false }), { code: 'EADDRINUSE' });
    assert.equal(version(file), was);
  } finally { await new Promise((r) => taken.close(r)); }
});

test('un agente que pregunta con la oficina abierta y la base atrasada recibe por qué, y no la cambia', async () => {
  const file = behind(), was = version(file), office = holding(file);
  const mcp = createMcp({ base: 'http://127.0.0.1:1', openStore: () => openStore(file), env: {} });
  const out = await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_instructions', arguments: { path: os.tmpdir() } } });
  assert.equal(out.result.isError, true);
  assert.match(out.result.content[0].text, /dev-team-office restart/);
  assert.equal(version(file), was);
  mcp.close();
  office.close();
});
