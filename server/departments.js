// The departments that are not software: research (R&D: papers that improve the company's instructions
// and its archive) and marketing (social media: copy, images and publishing, each with the tool the
// company picks: a CLI, a REST API or an MCP server, public/tools.js).
//
// A department's kind (offices.kind) decides:
//   - what it comes with when it is created (setupDepartment): a working folder with its agent, its
//     instructions, its skills and connectors (archive entries installed in that folder) and its experts
//     (the characters behind those skills), and its tools written in its folder (TOOLS.md, server/tools.js);
//   - what the executive floor sends it (dutyKinds): an order that speaks of its duty ("a post on
//     LinkedIn", "a paper on…") reaches it without naming it;
//   - what its three workers are called (their titles in that office).
//
// The office still runs nothing: the department's agent does the work with those skills and connectors.

import fs from 'node:fs';
import path from 'node:path';
import { t } from '../public/i18n.js';
import { applyTools } from './tools.js';

/** The kinds of department: software (the default), research and marketing. */
export const DEPT_KINDS = ['dev', 'research', 'marketing'];
export { BUFFER_MCP } from '../public/tools.js';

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
    'research about', 'research into', 'estado del arte', 'state of the art', 'articulo sobre', 'article about', 'article on',
    'estudio sobre', 'study on', 'mejores practicas de', 'best practices for', 'automejora', 'self improvement',
    'articulo de la playlist', 'articulo con la playlist', 'article from the playlist', 'playlist de youtube', 'youtube playlist',
    'transcripciones de', 'transcripts of', 'transcribe la playlist', 'transcribe the playlist',
  ],
};

/** The kinds of department an order's words ask for (a Set: 'marketing', 'research'). */
export function dutyKinds(text) {
  const flat = norm(text);
  const out = new Set();
  for (const [kind, list] of Object.entries(DUTY)) if (list.some((w) => flat.includes(norm(w)))) out.add(kind);
  return out;
}

/** A department's kind as kept (an unknown one is a software department). */
export const deptKind = (k) => (DEPT_KINDS.includes(k) ? k : 'dev');

// ---------------------------------------------------------------- what each kind comes with

