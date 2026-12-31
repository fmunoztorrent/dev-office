// YouTube, for the archive: your account (the Google sign-in), your playlists and their videos (the YouTube
// Data API), and each video's transcript from its captions (YouTube's public caption tracks: no key, no
// account). Recycled from youtube-content-by-playlist (its GoogleTokenService, YouTubeApiService and
// TranscriptService, and the caption method of the youtube-transcript library), with fetch and node:crypto
// instead of googleapis: no dependencies.
//
// The sign-in is OAuth 2.0 for an app on this machine: the redirect is the office's own loopback address
// (http://127.0.0.1:<port>/v1/plugins/youtube/api/callback), with PKCE. The app's credentials come from the
// environment (DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID / _SECRET, or GOOGLE_CLIENT_ID / _SECRET) or from the JSON
// file Google Cloud gives you (DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE, or the plugin's settings in ⚙ › Plugins:
// a path, never the secret itself). Your tokens are kept in a file of their own in the plugin's folder (0600),
// never in the database. Without a sign-in, an API key (DEV_TEAM_OFFICE_YOUTUBE_KEY or YOUTUBE_API_KEY) reads public
// playlists; a single video needs neither.
//
// Videos about a topic (`search`) come from YouTube's own search, like the captions: no key, no account, no quota.
//
// Each video becomes an archive document (kind doc): its transcript with a [mm:ss] mark every minute or so,
// its URL as its origin, and the tags youtube, transcript and its playlist's (importVideos).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
// its texts: the plugin's (server/index.js gives them, `useTexts`)
let t = (key) => key;
export function useTexts(fn) { t = fn; }

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/youtube/v3';
const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const INNERTUBE_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';
const SEARCH_URL = 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false';
const SEARCH_CLIENT = { clientName: 'WEB', clientVersion: '2.20241201.00.00' };
const ONLY_VIDEOS = 'EgIQAQ=='; // YouTube's own filter: no channels, playlists or shorts shelves
const INNERTUBE_VERSION = '20.10.38';
const INNERTUBE_UA = `com.google.android.youtube/${INNERTUBE_VERSION} (Linux; U; Android 14)`;
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const TIMEOUT = 20_000;          // each request
const EXPIRY_SKEW = 5 * 60_000;  // refresh this long before the access token expires
const STATE_TTL = 10 * 60_000;   // a sign-in started and not finished is forgotten
const MAX_VIDEOS = 500;          // of a playlist (10 pages of the API)
const PLAYLIST_TTL = 60 * 60_000; // a playlist's video listing stays cached this long
export const SEARCH = { videos: 20, topic: 120 }; // how many videos a search gives, and how long a topic may be
const LANGS = ['es', 'en'];      // the captions preferred, in order (then whatever the video has)

const fail = (code, vars) => ({ ok: false, code, error: t(`youtube.err.${code}`, vars) });

/** A topic as it is searched, or an error that says what is wrong with it. */
export function cleanTopic(topic) {
  const q = String(topic ?? '').replace(/\s+/g, ' ').trim();
  if (!q) throw Object.assign(new Error(t('youtube.err.noTopic')), { code: 'noTopic' });
  if (q.length > SEARCH.topic) throw Object.assign(new Error(t('youtube.err.longTopic', { n: SEARCH.topic })), { code: 'longTopic' });
  return q;
}

/** A video's or a playlist's id from a URL or an id: { kind: 'video' | 'playlist', id } or null. */
export function parseYouTube(ref) {
  const s = String(ref ?? '').trim();
  if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return { kind: 'video', id: s };
  if (/^(PL|UU|LL|FL|OL|RD)[\w-]{10,}$/.test(s)) return { kind: 'playlist', id: s };
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') { const id = u.pathname.slice(1, 12); return /^[\w-]{11}$/.test(id) ? { kind: 'video', id } : null; }
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
  const list = u.searchParams.get('list');
  const v = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/)?.[1];
  if (u.pathname === '/playlist' && list) return { kind: 'playlist', id: list };
  if (v && /^[\w-]{11}$/.test(v)) return { kind: 'video', id: v };
  if (list) return { kind: 'playlist', id: list };
  return null;
}

export const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
export const playlistUrl = (id) => `https://www.youtube.com/playlist?list=${id}`;

