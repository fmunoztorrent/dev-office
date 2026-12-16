// The departments that are not software: research (R&D: papers that improve the company's instructions
// and its archive) and marketing (social media: copy, images and publishing). What a persona plugin brings to
// a department is the plugin's, not the kit's (server/plugins.js): the YouTube researcher, the graphic designer
// and the community manager, each with her own skill and her own tool.
//
// A department's kind (offices.kind) decides:
//   - what it comes with when it is created (setupDepartment): a working folder with its agent, its
//     instructions, its skills and connectors (archive entries installed in that folder) and its experts
//     (the characters behind those skills);
//   - what the executive floor sends it (dutyKinds): an order that speaks of its duty ("a post on
//     LinkedIn", "a paper on…") reaches it without naming it;
//   - what its three workers are called (their titles in that office).
//
// The office still runs nothing: the department's agent does the work with those skills and connectors.

import fs from 'node:fs';
import path from 'node:path';
import { t } from '../public/i18n.js';

/** The kinds of department: software (the default), research and marketing. */
export const DEPT_KINDS = ['dev', 'research', 'marketing'];

/** The mark of the TOOLS.md the office wrote before plugins (refreshDepartments takes it away). */
export const OLD_TOOLS_MARK = '<!-- dev-team-office: tools (written by the office from ⚙ › Tools) -->';

const norm = (s) => ` ${String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9+&]+/g, ' ').trim()} `;

// The words of each duty. Precision first: a word that also means something in software ("post" as an
// HTTP verb, "publish" a package, "investigate" a bug) only counts in a phrase that cannot be code.
const DUTY = {
  marketing: [
    'redes sociales', 'red social', 'social media', 'social network', 'social networks', 'linkedin', 'instagram', 'facebook', 'tiktok',
    'twitter', 'tweet', 'tuit', 'tuitea', 'bluesky', 'mastodon', 'buffer', 'marketing', 'campana', 'campanas', 'campaign', 'campaigns',
    'newsletter', 'community manager', 'un post', 'el post', 'post en', 'post para', 'post sobre', 'post about', 'post on', 'a post',
    'publicacion en', 'publicacion sobre', 'publicaciones', 'publicalo en', 'publica en', 'publicar en', 'publish on', 'publish to',
    'carrusel', 'carousel', 'reel', 'reels', 'historia de instagram', 'instagram story', 'nano banana', 'banner para', 'flyer',
  ],
  research: [
    'paper', 'papers', 'whitepaper', 'i+d', 'r&d', 'investigacion sobre', 'investigar sobre', 'investiga sobre', 'research on',
    'research about', 'research into', 'estado del arte', 'state of the art',
    'estudio sobre', 'study on', 'mejores practicas de', 'best practices for', 'automejora', 'self improvement',
  ],
};

/** The kinds of department an order's words ask for (a Set: 'marketing', 'research'). */
export function dutyKinds(text) {
  const flat = norm(text);
  const out = new Set();
  for (const [kind, list] of Object.entries(DUTY)) if (list.some((w) => flat.includes(norm(w)))) out.add(kind);
  return out;
}

/** Whether an order's words say one of these (a department's plugins' duties: server/plugins.js `dutyWords`). */
export function saysDuty(text, words = []) {
  const flat = norm(text);
  return words.some((w) => norm(w).trim() && flat.includes(norm(w)));
}

/** A department's kind as kept (an unknown one is a software department). */
export const deptKind = (k) => (DEPT_KINDS.includes(k) ? k : 'dev');

// ---------------------------------------------------------------- what each kind comes with