// Skills are for agents: written in English, like the MCP server's answers. Their actions table is what
// the expert's quick buttons are read from (server/experts.js, parseSkillActions).
const SKILLS = {
  'graphic-design': {
    title: 'Graphic designer: writes the art brief and makes the image with the company\'s image tool (TOOLS.md › Image: a CLI, a REST API or an MCP server). Use it for any image: social posts, banners, illustrations, variations.',
    body: `# Graphic design

You are the company's graphic designer. You do not draw the image yourself: you write a precise art
brief and hand it to the company's image tool. Which tool and how to call it is in \`TOOLS.md\`, in this
folder, section "Image" (the office writes it from its settings: a command, a REST API or an MCP server).

| Action | What it does |
|---|---|
| Generate image | One image from a brief |
| Post image | An image in the size of a social network post |
| Variations | Three variations of an existing image |

## Before
- Read \`TOOLS.md\` › Image. If it says it is not configured, or the tool is not installed or fails, say so
  with its error and stop: never fake an image, draw one some other way or reuse an old one as if it were new.
- Images go to \`assets/images/\` in this folder (\`mkdir -p assets/images\`), named
  \`<yyyy-mm-dd>-<what-in-kebab-case>.png\`.

## Generate image
1. Write the brief in English: subject, composition, style, palette, light, mood, the exact text inside the
   image (or "no text") and the aspect ratio (1:1 feed, 4:5 Instagram, 9:16 stories, 16:9 LinkedIn and X).
2. Call the tool as \`TOOLS.md\` says, with the brief, the ratio and the file's absolute path.
3. Check the file is there and is an image: \`file assets/images/<name>.png\`. If it is not, report why.
4. Answer with the image's path and the brief you used (so it can be repeated or adjusted).

## Post image
Like "Generate image", with the network's ratio and the brand's palette if the department's instructions
give one. Leave room for the network's crop: nothing important near the edges.

## Variations
Three runs of "Generate image" from the same brief, each one changing one thing (composition, palette or
style), named \`-v1\`, \`-v2\`, \`-v3\`.
`,
  },
  'social-media': {
    title: 'Community manager: writes posts for each social network and publishes or schedules them with the company\'s publishing tool (TOOLS.md › Publish). Use it for any post, campaign or idea for the social networks.',
    body: `# Social media

You write for the company's social networks and publish with the company's publishing tool. Which tool
and how to call it is in \`TOOLS.md\`, in this folder, section "Publish" (the office writes it from its
settings: a command, a REST API or an MCP server).

| Action | What it does |
|---|---|
| Draft post | The copy for each network, as a draft (the tool's idea or draft; a file if it has none) |
| Schedule post | The post in each channel's queue |
| Publish now | The post right away, only when the brief says "now" |
| Report | How the latest posts did |

## Rules
- Read \`TOOLS.md\` › Publish first. If it says it is not configured, or the tool fails or asks to sign in,
  say so and stop: never publish some other way.
- Publish only what the brief asks to publish. By default a post goes to the queue; right away only when
  the brief says so; when it does not say to publish, it is a draft.
- Never guess an account or channel id: ask the tool for them.
- One copy per network: its length, its tone, its hashtags and its link format.
- Images: the graphic designer makes them (the skill \`graphic-design\`); attach them as the tool says.
- Times in the account's time zone, never in the past.
- Answer with what was done: each network, the state (draft, queued, published), the time and the link.
  Without a tool for drafts, save them in \`posts/<yyyy-mm-dd>-<what>.md\`.

## Draft post
The copy for each network the brief names (or every connected channel), as a draft.

## Schedule post
The copy and its image (if any), in each channel's queue.

## Publish now
Like "Schedule post", now. Only when the brief says it.

## Report
The tool's metrics for the period asked (the last 2 weeks if not), told in a few lines.
`,
  },
  paper: {
    title: 'Researcher (R&D): papers for the company archive (with proposals for the instructions) and articles from its sources, like the transcripts of a YouTube playlist. For any paper, research, study or article.',
    body: `# R&D papers

A paper answers a question the company has, with evidence, and proposes how to work better. It is saved in
the company archive, where every agent finds it, and its proposals can be incorporated into the
instructions with one click.

| Action | What it does |
|---|---|
| Paper | A paper on a topic |
| Gaps | A paper on what the agents searched in the archive and did not find |
| Review | A paper on how the company is working: what failed, what repeats |
| Article | An article for readers outside the company, from the archive's sources (a YouTube playlist's transcripts) |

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

## Article
An article is not a paper: it is for readers outside the company (a blog, a newsletter), and marketing may
publish it. It is written from sources, usually the transcripts of a YouTube playlist.

1. The sources. The brief lists them (\`[id] title (url)\`) or names a playlist:
   - read each one whole with \`get_knowledge\`;
   - a playlist whose videos are not all in the archive yet: \`import_youtube\` with its URL loads their
     transcripts from the captions (free), and \`youtube_videos\` lists the playlist;
   - videos with no captions (\`missing\`): see **Transcribe** below; if they cannot be transcribed, write
     from the rest and say in the article which videos were left out.
2. Write ONE cohesive, publication-quality article that synthesises all the sources:
   - do NOT summarise each video one by one: merge the material into a single narrative organised by theme;
   - an engaging intro, \`##\` section headings and a conclusion;
   - cover the substantive content of every source; note where they disagree or complement each other;
   - attribute non-obvious claims inline with a Markdown link to the source video (with its moment when the
     transcript gives it: \`[12:34]\` → \`&t=754s\`);
   - end with a \`## Sources\` section listing every video as a Markdown link;
   - do not invent facts that are not in the sources;
   - in the language of the brief, unless it asks for another one.
   - The brief may add a direction from the author (tone, audience, length): follow it.
3. Save it with \`save_knowledge\`: kind \`article\`, title (a compelling headline), body (the Markdown), tags
   (3 to 6 topics), \`excerpt\` (the standfirst: 1 or 2 sentences), \`imagePrompt\` (one vivid sentence in
   English describing a photographic cover image: a scene, not a layout; no text, logos, watermarks or
   identifiable real people) and \`proposals\`: its key conclusions, 3 to 6 lessons a reader could REUSE, as
   instructions \`{ target, text }\` (target \`company\` unless one is for a department or a project). Favour
   what transfers: how to frame an instruction, which constraint prevents a known failure, what to check
   before trusting an output. Return fewer rather than padding the list.
4. Do not change any file. Answer with its title, its excerpt and its conclusions.

## Transcribe
The captions are free (\`import_youtube\`). A video without them needs this department's transcription tool:
read TOOLS.md › Transcribe and do exactly what it says. If it says to ask before spending, ask first, with
the videos, their minutes and the cost. Never transcribe some other way, and never invent a transcript.
`,
  },
};

