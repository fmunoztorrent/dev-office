// Folders by their real path (on macOS /tmp is /private/tmp) and the environment of what the office launches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { realDir, insideDir } from '../server/paths.js';
import { childEnv } from '../server/tasks.js';
import { Company } from '../server/company.js';
import { openStore } from '../server/store.js';

test('realDir: sigue los enlaces, también de carpetas que todavía no existen', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-paths-'));
  const real = fs.realpathSync(base);
  fs.mkdirSync(path.join(base, 'proyecto'));
  fs.symlinkSync(path.join(base, 'proyecto'), path.join(base, 'atajo'));
  assert.equal(realDir(path.join(base, 'atajo')), path.join(real, 'proyecto'));
  assert.equal(realDir(path.join(base, 'atajo', 'src', 'nuevo')), path.join(real, 'proyecto', 'src', 'nuevo'));
  assert.equal(realDir(`${path.join(base, 'proyecto')}/`), path.join(real, 'proyecto'));
  assert.ok(insideDir(path.join(base, 'atajo', 'src'), path.join(real, 'proyecto')));
  assert.ok(!insideDir(path.join(base, 'proyecto-2'), path.join(base, 'proyecto')));

  // an event with the path through the link goes to the office of the agent registered with the real path
  const store = openStore(':memory:');
  store.createOffice({ name: 'Pagos' });
  store.createAgent({ path: path.join(real, 'proyecto'), harness: 'codex', office: 'pagos' });
  const company = new Company({ store });
  company.ingest('codex', { session_id: 's', cwd: path.join(base, 'atajo'), hook_event_name: 'SessionStart' });
  assert.equal(company.officeOfSession('s'), 'pagos');
});

test('lo que lanza la oficina encuentra Node aunque no esté en su PATH', () => {
  const saved = process.env.PATH;
  process.env.PATH = '/usr/bin:/bin';
  try {
    const env = childEnv({ X: '1' });
    assert.equal(env.X, '1');
    assert.deepEqual(env.PATH.split(path.delimiter), ['/usr/bin', '/bin', path.dirname(process.execPath)]);
    process.env.PATH = `${path.dirname(process.execPath)}:/bin`;
    assert.equal(childEnv().PATH, process.env.PATH, 'si ya está, no se repite');
  } finally { process.env.PATH = saved; }
});

test('un agente lanzado no hereda la sesión de Pi ni su clave de proveedor si Pi tiene su propio login', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-pi-env-'));
  const saved = {};
  for (const k of ['PI_CODING_AGENT', 'PI_SESSION_ID', 'PI_PROVIDER', 'PI_MODEL', 'PI_CODING_AGENT_DIR', 'OPENCODE_API_KEY']) saved[k] = process.env[k];
  try {
    process.env.PI_CODING_AGENT = 'true';
    process.env.PI_SESSION_ID = 'pi-1';
    process.env.PI_SESSION_FILE = '/tmp/x.jsonl';
    process.env.PI_PROVIDER = 'opencode-go';
    process.env.PI_MODEL = 'model-x';
    process.env.PI_REASONING_LEVEL = 'high';
    process.env.PI_CODING_AGENT_DIR = dir;
    process.env.OPENCODE_API_KEY = 'stale-key';
    // sin auth.json: la clave de entorno se conserva; los marcadores de sesión van fuera
    let env = childEnv({}, { agent: 'pi', model: 'opencode-go/model-x' });
    assert.equal(env.PI_PROVIDER, undefined);
    assert.equal(env.PI_SESSION_FILE, undefined);
    assert.equal(env.OPENCODE_API_KEY, 'stale-key');
    // con el login de Pi: el agente Pi usa su auth y no la clave vieja heredada
    fs.writeFileSync(path.join(dir, 'auth.json'), '{}');
    env = childEnv({}, { agent: 'pi', model: 'opencode-go/model-x' });
    assert.equal(env.OPENCODE_API_KEY, undefined);
    assert.equal(env.PI_SESSION_ID, undefined);
    // otro agente no usa el login de Pi: su clave de entorno no se toca
    env = childEnv({}, { agent: 'claude-code' });
    assert.equal(env.OPENCODE_API_KEY, 'stale-key');
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
