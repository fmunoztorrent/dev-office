// The projects' loops (server/loops.js): steps with success criteria, one after the other. The office never checks a
// criterion: the agent reports it, or you mark it.
import { refuse, result } from '../router.js';
import { draftLoop } from '../loops.js';
import { getLanguage, t } from '../../public/i18n.js';

/** @param askModel  (question, harness) => the model's answer: the one of ⚙ › Models, or that agent */
export function loopRoutes(route, { loops, store, askModel }) {
  route('GET', '/v1/loops', () => ({ loops: loops.list() }));
  route('POST', '/v1/loops', async ({ body }) => result(loops.create(await body()), 201));
  // a loop drafted from a prompt: the form fills itself
  route('POST', '/v1/loops/draft', async ({ body }) => {
    const b = await body(), a = store.listAgents().find((x) => x.id === b.project || x.path === b.project || x.name === b.project) || null;
    return result(await draftLoop({ prompt: b.prompt, project: a?.name || '', lang: getLanguage(), ask: (question) => askModel(question, a?.harness) }));
  });
  // the agent reports how the criteria of its step are going (the MCP tool `loop_report`)
  route('POST', '/v1/loops/report', async ({ body }) => { const b = await body(); return result(loops.report({ loop: b.loop, cwd: b.cwd, step: b.step, results: b.results, by: 'agent' })); });
  route('GET', '/v1/loops/:id', ({ params: { id } }) => { const l = loops.get(id); return l ? { loop: l } : refuse(404, t('err.unknownLoop', { loop: id })); });
  route('PUT', '/v1/loops/:id', async ({ params, body }) => result(loops.update(params.id, await body())));
  route('DELETE', '/v1/loops/:id', ({ params }) => result(loops.remove(params.id)));
  for (const what of ['pause', 'resume', 'skip', 'tick']) route('POST', `/v1/loops/:id/${what}`, ({ params }) => result(loops[what](params.id)));
  route('POST', '/v1/loops/:id/criteria', async ({ params, body }) => { const b = await body(); return result(loops.addCriteria(params.id, { criteria: b.criteria ?? b.text, step: b.step })); });
  route('POST', '/v1/loops/:id/steps', async ({ params, body }) => { const b = await body(); return result(loops.addSteps(params.id, b.steps ?? b.text)); });
  route('POST', '/v1/loops/:id/mark', async ({ params, body }) => { const b = await body(); return result(loops.report({ loop: params.id, step: b.step, results: b.results ?? [{ criterion: b.criterion, met: b.met, note: b.note }], by: 'you' })); });
}
