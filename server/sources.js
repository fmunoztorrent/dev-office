// Data sources: the cables of the office's switch. A source is somewhere data lives (a SQLite file, a REST API,
// a command such as psql or mysql, an MCP server, a file) and reading it gives that data raw, as it comes, for
// whoever you let use it: the agents (MCP read_source, and a 🔌 line on top of their briefs), the plugins' actions
// (ctx.sources.read) and you (GET /v1/sources/<id>/read). What is done with the data is yours to decide: the
// office only plugs the cable and carries what comes through it.
//
// A source is { id, name, kind, config, plugged, office, share: { agents, plugins }, note }. Unplugged, nobody
// reads it. `office`: the department it is for (null: all of them).
//
// Keys never go in the database: a config value that is a secret (a header such as Authorization, an env
// variable named …TOKEN, a password in a URL) is written as ${VARIABLE}, and the office puts the variable's
// value there from its environment only when it reads. Reading never writes: SQLite opens read-only, a command
// runs without a shell, with a time limit and its output capped.
//
// The kinds are drivers ({ kind, fields, check, read }: plugin-sdk/index.d.ts, SourceDriver); a plugin can bring
// its own (its `sources` hook).

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { t } from '../public/i18n.js';
import { checkSource } from '../plugin-sdk/index.js';

const SOURCE_ID = /^[a-z][a-z0-9-]{1,39}$/;
/** What one read gives at most: the rest is cut (truncated: true). */
export const LIMITS = { bytes: 256 * 1024, rows: 500, ms: 15_000 };
const SECRET_NAME = /(auth|token|key|secret|pass(word)?|cookie|credential|session)/i;
const VAR = /\$\{([A-Z_][A-Z0-9_]*)\}/g;

// ---------------------------------------------------------------- secrets and variables

/** A value that holds a secret written as it is (not as ${VARIABLE}). */
const literal = (v) => typeof v === 'string' && v.trim() !== '' && !/\$\{[A-Z_][A-Z0-9_]*\}/.test(v);

/** The secrets a config writes as they are: the names of the fields, or [] (secrets are ${VARIABLE}). */
export function literalSecrets(config = {}) {
  const out = [];
  const visit = (v, name) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) { for (const [k, x] of Object.entries(v)) visit(x, k); return; }
    if (Array.isArray(v)) { v.forEach((x) => visit(x, name)); return; }
    if (typeof v !== 'string') return;
    if (SECRET_NAME.test(name) && literal(v) && !/^(GET|POST|none)$/i.test(v)) out.push(name);
    // headers written as text ("Authorization: Bearer …") and flags (--password=…), one per line
    for (const line of v.split('\n')) {
      const m = line.match(/^\s*([\w-]+)\s*:\s*(\S.*)$/) || line.match(/^\s*--?([\w-]+)=(\S.*)$/);
      if (m && SECRET_NAME.test(m[1]) && literal(m[2])) out.push(m[1]);
    }
    // a password in a URL (postgres://user:pass@host)
    if (/^[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:([^@\s]+)@/i.test(v) && literal(v.match(/:\/\/[^/\s:@]+:([^@\s]+)@/)[1])) out.push(name);
    // a key in a query string (?api_key=…)
    for (const m of v.matchAll(/[?&]([\w-]+)=([^&#\s]+)/g)) if (SECRET_NAME.test(m[1]) && literal(m[2])) out.push(name);
  };
  visit(config, '');
  return [...new Set(out)];
}

/** The variables a config needs from the environment. */
const varsOf = (config) => [...new Set([...JSON.stringify(config ?? {}).matchAll(VAR)].map((m) => m[1]))];

/** The config with each ${VARIABLE} replaced from `env`; throws naming the first that is missing. */
export function expand(config, env = process.env) {
  const missing = varsOf(config).filter((k) => env[k] === undefined);
  if (missing.length) throw new Error(t('sources.err.missingVar', { name: missing[0] }));
  const walk = (v) => (typeof v === 'string' ? v.replace(VAR, (_, k) => env[k]) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
  return walk(config);
}

// ---------------------------------------------------------------- what comes back

/** Raw data cut to the limits: text as text, JSON as data (and as rows if it is a list of objects). */
export function shape(raw, type = 'text/plain', limit = LIMITS) {
  let text = typeof raw === 'string' ? raw : Buffer.isBuffer(raw) ? raw.toString('utf8') : JSON.stringify(raw);
  let truncated = false;
  if (Buffer.byteLength(text) > limit.bytes) { text = Buffer.from(text).subarray(0, limit.bytes).toString('utf8'); truncated = true; }
  const looksJson = /json/.test(type) || /^\s*[[{]/.test(text);
  if (looksJson && !truncated) {
    try {
      const data = typeof raw === 'string' || Buffer.isBuffer(raw) ? JSON.parse(text) : raw;
      const list = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.data) ? data.data : Array.isArray(data?.items) ? data.items : null;
      const rows = list && list.every((x) => x && typeof x === 'object' && !Array.isArray(x)) ? list : null;
      return { ok: true, type: 'application/json', data, ...(rows ? { rows: rows.slice(0, limit.rows) } : {}), truncated: !!rows && rows.length > limit.rows };
    } catch { /* not JSON after all */ }
  }
  if (/csv/.test(type)) return { ok: true, type, data: text, rows: csvRows(text).slice(0, limit.rows), truncated };
  return { ok: true, type, data: text, truncated };
}

/** A CSV's rows as objects (by its header line): quoted fields with commas and "" inside. */
export function csvRows(text) {
  const lines = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); lines.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); lines.push(row); }
  const [head, ...rest] = lines.filter((r) => r.some((x) => x !== ''));
  return head ? rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))) : [];
}