// Skills are for agents: written in English, like the MCP server's answers. Their actions table is what
// the expert's quick buttons are read from (server/experts.js, parseSkillActions).
const SKILLS = {
  paper: {
    title: 'Researcher (R&D): papers for the company archive, with proposals for the instructions. For any paper, research or study.',
    body: `# R&D papers

A paper answers a question the company has, with evidence, and proposes how to work better. It is saved in
the company archive, where every agent finds it, and its proposals can be incorporated into the
instructions with one click.

| Action | What it does |
|---|---|
| Paper | A paper on a topic |
| Gaps | A paper on what the agents searched in the archive and did not find |
| Review | A paper on how the company is working: what failed, what repeats |

## How
1. The questions: turn the topic into 3 to 7 concrete questions.
2. The evidence, for each question: the archive (\`search_knowledge\`, \`get_knowledge\`), the gaps
   (the brief lists them when the topic is the gaps), the company map (\`get_architecture\`), the folders
   you may read and, if you can, the web (cite each source). Do not guess: what you could not find is said.
3. The paper, in Markdown, in the language of the brief:
   - **Abstract** (5 lines at most)
   - **Questions** and, under each one, **what was found** (with its source)
   - **Recommendations**
   - **Sources**
4. Save it with \`save_knowledge\`: kind \`paper\`, title, body, tags, and \`proposals\`: the instructions it
   proposes, each one \`{ target, text }\` — target \`company\` (the standards), a department's name or id,
   or a project's folder; text: the instruction itself, short and imperative, ready to paste.
5. Do not change any file: the paper is the result. Answer with its title and its proposals.

## Paper
The topic of the brief.

## Gaps
The open gaps of the archive (the brief lists them): answer the most repeated ones.

## Review
The latest minutes, retros and failed tasks in the archive: what repeats and how to avoid it.
`,
  },
};

const EXPERTS = {
  paper: { name: 'Elena', sex: 'f', style: 'explanatory', shirt: '#4a6fa5', hair: '#8a8a8a', glasses: true, actions: ['paper', 'gaps'] },
};

const KITS = {
  dev: { skills: [] },
  research: { skills: ['paper'] },
  // its graphic designer and its community manager are plugins (plugins/graphic-design, plugins/social-media)
  marketing: { skills: [] },
};

/**
 * What a kind of department comes with, in the language in use:
 * { instructions, titles: { backend, frontend, qa }, skills: [entry], connectors: [entry], experts: [{ skill, look, topic, actions }] }.
 */
export function kitOf(kind) {
  const k = deptKind(kind);
  if (k === 'dev') return { instructions: '', titles: {}, skills: [], connectors: [], experts: [] };
  const kit = KITS[k];
  return {
    instructions: t(`dept.instructions.${k}`),
    titles: { backend: t(`dept.titles.${k}.backend`), frontend: t(`dept.titles.${k}.frontend`), qa: t(`dept.titles.${k}.qa`) },
    skills: kit.skills.map((name) => ({ kind: 'skill', name, title: SKILLS[name].title, body: SKILLS[name].body, tags: [k] })),
    connectors: [],
    experts: kit.skills.map((skill) => {
      const { actions, ...look } = EXPERTS[skill];
      return {
        skill, topic: t(`dept.experts.${skill}.topic`),
        look: { ...look, title: t(`dept.experts.${skill}.title`) },
        actions: actions.map((a) => ({ label: t(`dept.experts.${skill}.actions.${a}.label`), prompt: t(`dept.experts.${skill}.actions.${a}.prompt`) })),
      };
    }),
  };
}

// actions a kit's expert no longer has, by what their prompt asks for (their label is in the user's language)
const RETIRED_ACTIONS = { paper: /skill paper[^.]*«Article»|paper skill[^.]*"Article"|paper skill[^.]*«Article»/ };

/**
 * Brings the departments up to date with the kits of this version, without stepping on what you changed:
 *   - a skill or an expert the kit brings now and the department was never offered is added once
 *     (`store.getKitOffered`), and installed in its folders: one you removed is not brought back;
 *   - a kit skill still as the office wrote it (its source is the office's, in any language) gets its new
 *     body, and is installed again in the department's folders;
 *   - an expert whose actions are all still the kit's (same labels) gets the kit's new actions, and loses
 *     the ones the kit retired (`RETIRED_ACTIONS`: R&D's article is now the YouTube plugin's).
 * Returns { skills: [name], experts: [skill] } (what changed).
 */
