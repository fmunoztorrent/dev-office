// The agents maintainer (a full path + the CLI that serves it + its office) and how work reaches them: a prompt, a brief,
// an instruction to the one you pick. What a harness brings (pipelines, commands) is detected; the prompt starts THAT pipeline.
import os from 'node:os';
import path from 'node:path';
import { refuse, reply, result } from '../router.js';
import { agentConnections } from '../connections.js';
import { provisionTeam } from '../team.js';
import { detectKind } from '../systems.js';
import { detectHarness } from '../../integrations/common/devteam.mjs';
import { t } from '../../public/i18n.js';

/** @param home  whose configuration an agent's MCP connections are read from */
export function agentRoutes(route, { store, registry, bus, company, launchers, clarify, briefToDepartment, valid, home }) {
  const unknown = (id) => refuse(404, t('err.unknownAgent', { agent: id }));
  /** An agent was added, changed or taken out: everyone sees it. */
  const changed = (out, good, id = out.agent?.id) => {
    if (out.ok) { registry.changed(); if (id) out.agent = registry.target(id); bus.emit('offices', company.list()); }
    return result(out, good);
  };

  route('GET', '/v1/agents', ({ q }) => ({ agents: registry.targets(q('office')) }));
  route('POST', '/v1/agents', async ({ body }) => changed(store.createAgent(await body()), 201));
  route('POST', '/v1/agents/detect', async ({ body }) => {
    const dir = String((await body()).path || '').trim().replace(/^~(?=$|\/)/, os.homedir());
    if (!path.isAbsolute(dir)) return { ok: false, error: t('err.fullPath') };
    const d = detectHarness(dir);
    return { exists: d.exists, name: d.name, kind: d.exists ? detectKind(dir) : null, harnesses: d.harnesses, kinds: d.kinds, entries: d.entries.map((e) => ({ id: e.id, label: e.label, harnesses: e.harnesses })) };
  });
  // the MCP connections an agent already has (its own configuration, read-only: names only), for a plugin's persona
  route('GET', '/v1/agents/:id/mcp', ({ params: { id } }) => {
    const a = store.listAgents().find((x) => x.id === id);
    return a ? { agent: a.id, harness: a.harness, servers: agentConnections(a, { home: home || os.homedir() }) } : unknown(id);
  });
  // the office team for the roles an agent lacks (`join` asks for it): { team?: pack }
  route('POST', '/v1/agents/:id/team', async ({ params: { id }, body }) => {
    const a = store.getAgent(id);
    if (!a) return unknown(id);
    const b = await body(), out = provisionTeam({ dir: a.path, harness: a.harness, ...(b.team ? { team: String(b.team) } : {}) });
    if (out.installed) { company.learnRoles(a.path); registry.forget(a.path); registry.changed(); }
    return reply(200, { ok: true, ...out, agent: registry.target(id) });
  });
  route('GET', '/v1/agents/:id', ({ params: { id } }) => { const a = registry.target(id); return a ? { agent: a, prompts: store.listPrompts({ agentId: id, limit: 20 }) } : unknown(id); });
  route('PUT PATCH', '/v1/agents/:id', async ({ params: { id }, body }) => changed(store.updateAgent(id, await body()), 200, id));
  route('DELETE', '/v1/agents/:id', ({ params }) => changed(store.deleteAgent(params.id), 200, null));

  // the agents this machine can run (installed CLIs) and their models, and an instruction to the one you pick:
  // { text, agent, model?, project? | cwd?, title?, mode? } → a new session of that agent, or with mode "answer"
  // ({ …, timeout? }) its answer as text, waiting for it
  route('GET', '/v1/launchers', async () => ({ launchers: await launchers.list() }));
  route('POST', '/v1/instructions', async ({ body }) => { const b = await body(); return result(b.mode === 'answer' ? await launchers.answer(b) : await launchers.relay({ ...b, agents: store.listAgents() })); });
  // a prompt straight to an agent: { text, agent?, model?, project?|cwd?, fresh? }; it continues that agent's session
  // there (open, or recent) unless `fresh`: the answer says which (continued: live | resumed | null)
  route('POST', '/v1/prompt', async ({ body }) => result(await launchers.prompt({ ...(await body()), from: 'you', agents: store.listAgents() })));
  // a prompt to a registered one: { text, entry?: the entry of its harness, session?: id | null (new session) }
  route('POST', '/v1/agents/:id/prompt', async ({ params, body }) => result(clarify.review({ ...(await body()), target: params.id })));
  // «New brief» to a department: { text, office }; the manager decides where it goes (briefToDepartment)
  route('POST', '/v1/briefs', async ({ body }) => {
    const b = await body();
    // the agent you picked to run it (and its model): it must be installed here
    if (b.agent) {
      const ok = await launchers.check({ agent: b.agent, model: b.model });
      if (!ok.ok) return ok;
      Object.assign(b, { agent: ok.agent, model: ok.model, bin: ok.bin });
    } else { delete b.model; delete b.bin; }
    return result(briefToDepartment(b, valid(b.office)));
  });
  route('POST', '/v1/run', async ({ body }) => result(clarify.review(await body())));
  // the analyst's questions about your briefs, and your answers
  route('GET', '/v1/clarifications', ({ q }) => ({ clarifications: clarify.list(q('office') || undefined) }));
  route('POST', '/v1/clarifications/:id/answer', async ({ params, body }) => { const b = await body(); return result(clarify.answer(params.id, { answers: Array.isArray(b.answers) ? b.answers : [], skip: !!b.skip })); });
  route('POST', '/v1/clarifications/:id/cancel', ({ params }) => result(clarify.cancel(params.id)));
  // the history of the prompts you sent (and how each ended); /v1/prompts itself is what agents ask you now
  route('GET', '/v1/prompts/history', ({ q }) => ({ prompts: store.listPrompts({ agentId: q('agent') || undefined, limit: Math.min(200, Number(q('limit')) || 50) }) }));
}
