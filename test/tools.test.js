// The departments' tools (public/tools.js, server/tools.js): what marketing makes its images and publishes
// with is the company's choice, a command, a REST call or an MCP server; the skills only read TOOLS.md.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cleanTool, toolsOf, howTo, toolsFile, toolConnector, PRESETS, CAPABILITY_IDS, TOOLS_MARK, BUFFER_MCP } from '../public/tools.js';
import { applyTools, toolAllows } from '../server/tools.js';
import { openStore } from '../server/store.js';
import { setupDepartment } from '../server/departments.js';
import { Archive } from '../server/archive.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-tools-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('una herramienta es un preset, ninguna, o la tuya por CLI, REST o MCP; las claves sólo como variables de entorno', () => {
  assert.deepEqual(CAPABILITY_IDS, ['image', 'publish', 'transcribe']);
  for (const [cap, presets] of Object.entries(PRESETS)) {
    for (const id of Object.keys(presets)) {
      const r = cleanTool(cap, id);
      assert.ok(r.ok, `${cap}.${id}: ${r.error}`);
      assert.equal(r.tool.preset, id);
    }
  }
  assert.deepEqual([cleanTool('image', null), cleanTool('image', 'off'), cleanTool('image', '')].map((r) => r.tool), [null, null, null]);
  assert.equal(cleanTool('image', 'midjourney').ok, false, 'un preset que no existe');
  assert.equal(cleanTool('video', 'x').ok, false, 'una capacidad que no existe');
  // a preset with something changed keeps its preset under
  const comfy = cleanTool('image', { preset: 'comfyui', url: 'http://10.0.0.5:8188/prompt' }).tool;
  assert.deepEqual([comfy.via, comfy.url, comfy.preset, !!comfy.result], ['http', 'http://10.0.0.5:8188/prompt', 'comfyui', true]);
  // yours, any of the three ways
  const higgs = cleanTool('image', { via: 'http', name: 'Higgsfield', url: 'https://api.example.com/v1/generate', headers: { Authorization: 'Bearer ${HIGGSFIELD_KEY}' }, body: '{"prompt":"{prompt}"}', result: 'url: download it to {out}' });
  assert.ok(higgs.ok, higgs.error);
  assert.equal(higgs.tool.name, 'higgsfield');
  assert.equal(cleanTool('image', { via: 'cli', command: 'python3 gen.py "{prompt}" {out}' }).tool.name, 'cli');
  assert.deepEqual(cleanTool('publish', { via: 'mcp', name: 'social', command: 'npx', args: 'my-social-mcp --stdio' }).tool.args, ['my-social-mcp', '--stdio']);
  // what is refused: a key written as is, no URL, no command, another way
  assert.match(cleanTool('image', { via: 'http', url: 'https://x.dev', headers: { 'x-api-key': 'sk-123456' } }).error, /x-api-key/);
  assert.equal(cleanTool('image', { via: 'http', url: 'ftp://x' }).ok, false);
  assert.equal(cleanTool('image', { via: 'cli', command: ' ' }).ok, false);
  assert.equal(cleanTool('publish', { via: 'mcp' }).ok, false);
  assert.equal(cleanTool('image', { via: 'grpc' }).ok, false);
  // a bad one kept by hand is none, not an error
  assert.deepEqual(toolsOf({ tools: { image: { via: 'grpc' }, publish: 'buffer' } }).image, null);
});

