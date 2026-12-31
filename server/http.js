// The office's door, apart from what it answers (server/routes): who may come in from a browser, reading what a request
// brings, sending files and small pages, and the Unix socket only your user can open.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError, sendJson } from './router.js';
import { t } from '../public/i18n.js';

export const MAX_BODY = 16 * 1024 * 1024; // PostToolUse carries the tool's full result
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary' };
export const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** A request's address, or null when it is not one (`//`): a bad address must never take the office down. */
export const urlOf = (req) => { try { return new URL(req.url, 'http://localhost'); } catch { return null; } };

// A website open in your browser must not be able to read or inject events into the office:
// foreign Hosts (DNS rebinding) and Origins from other sites are rejected. Non-browser clients
// (curl, hooks, plugins) send no Origin and pass.
export function checkBrowserAccess(req, boundHost, port) {
  const hostHeader = req.headers.host || '';
  const hostname = hostHeader.replace(/:\d+$/, '');
  if (LOOPBACK.has(boundHost) && hostname && !LOOPBACK.has(hostname)) throw new HttpError(403, t('err.hostDenied'));
  const origin = req.headers.origin;
  if (!origin) return;
  try {
    const o = new URL(origin);
    if (o.host === hostHeader) return; // the web view itself
    if (LOOPBACK.has(o.hostname) && Number(o.port || 80) === port) return;
  } catch { /* invalid origin */ }
  throw new HttpError(403, t('err.originDenied'));
}

function readBytes(req, most = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > most) { reject(new HttpError(413, t('err.tooLarge'))); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
/** A request's body as text. */
export const readText = async (req) => (await readBytes(req)).toString('utf8');
/** A request's JSON: an empty body is `{}`, and one that is not JSON is a 400 that says what is wrong. */
export async function readJson(req) {
  const raw = await readText(req);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch (err) { throw new HttpError(400, err.message); }
}

/** What a route gets to read its request with (server/router.js). */
export const requestOf = (req, res, url) => ({
  req, res, url, path: url.pathname, q: (k) => url.searchParams.get(k) || undefined,
  body: () => readJson(req), text: () => readText(req), bytes: (most) => readBytes(req, most),
});

/** Whether an office can take this address, before it touches its data: rejects like listening would (EADDRINUSE). */
export const checkPort = (port, host) => new Promise((resolve, reject) => {
  const probe = net.createServer().once('error', reject);
  probe.listen(port, host, () => probe.close(() => resolve()));
});

export function serveFile(file, res, cache = 'no-cache') {
  fs.readFile(file, (err, data) => {
    if (err) return sendJson(res, 404, { ok: false, error: 'not found' });
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': cache });
    res.end(data);
  });
}
/** A file of the game (public/), and nothing outside it. */
export function serveStatic(pathname, res) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) return sendJson(res, 403, { ok: false });
  return serveFile(file, res);
}
/** A file that may be big (a video, an image an agent delivered), piece by piece. */
export function streamFile(file, res, { type, cache = 'no-cache' }) {
  res.writeHead(200, { 'content-type': type, 'content-length': fs.statSync(file).size, 'cache-control': cache });
  fs.createReadStream(file).pipe(res);
}

/** A small page for the browser (the sign-in's way back), in the office's language. */
export function servePage(res, status, title, text, close = '') {
  const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><body style="font:16px system-ui;background:#1d2230;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><main style="max-width:32em;text-align:center"><h1 style="font-size:20px">${esc(title)}</h1><p>${esc(text)}</p>${close ? `<p style="opacity:.7">${esc(close)}</p>` : ''}</main>`);
}

// Only your user can open the Unix socket (0600) and it does not clash with other ports.
export async function listenUnix(server, file) {
  // macOS limits a socket path to 104 bytes (sun_path).
  if (Buffer.byteLength(file) > 103) throw new Error(t('server.socketTooLong'));
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  if (fs.existsSync(file)) {
    const alive = await new Promise((resolve) => {
      const c = net.connect(file, () => { c.destroy(); resolve(true); });
      c.on('error', () => resolve(false));
    });
    if (alive) throw new Error(t('server.socketBusy'));
    fs.rmSync(file, { force: true }); // left over from a run that did not close properly
  }
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(file, () => { server.off('error', reject); resolve(); });
  });
  fs.chmodSync(file, 0o600);
}
