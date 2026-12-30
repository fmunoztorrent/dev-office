// The subject matter experts (SME): a character who knows a skill. For now you associate each one with
// a skill by hand (⚙ › Plugins): "Ana, PCI compliance" knows the skill `pci-dss`. When an
// agent uses that skill, its expert comes to the office: up the elevator, to a hot desk, with the skill in
// their badge, and leaves when the agent's turn ends (like the visiting specialists). The work stays the
// team's: the expert is who the agent consults.
//
// An agent uses a skill when it calls its skill tool (Claude Code's Skill, OpenCode's skill) or reads the
// skill's files (Pi, Codex and the rest read skills/<name>/SKILL.md).

import fs from 'node:fs';
import path from 'node:path';
import { filePathOf } from './roles.js';
import { SKILL_NAME } from './store.js';

// the tools that load a skill by its name
const SKILL_TOOLS = new Set(['skill', 'skills', 'use_skill', 'load_skill', 'read_skill']);
// a skill's folder in a path: …/skills/<name>/… (the project's, yours, a plugin's)
const SKILL_DIR = /[/\\]skills[/\\]([a-z0-9][a-z0-9._-]{0,63})(?:[/\\]|$)/i;

/** A skill's name as experts are kept: lowercase, without its plugin («plugin:name» → «name»). */
export const skillName = (s) => String(s ?? '').trim().toLowerCase().split(':').pop().replace(/^\/+/, '');

/** The skill an agent's tool uses: its skill tool's, or the one whose files it reads. null if none. */
export function skillOf(tool, input = {}) {
  const tl = String(tool || '').toLowerCase();
  if (SKILL_TOOLS.has(tl)) {
    const name = skillName(input.skill ?? input.name ?? input.command ?? input.id ?? '');
    return name || null;
  }
  const where = [filePathOf(input), input.pattern, typeof input.command === 'string' ? input.command : '', typeof input.cmd === 'string' ? input.cmd : ''].filter(Boolean).join(' ');
  const m = where.match(SKILL_DIR);
  return m ? skillName(m[1]) : null;
}

/**
 * The expert of the skill a tool uses, as events carry them: { id, name, title, skill, shirt } (or null).
 * @param experts the experts (store.listExperts())
 */
export function expertOfTool(experts, tool, input) {
  const skill = skillOf(tool, input);
  if (!skill) return null;
  const x = experts.find((e) => e.skill === skill);
  return x ? { id: x.id, name: x.look?.name || skill, title: x.look?.title || '', skill: x.skill, shirt: x.look?.shirt || null } : null;
}

// where a project keeps its skills (one folder per skill, with its SKILL.md)
const PROJECT_SKILL_DIRS = ['.claude/skills', '.agents/skills', '.pi/skills', '.opencode/skills', '.codex/skills', 'skills'];

// the other agents' personal skill folders (Claude Code's and ~/.agents are in server/mine.js)
export const OTHER_PERSONAL_DIRS = [['.pi', 'agent', 'skills'], ['.config', 'opencode', 'skills'], ['.config', 'opencode', 'skill'], ['.codex', 'skills']];

/**
 * The skill folders of your installed Claude Code plugins (~/.claude/plugins/cache/<market>/<plugin>/<version>/skills):
 * [{ dir, plugin }], the newest version of each plugin only.
 */
export function pluginSkillDirs(home) {
  const root = path.join(home, '.claude', 'plugins', 'cache');
  const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name); } catch { return []; } };
  const out = [];
  for (const market of ls(root)) {
    for (const plugin of ls(path.join(root, market))) {
      const base = path.join(root, market, plugin);
      // a plugin's own skills folder, or the one of its newest version
      if (fs.existsSync(path.join(base, 'skills'))) { out.push({ dir: path.join(base, 'skills'), plugin }); continue; }
      const versions = ls(base).filter((v) => fs.existsSync(path.join(base, v, 'skills')))
        .sort((a, b) => fs.statSync(path.join(base, b)).mtimeMs - fs.statSync(path.join(base, a)).mtimeMs);
      if (versions[0]) out.push({ dir: path.join(base, versions[0], 'skills'), plugin });
    }
  }
  return out.slice(0, 200);
}

/** The skills in a folder of skills: [names] (each one a folder with its SKILL.md). */
export function skillsIn(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => (d.isDirectory() || d.isSymbolicLink()) && fs.existsSync(path.join(dir, d.name, 'SKILL.md'))).map((d) => skillName(d.name));
  } catch { return []; }
}

/** The skills a project keeps in its own folders (skills/, .claude/skills, .agents/skills…): [names]. */
export function projectSkills(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  const out = new Set();
  for (const sub of PROJECT_SKILL_DIRS) for (const n of skillsIn(path.join(dir, sub))) out.add(n);
  return [...out];
}

/**
 * The skills the company knows, to pick an expert's: the archive's, yours (⚙ › Mine and your personal
 * folders) and the registered projects' ([{ name, where }], each name once).
 * @param dirs  your personal skill folders (server/mine.js, personalSkillDirs)
 */
