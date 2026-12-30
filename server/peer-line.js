// The way to another office (server/domain/peers.js): a call to its guests' door (server/guest-door.js), over the internet or
// on this computer, and what is brought from it. The key goes in a header and never to another address (a redirect is refused);
// what is too long, slow or not what was asked for is the same as no answer. It never throws.
import fs from 'node:fs';
import path from 'node:path';
import { GIVEN } from './domain/guests.js';

const WAIT_MS = 20_000, TEXT = 1024 * 1024, FILE = 6 * 1024 * 1024;

async function readAll(res, max) {
  const parts = [];
  let size = 0;
  for await (const c of res.body || []) { size += c.length; if (size > max) throw new Error('too large'); parts.push(c); }
  return Buffer.concat(parts);
}

export async function peerLine({ base, token, method = 'GET', path: at, body, file = false }, { fetch: f = globalThis.fetch, wait = WAIT_MS } = {}) {
  try {
    const res = await f(`${base}${at}`, { method, redirect: 'error', headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(wait) });
    const raw = await readAll(res, file ? FILE : TEXT);
    if (file) return { ok: res.ok, status: res.status, body: raw };
    let said = null;
    try { said = JSON.parse(raw.toString('utf8')); } catch { /* not an office's words */ }
    return { ok: res.ok && said?.ok === true, status: res.status, body: said };
  } catch { return { ok: false, off: true, status: 0, body: null }; }
}

/** Keeps what was brought in a folder of its work: → its path, or null. Its name comes from elsewhere: only its last part, plain. */
export const keeper = (dir) => (work, name, bytes) => {
  const plain = path.basename(String(name).replace(/\\/g, '/')).replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-100);
  if (!dir || !GIVEN.test(plain) || !/^[\w-]+$/.test(work)) return null;
  try {
    const to = path.join(dir, work);
    fs.mkdirSync(to, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(to, plain), bytes, { mode: 0o600 });
    return path.join(to, plain);
  } catch { return null; }
};
