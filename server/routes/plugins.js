// The persona plugins (server/plugins.js): on or off, their departments, their personas, their MCP tools, a brief to one
// of them, their own routes; and the personas' work (server/works.js): what each one delivered and who goes on from it.
import { HttpError, refuse, reply, result } from '../router.js';
import { serveFile, servePage, streamFile } from '../http.js';
import { checkRequest } from '../../character-sdk/talk.js';
import { t } from '../../public/i18n.js';

const ID = ':id([a-z][a-z0-9-]+)', WORK = '/v1/works/:id(w-[\\w-]+)';

export function pluginRoutes(route, { plugins }) {
  const at = `/v1/plugins/${ID}`;
  route('GET', '/v1/plugins', () => ({ plugins: plugins.list() }));
  route('PUT', at, async ({ params: { id }, body }) => {
    const b = await body();
    let out = { ok: true };
    if (b.departments !== undefined) out = plugins.setDepartments(id, b.departments);
    if (out.ok && b.persona !== undefined) out = plugins.setPersona(id, b.persona);
    if (out.ok && b.agent !== undefined) out = plugins.setAgent(id, b.agent || null);
    if (out.ok && b.enabled !== undefined) out = await plugins.setEnabled(id, !!b.enabled);
    return out.ok ? { plugin: plugins.list().find((x) => x.id === id) } : result(out);
  });
  route('DELETE', `${at}/data`, ({ params }) => result(plugins.purge(params.id)));
  route('GET', '/v1/plugins/tools', () => ({ tools: plugins.tools() }));
  route('POST', '/v1/plugins/tools/:name([a-z0-9_]+)', async ({ params, body }) => { const b = await body(); return result(await plugins.callTool(params.name, b.args || {}, { from: b.from || t('events.you') })); });

  // a plugin's personas: its own ("-") and the others, each one with the agent her work goes to
  const persona = `${at}/personas/:slug(-|[a-z0-9][a-z0-9-]*)`, slug = (p) => (p.slug === '-' ? '' : p.slug);
  route('GET', `${at}/personas`, ({ params: { id } }) => (plugins.found.has(id) ? { personas: plugins.personasOf(id) } : refuse(404, t('plugin.err.unknown', { id }))));
  route('POST', `${at}/personas`, async ({ params, body }) => result(plugins.addPersona(params.id, await body()), 201));
  route('PUT', persona, async ({ params, body }) => result(plugins.updatePersona(params.id, slug(params), await body())));
  // what is yours of her: what you want, back to before, or as she comes
  route('GET', `${persona}/mine`, ({ params }) => (plugins.found.has(params.id) ? { mine: plugins.mineOf(params.id, slug(params)) } : refuse(404, t('plugin.err.unknown', { id: params.id }))));
  route('PUT', `${persona}/mine`, async ({ params, body }) => result(plugins.setMine(params.id, slug(params), await body())));
  route('DELETE', persona, ({ params }) => result(plugins.removePersona(params.id, slug(params))));
  // a brief to a plugin's persona, from her floor (one of her actions and what you wrote)
  route('POST', `${at}/brief`, async ({ params, body }) => {
    const b = await body();
    return result(plugins.brief(params.id, { action: b.action, text: b.text, office: b.office || null, from: b.from, source: b.source || null, count: b.count, persona: b.persona || '' }));
  });
  // its own routes: it reads the rest of the address by itself, as it came
  const own = async ({ req, res, url, params: { id }, path, body }) => {
    const out = await plugins.route(id, { method: req.method, path: path.slice(`/v1/plugins/${id}/api`.length), query: url.searchParams, body });
    if (!out) throw new HttpError(404, t('err.notFound'));
    if (out.redirect) { res.writeHead(302, { location: out.redirect }); res.end(); return undefined; }
    if (out.page) return servePage(res, out.status || 200, out.page.title, out.page.text, out.page.close);
    return reply(out.status || 200, out.json ?? { ok: true });
  };
  for (const p of [`${at}/api`, `${at}/api/:rest(.*)`]) route('GET POST PUT PATCH DELETE', p, own);
  // its browser part (its client, its texts, its assets: never its server code)
  route('GET', `/plugins/${ID}/:file(.+)`, ({ params, res }) => { const f = plugins.file(params.id, params.file); return f ? serveFile(f, res) : refuse(404, t('err.notFound')); });

  route('GET', '/v1/works', ({ q, url }) => ({ works: plugins.works.list({ plugin: q('plugin') || null, persona: url.searchParams.has('persona') ? url.searchParams.get('persona') : undefined, parent: q('parent') || null, sourceKnowledge: q('sourceKnowledge') || null, status: q('status') || null, limit: q('limit') || 20 }) }));
  route('GET', '/v1/works/next', ({ q }) => ({ next: plugins.nextFor(String(q('kind') || '')) }));
  route('POST', '/v1/works', async ({ body }) => {
    const b = await body();
    // the work it starts from: { work: "w-…" }, or just its id; anything else is said, not ignored
    const source = typeof b.source === 'string' && /^w-[\w-]+$/.test(b.source) ? { work: b.source } : b.source ?? null;
    if (source !== null && (typeof source !== 'object' || Array.isArray(source) || !Object.keys(source).length)) return { ok: false, error: t('works.err.source') };
    // whoever it is, by `character`: the same request for all of them (character-sdk/talk.js)
    if (b.character !== undefined) {
      const { character, action, text, count, office, after } = b, ask = { character, action, text, count, office, source, after };
      const { ok, errors } = checkRequest(ask);
      return ok ? result(plugins.works.create({ ...ask, text: text || '', from: source, by: String(b.from || '') }), 201) : result({ ok: false, status: 400, error: errors[0], errors });
    }
    return result(plugins.brief(String(b.plugin || ''), { action: b.action, text: b.text, office: b.office || null, from: b.from, source, count: b.count, persona: b.persona || '' }), 201);
  });
  route('GET', WORK, ({ params: { id } }) => { const w = plugins.works.get(id); return w ? { work: w } : refuse(404, t('works.err.unknown', { id })); });
  route('PATCH', WORK, async ({ params, body }) => result(plugins.works.rename(params.id, await body())));
  route('DELETE', WORK, ({ params }) => result(plugins.works.remove(params.id)));
  // the conversation about it: what the character says (progress, ask, deliver, fail), and what you do
  route('POST', `${WORK}/tell`, async ({ params, body }) => result(plugins.works.tell(params.id, await body())));
  route('POST', `${WORK}/deliver`, async ({ params, body }) => result(plugins.works.deliver(params.id, await body())));
  route('POST', `${WORK}/answer`, async ({ params, body }) => result(plugins.works.answer(params.id, await body())));
  route('POST', `${WORK}/cancel`, ({ params }) => result(plugins.works.cancel(params.id)));
  route('POST', `${WORK}/react`, async ({ params, body }) => result(plugins.works.react(params.id, await body())));
  route('POST', `${WORK}/seen`, ({ params }) => result(plugins.works.seen(params.id)));
  route('GET', `${WORK}/files/:n(\\d+)`, ({ params, res }) => {
    const f = plugins.works.file(params.id, params.n);
    if (!f) return refuse(404, t('err.notFound'));
    streamFile(f.file, res, { type: f.type });
  });
}
