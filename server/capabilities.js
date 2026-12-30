// What your agents can already do, so a character is made with it instead of with code: the connections (MCP) and the
// skills each installed agent has of its own, those of your account and your plugins included. Only their names: no
// address, key or text of a skill is read out of here. The office keeps nothing and installs nothing: it looks again.
//
//   mcp:<name>     a connection, as the agent names its server (claude_ai_Gmail)
//   skill:<name>   a skill of yours, or of one of its plugins (plugin:skill)

import os from 'node:os';
import path from 'node:path';
import { agentConnections } from './connections.js';
import { pluginSkillDirs, skillsIn } from './experts.js';
import { useName, USE } from '../character-sdk/index.js';

const MOST = 120; // of each agent
const FRESH = 30_000;
const SKILLS = { 'claude-code': [['.claude', 'skills']], pi: [['.pi', 'agent', 'skills'], ['.agents', 'skills']], opencode: [['.config', 'opencode', 'skills'], ['.config', 'opencode', 'skill'], ['.agents', 'skills']], codex: [['.codex', 'skills'], ['.agents', 'skills']] };
const OFFICE = /^(plugin_)?dev-team-office/; // its own MCP is not something they bring

/** What an agent has, wherever it works: [{ id, kind: 'mcp' | 'skill', name }]. */
export function usesOf(harness, { home = os.homedir() } = {}) {
  const ids = [
    ...agentConnections({ harness }, { home }).filter((x) => !x.disabled && !OFFICE.test(x.name)).map((x) => `mcp:${x.name}`),
    ...(SKILLS[harness] || []).flatMap((at) => skillsIn(path.join(home, ...at))).map((n) => `skill:${n}`),
    ...(harness === 'claude-code' ? pluginSkillDirs(home).flatMap(({ dir, plugin }) => skillsIn(dir).map((n) => `skill:${plugin}:${n}`)) : []),
  ];
  return [...new Set(ids)].filter((id) => USE.test(id)).slice(0, MOST).map((id) => ({ id, kind: id.split(':')[0], name: useName(id) }));
}

/** The permission rules an agent the office launches needs for what you allowed a character to use. */
export function rulesFor(harness, uses = []) {
  const servers = uses.filter((u) => u.startsWith('mcp:')).map((u) => u.slice(4));
  return harness === 'claude-code' ? servers.map((s) => `mcp__${s.replace(/[^\w-]/g, '_')}`) : harness === 'antigravity' ? servers.map((s) => `mcp(${s}/*)`) : [];
}

/** @param installed  () => the agents this computer has */
export function createCapabilities({ installed, home, now = Date.now, look = usesOf }) {
  const seen = new Map();
  const of = (agent) => {
    const had = seen.get(agent);
    if (had && now() - had.at < FRESH) return had.uses;
    let uses = [];
    try { uses = look(agent, { home }); } catch { /* a configuration that cannot be read: nothing is known of it */ }
    seen.set(agent, { at: now(), uses });
    return uses;
  };
  return {
    list: () => installed().map((agent) => ({ agent, uses: of(agent) })),
    /** Whether an agent has all of these. */
    has: (agent, uses = []) => { if (!uses.length) return true; const ids = of(agent).map((x) => x.id); return uses.every((u) => ids.includes(u)); },
  };
}
