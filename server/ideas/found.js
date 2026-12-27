// Ideas an agent thought of: you ask for more and it reads what the project says of itself and proposes. It is the only
// source that spends (one short question to the model), so it runs only when you ask, and what it found is kept.
import { t, getLanguage } from '../../public/i18n.js';
import { filesOf } from '../explore.js';
import { clip } from '../roles.js';

const ROLES = ['frontend', 'backend', 'qa'];
const LANGUAGES = { en: 'English', es: 'Spanish (Latin America, neutral)' };
const MAX = 6;
const one = (s, n) => clip(String(s ?? '').replace(/\s+/g, ' ').trim(), n);

/** What the model is asked: the projects as they describe themselves, and tasks anyone understands. */
export function ideasPrompt({ projects, done = [], lang = getLanguage(), texts = filesOf, readme = () => '' }) {
  const system = [
    'You are the manager of a software team that has free people. Propose useful tasks for them.',
    'Answer with one JSON object only, no prose and no code fences:',
    '{ "ideas": [{ "project": the project\'s name as given, "role": "frontend" | "backend" | "qa", "title": what will be done (at most 70 chars), "why": what the user gains (at most 120 chars), "task": the instruction for the agent that will do it (2 to 5 sentences) }] }',
    `Rules: at most ${MAX}, the most useful first; small enough for one sitting; about these projects, never invented features; not one of the tasks already done. The reader of "title" and "why" is not technical: everyday words, no file names, no acronyms, no names of tools.`,
    `Write title, why and task in ${LANGUAGES[lang] || 'English'}.`,
  ].join('\n');
  const user = projects.slice(0, 5).map((p) => [`PROJECT: ${p.name}`, readme(p).slice(0, 2000), `Its files: ${texts(p.path).slice(0, 80).map((f) => f.rel).join(', ')}`].filter(Boolean).join('\n')).join('\n\n')
    + (done.length ? `\n\nALREADY DONE OR UNDER WAY:\n${done.slice(0, 20).map((x) => `- ${one(x, 120)}`).join('\n')}` : '');
  return { system, user };
}

/** The model's answer, checked: only projects that exist, and texts of a size. */
export function cleanIdeas(raw, projects) {
  return (Array.isArray(raw?.ideas) ? raw.ideas : []).slice(0, MAX).flatMap((x) => {
    const p = projects.find((y) => y.name === x?.project) || (projects.length === 1 ? projects[0] : null);
    const title = one(x?.title, 90), task = String(x?.task ?? '').trim().slice(0, 1500);
    if (!p || !title || !task) return [];
    return [{ id: title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 80), role: ROLES.includes(x.role) ? x.role : 'backend', title, why: one(x?.why, 160), text: task, project: p.id }];
  });
}

/**
 * @param memory    { get(office) → the ideas found, set(office, list) }
 * @param projects  (office) => [{ id, name, path }]
 * @param ask       (question, projects) => { ok, json } | { ok: false, error }: the model (server/intelligence.js)
 */
export function foundIdeas({ memory, projects, ask, done = () => [], readme }) {
  const source = ({ office }) => {
    const here = projects(office);
    return (memory.get(office) || []).flatMap((x) => {
      const p = here.find((y) => y.id === x.project);
      return p ? [{ id: `${x.id}:${p.id}`, role: x.role, title: x.title, why: x.why, project: { id: p.id, name: p.name }, weight: 95, action: { type: 'order', text: x.text, target: p.id } }] : [];
    });
  };
  /** Asks for more: what it finds replaces what it had found. */
  source.look = async (office) => {
    const here = projects(office);
    if (!here.length) return { ok: false, status: 409, error: t('ideas.noProject') };
    const out = await ask(ideasPrompt({ projects: here, done: done(office), readme }), here);
    if (!out?.ok) return { ok: false, status: 502, error: out?.error || t('ideas.noneFound') };
    const list = cleanIdeas(out.json, here);
    if (!list.length) return { ok: false, status: 502, error: t('ideas.noneFound') };
    memory.set(office, list);
    return { ok: true, found: list.length };
  };
  return source;
}
