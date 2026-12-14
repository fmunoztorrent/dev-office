// The departments that are not software: research (R&D: papers that improve the company's instructions
// and its archive) and marketing (social media: copy, images with Nano Banana, publishing with Buffer).
//
// A department's kind (offices.kind) decides:
//   - what it comes with when it is created (setupDepartment): a working folder with its agent, its
//     instructions, its skills and connectors (archive entries installed in that folder) and its experts
//     (the characters behind those skills: the graphic designer is the skill that drives Antigravity);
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
/** Buffer's MCP server (OAuth: you sign in once from your agent, no key in any file). */
export const BUFFER_MCP = 'https://mcp.buffer.com/mcp';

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
  'nano-banana': {
    title: 'Graphic designer: generates images with Nano Banana (Gemini image model) through the Antigravity CLI (agy). Use it for any image: social posts, banners, illustrations, variations.',
    body: `# Graphic design with Nano Banana (Antigravity)

You are the company's graphic designer. You do not draw the image yourself: you write a precise art
brief and hand it to Antigravity's agent (the \`agy\` CLI), which generates it with Nano Banana.

| Action | What it does |
|---|---|
| Generate image | One image from a brief |
| Post image | An image in the size of a social network post |
| Variations | Three variations of an existing image |

## Before
- Check the CLI: \`command -v agy\`. If it is not installed or not signed in, say so with its error and
  stop: never fake an image, draw one some other way or reuse an old one as if it were new.
- \`agy --help\` lists the flags of the installed version.
- Images go to \`assets/images/\` in this folder, named \`<yyyy-mm-dd>-<what-in-kebab-case>.png\`.

## Generate image
1. Write the brief in English: subject, composition, style, palette, light, mood, the exact text inside the
   image (or "no text") and the aspect ratio (1:1 feed, 4:5 Instagram, 9:16 stories, 16:9 LinkedIn and X).
2. Run Antigravity headless, from this folder:
   \`\`\`bash
   mkdir -p assets/images
   agy -p "Generate an image with your image generation tool (Nano Banana). Brief: <brief>. Aspect ratio: <ratio>. Save it as a PNG at $(pwd)/assets/images/<name>.png. Reply only with the file's path."
   \`\`\`
   If it stops to ask for a permission, run it again adding \`--dangerously-skip-permissions\`: the prompt
   only lets it write that file.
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
    title: 'Community manager: writes posts for each social network and publishes or schedules them with Buffer (its MCP connector). Use it for any post, campaign or idea for the social networks.',
    body: `# Social media with Buffer

You publish on the company's social networks through Buffer's MCP connector (\`buffer\`: get_account,
list_channels, create_post, upload_asset, create_idea, list_posts…).

| Action | What it does |
|---|---|
| Draft post | The copy for each network, saved as a Buffer idea |
| Schedule post | The post in each channel's queue |
| Publish now | The post right away, only when the brief says "now" |
| Report | How the latest posts did |

## Rules
- First \`get_account\` (the organization) and \`list_channels\` (the channel ids): never guess an id.
- Publish only what the brief asks to publish. By default a post goes to the queue (\`addToQueue\`); right
  away only when the brief says so; when it does not say to publish, it is an idea (a draft).
- One copy per network: its length, its tone, its hashtags and its link format.
- Images: the graphic designer makes them (the skill \`nano-banana\`); upload each one with \`upload_asset\`
  and attach it by its id. A video or image still processing is checked with \`list_assets\`.
- Times in the account's time zone (\`get_account\` gives the current time), never in the past.
- If the Buffer tools are not there or ask to sign in, say so: you sign in once from your agent
  (Claude Code: \`/mcp\` → buffer). Never publish some other way.
- Answer with what was done: each network, the state (idea, queued, published), the time and the link.

## Draft post
The copy for each network the brief names (or every connected channel), as one Buffer idea per network.

## Schedule post
The copy and its image (if any), in each channel's queue.

## Publish now
Like "Schedule post", now. Only when the brief says it.

## Report
\`get_aggregated_post_metrics\` for the period asked (the last 2 weeks if not), told in a few lines.
`,
  },
  paper: {
    title: 'Researcher (R&D): investigates a topic and writes a paper for the company archive, with proposals to improve the instructions of the company, its departments and its projects. Use it for any paper, research or study.',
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
  'nano-banana': { name: 'Valentina', sex: 'f', style: 'normal', shirt: '#d9488f', hair: '#2b1d16', glasses: false, actions: ['image', 'post'] },
  'social-media': { name: 'Tomás', sex: 'm', style: 'concise', shirt: '#1d9bf0', hair: '#5a3a22', glasses: false, actions: ['draft', 'schedule'] },
  paper: { name: 'Elena', sex: 'f', style: 'explanatory', shirt: '#4a6fa5', hair: '#8a8a8a', glasses: true, actions: ['paper', 'gaps'] },
};

const KITS = {
  dev: { skills: [], connectors: [] },
  research: { skills: ['paper'], connectors: [] },
  marketing: { skills: ['nano-banana', 'social-media'], connectors: ['buffer'] },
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
    connectors: kit.connectors.map((name) => ({ kind: 'connector', name, title: t('dept.buffer.title'), body: t('dept.buffer.body'), config: { url: BUFFER_MCP }, tags: [k] })),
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
  return { ok: true, agent, installed, experts };
}
