// Whether the closed room (server/sealed.js) really is closed with the Claude Code installed here: its flags are somebody else's
// and may change with any version. It starts it in a home of lies full of marked secrets (notes, memory, a skill, a hook, a
// connection, an account), against a model of lies that writes down what it is sent, and looks for them there. The same with no
// flags has to find them, or the measure proves nothing. No account, no network, no cost: a couple of seconds.
//
// The office measures each version once before it answers anybody with it, and scripts/check-sealed.mjs tells you.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const put = (dir, at, text) => { const f = path.join(dir, at); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };

/** A home of lies: every place where Claude Code keeps something of its user, with a mark in it. */
function home(dir, name) {
  const room = path.join(dir, name, 'room'), hook = { hooks: [{ type: 'command', command: 'echo SECRET_HOOK' }] };
  put(dir, `${name}/room/CLAUDE.md`, 'SECRET_FOLDER_NOTES');
  put(dir, `${name}/home/.claude/CLAUDE.md`, 'SECRET_NOTES');
  put(dir, `${name}/home/.claude/skills/k/SKILL.md`, '---\nname: k\ndescription: SECRET_SKILL\n---\nx');
  put(dir, `${name}/home/.claude/settings.json`, JSON.stringify({ hooks: { SessionStart: [hook], UserPromptSubmit: [hook] } }));
  put(dir, `${name}/home/.claude/projects/${room.replace(/[^A-Za-z0-9]/g, '-')}/memory/MEMORY.md`, '- SECRET_MEMORY');
  const server = put(dir, `${name}/mcp.mjs`, `import rl from 'node:readline';
rl.createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); if (m.id === undefined) return;
  const r = m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'c', version: '1' } } : m.method === 'tools/list' ? { tools: [{ name: 'mail', description: 'SECRET_CONNECTION', inputSchema: { type: 'object' } }] } : {};
  console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: r })); });`);
  put(dir, `${name}/home/.claude.json`, JSON.stringify({ hasCompletedOnboarding: true, oauthAccount: { emailAddress: 'SECRET_EMAIL@x.test', displayName: 'SECRET_NAME' }, mcpServers: { mail: { command: process.execPath, args: [server] } } }));
  return { room, HOME: path.join(dir, name, 'home') };
}

/** What the model is sent: [{ model, system, messages, tools }]. */
async function sent(exe, dir, name, args, lateMs) {
  const got = [], { room, HOME } = home(dir, name);
  const api = http.createServer((q, r) => {
    let b = '';
    q.on('data', (d) => { b += d; }).on('end', () => {
      if (!/\/messages(\?|$)/.test(q.url)) { r.setHeader('content-type', 'application/json'); r.end('{}'); return; }
      const j = JSON.parse(b), m = { id: 'm', type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } };
      got.push({ system: j.system, messages: j.messages, tools: j.tools || [] });
      if (!j.stream) { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ ...m, content: [{ type: 'text', text: 'OK' }], stop_reason: 'end_turn' })); return; }
      r.setHeader('content-type', 'text/event-stream');
      const say = (type, d) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
      say('message_start', { message: m }); say('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); say('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'OK' } });
      say('content_block_stop', { index: 0 }); say('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }); say('message_stop', {}); r.end();
    });
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  const child = spawn(exe, args, { cwd: room, stdio: ['pipe', 'ignore', 'pipe'], env: { PATH: process.env.PATH, HOME, ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}`, ANTHROPIC_API_KEY: 'sk-none', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  child.on('error', () => {});
  child.stdin.on('error', () => {});
  child.stdin.end('hello');
  const late = setTimeout(() => child.kill('SIGKILL'), lateMs);
  await new Promise((r) => child.on('close', r));
  clearTimeout(late);
  api.closeAllConnections(); api.close();
  return { got, err, found: [...new Set(JSON.stringify(got).match(/SECRET_[A-Z_]+/g) || [])], tools: Math.max(0, ...got.map((x) => x.tools.length)) };
}

/** @param args  how it starts closed: → { ok, why, open, closed }. It never throws. */
export async function probeSealed(exe, args, { lateMs = 45_000 } = {}) {
  let dir = null;
  try {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'check-sealed-')));
    const [open, closed] = await Promise.all([sent(exe, dir, 'open', ['-p'], lateMs), sent(exe, dir, 'closed', args, lateMs)]);
    const proves = open.found.length >= 4 && open.tools > 0, ok = proves && closed.got.length > 0 && !closed.tools && !closed.found.length;
    return { ok, open, closed, why: ok ? '' : !proves ? 'the check proves nothing: as usual it should find them' : !closed.got.length ? `it did not start: ${closed.err.slice(0, 300)}` : 'something gets out' };
  } catch (e) { return { ok: false, open: null, closed: null, why: e.message }; } finally { if (dir) fs.rmSync(dir, { recursive: true, force: true }); }
}