// ---------------------------------------------------------------- the drivers

/** Runs a program without a shell: its stdout (capped), or an error with its stderr. */
export function run(command, args = [], { cwd, env = {}, input = null, ms = LIMITS.ms, bytes = LIMITS.bytes, signal } = {}) {
  return new Promise((resolve) => {
    let out = Buffer.alloc(0), err = '', done = false, cut = false;
    let child;
    try { child = spawn(command, args, { cwd: cwd || os.tmpdir(), env: { ...process.env, ...env }, stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); } catch (e) { resolve({ ok: false, error: e.message }); return; }
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish({ ok: false, error: t('sources.err.timeout', { s: Math.round(ms / 1000) }) }); }, ms);
    signal?.addEventListener('abort', () => { child.kill('SIGKILL'); finish({ ok: false, error: 'aborted' }); }, { once: true });
    child.stdout.on('data', (d) => { if (out.length < bytes) out = Buffer.concat([out, d]); else { cut = true; } });
    child.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    child.on('error', (e) => finish({ ok: false, error: e.code === 'ENOENT' ? t('sources.err.noCommand', { command }) : e.message }));
    child.on('close', (code) => finish(code === 0 ? { ok: true, out: out.subarray(0, bytes), truncated: cut || out.length > bytes } : { ok: false, error: (err.trim().split('\n').slice(-3).join(' ') || `exit ${code}`).slice(0, 400) }));
    if (input !== null) { child.stdin.on('error', () => {}); child.stdin.end(input); }
  });
}

const sqlite = {
  kind: 'sqlite', icon: '🗄', label: { en: 'SQLite database', es: 'Base SQLite' },
  fields: [
    { key: 'file', type: 'text', required: true, label: { en: 'Database file', es: 'Archivo de la base' }, placeholder: '~/data/app.db' },
    { key: 'query', type: 'textarea', required: true, label: { en: 'Query (read-only)', es: 'Consulta (sólo lectura)' }, placeholder: 'SELECT * FROM orders ORDER BY id DESC LIMIT 50' },
  ],
  check: (c) => (!c.file ? 'file' : !c.query ? 'query' : null),
  async read(c, q) {
    const file = String(c.file).replace(/^~(?=\/|$)/, os.homedir());
    if (!fs.existsSync(file)) return { ok: false, error: t('sources.err.noFile', { file: c.file }) };
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const stmt = db.prepare(String(q.query || c.query));
      const rows = [];
      for (const r of stmt.iterate(...(Array.isArray(q.params) ? q.params : []))) { rows.push({ ...r }); if (rows.length > LIMITS.rows) break; }
      return { ok: true, type: 'application/json', data: rows.slice(0, LIMITS.rows), rows: rows.slice(0, LIMITS.rows), truncated: rows.length > LIMITS.rows };
    } finally { db.close(); }
  },
};

