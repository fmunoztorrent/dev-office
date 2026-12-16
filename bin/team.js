// `dev-team-office team install <team> --agent <cli> [--project <path>]`: installs a *team pack* (a
// team's agents) into a harness's agents folder. The repo root is derived from this file, not from
// process.cwd(), so it works from any directory.
//
// A team pack lives in teams/<team>/: team.json (descriptor: name, description, roles) and
// agents/*.md (one agent per role, in Pi's format: frontmatter with name, role, description,
// thinking, tools + the system prompt). Each harness's renderer translates it to its format:
//   - Pi: as is;
//   - Claude Code: .claude/agents/<name>.md with its tools (Read, Grep, Glob…) and `effort`;
//   - OpenCode: .opencode/agents/<name>.md with `mode: subagent` and `permission` (the read-only part);
//   - Codex: .codex/agents/<name>.toml with `developer_instructions` and the role in a comment.
// All of them keep the `role:` the office reads to know which character each subagent is.
//
// The pack's skills (teams/<team>/skills/<name>/SKILL.md, named in team.json as each role's `skill`)
// are the same team for one agent: the planning, the backend's, the frontend's and QA's work, and the
// visiting specialists'. They keep the whole task in that agent's context; the office shows each
// character when its kind of work is being done (and when its skill is used: TEAM_SKILLS).
//
// provisionTeam() is what `join` uses: it leaves in the project the office team's SKILLS for the
// roles that the agent's own subagents do not cover (all of them, if it brings none). It no longer
// installs the role subagents (splitting a task by role costs context and tokens); `team install`
// still does it on request, and `team remove` takes away the ones the office left.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HARNESSES, harnessId, parseAgentFile, detectHarness, VISITOR_ROLES, normRole, SKILL_DIRS } from '../integrations/common/devteam.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEAMS = path.join(ROOT, 'teams');
/** The team the office gives an agent that does not bring its own. */
export const DEFAULT_PACK = 'example';

// Pi's tools → Claude Code's
const CLAUDE_TOOLS = { read: 'Read', write: 'Write', edit: 'Edit', bash: 'Bash', grep: 'Grep', find: 'Glob', ls: 'Glob' };
const EFFORTS = ['low', 'medium', 'high', 'xhigh'];
// YAML: a double-quoted string (JSON is one); so a `:` in the description does not break the frontmatter
const yamlStr = (s) => JSON.stringify(String(s ?? ''));
const tomlStr = (s) => JSON.stringify(String(s ?? ''));
// multi-line TOML: literal ('''…''', no escapes) unless the text contains '''
const tomlBlock = (s) => (s.includes("'''") ? `"""\n${s.replace(/\\/g, '\\\\').replace(/"""/g, '\\"\\"\\"')}\n"""` : `'''\n${s}\n'''`);

const frontmatter = (fields) => `---\n${fields.filter(Boolean).join('\n')}\n---\n`;

/**
 * A renderer receives the pack's agent already parsed (`parseAgentFile`, with its `meta`) and its text,
 * and returns { file, text }: the file name in the harness's folder and its content.
 */
export const RENDERERS = {
  pi: ({ file, content }) => ({ file, text: content }),

  'claude-code': ({ agent }) => {
    const tools = agent.tools ? [...new Set(agent.tools.map((x) => CLAUDE_TOOLS[String(x).toLowerCase()]).filter(Boolean))] : null;
    const effort = EFFORTS.includes(agent.meta?.thinking) ? agent.meta.thinking : null;
    return {
      file: `${agent.name}.md`,
      text: `${frontmatter([
        `name: ${agent.name}`,
        `description: ${yamlStr(agent.description)}`,
        agent.role && `role: ${agent.role}`,
        tools?.length && `tools: ${tools.join(', ')}`,
        agent.model && `model: ${agent.model}`,
        effort && `effort: ${effort}`,
      ])}\n${agent.prompt}\n`,
    };
  },

  opencode: ({ agent }) => {
    const has = (t) => !agent.tools || agent.tools.map((x) => String(x).toLowerCase()).includes(t);
    const deny = [!has('write') && !has('edit') && '  edit: deny', !has('bash') && '  bash: deny'].filter(Boolean);
    return {
      // in OpenCode the agent's name is the file's name
      file: `${agent.name}.md`,
      text: `${frontmatter([
        `description: ${yamlStr(agent.description)}`,
        'mode: subagent',
        agent.role && `role: ${agent.role}`,
        agent.model?.includes('/') && `model: ${agent.model}`,
        deny.length && `permission:\n${deny.join('\n')}`,
      ])}\n${agent.prompt}\n`,
    };
  },

  codex: ({ agent }) => {
    const effort = EFFORTS.includes(agent.meta?.thinking) ? agent.meta.thinking : null;
    return {
      file: `${agent.name}.toml`,
      text: [
        // the role goes as a comment: Codex does not know it and the office reads it anyway (parseAgentToml)
        agent.role && `# dev-team-office role: ${agent.role}`,
        `name = ${tomlStr(agent.name)}`,
        `description = ${tomlStr(agent.description)}`,
        agent.model && `model = ${tomlStr(agent.model)}`,
        effort && `model_reasoning_effort = ${tomlStr(effort)}`,
        `developer_instructions = ${tomlBlock(agent.prompt)}`,
      ].filter(Boolean).join('\n') + '\n',
    };
  },
};

