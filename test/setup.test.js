// `dev-team-office setup`: connects every coding agent it finds (hooks, MCP, skills) with no manual
// steps, without overwriting what the user already had, idempotently; `uninstall` leaves everything as it was.
// Runs with a fake HOME (set BEFORE importing: install.js freezes its HOME when it loads).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const REAL = { HOME: process.env.HOME, PATH: process.env.PATH, BIN: process.env.DEV_TEAM_OFFICE_BIN_DIR };
const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-setup-')));
const BIN_DIR = path.join(HOME, '.local', 'bin');
process.env.HOME = HOME;
process.env.DEV_TEAM_OFFICE_BIN_DIR = BIN_DIR;
process.env.PATH = path.join(HOME, 'nada'); // no agent "installed": they are detected by their folder
assert.equal(os.homedir(), HOME, 'os.homedir() ignoró $HOME');

const { setup, uninstall, doctor, unconnected, parseJsonc, shimPath, ephemeral, shellProfile, addPathToProfile, profileHasPath, removePathFromProfiles, PROFILE_MARK, MARK } = await import('../bin/setup.js');
await import('./es.js');

after(() => {
  process.env.HOME = REAL.HOME;
  process.env.PATH = REAL.PATH;
  if (REAL.BIN === undefined) delete process.env.DEV_TEAM_OFFICE_BIN_DIR; else process.env.DEV_TEAM_OFFICE_BIN_DIR = REAL.BIN;
  fs.rmSync(HOME, { recursive: true, force: true });
});

const P = (...p) => path.join(HOME, ...p);
const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const read = (f) => fs.readFileSync(f, 'utf8');

