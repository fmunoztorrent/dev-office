// The desk of the YouTube researcher (the youtube plugin's persona): what youtube-content-by-playlist did, as
// the office does it. She works every day in the departments the plugin is in (public/sim.js `setResidents`)
// and she is the way in to all of it (client/desk.js); the game is the frontend and her department's agent the
// backend:
//
//   playlists   yours, read from YouTube (server/youtube.js); hiding one is a view filter, never a deletion
//   videos      each with its transcript's state, decided here only (`transcriptState`):
//                 yes      its transcript is in the archive (free to use)
//                 no       we looked and it has no captions: the only one that needs the paid transcription
//                 likely   YouTube says it has a caption track
//                 unknown  never looked at (YouTube's API does not report automatic captions)
//   gallery     the presets (in code, `builtin:<id>`) and your templates (kept in the database); a template
//               and your free text add up, never one or the other
//   articles    one request = one brief to R&D's agent with every selected video: the captions are
//               loaded first (free); a video in the `no` state is transcribed only if you accepted it when
//               asking (and was `no` when you asked); if none ends up with a transcript nothing is sent.
//               The agent writes ONE article and saves it in the archive (kind article, tags youtube and the
//               playlist's), with its key conclusions as proposals: for the company's standards or for a
//               department's or project's instructions (`for`), incorporated with one click.
//   next        an article goes on to the other personas (server/works.js): a post for social media by the
//               community manager, its images by the graphic designer… (the actions that take an `article`)
//
// The office never writes the article, never transcribes and never spends: its agent does, with its skill
// (youtube-research) and its tool (tools/youtube.md: Transcribe).

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { parseYouTube, importVideos, sourceTag, watchUrl, cleanTopic } from './youtube.js';
import { rankVideos } from './find.js';

// its texts (the plugin's) and the office's: server/index.js gives them (`useTexts`)
let T = (key) => key, C = (key) => key;
export function useTexts(plugin, core) { T = plugin; C = core; }
const CORE = /^(events|err\.unknown(Office|Knowledge))/;
const tr = (key, vars) => (CORE.test(key) ? C(key, vars) : T(key, vars));

/** The gallery's presets: the styles of youtube-content-by-playlist, and what an article can be for. */
export const PRESETS = ['tutorial', 'executive', 'beginners', 'deep', 'comparison', 'social', 'skill', 'instructions', 'standards'];
export const BUILTIN = 'builtin:';
export const LIMITS = { name: 80, description: 200, body: 4000, prompt: 2000 };
const MAX_VIDEOS = 50;
const MAX_REQUESTS = 60;
const MAX_FOUND = 300; // videos found that are remembered
const READERS = 4;     // playlists read at once
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

/** Words that make a template or a request one for social media (the image for it is then proposed). */
const SOCIAL = /\b(redes(?: sociales)?|social(?: media)?|linkedin|twitter|instagram|tiktok|facebook|threads|hilo|thread|carrusel|carousel|posts?)\b/i;

/** Whether an article is for social media: its template is the social preset, or it or your text names a network. */
export function isSocial(template = null, prompt = '') {
  if (template?.id === `${BUILTIN}social`) return true;
  return SOCIAL.test([template?.name, template?.description, prompt].filter(Boolean).join(' '));
}

/** A video's transcript state (see above). `noCaptions`: the ids we looked at and found nothing. */
export function transcriptState(v, noCaptions = {}) {
  if (v.entry) return 'yes';
  if (noCaptions[v.id]) return 'no';
  if (v.captions) return 'likely';
  return 'unknown';
}

export class YoutubeDesk extends EventEmitter {
  /**
   * @param ctx      what the office lends the plugin (server/plugins.js): the database and the archive's
   *                 entries, its own state (templates, hidden playlists, videos without captions, requests),
   *                 the agents (the brief goes to her department's) and the tasks (how each request is going)
   * @param youtube  the YouTube client (./youtube.js)
   */
  constructor({ ctx, youtube, transcriber = () => null }) {
    super();
    Object.assign(this, { ctx, youtube, transcriber });
    this.found = new Map(); // video id → what a search said of it (the last MAX_FOUND)
  }

