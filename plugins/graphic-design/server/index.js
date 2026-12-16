// The graphic-design plugin, on the office's side: the graphic designer and her image tool. Her skill
// (graphic-design) goes to her departments' folders, and with it tools/graphic-design.md: how to use the tool you
// pick on her settings page (a preset, or your own command, REST API or MCP server: the office's tool kit, ctx.kit).
// Everything of its own is here: its routes (/v1/plugins/graphic-design/api), its state (its table
// plugin_graphic_design_state) and its presets (../client/tool.js). The office never makes an image: her
// department's agent does, with that tool.

import { PRESETS, HOWTO } from '../client/tool.js';

const SKILL = 'graphic-design';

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
  const tool = () => ctx.kit.toolOf(ctx.state.get('tool', null), PRESETS);
  const ok = (json, status = 200) => ({ status: json.ok === false ? json.status || 400 : status, json });

  /** Its routes: /v1/plugins/graphic-design/api — its tool (GET, PUT { tool }). */
  async function route({ method, path: p, body }) {
    if (p !== '' && p !== '/') return null;
    if (method === 'GET') return ok({ ok: true, tool: tool(), departments: ctx.departments().map((o) => o.id) });
    if (method === 'PUT') {
      const b = await body();
      const r = ctx.kit.cleanTool(b.tool ?? null, PRESETS);
      if (!r.ok) return ok({ ok: false, status: 400, error: ctx.tr(`toolkit.err.${r.error.key}`, r.error) });
      // a preset is kept by its id (it follows the preset's updates); anything else, as it is
      ctx.state.set('tool', typeof b.tool === 'string' && b.tool !== 'off' ? b.tool : r.tool);
      const written = ctx.resync();
      ctx.changed();
      return ok({ ok: true, tool: tool(), written: written.filter((x) => x.file).length });
    }
    return null;
  }

  return {
    route,
    // what her department's agent reads: tools/graphic-design.md, with the tool's MCP server and permissions
    folder: () => ({ doc: ctx.kit.howTo(tool(), HOWTO), tools: [tool()] }),
    snapshot: () => ({ tool: tool() ? tool().preset || 'custom' : null }),
  };
}

export default { migrate, setup };