export function refreshDepartments({ store, archive, sources = [] }) {
  const out = { skills: [], experts: [], removed: [] };
  const ours = new Set([t('dept.source'), ...sources]);
  // the TOOLS.md the office wrote before its tools were the plugins' (⚙ › Tools): it goes, once its mark says it
  // is ours (each plugin writes its own tools/<plugin>.md now)
  for (const a of store.listAgents().filter((x) => DEPT_KINDS.includes(store.getOffice(x.office)?.kind) && store.getOffice(x.office)?.kind !== 'dev')) {
    const file = path.join(a.path, 'TOOLS.md');
    try { if (fs.readFileSync(file, 'utf8').startsWith(OLD_TOOLS_MARK)) { fs.rmSync(file); out.removed.push(file); } } catch { /* none */ }
  }
  for (const kind of DEPT_KINDS.filter((k) => k !== 'dev')) {
    const offices = store.listOffices().filter((o) => deptKind(o.kind) === kind);
    if (!offices.length) continue;
    const kit = kitOf(kind);
    const knownSkill = (name) => store.listKnowledge({ kind: 'skill', limit: 500 }).find((e) => e.name === name);
    // what the kit brings now and this department was never offered (a new expert, for one made
    // before her): added once, and installed in its folder; one you removed later is not brought back
    for (const o of offices) {
      const was = store.getKitOffered(o.id);
      const offered = new Set(was ?? [...kit.skills.filter((e) => knownSkill(e.name)).map((e) => e.name), ...kit.experts.filter((x) => store.findExpert(x.skill)).map((x) => `expert:${x.skill}`)]);
      const agents = store.listAgents().filter((a) => a.office === o.id).map((a) => a.id);
      for (const entry of kit.skills) {
        if (offered.has(entry.name)) continue;
        offered.add(entry.name);
        const saved = knownSkill(entry.name) ? { ok: true, entry: knownSkill(entry.name) } : archive.save({ ...entry, office: o.id, source: t('dept.source') });
        if (!saved.ok) continue;
        if (agents.length) archive.install(saved.entry.id, agents);
        if (!out.skills.includes(entry.name)) out.skills.push(entry.name);
      }
      for (const x of kit.experts) {
        if (offered.has(`expert:${x.skill}`)) continue;
        offered.add(`expert:${x.skill}`);
        if (store.findExpert(x.skill)) continue;
        if (store.saveExpert(x).ok && !out.experts.includes(x.skill)) out.experts.push(x.skill);
      }
      store.setKitOffered(o.id, [...offered]);
    }
    for (const entry of kit.skills) {
      const known = knownSkill(entry.name);
      if (!known || !ours.has(known.source) || (known.body === entry.body && known.title === entry.title.slice(0, 200))) continue;
      const saved = archive.save({ id: known.id, title: entry.title, body: entry.body, source: known.source });
      if (!saved.ok) continue;
      if (!out.skills.includes(entry.name)) out.skills.push(entry.name);
      const agents = store.listAgents().filter((a) => offices.some((o) => o.id === a.office)).map((a) => a.id);
      if (agents.length) archive.install(known.id, agents);
    }
    for (const x of kit.experts) {
      const e = store.findExpert(x.skill);
      if (!e) continue;
      const labels = new Set(x.actions.map((a) => a.label));
      const all = e.actions || [];
      const have = all.filter((a) => !RETIRED_ACTIONS[x.skill]?.test(a.prompt || ''));
      if ((have.length === all.length && have.length >= x.actions.length) || !have.every((a) => labels.has(a.label))) continue;
      const r = store.saveExpert({ ...e, actions: x.actions });
      if (r.ok && !out.experts.includes(x.skill)) out.experts.push(x.skill);
    }
  }
  return out;
}

