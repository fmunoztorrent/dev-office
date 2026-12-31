// The youtube plugin, on the office's side: the YouTube researcher and everything she brings. Your YouTube account
// (the Google sign-in), your playlists and their videos, each video's transcript into the archive, the gallery of
// templates and the articles her department's agent writes (./desk.js). The office lends it what it works with
// (ctx, server/plugins.js); everything of its own is here: its routes (/v1/plugins/youtube/api/…), its MCP tools
// (youtube_search, youtube_videos, import_youtube), its settings and its state (its table plugin_youtube_state) and your tokens
// (youtube.json in its folder).

import fs from 'node:fs';
import path from 'node:path';
import { YouTube, parseYouTube, importVideos, playlistUrl, playlistTag, useTexts as ytTexts } from './youtube.js';
import { YoutubeDesk, useTexts as deskTexts } from './desk.js';
import { PRESETS as TRANSCRIBE, HOWTO } from '../client/tool.js';

const MAX_IMPORT = 200;

/**
 * What the office had before plugins, made the plugin's (once: each step does nothing the second time):
 *   - the desk (settings 'youtube-desk') → its state; the OAuth app's file (prefs.youtube.clientFile) → its settings;
 *     the transcription tool (prefs.tools.transcribe, ⚙ › Tools) → its state
 *   - your tokens (youtube.json next to the database) → its folder
 *   - R&D's expert of the skill youtube-research → its persona (her name and look, if you changed them), and the
 *     archive's copy of that skill the office wrote → gone (the plugin installs its own)
 */