/** ISO 8601 (PT1H2M10S) → seconds; 0 for the live/unknown ones (P0D). */
export function isoSeconds(d) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(d || ''));
  return m ? (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0) : 0;
}

/** 3725 → "1:02:05"; 65 → "1:05". */
export function clock(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** "1:02:05" → 3725; 0 for what is not a duration (a live one). */
export function clockSeconds(text) {
  const parts = /^\d+(:\d{1,2}){1,2}$/.test(String(text || '').trim()) ? String(text).trim().split(':').map(Number) : [];
  return parts.reduce((s, n) => s * 60 + n, 0);
}

/** The videos in YouTube's answer to a search, in its order and without repeating: it is a deep tree that changes, so they are looked for wherever they are. */
export function parseSearch(data, max = SEARCH.videos) {
  const out = new Map(), words = (x) => (x?.simpleText ?? (Array.isArray(x?.runs) ? x.runs.map((r) => r?.text || '').join('') : '')).replace(/\s+/g, ' ').trim();
  const walk = (x, deep) => {
    if (!x || typeof x !== 'object' || deep > 40 || out.size >= max) return;
    const v = x.videoRenderer;
    if (v && /^[\w-]{11}$/.test(v.videoId || '') && words(v.title) && !out.has(v.videoId)) {
      const seconds = clockSeconds(words(v.lengthText));
      out.set(v.videoId, { id: v.videoId, title: words(v.title), channel: words(v.ownerText), ago: words(v.publishedTimeText), views: words(v.shortViewCountText), seconds, duration: seconds ? clock(seconds) : '', captions: false, url: watchUrl(v.videoId) });
    }
    for (const y of Array.isArray(x) ? x : Object.values(x)) walk(y, deep + 1);
  };
  walk(data, 0);
  return [...out.values()];
}

function decode(s) {
  return String(s)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

/** A caption track (srv3 <p t d> or the classic <text start dur>) → [{ at (seconds), text }]. */
export function parseCaptions(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<p\s+t="(\d+)"(?:\s+d="\d+")?[^>]*>([\s\S]*?)<\/p>/g)) {
    const words = [...m[2].matchAll(/<s[^>]*>([^<]*)<\/s>/g)].map((x) => x[1]).join('') || m[2].replace(/<[^>]+>/g, '');
    const text = decode(decode(words)).trim();
    if (text) out.push({ at: Number(m[1]) / 1000, text });
  }
  if (out.length) return out;
  for (const m of String(xml).matchAll(/<text start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g)) {
    const text = decode(decode(m[2].replace(/<[^>]+>/g, ''))).trim();
    if (text) out.push({ at: Number(m[1]), text });
  }
  return out;
}

/**
 * The segments as readable prose: a paragraph about every minute, each one opening with its [mm:ss] mark
 * (so an article can cite the moment), without the [Music]/[Applause] cues.
 */
export function flatten(segments, { every = 60 } = {}) {
  const paras = [];
  let cur = null;
  for (const s of segments) {
    const text = s.text.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (!cur || s.at - cur.at >= every) { cur = { at: s.at, parts: [] }; paras.push(cur); }
    cur.parts.push(text);
  }
  return paras.map((p) => `[${clock(p.at)}] ${p.parts.join(' ').replace(/\s+/g, ' ').trim()}`).join('\n\n');
}

/** The caption track to use: the language asked for, then es, en (manual before automatic), then any. */
export function pickTrack(tracks, lang) {
  const order = [...new Set([lang, ...LANGS].filter(Boolean))];
  const base = (c) => String(c.languageCode || '').split('-')[0];
  for (const l of order) {
    const of = tracks.filter((x) => base(x) === l || x.languageCode === l);
    const best = of.find((x) => x.kind !== 'asr') || of[0];
    if (best) return best;
  }
  return tracks.find((x) => x.kind !== 'asr') || tracks[0] || null;
}

