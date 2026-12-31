// The apps (server/domain/apps.js): which there are, making one by talking, turning it on with what you allow, and what
// they do when you press their button.
import { refuse, result } from '../router.js';
import { makeApp } from '../app-maker.js';
import { createOnce } from '../once.js';
import { SDK_VERSION } from '../../character-sdk/index.js';
import { appText } from '../../character-sdk/app.js';
import { t } from '../../public/i18n.js';

export function appRoutes(route, { apps, valid, castModel, sources }) {
  const one = '/v1/apps/:id([a-z][a-z0-9-]{1,39})', run = '/v1/app-runs/:id(r-[\\w-]+)';
  const once = createOnce();
  const unknown = (id) => refuse(404, t('apps.err.unknown', { id }));

  route('GET', '/v1/apps', () => ({ apps: apps.list(), runs: apps.current() }));
  route('POST', '/v1/apps', async ({ body }) => { const out = apps.save(await body()); return result(out, out.created ? 201 : 200); });
  route('GET', '/v1/apps/sdk', () => ({ sdk: SDK_VERSION, text: appText() }));
  route('POST', '/v1/apps/make', async ({ body }) => {
    const b = await body();
    return result(await once(b, () => turn(b)));
  });
  const turn = async (b) => {
    const was = typeof b.id === 'string' ? apps.get(b.id) : null;
    const out = await makeApp({ messages: b.messages, recipe: b.recipe || was?.recipe || null }, { ask: (q) => castModel().ask(q), sources, cards: apps.ports.cards(), taken: apps.list().map((a) => a.id).filter((id) => id !== was?.id) });
    return out.ok && out.recipe ? { ...out, about: apps.describe(out.recipe) } : out;
  };
  route('GET', one, ({ params: { id } }) => { const app = apps.get(id); return app ? { app, runs: apps.history(id) } : unknown(id); });
  route('DELETE', one, ({ params }) => result(apps.remove(params.id)));
  route('POST', `${one}/on`, async ({ params, body }) => result(apps.turnOn(params.id, await body())));
  route('POST', `${one}/off`, ({ params }) => result(apps.turnOff(params.id)));
  route('POST', `${one}/run`, async ({ params, body }) => { const b = await body(); return result(apps.start(params.id, { answers: b.answers, office: b.office ? valid(b.office) : null }), 201); });

  route('GET', run, ({ params }) => { const r = apps.run(params.id); return r ? { run: r } : refuse(404, t('apps.err.noRun')); });
  route('DELETE', run, ({ params }) => result(apps.forget(params.id)));
  route('POST', `${run}/accept`, async ({ params, body }) => result(await apps.accept(params.id, await body())));
  for (const how of ['cancel', 'again', 'seen']) route('POST', `${run}/${how}`, ({ params }) => result(apps[how](params.id)));
}
