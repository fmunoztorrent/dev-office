// The MCP connections an agent already has (server/connections.js): read from its own configuration in a temporary
// HOME, names only (never a URL, a command or a key), and over GET /v1/agents/<id>/mcp.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agentConnections, parseJsonc, accountServer } from '../server/connections.js';
import { startServer } from '../server/server.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dto-conns-'));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

test('cada agente, sus conexiones: las de su carpeta, las tuyas y las de tu cuenta de Claude, sólo por su nombre', () => {
  const home = tmp();
  const dir = tmp();
  write(path.join(dir, '.mcp.json'), JSON.stringify({ mcpServers: { postgres: { command: 'npx', env: { PGPASSWORD: 'secreto' } } } }));
  write(path.join(home, '.claude.json'), JSON.stringify({
    mcpServers: { context7: { url: 'https://x' }, postgres: { command: 'otro' } },
    projects: { [dir]: { mcpServers: { linear: { url: 'https://y' } } } },
    claudeAiMcpEverConnected: ['claude.ai Buffer', 'claude.ai Google Calendar'],
  }));
  const claude = agentConnections({ harness: 'claude-code', path: dir }, { home });
  assert.deepEqual(claude.map((c) => `${c.name}:${c.from}`), ['postgres:project', 'linear:project', 'context7:user', 'claude_ai_Buffer:account', 'claude_ai_Google_Calendar:account']);
  assert.doesNotMatch(JSON.stringify(claude), /secreto|npx|https/, 'nunca un valor');

  // OpenCode: opencode.jsonc with comments, and a disabled one
  write(path.join(home, '.config/opencode/opencode.jsonc'), '{\n  // mine\n  "mcp": { "buffer": { "type": "remote", "url": "https://z", }, "viejo": { "enabled": false } },\n}');
  assert.deepEqual(agentConnections({ harness: 'opencode', path: dir }, { home }), [{ name: 'buffer', from: 'user' }, { name: 'viejo', from: 'user', disabled: true }]);
  // Pi and Codex
  write(path.join(home, '.pi/agent/mcp.json'), JSON.stringify({ mcpServers: { buffer: {} } }));
  write(path.join(dir, '.codex/config.toml'), '[mcp_servers.github]\ncommand = "gh"\n\n[mcp_servers."notion"]\nurl = "x"\n');
  assert.deepEqual(agentConnections({ harness: 'pi', path: dir }, { home }).map((c) => c.name), ['buffer']);
  assert.deepEqual(agentConnections({ harness: 'codex', path: dir }, { home }).map((c) => c.name), ['github', 'notion']);
  // nothing there, a broken file, an unknown harness
  write(path.join(dir, '.pi/mcp.json'), '{ roto');
  assert.deepEqual(agentConnections({ harness: 'pi', path: tmp() }, { home: tmp() }), []);
  assert.deepEqual(agentConnections({ harness: 'gemini', path: dir }, { home }), []);
  assert.equal(parseJsonc('{ "a": "// no es comentario", /* sí */ "b": [1,], }').a, '// no es comentario');
  assert.equal(accountServer('claude.ai Buffer'), 'claude_ai_Buffer');
});

test('por la API: GET /v1/agents/<id>/mcp', async () => {
  const home = tmp();
  const dir = tmp();
  write(path.join(dir, 'opencode.json'), JSON.stringify({ mcp: { buffer: { type: 'remote', url: 'https://z' } } }));
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, connections: { home } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    assert.equal((await call('POST', '/v1/agents', { path: dir, harness: 'opencode', bin: path.join(dir, 'no-existe') })).status, 201);
    const id = (await call('GET', '/v1/agents')).body.agents.find((a) => a.path === dir).id;
    const r = await call('GET', `/v1/agents/${id}/mcp`);
    assert.deepEqual([r.status, r.body.harness, r.body.servers], [200, 'opencode', [{ name: 'buffer', from: 'project' }]]);
    assert.equal((await call('GET', '/v1/agents/nadie/mcp')).status, 404);
  } finally { await s.close(); }
});

test('Antigravity: sus conexiones, cómo la lanza la oficina (en segundo plano, con sus permisos) y su tabla', async () => {
  const { agentCommand, antigravityAllows, ANTIGRAVITY_ALLOW_FILE, harnessId } = await import('../integrations/common/devteam.mjs');
  const { agyAllows } = await import('../public/tool-kit.js');
  const { openStore } = await import('../server/store.js');
  const home = tmp();
  const dir = tmp();
  write(path.join(home, '.gemini/config/mcp_config.json'), JSON.stringify({ mcpServers: { buffer: { serverUrl: 'https://x', disabled: false }, viejo: { disabled: true } } }));
  assert.deepEqual(agentConnections({ harness: 'antigravity', path: dir }, { home }), [{ name: 'buffer', from: 'user' }, { name: 'viejo', from: 'user', disabled: true }]);

  // her tools' permissions in agy's words, in her folder; the office gives them when it launches her
  assert.deepEqual(agyAllows({ via: 'mcp', name: 'buffer', server: 'buffer', tool: 'list_channels, create_post' }).slice(0, 2), ['mcp(buffer/list_channels)', 'mcp(buffer/create_post)']);
  assert.ok(agyAllows({ via: 'cli', name: 'img', command: 'agy -p "x"' }).includes('command(agy)'));
  write(path.join(dir, ANTIGRAVITY_ALLOW_FILE), JSON.stringify({ allow: ['mcp(buffer/create_post)', 'rm -rf /', 'command(agy)'] }));
  const allow = JSON.parse(antigravityAllows(dir)[1]).permissions.allow;
  assert.ok(allow.includes('mcp(dev-team-office/deliver_work)'));
  assert.ok(allow.includes('mcp(buffer/create_post)') && allow.includes('command(agy)'));
  assert.ok(!allow.includes('rm -rf /'), 'sólo reglas de agy');
  const bin = path.join(dir, 'agy');
  write(bin, '#!/bin/sh\n');
  fs.chmodSync(bin, 0o755);
  const cmd = agentCommand('agy', { text: 'el encargo', cwd: dir }, { bin });
  assert.equal(harnessId('agy'), 'antigravity');
  assert.deepEqual(cmd.argv.slice(0, 5), ['-p', 'el encargo', '--mode', 'accept-edits', '--settings']);

  // the table takes it (migration 24 rebuilt the CHECK, keeping every agent)
  const store = openStore(':memory:');
  try {
    const a = store.createAgent({ path: dir, harness: 'antigravity', bin }).agent;
    assert.equal(a.harness, 'antigravity');
  } finally { store.close(); }
});
