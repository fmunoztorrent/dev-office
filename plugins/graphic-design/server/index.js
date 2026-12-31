// The graphic-design plugin, on the office's side: the graphic designer and her image tool. Her skill
// (graphic-design) goes to her departments' folders, and with it tools/graphic-design.md: how to use the tool you
// pick on her settings page (a preset, or your own command, REST API or MCP server: the office's tool kit, ctx.kit),
// and her prompt gallery: the prompts you keep (an isometric infographic for a technical article…), which go in that
// same file for her to start from. Everything of its own is here: its routes (/v1/plugins/graphic-design/api), its state (its table
// plugin_graphic_design_state) and its presets (../client/tool.js). The office never makes an image: her
// department's agent does, with that tool.

import { PRESETS, HOWTO } from '../client/tool.js';

const SKILL = 'graphic-design';
const PROMPTS_MAX = 50;
const PROMPT_TEXT_MAX = 8000;

/** A prompt's id, from its name: "Infografía artículo técnico" → "infografia-articulo-tecnico". */
export const promptId = (name) => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** Her tool's balance as a work delivered it: data.credits (a number) and data.plan, or the first number in its text. */
export function balanceOf(work) {
  const d = work?.data || {};
  const n = Number(d.credits ?? d.balance ?? NaN);
  const credits = Number.isFinite(n) ? n : Number(String(work?.text || '').match(/(\d[\d.,]*)\s*(?:cr[eé]ditos?|credits?)/i)?.[1]?.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.') ?? NaN);
  return { credits: Number.isFinite(credits) ? credits : null, plan: String(d.plan ?? '').trim().slice(0, 60), note: String(d.note ?? d.quota ?? '').trim().slice(0, 160) };
}

/** What she delivers with each image (after her tool, in tools/graphic-design.md): the prompt itself, never a summary. */
export const DELIVER_DOC = ['## When you deliver', '',
  'For each image, in the text of deliver_work: a `### <file name>` heading, one line with the tool, the model and its settings (ratio, resolution) and the gallery prompt you started from (if any), and then the exact prompt you sent to the tool, whole and word for word, in a ```text block. Never a summary of it or a list of its contents: the user reads it in the gallery of works to repeat or adjust the image.', '', 'After the image (or images), if your tool has a balance tool, read it (it spends nothing) and add the balance as data: { credits: <number>, plan: "<its plan>" } so the office updates the credits as soon as the image is ready.'].join('\n');

/** The gallery as her agent reads it (in tools/graphic-design.md), or '' with none. */
export function galleryDoc(prompts) {
  if (!prompts?.length) return '';
  return ['## Prompt gallery', '',
    'Prompts the user keeps. When the brief names one («its name»), or asks for the kind of image one is for, start from it: keep its style and layout word for word, fill in its [BRACKETED] parts from the source (only what the source says), and name the one you used when you deliver.',
    ...prompts.flatMap((p) => ['', `### «${p.name}»`, '', '```text', p.text, '```'])].join('\n');
}

/**
 * What the office had before plugins, made the plugin's (once):
 *   - the image tool (prefs.tools.image, ⚙ › Tools) → its state
 *   - marketing's expert of the skill graphic-design → its persona (her name and look, if you changed them)
 *   - the archive's copy of that skill the office wrote → gone (the plugin installs its own)
 */
export function migrate(ctx) {
  const { store } = ctx;
  const setting = (key) => { try { return JSON.parse(store.db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? 'null'); } catch { return null; } };
  if (ctx.state.get('tool') === null) {
    const old = setting('prefs')?.tools?.image;
    if (old) ctx.state.set('tool', ctx.kit.cleanTool(old, PRESETS).ok ? old : null);
  }
  adoptExpert(ctx, SKILL);
}

/** An expert of this skill the office made (before plugins): their look becomes the persona's, and the row goes. */
export function adoptExpert(ctx, skill) {
  const { store } = ctx;
  const expert = store.findExpert?.(skill);
  if (expert) {
    const { name, sex, style, shirt, hair, glasses, skin, beard, personality } = expert.look || {};
    const look = Object.fromEntries(Object.entries({ name, sex, style, shirt, hair, glasses, skin, beard, personality }).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    const own = ctx.manifest.persona?.look || {};
    const changed = Object.fromEntries(Object.entries(look).filter(([k, v]) => own[k] !== v));
    if (Object.keys(changed).length && !store.getPlugin(ctx.id)?.persona) store.savePlugin(ctx.id, { persona: changed });
    store.deleteExpert?.(expert.id);
  }
  const entry = store.listKnowledge({ kind: 'skill', limit: 500 }).find((e) => e.name === skill);
  if (entry && ['la empresa', 'the company'].includes(entry.source)) store.deleteKnowledge(entry.id);
}

export function setup(ctx) {
  // each persona of hers (ctx.as(slug)) works through her agent: the plugin's tool, unless she needs another one
  const me = (slug) => ctx.as(slug || '');
  const own = (p) => p.state.get('tool', null);
  const tool = (p = me('')) => ctx.kit.toolOf(own(p) ?? (p.slug ? own(me('')) : null), PRESETS);
  const ok = (json, status = 200) => ({ status: json.ok === false ? json.status || 400 : status, json });
  // her tool's balance as her agent last read it (or an image's delivery told it): { credits, plan, note, at, error, work }
  const balance = (p = me('')) => ({ credits: null, plan: '', note: '', at: 0, error: '', work: null, ...(p.state.get('balance', {}) || {}) });
  const checking = (p = me('')) => { const w = balance(p).work && ctx.works.get(balance(p).work); return w?.status === 'working' ? w : null; };
  const recheck = new Set(); // a persona with an image finished while a balance read was already running
  /** Her agent reads her tool's balance (a work of her own: it makes no image, it spends nothing). */
  function readBalance({ from, office, persona = '' } = {}) {
    const p = me(persona);
    if (!p) return ok({ ok: false, status: 404, error: ctx.tr('plugin.err.personaUnknown', { slug: persona }) });
    if (!tool(p)) return ok({ ok: false, status: 409, error: ctx.t('balance.noTool') });
    const going = checking(p);
    if (going) return ok({ ok: true, work: going, already: true });
    const out = ctx.works.create({ persona: p.slug, kind: 'balance', title: ctx.t('balance.title'), brief: ctx.t('balance.brief'), by: from, office });
    if (!out.ok) return ok(out);
    p.state.set('balance', { ...balance(p), work: out.work.id, error: '' });
    ctx.changed();
    return ok({ ok: true, work: out.work }, 202);
  }

  // the gallery is the plugin's (every persona of hers uses it)
  const prompts = () => { const list = ctx.state.get('prompts', []); return Array.isArray(list) ? list : []; };
  const saved = (list) => { ctx.state.set('prompts', list); ctx.resync(); ctx.changed(); return ok({ ok: true, prompts: list }); };

  /** /api/prompts: GET the gallery; PUT { name, text, id? } keeps one (a new one, or `id`'s, renamed); DELETE /api/prompts/<id>. */
  async function gallery({ method, sub, body }) {
    if (method === 'GET' && sub === '/prompts') return ok({ ok: true, prompts: prompts() });
    if (method === 'PUT' && sub === '/prompts') {
      const b = await body();
      const name = String(b?.name ?? '').trim().slice(0, 80);
      const text = String(b?.text ?? '').trim();
      const id = promptId(name);
      if (!id) return ok({ ok: false, status: 400, error: ctx.t('gallery.err.name') });
      if (!text || text.length > PROMPT_TEXT_MAX) return ok({ ok: false, status: 400, error: ctx.t('gallery.err.text', { n: PROMPT_TEXT_MAX }) });
      const list = prompts();
      const was = b.id ? list.findIndex((p) => p.id === b.id) : -1;
      if (list.some((p, i) => p.id === id && i !== was)) return ok({ ok: false, status: 409, error: ctx.t('gallery.err.taken', { name }) });
      if (was < 0 && list.length >= PROMPTS_MAX) return ok({ ok: false, status: 400, error: ctx.t('gallery.err.full', { n: PROMPTS_MAX }) });
      const one = { id, name, text, at: new Date().toISOString() };
      return saved(was < 0 ? [...list, one] : list.map((p, i) => (i === was ? one : p)));
    }
    const m = /^\/prompts\/([a-z0-9-]{1,60})$/.exec(sub);
    if (method === 'DELETE' && m) {
      const list = prompts();
      if (!list.some((p) => p.id === m[1])) return ok({ ok: false, status: 404, error: ctx.t('gallery.err.unknown') });
      return saved(list.filter((p) => p.id !== m[1]));
    }
    return null;
  }

  /** Its routes: /v1/plugins/graphic-design/api — a persona's tool (GET, PUT { tool }; ?persona=<slug>, none: her own). */
  async function route({ method, path: sub, query, body }) {
    if (sub.startsWith('/prompts')) return gallery({ method, sub, body });
    if (sub === '/balance') {
      const asked = query?.get?.('persona') || '';
      if (method === 'POST') { const b = await body(); return readBalance({ from: b?.from, office: b?.office || null, persona: b?.persona ?? asked }); }
      const p = me(asked);
      if (!p) return ok({ ok: false, status: 404, error: ctx.tr('plugin.err.personaUnknown', { slug: asked }) });
      if (method === 'GET') return ok({ ok: true, persona: p.slug, ...balance(p), checking: !!checking(p), tool: !!tool(p) });
    }
    if (sub !== '' && sub !== '/') return null;
    const asked = query?.get?.('persona') || '';
    const p = me(asked);
    if (!p) return ok({ ok: false, status: 404, error: ctx.tr('plugin.err.personaUnknown', { slug: asked }) });
    // `inherited`: another persona without a tool of her own uses the plugin's
    if (method === 'GET') return ok({ ok: true, persona: p.slug, tool: tool(p), inherited: !!p.slug && own(p) === null, departments: p.departments().map((o) => o.id) });
    if (method === 'PUT') {
      const b = await body();
      // another persona: null or "inherit" takes hers away (back to the plugin's); "off", none at all
      const back = p.slug && (b.tool === null || b.tool === 'inherit');
      const r = back ? { ok: true } : ctx.kit.cleanTool(b.tool ?? null, PRESETS);
      if (!r.ok) return ok({ ok: false, status: 400, error: ctx.tr(`toolkit.err.${r.error.key}`, r.error) });
      // a preset is kept by its id (it follows the preset's updates); anything else, as it is
      p.state.set('tool', back ? null : typeof b.tool === 'string' ? (b.tool === 'off' && !p.slug ? null : b.tool) : r.tool);
      const written = ctx.resync();
      ctx.changed();
      return ok({ ok: true, persona: p.slug, tool: tool(p), inherited: !!p.slug && own(p) === null, written: written.filter((x) => x.file).length });
    }
    return null;
  }

  return {
    route,
    // what a persona's agent reads: tools/graphic-design.md (another persona's: tools/graphic-design.<slug>.md),
    // with her tool's MCP server and permissions
    // and her prompt gallery after it
    folder: (agent, p = me('')) => ({ doc: [ctx.kit.howTo(tool(p), HOWTO), DELIVER_DOC, galleryDoc(prompts())].filter(Boolean).join('\n\n'), tools: [tool(p)] }),
    snapshot: () => ({ tool: tool() ? tool().preset || 'custom' : null, credits: balance().credits }),
    /** Her balance came back: a read of it, or an image whose delivery told it. */
    onWork(w) {
      const p = w.plugin === ctx.id && me(w.persona || '');
      if (!p) return;
      const b = balance(p);
      if (w.kind === 'balance' && w.id === b.work) {
        if (w.status === 'done') {
          const got = balanceOf(w);
          p.state.set('balance', { ...got, at: Date.now(), error: got.credits === null && !got.note ? ctx.t('balance.none') : '', work: null });
          ctx.changed();
          // an image finished while this read was going: read it again so the credits include that image too
          if (recheck.delete(p.slug) && tool(p)) readBalance({ persona: p.slug, office: w.office || null, from: ctx.tr('events.office') });
          return;
        }
        if (['failed', 'cancelled'].includes(w.status)) p.state.set('balance', { ...b, error: w.error || ctx.t('balance.none'), work: null });
        else return;
      } else if (w.kind === 'image' && w.status === 'done') {
        const told = w.data?.credits ?? w.data?.balance;
        const has = told !== null && told !== undefined && told !== '' && Number.isFinite(Number(told));
        if (has) p.state.set('balance', { ...b, ...balanceOf(w), at: Date.now(), error: '' });
        else if (checking(p)) { recheck.add(p.slug); return; }
        else if (tool(p)) {
          // the image finished without reporting the balance: ask her agent for it (it spends nothing), so the
          // credits are up to date as soon as the image (or all the images of the work) is ready
          readBalance({ persona: p.slug, office: w.office || null, from: ctx.tr('events.office') });
          return;
        } else return;
      } else return;
      ctx.changed();
    },
  };
}

export default { migrate, setup };
