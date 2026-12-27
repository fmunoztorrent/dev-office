// The switch: the data sources (server/sources.js) and the antenna's requests waiting for you (server/antenna.js).
import { refuse, reply, result } from '../router.js';
import { t } from '../../public/i18n.js';

export function sourceRoutes(route, { sources, antenna }) {
  const one = '/v1/sources/:id([a-z][a-z0-9-]{1,39})';
  route('GET', '/v1/sources', ({ q }) => ({ sources: sources.list({ office: q('office') || null }), ...sources.kinds() }));
  route('POST', '/v1/sources', async ({ body }) => result(sources.create(await body()), 201));
  route('GET', one, ({ params: { id } }) => { const s = sources.get(id); return s ? { source: s } : refuse(404, t('sources.err.unknown', { id })); });
  route('PUT', one, async ({ params, body }) => result(sources.update(params.id, await body())));
  route('DELETE', one, ({ params }) => result(sources.remove(params.id)));
  route('POST', `${one}/plug`, ({ params }) => result(sources.plug(params.id, true)));
  route('POST', `${one}/unplug`, ({ params }) => result(sources.plug(params.id, false)));
  // its data as it is: what fails is the source's (502), not the request's
  const read = async (id, query, q) => { const out = await sources.read(id, query, { as: q('from') === 'agent' ? 'agents' : 'you' }); return reply(out.ok ? 200 : out.status || 502, out); };
  route('GET', `${one}/read`, ({ params, url, q }) => read(params.id, Object.fromEntries(url.searchParams), q));
  route('POST', `${one}/read`, async ({ params, body, q }) => read(params.id, await body(), q));

  route('GET', '/v1/antenna', () => ({ requests: antenna().requests(), connected: [...antenna().loops].filter(([, l]) => l.connected).map(([id]) => id) }));
  for (const how of ['accept', 'discard']) route('POST', `/v1/antenna/requests/:id/${how}`, async ({ params }) => result(await antenna().decide(params.id, how === 'accept')));
}