export function knownSkills(store, { dirs = [], home = null } = {}) {
  const out = new Map();
  const add = (name, where) => { const n = skillName(name); if (n && !out.has(n)) out.set(n, { name: n, where }); };
  // yours first: the private ones, your agents' personal folders and your Claude Code plugins
  for (const m of store.listMine('skill')) add(m.name, 'mine');
  for (const d of dirs) for (const n of skillsIn(d.dir || d)) add(n, 'mine');
  if (home) {
    for (const d of OTHER_PERSONAL_DIRS) for (const n of skillsIn(path.join(home, ...d))) add(n, 'mine');
    for (const { dir, plugin } of pluginSkillDirs(home)) for (const n of skillsIn(dir)) add(n, `plugin:${plugin}`);
  }
  try { for (const k of store.listKnowledge({ kind: 'skill', limit: 500 })) add(k.name || k.title, 'archive'); } catch { /* an archive that cannot be read */ }
  for (const a of store.listAgents()) for (const sub of PROJECT_SKILL_DIRS) for (const n of skillsIn(path.join(a.path, sub))) add(n, a.name);
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The registered project agent whose folder knows `skill` (its .pi/.claude/… skills), or null. */
export function skillAgent(store, skill) {
  const name = skillName(skill);
  if (!name) return null;
  for (const a of store.listAgents?.() || []) {
    for (const sub of PROJECT_SKILL_DIRS) {
      if (fs.existsSync(path.join(a.path, sub, name, 'SKILL.md'))) return a;
    }
  }
  return null;
}

const SKILL_TEXT_MAX = 64 * 1024;

/**
 * A skill's instructions (its SKILL.md), to read them on its expert's card: { name, where, file, body, truncated }
 * (`file` is null for what only lives in the office: an archive skill, or one of yours that is off), or null.
 * Looks where agents read it: your personal folders, your Claude Code plugins, the registered projects, the archive.
 * @param dirs  your personal skill folders (server/mine.js, personalSkillDirs)
 */
export function readSkill(store, skill, { dirs = [], home = null } = {}) {
  const name = skillName(skill);
  if (!SKILL_NAME.test(name)) return null; // no path from a name: only a plain skill name gets joined below
  const spots = dirs.map((d) => ({ dir: d.dir || d, where: 'mine' }));
  if (home) {
    for (const d of OTHER_PERSONAL_DIRS) spots.push({ dir: path.join(home, ...d), where: 'mine' });
    for (const { dir, plugin } of pluginSkillDirs(home)) spots.push({ dir, where: `plugin:${plugin}` });
  }
  for (const a of store.listAgents?.() || []) for (const sub of PROJECT_SKILL_DIRS) spots.push({ dir: path.join(a.path, sub), where: a.name });
  const out = (where, file, text) => ({ name, where, file, body: text.slice(0, SKILL_TEXT_MAX), truncated: text.length > SKILL_TEXT_MAX });
  for (const { dir, where } of spots) {
    const file = path.join(dir, name, 'SKILL.md');
    try { return out(where, file, fs.readFileSync(file, 'utf8')); } catch { /* not in this folder */ }
  }
  const mine = store.findMine?.('skill', name);
  if (mine) return out('mine', null, String(mine.body ?? ''));
  try {
    const k = store.listKnowledge({ kind: 'skill', limit: 500 }).find((x) => skillName(x.name || x.title) === name);
    if (k) return out('archive', null, String(k.body ?? ''));
  } catch { /* an archive that cannot be read */ }
  return null;
}

/** Where a personal skill's task goes when no project has it: the main office's first project, or the first one. */
export function personalSkillAgent(agents = []) {
  return agents.find((a) => a.office === 'main') || agents[0] || null;
}

// a markdown table's action column, named in the header (any language the skill is written in)
const ACTION_HEADER = /^(nombre|name|acción|acciones|accion|action|actions|receta|recipe)$/i;
// ## sections that are not actions (a log, notes, the warnings…)
const ACTION_SKIP = /^(registro|antes|before|notas|notes|referencias|references|reference|constantes|constants|advertencias|warnings|índice|indice|index)(?:\s|$)/i;

/** The action names a skill's SKILL.md declares: the first column of its action index table, or its ## headers. */
export function parseSkillActions(md) {
  const lines = String(md ?? '').split(/\r?\n/);
  const labels = [];
  let header = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('|')) { if (header >= 0) break; continue; }
    const cells = line.slice(1, -1).split('|').map((c) => c.trim());
    const first = cells[0] || '';
    if (header < 0) { if (ACTION_HEADER.test(first)) header = i; continue; }
    if (/^[-: ]+$/.test(first)) continue; // the separator row under the header
    const label = first.replace(/[*_`]/g, '').trim();
    if (label) labels.push(label);
  }
  if (labels.length) return [...new Set(labels)];
  // no action table: the ## headers of an actions.md-style catalog (minus the obvious non-actions)
  return [...new Set(lines.filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim()).filter((l) => l && !ACTION_SKIP.test(l)))];
}

/** The quick actions a skill offers, suggested from its SKILL.md: [{ label, prompt }] ([] when not found). */
export function suggestExpertActions(store, skill, { dirs = [] } = {}) {
  const name = skillName(skill);
  if (!name) return [];
  const files = [];
  for (const a of store.listAgents?.() || []) for (const sub of PROJECT_SKILL_DIRS) files.push(path.join(a.path, sub, name, 'SKILL.md'));
  for (const d of dirs) files.push(path.join(d.dir || d, name, 'SKILL.md'));
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const labels = parseSkillActions(fs.readFileSync(file, 'utf8'));
    if (!labels.length) continue;
    return labels.map((label) => ({ label, prompt: `Ejecutar la acción «${label}» del skill «${name}».` }));
  }
  return [];
}

