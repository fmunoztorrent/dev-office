// The end-to-end tests, watched (server/e2e.js): the Playwright reporter tells, the screen asks.
import { refuse, result } from '../router.js';
import { streamFile } from '../http.js';
import { t } from '../../public/i18n.js';

export function e2eRoutes(route, { e2e }) {
  const unknown = () => refuse(404, t('e2e.unknown'));
  const run = '/v1/e2e/:id([\\w.-]+)';
  route('GET', '/v1/e2e', () => ({ runs: e2e.list() }));
  route('POST', '/v1/e2e', async ({ body }) => result(e2e.receive(await body())));
  route('GET', run, ({ params }) => { const r = e2e.get(params.id); return r ? { run: r } : unknown(); });
  route('DELETE', run, ({ params }) => result(e2e.remove(params.id)));
  const file = ({ params: { id, test, what, n }, res }) => {
    const f = e2e.file(id, test, what, n ?? 0);
    if (!f) return unknown();
    streamFile(f.path, res, { type: f.type, cache: 'private, max-age=3600' });
  };
  route('GET', `${run}/:test(\\d+)/:what(frame|video|shot)`, file);
  route('GET', `${run}/:test(\\d+)/:what(frame|video|shot)/:n(\\d+)`, file);
}