const http = {
  kind: 'http', icon: '🌐', label: { en: 'REST API / URL', es: 'API REST / URL' },
  fields: [
    { key: 'url', type: 'url', required: true, label: { en: 'URL', es: 'URL' }, placeholder: 'https://api.example.com/v1/orders?limit=50' },
    { key: 'method', type: 'select', options: ['GET', 'POST'], label: { en: 'Method', es: 'Método' } },
    { key: 'headers', type: 'textarea', label: { en: 'Headers (one per line; keys as ${VARIABLE})', es: 'Cabeceras (una por línea; las claves como ${VARIABLE})' }, placeholder: 'Authorization: Bearer ${ACME_TOKEN}' },
    { key: 'body', type: 'textarea', label: { en: 'Body (POST)', es: 'Cuerpo (POST)' } },
  ],
  check: (c) => (!/^https?:\/\//.test(String(c.url || '')) ? 'url' : null),
  async read(c, q, io) {
    const url = new URL(String(c.url));
    for (const [k, v] of Object.entries(q.params || {})) url.searchParams.set(k, String(v));
    const headers = typeof c.headers === 'object' && c.headers ? { ...c.headers } : Object.fromEntries(String(c.headers || '').split('\n').map((l) => l.match(/^\s*([\w-]+)\s*:\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
    const method = c.method === 'POST' ? 'POST' : 'GET';
    const res = await io.fetch(url, { method, headers: { accept: 'application/json, text/csv, text/plain;q=0.9, */*;q=0.5', ...headers }, body: method === 'POST' ? (q.body !== undefined ? JSON.stringify(q.body) : c.body || undefined) : undefined, signal: io.signal });
    const text = await res.text();
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${text.slice(0, 200)}` };
    return shape(text, res.headers.get('content-type') || 'text/plain');
  },
};

const command = {
  kind: 'command', icon: '⌨', label: { en: 'A command (psql, mysql, any CLI)', es: 'Un comando (psql, mysql, cualquier CLI)' },
  fields: [
    { key: 'command', type: 'text', required: true, label: { en: 'Program', es: 'Programa' }, placeholder: 'psql' },
    { key: 'args', type: 'textarea', label: { en: 'Arguments (one per line)', es: 'Argumentos (uno por línea)' }, placeholder: '${DATABASE_URL}\n--csv\n-c\nSELECT * FROM orders LIMIT 50' },
    { key: 'format', type: 'select', options: ['text', 'csv', 'json'], label: { en: 'What it prints', es: 'Lo que imprime' } },
  ],
  check: (c) => (!c.command || /[\s;|&<>`$]/.test(String(c.command).replace(/^\$\{[A-Z_][A-Z0-9_]*\}$/, 'x')) ? 'command' : null),
  async read(c, q, io) {
    const args = Array.isArray(c.args) ? c.args : String(c.args || '').split('\n').filter((x) => x !== '');
    const r = await run(String(c.command), [...args, ...(Array.isArray(q.args) ? q.args.map(String) : [])], { env: c.env || {}, signal: io.signal });
    if (!r.ok) return r;
    const out = shape(r.out, c.format === 'csv' ? 'text/csv' : c.format === 'json' ? 'application/json' : 'text/plain');
    return { ...out, truncated: out.truncated || r.truncated };
  },
};

/** Postgres and MySQL are commands: their CLI, with the connection in a variable. */
export const PRESETS = {
  postgres: { kind: 'command', name: 'Postgres', config: { command: 'psql', args: ['${DATABASE_URL}', '--csv', '-c', 'SELECT now()'], format: 'csv' } },
  mysql: { kind: 'command', name: 'MySQL', config: { command: 'mysql', args: ['--defaults-extra-file=${MYSQL_DEFAULTS}', '--batch', '-e', 'SELECT NOW()'], format: 'text' } },
};

const file = {
  kind: 'file', icon: '📄', label: { en: 'A file (CSV, JSON, text)', es: 'Un archivo (CSV, JSON, texto)' },
  fields: [{ key: 'path', type: 'text', required: true, label: { en: 'File', es: 'Archivo' }, placeholder: '~/data/leads.csv' }],
  check: (c) => (!c.path ? 'path' : null),
  async read(c) {
    const p = String(c.path).replace(/^~(?=\/|$)/, os.homedir());
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) return { ok: false, error: t('sources.err.noFile', { file: c.path }) };
    const fd = fs.openSync(p, 'r');
    try {
      const buf = Buffer.alloc(Math.min(fs.statSync(p).size, LIMITS.bytes + 1));
      fs.readSync(fd, buf, 0, buf.length, 0);
      const ext = path.extname(p).toLowerCase();
      return shape(buf.toString('utf8'), ext === '.csv' ? 'text/csv' : ext === '.json' ? 'application/json' : 'text/plain');
    } finally { fs.closeSync(fd); }
  },
};

// ---------------------------------------------------------------- MCP: a tool of a server, called as a client

const PROTOCOL = '2025-06-18';
const rpc = (id, method, params) => ({ jsonrpc: '2.0', ...(id === null ? {} : { id }), method, ...(params ? { params } : {}) });

/** What a tools/call result says: its structured content, or its text (as JSON if it is JSON). */
function toolResult(res) {
  if (res?.error) return { ok: false, error: res.error.message || JSON.stringify(res.error) };
  const r = res?.result || {};
  if (r.isError) return { ok: false, error: (r.content || []).map((c) => c.text || '').join(' ').slice(0, 400) || 'tool error' };
  if (r.structuredContent !== undefined) return shape(r.structuredContent, 'application/json');
  if (r.tools) return shape(r.tools.map((x) => ({ name: x.name, description: x.description || '' })), 'application/json');
  return shape((r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n'));
}

/** One MCP exchange over stdio: initialize, then `method`. */
function mcpStdio(c, method, params, io) {
  return new Promise((resolve) => {
    const args = Array.isArray(c.args) ? c.args : String(c.args || '').split('\n').filter(Boolean);
    let child;
    try { child = spawn(String(c.command), args, { env: { ...process.env, ...(c.env || {}) }, stdio: ['pipe', 'pipe', 'pipe'], cwd: os.tmpdir() }); } catch (e) { resolve({ ok: false, error: e.message }); return; }
    let buf = '', done = false, err = '';
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); child.kill(); resolve(r); };
    const timer = setTimeout(() => finish({ ok: false, error: t('sources.err.timeout', { s: LIMITS.ms / 1000 }) }), LIMITS.ms);
    io.signal?.addEventListener('abort', () => finish({ ok: false, error: 'aborted' }), { once: true });
    const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
    child.stdin.on('error', () => {});
    child.on('error', (e) => finish({ ok: false, error: e.code === 'ENOENT' ? t('sources.err.noCommand', { command: c.command }) : e.message }));
    child.on('close', () => finish({ ok: false, error: err.trim().slice(-300) || 'the MCP server ended' }));
    child.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let m;
        try { m = JSON.parse(line); } catch { continue; }
        if (m.id === 1) { send(rpc(null, 'notifications/initialized')); send(rpc(2, method, params)); }
        else if (m.id === 2) finish(toolResult(m));
      }
    });
    send(rpc(1, 'initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'dev-team-office', version: '1' } }));
  });
}

/** One MCP exchange over Streamable HTTP (JSON or SSE answers, with its session id). */
async function mcpHttp(c, method, params, io) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(c.headers && typeof c.headers === 'object' ? c.headers : {}) };
  const post = async (m) => {
    const res = await io.fetch(c.url, { method: 'POST', headers, body: JSON.stringify(m), signal: io.signal });
    const sid = res.headers.get('mcp-session-id');
    if (sid) headers['mcp-session-id'] = sid;
    if (m.id === undefined) return null;
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    if (/event-stream/.test(res.headers.get('content-type') || '')) {
      for (const ev of text.split(/\n\n/)) {
        const data = ev.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
        if (!data) continue;
        try { const j = JSON.parse(data); if (j.id === m.id) return j; } catch { /* not ours */ }
      }
      throw new Error('no answer in the event stream');
    }
    return JSON.parse(text);
  };
  await post(rpc(1, 'initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'dev-team-office', version: '1' } }));
  await post(rpc(null, 'notifications/initialized'));
  return toolResult(await post(rpc(2, method, params)));
}

const mcp = {
  kind: 'mcp', icon: '🧩', label: { en: 'An MCP server', es: 'Un servidor MCP' },
  fields: [
    { key: 'url', type: 'url', label: { en: 'URL (Streamable HTTP)', es: 'URL (Streamable HTTP)' }, placeholder: 'https://mcp.example.com/mcp' },
    { key: 'command', type: 'text', label: { en: '…or its command (stdio)', es: '…o su comando (stdio)' }, placeholder: 'npx' },
    { key: 'args', type: 'textarea', label: { en: 'Its arguments (one per line)', es: 'Sus argumentos (uno por línea)' } },
    { key: 'tool', type: 'text', label: { en: 'Tool to call (empty: list its tools)', es: 'Herramienta a llamar (vacío: lista sus herramientas)' } },
    { key: 'arguments', type: 'textarea', label: { en: 'Its arguments (JSON)', es: 'Sus argumentos (JSON)' }, placeholder: '{ "limit": 20 }' },
  ],
  check: (c) => (!c.url && !c.command ? 'url' : c.arguments && typeof c.arguments === 'string' && !isJson(c.arguments) ? 'arguments' : null),
  async read(c, q, io) {
    const tool = q.tool || c.tool;
    const args = { ...(typeof c.arguments === 'string' && c.arguments.trim() ? JSON.parse(c.arguments) : c.arguments || {}), ...(q.arguments || {}) };
    const [method, params] = tool ? ['tools/call', { name: String(tool), arguments: args }] : ['tools/list', {}];
    return c.url ? mcpHttp(c, method, params, io) : mcpStdio(c, method, params, io);
  },
};
const isJson = (s) => { try { JSON.parse(s); return true; } catch { return false; } };

/** An antenna: a relay on the internet that Claude Duet and remote sessions reach (server/antenna.js keeps it
 * connected while it is plugged in). Reading it peeks at what the relay holds. */
const relay = {
  kind: 'relay', icon: '📡', label: { en: 'An antenna (a relay on the internet)', es: 'Una antena (un relevo en internet)' },
  fields: [
    { key: 'url', type: 'url', required: true, label: { en: 'Relay URL', es: 'URL del relevo' }, placeholder: 'https://relay.example.com' },
    { key: 'key', type: 'text', required: true, label: { en: "The office's key (as ${VARIABLE})", es: 'La clave de la oficina (como ${VARIABLE})' }, placeholder: '${DTO_RELAY_OFFICE_KEY}' },
  ],
  check: (c) => (!/^https?:\/\//.test(String(c.url || '')) ? 'url' : !c.key ? 'key' : null),
  async read(c, q, io) {
    const res = await io.fetch(`${String(c.url).replace(/\/+$/, '')}/o/${encodeURIComponent(String(c.key))}/next?after=0&wait=0`, { signal: io.signal });
    if (!res.ok) return { ok: false, error: res.status === 404 ? t('antenna.err.key') : `HTTP ${res.status}` };
    const body = await res.json();
    return { ok: true, type: 'application/json', data: body.items, rows: body.items };
  },
};

const DRIVERS = [sqlite, http, command, mcp, file, relay];

// ---------------------------------------------------------------- the switch

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clip = (s, n) => (typeof s === 'object' ? '' : String(s ?? '')).trim().slice(0, n); // (what comes from outside may be anything)
const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export class Sources extends EventEmitter {
  /**
   * @param store    the database: the sources (store.getSources / saveSources)
   * @param drivers  () => the drivers the plugins bring (besides DRIVERS)
   * @param env      where ${VARIABLE}s come from (the tests give their own)
   * @param fetch    for HTTP and MCP over HTTP (the tests give a fake)
   * @param ms       how long a read may take, whatever its driver (a little more than the drivers' own limit)
   */
  constructor({ store, drivers = () => [], env = process.env, fetch: f = globalThis.fetch, ms = LIMITS.ms + 1000 } = {}) {
    super();
    Object.assign(this, { store, extra: drivers, env, fetch: f, ms });
    this.last = new Map(); // id → { at, ok, error, bytes } of its last read (the cable's LED)
  }

  drivers() {
    const out = new Map(DRIVERS.map((d) => [d.kind, d]));
    for (const d of this.extra() || []) if (checkSource(d).ok && !out.has(d.kind)) out.set(d.kind, d);
    return [...out.values()];
  }
  driver(kind) { return this.drivers().find((d) => d.kind === kind) || null; }

  /** The kinds the switch offers, for a form: { kind, icon, label, fields }, and the presets. */
  kinds() { return { kinds: this.drivers().map(({ kind, icon, label, fields }) => ({ kind, icon: icon || '🔌', label: label || kind, fields: fields || [] })), presets: PRESETS }; }

  #all() { return this.store.getSources(); }

  /** The sources, as the switch shows them: with the variables each one needs (and whether they are set), never their values. */
  list({ office } = {}) {
    return this.#all().filter((s) => !office || !s.office || s.office === office).map((s) => ({
      ...s, needs: varsOf(s.config).map((name) => ({ name, set: this.env[name] !== undefined })), last: this.last.get(s.id) || null,
      icon: this.driver(s.kind)?.icon || '🔌',
    }));
  }
  get(id) { return this.list().find((s) => s.id === id) || null; }

  #clean(input, prev = null) {
    const kind = clip(input.kind ?? prev?.kind, 60);
    const d = this.driver(kind);
    if (!d) return { error: t('sources.err.kind', { kind, kinds: this.drivers().map((x) => x.kind).join(', ') }) };
    const config = input.config !== undefined ? input.config : prev?.config || {};
    if (!config || typeof config !== 'object' || Array.isArray(config)) return { error: t('sources.err.config') };
    let bad;
    try { bad = d.check?.(config); } catch { bad = 'config'; } // (a driver may be a plugin's)
    if (bad) return { error: t('sources.err.field', { field: bad }) };
    const secrets = literalSecrets(config);
    if (secrets.length) return { error: t('sources.err.secret', { field: secrets[0] }) };
    if (JSON.stringify(config).length > 20_000) return { error: t('sources.err.config') };
    const name = clip(input.name ?? prev?.name ?? kind, 60);
    const office = input.office !== undefined ? clip(input.office, 60) || null : prev?.office ?? null;
    if (office && !this.store.getOffice(office)) return { error: t('sources.err.office', { office }) };
    const share = { agents: true, plugins: true, ...(prev?.share || {}), ...(input.share && typeof input.share === 'object' ? input.share : {}) };
    return { source: { kind, name, config, office, share: { agents: !!share.agents, plugins: !!share.plugins }, note: clip(input.note ?? prev?.note ?? '', 300), plugged: input.plugged !== undefined ? !!input.plugged : prev?.plugged ?? true } };
  }

  create(input) {
    input = isObj(input) ? input : {};
    const preset = typeof input.preset === 'string' && Object.hasOwn(PRESETS, input.preset) ? PRESETS[input.preset] : null;
    if (input.preset && !preset) return { ok: false, status: 400, error: t('sources.err.preset', { presets: Object.keys(PRESETS).join(', ') }) };
    const { source, error } = this.#clean({ ...(preset || {}), ...input, config: input.config || preset?.config });
    if (error) return { ok: false, status: 400, error };
    const all = this.#all();
    let id = typeof input.id === 'string' && SOURCE_ID.test(input.id) ? input.id : slug(source.name) || source.kind;
    if (!SOURCE_ID.test(id)) id = `src-${id}`.slice(0, 40);
    if (all.some((s) => s.id === id)) { if (input.id) return { ok: false, status: 409, error: t('sources.err.exists', { id }) }; let n = 2; while (all.some((s) => s.id === `${id}-${n}`)) n++; id = `${id}-${n}`; }
    const s = { id, ...source, created: Date.now() };
    this.store.saveSources([...all, s]);
    this.emit('change');
    return { ok: true, source: this.get(id) };
  }

  update(id, patch) {
    patch = isObj(patch) ? patch : {};
    const all = this.#all();
    const prev = all.find((s) => s.id === id);
    if (!prev) return { ok: false, status: 404, error: t('sources.err.unknown', { id }) };
    const { source, error } = this.#clean(patch, prev);
    if (error) return { ok: false, status: 400, error };
    this.store.saveSources(all.map((s) => (s.id === id ? { ...prev, ...source } : s)));
    this.emit('change');
    return { ok: true, source: this.get(id) };
  }

  /** Plugs or unplugs its cable. */
  plug(id, plugged = true) { return this.update(id, { plugged: !!plugged }); }

  remove(id) {
    const all = this.#all();
    if (!all.some((s) => s.id === id)) return { ok: false, status: 404, error: t('sources.err.unknown', { id }) };
    this.store.saveSources(all.filter((s) => s.id !== id));
    this.last.delete(id);
    this.emit('change');
    return { ok: true };
  }

  /**
   * Reads a source: its data, raw. `as`: who asks ('you', 'agents', 'plugins'); one it does not share with, or an
   * unplugged cable, gets an error. `query`: what the driver lets change at reading time (params, a query, a tool…).
   */
  async read(id, query = {}, { as = 'you' } = {}) {
    const s = this.#all().find((x) => x.id === id);
    if (!s) return { ok: false, status: 404, error: t('sources.err.unknown', { id }) };
    if (!s.plugged) return { ok: false, status: 409, error: t('sources.err.unplugged', { name: s.name }) };
    if (as !== 'you' && !s.share?.[as]) return { ok: false, status: 403, error: t('sources.err.notShared', { name: s.name }) };
    const d = this.driver(s.kind);
    if (!d) return { ok: false, status: 400, error: t('sources.err.kind', { kind: s.kind, kinds: this.drivers().map((x) => x.kind).join(', ') }) };
    const ctl = new AbortController();
    // (a driver that does not listen to the signal is left behind: nobody waits for it)
    const late = new Promise((_, no) => { ctl.signal.addEventListener('abort', () => no(new Error('timeout')), { once: true }); });
    const timer = setTimeout(() => ctl.abort(), this.ms);
    const at = Date.now();
    let out;
    try {
      const config = expand(s.config, this.env);
      out = await Promise.race([d.read(config, query && typeof query === 'object' ? query : {}, { env: this.env, fetch: this.fetch, signal: ctl.signal, limit: LIMITS }), late]);
      out = out && typeof out === 'object' ? out : { ok: false, error: 'no answer' };
    } catch (err) {
      out = { ok: false, error: ctl.signal.aborted ? t('sources.err.timeout', { s: Math.round(this.ms / 1000) }) : err.message };
    } finally { clearTimeout(timer); }
    const bytes = out.ok ? Buffer.byteLength(typeof out.data === 'string' ? out.data : JSON.stringify(out.data ?? '')) : 0;
    this.last.set(id, { at, ms: Date.now() - at, ok: !!out.ok, error: out.ok ? null : String(out.error || '').slice(0, 300), bytes, by: as });
    this.emit('read', { id, ok: !!out.ok, by: as });
    return { ...out, source: { id: s.id, name: s.name, kind: s.kind } };
  }

  /** Records how a source went without reading it (the antenna, which stays connected): its LED blinks. */
  note(id, { ok = true, error = null, bytes = 0, by = 'antenna' } = {}) {
    if (!this.#all().some((x) => x.id === id)) return;
    this.last.set(id, { at: Date.now(), ms: 0, ok: !!ok, error: ok ? null : String(error || '').slice(0, 300), bytes, by });
    this.emit('read', { id, ok: !!ok, by });
  }

  /** The 🔌 line on top of a brief: the plugged sources its agent may read (MCP read_source). '' if none. */
  briefBlock(office = null) {
    const mine = this.#all().filter((s) => s.plugged && s.share?.agents && (!s.office || s.office === office));
    if (!mine.length) return '';
    return [`🔌 ${t('sources.brief')}`, ...mine.slice(0, 8).map((s) => `│ ${s.id}: ${s.name} (${s.kind})${s.note ? ` · ${s.note}` : ''}`)].join('\n');
  }
}
