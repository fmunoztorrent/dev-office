// The antenna's relay: a small program you put on the internet so that what runs outside your machine can reach
// your office without opening any port on it. Claude Duet (or any MCP client) connects to it as a remote MCP
// connector; remote sessions (Claude Code in the cloud) send it their hooks' events; and your office connects to
// it from the inside (outbound, long-polling) and takes what arrived. It is one cable of the office's switch: a
// data source of kind `relay` (server/antenna.js is the office's side).
//
// It is a web-standard handler (Request → Response) with no dependencies, so it runs on Node (≥ 22), Deno or
// Bun; `serveRelay` is its Node server (`dev-team-office relay`). Everything it holds is in memory, in one
// process: run a single instance. It never runs anything: it only keeps a short queue and hands it over.
//
// Three keys, each for one side, never in a log (they go in the path, as remote MCP connectors without OAuth do):
//   /m/<connector key>          the MCP connector (Streamable HTTP, JSON answers): Duet's tools
//   /e/<events key>/v1/…        what a remote session's hooks post (DEV_TEAM_OFFICE_URL=https://…/e/<events key>)
//   /o/<office key>/…           the office: next (long poll), status (what it is doing), answer (a request's fate)
//
//   /g/…                        your guests' page and what it asks for, only while the office says somebody is invited.
//                               It has no key here: theirs goes in a header, and only the office knows whether it is good.
//                               Each call is handed to the office and its answer handed back; nothing of it is kept.
//
// A request (office_request) never runs by itself: the office shows it and you accept or discard it.

import http from 'node:http';

export const RELAY_VERSION = '1';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const LIMITS = { body: 256 * 1024, queue: 500, ttlMs: 24 * 3600_000, waitMs: 25_000, text: 4000, call: 16_000, reply: 8 * 1024 * 1024, calls: 30, callMs: 15_000, awayMs: 60_000 };
/** The hook routes a remote session may post (the rest of the office's API stays on your machine). */
const EVENT_ROUTE = /^\/v1\/(events(\/[\w.-]{1,40})?|hooks\/claude-code)$/;

