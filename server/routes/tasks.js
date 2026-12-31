// The tasks and the pipelines: what is under way, sending one, stopping it, going on with one that was cut, and answering
// the question one ended with. And the side questions (btw) to the agent on duty.
import { refuse, reply, result } from '../router.js';
import { t } from '../../public/i18n.js';

/** @param publicTask  what of a task's request may be chosen from outside (never the executable) */
export function taskRoutes(route, { hub, pipelines, asks, askTarget, publicAsk, publicTask, valid }) {
  route('GET', '/v1/tasks', ({ q }) => reply(200, hub.snapshot(q('office'))));
  route('POST', '/v1/tasks', async ({ body }) => result(hub.submit(publicTask(await body()))));
  route('GET', '/v1/tasks/:id', ({ params }) => { const task = hub.view(params.id); return task ? { task } : refuse(404, t('err.unknownTask')); });
  route('POST', '/v1/tasks/:id/cancel', ({ params }) => result(hub.cancel(params.id)));
  route('POST', '/v1/tasks/:id/resume', ({ params }) => result(hub.resume(params.id)));
  // a task that ended asking you something: { text } answers it (its agent goes on), { dismiss: true } leaves it
  route('POST', '/v1/tasks/:id/reply', async ({ params, body }) => { const b = await body(); return result(b.dismiss === true ? hub.dismiss(params.id) : hub.reply(params.id, b.text)); });

  route('GET', '/v1/pipelines', ({ q }) => reply(200, pipelines.snapshot(q('office'))));
  route('POST', '/v1/pipelines', async ({ body }) => result(pipelines.start(await body())));
  route('POST', '/v1/pipelines/:id/cancel', ({ params }) => result(pipelines.cancel(params.id)));
  route('POST', '/v1/pipelines/:id/update', async ({ params, body }) => result(pipelines.update(params.id, await body())));

  // btw: { text, office?, from?, wait? } (with wait, it answers when the reply arrives)
  route('POST', '/v1/ask', async ({ body }) => {
    const b = await body(), out = asks.ask({ text: b.text, office: valid(b.office), from: b.from, ...askTarget(b) });
    if (!out.ok) return result(out);
    if (!b.wait) return reply(202, { ok: true, ask: publicAsk(out.ask) });
    const done = await out.done;
    return reply(200, { ok: done.status === 'answered', ask: publicAsk(done), ...(done.error ? { error: done.error } : {}) });
  });
  // what you think of an answer: { mark: 'up' | 'down' | null, why? }
  route('POST', '/v1/asks/:id/react', async ({ params, body }) => result(asks.react(params.id, await body())));
  route('GET', '/v1/asks', ({ q }) => ({ asks: asks.list(valid(q('office')), Number(q('limit')) || 20) }));
}