export function migrate(ctx) {
  const { store } = ctx;
  const setting = (key) => { try { return JSON.parse(store.db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? 'null'); } catch { return null; } };
  if (ctx.state.get('desk') === null) {
    const old = setting('youtube-desk');
    if (old && typeof old === 'object') ctx.state.set('desk', old);
  }
  if (ctx.state.get('settings') === null) {
    const file = setting('prefs')?.youtube?.clientFile;
    ctx.state.set('settings', { clientFile: typeof file === 'string' ? file : '' });
  }
  if (ctx.state.get('transcribe') === null) {
    const old = setting('prefs')?.tools?.transcribe;
    if (old) ctx.state.set('transcribe', ctx.kit.cleanTool(old, TRANSCRIBE).ok ? old : null);
  }
  const base = store.file && store.file !== ':memory:' ? path.dirname(store.file) : null;
  const was = base && path.join(base, 'youtube.json');
  if (was && ctx.dataDir && fs.existsSync(was) && !fs.existsSync(path.join(ctx.dataDir, 'youtube.json'))) {
    fs.mkdirSync(ctx.dataDir, { recursive: true, mode: 0o700 });
    fs.renameSync(was, path.join(ctx.dataDir, 'youtube.json'));
  }
  const expert = store.findExpert?.('youtube-research');
  if (expert) {
    const { name, sex, style, shirt, hair, glasses, skin, beard, personality } = expert.look || {};
    const look = Object.fromEntries(Object.entries({ name, sex, style, shirt, hair, glasses, skin, beard, personality }).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    const own = ctx.manifest.persona?.look || {};
    const changed = Object.fromEntries(Object.entries(look).filter(([k, v]) => own[k] !== v));
    if (Object.keys(changed).length && !store.getPlugin(ctx.id)?.persona) store.savePlugin(ctx.id, { persona: changed });
    store.deleteExpert?.(expert.id);
  }
  const skill = store.listKnowledge({ kind: 'skill', limit: 500 }).find((e) => e.name === 'youtube-research');
  if (skill && ['la empresa', 'the company'].includes(skill.source)) store.deleteKnowledge(skill.id);
}

export function setup(ctx) {
  ytTexts(ctx.t);
  deskTexts(ctx.t, ctx.tr);
  const T = ctx.t;
  const settings = () => ({ clientFile: '', ...(ctx.state.get('settings', {}) || {}) });
  const youtube = new YouTube({
    clientFile: () => settings().clientFile,
    tokenFile: ctx.dataDir ? path.join(ctx.dataDir, 'youtube.json') : null,
    ...ctx.options,
  });
  // the tool for the videos without captions (her settings page): a preset, or your own
  const transcriber = () => ctx.kit.toolOf(ctx.state.get('transcribe', null), TRANSCRIBE);
  const desk = new YoutubeDesk({ ctx, youtube, transcriber });
  const redirect = () => ctx.url('/callback');

  // what her desk does: she says it on her floors, and the log hears it
  const says = (kind, extra = {}) => ctx.send({ kind, ts: Date.now(), ...extra });
  desk.on('request', (r) => { says('request', { text: r.playlist.title, n: r.videos.length, template: r.template?.name || '' }); ctx.log(T('desk.log.request', { playlist: r.playlist.title, n: r.videos.length })); ctx.changed(); });
  desk.on('loaded', (x) => says('loaded', { text: x.playlist.title, n: x.n }));
  desk.on('skill', (x) => { says('skillAsk', { text: x.title }); ctx.log(T('desk.log.skill', { title: x.title })); });
  desk.on('change', () => ctx.changed());

  /** A video, a playlist or a list of videos, into the archive (one document per transcript). */
  async function importer(b = {}) {
    const ref = b.playlist || b.url || '';
    const parsed = parseYouTube(ref);
    let videos = Array.isArray(b.videos) ? b.videos.map(String) : [], playlist = null;
    if (parsed?.kind === 'playlist') {
      try {
        const pl = await youtube.playlist(parsed.id);
        playlist = pl.playlist;
        const want = new Set(videos);
        videos = want.size ? pl.videos.filter((v) => want.has(v.id)) : pl.videos;
      } catch (err) {
        // without the sign-in or a key, a playlist cannot be listed: its videos still can, one by one
        if (!videos.length) return { ok: false, code: err.code, error: err.message };
        playlist = { id: parsed.id, title: b.playlistTitle || parsed.id, url: playlistUrl(parsed.id) };
      }
    } else if (parsed?.kind === 'video' && !videos.length) videos = [parsed.id];
    if (!videos.length) return { ok: false, error: T('youtube.err.nothing') };
    if (videos.length > MAX_IMPORT) return { ok: false, error: T('youtube.err.tooMany', { n: MAX_IMPORT }) };
    const office = b.office ? ctx.office(b.office)?.id || null : null;
    const out = await importVideos(youtube, ctx.knowledge, { videos, playlist, office, project: b.project || null, tags: b.tags || [], refresh: !!b.refresh, from: b.from || ctx.tr('events.you'), lang: b.lang });
    const n = out.saved.filter((x) => x.action !== 'there').length;
    if (n) {
      const title = playlist?.title || out.saved[0]?.title || '';
      ctx.floor('archive', 'say', { text: T('react.archive', { title, n }), icon: '🎞', n });
      ctx.log(T('log.archive', { title, n }));
    }
    return out;
  }

  const ok = (json, status = 200) => ({ status: json.ok === false ? json.status || 400 : status, json });
  const caught = async (fn) => { try { return await fn(); } catch (err) { return { status: 400, json: { ok: false, code: err.code, error: err.message } }; } };

  /** Its routes: /v1/plugins/youtube/api<path>. */
  async function route({ method, path: p, query, body }) {
    const q = (k) => query.get(k);
    let m;
    // your account (the Google sign-in) and the OAuth app's file
    if (method === 'GET' && (p === '' || p === '/')) return ok({ ok: true, ...youtube.status(), redirect: redirect() });
    if (method === 'GET' && p === '/login') {
      const out = youtube.authUrl({ redirect: redirect() });
      return out.ok ? { redirect: out.url } : { status: 400, page: { title: T('youtube.page.title'), text: out.error } };
    }
    if (method === 'GET' && p === '/callback') {
      const out = await youtube.callback({ code: q('code'), state: q('state'), error: q('error') });
      ctx.changed();
      return { status: out.ok ? 200 : 400, page: { title: T('youtube.page.title'), text: out.ok ? T('youtube.page.done', { channel: out.channel?.title || '—' }) : out.error, close: T('youtube.page.close') } };
    }
    if (method === 'POST' && p === '/logout') { const out = await youtube.logout(); ctx.changed(); return ok(out); }
    if (method === 'GET' && p === '/settings') return ok({ ok: true, ...settings() });
    // the transcription tool (GET, PUT { tool }): written in her departments' folders (tools/youtube.md)
    if (method === 'GET' && p === '/transcribe') return ok({ ok: true, tool: transcriber() });
    if (method === 'PUT' && p === '/transcribe') {
      const b = await body();
      const r = ctx.kit.cleanTool(b.tool ?? null, TRANSCRIBE);
      if (!r.ok) return ok({ ok: false, status: 400, error: ctx.tr(`toolkit.err.${r.error.key}`, r.error) });
      ctx.state.set('transcribe', typeof b.tool === 'string' && b.tool !== 'off' ? b.tool : r.tool);
      ctx.resync();
      ctx.changed();
      return ok({ ok: true, tool: transcriber() });
    }
    if (method === 'PUT' && p === '/settings') {
      const b = await body();
      const file = String(b.clientFile ?? '').trim();
      // a path to Google's JSON (never its contents: the secret stays in that file)
      if (file && (file.length > 500 || file.startsWith('{'))) return ok({ ok: false, status: 400, error: T('settings.fileBad') });
      ctx.state.set('settings', { ...settings(), clientFile: file });
      ctx.changed();
      return ok({ ok: true, ...settings(), status: youtube.status() });
    }
    // her desk: her department's agent, the gallery, the playlists and the articles
    if (method === 'GET' && p === '/desk') return ok({ ok: true, ...desk.snapshot(q('office')), redirect: redirect() });
    // her agent's model and reasoning effort (the agent itself is chosen with PUT /v1/plugins/youtube { agent })
    if (method === 'PUT' && p === '/agent') { const out = desk.setAgentConfig(await body()); ctx.changed(); return ok(out); }
    if (method === 'GET' && p === '/templates') return ok({ ok: true, ...desk.library() });
    if (method === 'POST' && p === '/templates') return ok(desk.createTemplate(await body()), 201);
    if ((m = p.match(/^\/templates\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (method === 'PUT') return ok(desk.updateTemplate(id, await body()));
      if (method === 'DELETE') return ok(desk.removeTemplate(id));
    }
    if (method === 'PUT' && (m = p.match(/^\/playlists\/([^/]+)\/hidden$/))) { const b = await body(); return ok(desk.setHidden(decodeURIComponent(m[1]), !!b.hidden)); }
    if (method === 'GET' && p === '/articles') return ok({ ok: true, ...desk.articles() });
    if (method === 'POST' && p === '/articles') return ok(await desk.article(await body()), 202);
    if (method === 'POST' && (m = p.match(/^\/articles\/([^/]+)\/retry$/))) return ok(await desk.retryArticle(decodeURIComponent(m[1]), await body()), 202);
    if (method === 'DELETE' && (m = p.match(/^\/articles\/([^/]+)$/))) return ok(desk.discardArticle(decodeURIComponent(m[1])));
    if (method === 'POST' && (m = p.match(/^\/articles\/([^/]+)\/skill$/))) return ok(desk.skillFrom(decodeURIComponent(m[1]), await body()), 202);
    if (method === 'GET' && p === '/playlists') return caught(async () => ok({ ok: true, playlists: await desk.playlists({ hidden: q('hidden') === '1' }) }));
    // videos about a topic, to pick from: in your playlists, or in all of YouTube if you ask for it (where=youtube)
    if (method === 'GET' && p === '/search') return caught(async () => { const out = await desk.search(q('q'), { where: q('where'), lang: ctx.t('lang') }); return ok({ ...out, quote: desk.quote(out.videos.filter((v) => v.state === 'no')) }); });
    if (method === 'GET' && p === '/videos') {
      return caught(async () => {
        // each one with its transcript's entry in the archive and its state (yes, no, likely, unknown)
        const out = await desk.videos(q('playlist') || '');
        return ok({ ...out, quote: desk.quote(out.videos.filter((v) => v.state === 'no')) });
      });
    }
    if (method === 'POST' && p === '/import') return ok(await importer(await body()));
    return null;
  }

  // its MCP tools (the office's MCP server offers them while the plugin is on)
  const tools = [
    {
      name: 'youtube_search',
      title: "Search the user's playlists for videos about a topic",
      description: "Videos about a topic IN THE USER'S OWN PLAYLISTS, the closest first: title, channel, duration, when, the playlist it is in, URL and whether its transcript is already in the archive (entry). It compares words with the titles, so call it again with synonyms and in the other language. All of YouTube is the user's decision: all_youtube only when they asked for it in so many words. Show them to the user and let them pick before loading any (import_youtube).",
      inputSchema: { type: 'object', properties: { topic: { type: 'string', description: 'What the videos are about, in the words of a search' }, all_youtube: { type: 'boolean', description: 'Search all of YouTube instead of their playlists (no account needed). ONLY if the user asked for that in so many words, or said yes when you asked them' } }, required: ['topic'], additionalProperties: false },
      async run({ topic = '', all_youtube: all } = {}) {
        const out = await desk.search(topic, { where: all === true ? 'youtube' : 'mine', lang: ctx.t('lang') });
        const from = out.where === 'youtube' ? 'From all of YouTube:' : `From the user's playlists${out.skipped ? ` (could not read: ${out.skipped.join(', ')})` : ''}:`;
        const line = (v, n) => `${n + 1}. "${v.title}" · ${[v.channel, v.duration, v.ago, v.playlists && `in ${v.playlists.map((x) => `"${x}"`).join(', ')}`].filter(Boolean).join(' · ')} · ${v.url}${v.entry ? ` · in the archive: ${v.entry}` : ''}`;
        const none = `No videos about "${out.playlist.topic}".${out.where === 'mine' ? " Try synonyms and the other language. If there is still nothing, tell the user and ask whether to search all of YouTube; do not do it on your own." : ''}`;
        return { text: `${from}\n${out.videos.length ? out.videos.map(line).join('\n') : none}`, data: out };
      },
    },
    {
      name: 'youtube_videos',
      title: "A YouTube playlist's videos",
      description: "The videos of a YouTube playlist (the user's, with the sign-in in the office, or a public one), each with its duration, whether it has captions and whether its transcript is already in the archive (entry). Without playlist: the user's playlists.",
      inputSchema: { type: 'object', properties: { playlist: { type: 'string', description: "The playlist's URL or id (empty: list the user's playlists)" } }, additionalProperties: false },
      async run({ playlist = '' } = {}) {
        if (!String(playlist).trim()) {
          const playlists = await desk.playlists({ hidden: true });
          return { text: playlists.length ? playlists.map((p) => `${p.id} "${p.title}" (${p.count} videos) ${p.url}`).join('\n') : 'No playlists in this YouTube account.', data: { playlists } };
        }
        const out = await desk.videos(playlist);
        const line = (v) => `${v.id} "${v.title}" · ${v.duration} · ${v.captions ? 'captions' : 'no captions'}${v.entry ? ` · in the archive: ${v.entry}` : ''}`;
        return { text: `"${out.playlist.title}" (${out.videos.length} videos, tag ${playlistTag(out.playlist.id)})\n${out.videos.map(line).join('\n')}`, data: out };
      },
    },
    {
      name: 'import_youtube',
      title: 'Load YouTube transcripts into the archive',
      description: "Loads the transcripts of a YouTube video, of a playlist (all its videos, or the ones in videos) or of some videos into the archive, from their captions (free): one doc per video, with its URL as origin and the tags youtube, transcript and playlist-<id>. A video already there is left as it is (refresh: load it again). Returns what was saved and the videos with no captions (missing, with their minutes): those need the transcription tool (TOOLS.md › Transcribe), which may cost money.",
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: "A video's or a playlist's URL (or id)" },
          videos: { type: 'array', items: { type: 'string' }, description: "Only these videos (ids or URLs); with a playlist's url, only these of it" },
          lang: { type: 'string', description: 'The captions language preferred (es, en…; default: Spanish, then English)' },
          office: { type: 'string', description: 'Only for this department (id or name); default: the whole company' },
          refresh: { type: 'boolean' },
        },
        additionalProperties: false,
      },
      async run({ url = '', videos, lang, office, refresh } = {}, { from } = {}) {
        if (!String(url).trim() && !videos?.length) throw new Error("pass a video's or playlist's url, or videos");
        const out = await importer({ url, videos, lang, office, refresh, from: from || 'agent' });
        if (!out.ok && !out.missing?.length) throw new Error(out.error || 'nothing was imported');
        const lines = [
          ...(out.saved || []).map((x) => `📄 ${x.entry} "${x.title}" (${x.action === 'there' ? 'already in the archive' : x.action})`),
          ...(out.missing || []).map((x) => `🔇 ${x.id} "${x.title}" (${Math.round((x.seconds || 0) / 60)} min): no captions — needs TOOLS.md › Transcribe`),
          ...(out.failed || []).map((x) => `✖ ${x.id} "${x.title}": ${x.error}`),
        ];
        return { text: `${out.playlist ? `Playlist "${out.playlist.title}" (tag ${playlistTag(out.playlist.id)})\n` : ''}${lines.join('\n')}`, data: out };
      },
    },
  ];

  return {
    route,
    tools,
    // what her department's agent reads: tools/youtube.md (how to transcribe a video without captions)
    folder: () => ({ doc: ctx.kit.howTo(transcriber(), HOWTO), tools: [transcriber()] }),
    /** What the browsers get (in the hello and with each change). */
    snapshot: () => ({ ...desk.snapshot(), account: youtube.status() }),
    /** A YouTube URL given to the archive (⚙ › import, `archive import`, POST /v1/knowledge/import): its transcripts. */
    importUrl: (url, opts = {}) => (parseYouTube(url) ? importer({ ...opts, url }) : null),
    /** An article of hers (or a skill she made) landed in the archive: she says so. */
    onKnowledge(e) {
      if (e.tags?.includes('youtube') && (e.kind === 'article' || e.kind === 'skill')) { says(e.kind, { text: e.title }); ctx.changed(); }
    },
    // the parts, for the tests and for whoever reads this
    youtube, desk,
  };
}

export default { migrate, setup };