// what the user already had
const CLAUDE = P('.claude', 'settings.json');
const CODEX_TOML = P('.codex', 'config.toml');
const CODEX_HOOKS = P('.codex', 'hooks.json');
const OPENCODE = P('.config', 'opencode', 'opencode.jsonc');
const GEMINI = P('.gemini', 'settings.json');
const CURSOR = P('.cursor', 'mcp.json');
const AGY_HOOKS = P('.gemini', 'config', 'hooks.json');
const AGY_MCP = P('.gemini', 'config', 'mcp_config.json');
write(CLAUDE, JSON.stringify({ model: 'opus', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mío' }] }] } }));
write(P('.claude.json'), JSON.stringify({ numStartups: 7, mcpServers: { otro: { command: 'x' } } }));
write(CODEX_TOML, 'model = "gpt-5"\n\n[mcp_servers.otro]\ncommand = "x"\n');
write(OPENCODE, '{\n  // mi config\n  "$schema": "https://opencode.ai/config.json",\n  "mcp": {\n    "docs": { "type": "remote", "url": "https://x" } // docs\n  }\n}\n');
write(GEMINI, '{"theme":"dark"}');
fs.mkdirSync(P('.cursor'), { recursive: true });
write(AGY_HOOKS, JSON.stringify({ 'mi-hook': { PreToolUse: [{ matcher: 'run_command', hooks: [{ type: 'command', command: 'echo mio' }] }] } }));
write(AGY_MCP, JSON.stringify({ mcpServers: { otro: { command: 'x' } } }));
write(P('.pi', 'agent', 'mcp.json'), JSON.stringify({ mcpServers: { engram: { command: 'engram', args: ['mcp'], lifecycle: 'lazy' } } }));
const before = { claude: read(CLAUDE), toml: read(CODEX_TOML), opencode: read(OPENCODE), gemini: read(GEMINI), agyHooks: read(AGY_HOOKS), agyMcp: read(AGY_MCP), claudeJson: read(P('.claude.json')), piMcp: read(P('.pi', 'agent', 'mcp.json')) };

test('la copia instalada nunca es temporal, aunque el HOME viva en la carpeta temporal (CI, un contenedor)', () => {
  // this HOME is under os.tmpdir(): the installed copy must not be "reinstalled" over itself
  assert.equal(ephemeral(path.join(HOME, '.dev-team-office', 'app')), false);
  const loose = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-descarga-'));
  try { assert.equal(ephemeral(loose), true, 'una copia suelta en la carpeta temporal sí'); } finally { fs.rmSync(loose, { recursive: true, force: true }); }
  assert.equal(ephemeral('/home/yo/.npm/_npx/abc/node_modules/dev-team-office'), true, 'npx también');
});

test('setup desde npx o una copia temporal instala la app completa (plugins y SDK)', () => {
  const REPO = path.join(import.meta.dirname, '..');
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-npx-')));
  const home2 = path.join(tmp, 'home');
  const npxRoot = path.join(tmp, '_npx', 'abc', 'node_modules', 'dev-team-office');
  const skip = new Set(['.git', 'node_modules', '.claude', '.atl', 'odd', '_debug']);
  const filter = (src) => {
    const rel = path.relative(REPO, src);
    if (!rel) return true;
    return !rel.split(path.sep).some((f) => skip.has(f));
  };
  try {
    fs.mkdirSync(home2, { recursive: true });
    fs.cpSync(REPO, npxRoot, { recursive: true, filter });
    const env = { ...process.env, HOME: home2, PATH: path.join(home2, 'nada'), DEV_TEAM_OFFICE_BIN_DIR: path.join(home2, '.local', 'bin'), DEV_TEAM_OFFICE_MODIFY_PATH: '0', DEV_TEAM_OFFICE_SETUP_CLI: '0' };
    const run = spawnSync(process.execPath, [path.join(npxRoot, 'bin', 'dev-team-office.js'), 'setup'], { env, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const copy = path.join(home2, '.dev-team-office', 'app');
    assert.ok(fs.existsSync(path.join(copy, 'plugin-sdk', 'index.js')), 'copia el SDK de plugins');
    assert.ok(fs.existsSync(path.join(copy, 'plugins', 'youtube', 'plugin.json')), 'copia los plugins');
    const version = spawnSync(path.join(home2, '.dev-team-office', 'bin', 'dev-team-office'), ['--version'], { env, encoding: 'utf8' });
    assert.equal(version.status, 0, version.stderr);
    assert.equal(version.stdout.trim(), JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')).version);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('parseJsonc: comentarios y comas finales, sin tocar las barras dentro de los textos', () => {
  assert.deepEqual(parseJsonc('{ "a": "http://x//y", /* b */ "c": [1, 2,], // fin\n }'), { a: 'http://x//y', c: [1, 2] });
});

test('una simulación (--dry-run) no escribe nada', () => {
  const out = setup({ dry: true, cli: false });
  assert.equal(out.ok, true);
  assert.equal(fs.existsSync(shimPath()), false);
  assert.equal(read(CLAUDE), before.claude);
  assert.equal(read(CODEX_TOML), before.toml);
});

test('antes de setup, la oficina sabe qué agentes instalados no le cuentan lo que hacen (y cómo conectarlos)', () => {
  const list = unconnected();
  assert.deepEqual(list.map((a) => a.id).sort(), ['antigravity', 'claude-code', 'codex', 'opencode', 'pi'], 'los que sólo tienen MCP (Gemini, Cursor) no reportan actividad');
  assert.deepEqual(list.find((a) => a.id === 'claude-code'), { id: 'claude-code', label: 'Claude Code', fix: 'dev-team-office setup --only claude-code' });
});

test('setup conecta cada agente encontrado sin pisar lo que había', () => {
  const out = setup({ cli: false });
  assert.equal(out.ok, true);
  const by = Object.fromEntries(out.agents.map((a) => [a.id, a]));
  assert.deepEqual(Object.keys(by).sort(), ['antigravity', 'claude-code', 'codex', 'cursor', 'gemini', 'opencode', 'pi']);
  for (const a of out.agents) assert.deepEqual(a.failed, [], `${a.id}: ${out.lines.join('\n')}`);

  // the stable launcher (used by the hooks and the MCP) and the command in ~/.local/bin
  const shim = shimPath();
  assert.ok(fs.statSync(shim).mode & 0o100);
  assert.equal(execFileSync(path.join(BIN_DIR, 'dev-team-office'), ['--version'], { env: { ...process.env, PATH: '/usr/bin:/bin' } }).toString().trim(), JSON.parse(read(path.join(import.meta.dirname, '..', 'package.json'))).version);

  // Claude Code: the office's hooks next to the user's, the MCP in ~/.claude.json and the skills
  const settings = json(CLAUDE);
  assert.equal(settings.model, 'opus');
  assert.equal(settings.hooks.PreToolUse.length, 2);
  assert.equal(settings.hooks.PreToolUse[0].hooks[0].command, 'echo mío');
  assert.match(settings.hooks.PreToolUse[1].hooks[0].command, /dev-team-office' hook claude-code$/);
  assert.equal(settings.hooks.Stop[0].hooks[0].timeout, 3600);
  const claudeJson = json(P('.claude.json'));
  assert.equal(claudeJson.numStartups, 7);
  assert.deepEqual(claudeJson.mcpServers[MARK], { type: 'stdio', command: shim, args: ['mcp'], env: {} });
  assert.ok(claudeJson.mcpServers.otro);
  assert.ok(fs.existsSync(P('.claude', 'skills', 'dev-team-office', 'SKILL.md')));
  assert.ok(fs.existsSync(P('.claude', 'skills', 'dev-team-office', 'office-event.mjs')));
  assert.ok(fs.existsSync(P('.dev-team-office', 'claude-code', 'hook.mjs')));
  assert.equal(read(`${CLAUDE}.${MARK}.bak`), before.claude, 'con respaldo');

  // Codex: its hook in hooks.json, the MCP table at the end of config.toml (the rest untouched), shared skills
  const toml = read(CODEX_TOML);
  assert.ok(toml.startsWith(before.toml.trimEnd()));
  assert.match(toml, /\[mcp_servers\.dev-team-office\]\ncommand = ".*dev-team-office"\nargs = \["mcp"\]/);
  assert.match(json(CODEX_HOOKS).hooks.PostToolUse[0].hooks[0].command, /hook codex$/);
  assert.ok(fs.existsSync(P('.dev-team-office', 'codex', 'hook.mjs')));
  assert.ok(fs.existsSync(P('.agents', 'skills', 'dev-team-office-config', 'SKILL.md')));
  assert.ok(fs.existsSync(P('.agents', 'skills', 'stay-focused', 'SKILL.md')), 'el skill para no irse por la tangente');
  assert.ok(fs.existsSync(P('.claude', 'skills', 'stay-focused', 'SKILL.md')));

  // OpenCode: the .jsonc with comments is edited as text (the comments stay)
  const oc = read(OPENCODE);
  assert.match(oc, /\/\/ mi config/);
  assert.match(oc, /\/\/ docs/);
  assert.deepEqual(parseJsonc(oc).mcp[MARK], { type: 'local', command: [shim, 'mcp'], enabled: true });
  assert.ok(parseJsonc(oc).mcp.docs);
  assert.ok(fs.existsSync(P('.config', 'opencode', 'plugins', 'dev-team-office.js')));

  // Gemini and Cursor: only the MCP
  assert.equal(json(GEMINI).theme, 'dark');
  assert.deepEqual(json(GEMINI).mcpServers[MARK], { command: shim, args: ['mcp'] });
  assert.deepEqual(json(CURSOR).mcpServers[MARK], { command: shim, args: ['mcp'] });
  // Pi: its extension and the MCP (Pi 1.x's and pi-mcp-adapter read the same file), without touching anything else
  assert.ok(fs.existsSync(P('.pi', 'agent', 'extensions', 'dev-team-office.ts')));
  const piMcp = json(P('.pi', 'agent', 'mcp.json')).mcpServers;
  assert.deepEqual({ ...piMcp[MARK], description: undefined }, { command: shim, args: ['mcp'], description: undefined });
  assert.equal(typeof piMcp[MARK].description, 'string');
  assert.ok(piMcp.engram, 'los servidores que ya tenía Pi se quedan');

  // Antigravity: its hook entry in hooks.json, the MCP in mcp_config.json, and shared skills
  const agyHooks = json(AGY_HOOKS);
  assert.ok(agyHooks['mi-hook']);
  assert.equal(agyHooks[MARK].PreToolUse, undefined);
  assert.match(agyHooks[MARK].PostToolUse[0].hooks[0].command, /hook antigravity$/);
  const agyMcp = json(AGY_MCP).mcpServers;
  assert.ok(agyMcp.otro);
  assert.deepEqual(agyMcp[MARK], { command: shim, args: ['mcp'] });
  assert.ok(fs.existsSync(P('.dev-team-office', 'antigravity', 'hook.mjs')));
});

test('correrlo de nuevo no duplica nada', () => {
  const snap = () => [read(CLAUDE), read(CODEX_TOML), read(CODEX_HOOKS), read(OPENCODE), read(GEMINI), read(CURSOR), read(AGY_HOOKS), read(AGY_MCP), read(P('.claude.json')), read(P('.pi', 'agent', 'mcp.json'))];
  const first = snap();
  setup({ cli: false });
  assert.deepEqual(snap(), first);
});

test('después de setup no falta ninguno', () => {
  assert.deepEqual(unconnected(), []);
  // an install from before a new hook (PermissionRequest): the office says so, and setup adds it without touching yours
  const old = read(CLAUDE);
  const { PermissionRequest, ...rest } = json(CLAUDE).hooks;
  assert.match(PermissionRequest[0].hooks[0].command, /hook claude-code$/);
  write(CLAUDE, JSON.stringify({ ...json(CLAUDE), hooks: rest }));
  assert.deepEqual(unconnected().map((a) => a.id), ['claude-code']);
  write(CLAUDE, old);
});

test('el hook del lanzador nunca rompe al agente: sin oficina sale con 0 y en silencio', () => {
  const r = execFileSync(shimPath(), ['hook', 'codex'], { input: JSON.stringify({ session_id: 's', hook_event_name: 'Stop', cwd: HOME }), env: { ...process.env, DEV_TEAM_OFFICE_URL: 'http://127.0.0.1:9', PATH: '/usr/bin:/bin' } });
  assert.equal(r.toString(), '');
  const agy = execFileSync(shimPath(), ['hook', 'antigravity'], { input: JSON.stringify({ conversationId: 's', hookEventName: 'Stop', cwd: HOME }), env: { ...process.env, DEV_TEAM_OFFICE_URL: 'http://127.0.0.1:9', PATH: '/usr/bin:/bin' } });
  assert.equal(agy.toString().trim(), '{}');
});

test('doctor revisa cada parte y uninstall deja todo como estaba (los datos se quedan)', async () => {
  const d = await doctor({ base: 'http://127.0.0.1:9' });
  const agentLines = d.checks.filter((c) => /Antigravity|Claude Code|Codex|OpenCode|Gemini|Cursor|Pi:/.test(c.text));
  assert.equal(agentLines.length, 7);
  assert.ok(agentLines.every((c) => c.ok), JSON.stringify(agentLines));
  assert.ok(d.checks.find((c) => /no está corriendo/.test(c.text)).optional, 'la oficina apagada no es una falla');

  write(P('.dev-team-office', 'office.db'), 'datos');
  const out = uninstall({ cli: false });
  assert.ok(out.lines.length > 5);
  assert.deepEqual(json(CLAUDE), JSON.parse(before.claude));
  assert.deepEqual(json(P('.claude.json')), JSON.parse(before.claudeJson));
  assert.equal(read(CODEX_TOML).trim(), before.toml.trim());
  assert.equal(fs.existsSync(CODEX_HOOKS) ? json(CODEX_HOOKS).hooks : undefined, undefined);
  assert.equal(read(OPENCODE), before.opencode);
  assert.equal(json(GEMINI).theme, 'dark');
  assert.deepEqual(json(GEMINI).mcpServers, {});
  assert.deepEqual(json(AGY_HOOKS), JSON.parse(before.agyHooks));
  assert.deepEqual(json(AGY_MCP), JSON.parse(before.agyMcp));
  assert.deepEqual(json(P('.pi', 'agent', 'mcp.json')), JSON.parse(before.piMcp));
  for (const f of [shimPath(), path.join(BIN_DIR, 'dev-team-office'), P('.agents', 'skills', 'dev-team-office'), P('.claude', 'skills', 'dev-team-office'), P('.pi', 'agent', 'extensions', 'dev-team-office.ts'), P('.dev-team-office', 'antigravity', 'hook.mjs')]) assert.equal(fs.existsSync(f), false, f);
  assert.ok(fs.existsSync(P('.dev-team-office', 'office.db')), 'la base no se borra sin --purge');
});

test('un JSON roto no se pisa: se avisa y lo demás sigue; con el plugin de Claude Code no se duplica', () => {
  write(GEMINI, '{ esto no es json');
  write(P('.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'dev-team-office@dev-office': [{ scope: 'user' }] } }));
  const out = setup({ cli: false });
  const by = Object.fromEntries(out.agents.map((a) => [a.id, a]));
  assert.deepEqual(by.gemini.failed, ['mcp']);
  assert.equal(read(GEMINI), '{ esto no es json');
  assert.ok(out.lines.some((l) => /no es un JSON válido/.test(l)));
  assert.equal(by['claude-code'].plugin, true);
  assert.equal(JSON.stringify(json(CLAUDE).hooks).includes('dev-team-office'), false, 'el plugin ya trae los hooks');
  assert.equal(unconnected().some((a) => a.id === 'claude-code'), false, 'con el plugin, Claude Code está conectado');
  assert.deepEqual(by.codex.failed, []);
  uninstall({ cli: false });
});

test('con el plugin de Claude Code, setup (y cada update) lo actualiza desde su marketplace, y quita las copias sueltas de sus skills', () => {
  write(P('.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'dev-team-office@dev-office': [{ scope: 'user' }] } }));
  // a copy left by an earlier setup without the plugin (another version of the same skills), and one of the user's
  write(P('.claude', 'skills', 'dev-team-office', 'SKILL.md'), 'vieja');
  write(P('.claude', 'skills', 'mia', 'SKILL.md'), 'mía');
  write(P('nada', 'claude'), '#!/bin/sh\n');
  fs.chmodSync(P('nada', 'claude'), 0o755);
  try {
    const calls = [];
    let out = setup({ only: ['claude-code'], cli: true, run: (bin, argv) => { calls.push(argv); return ''; } });
    assert.deepEqual(calls, [['plugin', 'marketplace', 'update', 'dev-office'], ['plugin', 'update', 'dev-team-office@dev-office', '--scope', 'user']]);
    assert.ok(out.lines.some((l) => /plugin actualizado/.test(l)), out.lines.join('\n'));
    assert.equal(fs.existsSync(P('.claude', 'skills', 'dev-team-office')), false);
    assert.ok(fs.existsSync(P('.claude', 'skills', 'mia', 'SKILL.md')));

    // without an answer from Claude Code's CLI: it says how
    out = setup({ only: ['claude-code'], cli: true, run: () => { throw new Error('sin red'); } });
    assert.ok(out.lines.some((l) => l.includes('claude plugin marketplace update dev-office && claude plugin update dev-team-office@dev-office')), out.lines.join('\n'));
  } finally {
    fs.rmSync(P('nada'), { recursive: true, force: true });
    fs.rmSync(P('.claude', 'plugins'), { recursive: true, force: true });
    fs.rmSync(P('.claude', 'skills', 'mia'), { recursive: true, force: true });
  }
});

test('doctor avisa de skills de otra versión, y setup las deja al día', async () => {
  setup({ cli: false });
  const mark = P('.agents', 'skills', 'stay-focused', '.dev-team-office.json');
  write(mark, JSON.stringify({ skill: 'stay-focused', version: '0.0.1' }));
  write(P('.agents', 'skills', 'stay-focused', 'sobra.txt'), 'de la versión vieja');
  let d = await doctor({ base: 'http://127.0.0.1:9' });
  assert.equal(d.checks.find((c) => /^Pi/.test(c.text) || c.text.includes('Pi:')).ok, false);
  setup({ cli: false });
  assert.equal(fs.existsSync(P('.agents', 'skills', 'stay-focused', 'sobra.txt')), false);
  d = await doctor({ base: 'http://127.0.0.1:9' });
  assert.ok(d.checks.filter((c) => /Antigravity|Claude Code|Codex|OpenCode|Pi:/.test(c.text)).every((c) => c.ok));
  uninstall({ cli: false });
});

test('el PATH de las terminales nuevas: una vez en el perfil de su shell, y uninstall lo quita sin tocar lo demás', () => {
  const dir = path.join(HOME, '.local', 'bin');
  assert.equal(shellProfile('/bin/zsh', 'darwin').file, path.join(process.env.ZDOTDIR || HOME, '.zshrc'));
  assert.equal(shellProfile('/bin/bash', 'darwin').file, P('.bash_profile'), 'Terminal.app abre shells de login');
  assert.equal(shellProfile('/usr/bin/bash', 'linux').file, P('.bashrc'));
  assert.equal(shellProfile('/bin/sh', 'linux').file, P('.profile'));
  const zsh = shellProfile('/bin/zsh', 'darwin');
  write(zsh.file, '# mío\nalias ll="ls -l"\n');
  addPathToProfile(dir, { profile: zsh });
  addPathToProfile(dir, { profile: zsh }); // twice is once
  const text = read(zsh.file);
  assert.equal(text.split(PROFILE_MARK).length - 1, 1);
  assert.match(text, /export PATH="\$HOME\/\.local\/bin:\$PATH"\n$/);
  assert.ok(profileHasPath(dir, zsh));
  assert.deepEqual(removePathFromProfiles(), [zsh.file]);
  assert.equal(read(zsh.file), '# mío\nalias ll="ls -l"\n', 'lo del usuario queda igual');
  // the user's own line already puts it there: nothing to add
  const bash = shellProfile('/bin/bash', 'linux');
  write(bash.file, 'export PATH="$HOME/.local/bin:$PATH"\n');
  assert.ok(profileHasPath(dir, bash));
  fs.rmSync(zsh.file);
  fs.rmSync(bash.file);
});

test('`setup` termina diciendo cómo abrir la oficina: en una terminal nueva si agregó el PATH, o con la ruta completa', () => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-setup-path-')));
  const cli = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'bin', 'dev-team-office.js');
  // Use an empty dir under the temp HOME instead of path.dirname(process.execPath): the node bin may contain a global `dev-team-office` from npm that would mask isolation.
  const env = (yes) => ({ HOME: home, PATH: path.join(home, 'empty-bin'), SHELL: '/bin/zsh', DEV_TEAM_OFFICE_LANG: 'en', DEV_TEAM_OFFICE_SETUP_CLI: '0', DEV_TEAM_OFFICE_MODIFY_PATH: yes ? '1' : '0' });
  try {
    const no = execFileSync(process.execPath, [cli, 'setup'], { env: env(false), encoding: 'utf8' });
    assert.match(no, /Open the office with: ~\/\.local\/bin\/dev-team-office .*add ~\/\.local\/bin to your PATH/);
    assert.ok(!fs.existsSync(path.join(home, '.zshrc')), 'sin permiso no toca el perfil');
    const yes = execFileSync(process.execPath, [cli, 'setup'], { env: env(true), encoding: 'utf8' });
    assert.match(yes, /new terminals will find `dev-team-office`/);
    assert.match(yes, /Open a new terminal and run: dev-team-office .*right now, in this one: ~\/\.local\/bin\/dev-team-office/);
    assert.match(fs.readFileSync(path.join(home, '.zshrc'), 'utf8'), /\.local\/bin/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
