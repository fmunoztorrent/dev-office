// The plugin SDK's test kit: a PluginContext that lives in memory, so a plugin's own tests run without an office.
// `fakeContext({ manifest })` gives every port of index.d.ts; what the plugin did is kept in `ctx.calls` (what it
// said, the prompts it sent to agents, the works it created) for the test to look at.

import { TALK, checkMessage, newTalk } from '../character-sdk/talk.js';
import { checkHooks } from './index.js';

/** A request to a plugin's route, as the office makes it. */
export const request = (method, path = '', body = {}, query = '') => ({ method, path, query: new URLSearchParams(query), body: async () => body });

/**
 * @param manifest  its plugin.json (at least { id })
 * @param o         what the office around it has: { offices, agents, registered, knowledge, sources: { id: SourceRead }, texts, keys: { id: value },
 *                  intent: (text) => { intent, certain }, answer: ({ target, text }) => { ok, answer | error } }
 */
export function fakeContext(manifest, o = {}) {
  const id = manifest.id;
  const kv = new Map();
  const state = (slug = '') => ({
    get: (k, fallback = null) => (kv.has(`${k}@${slug}`) ? structuredClone(kv.get(`${k}@${slug}`)) : fallback),
    set: (k, v) => { kv.set(`${k}@${slug}`, structuredClone(v)); return v; },
  });
  const calls = { say: [], send: [], log: [], runs: [], answers: [], works: [], changed: 0, resync: 0, notified: [], every: [] };
  const knowledge = [...(o.knowledge || [])];
  const works = new Map();
  const offices = o.offices || [{ id: 'main', name: 'Main office', kind: 'dev' }];
  const agents = o.agents || [];
  // the registered projects (agents.list/register): { id, name, path, harness, office }
  // its other personas (addPersona/removePersona): { slug, id, name, look, agent, departments }
  const others = [];
  const registered = (o.registered || []).map((a) => ({ office: 'main', exists: true, available: true, live: false, ...a }));
  const text = (key, vars = {}) => String(o.texts?.[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
  const lookOf = (slug = '') => {
    const look = { ...(manifest.persona?.look || {}), ...(slug ? (others.find((x) => x.slug === slug)?.look || {}) : {}) };
    const icon = manifest.persona?.icon || manifest.icon;
    return icon && !look.icon ? { icon, ...look } : look;
  };
  const persona = (slug = '') => ({
    slug, state: state(slug), persona: () => (manifest.persona ? { id: `plugin:${id}${slug ? `:${slug}` : ''}`, look: lookOf(slug) } : null),
    agentOf: (office) => agents.find((a) => a.office === (office?.id || office)) || null,
    departments: () => offices.map((x) => x.id),
  });
  const known = (k) => (manifest.needs?.keys || []).some((x) => x.id === k);
  let n = 0;
  const ctx = {
    id, dir: o.dir || '.', manifest, options: { ...(manifest.options || {}), ...(o.options || {}) },
    t: (key, vars) => text(`plugins.${id}.${key}`, vars), tr: text,
    state: state(''), dataDir: o.dataDir || null,
    keys: { get: async (k) => (known(k) ? o.keys?.[k] ?? null : null), has: (k) => known(k) && !!o.keys?.[k] },
    db: o.db || { exec() { throw new Error('fakeContext: no database (give one in o.db)'); }, prepare() { throw new Error('fakeContext: no database'); } },
    personas: () => [{ slug: '', id: `plugin:${id}`, name: manifest.persona?.look?.name || id, look: lookOf(''), agent: null, departments: offices.map((x) => x.id) }, ...others.map((x) => structuredClone(x))],
    addPersona: (p = {}) => {
      const name = String(p.name || '').trim();
      if (!name || !p.agent) return { ok: false, status: 400, error: 'name and agent' };
      if (others.some((x) => x.agent === p.agent)) return { ok: false, status: 409, error: 'agent taken' };
      const slug = p.slug || name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      if (others.some((x) => x.slug === slug)) return { ok: false, status: 409, error: 'slug taken' };
      const x = { slug, id: `plugin:${id}:${slug}`, name, look: { ...(p.look || {}), name }, agent: p.agent, departments: p.departments || offices.map((f) => f.id) };
      others.push(x);
      return { ok: true, persona: structuredClone(x) };
    },
    removePersona: (slug) => { const i = others.findIndex((x) => x.slug === slug); if (i < 0) return { ok: false, status: 404 }; others.splice(i, 1); return { ok: true }; },
    as: (slug = '') => (!slug ? persona('') : others.some((x) => x.slug === slug) ? persona(slug) : null),
    persona: () => persona('').persona(),
    departments: () => offices.map((x) => x.id),
    agentOf: (office) => persona('').agentOf(office),
    works: {
      create: (w = {}) => { const work = { id: `w-test${++n}`, plugin: id, persona: w.persona || '', action: w.action, kind: w.action, status: 'queued', title: w.text || w.action, text: w.text || '', result: null, files: [], data: null, source: w.source || null, at: Date.now() }; works.set(work.id, work); calls.works.push(work); return { ok: true, work }; },
      get: (wid) => works.get(wid) || null,
      list: () => [...works.values()],
    },
    knowledge: {
      save: (e) => { const entry = { id: knowledge.length + 1, tags: [], ...e }; knowledge.push(entry); return { ok: true, entry }; },
      get: (kid) => knowledge.find((e) => e.id === kid) || null,
      list: (q = {}) => knowledge.filter((e) => !q.kind || e.kind === q.kind).slice(0, q.limit || 100),
      byOrigin: (origin) => knowledge.find((e) => e.origin === origin) || null,
    },
    office: (x) => offices.find((f) => f.id === x || f.name === x) || null,
    offices: () => offices,
    agents: {
      list: () => registered.map((a) => ({ ...a })),
      register: (a = {}) => {
        if (!a.path || !a.harness) return { ok: false, error: 'path and harness' };
        const agent = { id: `${a.name || 'agent'}-${a.harness}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: a.name, path: a.path, harness: a.harness, office: a.office || 'main', exists: true, available: true, live: false };
        registered.push(agent);
        return { ok: true, agent: { ...agent } };
      },
      run: (r) => { calls.runs.push(r); return { ok: true, task: { id: `t-test${calls.runs.length}` } }; },
      tasks: () => [],
      intent: async (text) => o.intent?.(text) || { intent: /[?¿]/.test(text) ? 'ask' : 'do', certain: true },
      answer: async (q) => { calls.answers.push(q); return o.answer ? o.answer(q) : { ok: true, answer: 'ok' }; },
    },
    sources: {
      list: () => Object.keys(o.sources || {}).map((sid) => ({ id: sid, kind: 'fake', name: sid, plugged: true })),
      read: async (sid) => o.sources?.[sid] || { ok: false, error: `no source ${sid}` },
    },
    resync: () => { calls.resync++; return []; },
    kit: o.kit || { cleanTool: (v) => ({ ok: true, tool: v }), toolOf: () => null, howTo: (tool) => JSON.stringify(tool) },
    every: (minutes, fn) => { const job = { minutes, fn }; calls.every.push(job); return () => { calls.every.splice(calls.every.indexOf(job), 1); }; },
    notify: (o) => { calls.notified.push(o); return true; },
    say: (t, extra) => calls.say.push({ text: t, ...extra }),
    send: (e) => calls.send.push(e),
    directives: o.directives || null,
    changed: () => { calls.changed++; },
    log: (t) => calls.log.push(t),
    floor: () => {},
    url: (sub = '') => `http://127.0.0.1/v1/plugins/${id}/api${sub}`,
    calls,
  };
  return ctx;
}

/**
 * Asks a plugin for one of its `own` actions, as the office does: { said: [what it told], out: how it ended }. `answers`: what
 * you answer to each question, in order; without one left, it ends in the question. A message out of the contract throws.
 */
export async function askWith(live, { action = null, text = '', source = null, answers = [], by = { kind: 'you', id: 'you', name: 'You' }, office = 'main' } = {}) {
  const said = [], given = [], signal = new AbortController().signal;
  const held = (m) => { const c = checkMessage(m); if (!c.ok) throw new Error(c.errors.join('; ')); return m; };
  const progress = (x) => { said.push(held({ say: 'progress', text: x }).text); };
  for (let i = 0; ; i++) {
    const out = held(await live.request({ v: newTalk(by).v, id: 'w-test', character: 'plugin:test', action, text, source, by, answers: structuredClone(given), office, at: Date.now() }, { progress, signal }));
    if (out.say !== 'ask' || i >= answers.length || i >= TALK.asks) return { said, out };
    given.push({ question: out.text, answer: answers[i] });
  }
}

/** Runs a server part's setup with a fake context and checks what it returned: { ctx, live }. */
export async function setupWith(serverPart, manifest, o = {}) {
  const mod = serverPart?.default ?? serverPart;
  const ctx = fakeContext(manifest, o);
  if (typeof mod.migrate === 'function') await mod.migrate(ctx, { first: true });
  const live = (await mod.setup(ctx)) || {};
  const c = checkHooks(live);
  if (!c.ok) throw new Error(c.errors.join('; '));
  return { ctx, live };
}