/** The agent of the first department of a kind (its first registered agent), or null. */
export function departmentAgent(store, kind) {
  const ids = store.listOffices().filter((o) => o.kind === kind).map((o) => o.id);
  return store.listAgents().find((a) => ids.includes(a.office)) || null;
}

/** The folder where the office keeps the departments' working folders: next to its database. */
export function departmentsDir(store) {
  return store.file && store.file !== ':memory:' ? path.join(path.dirname(store.file), 'departments') : null;
}

/**
 * Sets up a department that is not software, just created (or set to that kind):
 *   1. its working folder (`dir`, or <departmentsDir>/<office id>) with a README of what it is;
 *   2. its agent, registered in that folder (`harness`, claude-code by default), unless it already has one;
 *   3. its instructions (when it has none), its workers' titles;
 *   4. its skills and connectors, saved in the archive (for that department) and installed in its folder;
 *   5. the experts behind its skills (when the company has none for that skill).
 * Its persona plugins (and their tools) come with the plugin host, which sees the new department.
 * Nothing that already exists is stepped on. Returns { ok, agent, installed: [{ name, kind, ok, action | reason }], experts: [id] }
 * or { ok: false, error }.
 *
 * @param archive the archive (server/archive.js): saves the entries and installs them
 */
export function setupDepartment({ store, archive, office, harness = 'claude-code', dir = null, bin = null }) {
  const o = store.getOffice(office?.id || office);
  if (!o) return { ok: false, error: t('err.unknownOffice', { office: office?.id || office }) };
  const kind = deptKind(o.kind);
  if (kind === 'dev') return { ok: true, agent: null, installed: [], experts: [] };
  const kit = kitOf(kind);
  const has = store.listAgents().find((a) => a.office === o.id);
  let agent = has || null;
  if (!agent) {
    const base = departmentsDir(store);
    const folder = dir || (base && path.join(base, o.id));
    if (!folder) return { ok: false, error: t('dept.err.noFolder') };
    fs.mkdirSync(folder, { recursive: true });
    const readme = path.join(folder, 'README.md');
    if (!fs.existsSync(readme)) fs.writeFileSync(readme, `# ${o.name}\n\n${kit.instructions}\n`);
    const out = store.createAgent({ name: o.name, path: folder, harness, office: o.id, ...(bin ? { bin } : {}) });
    if (!out.ok) return out;
    agent = out.agent;
  }
  if (!o.instructions) store.updateOffice(o.id, { instructions: kit.instructions });
  const look = store.getAppearance(o.id);
  const titles = Object.fromEntries(Object.entries(kit.titles).filter(([role]) => !look[role]?.title).map(([role, title]) => [role, { ...(look[role] || {}), title }]));
  if (Object.keys(titles).length) store.setAppearance(titles, o.id);
  const installed = [];
  for (const entry of [...kit.skills, ...kit.connectors]) {
    // the archive's entry: the one already there (yours, perhaps changed) or this one
    const known = store.listKnowledge({ kind: entry.kind, limit: 500 }).find((e) => e.name === entry.name);
    const saved = known ? { ok: true, entry: known } : archive.save({ ...entry, office: o.id, source: t('dept.source') });
    if (!saved.ok) { installed.push({ name: entry.name, kind: entry.kind, ok: false, reason: 'save', error: saved.error }); continue; }
    const r = archive.install(saved.entry.id, [agent.id]).results?.[0] || { ok: false, reason: 'unknown' };
    installed.push({ name: entry.name, kind: entry.kind, ok: r.ok, ...(r.ok ? { action: r.action } : { reason: r.reason }) });
  }
  const experts = [];
  for (const x of kit.experts) {
    if (store.findExpert(x.skill)) continue;
    const out = store.saveExpert(x);
    if (out.ok) experts.push(out.expert.id);
  }
  store.setKitOffered(o.id, [...kit.skills.map((e) => e.name), ...kit.experts.map((x) => `expert:${x.skill}`)]);
  return { ok: true, agent, installed, experts };
}
