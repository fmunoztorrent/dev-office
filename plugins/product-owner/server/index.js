// The product-owner plugin, on the office's side: one product owner per product. A product is a registered project
// (a folder and the agent CLI that works there: ctx.agents.register) and its PO is one of the plugin's personas whose
// agent is that project (ctx.addPersona): her own desk, her name and look. Martina, the plugin's own persona, is the
// head of product: she lists them and adds new ones. A question to a PO is answered by her product's agent without a
// task (ctx.agents.answer); work goes to it as a task (ctx.agents.run: its open session there, or a new one), without
// the manager's review. Nothing is written in a
// product's folder: the office only registers it.
// Routes (/v1/plugins/product-owner/api…): GET → the products, each with its PO; POST /products { name, path, harness,
// office?, po? }; DELETE /products/<id> (its PO leaves; the project stays registered); POST /products/<id>/prompt
// { text, fresh?, as?: 'ask' | 'do' } or { line } (a question of the conversation, made a task). <id> is the product's
// project id.

import fs from 'node:fs';
import path from 'node:path';

const HARNESSES = ['pi', 'claude-code', 'opencode', 'codex'];
// the names a new PO gets (the first one free), with the sex of her look; you can give her another one
const NAMES = [['Camila', 'f'], ['Ignacio', 'm'], ['Antonia', 'f'], ['Benjamín', 'm'], ['Florencia', 'f'], ['Matías', 'm'], ['Renata', 'f'], ['Vicente', 'm'], ['Josefa', 'f'], ['Agustín', 'm'], ['Catalina', 'f'], ['Felipe', 'm']];
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const TALK_MAX = 30;            // lines kept of each conversation
const ANSWER_MAX = 12_000;
const ANSWER_SECONDS = 300;
const RUN_MAX = 4000;           // a task's text (server/tasks.js)
const RECENT_MS = 2 * 3600_000; // how long «do it» may be about the last answer
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export default {
  setup(ctx) {
    const T = ctx.t;
    const fail = (status, error) => ({ status, json: { ok: false, error } });
    const officeOf = (b) => { const first = ctx.departments()[0]; return b.office || first?.id || first || 'main'; };

    /** The products: each PO (a persona other than her own) whose agent is still registered. */
    function products() {
      const all = ctx.agents.list();
      return ctx.personas().filter((x) => x.slug && x.agent).map((x) => {
        const a = all.find((y) => y.id === x.agent);
        return a ? { ...a, po: { slug: x.slug, name: x.name, look: x.look } } : null;
      }).filter(Boolean);
    }

    /** Her PO for a project: a name of your own, or the first free one. */
    function hire(a, { po = '', office } = {}) {
      const taken = new Set(ctx.personas().map((x) => x.name.toLowerCase()));
      const own = String(po || '').trim().slice(0, 40);
      const [name, sex] = own ? [own, null] : NAMES.find(([n]) => !taken.has(n.toLowerCase())) || [`PO ${a.name}`.slice(0, 40), 'f'];
      const look = { title: clip(T('poOf', { product: a.name }), 80), ...(sex ? { sex } : {}) };
      return ctx.addPersona({ name, agent: a.id, look, departments: [office] });
    }

    /** A folder and an agent → a product with its PO: the project registered there with that agent, or a new one. */
    function add(b = {}) {
      const dir = String(b.path || '').trim().replace(/^~(?=$|\/)/, process.env.HOME || '~').replace(/\/+$/, '');
      if (!path.isAbsolute(dir)) return fail(400, T('err.path'));
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return fail(400, T('err.noDir', { path: dir }));
      const harness = String(b.harness || 'pi');
      if (!HARNESSES.includes(harness)) return fail(400, T('err.harness', { list: HARNESSES.join(', ') }));
      const office = officeOf(b);
      let a = ctx.agents.list().find((x) => x.harness === harness && real(x.path) === real(dir));
      const had = a && products().find((p) => p.id === a.id);
      if (had) return { json: { ok: true, product: had } };
      if (!a) {
        const out = ctx.agents.register({ name: String(b.name || '').trim().slice(0, 60) || path.basename(dir), path: dir, harness, office });
        if (!out.ok) return fail(400, out.error || '?');
        a = out.agent;
      }
      const out = hire(a, { po: b.po, office: a.office || office });
      if (!out.ok) return fail(out.status || 400, out.error || '?');
      ctx.log(T('log.added', { name: a.name, agent: a.harness, po: out.persona.name }));
      return { status: 201, json: { ok: true, product: products().find((p) => p.id === a.id) } };
    }

    // ---- the conversation with each PO, kept in the plugin's state: a phone that went away finds it on coming back
    const key = (id) => `talk:${id}`;
    const talk = (id) => ctx.state.get(key(id), []);
    const keep = (id, lines) => { ctx.state.set(key(id), lines.slice(-TALK_MAX)); ctx.changed(); };
    let n = 0;
    const line = (o) => ({ id: `${Date.now().toString(36)}-${++n}`, at: Date.now(), ...o });
    // a question the office closed on: nobody is answering it any more
    for (const p of products()) {
      const lines = talk(p.id);
      if (lines.some((x) => x.status === 'asking')) ctx.state.set(key(p.id), lines.map((x) => (x.status === 'asking' ? { ...x, status: 'failed', error: T('err.cut') } : x)));
    }

    /**
     * What you say to a PO. A question is answered by her product's agent (read-only, no task) and work goes to it as a
     * task. When neither the words nor the model can tell, it is a question: no work starts by mistake, and its answer
     * can be made a task. `as` ('ask' | 'do') says it outright; `line` is the question being made a task.
     * → { status, json, done? } (`done`: the question's line, once answered)
     */
    async function prompt(id, b = {}) {
      const p = products().find((x) => x.id === id);
      if (!p) return fail(404, T('err.unknown'));
      const from = b.line ? talk(id).find((x) => x.id === b.line) : null;
      const text = String((from ? from.q : b.text) || '').trim();
      if (!text) return fail(400, T('err.empty'));
      const read = from ? { intent: 'do', certain: true } : ['ask', 'do'].includes(b.as) ? { intent: b.as, certain: true } : await ctx.agents.intent(text);
      return read.intent === 'do' && read.certain ? work(p, text, b, from) : question(p, text);
    }

    /** Work: a task of the product's agent, with the last answer when the request may be about it («do it»). */
    function work(p, text, b, from) {
      const last = from || (b.fresh ? null : talk(p.id).filter((x) => x.status === 'answered' && Date.now() - x.at < RECENT_MS).at(-1));
      let said = text;
      if (last?.a) {
        const head = from ? `\n\n${T('ask.contextOf')}\n` : `\n\n${T('ask.context')}\n${T('ask.you')}: ${clip(last.q, 500)}\n${T('ask.po')}: `;
        const room = RUN_MAX - text.length - head.length;
        if (room > 200) said = `${text}${head}${clip(last.a, room)}`;
      }
      const out = ctx.agents.run({ target: p.id, text: said, title: `🧭 ${clip(text, 70)}`, from: `${p.po.name} · ${p.name}`, ...(b.fresh ? { session: null } : {}) });
      if (!out.ok) return fail(400, out.error || '?');
      keep(p.id, [...talk(p.id), line({ q: clip(text, RUN_MAX), status: 'sent' })]);
      ctx.send({ kind: 'sent', product: p.name, persona: p.po.slug, ts: Date.now() });
      ctx.log(T('log.sent', { po: p.po.name, name: p.name }));
      return { status: 202, json: { ok: true, as: 'do', task: out.task || null, product: p.name, po: p.po.name } };
    }

    /** A question: answered in the conversation when its agent is done; nothing goes to the board. */
    function question(p, text) {
      const before = talk(p.id);
      if (before.some((x) => x.status === 'asking')) return fail(409, T('err.busy', { po: p.po.name }));
      const history = before.filter((x) => x.status === 'answered').slice(-4).map((x) => `${T('ask.you')}: ${clip(x.q, 1000)}\n${T('ask.po')}: ${clip(x.a, 3000)}`);
      const asked = line({ q: text, status: 'asking' });
      keep(p.id, [...before, asked]);
      ctx.send({ kind: 'asked', product: p.name, persona: p.po.slug, ts: Date.now() });
      ctx.log(T('log.asked', { po: p.po.name, name: p.name }));
      const full = [T('ask.intro', { po: p.po.name, product: p.name }), history.length ? `${T('ask.before')}\n${history.join('\n\n')}` : '', `${T('ask.now')}\n${text}`].filter(Boolean).join('\n\n');
      const done = Promise.resolve(ctx.agents.answer({ target: p.id, text: full, title: text, from: `${p.po.name} · ${p.name}`, timeout: ANSWER_SECONDS }))
        .catch((err) => ({ ok: false, error: err.message }))
        .then((out) => {
          const end = { ...asked, ...(out.ok ? { status: 'answered', a: clip(String(out.answer), ANSWER_MAX) } : { status: 'failed', error: out.error || '?' }) };
          // the product may have been removed, or the plugin turned off, while it was answering
          try {
            const lines = talk(p.id);
            if (lines.some((x) => x.id === asked.id)) {
              keep(p.id, lines.map((x) => (x.id === asked.id ? end : x)));
              ctx.send({ kind: out.ok ? 'answered' : 'unanswered', product: p.name, persona: p.po.slug, ts: Date.now() });
            }
          } catch { /* closed */ }
          return end;
        });
      return { status: 202, json: { ok: true, as: 'ask', line: asked.id, product: p.name, po: p.po.name }, done };
    }

    /**
     * What you ask the head of product (Martina): the impact of the request on the architecture (the map by
     * the request's words, the same DirectiveDesk plan the office uses) and she goes to talk with the manager.
     */
    function ask(b = {}) {
      const text = String(b.text || '').trim();
      if (!text) return fail(400, T('err.empty'));
      const plan = ctx.directives?.plan ? ctx.directives.plan({ text, offices: [officeOf(b)] }) : null;
      if (!plan || !plan.ok) return fail(400, plan?.error || T('err.impact'));
      ctx.send({ kind: 'ask', text: clip(text, 300), office: officeOf(b), ts: Date.now() });
      ctx.log(T('log.ask', { text: clip(text, 80) }));
      return { status: 200, json: { ok: true, map: plan.map, text: plan.text } };
    }

    // before one PO per product: her list of projects (state 'products') becomes a PO for each one, once
    const old = ctx.state.get('products', null);
    if (Array.isArray(old)) {
      const all = ctx.agents.list();
      for (const id of old) {
        const a = all.find((x) => x.id === id);
        if (a && !ctx.personas().some((x) => x.agent === a.id)) hire(a, { office: a.office });
      }
      ctx.state.set('products', null);
    }

    return {
      snapshot: () => ({ products: products().length }),
      async route({ method, path: sub, body }) {
        if (method === 'GET' && (sub === '' || sub === '/')) return { json: { ok: true, products: products().map((p) => ({ ...p, talk: talk(p.id) })), harnesses: HARNESSES } };
        if (method === 'POST' && sub === '/ask') return ask(await body());
        if (method === 'POST' && sub === '/products') return add(await body());
        let m = sub.match(/^\/products\/([^/]+)$/);
        if (m && method === 'DELETE') {
          const p = products().find((x) => x.id === decodeURIComponent(m[1]));
          if (!p) return fail(404, T('err.unknown'));
          const out = ctx.removePersona(p.po.slug);
          if (out.ok) ctx.state.set(key(p.id), []);
          return out.ok ? { json: { ok: true } } : fail(out.status || 400, out.error || '?');
        }
        m = sub.match(/^\/products\/([^/]+)\/prompt$/);
        if (m && method === 'POST') { const { done, ...out } = await prompt(decodeURIComponent(m[1]), await body()); return out; }
        return null;
      },
      // an agent can see your products and send one of them work (the same as asking its PO)
      tools: [
        {
          name: 'list_products', title: 'List products', description: "The user's products: each one a folder, the agent CLI that works there and its product owner (its id goes to product_prompt).",
          inputSchema: { type: 'object', properties: {} },
          run: () => { const list = products(); return { text: list.length ? list.map((p) => `- ${p.id}: ${p.name} (${p.harness}, PO ${p.po.name}) · ${p.path}`).join('\n') : 'No products yet.', data: { products: list } }; },
        },
        {
          name: 'product_prompt', title: 'Prompt a product', description: "Talks to a product's owner. A question comes back answered (its agent reads the product, nothing changes, no task); work goes to that product's agent as a task (its open session, or a new one). Without `as` the office tells which from the words. Ask for work only when the user asked for it.",
          inputSchema: { type: 'object', properties: { product: { type: 'string', description: 'The product id (list_products)' }, text: { type: 'string' }, as: { type: 'string', enum: ['ask', 'do'], description: 'ask: a question to answer; do: work' }, fresh: { type: 'boolean', description: 'A new session' } }, required: ['product', 'text'] },
          run: async ({ product, text, fresh, as } = {}) => {
            const out = await prompt(String(product || ''), { text, fresh, as });
            if (!out.json.ok) throw Object.assign(new Error(out.json.error), { status: out.status });
            if (out.done) {
              const end = await out.done;
              if (end.status !== 'answered') throw Object.assign(new Error(end.error), { status: 502 });
              return { text: end.a, data: { ...out.json, answer: end.a } };
            }
            return { text: `Sent to ${out.json.product} (PO ${out.json.po}).`, data: out.json };
          },
        },
      ],
    };
  },
};