export class YouTube {
  /**
   * @param clientFile () => the path of Google's JSON you gave in the plugin's settings ('' if none)
   * @param fetch      for the tests: nothing goes out to the network
   * @param env        the environment (the app's credentials, the API key)
   * @param tokenFile  where your tokens are kept (null: in memory)
   */
  constructor({ clientFile = () => '', fetch: fetchFn = globalThis.fetch, env = process.env, tokenFile = null, now = Date.now } = {}) {
    this.clientFile = clientFile;
    this.fetchFn = fetchFn;
    this.env = env;
    this.now = now;
    this.tokenFile = tokenFile;
    this.memory = null;      // the tokens, when there is no file
    this.pending = new Map(); // state → { verifier, redirect, at }
    this.inFlight = null;     // a refresh under way (several calls at once refresh once)
    this.searchCache = new Map(); // topic → { at, videos }
    this.playlistCache = new Map(); // playlist id → { at, playlist, videos } (listing cache, see playlist())
  }

  /** Forgets the cached playlist listings (sign out, or the tests). */
  clearCache() { this.playlistCache.clear(); this.searchCache.clear(); }

  // ---------------------------------------------------------------- the app's credentials and your tokens

  /** The app's OAuth client: { id, secret, from } or null. Never sent anywhere but Google. */
  client() {
    const e = this.env;
    const id = e.DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID || e.GOOGLE_CLIENT_ID;
    const secret = e.DEV_TEAM_OFFICE_GOOGLE_CLIENT_SECRET || e.GOOGLE_CLIENT_SECRET;
    if (id && secret) return { id, secret, from: 'env' };
    const file = e.DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE || this.clientFile();
    if (!file) return null;
    try {
      const raw = JSON.parse(fs.readFileSync(String(file).replace(/^~(?=$|\/)/, process.env.HOME || ''), 'utf8'));
      const c = raw.installed || raw.web || raw;
      if (c.client_id && c.client_secret) return { id: c.client_id, secret: c.client_secret, from: 'file', type: raw.installed ? 'desktop' : raw.web ? 'web' : null };
    } catch { /* said by status(): clientFile */ }
    return null;
  }

  /** An API key for the public playlists (without signing in). */
  key() { return this.env.DEV_TEAM_OFFICE_YOUTUBE_KEY || this.env.YOUTUBE_API_KEY || null; }

