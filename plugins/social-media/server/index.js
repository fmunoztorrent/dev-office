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
export const WHEN = ['queue', 'now', 'draft'];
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
  const tool = () => ctx.kit.toolOf(ctx.state.get('tool', null), PRESETS);
  const ok = (json, status = 200) => ({ status: json.ok === false ? json.status || 400 : status, json });
  const fail = (status, error) => ok({ ok: false, status, error });
  // your networks as his agent last read them from the tool (Buffer's channels): { list, at, error, work }
  const channels = () => ({ list: [], at: 0, error: '', work: null, ...(ctx.state.get('channels', {}) || {}) });
  const reading = () => { const w = channels().work && ctx.works.get(channels().work); return w?.status === 'working' ? w : null; };

  /** His agent reads your networks from the tool (a work of his own: it never publishes anything). */
  function readChannels({ from, office } = {}) {
    if (!tool()) return fail(409, ctx.t('err.noTool'));
    const going = reading();
    if (going) return ok({ ok: true, work: going, already: true });
    const out = ctx.works.create({ kind: 'channels', title: ctx.t('channels.title'), brief: ctx.t('brief.channels'), by: from, office });
    if (!out.ok) return ok(out);
    ctx.state.set('channels', { ...channels(), work: out.work.id, error: '' });
    ctx.changed();
    return ok({ ok: true, work: out.work }, 202);
  }

  /**
   * A post of his, published by his agent in the channels you chose (only those), when you say: to the queue,
   * now or as a draft. With its images: the post's own and the ones the graphic designer made for it.
   */
  function publish(id, { channels: ids = [], when = 'queue', from, office } = {}) {
    const post = ctx.works.get(id);
    if (!post || post.kind !== 'post') return fail(404, ctx.tr('works.err.unknown', { id }));
    if (post.status !== 'done') return fail(409, ctx.tr('works.err.notDone', { title: post.title }));
    if (!tool()) return fail(409, ctx.t('err.noTool'));
    if (!WHEN.includes(when)) return fail(400, ctx.t('err.when', { list: WHEN.join(', ') }));
    const known = channels().list;
    const want = [...new Set((Array.isArray(ids) ? ids : [ids]).map(String))];
    if (!want.length) return fail(400, ctx.t('err.noChannels'));
    const bad = want.find((x) => !known.some((c) => c.id === x));
    if (bad) return fail(400, ctx.t('err.unknownChannel', { id: bad }));
    const chosen = known.filter((c) => want.includes(c.id));
    const images = [...post.files, ...(post.children || []).filter((c) => c.kind === 'image' && c.status === 'done').flatMap((c) => c.files)].filter((f) => f.image).map((f) => f.path);
    const brief = [
      ctx.t('brief.publish', { title: post.title, when: ctx.t(`when.${when}`) }),
      chosen.map((c) => `- ${c.service || '?'} «${c.name}» (id ${c.id})`).join('\n'),
      images.length ? `${ctx.t('brief.images')}\n${[...new Set(images)].map((f) => `- ${f}`).join('\n')}` : ctx.t('brief.noImages'),
      ctx.t('brief.published'),
    ].join('\n\n');
    const names = chosen.map((c) => c.name).join(', ');
    return ok(ctx.works.create({ kind: 'publication', from: { work: post.id }, title: ctx.t(`publish.${when}`, { names }), brief, by: from, office, data: { channels: chosen, when } }), 202);
  }

  /** Its routes: /v1/plugins/social-media/api — its tool (GET, PUT { tool }), your networks, publishing a post. */
  async function route({ method, path: p, body }) {
    let m;
    if (p === '/channels' && method === 'GET') return ok({ ok: true, ...channels(), reading: !!reading(), tool: !!tool() });
    if (p === '/channels' && method === 'POST') { const b = await body(); return readChannels({ from: b.from, office: b.office || null }); }
    if ((m = p.match(/^\/posts\/(w-[\w-]+)\/publish$/)) && method === 'POST') { const b = await body(); return publish(m[1], b); }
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
    // what his department's agent reads: tools/social-media.md, with the tool's MCP server and permissions
    folder: () => ({ doc: ctx.kit.howTo(tool(), HOWTO), tools: [tool()] }),
    snapshot: () => ({ tool: tool() ? tool().preset || 'custom' : null, channels: channels().list.length, reading: !!reading() }),
    /** His agent delivered your networks (or could not): they are kept for the next post. */
    onWork(w) {
      if (w.kind !== 'channels' || w.id !== channels().work) return;
      if (w.status === 'done') {
        const list = channelsOf(w);
        ctx.state.set('channels', { list, at: Date.now(), error: list.length ? '' : ctx.t('err.noneRead'), work: null });
      } else if (w.status === 'failed') ctx.state.set('channels', { ...channels(), error: w.error || ctx.t('err.noneRead'), work: null });
      else return;
      ctx.changed();
    },
    channels, publish, readChannels,
  };
}

export default { migrate, setup };
