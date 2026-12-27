// The recommended tasks (server/ideas): what there is to do, giving one, and saying it is not wanted.
import { result } from '../router.js';

/**
 * @param ideas    the desk (server/ideas/index.js)
 * @param valid    (id) => the office asked for, or the one being watched
 * @param more     (office) => asks an agent for more ({ ok, found }): the only thing here that spends
 * @param ready    (office) => { projects, agents }: whether there is somewhere to work and someone to do it
 */
export function ideasRoutes(route, { ideas, valid, ready, more }) {
  route('GET', '/v1/ideas', async ({ q }) => {
    const office = valid(q('office'));
    return { ok: true, office, ...ready(office), ideas: ideas.list({ office, role: q('role') || null }) };
  });
  route('POST', '/v1/ideas/assign', async ({ body }) => {
    const b = await body();
    return result(await ideas.assign(valid(b.office), String(b.id || ''), { role: b.role || null }));
  });
  route('POST', '/v1/ideas/dismiss', async ({ body }) => {
    const b = await body();
    return result(ideas.dismiss(valid(b.office), String(b.id || '')));
  });
  route('POST', '/v1/ideas/more', async ({ body }) => result(await more(valid((await body()).office))));
}