  #tokens() {
    if (!this.tokenFile) return this.memory;
    try { return JSON.parse(fs.readFileSync(this.tokenFile, 'utf8')); } catch { return null; }
  }

  #save(tokens) {
    if (!this.tokenFile) { this.memory = tokens; return; }
    if (!tokens) { fs.rmSync(this.tokenFile, { force: true }); return; }
    fs.mkdirSync(path.dirname(this.tokenFile), { recursive: true });
    fs.writeFileSync(this.tokenFile, `${JSON.stringify(tokens, null, 2)}\n`, { mode: 0o600 });
    fs.chmodSync(this.tokenFile, 0o600);
  }

  /** What the settings show: { configured, from, type, clientFile, connected, channel, key }. Never a secret. */
  status() {
    const c = this.client();
    const file = this.env.DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE || this.clientFile() || null;
    const tok = this.#tokens();
    return {
      configured: !!c, from: c?.from || null, type: c?.type || null, clientFile: file, clientFileOk: file ? c?.from === 'file' : null,
      connected: !!tok?.refresh_token, channel: tok?.channel || null, since: tok?.since || null, key: !!this.key(),
    };
  }

  async #fetch(url, opts = {}) {
    try { return await this.fetchFn(url, { ...opts, signal: AbortSignal.timeout(TIMEOUT) }); } catch (err) {
      throw Object.assign(new Error(t('youtube.err.network', { error: err.name === 'TimeoutError' ? t('youtube.err.timeout', { s: TIMEOUT / 1000 }) : err.message })), { code: 'network' });
    }
  }

  // ---------------------------------------------------------------- signing in (OAuth 2.0 with PKCE)

  /** Where to send you to sign in: { ok, url } (redirect: the office's callback address). */
  authUrl({ redirect }) {
    const c = this.client();
    if (!c) return fail('noClient');
    const state = crypto.randomBytes(16).toString('hex');
    const verifier = crypto.randomBytes(48).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    for (const [k, v] of this.pending) if (this.now() - v.at > STATE_TTL) this.pending.delete(k);
    this.pending.set(state, { verifier, redirect, at: this.now() });
    const u = new URL(AUTH_URL);
    for (const [k, v] of Object.entries({ client_id: c.id, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state, code_challenge: challenge, code_challenge_method: 'S256' })) u.searchParams.set(k, v);
    return { ok: true, url: u.toString(), state };
  }

  /** Google came back: the code for your tokens, kept with your channel's name. */
  async callback({ code, state, error }) {
    if (error) return fail(error === 'access_denied' ? 'denied' : 'google', { error });
    const p = this.pending.get(String(state || ''));
    if (!p || this.now() - p.at > STATE_TTL) return fail('state');
    this.pending.delete(state);
    const c = this.client();
    if (!c) return fail('noClient');
    let r;
    try {
      r = await this.#fetch(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: String(code || ''), client_id: c.id, client_secret: c.secret, redirect_uri: p.redirect, grant_type: 'authorization_code', code_verifier: p.verifier }) });
    } catch (err) { return { ok: false, code: 'network', error: err.message }; }
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.access_token) return fail('google', { error: out.error_description || out.error || `HTTP ${r.status}` });
    if (!out.refresh_token) return fail('noRefresh');
    const tokens = { access_token: out.access_token, refresh_token: out.refresh_token, expires_at: this.now() + (Number(out.expires_in) || 3600) * 1000, scope: out.scope || SCOPE, since: this.now(), channel: null };
    this.#save(tokens);
    try {
      const me = await this.#api('channels', { part: 'snippet', mine: 'true' });
      const ch = me.items?.[0];
      if (ch) { tokens.channel = { id: ch.id, title: ch.snippet?.title || '' }; this.#save(tokens); }
    } catch { /* the channel's name is a nicety */ }
    return { ok: true, channel: tokens.channel };
  }

  /** Signs you out: revokes the token at Google (best effort) and forgets it here. */
  async logout() {
    const tok = this.#tokens();
    if (tok?.refresh_token) {
      try { await this.#fetch(REVOKE_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: tok.refresh_token }) }); } catch { /* forgotten here anyway */ }
    }
    this.#save(null);
    this.clearCache();
    return { ok: true, was: !!tok?.refresh_token };
  }

  /** A usable access token, refreshed first when it has expired or is about to (null: not signed in). */
  async accessToken() {
    const tok = this.#tokens();
    if (!tok?.refresh_token) return null;
    if (tok.access_token && tok.expires_at - EXPIRY_SKEW > this.now()) return tok.access_token;
    if (!this.inFlight) this.inFlight = this.#refresh(tok).finally(() => { this.inFlight = null; });
    return this.inFlight;
  }

  async #refresh(tok) {
    const c = this.client();
    if (!c) throw Object.assign(new Error(t('youtube.err.noClient')), { code: 'noClient' });
    const r = await this.#fetch(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: tok.refresh_token, grant_type: 'refresh_token' }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.access_token) {
      // invalid_grant: the refresh token itself is dead (revoked, password changed): only signing in again fixes it
      if (/invalid_grant|unauthorized_client/.test(out.error || '')) { this.#save(null); throw Object.assign(new Error(t('youtube.err.reauth')), { code: 'reauth' }); }
      throw Object.assign(new Error(t('youtube.err.google', { error: out.error_description || out.error || `HTTP ${r.status}` })), { code: 'google' });
    }
    const next = { ...tok, access_token: out.access_token, refresh_token: out.refresh_token || tok.refresh_token, expires_at: this.now() + (Number(out.expires_in) || 3600) * 1000 };
    this.#save(next);
    return next.access_token;
  }

  // ---------------------------------------------------------------- the Data API

  async #api(resource, params, { auth = 'any' } = {}) {
    const u = new URL(`${API}/${resource}`);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    const headers = { accept: 'application/json' };
    const token = auth === 'key' ? null : await this.accessToken();
    if (token) headers.authorization = `Bearer ${token}`;
    else if (auth === 'user') throw Object.assign(new Error(t('youtube.err.signIn')), { code: 'signIn' });
    else if (this.key()) u.searchParams.set('key', this.key());
    else throw Object.assign(new Error(t('youtube.err.signInOrKey')), { code: 'signIn' });
    const r = await this.#fetch(u, { headers });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) {
      const reason = out.error?.errors?.[0]?.reason || '';
      const code = r.status === 404 || reason === 'playlistNotFound' ? 'notFound' : /quota/i.test(reason) ? 'quota' : r.status === 401 ? 'reauth' : 'google';
      throw Object.assign(new Error(t(`youtube.err.${code}`, { error: out.error?.message || `HTTP ${r.status}` })), { code });
    }
    return out;
  }

  /** Your playlists: [{ id, title, description, count, thumbnail, url }]. Needs the sign-in. */
  async playlists() {
    const list = [];
    let pageToken;
    do {
      const r = await this.#api('playlists', { part: 'snippet,contentDetails', mine: 'true', maxResults: 50, pageToken }, { auth: 'user' });
      for (const p of r.items || []) list.push({ id: p.id, title: p.snippet?.title || '', description: p.snippet?.description || '', count: p.contentDetails?.itemCount ?? 0, thumbnail: p.snippet?.thumbnails?.medium?.url || null, url: playlistUrl(p.id) });
      pageToken = r.nextPageToken;
    } while (pageToken && list.length < 1000);
    return list;
  }

  /**
   * A playlist and its videos (yours with the sign-in; a public one also with an API key). The listing is
   * cached for an hour; past that it refreshes differentially: only the videos that are new to the playlist
   * are looked up in videos.list (the ones already known keep their details).
   */
  async playlist(ref) {
    const p = parseYouTube(ref);
    if (!p || p.kind !== 'playlist') throw Object.assign(new Error(t('youtube.err.notPlaylist', { ref })), { code: 'notPlaylist' });
    const cached = this.playlistCache.get(p.id);
    if (cached && this.now() - cached.at < PLAYLIST_TTL) return this.#copyPlaylist(cached);
    const meta = (await this.#api('playlists', { part: 'snippet', id: p.id })).items?.[0];
    if (!meta) throw Object.assign(new Error(t('youtube.err.notFound', { error: p.id })), { code: 'notFound' });
    const items = [];
    let pageToken;
    do {
      // snippet carries when the item was added: a ten-year-old video added yesterday has both dates
      const r = await this.#api('playlistItems', { part: 'contentDetails,snippet', playlistId: p.id, maxResults: 50, pageToken });
      for (const it of r.items || []) if (it.contentDetails?.videoId) items.push({ id: it.contentDetails.videoId, addedAt: it.snippet?.publishedAt || null });
      pageToken = r.nextPageToken;
    } while (pageToken && items.length < MAX_VIDEOS);
    // differential: keep what we already know of the videos that stay, look up only the new ones
    const known = new Map((cached?.videos || []).map((v) => [v.id, v]));
    const fresh = items.map((x) => x.id).filter((id) => !known.has(id));
    if (fresh.length) for (const v of await this.videos(fresh)) known.set(v.id, v);
    const added = new Map(items.map((x) => [x.id, x.addedAt]));
    const out = {
      playlist: { id: p.id, title: meta.snippet?.title || '', channel: meta.snippet?.channelTitle || '', url: playlistUrl(p.id), count: items.length, truncated: !!pageToken },
      // a deleted or private video is in the playlist but not in videos.list: it is left out
      videos: items.map((x) => known.get(x.id)).filter(Boolean).map((v) => ({ ...v, addedAt: added.get(v.id) })),
    };
    this.playlistCache.set(p.id, { at: this.now(), ...out });
    return this.#copyPlaylist(out);
  }

  #copyPlaylist(x) {
    return { playlist: { ...x.playlist }, videos: x.videos.map((v) => ({ ...v })) };
  }

  /** The details of some videos (50 per request): title, channel, duration, whether they have captions. */
  async videos(ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 50) {
      const r = await this.#api('videos', { part: 'snippet,contentDetails', id: ids.slice(i, i + 50).join(',') });
      for (const v of r.items || []) {
        const seconds = isoSeconds(v.contentDetails?.duration);
        out.push({ id: v.id, title: v.snippet?.title || '', channel: v.snippet?.channelTitle || '', publishedAt: v.snippet?.publishedAt || null, seconds, duration: clock(seconds), captions: v.contentDetails?.caption === 'true', url: watchUrl(v.id) });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- videos about a topic, in all of YouTube (public, no key)

  /** Videos about a topic, the most relevant first: { topic, url, videos }. Kept for an hour, like a playlist's. */
  async search(topic, { lang = 'es' } = {}) {
    const q = cleanTopic(topic);
    const key = q.toLowerCase(), had = this.searchCache.get(key);
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
    if (had && this.now() - had.at < PLAYLIST_TTL) return { topic: q, url, videos: had.videos.map((v) => ({ ...v })) };
    const r = await this.#fetch(SEARCH_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': BROWSER_UA }, body: JSON.stringify({ context: { client: { ...SEARCH_CLIENT, hl: lang } }, query: q, params: ONLY_VIDEOS }) });
    const data = r.ok ? await r.json().catch(() => null) : null;
    // an answer that is not a search's (a captcha, another format) is not «there are none»
    if (!data?.contents) throw Object.assign(new Error(t('youtube.err.search', { error: r.ok ? '?' : `HTTP ${r.status}` })), { code: 'search' });
    const videos = parseSearch(data);
    if (videos.length) {
      if (this.searchCache.size >= 50) this.searchCache.delete(this.searchCache.keys().next().value);
      this.searchCache.set(key, { at: this.now(), videos });
    }
    return { topic: q, url, videos: videos.map((v) => ({ ...v })) };
  }

  // ---------------------------------------------------------------- the captions (public, no key)

  /** A video's caption tracks and its details, from YouTube's player (the Android client), or its page. */
  async #player(id) {
    try {
      const r = await this.#fetch(INNERTUBE_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': INNERTUBE_UA }, body: JSON.stringify({ context: { client: { clientName: 'ANDROID', clientVersion: INNERTUBE_VERSION } }, videoId: id }) });
      if (r.ok) {
        const data = await r.json().catch(() => null);
        if (data?.captions || data?.videoDetails) return data;
      }
    } catch (err) { if (err.code === 'network' && /timeout|tiempo/i.test(err.message)) throw err; }
    const r = await this.#fetch(`${watchUrl(id)}&hl=en`, { headers: { 'user-agent': BROWSER_UA, 'accept-language': 'en' } });
    const html = await r.text();
    if (html.includes('class="g-recaptcha"')) throw Object.assign(new Error(t('youtube.err.blocked')), { code: 'blocked' });
    const start = html.indexOf('ytInitialPlayerResponse = ');
    if (start < 0) throw Object.assign(new Error(t('youtube.err.unavailable', { id })), { code: 'unavailable' });
    let depth = 0;
    const from = start + 'ytInitialPlayerResponse = '.length;
    for (let i = from; i < html.length; i++) {
      if (html[i] === '{') depth++;
      else if (html[i] === '}' && --depth === 0) { try { return JSON.parse(html.slice(from, i + 1)); } catch { break; } }
    }
    throw Object.assign(new Error(t('youtube.err.unavailable', { id })), { code: 'unavailable' });
  }

  /**
   * A video's transcript from its captions: { ok, id, title, channel, seconds, lang, auto, text } or
   * { ok: false, code: 'none' (it has no captions) | 'unavailable' | 'blocked' | 'network' | …, error }.
   */
  async transcript(ref, { lang } = {}) {
    const v = parseYouTube(ref);
    if (!v || v.kind !== 'video') return fail('notVideo', { ref: String(ref ?? '') });
    let data;
    try { data = await this.#player(v.id); } catch (err) { return { ok: false, code: err.code || 'network', error: err.message }; }
    const d = data.videoDetails || {};
    const info = { id: v.id, title: d.title || v.id, channel: d.author || '', seconds: Number(d.lengthSeconds) || 0, url: watchUrl(v.id) };
    const status = data.playabilityStatus?.status;
    if (status && status !== 'OK' && !data.captions) return { ...info, ...fail('unavailable', { id: v.id }) };
    const tracks = data.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    if (!tracks.length) return { ...info, ...fail('none', { title: info.title }) };
    const track = pickTrack(tracks, lang);
    let url;
    try { url = new URL(track.baseUrl); } catch { return { ...info, ...fail('none', { title: info.title }) }; }
    if (!url.hostname.endsWith('.youtube.com')) return { ...info, ...fail('none', { title: info.title }) };
    let xml;
    try {
      const r = await this.#fetch(url, { headers: { 'user-agent': BROWSER_UA } });
      if (!r.ok) return { ...info, ...fail('captions', { error: `HTTP ${r.status}` }) };
      xml = await r.text();
    } catch (err) { return { ...info, ok: false, code: 'network', error: err.message }; }
    const segments = parseCaptions(xml);
    if (!segments.length) return { ...info, ...fail('captions', { error: t('youtube.err.emptyTrack') }) };
    return { ...info, ok: true, lang: track.languageCode || 'auto', auto: track.kind === 'asr', text: flatten(segments) };
  }
}

/** The archive document of a video's transcript: its title, its header (in English, for the agents) and the text. */
export function transcriptDoc(tr, { playlist = null, video = {} } = {}) {
  const header = [
    `Channel: ${tr.channel || video.channel || '—'}`,
    `Duration: ${clock(tr.seconds || video.seconds)}`,
    video.publishedAt ? `Published: ${String(video.publishedAt).slice(0, 10)}` : null,
    `Captions: ${tr.lang}${tr.auto ? ' (automatic)' : ''}`,
    `URL: ${watchUrl(tr.id)}`,
    playlist ? `Playlist: ${playlist.title} (${playlist.url})` : null,
  ].filter(Boolean).join(' · ');
  return { title: tr.title, body: `# ${tr.title}\n\n${header}\n\n${tr.text}`, origin: watchUrl(tr.id) };
}

/**
 * The tags of a video's document: youtube, transcript and its playlist's (playlist-<id>, the one an article names).
 * The playlist's is written the way the archive keeps a tag (lowercase, [a-z0-9-], at most 40 characters):
 * compared as it is, a long id or one with "_" never matched what was saved.
 */
export const playlistTag = (id) => `playlist-${String(id)}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** The tag of what came from looking for a topic (topic-<words>), as the archive keeps it; one with no letters of ours, by its code points. */
export const topicTag = (topic) => {
  const plain = String(topic).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words = plain.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || [...plain.replace(/\s+/g, '')].map((c) => c.codePointAt(0).toString(36)).join('');
  return `topic-${words}`.slice(0, 40).replace(/-$/, '');
};
/** The tag of where a request's videos came from: a topic or a playlist. */
export const sourceTag = (from) => (from?.topic ? topicTag(from.topic) : playlistTag(from?.id));

/**
 * Loads videos' transcripts into the archive, one document each. A video already there (same URL) is left
 * as it is unless `refresh`. Those without captions come back in `missing`, with their minutes: the ones
 * the transcription tool (⚙ › Tools › Transcribe) would have to do.
 * Returns { ok, playlist, saved: [{ id, entry, title, action }], missing: [{ id, title, seconds, url }], failed: [{ id, title, error }] }.
 */
export async function importVideos(yt, archive, { videos, playlist = null, office = null, project = null, tags = [], refresh = false, from, lang } = {}) {
  const out = { ok: true, playlist, saved: [], missing: [], failed: [] };
  for (const v of videos) {
    const id = typeof v === 'string' ? parseYouTube(v)?.id : v.id;
    if (!id) { out.failed.push({ id: String(v), title: String(v), error: t('youtube.err.notVideo', { ref: String(v) }) }); continue; }
    const was = (archive.byOrigin?.(watchUrl(id)) ?? archive.store?.findKnowledgeByOrigin?.(watchUrl(id)));
    if (was && !refresh) { out.saved.push({ id, entry: was.id, title: was.title, action: 'there' }); continue; }
    const tr = await yt.transcript(id, { lang });
    if (!tr.ok) {
      if (tr.code === 'none') out.missing.push({ id, title: tr.title || v.title || id, seconds: tr.seconds || v.seconds || 0, url: watchUrl(id) });
      else out.failed.push({ id, title: tr.title || v.title || id, error: tr.error });
      if (tr.code === 'blocked') break; // YouTube asks for a captcha: the rest would fail the same way
      continue;
    }
    const doc = transcriptDoc(tr, { playlist, video: typeof v === 'string' ? {} : v });
    const r = archive.save({ ...(was ? { id: was.id } : {}), kind: 'doc', ...doc, office, project, tags: ['youtube', 'transcript', ...(playlist ? [playlistTag(playlist.id)] : []), ...tags] }, { source: from });
    if (r.ok) out.saved.push({ id, entry: r.entry.id, title: r.entry.title, action: was ? 'updated' : 'created' });
    else out.failed.push({ id, title: tr.title, error: r.error });
  }
  out.ok = out.saved.length > 0 || (!out.failed.length && !!out.missing.length);
  if (!out.ok && out.failed.length) out.error = out.failed[0].error;
  return out;
}
