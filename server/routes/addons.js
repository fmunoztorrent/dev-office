// The engines that draw the office and the themes of its people (server/addons.js), what the browser loads of them, and
// where more of them come from: your repositories and folders (server/marketplaces.js).
import { refuse, result } from '../router.js';
import { serveFile } from '../http.js';
import { t } from '../../public/i18n.js';

export function addonRoutes(route, { store, prefs, engines, themes, addonsChanged, changeAddon }) {
  const ID = ':id([a-z][a-z0-9-]+)';
  for (const [type, list] of [['engine', engines], ['theme', themes]]) {
    route('GET', `/v1/${type}s`, () => ({ [`${type}s`]: list() }));
    route('POST', `/v1/${type}s/scan`, () => { store.addons.scan(); addonsChanged(); return { engines: engines(), themes: themes() }; });
    route('PUT', `/v1/${type}s/${ID}`, async ({ params, body }) => result(changeAddon(type, params.id, await body())));
    route('GET', `/${type}s/${ID}/:file(.+)`, ({ params, res }) => { const f = store.addons.file(type, params.id, params.file); return f ? serveFile(f, res) : refuse(404, t('err.notFound')); });
  }

  const market = () => store.marketplaces;
  const changed = (out) => result(out.ok ? { ...out, marketplaces: market().list(prefs().lang) } : out);
  route('GET', '/v1/marketplaces', () => ({ marketplaces: market().list(prefs().lang) }));
  route('POST', '/v1/marketplaces', async ({ body }) => changed(await market().add((await body()).source)));
  route('DELETE', `/v1/marketplaces/${ID}`, ({ params }) => changed(market().remove(params.id)));
  route('POST', `/v1/marketplaces/${ID}/update`, async ({ params }) => changed(await market().update(params.id)));
  route('POST', `/v1/marketplaces/${ID}/install`, async ({ params, body }) => { const b = await body(), out = market().install(params.id, b.type, b.id); if (out.ok) addonsChanged(); return changed(out); });
}