const readTeam = (root, team) => {
  try { return JSON.parse(fs.readFileSync(path.join(root, team, 'team.json'), 'utf8')); } catch { return null; }
};

/**
 * Lists the available team packs. A missing or broken team.json is skipped without breaking.
 * `from` lists from an EXTERNAL root; without it the bundled `teams/` is used.
 */
export function listTeams(from) {
  const root = from ? path.resolve(from) : TEAMS;
  let entries;
  try {
    entries = fs.readdirSync(root);
  } catch {
    return [];
  }
  const teams = [];
  for (const dir of entries) {
    const json = readTeam(root, dir);
    if (json) teams.push({ id: dir, name: json.name, description: json.description, roles: json.roles });
  }
  return teams;
}

/**
 * Installs a team pack. Returns { ok: true, lines, dir, files, kept, agents } or { ok: false, error }.
 * `project` truthy → 'project' scope, otherwise → 'user' scope.
 * `from` installs from an EXTERNAL root; without it the bundled `teams/` is used.
 * With `overwrite: false` it does not overwrite an existing file with other content (it goes in `kept`).
 * With `roles`, only the pack's agents that declare one of those roles.
 */
export function installTeam({ team, harness, project, from, overwrite = true, roles } = {}) {
  const id = harnessId(harness);
  if (!id) return { ok: false, error: 'unknown harness' };
  if (!RENDERERS[id]) return { ok: false, error: 'not supported yet' };

  // dirs() evaluates os.homedir() only here (lazy). We pass a string so path.join does not break.
  const dirs = HARNESSES[id].dirs(project || '');
  const dir = dirs.find(([, scope]) => scope === (project ? 'project' : 'user'))[0];

  const root = from ? path.resolve(from) : TEAMS;
  const teamDir = path.join(root, team);
  if (!fs.existsSync(path.join(teamDir, 'team.json'))) return { ok: false, error: 'unknown team' };

  const agentsDir = path.join(teamDir, 'agents');
  const sources = fs.readdirSync(agentsDir).filter((f) => f.endsWith('.md')).sort();
  const lines = [];
  const files = [];
  const kept = [];
  const agents = [];
  fs.mkdirSync(dir, { recursive: true });
  for (const file of sources) {
    const content = fs.readFileSync(path.join(agentsDir, file), 'utf8');
    const agent = parseAgentFile(content, file);
    if (roles && !roles.includes(agent.role)) continue;
    const out = RENDERERS[id]({ file, content, agent });
    const to = path.join(dir, out.file);
    let before = null;
    try { before = fs.readFileSync(to, 'utf8'); } catch { /* no estaba */ }
    if (!overwrite && before !== null && before !== out.text) {
      kept.push(to);
      lines.push(`${file} -> ${to} (already there: kept)`);
      continue;
    }
    fs.writeFileSync(to, out.text);
    files.push(to);
    agents.push({ name: agent.name, role: agent.role });
    lines.push(`${file} -> ${to}`);
  }
  return { ok: true, lines, dir, files, kept, agents };
}

/**
 * Installs a team pack's skills in a project, in the folder its harness reads (SKILL_DIRS). Returns
 * { ok: true, dir, files, kept, skills: [{ name, role }] } or { ok: false, error }. With `roles`, only
 * those roles' skills. A skill already there with other content is never overwritten (it goes in `kept`).
 */