/** What goes with everything a guest gets: nothing from elsewhere runs there, and their address is told to nobody. */
const GUEST_HEADERS = {
  'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/** Compares two keys in constant time (a wrong key takes as long as a right one). */
function same(a, b) {
  a = String(a ?? ''); b = String(b ?? '');
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0 && a.length > 0;
}

/** A new key: 32 random bytes in base64url. */
export const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const clip = (s, n = LIMITS.text) => String(s ?? '').trim().slice(0, n);

/** The tools Duet (or any MCP client) gets. */
const TOOLS = [
  {
    name: 'office_status',
    title: 'What the office is doing',
    description: "What the user's Dev Team Office is doing now: which agents are working, on what, and what waits for the user. It is what the office last told this relay (with how long ago).",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'office_report',
    title: 'Tell the office',
    description: "Tells the user's office what you are doing or what happened (one line, in plain words): it shows in its log. Use it to keep the office in the loop of work you do outside it.",
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'What you are doing or what happened, in one line' }, project: { type: 'string', description: 'Optional: the project or repository it is about' } }, required: ['text'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'office_request',
    title: 'Ask the office for work',
    description: "Asks the user's office for a piece of work (a brief: what to do, in plain words). Nothing runs by itself: the user sees it in the office and accepts or discards it; when accepted, the office's manager sends it to the right agent. Returns the request id; check it with office_request_status.",
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'What should be done, as you would brief a teammate' }, project: { type: 'string', description: 'Optional: the project or repository it is for' } }, required: ['text'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'office_request_status',
    title: 'A request to the office',
    description: 'Whether the user accepted or discarded a request made with office_request (pending until they decide), and what the office said.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'The id office_request returned' } }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

/**
 * The relay. `keys`: { office, connector, events } (each one required). Returns { fetch(request) → Response,
 * state() } — `state` is for the tests.
 */
export function createRelay({ keys = {}, now = () => Date.now(), limits = {} } = {}) {
  for (const k of ['office', 'connector', 'events']) if (!keys[k] || String(keys[k]).length < 16) throw new Error(`the relay needs its ${k} key (16 characters or more)`);
  const L = { ...LIMITS, ...limits };
  const queue = [];               // { seq, at, type: event | report | request, … }
  let seq = 0;
  let waiters = [];               // the office's long polls waiting for something
  let status = null;              // { at, text, data }: what the office last told
  let officeSeen = 0;             // when the office last asked
  const requests = new Map();     // id → { id, at, text, project, from, status, note, decidedAt }
  let guests = false;             // whether the office takes guests now
  let calls = [];                 // what guests asked for that the office has not taken yet
  const held = new Map();         // call id → its answer's way back
  const clients = new Map();      // MCP session id → client name

  const prune = () => {
    const old = now() - L.ttlMs;
    while (queue.length && (queue.length > L.queue || queue[0].at < old)) queue.shift();
    for (const [id, r] of requests) if (r.at < old) requests.delete(id);
    if (clients.size > 200) clients.delete(clients.keys().next().value);
  };
  const wake = () => { const w = waiters; waiters = []; for (const resolve of w) resolve(); };
  const push = (item) => {
    queue.push({ seq: ++seq, at: now(), ...item });
    prune();
    wake();
    return seq;
  };

  async function readBody(req, most = L.body) {
    const len = Number(req.headers.get('content-length') || 0);
    if (len > most) return { error: 413 };
    const text = await req.text();
    if (text.length > most) return { error: 413 };
    if (!text.trim()) return { value: {} };
    try { return { value: JSON.parse(text) }; } catch { return { error: 400 }; }
  }

  // ---- the office's side: what arrived after `after`, waiting up to `wait` seconds for something
  async function next(url) {
    officeSeen = now();
    guests = url.searchParams.get('guests') === '1';
    const after = Number(url.searchParams.get('after') || 0);
    const wait = Math.min(Math.max(Number(url.searchParams.get('wait') ?? 25), 0), L.waitMs / 1000) * 1000;
    // the relay restarted (its seq went back): everything it has is new
    const from = after > seq ? 0 : after;
    let items = queue.filter((x) => x.seq > from);
    if (!items.length && !calls.length && wait > 0) {
      await new Promise((resolve) => {
        const timer = setTimeout(() => { waiters = waiters.filter((w) => w !== done); resolve(); }, wait);
        const done = () => { clearTimeout(timer); resolve(); };
        waiters.push(done);
      });
      items = queue.filter((x) => x.seq > from);
    }
    officeSeen = now();
    const taken = calls; calls = [];
    return json(200, { ok: true, seq, items, restarted: after > seq, guests, calls: taken });
  }

  // ---- a guest's side: their call goes to the office and waits here for its answer
  async function guest(req, sub) {
    const no = (status, en, es) => (sub === '/' ? new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Dev Team Office</title><p style="font:18px/1.5 system-ui;max-width:28em;margin:20vh auto;padding:0 24px">${en}<br>${es}`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
      : json(status, { ok: false, offline: true, error: `${en} ${es}` }));
    if (now() - officeSeen > L.awayMs) return no(503, 'The office is closed now. Try again later.', 'La oficina está cerrada ahora. Prueba más tarde.');
    if (held.size >= L.calls) return no(503, 'Too many people at once. Try again in a moment.', 'Hay mucha gente a la vez. Prueba en un momento.');
    let body = '';
    if (req.method === 'POST') { body = await req.text(); if (body.length > L.call) return json(413, { ok: false, error: 'too large' }); }
    const id = crypto.randomUUID(), token = clip(/^Bearer (\S+)$/.exec(req.headers.get('authorization') || '')?.[1], 100);
    const out = await new Promise((resolve) => {
      const timer = setTimeout(() => { held.delete(id); calls = calls.filter((c) => c.id !== id); resolve(null); }, L.callMs);
      held.set(id, (r) => { clearTimeout(timer); held.delete(id); resolve(r); });
      calls.push({ id, method: req.method, path: sub, token, body });
      wake();
    });
    if (!out) return no(504, 'The office did not answer. Try again.', 'La oficina no contestó. Prueba otra vez.');
    return new Response(Uint8Array.from(atob(out.body), (c) => c.charCodeAt(0)), { status: out.status, headers: { ...GUEST_HEADERS, 'content-type': out.type } });
  }

  // ---- MCP (Streamable HTTP, JSON answers only)
  function tool(name, args = {}, from) {
    const text = (s) => ({ content: [{ type: 'text', text: s }] });
    const fail = (s) => ({ content: [{ type: 'text', text: s }], isError: true });
    if (name === 'office_status') {
      if (!status) return text(officeSeen ? 'The office is connected but has not said what it is doing yet.' : 'The office has not connected to this relay yet (is the antenna plugged in?).');
      const mins = Math.round((now() - status.at) / 60_000);
      const away = now() - officeSeen > 2 * 60_000 ? ` (the office has not connected for ${Math.round((now() - officeSeen) / 60_000)} min: it may be off)` : '';
      return text(`${status.text}\n\n(told ${mins ? `${mins} min ago` : 'just now'})${away}`);
    }
    if (name === 'office_report') {
      const t = clip(args.text, 500);
      if (!t) return fail('Say what you are doing (text).');
      push({ type: 'report', text: t, project: clip(args.project, 120) || null, from });
      return text('Told the office: it shows in its log.');
    }
    if (name === 'office_request') {
      const t = clip(args.text);
      if (!t) return fail('Say what should be done (text).');
      const id = `r${now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
      const r = { id, at: now(), text: t, project: clip(args.project, 120) || null, from, status: 'pending', note: null };
      requests.set(id, r);
      push({ type: 'request', id, text: r.text, project: r.project, from });
      return text(`Request ${id} sent. Nothing runs until the user accepts it in the office; check it with office_request_status.`);
    }
    if (name === 'office_request_status') {
      const r = requests.get(String(args.id || ''));
      if (!r) return fail(`There is no request ${args.id || ''} (they are kept for a day).`);
      return text(`${r.id}: ${r.status}${r.note ? ` · ${r.note}` : ''}`);
    }
    return fail(`Unknown tool: ${name}`);
  }

  async function mcp(req) {
    if (req.method === 'GET') return new Response(null, { status: 405, headers: { allow: 'POST, DELETE' } });
    if (req.method === 'DELETE') { clients.delete(req.headers.get('mcp-session-id')); return new Response(null, { status: 204 }); }
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST, DELETE' } });
    const b = await readBody(req);
    if (b.error) return json(b.error, { jsonrpc: '2.0', id: null, error: { code: -32700, message: b.error === 413 ? 'Too large' : 'Parse error' } });
    const sid = req.headers.get('mcp-session-id');
    const one = (m) => {
      if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32600, message: 'Invalid request' } };
      if (m.id === undefined) return null; // a notification
      const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result });
      switch (m.method) {
        case 'initialize': {
          const v = PROTOCOLS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : PROTOCOLS[0];
          return ok({ protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'dev-team-office-antenna', title: 'Dev Team Office (antenna)', version: RELAY_VERSION }, instructions: "The user's Dev Team Office: a live office that shows their coding agents at work. office_status says what it is doing; office_report tells it what you do; office_request asks it for work, which the user accepts or discards there." });
        }
        case 'ping': return ok({});
        case 'tools/list': return ok({ tools: TOOLS });
        case 'tools/call': return ok(tool(m.params?.name, m.params?.arguments || {}, clients.get(sid) || 'remote'));
        default: return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } };
      }
    };
    const batch = Array.isArray(b.value);
    const msgs = batch ? b.value : [b.value];
    const headers = {};
    const init = msgs.find((m) => m?.method === 'initialize');
    if (init) {
      const id = crypto.randomUUID();
      clients.set(id, clip(init.params?.clientInfo?.name, 40) || 'remote');
      headers['mcp-session-id'] = id;
    }
    const out = msgs.map(one).filter(Boolean);
    if (!out.length) return new Response(null, { status: 202, headers });
    return json(200, batch ? out : out[0], headers);
  }

  async function fetch(req) {
    const url = new URL(req.url);
    const parts = url.pathname.split('/').filter(Boolean);
    if (!parts.length) return json(200, { ok: true, relay: 'dev-team-office', version: RELAY_VERSION });
    const [area, key, ...rest] = parts;
    const sub = '/' + rest.join('/');
    // the connector (Duet): /m/<key> (or /m/<key>/mcp)
    if (area === 'm' && same(key, keys.connector) && (sub === '/' || sub === '/mcp')) return mcp(req);
    // a remote session's hooks: /e/<key>/v1/events/<source>, /e/<key>/v1/hooks/claude-code
    if (area === 'e' && same(key, keys.events) && EVENT_ROUTE.test(sub)) {
      if (req.method !== 'POST') return json(405, { ok: false, error: 'POST only' });
      const b = await readBody(req);
      if (b.error) return json(b.error, { ok: false, error: b.error === 413 ? 'too large' : 'not JSON' });
      push({ type: 'event', route: sub, payload: b.value });
      return json(200, { ok: true, accepted: 1, relayed: true });
    }
    // a guest: /g/… (with nobody invited there is no such thing)
    if (area === 'g' && guests && ['GET', 'POST'].includes(req.method)) return key || url.pathname.endsWith('/') ? guest(req, url.pathname.slice(2)) : new Response(null, { status: 308, headers: { location: `${url.pathname}/` } });
    // the office: /o/<key>/next, …/status, …/answer, and for the guests …/guests and …/reply
    if (area === 'o' && same(key, keys.office)) {
      if (sub === '/next' && req.method === 'GET') return next(url);
      if (sub === '/status' && req.method === 'POST') {
        const b = await readBody(req);
        if (b.error) return json(b.error, { ok: false });
        officeSeen = now();
        status = { at: now(), text: clip(b.value.text, 8000) || 'The office is on, with nothing to tell.' };
        return json(200, { ok: true });
      }
      if (sub === '/guests' && req.method === 'POST') {
        const b = await readBody(req);
        if (b.error) return json(b.error, { ok: false });
        guests = b.value.open === true;
        return json(200, { ok: true });
      }
      if (sub === '/reply' && req.method === 'POST') {
        const b = await readBody(req, L.reply), r = b.value;
        if (b.error) return json(b.error, { ok: false });
        const back = held.get(String(r.id || ''));
        if (!back) return json(404, { ok: false, error: 'no such call' });
        const good = Number.isInteger(r.status) && r.status >= 200 && r.status < 600 && typeof r.type === 'string' && /^[\w/+.-]+(; charset=utf-8)?$/.test(r.type) && typeof r.body === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(r.body);
        back(good ? r : { status: 502, type: 'application/json', body: btoa('{"ok":false}') });
        return json(200, { ok: true });
      }
      if (sub === '/answer' && req.method === 'POST') {
        const b = await readBody(req);
        if (b.error) return json(b.error, { ok: false });
        const r = requests.get(String(b.value.id || ''));
        if (!r) return json(404, { ok: false, error: 'no such request' });
        if (!['accepted', 'discarded', 'failed'].includes(b.value.status)) return json(400, { ok: false, error: 'status: accepted, discarded or failed' });
        Object.assign(r, { status: b.value.status, note: clip(b.value.note, 300) || null, decidedAt: now() });
        return json(200, { ok: true, request: r });
      }
    }
    // a wrong key and a wrong path answer the same
    return json(404, { ok: false, error: 'not found' });
  }

  return { fetch, state: () => ({ seq, queue: [...queue], status, requests: [...requests.values()], waiting: waiters.length, held: held.size }) };
}

/** The relay as a Node server. Returns { server, url, close() }. */
export function serveRelay({ port = 8787, host = '0.0.0.0', keys, log = () => {} } = {}) {
  const relay = createRelay({ keys });
  // (only the office's own answers to a guest may be big: an image)
  const most = (url) => (same(url, `/o/${encodeURIComponent(keys.office)}/reply`) ? LIMITS.reply : LIMITS.body);
  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      let size = 0;
      for await (const c of req) { size += c.length; if (size > most(req.url) + 1) break; chunks.push(c); }
      const proto = req.headers['x-forwarded-proto'] || 'http';
      const request = new Request(`${proto}://${req.headers.host || 'relay'}${req.url}`, {
        method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'),
        ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Buffer.concat(chunks) }),
      });
      const out = await relay.fetch(request);
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(Buffer.from(await out.arrayBuffer()));
      // never the path: it carries a key
      log(`${req.method} ${out.status}`);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'relay error' }));
      log(`error: ${err.message}`);
    }
  });
  server.requestTimeout = 60_000;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const a = server.address();
      resolve({ server, relay, url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${a.port}`, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) });
    });
  });
}