test('lo que lee el agente (TOOLS.md): cómo llamar cada una, o que no hay y se detiene', () => {
  assert.match(howTo('image', null), /Not configured\. Say so and stop/);
  assert.match(howTo('image', null), /config tools\.image <antigravity\|comfyui\|openai\|gemini>/);
  const cli = howTo('image', cleanTool('image', 'antigravity').tool);
  assert.match(cli, /```bash\nagy -p "Generate an image/);
  assert.match(cli, /`\{out\}`: the absolute path of the PNG/);
  const http = howTo('image', cleanTool('image', 'openai').tool);
  assert.match(http, /curl -sS -X POST 'https:\/\/api\.openai\.com\/v1\/images\/generations'/);
  assert.match(http, /-H "Authorization: Bearer \$\{OPENAI_API_KEY\}"/, 'la clave queda como variable');
  assert.match(http, /never write a key's value/);
  assert.match(http, /b64_json/);
  const mcp = howTo('publish', cleanTool('publish', 'buffer').tool);
  assert.match(mcp, /MCP server, already in this folder's MCP config as `buffer`/);
  assert.match(mcp, /addToQueue/, 'lo propio de Buffer va en sus notas, no en la skill');
  const file = toolsFile('marketing', { image: null, publish: cleanTool('publish', 'buffer').tool });
  assert.ok(file.startsWith(TOOLS_MARK));
  assert.match(file, /## Image[\s\S]*## Publish/);
  assert.equal(toolsFile('dev', {}), null, 'software no usa estas herramientas');
  // R&D has one: transcribing the videos without captions
  assert.match(toolsFile('research', {}), /## Transcribe[\s\S]*Not configured/);
  assert.doesNotMatch(toolsFile('research', {}), /## Image/);
  assert.deepEqual(toolConnector(cleanTool('publish', 'buffer').tool), { kind: 'connector', name: 'buffer', config: { url: BUFFER_MCP } });
  assert.equal(toolConnector(cleanTool('image', 'antigravity').tool), null);
  assert.deepEqual(toolAllows({ image: cleanTool('image', 'antigravity').tool, publish: cleanTool('publish', 'buffer').tool }).slice(0, 2), ['Bash(agy:*)', 'mcp__buffer']);
  assert.ok(toolAllows({ image: cleanTool('image', 'gemini').tool }).includes('Bash(curl:*)'));
  assert.deepEqual(toolAllows({ image: null, publish: null }), []);
});

test('en las carpetas: TOOLS.md, el servidor MCP y los permisos; nunca encima de lo tuyo', () => {
  const store = openStore(':memory:');
  const dir = tmp();
  try {
    store.createOffice({ name: 'Marketing', kind: 'marketing' });
    const archive = new Archive({ store, registry: { agents: () => store.listAgents() } });
    const out = setupDepartment({ store, archive, office: 'marketing', dir, bin: path.join(dir, 'no-claude') });
    assert.ok(out.ok, out.error);
    assert.equal(out.tools[0].action, 'created');
    // what the folder had of its own stays
    fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), JSON.stringify({ permissions: { allow: ['Bash(npm test)'] }, model: 'x' }));
    assert.ok(store.setPrefs({ tools: { image: 'antigravity', publish: 'buffer' } }).ok);
    let rows = applyTools({ store });
    assert.deepEqual(rows.map((r) => [r.office, r.action, r.allow]), [['marketing', 'updated', 'updated']]);
    const settings = JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'));
    assert.equal(settings.model, 'x');
    assert.deepEqual(settings.permissions.allow.slice(0, 3), ['Bash(npm test)', 'Bash(agy:*)', 'mcp__buffer']);
    assert.match(fs.readFileSync(path.join(dir, 'TOOLS.md'), 'utf8'), /agy -p/);
    // again: nothing changes
    rows = applyTools({ store });
    assert.deepEqual([rows[0].action, rows[0].allow, rows[0].connectors[0].action], ['same', 'same', 'same']);
    // a TOOLS.md that is yours (without the office's mark) is not rewritten
    fs.writeFileSync(path.join(dir, 'TOOLS.md'), '# Mine\n');
    store.setPrefs({ tools: { image: 'comfyui' } });
    assert.equal(applyTools({ store })[0].action, 'yours');
    assert.equal(fs.readFileSync(path.join(dir, 'TOOLS.md'), 'utf8'), '# Mine\n');
    // a settings file that cannot be read is not touched
    fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), '{ broken');
    assert.equal(applyTools({ store })[0].allow, 'invalid');
    assert.equal(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'), '{ broken');
    // a software department gets none of this
    store.createOffice({ name: 'Pagos' });
    assert.deepEqual(applyTools({ store, office: 'pagos' }), []);
    // what is refused does not change what was there
    assert.equal(store.setPrefs({ tools: { image: { via: 'http', url: 'https://x.dev', headers: { Authorization: 'Bearer sk-1' } } } }).ok, false);
    assert.equal(store.getPrefs().tools.image.preset, 'comfyui');
  } finally { store.close(); }
});

test('la CLI: config tools.image con un preset, con su JSON, o off; y escribe las carpetas sin oficina corriendo', () => {
  const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
  const home = tmp();
  const env = { PATH: process.env.PATH, HOME: home, DEV_TEAM_OFFICE_LANG: 'es', DEV_TEAM_OFFICE_DB: path.join(home, 'office.db'), DEV_TEAM_OFFICE_PORT: '1', DEV_TEAM_OFFICE_SOCKET: path.join(home, 'none.sock'), DEV_TEAM_OFFICE_WEATHER: 'off' };
  const cli = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'dev-team-office.js'), ...args], { env, encoding: 'utf8', timeout: 20000 });
  const dept = path.join(home, 'departments', 'marketing'); // next to the database
  let r = cli('departments', 'add', 'Marketing', '--kind', 'marketing');
  assert.equal(r.status, 0, r.stderr);
  r = cli('config', 'tools.image', 'comfyui');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'tools.image = comfyui');
  assert.match(fs.readFileSync(path.join(dept, 'TOOLS.md'), 'utf8'), /127\.0\.0\.1:8188/);
  r = cli('config', 'tools.publish', JSON.stringify({ via: 'cli', name: 'postiz', command: 'postiz post "{text}"' }));
  assert.equal(r.stdout.trim(), 'tools.publish = cli postiz');
  assert.match(fs.readFileSync(path.join(dept, 'TOOLS.md'), 'utf8'), /postiz post/);
  assert.equal(cli('config', 'tools.publish', '{ no').status, 1);
  assert.equal(cli('config', 'tools.image', 'nada').status, 1);
  assert.equal(cli('config', 'tools.image', 'off').stdout.trim(), 'tools.image = off');
  assert.match(fs.readFileSync(path.join(dept, 'TOOLS.md'), 'utf8'), /## Image[^\n]*\n\nNot configured/);
});

test('transcribir (I+D): sus presets, lo que cuesta, y preguntar antes de gastar mientras ⚙ › Gastos lo pida', () => {
  const whisper = cleanTool('transcribe', 'whisper').tool;
  const openai = cleanTool('transcribe', 'openai').tool;
  assert.deepEqual([whisper.via, whisper.paid, openai.via, openai.paid], ['cli', false, 'cli', true]);
  assert.match(openai.cost, /USD per minute/);
  // one written by hand costs money unless you say not, and keeps what it costs in words
  const mine = cleanTool('transcribe', { via: 'cli', command: 'my-stt {url}', cost: '1 USD per hour' }).tool;
  assert.deepEqual([mine.paid, mine.cost], [true, '1 USD per hour']);
  assert.equal(cleanTool('transcribe', { via: 'cli', command: 'x', paid: false }).tool.paid, false);
  // TOOLS.md: its command, where the text goes (the archive), and the go-ahead before spending
  const asked = howTo('transcribe', openai, { ask: true });
  assert.match(asked, /yt-dlp[\s\S]*api\.openai\.com\/v1\/audio\/transcriptions/);
  assert.match(asked, /save_knowledge`: kind `doc`[\s\S]*`origin` its URL/);
  assert.match(asked, /It costs money: 0\.003 USD per minute/);
  assert.match(asked, /Before using it, ask the user[\s\S]*wait for their go-ahead/);
  assert.match(asked, /report_spend/);
  const free = howTo('transcribe', cleanTool('transcribe', { via: 'cli', command: 'x', paid: false }).tool, { ask: true });
  assert.doesNotMatch(free, /ask the user|report_spend/, 'una gratis no pregunta');
  const noAsk = howTo('transcribe', openai, { ask: false });
  assert.doesNotMatch(noAsk, /Before using it, ask/);
  assert.match(noAsk, /does not want to be asked/);
  // the image presets say whether they cost too
  assert.equal(cleanTool('image', 'antigravity').tool.paid, false);
  assert.equal(cleanTool('image', 'openai').tool.paid, true);
  // a chained command needs each of its programs
  assert.deepEqual(toolAllows({ transcribe: whisper }).slice(0, 3), ['Bash(mkdir:*)', 'Bash(yt-dlp:*)', 'Bash(whisper:*)']);
  assert.ok(toolAllows({ transcribe: openai }).includes('Bash(curl:*)'));
});

test('en la carpeta de I+D: TOOLS.md con la de transcribir, y se reescribe al apagar «preguntar antes de gastar»', () => {
  const store = openStore(':memory:');
  const dir = tmp();
  try {
    store.createOffice({ name: 'I+D', kind: 'research' });
    const archive = new Archive({ store, registry: { agents: () => store.listAgents() } });
    assert.ok(setupDepartment({ store, archive, office: 'i-d', dir, bin: path.join(dir, 'no-claude') }).ok);
    assert.ok(store.setPrefs({ tools: { transcribe: 'openai' } }).ok);
    applyTools({ store });
    const file = () => fs.readFileSync(path.join(dir, 'TOOLS.md'), 'utf8');
    assert.match(file(), /Before using it, ask the user/);
    assert.ok(JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8')).permissions.allow.includes('Bash(yt-dlp:*)'));
    assert.ok(store.setPrefs({ spend: { ask: false } }).ok);
    applyTools({ store });
    assert.match(file(), /does not want to be asked/);
    assert.equal(store.setPrefs({ spend: { ask: 'maybe' } }).ok, false);
  } finally { store.close(); }
});