export function installTeamSkills({ team, harness, project, from, roles } = {}) {
  const id = harnessId(harness);
  if (!id) return { ok: false, error: 'unknown harness' };
  if (!SKILL_DIRS[id] || !project) return { ok: false, error: 'not supported yet' };
  const root = from ? path.resolve(from) : TEAMS;
  const pack = readTeam(root, team);
  if (!pack) return { ok: false, error: 'unknown team' };
  const dir = path.join(project, ...SKILL_DIRS[id]);
  const files = [], kept = [], skills = [];
  for (const [role, r] of Object.entries(pack.roles || {})) {
    if (!r?.skill || (roles && !roles.includes(role))) continue;
    const src = path.join(root, team, 'skills', r.skill);
    let text;
    try { text = fs.readFileSync(path.join(src, 'SKILL.md'), 'utf8'); } catch { continue; }
    const to = path.join(dir, r.skill, 'SKILL.md');
    let before = null;
    try { before = fs.readFileSync(to, 'utf8'); } catch { /* not there */ }
    if (before !== null && before !== text) { kept.push(to); continue; }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, text);
    files.push(to);
    skills.push({ name: r.skill, role: normRole(role) || role });
  }
  return { ok: true, dir, files, kept, skills };
}

/** The role subagents the office installed in a project before (its pack's, unchanged): [paths]. */
export function teamAgentsIn({ dir, harness, team = DEFAULT_PACK, from } = {}) {
  const id = harnessId(harness);
  if (!id || !RENDERERS[id] || !dir) return [];
  const root = from ? path.resolve(from) : TEAMS;
  const agentsDir = path.join(root, team, 'agents');
  let sources = [];
  try { sources = fs.readdirSync(agentsDir).filter((f) => f.endsWith('.md')); } catch { return []; }
  const out = [];
  for (const [folder, scope] of HARNESSES[id].dirs(dir)) {
    if (scope !== 'project') continue;
    for (const file of sources) {
      const content = fs.readFileSync(path.join(agentsDir, file), 'utf8');
      const r = RENDERERS[id]({ file, content, agent: parseAgentFile(content, file) });
      const at = path.join(folder, r.file);
      try { if (fs.readFileSync(at, 'utf8') === r.text) out.push(at); } catch { /* not there */ }
    }
  }
  return out;
}

/** Takes away the role subagents the office left in a project (only the unchanged ones): { removed }. */
export function removeTeamAgents(opts = {}) {
  const removed = [];
  for (const f of teamAgentsIn(opts)) { try { fs.rmSync(f); removed.push(f); } catch { /* gone */ } }
  return { removed };
}

/**
 * Completes an agent's team with the office's, as skills: the pack roles that none of the harness's
 * own subagents covers (neither in `dir`, its project, nor in its user folder) get their skill in the
 * project. If it brings none, it gets the whole pack. The office's own former role subagents
 * (`legacy`) do not count as covering a role: they are left where they are, and reported.
 * The visiting specialists (DevOps, security) only go to a project whose team is the office's.
 * Returns { installed: true, as: 'skills', team, dir, files, skills, agents (= skills), whole, fresh,
 * legacy } or { installed: false, reason, have?, legacy? } with reason 'has-team' (it covers every
 * role) | 'kept' | 'unknown harness' | 'unknown team' | 'not supported yet'.
 */
export function provisionTeam({ dir, harness, team = DEFAULT_PACK, from } = {}) {
  const id = harnessId(harness);
  if (!id) return { installed: false, reason: 'unknown harness' };
  const root = from ? path.resolve(from) : TEAMS;
  const pack = readTeam(root, team);
  if (!pack) return { installed: false, reason: 'unknown team' };
  if (!SKILL_DIRS[id]) return { installed: false, reason: 'not supported yet' };
  const ours = new Set(Object.values(pack.roles || {}).map((r) => r.agent));
  const have = detectHarness(dir).subagents.filter((x) => x.harness === id && x.role && !ours.has(x.name));
  const covered = new Set(have.map((x) => normRole(x.role) || x.role));
  const legacy = teamAgentsIn({ dir, harness: id, team, from });
  const skillsDir = path.join(dir, ...SKILL_DIRS[id]);
  const hasSkill = (name) => fs.existsSync(path.join(skillsDir, name, 'SKILL.md'));
  const roles = Object.entries(pack.roles || {}).filter(([, r]) => r?.skill);
  // a pack's role key may be a retired one (tl, analyst…): it counts as the role that does that now
  const missing = roles.filter(([r, v]) => !covered.has(normRole(r) || r) && !hasSkill(v.skill) && !(have.length && VISITOR_ROLES.includes(r))).map(([r]) => r);
  if (!missing.length) return { installed: false, reason: 'has-team', have: have.length, legacy };
  const fresh = !fs.existsSync(skillsDir);
  const out = installTeamSkills({ team, harness: id, project: dir, from, roles: missing });
  if (!out.ok) return { installed: false, reason: out.error };
  if (!out.files.length) return { installed: false, reason: 'kept', kept: out.kept, legacy };
  return { installed: true, as: 'skills', team: pack.name || team, dir: out.dir, files: out.files, kept: out.kept, skills: out.skills, agents: out.skills, whole: !have.length && out.skills.length === roles.length, fresh, legacy };
}
