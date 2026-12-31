// Who knows what: the subject matter experts and the skills they know (server/experts.js), and what is yours: your private
// skills and your own tools (server/mine.js, ⚙ › Mine).
import { refuse, result } from '../router.js';
import { knownSkills, personalSkillAgent, readSkill, skillAgent, suggestExpertActions } from '../experts.js';
import { t } from '../../public/i18n.js';

export function expertRoutes(route, { store, mine, clarify, expertsChanged }) {
  const mineAt = () => ({ dirs: mine.list().dirs, home: mine.home });
  const saved = (out) => result(out, out.created ? 201 : 200);
  const changed = (out, how = result) => { if (out.ok) expertsChanged(); return how(out); };

  route('GET', '/v1/experts', () => ({ experts: store.listExperts(), skills: knownSkills(store, mineAt()) }));
  route('POST', '/v1/experts', async ({ body }) => changed(store.saveExpert(await body()), saved));
  route('PUT', '/v1/experts/:id', async ({ params, body }) => changed(store.saveExpert({ ...(await body()), id: params.id }), saved));
  route('DELETE', '/v1/experts/:id', ({ params }) => changed(store.deleteExpert(params.id)));
  // the quick actions a skill offers, suggested from its SKILL.md (to fill an expert's buttons)
  route('GET', '/v1/experts/suggest', ({ q }) => ({ actions: suggestExpertActions(store, q('skill'), { dirs: mine.list().dirs }) }));
  // an expert's quick action: its prompt to the project agent that knows the skill
  route('POST', '/v1/experts/:id/run', async ({ params, body }) => {
    const expert = store.findExpert(params.id);
    if (!expert) return refuse(404, t('err.unknownExpert', { expert: params.id }));
    const b = await body(), prompt = String(b.prompt ?? '').trim();
    if (!prompt) return { ok: false, error: t('err.expertAction') };
    // the project whose folder has the skill; a personal skill (yours, a plugin's) is read by every agent, so any project can take it
    let agent = skillAgent(store, expert.skill), personal = false;
    if (!agent && readSkill(store, expert.skill, mineAt())) {
      agent = (b.agent && store.listAgents().find((x) => x.id === b.agent || x.path === b.agent)) || personalSkillAgent(store.listAgents());
      personal = !!agent;
    }
    if (!agent) return { ok: false, error: t('err.expertNoAgent', { skill: expert.skill }) };
    const text = personal ? `${t('expert.useSkill', { skill: expert.skill })}\n\n${prompt}` : prompt;
    const out = clarify.review({ target: agent.id, entry: 'prompt', session: null, text, from: expert.look?.name || expert.skill });
    return result(out.ok ? { ...out, agent: agent.name } : out);
  });
  // the instructions of a skill (its SKILL.md), to read them in a modal: from an expert's card or editor
  route('GET', '/v1/skills/:name', ({ params: { name } }) => { const skill = readSkill(store, name, mineAt()); return skill ? { skill } : refuse(404, t('err.expertNoSkillFile', { skill: name })); });

  route('GET', '/v1/mine', () => mine.list());
  // the MCP server (in each agent) offers your tools that are on: whole, with their scripts
  route('GET', '/v1/mine/tools', () => ({ tools: store.listMine('tool').filter((x) => x.enabled) }));
  route('POST', '/v1/mine', async ({ body }) => saved(mine.save(await body())));
  route('PUT', '/v1/mine/:id', async ({ params, body }) => saved(mine.save({ ...(await body()), id: params.id })));
  route('DELETE', '/v1/mine/:id', ({ params }) => result(mine.remove(params.id)));
}
