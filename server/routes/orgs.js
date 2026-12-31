// The organizations (server/domain/orgs.js): which there are, who is in each one and who reports to whom.
import { refuse, result } from '../router.js';
import { t } from '../../public/i18n.js';

export function orgRoutes(route, { orgs }) {
  const one = '/v1/organizations/:id(o-[\\w-]+)', who = `${one}/members/:character`;
  route('GET', '/v1/organizations', () => ({ orgs: orgs.list(), projects: orgs.projects(), people: orgs.people() }));
  route('POST', '/v1/organizations', async ({ body }) => result(orgs.create(await body()), 201));
  route('GET', one, ({ params }) => { const org = orgs.get(params.id); return org ? { org } : refuse(404, t('orgs.err.unknown')); });
  // another name, or which projects are its own
  route('PATCH', one, async ({ params, body }) => { const b = await body(); return result(b?.projects === undefined ? orgs.rename(params.id, b) : orgs.own(params.id, b.projects)); });
  route('DELETE', one, ({ params }) => result(orgs.remove(params.id)));
  // (whose the character is, `owner`, is never read from here: the office says it)
  route('POST', `${one}/members`, async ({ params, body }) => result(orgs.join(params.id, await body()), 201));
  route('PATCH', who, async ({ params, body }) => result(orgs.change(params.id, params.character, await body())));
  route('DELETE', who, ({ params }) => result(orgs.leave(params.id, params.character)));
}
