// The office's HTTP routes as a table. Each feature brings its own (server/routes/<feature>.js) and nothing else has
// to change to add one: it says its method, its path and what it answers, and it can be taken out the same way.
//
//   export function ideasRoutes(route, { ideas }) {
//     route('GET', '/v1/ideas', ({ q }) => ({ ideas: ideas.list({ office: q('office') }) }));
//     route('POST', '/v1/ideas/:id/assign', async ({ params, body }) => ideas.assign(params.id, await body()));
//   }
//
// What a handler gets: { req, res, url, path, params, q(key), body(), text(), bytes(max) }. What it returns is the answer:
//   an object    its JSON. `ok: false` is a failure: 400, or its own `status`; { ok: true } is added when it says nothing
//   reply(…)     another status, or something that is not JSON
//   undefined    it answered by itself (a file, a stream)
// A handler that throws answers with the error's `status`, or 400.

import { t } from '../public/i18n.js';

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const REPLY = Symbol('reply');
/** An answer with its own status: reply(201, { … }). */
export const reply = (status, body) => ({ [REPLY]: true, status, body });
/** A no, with its status and why: refuse(404, t('err.unknownTask')). */
export const refuse = (status, error) => reply(status, { ok: false, error });
/** What the office's own functions return ({ ok, status?, … }) as an answer: `good` when it went well. */
export const result = (out, good = 200) => (out[REPLY] ? out : reply(out.ok ? good : out.status || 400, out));

export function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** '/v1/works/:id/files/:n(\\d+)' → what matches it, and the names of its parts. A part takes anything but a `/`. */
export function compile(pattern) {
  const names = [], plain = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let source = '', at = 0;
  for (const m of pattern.matchAll(/:(\w+)(?:\(([^)]*)\))?/g)) {
    names.push(m[1]);
    source += `${plain(pattern.slice(at, m.index))}(${m[2] || '[^/]+'})`;
    at = m.index + m[0].length;
  }
  return { names, re: new RegExp(`^${source}${plain(pattern.slice(at))}$`) };
}

const lent = (deps, who) => new Proxy(deps, { get(o, k) { if (!(k in o)) throw new Error(`${who || 'a feature'} needs "${String(k)}" and nobody lends it`); return o[k]; } });

export class Router {
  constructor() {
    this.list = [];       // the ones with parts in their path, in the order they came
    this.exact = new Map(); // 'GET /v1/ideas' → route: found at once
  }

  /** Adds a route ('PUT PATCH': both the same). The same method and path twice is a mistake: two features would answer the same thing. */
  route = (methods, pattern, handler) => { for (const method of methods.split(' ')) this.#add(method, pattern, handler); };

  #add(method, pattern, handler) {
    if (typeof handler !== 'function') throw new TypeError(`route ${method} ${pattern}: no handler`);
    if (this.all().some((r) => r.method === method && r.pattern === pattern)) throw new Error(`route ${method} ${pattern}: already there`);
    const r = { method, pattern, handler };
    if (pattern.includes(':')) this.list.push(Object.assign(r, compile(pattern))); else this.exact.set(`${method} ${pattern}`, r);
  }

  /** A feature's routes: fn(route, deps). It names what it needs, and what nobody lends it fails here, not on its first request. */
  use(feature, deps) { feature(this.route, lent(deps, feature.name)); return this; }

  /** Every route there is, to document them and to check who may use each one. */
  all() { return [...this.exact.values(), ...this.list]; }

  find(method, path) {
    const r = this.exact.get(`${method} ${path}`);
    if (r) return { route: r, params: {} };
    for (const x of this.list) {
      if (x.method !== method) continue;
      const m = x.re.exec(path);
      if (!m) continue;
      try { return { route: x, params: Object.fromEntries(x.names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) }; } catch { throw new HttpError(400, t('err.notFound')); }
    }
    return null;
  }

  /** Answers a request if one of its routes is the one asked for. false: it is not here. */
  async handle(ctx) {
    const hit = this.find(ctx.req.method, ctx.path);
    if (!hit) return false;
    const out = await hit.route.handler({ ...ctx, params: hit.params });
    if (out === undefined) return true;
    const { status, body } = out?.[REPLY] ? out : result({ ok: true, ...out });
    sendJson(ctx.res, status, body);
    return true;
  }
}
