// The guests (server/domain/guests.js): your side, who you invited and what waits for your yes; and theirs on this
// computer, /g/, which only hands the call to their door (server/guest-door.js).
import { result } from '../router.js';
import { DOOR_HEADERS } from '../guest-door.js';

/** @param guestUrl  () => { here, outside }: where the door is, on this computer and (null: nowhere) on the internet */
export function guestRoutes(route, { guests, links, guestDoor, guestUrl }) {
  const one = '/v1/invitations/:id(g-[\\w-]+)';
  // the link, this once: the key goes after the #, which a browser never sends to anyone
  const linked = ({ token, ...out }) => { const { here, outside } = guestUrl(); return token ? { ...out, link: `${outside || here}/g/#${token}`, outside: !!outside } : out; };

  route('GET', '/v1/invitations', () => ({ invitations: guests.list(), asks: guests.waiting(), offers: guests.offers(), outside: !!guestUrl().outside }));
  route('POST', '/v1/invitations', async ({ body }) => result(linked(links.invite(await body())), 201));
  route('PATCH', one, async ({ params, body }) => result(guests.change(params.id, await body())));
  route('DELETE', one, ({ params }) => result(links.remove(params.id)));
  route('POST', `${one}/link`, ({ params }) => result(linked(guests.renew(params.id))));
  route('POST', `${one}/close`, ({ params }) => result(guests.close(params.id)));
  route('POST', '/v1/invitations/asks/:id(q-[\\w-]+)/:how(accept|decline)', ({ params }) => result(guests.decide(params.id, params.how === 'accept')));

  route('GET POST', '/g/:path(.*)', async ({ req, res, params, text }) => {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1] || '';
    const out = guestDoor({ method: req.method, path: `/${params.path}`, token, body: req.method === 'POST' ? await text() : '' });
    res.writeHead(out.status, { ...DOOR_HEADERS, 'content-type': out.type });
    res.end(out.body);
  });
}
