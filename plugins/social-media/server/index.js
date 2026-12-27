// The social-media plugin, on the office's side: the community manager and his publishing tool. His skill
// (social-media) goes to his departments' folders, and with it tools/social-media.md: how to use the tool you
// pick on his settings page (a preset, or your own command, REST API or MCP server: the office's tool kit, ctx.kit).
// Everything of its own is here: its routes (/v1/plugins/social-media/api), its state (its table
// plugin_social_media_state) and its presets (../client/tool.js). The office never publishes: his
// department's agent does, with that tool. Your networks are what that agent reads from the tool (`readChannels`:
// Buffer's channels), and a post goes only to the ones you tick, when you say (`publish`: queue, now or draft),
// with the images the graphic designer made for it.

import { PRESETS, HOWTO } from '../client/tool.js';

const SKILL = 'social-media';

/**
 * What the office had before plugins, made the plugin's (once):
 *   - the publishing tool (prefs.tools.publish, ⚙ › Tools) → its state
 *   - marketing's expert of the skill social-media → its persona (his name and look, if you changed them)
 *   - the archive's copy of that skill the office wrote → gone (the plugin installs its own)
 */
export function migrate(ctx) {
  const { store } = ctx;
  const setting = (key) => { try { return JSON.parse(store.db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? 'null'); } catch { return null; } };
  if (ctx.state.get('tool') === null) {
    const old = setting('prefs')?.tools?.publish;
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

/** When a post goes out: to each channel's queue, right away, or as a draft (Buffer: an idea). */
export const WHEN = ['queue', 'schedule', 'now', 'draft'];
// a scheduled post: at least a few minutes ahead, at most a year
const SOON_MS = 2 * 60_000, YEAR_MS = 366 * 86_400_000;
const MAX_CHANNELS = 50;

/**
 * The channels a work delivered: its data's `channels` (or a JSON list in its text, if the agent only wrote it),
 * each { id, service, name } — what Buffer's list_channels gives, cleaned. [] when there is none.
 */
export function channelsOf(work) {
  let list = work?.data?.channels;
  if (!Array.isArray(list)) {
    const text = String(work?.text || '');
    const block = text.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? text.match(/\[[\s\S]*\]/)?.[0] ?? '';
    try { const v = JSON.parse(block); list = Array.isArray(v) ? v : Array.isArray(v?.channels) ? v.channels : []; } catch { list = []; }
  }
  const out = [];
  for (const c of list.slice(0, MAX_CHANNELS)) {
    const id = String(c?.id ?? c?.channelId ?? '').trim().slice(0, 100);
    if (!id || out.some((x) => x.id === id)) continue;
    const service = String(c?.service ?? c?.network ?? c?.type ?? '').trim().toLowerCase().slice(0, 30);
    out.push({ id, service, name: String(c?.name ?? c?.displayName ?? c?.handle ?? service ?? id).trim().slice(0, 100) || id });
  }
  return out;
}

export function setup(ctx) {
  // each persona of his (ctx.as(slug)) works through her agent and the connections it already has (its Buffer, signed
  // in with its account): she has her own networks, and the plugin's tool unless she needs another one (her agent's
  // MCP server has another name)
  const me = (slug) => ctx.as(slug || '');
  const own = (p) => p.state.get('tool', null);
  const tool = (p = me('')) => ctx.kit.toolOf(own(p) ?? (p.slug ? own(me('')) : null), PRESETS);
  const ok = (json, status = 200) => ({ status: json.ok === false ? json.status || 400 : status, json });
  const fail = (status, error) => ok({ ok: false, status, error });
  // your networks as her agent last read them from her tool (Buffer's channels): { list, at, error, work }
  const channels = (p = me('')) => ({ list: [], at: 0, error: '', work: null, ...(p.state.get('channels', {}) || {}) });
  const reading = (p = me('')) => { const w = channels(p).work && ctx.works.get(channels(p).work); return w?.status === 'working' ? w : null; };

  /** Her agent reads your networks from her tool (a work of her own: it never publishes anything). */
  function readChannels({ from, office, persona = '' } = {}) {
    const p = me(persona);
    if (!p) return fail(404, ctx.tr('plugin.err.personaUnknown', { slug: persona }));
    if (!tool(p)) return fail(409, ctx.t('err.noTool'));
    const going = reading(p);
    if (going) return ok({ ok: true, work: going, already: true });
    const out = ctx.works.create({ persona: p.slug, kind: 'channels', title: ctx.t('channels.title'), brief: ctx.t('brief.channels'), by: from, office });
    if (!out.ok) return ok(out);
    p.state.set('channels', { ...channels(p), work: out.work.id, error: '' });
    ctx.changed();
    return ok({ ok: true, work: out.work }, 202);
  }

  /**
   * A post, published by a persona's agent (the post's own, unless you say another one) in the channels you chose
   * of hers (only those), when you say: to the queue, at a time you pick (`schedule` with `at`, its tool's own
   * scheduling), now or as a draft. With its images: the post's own and the
   * ones the graphic designer made for it.
   */
  function publish(id, { channels: ids = [], when = 'queue', at = null, from, office, persona } = {}) {
    const post = ctx.works.get(id);
    if (!post || post.kind !== 'post') return fail(404, ctx.tr('works.err.unknown', { id }));
    if (post.status !== 'done') return fail(409, ctx.tr('works.err.notDone', { title: post.title }));
    const p = me(persona ?? (post.plugin === ctx.id ? post.persona : ''));
    if (!p) return fail(404, ctx.tr('plugin.err.personaUnknown', { slug: persona }));
    if (!tool(p)) return fail(409, ctx.t('err.noTool'));
    if (!WHEN.includes(when)) return fail(400, ctx.t('err.when', { list: WHEN.join(', ') }));
    const due = when === 'schedule' ? new Date(at ?? NaN) : null;
    if (due && (Number.isNaN(due.getTime()) || due.getTime() < Date.now() + SOON_MS || due.getTime() > Date.now() + YEAR_MS)) return fail(400, ctx.t('err.at'));
    const known = channels(p).list;
    const want = [...new Set((Array.isArray(ids) ? ids : [ids]).map(String))];
    if (!want.length) return fail(400, ctx.t('err.noChannels'));
    const bad = want.find((x) => !known.some((c) => c.id === x));
    if (bad) return fail(400, ctx.t('err.unknownChannel', { id: bad }));
    const chosen = known.filter((c) => want.includes(c.id));
    const images = [...post.files, ...(post.children || []).filter((c) => c.kind === 'image' && c.status === 'done').flatMap((c) => c.files)].filter((f) => f.image).map((f) => f.path);
    const brief = [
      ctx.t('brief.publish', { title: post.title, when: ctx.t(`when.${when}`, { at: due?.toISOString() }) }),
      chosen.map((c) => `- ${c.service || '?'} «${c.name}» (id ${c.id})`).join('\n'),
      images.length ? `${ctx.t('brief.images')}\n${[...new Set(images)].map((f) => `- ${f}`).join('\n')}` : ctx.t('brief.noImages'),
      ctx.t('brief.published'),
    ].join('\n\n');
    const names = chosen.map((c) => c.name).join(', ');
    const title = ctx.t(`publish.${when}`, { names, at: due ? `${due.toISOString().slice(0, 16).replace('T', ' ')} UTC` : '' });
    return ok(ctx.works.create({ persona: p.slug, kind: 'publication', from: { work: post.id }, title, brief, by: from, office, data: { channels: chosen, when, ...(due ? { at: due.toISOString() } : {}) } }), 202);
  }

  /**
   * Its routes: /v1/plugins/social-media/api — its tool (GET, PUT { tool }), your networks, publishing a post. Each
   * one is a persona's (?persona=<slug>, or `persona` in the body; none: the plugin's own).
   */
  async function route({ method, path: sub, query, body }) {
    let m;
    const asked = query?.get?.('persona') || '';
    if (sub === '/channels' && method === 'GET') {
      const p = me(asked);
      if (!p) return fail(404, ctx.tr('plugin.err.personaUnknown', { slug: asked }));
      return ok({ ok: true, persona: p.slug, ...channels(p), reading: !!reading(p), tool: !!tool(p) });
    }
    if (sub === '/channels' && method === 'POST') { const b = await body(); return readChannels({ from: b.from, office: b.office || null, persona: b.persona ?? asked }); }
    if ((m = sub.match(/^\/posts\/(w-[\w-]+)\/publish$/)) && method === 'POST') { const b = await body(); return publish(m[1], { ...b, persona: b.persona ?? (asked || undefined) }); }
    if (sub !== '' && sub !== '/') return null;
    const p = me(asked);
    if (!p) return fail(404, ctx.tr('plugin.err.personaUnknown', { slug: asked }));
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
    // what a persona's agent reads: tools/social-media.md (another persona's: tools/social-media.<slug>.md), with
    // her tool's MCP server and permissions
    folder: (agent, p = me('')) => ({ doc: ctx.kit.howTo(tool(p), HOWTO), tools: [tool(p)] }),
    snapshot: () => ({ tool: tool() ? tool().preset || 'custom' : null, channels: channels().list.length, reading: !!reading() }),
    /** A persona's agent delivered your networks (or could not): they are kept for her next post. */
    onWork(w) {
      const p = w.kind === 'channels' && me(w.persona);
      if (!p || w.id !== channels(p).work) return;
      if (w.status === 'done') {
        const list = channelsOf(w);
        p.state.set('channels', { list, at: Date.now(), error: list.length ? '' : ctx.t('err.noneRead'), work: null });
      } else if (['failed', 'cancelled'].includes(w.status)) p.state.set('channels', { ...channels(p), error: w.error || ctx.t('err.noneRead'), work: null });
      else return;
      ctx.changed();
    },
    channels, publish, readChannels,
  };
}

export default { migrate, setup };