  #state() {
    const v = this.ctx.state.get('desk', {}) || {};
    const arr = (x) => (Array.isArray(x) ? x : []);
    const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    return { templates: arr(v.templates), hidden: arr(v.hidden).map(String), noCaptions: obj(v.noCaptions), requests: arr(v.requests) };
  }
  #save(patch) { return this.ctx.state.set('desk', { ...this.#state(), ...patch }); }

  /**
   * The department she works for and its agent: the one asked for (where you clicked her), else the first of
   * hers that has an agent. { office, agent, config } (agent null when she has no agent yet). The configured
   * agent is found even when she works without a department of her own (her own folder).
   */
  department(id = null) {
    const offices = this.ctx.departments();
    const picked = id ? offices.find((o) => o.id === id) : null;
    const office = picked || offices.find((o) => this.ctx.agentOf(o)) || offices[0] || this.ctx.offices?.()[0] || null;
    const agent = this.ctx.agentOf(office || null) || this.ctx.agentOf(null);
    const config = this.agentConfig();
    return { office, agent: agent ? { id: agent.id, name: agent.name, harness: agent.harness, path: agent.path, ...config } : null, config };
  }

  /** The model and reasoning effort chosen for her agent ('' means its own). */
  agentConfig() {
    const v = this.ctx.state.get('agentConfig', {}) || {};
    return {
      model: typeof v.model === 'string' ? v.model : '',
      effort: EFFORTS.includes(v.effort) ? v.effort : '',
    };
  }

  /** Sets her agent's model and reasoning effort (validate and keep); { ok, config } or { ok: false, status, error }. */
  setAgentConfig(input = {}) {
    const model = String(input.model ?? '').trim();
    if (model && !/^[\w.:@[\]/-]{1,80}$/.test(model)) return { ok: false, status: 400, error: tr('desk.err.model', { model }) };
    const effort = String(input.effort ?? '').trim().toLowerCase();
    if (effort && !EFFORTS.includes(effort)) return { ok: false, status: 400, error: tr('desk.err.effort', { effort }) };
    const config = { model, effort };
    this.ctx.state.set('agentConfig', config);
    this.emit('change');
    return { ok: true, config };
  }

  // ---------------------------------------------------------------- the gallery

  /** The presets (read-only) and your templates: { presets: [t], custom: [t] }, each { id, name, description, body, target? }. */
  library() {
    const presets = PRESETS.map((id) => ({
      id: `${BUILTIN}${id}`, name: tr(`desk.presets.${id}.name`), description: tr(`desk.presets.${id}.description`), body: tr(`desk.presets.${id}.body`),
      // what an article for the company is for: where its key conclusions go
      ...(id === 'standards' ? { target: 'company' } : id === 'instructions' ? { target: 'office' } : id === 'skill' ? { target: 'skill' } : {}),
    }));
    return { presets, custom: this.#state().templates };
  }

  #check({ name, description = '', body }) {
    name = String(name ?? '').trim(); description = String(description ?? '').trim(); body = String(body ?? '').trim();
    if (!name) return { error: tr('desk.err.name') };
    if (!body) return { error: tr('desk.err.body') };
    for (const [k, v] of Object.entries({ name, description, body })) if (v.length > LIMITS[k]) return { error: tr('desk.err.long', { field: tr(`desk.field.${k}`), n: LIMITS[k] }) };
    return { name, description, body };
  }

  /** A new template of yours. */
  createTemplate(input = {}) {
    const c = this.#check(input);
    if (c.error) return { ok: false, error: c.error };
    const tpl = { id: `tpl-${randomUUID().slice(0, 8)}`, ...c, createdAt: Date.now() };
    this.#save({ templates: [...this.#state().templates, tpl] });
    this.emit('change');
    return { ok: true, template: tpl };
  }

  /** Changes one of your templates (a preset cannot be changed: duplicate it). */
  updateTemplate(id, input = {}) {
    if (String(id).startsWith(BUILTIN)) return { ok: false, status: 400, error: tr('desk.err.preset') };
    const list = this.#state().templates;
    const cur = list.find((x) => x.id === id);
    if (!cur) return { ok: false, status: 404, error: tr('desk.err.template') };
    const c = this.#check({ ...cur, ...input });
    if (c.error) return { ok: false, error: c.error };
    const next = { ...cur, ...c, updatedAt: Date.now() };
    this.#save({ templates: list.map((x) => (x.id === id ? next : x)) });
    this.emit('change');
    return { ok: true, template: next };
  }

  removeTemplate(id) {
    if (String(id).startsWith(BUILTIN)) return { ok: false, status: 400, error: tr('desk.err.preset') };
    const list = this.#state().templates;
    if (!list.some((x) => x.id === id)) return { ok: false, status: 404, error: tr('desk.err.template') };
    this.#save({ templates: list.filter((x) => x.id !== id) });
    this.emit('change');
    return { ok: true };
  }

  /** A template by id: a preset or one of yours (null if there is none). */
  template(id) {
    if (!id) return null;
    const lib = this.library();
    return [...lib.presets, ...lib.custom].find((x) => x.id === id) || null;
  }

  // ---------------------------------------------------------------- playlists and videos

  /** Your playlists, each with `hidden` (a view filter: it stays selectable and readable). */
  async playlists({ hidden = false } = {}) {
    const hide = new Set(this.#state().hidden);
    const all = (await this.youtube.playlists()).map((p) => ({ ...p, hidden: hide.has(p.id) }));
    return hidden ? all : all.filter((p) => !p.hidden);
  }

  setHidden(id, hidden) {
    const set = new Set(this.#state().hidden);
    if (hidden) set.add(String(id)); else set.delete(String(id));
    this.#save({ hidden: [...set] });
    return { ok: true, id, hidden: !!hidden };
  }

  /**
   * Videos about a topic, each with its transcript's entry and state: the same shape as a playlist's (`playlist.topic`).
   * They come from your playlists. All of YouTube is only searched when you say so: `where: 'youtube'`, and nothing else.
   */
  async search(topic, { where = 'mine', lang } = {}) {
    const q = cleanTopic(topic), out = where === 'youtube' ? { where, ...(await this.youtube.search(q, { lang })) } : { where: 'mine', topic: q, url: '', ...(await this.#mine(q)) };
    // what was found is remembered, to know the titles of what you pick (#ofTopic)
    for (const v of out.videos) { this.found.delete(v.id); this.found.set(v.id, v); }
    while (this.found.size > MAX_FOUND) this.found.delete(this.found.keys().next().value);
    return this.#withState({ where: out.where, ...(out.skipped?.length ? { skipped: out.skipped } : {}), playlist: { id: null, topic: q, title: q, url: out.url }, videos: out.videos.map((v) => ({ ...v })) });
  }

  /** The ones of your playlists (not of those you hid): { videos (each with the `playlists` it is in), skipped: the ones that could not be read }. */
  async #mine(topic) {
    const lists = (await this.playlists()).filter((p) => p.count !== 0), read = [], errors = [], skipped = [];
    const queue = lists.map((p, i) => [p, i]);
    const reader = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [p, i] = next;
        try { read[i] = (await this.youtube.playlist(p.id)).videos; } catch (err) { errors.push(err); skipped.push(p.title); }
      }
    };
    await Promise.all(Array.from({ length: READERS }, reader));
    // none could be read: that is not «there are none»
    if (errors.length && errors.length === lists.length) throw errors[0];
    const all = new Map();
    lists.forEach((p, i) => { for (const v of read[i] || []) { const had = all.get(v.id); if (had) had.playlists.push(p.title); else all.set(v.id, { ...v, playlists: [p.title] }); } });
    return { videos: rankVideos([...all.values()], topic), skipped };
  }

  /** Whether each video's transcript is there, or could be. */
  #withState(out) {
    const no = this.#state().noCaptions;
    for (const v of out.videos) {
      v.entry = this.ctx.knowledge.byOrigin(v.url)?.id || null;
      v.state = transcriptState(v, no);
    }
    return { ok: true, ...out };
  }

  /**
   * The videos picked of a topic: nothing is searched again. One that is not remembered any more (the office was
   * restarted) is still a video: its title comes with its captions.
   */
  #ofTopic(topic, ids) {
    const q = cleanTopic(topic);
    const videos = [...ids].filter((id) => /^[\w-]{11}$/.test(id)).map((id) => ({ ...(this.found.get(id) || { id, title: id, channel: '', seconds: 0, duration: '', captions: false, url: watchUrl(id) }) }));
    return this.#withState({ playlist: { id: null, topic: q, title: q, url: '' }, videos });
  }

  /** A playlist and its videos, each with its transcript's entry and state. */
  async videos(ref) {
    const out = await this.youtube.playlist(ref);
    this.#withState(out);
    out.playlist.hidden = this.#state().hidden.includes(out.playlist.id);
    return { ok: true, ...out };
  }

  /**
   * What a selection would need to transcribe (the videos in the `no` state) and their minutes: the
   * quote you accept or not before asking. The tool and its cost are her settings' (⚙ › Plugins).
   */
  quote(videos = []) {
    const no = videos.filter((v) => v.state === 'no');
    const tool = this.transcriber();
    return { videos: no.map((v) => ({ id: v.id, title: v.title, seconds: v.seconds || 0 })), minutes: Math.ceil(no.reduce((s, v) => s + (v.seconds || 0), 0) / 60), tool: tool ? { name: tool.name || tool.preset || tool.via, paid: !!tool.paid, cost: tool.cost || '' } : null };
  }

  // ---------------------------------------------------------------- articles

  /**
   * Asks her agent for articles from some videos of a playlist, or of the ones found about a topic:
   *   { playlist | topic, videos: [id], template?, prompt?, for?: 'company' | office id | 'skill' | 'none', transcribe?: true, perVideo?: true }
   * Without `perVideo` (or with only one video) it is ONE article with all of them; with it, one article per
   * video. Returns { ok, request, task, requests, tasks } or { ok: false, status, error, quote? } (a selection
   * that needs a transcription you did not accept comes back with its quote, so it can be shown and accepted).
   */
  async article(b = {}) {
    const dept = this.department(b.office || null);
    if (!dept.agent) return { ok: false, status: 409, error: tr('err.noDept') };
    const topic = String(b.topic ?? '').trim(), ref = topic ? null : parseYouTube(b.playlist || '');
    if (!topic && ref?.kind !== 'playlist') return { ok: false, status: 400, error: tr('youtube.err.notPlaylist', { ref: b.playlist || '' }) };
    const want = new Set((Array.isArray(b.videos) ? b.videos : []).map(String));
    if (!want.size) return { ok: false, status: 400, error: tr('desk.err.noVideos') };
    if (want.size > MAX_VIDEOS) return { ok: false, status: 400, error: tr('youtube.err.tooMany', { n: MAX_VIDEOS }) };
    const tpl = b.template ? this.template(b.template) : null;
    if (b.template && !tpl) return { ok: false, status: 400, error: tr('desk.err.template') };
    const prompt = String(b.prompt ?? '').trim();
    if (prompt.length > LIMITS.prompt) return { ok: false, status: 400, error: tr('desk.err.long', { field: tr('desk.field.prompt'), n: LIMITS.prompt }) };
    // where the key conclusions go: the template says it (standards, a department's instructions, a skill), or you;
    // 'none' is just the article, with no conclusions to incorporate anywhere
    const target = b.for || (tpl?.target === 'company' ? 'company' : tpl?.target === 'skill' ? 'skill' : null) || 'company';
    let forOffice = null;
    if (target !== 'company' && target !== 'skill' && target !== 'none') {
      forOffice = this.ctx.office(target);
      if (!forOffice) return { ok: false, status: 400, error: tr('err.unknownOffice', { office: target }) };
    }

    let pl;
    try { pl = topic ? this.#ofTopic(topic, want) : await this.videos(ref.id); } catch (err) { return { ok: false, status: 400, code: err.code, error: err.message }; }
    const chosen = pl.videos.filter((v) => want.has(v.id));
    if (!chosen.length) return { ok: false, status: 400, error: tr('desk.err.noVideos') };
    // the quote: the videos already known to have no captions. Not accepted → nothing happens.
    const quote = this.quote(chosen);
    if (quote.videos.length && !b.transcribe) return { ok: false, status: 402, error: tr('desk.err.accept', { n: quote.videos.length, min: quote.minutes }), quote };
    const authorized = new Set(quote.videos.map((v) => v.id));

    // the captions first (free): the ones not in the archive and not known to lack them
    const from = topic ? { playlist: null, tags: [sourceTag(pl.playlist)] } : { playlist: pl.playlist };
    const load = chosen.filter((v) => v.state === 'likely' || v.state === 'unknown');
    if (load.length) {
      const out = await importVideos(this.youtube, this.ctx.knowledge, { videos: load, ...from, from: tr('desk.from') });
      for (const s of out.saved) { const v = chosen.find((x) => x.id === s.id); if (v) { v.entry = s.entry; v.state = 'yes'; if (v.title === v.id) v.title = s.title; } }
      if (out.missing.length) {
        // they had none: the next request quotes them (they were not in this one's quote, so they are not transcribed)
        const no = { ...this.#state().noCaptions };
        for (const m of out.missing) { no[m.id] = Date.now(); const v = chosen.find((x) => x.id === m.id); if (v) { v.state = 'no'; if (v.title === v.id) v.title = m.title; } }
        this.#save({ noCaptions: no });
      }
      if (out.saved.some((x) => x.action !== 'there')) this.emit('loaded', { playlist: pl.playlist, n: out.saved.filter((x) => x.action !== 'there').length });
    }
    const withText = chosen.filter((v) => v.state === 'yes');
    if (!withText.length && !authorized.size) return { ok: false, status: 400, error: tr('desk.err.noTranscripts') };

    const groups = b.perVideo && chosen.length > 1 ? chosen.map((v) => [v]) : [chosen];
    const direction = [tpl?.body, prompt].filter(Boolean).join('\n\n');
    const social = isSocial(tpl, prompt);
    const tags = ['youtube', sourceTag(pl.playlist)];
    const forLine = target === 'none' ? tr('desk.brief.forNone') : target === 'skill' ? tr('desk.brief.forSkill') : forOffice ? tr('desk.brief.forOffice', { name: forOffice.name, id: forOffice.id }) : tr('desk.brief.forCompany');
    const config = this.agentConfig();
    const requests = [], tasks = [];
    for (const group of groups) {
      // the brief: what it is for, the author's direction (template + free text), the sources
      const lines = group.map((v) => {
        if (v.state === 'yes') return `- [${v.entry}] ${v.title} (${v.url})`;
        if (authorized.has(v.id)) return `- ${tr('desk.brief.transcribe', { title: v.title, url: v.url, min: Math.ceil((v.seconds || 0) / 60) })}`;
        return `- ${tr('desk.brief.titleOnly', { title: v.title, url: v.url })}`;
      });
      const text = [
        tr(topic ? 'desk.brief.headTopic' : 'desk.brief.head', { playlist: pl.playlist.title, url: pl.playlist.url, n: group.length }),
        forLine,
        social ? tr('desk.brief.social') : '',
        direction ? `${tr('desk.brief.direction')}\n${direction}` : '',
        `${tr('desk.brief.sources')}\n${lines.join('\n')}`,
        tr(target === 'none' ? 'desk.brief.saveNone' : 'desk.brief.save', { tags: tags.join(', ') }),
      ].filter(Boolean).join('\n\n');
      const label = groups.length > 1 ? group[0].title : pl.playlist.title;
      const title = `📰 ${tpl ? `${tpl.name} · ` : ''}${label}`.slice(0, 300);
      const out = this.ctx.agents.run({
        target: dept.agent.id, entry: 'prompt', text, title, from: b.from || tr('events.you'),
        ...(config.model ? { model: config.model } : {}), ...(config.effort ? { effort: config.effort } : {}),
      });
      if (!out.ok) return { ok: false, status: 400, error: out.error };
      const request = {
        id: `yt-${randomUUID().slice(0, 8)}`, at: Date.now(), playlist: { id: pl.playlist.id, title: pl.playlist.title, url: pl.playlist.url, ...(topic ? { topic: pl.playlist.topic } : {}) },
        videos: group.map((v) => v.id), template: tpl ? { id: tpl.id, name: tpl.name } : null, prompt, for: target,
        transcribe: [...authorized], taskId: out.task?.id || null, tag: sourceTag(pl.playlist), social,
        ...(b.perVideo ? { perVideo: true } : {}),
      };
      requests.push(request);
      tasks.push(out.task || null);
    }
    this.#save({ requests: [...requests].reverse().concat(this.#state().requests).slice(0, MAX_REQUESTS) });
    for (const request of requests) this.emit('request', request);
    const task = tasks[0] || null;
    return { ok: true, request: requests[0], task, requests, tasks };
  }

  /** Removes a request from the desk's list (a failed article you discard). */
  discardArticle(id) {
    const list = this.#state().requests;
    if (!list.some((x) => x.id === id)) return { ok: false, status: 404, error: tr('desk.err.request') };
    this.#save({ requests: list.filter((x) => x.id !== id) });
    this.emit('change');
    return { ok: true };
  }

  /** Retries a failed request with the same videos, template, direction and destination, then drops the old one. */
  async retryArticle(id, b = {}) {
    const r = this.#state().requests.find((x) => x.id === id);
    if (!r) return { ok: false, status: 404, error: tr('desk.err.request') };
    const tplId = r.template?.id && this.template(r.template.id) ? r.template.id : undefined;
    const out = await this.article({
      office: b.office || null,
      ...(r.playlist?.topic ? { topic: r.playlist.topic } : { playlist: r.playlist?.url || r.playlist?.id }),
      videos: r.videos || [],
      template: tplId,
      prompt: r.prompt || undefined,
      for: r.for || undefined,
      transcribe: r.transcribe?.length ? true : undefined,
    });
    if (!out.ok) return out;
    this.discardArticle(id);
    return out;
  }

  /** A skill from one of this desk's articles (its key conclusions), by her department's agent. */
  skillFrom(id, { prompt = '', from, office = null } = {}) {
    const dept = this.department(office);
    if (!dept.agent) return { ok: false, status: 409, error: tr('err.noDept') };
    const e = this.ctx.knowledge.get(id);
    if (!e || e.kind !== 'article') return { ok: false, status: 404, error: tr('err.unknownKnowledge') };
    const text = [tr('desk.brief.skill', { title: e.title, id: e.id }), String(prompt).trim()].filter(Boolean).join('\n\n');
    const config = this.agentConfig();
    const out = this.ctx.agents.run({
      target: dept.agent.id, entry: 'prompt', text, title: `🧩 ${e.title}`.slice(0, 300), from: from || tr('events.you'),
      ...(config.model ? { model: config.model } : {}), ...(config.effort ? { effort: config.effort } : {}),
    });
    if (out.ok) this.emit('skill', { title: e.title });
    return out.ok ? out : { ok: false, status: 400, error: out.error };
  }

  /**
   * The desk's articles (the archive's kind article tagged youtube, newest first) and its requests, each
   * with how its task is going and the article it gave (the newest one of its playlist written after it).
   */
  articles() {
    const articles = this.ctx.knowledge.list({ kind: 'article', limit: 300 }).filter((e) => e.tags.includes('youtube'))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const tasks = new Map(this.ctx.agents.tasks().map((x) => [x.id, x]));
    const savedReq = this.#state().requests;
    // one article per request: each takes the oldest unused article of its playlist written after it
    const matched = new Map();
    const used = new Set();
    for (const r of savedReq) {
      // the tag as the archive keeps it (a request saved before that fix carries the long one)
      const tag = r.playlist?.id || r.playlist?.topic ? sourceTag(r.playlist) : r.tag;
      const hit = articles.filter((a) => !used.has(a.id) && a.tags.includes(tag) && (a.createdAt || 0) >= r.at).at(-1) || null;
      if (hit) { used.add(hit.id); matched.set(r.id, hit); }
    }
    const requests = savedReq.map((r) => {
      const task = r.taskId ? tasks.get(r.taskId) : null;
      const article = matched.get(r.id) || null;
      const status = article ? 'done' : task ? (['failed', 'cancelled'].includes(task.status) ? task.status : task.status === 'done' ? 'answered' : 'working') : 'unknown';
      return { ...r, status, social: r.social ?? isSocial(r.template, r.prompt), article: article ? { id: article.id, title: article.title } : null, error: task?.status === 'failed' ? task.detail || '' : '' };
    });
    // an article is for social media if a social request gave it (or it says so in its tags)
    const social = new Set(requests.filter((r) => r.social && r.article).map((r) => r.article.id));
    return {
      articles: articles.map((e) => ({
        id: e.id, title: e.title, excerpt: e.config?.excerpt || '', tags: e.tags, createdAt: e.createdAt, proposals: e.config?.proposals?.length || 0,
        social: social.has(e.id) || e.tags.some((x) => /^(redes|social|social-media|redes-sociales)$/.test(x)),
      })),
      requests,
    };
  }

  /** What the researcher's desk counts: { department, counts: { playlists?, articles, working }, latest }. */
  snapshot(office = null) {
    const { articles, requests } = this.articles();
    return {
      department: this.department(office),
      articles: articles.length,
      working: requests.filter((r) => r.status === 'working').length,
      latest: articles.slice(0, 4).map((a) => ({ id: a.id, title: a.title })),
      templates: this.#state().templates.length,
      connected: !!this.youtube.status?.().connected,
    };
  }
}

export { watchUrl };