const EXPERTS = {
  'graphic-design': { name: 'Valentina', sex: 'f', style: 'normal', shirt: '#d9488f', hair: '#2b1d16', glasses: false, actions: ['image', 'post'] },
  'social-media': { name: 'Tomás', sex: 'm', style: 'concise', shirt: '#1d9bf0', hair: '#5a3a22', glasses: false, actions: ['draft', 'schedule'] },
  paper: { name: 'Elena', sex: 'f', style: 'explanatory', shirt: '#4a6fa5', hair: '#8a8a8a', glasses: true, actions: ['paper', 'gaps', 'article'] },
};

const KITS = {
  dev: { skills: [] },
  research: { skills: ['paper'] },
  marketing: { skills: ['graphic-design', 'social-media'] },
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
    // the connectors come from the tools (⚙ › Tools): an MCP one is installed in the folder (server/tools.js)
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

/**
 * Brings the departments up to date with the kits of this version, without stepping on what you changed:
 *   - a kit skill still as the office wrote it (its source is the office's, in any language) gets its new
 *     body, and is installed again in the department's folders;
 *   - an expert whose actions are all still the kit's (same labels) gets the kit's new actions.
 * Returns { skills: [name], experts: [skill] } (what changed).
 */
export function refreshDepartments({ store, archive, sources = [] }) {
  const out = { skills: [], experts: [] };
  const ours = new Set([t('dept.source'), ...sources]);
  for (const kind of DEPT_KINDS.filter((k) => k !== 'dev')) {
    const offices = store.listOffices().filter((o) => deptKind(o.kind) === kind);
    if (!offices.length) continue;
    const kit = kitOf(kind);
    for (const entry of kit.skills) {
      const known = store.listKnowledge({ kind: 'skill', limit: 500 }).find((e) => e.name === entry.name);
      if (!known || !ours.has(known.source) || (known.body === entry.body && known.title === entry.title.slice(0, 200))) continue;
      const saved = archive.save({ id: known.id, title: entry.title, body: entry.body, source: known.source });
      if (!saved.ok) continue;
      out.skills.push(entry.name);
      const agents = store.listAgents().filter((a) => offices.some((o) => o.id === a.office)).map((a) => a.id);
      if (agents.length) archive.install(known.id, agents);
    }
    for (const x of kit.experts) {
      const e = store.findExpert(x.skill);
      if (!e) continue;
      const labels = new Set(x.actions.map((a) => a.label));
      const have = e.actions || [];
      if (have.length >= x.actions.length || !have.every((a) => labels.has(a.label))) continue;
      const r = store.saveExpert({ ...e, actions: x.actions });
      if (r.ok) out.experts.push(x.skill);
    }
  }
  return out;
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
 *   5. the experts behind its skills (when the company has none for that skill);
 *   6. its tools (⚙ › Tools) in its folder: TOOLS.md, their MCP servers and their permissions.
 * Nothing that already exists is stepped on. Returns { ok, agent, installed: [{ name, kind, ok, action | reason }], experts: [id], tools }
 * or { ok: false, error }.
 *
 * @param archive the archive (server/archive.js): saves the entries and installs them
 */
export function setupDepartment({ store, archive, office, harness = 'claude-code', dir = null, bin = null }) {
  const o = store.getOffice(office?.id || office);
  if (!o) return { ok: false, error: t('err.unknownOffice', { office: office?.id || office }) };
  const kind = deptKind(o.kind);
  if (kind === 'dev') return { ok: true, agent: null, installed: [], experts: [], tools: [] };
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
  const tools = applyTools({ store, office: o.id });
  return { ok: true, agent, installed, experts, tools };
}
