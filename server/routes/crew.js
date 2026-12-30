// The kernel's characters (server/kernel.js): who there is, yours (a recipe), making one by talking, hiring it with what
// you allow, a trial, their alerts; and the 3D bodies people bring (server/bodies.js).
import { refuse, result } from '../router.js';
import { serveFile } from '../http.js';
import { BODY_BYTES } from '../bodies.js';
import { cast } from '../casting.js';
import { createOnce } from '../once.js';
import { SDK_VERSION, sdkText } from '../../character-sdk/index.js';
import { t } from '../../public/i18n.js';

/** @param castModel  () => the model that makes one by talking: the one of ⚙ › Models, or the agent of one of your projects */
export function crewRoutes(route, { kernel, bodies, sources, valid, castModel, workshop, capabilities }) {
  const one = '/v1/crew/:id([a-z][a-z0-9-]{1,39})';
  const unknown = (id) => refuse(404, t('crew.err.unknown', { id }));
  const once = createOnce();
  const nothing = () => refuse(404, t('err.notFound'));

  route('GET', '/v1/crew', () => ({ crew: kernel.list(), alerts: kernel.alerts() }));
  route('POST', '/v1/crew', async ({ body }) => {
    // (what it is made over goes next to the recipe, never inside it)
    const { over = null, ...recipe } = await body() || {};
    return result(kernel.save(recipe, { over: typeof over === 'string' ? over : null }), 201);
  });
  route('GET', '/v1/crew/sdk', () => ({ sdk: SDK_VERSION, text: sdkText() }));
  route('POST', '/v1/crew/cast', async ({ body }) => {
    const b = await body();
    return result(await once(b, () => turn(b)));
  });
  const turn = async (b) => {
    const from = typeof b.over === 'string' && b.over ? kernel.get(b.over)?.recipe : null;
    if (b.over && !from) return { ok: false, status: 404, error: t('crew.err.unknown', { id: String(b.over).slice(0, 40) }) };
    const out = await cast({ ...b, from }, { ask: (o) => castModel().ask(o), sources, agents: capabilities.list(), taken: workshop.taken(b.plan?.id) });
    if (out.ok && out.recipe) return { ...out, way: 'now', about: kernel.describe(out.recipe) };
    if (!out.ok || !out.plan) return out;
    // what takes code is only planned here: nobody writes it until you say so on the computer
    const kept = workshop.keep(out.plan, { was: b.plan?.id, words: (b.messages || []).filter((m) => m?.who !== 'model').map((m) => String(m?.text ?? '')) });
    if (!kept.ok) return kept;
    const { way, missing } = workshop.lacks(out.plan.id, out.plan.needs);
    return { ...out, way, lacks: missing };
  };
  route('POST', '/v1/crew/try', async ({ body }) => {
    const b = await body(), recipe = b.recipe || kernel.get(b.id)?.recipe;
    return result(recipe && typeof recipe === 'object' ? await kernel.try(recipe, { inputs: b.inputs || {}, office: b.office || null }) : unknown(b.id || ''));
  });
  route('GET', one, ({ params: { id } }) => { const c = kernel.get(id); return c ? { character: c } : unknown(id); });
  route('DELETE', one, ({ params }) => result(kernel.remove(params.id)));
  route('POST', `${one}/hire`, async ({ params, body }) => { const b = await body(); return result(kernel.hire(params.id, { ...b, office: b.office ? valid(b.office) : null })); });
  route('POST', `${one}/rest`, ({ params }) => result(kernel.rest(params.id, true)));
  route('POST', `${one}/work`, ({ params }) => result(kernel.rest(params.id, false)));
  // your last change comes off; and one of the office's, as they came
  route('POST', `${one}/undo`, ({ params }) => result(kernel.undo(params.id)));
  route('POST', `${one}/original`, ({ params }) => result(kernel.original(params.id)));
  route('POST', `${one}/run`, async ({ params }) => result(await kernel.run(params.id)));
  route('PUT', '/v1/crew/:id/body', async ({ params, body }) => { const { body: worn } = await body(); return worn && !bodies.get(worn) ? nothing() : result(kernel.wear(params.id, worn)); });
  for (const how of ['done', 'accept']) route('POST', `/v1/alerts/:id([\\w-]{1,60})/${how}`, ({ params }) => result(kernel.settle(params.id, how)));

  // the 3D bodies: which there are, bringing one in (its bytes, as they are) and taking one out
  route('GET', '/v1/bodies', () => ({ bodies: bodies.list() }));
  route('POST', '/v1/bodies', async ({ q, bytes }) => { const out = bodies.add(await bytes(BODY_BYTES), q('name') || ''); return out.ok ? result({ ...out, bodies: bodies.list() }, out.had ? 200 : 201) : result(out); });
  route('DELETE', '/v1/bodies/:id', ({ params }) => (bodies.remove(params.id) ? { bodies: bodies.list() } : nothing()));
  // (its name is what it contains: it never changes)
  route('GET', '/bodies/:id([0-9a-f]{16}).glb', ({ params, res }) => { const file = bodies.file(params.id); return file ? serveFile(file, res, 'private, max-age=31536000, immutable') : nothing(); });
}
