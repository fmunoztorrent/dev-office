// The departments' tools in their folders (public/tools.js says what a tool is). For each department that
// is not software, and each of its agents:
//   - TOOLS.md: how to use each of its tools (the file its skills read), rewritten on every change while it
//     keeps the office's mark (one without it is yours and stays);
//   - the MCP server of each tool that is one, in the folder's MCP config (as the archive's connectors);
//   - Claude Code: the permissions those tools need in `-p` (nobody approves a prompt there), in the
//     folder's .claude/settings.json: the tool's command, curl and base64 for a REST one, its MCP server.
// The office still runs nothing: the department's agent uses the tools.

import fs from 'node:fs';
import path from 'node:path';
import { toolsOf, toolsFile, toolConnector, TOOLS_MARK, CAPABILITIES } from '../public/tools.js';
import { installConnector } from './archive.js';

// the commands a skill itself uses around a tool: making the images' folder and checking the file
const BASE_ALLOW = ['Bash(mkdir:*)', 'Bash(file:*)', 'Bash(ls:*)'];

/** The Claude Code permissions a department's tools need. */
export function toolAllows(tools) {
  const out = new Set();
  for (const tool of Object.values(tools || {})) {
    if (!tool) continue;
    if (tool.via === 'cli') {
      // every program of the command (a chain like `yt-dlp … && whisper …` needs each one)
      for (const part of tool.command.split(/&&|\|\||[;|]/)) {
        const exe = part.trim().split(/\s+/)[0];
        if (exe && /^[\w./~-]+$/.test(exe)) out.add(`Bash(${exe}:*)`);
      }
    } else if (tool.via === 'http') ['Bash(curl:*)', 'Bash(base64:*)', 'Bash(jq:*)'].forEach((x) => out.add(x));
    else out.add(`mcp__${tool.name}`);
  }
  if (out.size) BASE_ALLOW.forEach((x) => out.add(x));
  return [...out];
}

function writeIfOurs(file, text) {
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (cur === text) return 'same';
  if (cur !== null && !cur.startsWith(TOOLS_MARK)) return 'yours';
  fs.writeFileSync(file, text);
  return cur === null ? 'created' : 'updated';
}

/** Adds permissions to a folder's .claude/settings.json (never removes one, never breaks a file it cannot read). */
function allowIn(dir, allow) {
  if (!allow.length) return 'none';
  const file = path.join(dir, '.claude', 'settings.json');
  let data = {};
  if (fs.existsSync(file)) {
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return 'invalid'; }
  }
  const have = new Set(data.permissions?.allow || []);
  const missing = allow.filter((x) => !have.has(x));
  if (!missing.length) return 'same';
  data.permissions = { ...(data.permissions || {}), allow: [...have, ...missing] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return 'updated';
}

/**
 * Writes the tools in the folders of the departments that use them (all of them, or `office`'s).
 * Returns [{ office, agent, file, action, connectors: [{ name, ok, action | reason }], allow }].
 */
export function applyTools({ store, office = null }) {
  const tools = toolsOf(store.getPrefs());
  const out = [];
  const kinds = new Set(Object.values(CAPABILITIES).flatMap((c) => c.kinds));
  for (const o of store.listOffices()) {
    if (office && o.id !== (office.id || office)) continue;
    if (!kinds.has(o.kind)) continue;
    const mine = Object.fromEntries(Object.entries(tools).filter(([cap]) => CAPABILITIES[cap].kinds.includes(o.kind)));
    const text = toolsFile(o.kind, mine, { ask: store.getPrefs().spend?.ask !== false });
    for (const a of store.listAgents().filter((x) => x.office === o.id)) {
      if (!a.path || !fs.existsSync(a.path)) continue;
      const file = path.join(a.path, 'TOOLS.md');
      const row = { office: o.id, agent: a.id, file, action: writeIfOurs(file, text), connectors: [], allow: 'none' };
      for (const tool of Object.values(mine)) {
        const c = toolConnector(tool);
        if (!c) continue;
        const r = installConnector(c, { dir: a.path, harness: a.harness });
        row.connectors.push({ name: c.name, ok: r.ok, ...(r.ok ? { action: r.action } : { reason: r.reason }) });
      }
      if (a.harness === 'claude-code') row.allow = allowIn(a.path, toolAllows(mine));
      out.push(row);
    }
  }
  return out;
}
