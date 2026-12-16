// The MCP connections an agent already has, read from its own configuration (read-only, names only): what a plugin's
// persona can use through her agent (server/plugins.js). The office never writes here, and never reads a value out:
// no URL, command, header or key leaves this file, only each server's name and where it was found.
//
//   claude-code  <folder>/.mcp.json, ~/.claude.json (its mcpServers, the folder's project entry, and the connectors
//                of your Claude account: "claude.ai Buffer" → claude_ai_Buffer)
//   opencode     <folder>/opencode.json(c), ~/.config/opencode/opencode.json(c) (`mcp`)
//   pi           <folder>/.pi/mcp.json, ~/.pi/agent/mcp.json (`mcpServers`)
//   codex        <folder>/.codex/config.toml, ~/.codex/config.toml ([mcp_servers.<name>])
//   antigravity  ~/.gemini/config/mcp_config.json (`mcpServers`, each with `disabled`)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { realDir } from './paths.js';

const MAX_FILE = 4 * 1024 * 1024;
const NAME = /^[A-Za-z0-9_.-]{1,80}$/;

/** A file's text, or null (missing, too big or unreadable). */
function text(file) {
  try {
    const st = fs.statSync(file, { throwIfNoEntry: false });
    return st?.isFile() && st.size <= MAX_FILE ? fs.readFileSync(file, 'utf8') : null;
  } catch { return null; }
}

/** JSON with comments and trailing commas (OpenCode's .jsonc), or null. */
export function parseJsonc(src) {
  if (src == null) return null;
  let out = '', i = 0, str = false;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (str) { out += c; if (c === '\\') { out += n ?? ''; i += 2; continue; } if (c === '"') str = false; i++; continue; }
    if (c === '"') { str = true; out += c; i++; continue; }
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    out += c; i++;
  }
  try { return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1')); } catch { return null; }
}

const json = (file) => parseJsonc(text(file));
const keys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o) : []);
/** A connector of your Claude account as Claude Code names its server: "claude.ai Buffer" → claude_ai_Buffer. */
export const accountServer = (label) => String(label).replace(/^claude\.ai\s+/i, 'claude_ai ').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');

/**
 * The MCP servers an agent has: [{ name, from: 'project' | 'user' | 'account', disabled? }], each name once (the
 * closest one wins: the folder's, then yours, then your account's). `home` is whose configuration it reads (the
 * tests give a temporary one).
 */
export function agentConnections(agent, { home = os.homedir() } = {}) {
  const dir = agent?.path ? String(agent.path) : null;
  const out = new Map();
  const add = (name, from, extra = {}) => { if (NAME.test(name) && !out.has(name)) out.set(name, { name, from, ...extra }); };
  const at = (...p) => path.join(...p);
  switch (agent?.harness) {
    case 'claude-code': {
      if (dir) for (const k of keys(json(at(dir, '.mcp.json'))?.mcpServers)) add(k, 'project');
      const cfg = json(at(home, '.claude.json')) || {};
      if (dir) {
        const real = realDir(dir) || dir;
        const projects = cfg.projects && typeof cfg.projects === 'object' ? cfg.projects : {};
        for (const [p, v] of Object.entries(projects)) if (p === dir || p === real) for (const k of keys(v?.mcpServers)) add(k, 'project');
      }
      for (const k of keys(cfg.mcpServers)) add(k, 'user');
      for (const label of Array.isArray(cfg.claudeAiMcpEverConnected) ? cfg.claudeAiMcpEverConnected : []) add(accountServer(label), 'account', { label: String(label).slice(0, 80) });
      break;
    }
    case 'opencode': {
      const read = (base) => json(at(base, 'opencode.json')) || json(at(base, 'opencode.jsonc'));
      const servers = (cfg, from) => { for (const [k, v] of Object.entries(cfg?.mcp && typeof cfg.mcp === 'object' ? cfg.mcp : {})) add(k, from, v?.enabled === false ? { disabled: true } : {}); };
      if (dir) servers(read(dir), 'project');
      servers(read(at(home, '.config', 'opencode')), 'user');
      break;
    }
    case 'pi': {
      if (dir) for (const k of keys(json(at(dir, '.pi', 'mcp.json'))?.mcpServers)) add(k, 'project');
      for (const k of keys(json(at(home, '.pi', 'agent', 'mcp.json'))?.mcpServers)) add(k, 'user');
      break;
    }
    case 'codex': {
      const toml = (file, from) => { for (const m of String(text(file) || '').matchAll(/^\s*\[mcp_servers\.("?)([A-Za-z0-9_.-]+)\1\]\s*$/gm)) add(m[2], from); };
      if (dir) toml(at(dir, '.codex', 'config.toml'), 'project');
      toml(at(home, '.codex', 'config.toml'), 'user');
      break;
    }
    case 'antigravity': {
      const cfg = json(at(home, '.gemini', 'config', 'mcp_config.json'));
      for (const [k, v] of Object.entries(cfg?.mcpServers && typeof cfg.mcpServers === 'object' ? cfg.mcpServers : {})) add(k, 'user', v?.disabled === true ? { disabled: true } : {});
      break;
    }
    default: break;
  }
  return [...out.values()];
}
