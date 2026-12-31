// The characters with code that are being made (server/workshop.js), and the keys a plugin needs (server/keys.js). A key goes
// in and is never given back: what you see is whether it is there.
import { refuse, result } from '../router.js';
import { t } from '../../public/i18n.js';

export function workshopRoutes(route, { workshop, plugins, keys }) {
  const one = '/v1/drafts/:id([a-z][a-z0-9-]{1,39})';
  route('GET', '/v1/drafts', () => ({ drafts: workshop.list() }));
  route('POST', `${one}/build`, ({ params }) => result(workshop.build(params.id)));
  route('POST', `${one}/on`, async ({ params }) => result(await workshop.turnOn(params.id)));
  route('DELETE', one, async ({ params }) => result(await workshop.drop(params.id)));

  const key = '/v1/keys/:plugin([a-z][a-z0-9-]{1,39})/:key([a-z][a-z0-9-]{0,39})';
  // only a key that somebody asks for, by its name
  const asked = ({ plugin, key: id }) => !!(plugins.found.get(plugin)?.manifest?.needs || workshop.needsOf(plugin))?.keys?.some((x) => x.id === id);
  const change = (how) => async ({ params, body }) => {
    if (!asked(params)) return refuse(404, t('keys.err.unknown', { key: params.key }));
    const out = await how(params, body);
    if (out.ok) { plugins.keysChanged(params.plugin); workshop.changed(); }
    return result(out);
  };
  route('PUT', key, change(async ({ plugin, key: id }, body) => keys.set(plugin, id, (await body()).value)));
  route('DELETE', key, change(({ plugin, key: id }) => keys.remove(plugin, id)));
}
