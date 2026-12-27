// What the agents ask you on their screens (a permission, an option) with your answer, and the services they left running.
import { refuse, reply, result } from '../router.js';
import { t } from '../../public/i18n.js';

export function waitingRoutes(route, { promptsOf, answerPrompt, services, serviceTerminal, valid }) {
  route('GET', '/v1/prompts', ({ q }) => ({ prompts: promptsOf(q('office')) }));
  route('POST', '/v1/prompts/:id/answer', async ({ params, body }) => result(await answerPrompt(params.id, await body())));

  // the services left running in the background: the list, what each one prints, and its pane
  const service = (fn) => (c) => { const s = services.get(c.params.id); return s ? fn(c, s) : refuse(404, t('err.unknownService')); };
  route('GET', '/v1/services', ({ q }) => ({ services: services.list(valid(q('office'))) }));
  route('GET', '/v1/services/:id/log', service(({ q }, s) => reply(200, { ok: true, service: s.id, ...services.read(s.id, { from: q('from') !== undefined ? Number(q('from')) : undefined }) })));
  route('POST', '/v1/services/:id/terminal', service(async (_, s) => { try { return result(await serviceTerminal(s)); } catch (err) { return reply(500, { ok: false, error: err.message }); } }));
}
