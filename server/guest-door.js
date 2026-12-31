// The guests' door: what someone from outside may ask of this office, whatever way they come. It takes a plain call and
// gives a plain answer, so the way in is an adapter and nothing here changes with it: this computer's own server
// (server/routes/guests.js), a relay on the internet (server/antenna.js), or an app of a phone tomorrow.
//
//   door({ method, path, token, body }) → { status, type, body }      `body`: text in, text or bytes out
//
//   GET  /                              the page (public/guest), without a key: it is the same for everyone
//   GET  /v1/me                         who they are, whom they may ask for what, and their requests
//   POST /v1/asks                       { character, can, text, ref? }   (the same `ref`: the same request)
//   GET  /v1/asks/<id>                  one of theirs
//   POST /v1/asks/<id>/answer           { text } or { skip: true }
//   POST /v1/asks/<id>/cancel
//   GET  /v1/asks/<id>/files/<n>        a file of a result, to look at or read
//
// The key goes in a header, never in an address. Anything else, and any key that is not good, is the same «not found».

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { askFor, roomFor } from './domain/outside.js';
import { getLanguage, t } from '../public/i18n.js';

const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'guest');
const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/guest.js': ['guest.js', 'text/javascript; charset=utf-8'], '/guest.css': ['guest.css', 'text/css; charset=utf-8'] };
const WORDS = ['hello', 'what', 'write', 'send', 'yours', 'none', 'nobody', 'auto', 'asksFirst', 'left', 'answer', 'decide', 'cancel', 'now', 'failed', 'fileThere', 'offline', 'badLink', 'doing', 'quiet', 'nowOn', 'before'];
const STATES = ['waiting', 'working', 'asking', 'done', 'failed', 'cancelled', 'declined'];
export const DOOR = Object.freeze({ body: 16_000, file: 5 * 1024 * 1024 });

/** What goes with every answer: nothing from elsewhere runs on the page, and its address is told to nobody. */
export const DOOR_HEADERS = Object.freeze({
  'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
});

const json = (status, body) => ({ status, type: 'application/json', body: JSON.stringify(body) });
const said = (role, out, good = 200) => (out.ok ? json(good, { ok: true, ask: askFor(role, out.ask) }) : json(out.status || 400, { ok: false, error: out.error }));

/** @param guests  server/domain/guests.js */
export function guestDoor(guests) {
  // (`door`: it is the office that says no, and not whatever is between it and them)
  const nothing = () => json(404, { ok: false, door: true, error: t('guests.page.badLink') });
  return ({ method, path: at, token, body = '' } = {}) => {
    try {
      if (!guests.any) return nothing();
      if (method === 'GET' && Object.hasOwn(FILES, String(at))) { const [file, type] = FILES[at]; return { status: 200, type, body: fs.readFileSync(path.join(PAGE, file), 'utf8') }; }
      const guest = guests.enter(token);
      if (!guest || typeof at !== 'string') return nothing();
      const { role } = guest;
      if (method === 'GET' && at === '/v1/me') {
        const words = Object.fromEntries([...WORDS.map((k) => [k, t(`guests.page.${k}`)]), ...STATES.map((s) => [s, t(`guests.status.${s}`)])]);
        return json(200, { ok: true, lang: getLanguage(), words, ...roomFor(role, guest.room()) });
      }
      const [, id, what, n] = /^\/v1\/asks\/(q-[\w-]{1,40})\/(answer|cancel|files)(?:\/(\d{1,3}))?$/.exec(at) || [];
      if (method === 'GET' && what === 'files' && n !== undefined) {
        const f = guest.file(id, n);
        return f && fs.statSync(f.file).size <= DOOR.file ? { status: 200, type: f.type, body: fs.readFileSync(f.file) } : nothing();
      }
      const single = method === 'GET' && /^\/v1\/asks\/(q-[\w-]{1,40})$/.exec(at);
      if (single) { const ask = guest.one(single[1]); return ask ? json(200, { ok: true, ask: askFor(role, ask) }) : nothing(); }
      if (method !== 'POST') return nothing();
      if (body.length > DOOR.body) return json(413, { ok: false, error: t('err.tooLarge') });
      let b;
      try { b = JSON.parse(body || '{}'); } catch { b = null; }
      if (!b || typeof b !== 'object' || Array.isArray(b)) return json(400, { ok: false, error: t('guests.err.words') });
      if (at === '/v1/asks') return said(role, guest.ask(b), 201);
      if (what === 'answer' && n === undefined) return said(role, guest.answer(id, b));
      if (what === 'cancel' && n === undefined) return said(role, guest.cancel(id));
      return nothing();
    } catch { return json(500, { ok: false, error: t('guests.page.offline') }); }
  };
}
