// The other offices you are connected to (server/domain/peers.js): which there are, connecting with a link, and leaving.
// Neither the link nor its key is ever given back.
import { result } from '../router.js';

const FRESH_MS = 8000; // who looks at them wants how they are now, not how they were

export function peerRoutes(route, { peers }) {
  const one = '/v1/peers/:id(p-[\\w-]+)';
  route('GET', '/v1/peers', () => { peers.refreshAll(FRESH_MS).catch(() => {}); return { offices: peers.list() }; });
  route('POST', '/v1/peers', async ({ body }) => result(await peers.connect(await body()), 201));
  // a name, a new link, or both
  route('PATCH', one, async ({ params, body }) => { const b = await body(); return result(b?.link ? await peers.connect(b, params.id) : peers.rename(params.id, b || {})); });
  route('DELETE', one, async ({ params }) => result(await peers.remove(params.id)));
}
