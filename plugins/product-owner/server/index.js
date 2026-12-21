// The product-owner plugin, on the office's side: one product owner per product. A product is a registered project
// (a folder and the agent CLI that works there: ctx.agents.register) and its PO is one of the plugin's personas whose
// agent is that project (ctx.addPersona): her own desk, her name and look. Martina, the plugin's own persona, is the
// head of product: she lists them and adds new ones. What you ask a PO goes to her product's agent as you wrote it
// (ctx.agents.run: its open session there, or a new one), without the manager's review. Nothing is written in a
// product's folder: the office only registers it.
// Routes (/v1/plugins/product-owner/api…): GET → the products, each with its PO; POST /products { name, path, harness,
// office?, po? }; DELETE /products/<id> (its PO leaves; the project stays registered); POST /products/<id>/prompt
// { text, fresh? }. <id> is the product's project id.

import fs from 'node:fs';
import path from 'node:path';

const HARNESSES = ['pi', 'claude-code', 'opencode', 'codex'];
// the names a new PO gets (the first one free), with the sex of her look; you can give her another one
const NAMES = [['Camila', 'f'], ['Ignacio', 'm'], ['Antonia', 'f'], ['Benjamín', 'm'], ['Florencia', 'f'], ['Matías', 'm'], ['Renata', 'f'], ['Vicente', 'm'], ['Josefa', 'f'], ['Agustín', 'm'], ['Catalina', 'f'], ['Felipe', 'm']];
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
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

    /** What you ask, straight to the product's agent: from its PO, who says she passed it on. */
    function prompt(id, b = {}) {
      const p = products().find((x) => x.id === id);
      if (!p) return fail(404, T('err.unknown'));
      const text = String(b.text || '').trim();
      if (!text) return fail(400, T('err.empty'));
      const out = ctx.agents.run({ target: id, text, title: `🧭 ${clip(text, 70)}`, from: `${p.po.name} · ${p.name}`, ...(b.fresh ? { session: null } : {}) });
      if (!out.ok) return fail(400, out.error || '?');
      ctx.send({ kind: 'sent', product: p.name, persona: p.po.slug, ts: Date.now() });
      ctx.log(T('log.sent', { po: p.po.name, name: p.name }));
      return { status: 202, json: { ok: true, task: out.task || null, product: p.name, po: p.po.name } };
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
        if (method === 'GET' && (sub === '' || sub === '/')) return { json: { ok: true, products: products(), harnesses: HARNESSES } };
        if (method === 'POST' && sub === '/ask') return ask(await body());
        if (method === 'POST' && sub === '/products') return add(await body());
        let m = sub.match(/^\/products\/([^/]+)$/);
        if (m && method === 'DELETE') {
          const p = products().find((x) => x.id === decodeURIComponent(m[1]));
          if (!p) return fail(404, T('err.unknown'));
          const out = ctx.removePersona(p.po.slug);
          return out.ok ? { json: { ok: true } } : fail(out.status || 400, out.error || '?');
        }
        m = sub.match(/^\/products\/([^/]+)\/prompt$/);
        if (m && method === 'POST') return prompt(decodeURIComponent(m[1]), await body());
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
          name: 'product_prompt', title: 'Prompt a product', description: "Sends a prompt straight to a product's agent (in its folder: its open session, or a new one). Use it only when the user asked for that product's work.",
          inputSchema: { type: 'object', properties: { product: { type: 'string', description: 'The product id (list_products)' }, text: { type: 'string' }, fresh: { type: 'boolean', description: 'A new session' } }, required: ['product', 'text'] },
          run: ({ product, text, fresh } = {}) => {
            const out = prompt(String(product || ''), { text, fresh });
            if (!out.json.ok) throw Object.assign(new Error(out.json.error), { status: out.status });
            return { text: `Sent to ${out.json.product} (PO ${out.json.po}).`, data: out.json };
          },
        },
      ],
    };
  },
};
