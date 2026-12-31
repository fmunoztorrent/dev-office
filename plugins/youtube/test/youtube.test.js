// The youtube plugin (plugins/youtube): your account (the Google sign-in), your playlists, each video's
// transcript from its captions, into the archive; the researcher's desk and the article her department writes;
// her routes, her MCP tools and her persona on her department's floor. It lives with the plugin: everything of
// it is in its folder. Everything with a fake fetch: nothing goes out to the network and no agent is launched.
import '../../../test/es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { YouTube, parseYouTube, isoSeconds, clock, parseCaptions, flatten, pickTrack, importVideos, transcriptDoc, playlistTag, topicTag, useTexts as ytTexts } from '../server/youtube.js';
import { rankVideos, FOUND } from '../server/find.js';
import { YoutubeDesk, transcriptState, isSocial, PRESETS, BUILTIN, LIMITS, useTexts as deskTexts } from '../server/desk.js';
import { openStore } from '../../../server/store.js';
import { startServer } from '../../../server/server.js';
import { Archive } from '../../../server/archive.js';
import { setupDepartment } from '../../../server/departments.js';
import { PluginHost } from '../../../server/plugins.js';

/**
 * The desk as the office lends it (server/plugins.js `context`): her state in her own table, her departments
 * (the research ones, unless you pick) and their agents. Also sets the plugin's texts, as its setup does.
 */
async function deskOf({ store, youtube = {}, archive = null, registry = null }) {
  const host = new PluginHost({ store, services: { archive, registry } });
  await host.discover();
  const ctx = host.context('youtube');
  ytTexts(ctx.t);
  deskTexts(ctx.t, ctx.tr);
  return { ctx, desk: new YoutubeDesk({ ctx, youtube }) };
}
// the plugin's texts for the client tests that build a YouTube without a desk
{ const host = new PluginHost({ store: openStore(':memory:') }); await host.discover(); ytTexts(host.context('youtube').t); }
const opts = (youtube) => ({ plugins: { options: { youtube } } });

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-yt-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const res = (body, { status = 200, type } = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type || (typeof body === 'string' ? 'text/xml' : 'application/json') } });
const SRV3 = '<timedtext format="3"><body><p t="0" d="2000"><s>Hola</s><s> a todos</s></p><p t="2500" d="1000">[Música]</p><p t="61000" d="3000">el segundo &amp;#39;minuto&amp;#39;</p></body></timedtext>';
const CLASSIC = '<transcript><text start="0.5" dur="2">Hello &amp;amp; welcome</text><text start="3" dur="1">[Applause]</text><text start="4" dur="2">to the talk</text></transcript>';

/**
 * A fake YouTube and Google: the player (with or without captions), the caption tracks, the Data API and
 * the OAuth endpoints. `calls` keeps what was asked.
 */
function fakeGoogle({ videos = {}, playlists = {}, mine = [], tokens = {}, refresh = 'ok' } = {}) {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    const u = new URL(String(url));
    calls.push({ url: u, opts });
    if (u.href.startsWith('https://www.youtube.com/youtubei/v1/player')) {
      const { videoId } = JSON.parse(opts.body);
      const v = videos[videoId];
      if (!v) return res({ playabilityStatus: { status: 'ERROR' } });
      return res({ playabilityStatus: { status: 'OK' }, videoDetails: { videoId, title: v.title, author: v.channel || 'Canal', lengthSeconds: String(v.seconds || 120) }, ...(v.tracks ? { captions: { playerCaptionsTracklistRenderer: { captionTracks: v.tracks } } } : {}) });
    }
    if (u.hostname === 'www.youtube.com' && u.pathname === '/api/timedtext') return res(videos[u.searchParams.get('v')]?.xml || '');
    if (u.href === 'https://oauth2.googleapis.com/token') {
      const b = new URLSearchParams(opts.body);
      if (b.get('grant_type') === 'authorization_code') return res({ access_token: 'at-1', refresh_token: 'rt-1', expires_in: 3600, scope: 'https://www.googleapis.com/auth/youtube.readonly', _body: Object.fromEntries(b) });
      if (refresh === 'dead') return res({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, { status: 400 });
      return res({ access_token: `at-${calls.length}`, expires_in: 3600 });
    }
    if (u.href.startsWith('https://oauth2.googleapis.com/revoke')) return res({});
    if (u.hostname === 'www.googleapis.com') {
      const auth = opts.headers?.authorization;
      if (!auth && !u.searchParams.get('key')) return res({ error: { message: 'Login Required' } }, { status: 401 });
      const r = u.pathname.split('/').pop();
      if (r === 'channels') return res({ items: [{ id: 'UC1', snippet: { title: 'Mi canal' } }] });
      if (r === 'playlists') {
        if (u.searchParams.get('mine')) return res({ items: mine.map((p) => ({ id: p.id, snippet: { title: p.title }, contentDetails: { itemCount: p.items.length } })) });
        const p = playlists[u.searchParams.get('id')];
        return res({ items: p ? [{ id: u.searchParams.get('id'), snippet: { title: p.title, channelTitle: 'Canal' } }] : [] });
      }
      if (r === 'playlistItems') {
        const p = playlists[u.searchParams.get('playlistId')];
        if (!p) return res({ error: { message: 'not found', errors: [{ reason: 'playlistNotFound' }] } }, { status: 404 });
        // two pages: the API's pagination
        const page = u.searchParams.get('pageToken') === 'p2' ? 1 : 0;
        const half = Math.ceil(p.items.length / 2);
        const items = page ? p.items.slice(half) : p.items.slice(0, half);
        return res({ items: items.map((id) => ({ contentDetails: { videoId: id }, snippet: { publishedAt: '2026-11-01T00:00:00Z' } })), ...(page ? {} : { nextPageToken: 'p2' }) });
      }
      if (r === 'videos') {
        return res({ items: u.searchParams.get('id').split(',').filter((id) => videos[id]).map((id) => ({ id, snippet: { title: videos[id].title, channelTitle: 'Canal', publishedAt: '2026-10-01T00:00:00Z' }, contentDetails: { duration: videos[id].iso || 'PT2M', caption: videos[id].tracks ? 'true' : 'false' } })) });
      }
    }
    throw new Error(`unexpected ${u.href}`);
  };
  return { fetch, calls, tokens };
}
const track = (id, lang, kind) => ({ languageCode: lang, kind, baseUrl: `https://www.youtube.com/api/timedtext?v=${id}&lang=${lang}` });
const VIDEOS = {
  aaaaaaaaaaa: { title: 'Prompts que funcionan', tracks: [track('aaaaaaaaaaa', 'en', 'asr'), track('aaaaaaaaaaa', 'es')], xml: SRV3, iso: 'PT1M5S' },
  bbbbbbbbbbb: { title: 'Agentes y skills', tracks: [track('bbbbbbbbbbb', 'en')], xml: CLASSIC, iso: 'PT10M' },
  ccccccccccc: { title: 'Un video sin subtítulos', iso: 'PT1H2M10S', seconds: 3730 },
};
const PL = 'PLabcdefghijkl';

test('las URLs de YouTube, las duraciones y los subtítulos en prosa con su minuto', () => {
  assert.deepEqual(parseYouTube('https://www.youtube.com/watch?v=aaaaaaaaaaa&list=PLx'), { kind: 'video', id: 'aaaaaaaaaaa' });
  assert.deepEqual(parseYouTube('https://youtu.be/bbbbbbbbbbb?t=3'), { kind: 'video', id: 'bbbbbbbbbbb' });
  assert.deepEqual(parseYouTube('youtube.com/shorts/ccccccccccc'), { kind: 'video', id: 'ccccccccccc' });
  assert.deepEqual(parseYouTube(`https://www.youtube.com/playlist?list=${PL}`), { kind: 'playlist', id: PL });
  assert.deepEqual(parseYouTube(PL), { kind: 'playlist', id: PL });
  for (const no of ['', 'https://vimeo.com/123', 'https://www.youtube.com/', 'hola mundo']) assert.equal(parseYouTube(no), null, no);
  assert.deepEqual([isoSeconds('PT1H2M10S'), isoSeconds('PT45S'), isoSeconds('P0D'), isoSeconds('')], [3730, 45, 0, 0]);
  assert.deepEqual([clock(3730), clock(65), clock(0)], ['1:02:10', '1:05', '0:00']);
  // srv3 (<p t d><s>) and the classic one (<text start dur>), with their entities decoded twice
  assert.deepEqual(parseCaptions(SRV3).map((x) => x.text), ['Hola a todos', '[Música]', "el segundo 'minuto'"]);
  assert.deepEqual(parseCaptions(CLASSIC).map((x) => [x.at, x.text]), [[0.5, 'Hello & welcome'], [3, '[Applause]'], [4, 'to the talk']]);
  // a paragraph per minute with its mark, without the [Music] cues
  assert.equal(flatten(parseCaptions(SRV3)), "[0:00] Hola a todos\n\n[1:01] el segundo 'minuto'");
  // the track: the language asked, then es, en; a manual one before the automatic one
  const tracks = [track('x', 'en', 'asr'), track('x', 'en'), track('x', 'pt')];
  assert.equal(pickTrack(tracks).kind, undefined);
  assert.equal(pickTrack(tracks, 'pt').languageCode, 'pt');
  assert.equal(pickTrack([track('x', 'de', 'asr')]).languageCode, 'de');
});

test('la transcripción de un video: de sus subtítulos, sin clave; sin subtítulos, con captcha o sin red, dicho en palabras', async () => {
  const g = fakeGoogle({ videos: VIDEOS });
  const yt = new YouTube({ fetch: g.fetch, env: {}, tokenFile: null });
  const a = await yt.transcript('https://www.youtube.com/watch?v=aaaaaaaaaaa');
  assert.equal(a.ok, true, a.error);
  assert.deepEqual([a.title, a.lang, a.auto, a.seconds], ['Prompts que funcionan', 'es', false, 120]);
  assert.match(a.text, /^\[0:00\] Hola a todos/);
  assert.match(g.calls.find((c) => c.url.pathname === '/api/timedtext').url.search, /lang=es/, 'el español manual antes que el inglés automático');
  const none = await yt.transcript('ccccccccccc');
  assert.deepEqual([none.ok, none.code], [false, 'none']);
  assert.match(none.error, /no tiene subtítulos/);
  assert.equal((await yt.transcript('no es un video')).code, 'notVideo');
  // a caption track somewhere else than YouTube is not followed
  const evil = new YouTube({ fetch: fakeGoogle({ videos: { ddddddddddd: { title: 'x', tracks: [{ languageCode: 'es', baseUrl: 'https://evil.example/t' }] } } }).fetch, env: {}, tokenFile: null });
  assert.equal((await evil.transcript('ddddddddddd')).code, 'none');
  // YouTube asks for a captcha: said, not a crash
  const captcha = new YouTube({ env: {}, tokenFile: null, fetch: async (u) => (String(u).includes('youtubei') ? res('', { status: 403 }) : res('<div class="g-recaptcha"></div>', { type: 'text/html' })) });
  const c = await captcha.transcript('aaaaaaaaaaa');
  assert.deepEqual([c.ok, c.code], [false, 'blocked']);
  assert.match(c.error, /captcha/);
  // no network (or too slow): in words
  const down = new YouTube({ env: {}, tokenFile: null, fetch: async () => { throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); } });
  const d = await down.transcript('aaaaaaaaaaa');
  assert.deepEqual([d.ok, d.code], [false, 'network']);
  assert.match(d.error, /no contestó en 20 s/);
});

test('el inicio de sesión de Google: con PKCE, tus tokens en su archivo (0600) y nunca un secreto hacia afuera', async () => {
  const dir = tmp();
  const clientFile = path.join(dir, 'client_secret.json');
  fs.writeFileSync(clientFile, JSON.stringify({ installed: { client_id: 'cid.apps.googleusercontent.com', client_secret: 'shh' } }));
  const store = openStore(':memory:');
  try {
    const g = fakeGoogle({ videos: VIDEOS });
    let now = 1_000_000;
    const tokenFile = path.join(dir, 'youtube.json');
    let file = '';
    const yt = new YouTube({ clientFile: () => file, fetch: g.fetch, env: {}, tokenFile, now: () => now });
    assert.equal(yt.status().configured, false);
    assert.equal(yt.authUrl({ redirect: 'http://127.0.0.1:1/cb' }).code, 'noClient');
    // the JSON that Google Cloud gives you: its path in the settings, the secret stays in it
    file = clientFile;
    const st = yt.status();
    assert.deepEqual([st.configured, st.from, st.type, st.connected], [true, 'file', 'desktop', false]);
    assert.doesNotMatch(JSON.stringify(st), /shh/);
    const a = yt.authUrl({ redirect: 'http://127.0.0.1:4390/v1/plugins/youtube/api/callback' });
    const u = new URL(a.url);
    assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.deepEqual(['client_id', 'scope', 'access_type', 'code_challenge_method'].map((k) => u.searchParams.get(k)), ['cid.apps.googleusercontent.com', 'https://www.googleapis.com/auth/youtube.readonly', 'offline', 'S256']);
    assert.equal(u.searchParams.get('client_secret'), null);
    // a state that is not ours is refused
    assert.equal((await yt.callback({ code: 'x', state: 'other' })).code, 'state');
    assert.equal((await yt.callback({ error: 'access_denied', state: a.state })).code, 'denied');
    const out = await yt.callback({ code: 'the-code', state: a.state });
    assert.equal(out.ok, true, out.error);
    assert.deepEqual(out.channel, { id: 'UC1', title: 'Mi canal' });
    const exchange = new URLSearchParams(g.calls.find((c) => c.url.href === 'https://oauth2.googleapis.com/token').opts.body);
    assert.deepEqual([exchange.get('code'), exchange.get('redirect_uri'), exchange.get('code_verifier')?.length > 40], ['the-code', 'http://127.0.0.1:4390/v1/plugins/youtube/api/callback', true]);
    assert.equal(fs.statSync(tokenFile).mode & 0o777, 0o600);
    assert.equal(JSON.parse(fs.readFileSync(tokenFile, 'utf8')).refresh_token, 'rt-1');
    assert.equal(yt.status().connected, true);
    // the same state twice: no
    assert.equal((await yt.callback({ code: 'again', state: a.state })).code, 'state');
    // an access token is refreshed when it is about to expire, once for several calls
    assert.equal(await yt.accessToken(), 'at-1');
    now += 3600_000;
    const [t1, t2] = await Promise.all([yt.accessToken(), yt.accessToken()]);
    assert.equal(t1, t2);
    assert.equal(g.calls.filter((c) => c.url.href === 'https://oauth2.googleapis.com/token').length, 2);
    // a dead refresh token: you are told to sign in again, and it is forgotten
    const dead = new YouTube({ clientFile: () => file, fetch: fakeGoogle({ refresh: 'dead' }).fetch, env: {}, tokenFile, now: () => now + 7200_000 });
    await assert.rejects(dead.accessToken(), /vuelve a iniciar sesión/);
    assert.equal(fs.existsSync(tokenFile), false);
    // the environment also gives the app; logging out revokes it at Google
    const env = new YouTube({ fetch: g.fetch, env: { DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID: 'id', DEV_TEAM_OFFICE_GOOGLE_CLIENT_SECRET: 's' }, tokenFile: null });
    assert.equal(env.status().from, 'env');
    const b = env.authUrl({ redirect: 'http://127.0.0.1:1/cb' });
    await env.callback({ code: 'c', state: b.state });
    assert.deepEqual(await env.logout(), { ok: true, was: true });
    assert.ok(g.calls.some((c) => c.url.href.startsWith('https://oauth2.googleapis.com/revoke')));
    assert.equal(env.status().connected, false);
  } finally { store.close(); }
});

test('tus playlists y sus videos (con la sesión o una API key); sin ninguna de las dos, se dice', async () => {
  const g = fakeGoogle({ videos: VIDEOS, playlists: { [PL]: { title: 'IA aplicada', items: ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'zzzzzzzzzzz'] } }, mine: [{ id: PL, title: 'IA aplicada', items: [1, 2, 3] }] });
  const anon = new YouTube({ fetch: g.fetch, env: {}, tokenFile: null });
  await assert.rejects(anon.playlist(PL), /inicia sesión en YouTube .* o define una API key/);
  await assert.rejects(anon.playlists(), /primero inicia sesión/);
  const keyed = new YouTube({ fetch: g.fetch, env: { DEV_TEAM_OFFICE_YOUTUBE_KEY: 'k' }, tokenFile: null });
  const out = await keyed.playlist(`https://www.youtube.com/playlist?list=${PL}`);
  assert.equal(out.playlist.title, 'IA aplicada');
  // the two pages; the deleted video (not in videos.list) is left out
  assert.deepEqual(out.videos.map((v) => [v.id, v.duration, v.captions]), [['aaaaaaaaaaa', '1:05', true], ['bbbbbbbbbbb', '10:00', true], ['ccccccccccc', '1:02:10', false]]);
  assert.equal(out.videos[0].addedAt, '2026-11-01T00:00:00Z');
  await assert.rejects(keyed.playlist('PLnotthereatall'), /no lo encontró/);
  await assert.rejects(keyed.playlist('aaaaaaaaaaa'), /no es una playlist/);
  // signed in: yours
  const env = { DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID: 'id', DEV_TEAM_OFFICE_GOOGLE_CLIENT_SECRET: 's' };
  const me = new YouTube({ fetch: g.fetch, env, tokenFile: null });
  await me.callback({ code: 'c', state: me.authUrl({ redirect: 'http://127.0.0.1:1/cb' }).state });
  assert.deepEqual((await me.playlists()).map((p) => [p.id, p.count]), [[PL, 3]]);
  assert.ok(g.calls.filter((c) => c.url.pathname.endsWith('/playlists')).some((c) => c.opts.headers.authorization === 'Bearer at-1'));
});

test('al archivo: un documento por video, con su URL y sus etiquetas; los sin subtítulos vuelven con sus minutos', async () => {
  const store = openStore(':memory:');
  try {
    const archive = new Archive({ store, registry: null });
    const yt = new YouTube({ fetch: fakeGoogle({ videos: VIDEOS }).fetch, env: {}, tokenFile: null });
    const playlist = { id: PL, title: 'IA aplicada', url: `https://www.youtube.com/playlist?list=${PL}` };
    const out = await importVideos(yt, archive, { videos: [{ id: 'aaaaaaaaaaa', seconds: 65 }, { id: 'ccccccccccc', title: 'Un video sin subtítulos', seconds: 3730 }, 'bbbbbbbbbbb', 'nope'], playlist, from: 'Tú' });
    assert.equal(out.ok, true);
    assert.deepEqual(out.saved.map((x) => x.action), ['created', 'created']);
    assert.deepEqual(out.missing.map((x) => [x.id, x.seconds]), [['ccccccccccc', 3730]]);
    assert.equal(out.failed.length, 1);
    const e = store.getKnowledge(out.saved[0].entry);
    assert.deepEqual([e.kind, e.title, e.origin, e.source], ['doc', 'Prompts que funcionan', 'https://www.youtube.com/watch?v=aaaaaaaaaaa', 'Tú']);
    assert.deepEqual(e.tags, ['youtube', 'transcript', playlistTag(PL)]);
    assert.match(e.body, /^# Prompts que funcionan\n\nChannel: Canal · Duration: 2:00 · Captions: es · URL: https:\/\/www\.youtube\.com\/watch\?v=aaaaaaaaaaa · Playlist: IA aplicada/);
    assert.match(e.body, /\[1:01\] el segundo 'minuto'/);
    // indexed like any document: an agent finds it by its words
    assert.ok(store.chunksOf(e.id).length > 0);
    // again: what is there stays; refresh loads it again
    const again = await importVideos(yt, archive, { videos: ['aaaaaaaaaaa'], playlist });
    assert.deepEqual(again.saved.map((x) => x.action), ['there']);
    assert.equal((await importVideos(yt, archive, { videos: ['aaaaaaaaaaa'], playlist, refresh: true })).saved[0].action, 'updated');
    assert.equal(store.listKnowledge({ kind: 'doc' }).length, 2);
    assert.equal(transcriptDoc({ id: 'x1', title: 'T', channel: 'C', seconds: 5, lang: 'en', auto: true, text: 'hi' }).body.includes('Captions: en (automatic)'), true);
  } finally { store.close(); }
});

test('el listado de videos se cachea 60 minutos y, pasado el TTL, se refresca sólo con los videos nuevos', async () => {
  const pl = { title: 'IA aplicada', items: ['aaaaaaaaaaa', 'bbbbbbbbbbb'] };
  const g = fakeGoogle({ videos: VIDEOS, playlists: { [PL]: pl } });
  let now = 1_000_000;
  const yt = new YouTube({ fetch: g.fetch, env: { DEV_TEAM_OFFICE_YOUTUBE_KEY: 'k' }, tokenFile: null, now: () => now });
  const apiCalls = (end) => g.calls.filter((c) => c.url.hostname === 'www.googleapis.com' && (!end || c.url.pathname.endsWith(end))).length;
  const first = await yt.playlist(PL);
  assert.deepEqual(first.videos.map((v) => v.id), ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  const before = apiCalls();
  // dentro del TTL: ni una llamada a YouTube, y una copia (nadie ensucia la caché)
  const cached = await yt.playlist(PL);
  assert.equal(apiCalls(), before, 'dentro de los 60 minutos no se llama a YouTube');
  assert.deepEqual(cached.videos.map((v) => v.id), ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  cached.videos[0].title = 'cambiado por quien la usa';
  assert.equal((await yt.playlist(PL)).videos[0].title, 'Prompts que funcionan');
  // pasado el TTL: metadatos y lista de la playlist, y sólo los detalles del video nuevo
  now += 60 * 60_000 + 1;
  pl.items.push('ccccccccccc');
  const videoCalls = apiCalls('/videos');
  const fresh = await yt.playlist(PL);
  assert.deepEqual(fresh.videos.map((v) => v.id), ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc']);
  const asked = g.calls.filter((c) => c.url.hostname === 'www.googleapis.com' && c.url.pathname.endsWith('/videos')).slice(videoCalls);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url.searchParams.get('id'), 'ccccccccccc', 'sólo el video nuevo, no los ya conocidos');
  // un video que sale de la playlist ya no está; si vuelve, se conoce
  pl.items.splice(0, 1);
  now += 60 * 60_000 + 1;
  assert.deepEqual((await yt.playlist(PL)).videos.map((v) => v.id), ['bbbbbbbbbbb', 'ccccccccccc']);
});

test('el estado de la transcripción de cada video: sí, no (lo único que cuesta), probable y sin revisar', () => {
  assert.equal(transcriptState({ id: 'a', entry: 'k1', captions: false }), 'yes');
  assert.equal(transcriptState({ id: 'a', captions: true }, { a: 1 }), 'no');
  assert.equal(transcriptState({ id: 'a', captions: true }), 'likely');
  assert.equal(transcriptState({ id: 'a', captions: false }), 'unknown');
});

test('la galería: las plantillas fijas no se cambian, las tuyas sí, con sus topes', async () => {
  const store = openStore(':memory:');
  const { ctx, desk } = await deskOf({ store });
  try {
    const lib = desk.library();
    assert.deepEqual(lib.presets.map((x) => x.id), PRESETS.map((id) => `${BUILTIN}${id}`));
    assert.ok(lib.presets.every((x) => x.name && x.body));
    const social = lib.presets.find((x) => x.id === 'builtin:social');
    assert.match(social.body, /prosa orgánica|organic prose/i, 'redes se escribe como prosa orgánica');
    assert.match(social.body, /marcas de tiempo|timestamps/i, 'sin marcas de tiempo');
    assert.doesNotMatch(social.body, /hilo numerado|numbered thread/i, 'no un hilo numerado de la transcripción');
    assert.equal(desk.template('builtin:standards').target, 'company');
    assert.equal(desk.template('builtin:skill').target, 'skill');
    assert.equal(desk.updateTemplate('builtin:tutorial', { name: 'x' }).status, 400);
    assert.equal(desk.removeTemplate('builtin:tutorial').status, 400);
    assert.match(desk.createTemplate({ name: ' ', body: 'b' }).error, /nombre/);
    assert.match(desk.createTemplate({ name: 'n', body: '' }).error, /instrucciones/);
    assert.match(desk.createTemplate({ name: 'x'.repeat(LIMITS.name + 1), body: 'b' }).error, /80/);
    const mine = desk.createTemplate({ name: 'Para el equipo', description: 'corto', body: 'En viñetas' });
    assert.ok(mine.ok);
    assert.equal(desk.updateTemplate(mine.template.id, { body: 'En prosa' }).template.body, 'En prosa');
    assert.equal(desk.library().custom.length, 1);
    assert.ok(desk.removeTemplate(mine.template.id).ok);
    assert.equal(desk.removeTemplate(mine.template.id).status, 404);
    assert.deepEqual(desk.setHidden('PL1', true), { ok: true, id: 'PL1', hidden: true });
    assert.deepEqual(ctx.state.get('desk').hidden, ['PL1'], 'en su propia tabla');
    assert.ok(store.db.prepare("SELECT name FROM sqlite_master WHERE name = 'plugin_youtube_state'").get());
  } finally { store.close(); }
});

test('pedir un artículo a la investigadora de YouTube de I+D: subtítulos gratis primero, cotiza los sin subtítulos y sólo con tu permiso los transcribe; un brief a la investigadora', async () => {
  const store = openStore(':memory:');
  const runs = [];
  const registry = { run: (x) => { runs.push(x); return { ok: true, task: { id: `t${runs.length}` } }; }, agents: () => store.listAgents() };
  const archive = new Archive({ store, registry });
  const yt = new YouTube({ fetch: fakeGoogle({ videos: VIDEOS, playlists: { [PL]: { title: 'IA aplicada', items: ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'] } } }).fetch, env: { DEV_TEAM_OFFICE_YOUTUBE_KEY: 'k' }, tokenFile: null });
  const { desk } = await deskOf({ store, youtube: yt, archive, registry });
  const seen = [];
  desk.on('request', (r) => seen.push(['request', r.videos.length]));
  desk.on('loaded', (e) => seen.push(['loaded', e.n]));
  try {
    const all = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'];
    assert.equal((await desk.article({ playlist: PL, videos: all })).status, 409, 'sin I+D no hay a quién pedírselo');
    store.createOffice({ name: 'I+D', kind: 'research' });
    store.createOffice({ name: 'Pagos' });
    const dir = tmp();
    const dept = setupDepartment({ store, archive, office: 'i-d', dir, bin: path.join(dir, 'no-claude') });
    assert.ok(dept.ok, dept.error);
    assert.equal((await desk.article({ playlist: PL, videos: [] })).status, 400);
    assert.equal((await desk.article({ playlist: PL, videos: all, template: 'tpl-nada' })).status, 400);
    assert.equal((await desk.article({ playlist: PL, videos: all, prompt: 'x'.repeat(2001) })).status, 400);
    // the video without captions is "unknown" at first: it is not quoted (the gap is never billed)
    const v0 = await desk.videos(PL);
    assert.deepEqual(v0.videos.map((v) => v.state), ['likely', 'likely', 'unknown']);
    const first = await desk.article({ playlist: PL, videos: all, template: 'builtin:executive', prompt: 'Para gerentes de producto', for: 'pagos' });
    assert.ok(first.ok, first.error);
    assert.equal(runs[0].target, dept.agent.id);
    assert.match(runs[0].title, /^📰 Resumen ejecutivo · IA aplicada/);
    const brief = runs[0].text;
    assert.match(brief, /UN artículo con 3 videos de la playlist «IA aplicada»/);
    assert.match(brief, /las indicaciones de «Pagos»: cada una \{ target: "pagos", text \}/);
    assert.match(brief, /Indicaciones del autor:\nEscribe para alguien ocupado[\s\S]*\n\nPara gerentes de producto/, 'la plantilla y tu texto se suman');
    assert.match(brief, /- \[k\w+\] Prompts que funcionan \(https:\/\/www\.youtube\.com\/watch\?v=aaaaaaaaaaa\)/);
    assert.match(brief, /Sin transcripción \(entra sólo con su título; no lo transcribas\): Un video sin subtítulos/);
    assert.doesNotMatch(brief, /AUTORIZADO/);
    assert.match(brief, /etiquetas youtube, playlist-plabcdefghijkl/);
    assert.deepEqual(seen, [['loaded', 2], ['request', 3]]);
    // now it is known to have none: the next request quotes it, and without your yes nothing is sent
    assert.deepEqual((await desk.videos(PL)).videos.map((v) => v.state), ['yes', 'yes', 'no']);
    const no = await desk.article({ playlist: PL, videos: all });
    assert.equal(no.status, 402);
    assert.equal(no.quote.minutes, 63);
    assert.equal(runs.length, 1);
    const yes = await desk.article({ playlist: PL, videos: all, transcribe: true, for: 'skill' });
    assert.ok(yes.ok, yes.error);
    assert.match(runs[1].text, /Sin subtítulos, AUTORIZADO a transcribir \(63 min\): Un video sin subtítulos/);
    assert.match(runs[1].text, /base de una skill/);
    assert.deepEqual(yes.request.transcribe, ['ccccccccccc']);
    // only the one with no captions and nothing authorized: no sources, nothing sent
    assert.equal((await desk.article({ playlist: PL, videos: ['ccccccccccc'] })).status, 402);
    // the requests and the articles: the one the agent saved, with its playlist's tag, answers them
    assert.deepEqual(desk.articles().requests.map((r) => r.status), ['unknown', 'unknown']);
    const art = archive.save({ kind: 'article', title: 'IA para gerentes', body: '# IA', tags: ['youtube', 'playlist-plabcdefghijkl'], config: { excerpt: 'Lo clave', proposals: [{ target: 'pagos', text: 'Revisar los prompts' }] } }, { source: 'claude-code' });
    assert.ok(art.ok, art.error);
    const list = desk.articles();
    assert.deepEqual(list.articles.map((a) => a.title), ['IA para gerentes']);
    assert.equal(list.requests[0].article.id, art.entry.id);
    assert.equal(desk.snapshot().articles, 1);
    // a skill from it, by the same agent
    assert.ok(desk.skillFrom(art.entry.id).ok);
    assert.match(runs[2].text, /haz una skill con el artículo «IA para gerentes»/);
    assert.equal(desk.skillFrom('nada').status, 404);
    // the archive's generator sends an article to R&D too
    assert.equal(archive.generate({ kind: 'article', playlist: PL, text: 'IA' }).ok, true);
    assert.equal(runs.at(-1).target, dept.agent.id);
    // "nowhere": just the article, with no key conclusions to incorporate anywhere
    const none = await desk.article({ playlist: PL, videos: ['bbbbbbbbbbb'], for: 'none' });
    assert.ok(none.ok, none.error);
    assert.equal(none.request.for, 'none');
    const noneBrief = runs.at(-1).text;
    assert.match(noneBrief, /sólo para leer, no para incorporar nada al juego/);
    assert.match(noneBrief, /sin proposals/);
    assert.doesNotMatch(noneBrief, /conclusiones clave \(proposals\) son para/);
    // un pedido para redes: el brief pide prosa orgánica y prohíbe marcas de tiempo, aunque la plantilla no las mencione
    const soc = await desk.article({ playlist: PL, videos: ['bbbbbbbbbbb'], template: 'builtin:social', prompt: 'Para LinkedIn', for: 'none' });
    assert.ok(soc.ok, soc.error);
    assert.equal(soc.request.social, true);
    assert.match(runs.at(-1).text, /Es un texto para redes sociales: escribe prosa orgánica de post/);
    assert.match(runs.at(-1).text, /prohibido incluir marcas de tiempo/);
  } finally { store.close(); }
});

test('un pedido reconoce su artículo aunque la playlist tenga un id largo o con "_": su etiqueta es la que guarda el archivo', async () => {
  const store = openStore(':memory:');
  const archive = new Archive({ store, registry: null });
  const { ctx, desk } = await deskOf({ store, archive });
  try {
    const long = 'PLMastfj4yXNuweyZrcCa0LklEd3uoHsQr', under = 'PLab_cd-EFghij';
    assert.equal(playlistTag(long), 'playlist-plmastfj4yxnuweyzrcca0lkled3uoh', 'a lo más 40 caracteres, como el archivo');
    assert.equal(playlistTag(under), 'playlist-plab-cd-efghij');
    // a request saved before the fix carries the long tag: it still finds its article
    const at = Date.now() - 1000;
    ctx.state.set('desk', { requests: [
      { id: 'yt-1', at, playlist: { id: long, title: 'IA' }, videos: ['OYqP7NSzPkA'], tag: `playlist-${long.toLowerCase()}` },
      { id: 'yt-2', at, playlist: { id: under, title: 'Otra' }, videos: ['aaaaaaaaaaa'], tag: playlistTag(under) },
    ] });
    for (const [id, title] of [[long, 'El antipatrón de los subagentes'], [under, 'Otra cosa']]) {
      const out = archive.save({ kind: 'article', title, body: '# x', tags: ['youtube', playlistTag(id)] }, { source: 'claude-code' });
      assert.ok(out.ok, out.error);
      assert.ok(out.entry.tags.includes(playlistTag(id)), `el archivo guarda la misma etiqueta: ${out.entry.tags}`);
    }
    const reqs = desk.articles().requests;
    assert.deepEqual(reqs.map((r) => r.status), ['done', 'done']);
    assert.deepEqual(reqs.map((r) => r.article?.title), ['El antipatrón de los subagentes', 'Otra cosa']);
  } finally { store.close(); }
});

test('por la API: el escritorio de la investigadora, la galería, ocultar una playlist y pedir un artículo', async () => {
  const g = fakeGoogle({ videos: VIDEOS, playlists: { [PL]: { title: 'IA aplicada', items: ['aaaaaaaaaaa'] } }, mine: [{ id: PL, title: 'IA aplicada', items: ['aaaaaaaaaaa'] }, { id: 'PLotra', title: 'Otra', items: [] }] });
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, ...opts({ fetch: g.fetch, env: { DEV_TEAM_OFFICE_YOUTUBE_KEY: 'k' }, tokenFile: null }) });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    const floor = await call('GET', '/v1/plugins/youtube/api/desk');
    assert.equal(floor.body.department.agent, null);
    assert.equal((await call('GET', '/v1/plugins/youtube/api/templates')).body.presets.length, PRESETS.length);
    const tpl = await call('POST', '/v1/plugins/youtube/api/templates', { name: 'Mía', body: 'Corto' });
    assert.equal(tpl.status, 201);
    assert.equal((await call('PUT', `/v1/plugins/youtube/api/templates/${tpl.body.template.id}`, { body: 'Largo' })).body.template.body, 'Largo');
    assert.equal((await call('PUT', '/v1/plugins/youtube/api/templates/builtin:deep', { body: 'x' })).status, 400);
    assert.equal((await call('DELETE', `/v1/plugins/youtube/api/templates/${tpl.body.template.id}`)).status, 200);
    assert.equal((await call('POST', '/v1/plugins/youtube/api/articles', { playlist: PL, videos: ['aaaaaaaaaaa'] })).status, 409);
    assert.deepEqual((await call('GET', '/v1/plugins/youtube/api/articles')).body.requests, []);
  } finally { await s.close(); }
});

test('con varios videos: un artículo con todos (uno solo) o un artículo por video; y el modelo y esfuerzo del agente', async () => {
  const store = openStore(':memory:');
  const runs = [];
  const registry = { run: (x) => { runs.push(x); return { ok: true, task: { id: `t${runs.length}` } }; }, agents: () => store.listAgents() };
  const archive = new Archive({ store, registry });
  const yt = new YouTube({ fetch: fakeGoogle({ videos: VIDEOS, playlists: { [PL]: { title: 'IA aplicada', items: ['aaaaaaaaaaa', 'bbbbbbbbbbb'] } } }).fetch, env: { DEV_TEAM_OFFICE_YOUTUBE_KEY: 'k' }, tokenFile: null });
  const { desk } = await deskOf({ store, youtube: yt, archive, registry });
  try {
    store.createOffice({ name: 'I+D', kind: 'research' });
    const dir = tmp();
    const dept = setupDepartment({ store, archive, office: 'i-d', dir, bin: path.join(dir, 'no-claude') });
    assert.ok(dept.ok, dept.error);
    // el modelo y el esfuerzo de su agente viajan al encargo
    assert.ok(desk.setAgentConfig({ model: 'anthropic/claude-sonnet-5-5', effort: 'high' }).ok);
    assert.equal(desk.setAgentConfig({ model: 'dos palabras', effort: 'high' }).ok, false);
    assert.equal(desk.setAgentConfig({ model: '', effort: 'imposible' }).ok, false);
    assert.deepEqual(desk.department().agent && { model: desk.department().agent.model, effort: desk.department().agent.effort }, { model: 'anthropic/claude-sonnet-5-5', effort: 'high' });
    // sin perVideo: UN artículo con los dos videos
    const together = await desk.article({ playlist: PL, videos: ['aaaaaaaaaaa', 'bbbbbbbbbbb'], for: 'none' });
    assert.ok(together.ok, together.error);
    assert.equal(together.requests.length, 1);
    assert.deepEqual(together.request.videos, ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
    assert.equal(runs.at(-1).model, 'anthropic/claude-sonnet-5-5');
    assert.equal(runs.at(-1).effort, 'high');
    // una conclusión que llegue marcada "none" se descarta: el artículo se guarda sin incorporar nada
    const saved = archive.save({ kind: 'article', title: 'Sólo artículo', body: '# x', tags: ['youtube', playlistTag(PL)], config: { proposals: [{ target: 'none', text: 'Esto no va a ninguna parte' }] } }, { source: 'claude-code' });
    assert.ok(saved.ok, saved.error);
    assert.deepEqual(saved.entry.config?.proposals || [], []);
    // con perVideo: un artículo por video, cada uno con su fuente
    const each = await desk.article({ playlist: PL, videos: ['aaaaaaaaaaa', 'bbbbbbbbbbb'], perVideo: true, for: 'none' });
    assert.ok(each.ok, each.error);
    assert.equal(each.requests.length, 2);
    assert.deepEqual(each.requests.map((r) => r.videos), [['aaaaaaaaaaa'], ['bbbbbbbbbbb']]);
    assert.notEqual(each.requests[0].id, each.requests[1].id);
    assert.match(runs.at(-2).text, /UN artículo con 1 video[\s\S]*Prompts que funcionan/);
    assert.match(runs.at(-1).text, /UN artículo con 1 video[\s\S]*Agentes y skills/);
    assert.equal(runs.at(-1).model, 'anthropic/claude-sonnet-5-5');
    assert.equal(runs.at(-1).effort, 'high');
    // reintentar un pedido fallido repite el encargo y descarta el anterior; descartar lo quita de la lista
    const oldId = each.requests[0].id, before = runs.length;
    const retried = await desk.retryArticle(oldId);
    assert.ok(retried.ok, retried.error);
    assert.notEqual(retried.request.id, oldId);
    assert.equal(runs.length, before + 1);
    assert.equal(desk.articles().requests.some((r) => r.id === oldId), false);
    assert.ok(desk.discardArticle(retried.request.id).ok);
    assert.equal(desk.articles().requests.some((r) => r.id === retried.request.id), false);
    assert.equal((await desk.retryArticle('yt-nada')).status, 404);
    assert.equal(desk.discardArticle('yt-nada').status, 404);
  } finally { store.close(); }
});

test('el agente configurado se encuentra aunque el plugin no tenga departamento elegido', async () => {
  const root = tmp();
  const store = openStore(path.join(root, 'office.db'));
  const runs = [];
  const registry = { run: (x) => { runs.push(x); return { ok: true, task: { id: `t${runs.length}` } }; }, agents: () => store.listAgents() };
  const host = new PluginHost({ store, dataDir: path.join(root, 'plugin-data'), services: { registry } });
  await host.start();
  try {
    assert.equal(host.setDepartments('youtube', []).ok, true);
    assert.equal(host.setAgent('youtube', 'cli:pi').ok, true);
    const ctx = host.context('youtube');
    ytTexts(ctx.t);
    deskTexts(ctx.t, ctx.tr);
    const desk = new YoutubeDesk({ ctx, youtube: new YouTube({ env: {}, tokenFile: null }) });
    assert.ok(desk.department().agent, 'lo encuentra con su carpeta propia, sin piso');
  } finally { store.close(); }
});

test('qué artículo es para redes: el preset social, o una plantilla o tu texto que nombra una red', async () => {
  // which articles are for social media: the social preset, or a template or your text that names a network
  assert.equal(isSocial({ id: 'builtin:social', name: 'Post para redes' }), true);
  assert.equal(isSocial({ id: 'tpl-1', name: 'Para LinkedIn' }), true);
  assert.equal(isSocial(null, 'un carrusel para Instagram'), true);
  assert.equal(isSocial({ id: 'builtin:executive', name: 'Resumen ejecutivo', description: 'para gente ocupada' }, 'Para gerentes de producto'), false);
  assert.equal(isSocial(null, ''), false);

  const store = openStore(':memory:');
  const runs = [];
  const registry = { run: (x) => { runs.push(x); return { ok: true, task: { id: `t${runs.length}` } }; }, agents: () => store.listAgents() };
  const archive = new Archive({ store, registry });
  const { ctx, desk } = await deskOf({ store, archive, registry });
  try {
    const at = Date.now() - 1000;
    ctx.state.set('desk', { requests: [
      { id: 'yt-1', at, playlist: { id: PL, title: 'IA' }, videos: ['aaaaaaaaaaa'], template: { id: 'builtin:social', name: 'Hilo para redes' }, prompt: '' },
      { id: 'yt-2', at: at - 5000, playlist: { id: 'PLotraplaylist', title: 'Otra' }, videos: ['bbbbbbbbbbb'], template: { id: 'builtin:executive', name: 'Resumen ejecutivo' }, prompt: '', social: false },
    ] });
    const hilo = archive.save({ kind: 'article', title: 'Subagentes por rol', body: '# x', tags: ['youtube', playlistTag(PL)], config: { excerpt: 'Cuestan el doble', imagePrompt: 'two robots splitting a pizza' } }, { source: 'claude-code' }).entry;
    const resumen = archive.save({ kind: 'article', title: 'Otro', body: '# y', tags: ['youtube', playlistTag('PLotraplaylist')] }, { source: 'claude-code' }).entry;
    const list = desk.articles();
    assert.deepEqual(list.requests.map((r) => [r.status, r.social]), [['done', true], ['done', false]], 'un pedido de antes sin la marca: su plantilla dice si es para redes');
    assert.equal(list.articles.find((a) => a.id === hilo.id).social, true);
    assert.equal(list.articles.find((a) => a.id === resumen.id).social, false);
  } finally { store.close(); }
});

test('por la API y el MCP: el estado, el inicio de sesión, cargar una playlist y sus herramientas', async () => {
  const g = fakeGoogle({ videos: VIDEOS, playlists: { [PL]: { title: 'IA aplicada', items: ['aaaaaaaaaaa', 'ccccccccccc'] } } });
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, ...opts({ fetch: g.fetch, env: { DEV_TEAM_OFFICE_YOUTUBE_KEY: 'k', DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID: 'id', DEV_TEAM_OFFICE_GOOGLE_CLIENT_SECRET: 'sec' }, tokenFile: null }) });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, redirect: 'manual', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, headers: r.headers, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() }));
  try {
    let r = await call('GET', '/v1/plugins/youtube/api');
    assert.deepEqual([r.body.configured, r.body.connected, r.body.key], [true, false, true]);
    assert.equal(r.body.redirect, `${s.url.replace('localhost', '127.0.0.1')}/v1/plugins/youtube/api/callback`);
    assert.doesNotMatch(JSON.stringify(r.body), /sec/);
    // the sign-in: off to Google, and back with the code
    r = await call('GET', '/v1/plugins/youtube/api/login');
    assert.equal(r.status, 302);
    const state = new URL(r.headers.get('location')).searchParams.get('state');
    r = await call('GET', `/v1/plugins/youtube/api/callback?code=abc&state=${state}`);
    assert.equal(r.status, 200);
    assert.match(r.body, /Mi canal/);
    assert.equal((await call('GET', '/v1/plugins/youtube/api')).body.connected, true);
    r = await call('GET', '/v1/plugins/youtube/api/callback?code=abc&state=nope');
    assert.equal(r.status, 400);
    // a playlist's videos, and its transcripts into the archive (with the ones that have none)
    r = await call('GET', `/v1/plugins/youtube/api/videos?playlist=${PL}`);
    assert.deepEqual(r.body.videos.map((v) => [v.id, v.captions, v.entry]), [['aaaaaaaaaaa', true, null], ['ccccccccccc', false, null]]);
    r = await call('POST', '/v1/knowledge/import', { url: `https://www.youtube.com/playlist?list=${PL}`, office: 'main' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual([r.body.saved.length, r.body.missing.length, r.body.playlist.title], [1, 1, 'IA aplicada']);
    r = await call('GET', `/v1/plugins/youtube/api/videos?playlist=${PL}`);
    assert.ok(r.body.videos[0].entry, 'ahora está en el archivo');
    assert.equal((await call('POST', '/v1/plugins/youtube/api/import', { url: 'nada' })).status, 400);
    // the MCP: the playlist and loading it, for the agents (the office running)
    const { createMcp } = await import('../../../server/mcp.js');
    const mcp = createMcp({ base: s.url, socket: null, cwd: tmp(), openStore: () => s.store, env: {} });
    const tool = (name, args) => mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }).then((x) => x.result);
    let m = await tool('youtube_videos', { playlist: PL });
    assert.match(m.content[0].text, /"IA aplicada" \(2 videos, tag playlist-plabcdefghijkl\)/);
    assert.match(m.content[0].text, /ccccccccccc "Un video sin subtítulos" · 1:02:10 · no captions/);
    m = await tool('import_youtube', { url: `https://www.youtube.com/playlist?list=${PL}` });
    assert.match(m.content[0].text, /already in the archive/);
    assert.match(m.content[0].text, /no captions — needs TOOLS\.md › Transcribe/);
    // her tools are the plugin's: listed while it is on, gone when it is off
    const names = async () => (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools.map((x) => x.name);
    assert.ok((await names()).includes('youtube_videos'));
    // signing out
    assert.equal((await call('POST', '/v1/plugins/youtube/api/logout', {})).body.was, true);
    assert.equal((await call('PUT', '/v1/plugins/youtube', { enabled: false })).status, 200);
    assert.equal((await call('GET', '/v1/plugins/youtube/api')).status, 409, 'apagado: sus rutas no contestan');
    const mcp2 = createMcp({ base: s.url, socket: null, cwd: tmp(), openStore: () => s.store, env: {} });
    const off = (await mcp2.handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' })).result.tools.map((x) => x.name);
    assert.equal(off.includes('youtube_videos'), false, 'ni sus herramientas');
    r = await call('POST', '/v1/knowledge/import', { url: 'https://example.com/nada.md', office: 'main' });
    assert.notEqual(r.status, 500, 'el archivo sigue cargando lo suyo sin ella');
  } finally { await s.close(); }
});


test('su persona trabaja sola o en I+D: con I+D llega con el departamento, con su skill en su carpeta; apagada, se va con su skill y deja el juego igual', async () => {
  const dir = tmp();
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, departments: { dir }, ...opts({ fetch: fakeGoogle().fetch, env: {}, tokenFile: null }) });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    let yt = (await call('GET', '/v1/plugins')).body.plugins.find((p) => p.id === 'youtube');
    assert.deepEqual([yt.builtin, yt.enabled, yt.running, yt.departments, yt.kinds], [true, true, true, ['main'], ['research']], 'viene encendido, y sin I+D trabaja sola en el primer piso (un agente suyo se lo das tú)');
    assert.equal(yt.persona.look.name, 'Sofía');
    assert.equal(yt.persona.look.icon, '🎬', 'su ícono de YouTube va con ella, sobre su nombre');
    // an R&D department: she works there, and her skill goes to its agent's folder
    const made = await call('POST', '/v1/offices', { name: 'I+D', kind: 'research', harness: 'claude-code', bin: path.join(dir, 'no-claude') });
    assert.ok(made.body.ok, made.body.error);
    yt = (await call('GET', '/v1/plugins')).body.plugins.find((p) => p.id === 'youtube');
    assert.deepEqual(yt.departments, ['i-d']);
    const agent = s.store.listAgents().find((a) => a.office === 'i-d');
    const skill = path.join(agent.path, '.claude/skills/youtube-research/SKILL.md');
    assert.ok(fs.existsSync(skill), 'su skill en la carpeta de I+D');
    assert.match(fs.readFileSync(skill, 'utf8'), /dev-team-office plugin: youtube/);
    assert.ok(fs.existsSync(path.join(agent.path, '.claude/skills/paper/SKILL.md')), 'la de papers es del núcleo');
    // the executive floor sends a playlist's article to her department by its words (the plugin's)
    const why = async () => (await call('POST', '/v1/directives/plan', { text: 'Un artículo con la playlist de YouTube del curso de IA' })).body.map.departments.find((o) => o.id === 'i-d')?.why ?? null;
    assert.equal(await why(), 'duty');
    // turned off: her skill goes, the department's stays; the game keeps working
    assert.equal((await call('PUT', '/v1/plugins/youtube', { enabled: false })).status, 200);
    assert.equal(fs.existsSync(skill), false);
    assert.equal(await why(), null, 'sus palabras se van con ella');
    assert.ok(fs.existsSync(path.join(agent.path, '.claude/skills/paper/SKILL.md')));
    assert.equal((await call('GET', '/v1/state')).status, 200);
    // her data stays until you purge it; then her tables are gone
    s.store.db.exec('CREATE TABLE IF NOT EXISTS plugin_youtube_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    const purged = await call('DELETE', '/v1/plugins/youtube/data');
    assert.ok(purged.body.ok, purged.body.error);
    assert.equal(s.store.db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'plugin_youtube_%'").get(), undefined);
    // and back on: she is in R&D again
    assert.equal((await call('PUT', '/v1/plugins/youtube', { enabled: true })).status, 200);
    assert.ok(fs.existsSync(skill));
  } finally { await s.close(); }
});

test('en el juego: está en su escritorio del piso de I+D todos los días; no se va con un turno ni con un reset, y en otro piso no está', async () => {
  const { createSim, setExperts } = await import('../../../public/sim.js');
  const { personasFor, pluginOf } = await import('../../../public/plugins.js');
  const sofia = { id: 'plugin:youtube', plugin: 'youtube', skill: 'youtube-research', topic: 'YouTube', look: { name: 'Sofía', sex: 'f', shirt: '#e63946' } };
  const list = [{ id: 'youtube', running: true, persona: sofia, departments: ['i-d'] }];
  setExperts([sofia]);
  assert.deepEqual(personasFor(list, 'i-d'), [sofia]);
  assert.deepEqual(personasFor(list, 'main'), []);
  assert.deepEqual(personasFor([{ ...list[0], running: false }], 'i-d'), [], 'apagado, no está');
  assert.equal(pluginOf('plugin:youtube'), 'youtube');
  assert.equal(pluginOf('x-paper'), null);
  const sim = createSim({ present: true, linger: Infinity });
  sim.setResidents(personasFor(list, 'i-d'));
  const r = sim.resident('plugin:youtube');
  assert.equal(r.cfg.name, 'Sofía');
  assert.ok(r.seated && r.resident && !r.leaving, 'ya está en su escritorio: no sube por el ascensor');
  // an agent that uses her skill: she does it at her desk (nobody new comes)
  sim.handle({ kind: 'tool_start', session: 's1', role: 'sme', expert: { id: 'plugin:youtube', skill: 'youtube-research' }, tool: 'Read', text: 'Leyendo' });
  assert.equal(sim.ghosts.length, 1);
  sim.handle({ kind: 'turn_end', session: 's1' });
  sim.handle({ kind: 'done', session: 's1' });
  assert.equal(r.leaving, false, 'no se va al terminar el turno');
  sim.reset();
  assert.equal(sim.resident('plugin:youtube'), r, 'sigue ahí después de cambiar de piso y volver');
  sim.setResidents(personasFor(list, 'main'));
  assert.equal(sim.resident('plugin:youtube'), null, 'en otro piso no está');
});

test('buscar en una playlist: todas las palabras, sin importar tildes ni mayúsculas', async () => {
  const { matchVideos } = await import('../client/desk.js');
  const list = [{ title: 'Automatización con IA' }, { title: 'Hacking ético' }, { title: 'La IA y el diseño' }];
  assert.deepEqual(matchVideos(list, 'ia automatizacion').map((v) => v.title), ['Automatización con IA']);
  assert.equal(matchVideos(list, 'IA').length, 2);
  assert.equal(matchVideos(list, '  ').length, 3);
  assert.equal(matchVideos(list, 'nada').length, 0);
});

// ------------------------------------------------------------------------------------------------ videos about a topic

const found = (id, title, more = {}) => ({ videoRenderer: { videoId: id, title: { runs: [{ text: title }] }, ownerText: { runs: [{ text: 'Canal' }] }, lengthText: { simpleText: '10:00' }, publishedTimeText: { simpleText: 'hace 2 meses' }, ...more } });
/** A YouTube that also answers a search, with whatever `answer(query)` gives. */
function searching(answer, videos = VIDEOS) {
  const g = fakeGoogle({ videos }), asked = [];
  const fetch = async (url, o = {}) => {
    if (!String(url).startsWith('https://www.youtube.com/youtubei/v1/search')) return g.fetch(url, o);
    const body = JSON.parse(o.body);
    asked.push(body);
    return res(...[answer(body.query)].flat());
  };
  return { fetch, asked };
}
const RESULTS = { contents: { two: [{ list: [found('aaaaaaaaaaa', 'Prompts que funcionan'), { adSlot: {} }, found('bbbbbbbbbbb', 'Agentes y skills', { lengthText: undefined })] }, found('aaaaaaaaaaa', 'Repetido'), found('malo', 'Sin id'), found('ccccccccccc', 'Un video sin subtítulos', { lengthText: { simpleText: '1:02:10' } })] } };

test('buscar videos de un tema: sin cuenta ni clave, en su orden y sin repetir; lo que no contesta se dice y no pasa por «no hay»', async () => {
  const { asked, fetch } = searching((q) => (q === 'nada' ? { contents: {} } : q === 'captcha' ? '<html>' : q === 'caído' ? [{}, { status: 503 }] : RESULTS));
  const yt = new YouTube({ fetch, env: {}, tokenFile: null });
  const out = await yt.search('  agentes   de código ');
  assert.equal(out.topic, 'agentes de código');
  assert.deepEqual(out.videos.map((v) => [v.id, v.seconds, v.duration]), [['aaaaaaaaaaa', 600, '10:00'], ['bbbbbbbbbbb', 0, ''], ['ccccccccccc', 3730, '1:02:10']]);
  assert.deepEqual([out.videos[0].channel, out.videos[0].ago], ['Canal', 'hace 2 meses']);
  out.videos.length = 0;
  assert.equal((await yt.search('Agentes de código')).videos.length, 3, 'lo encontrado se guarda, y nadie lo cambia desde fuera');
  assert.equal(asked.length, 1);
  assert.deepEqual((await yt.search('nada')).videos, []);
  await assert.rejects(yt.search('captcha'), { code: 'search' });
  await assert.rejects(yt.search('caído'), { code: 'search' });
  await assert.rejects(yt.search('  '), { code: 'noTopic' });
  await assert.rejects(yt.search('x'.repeat(121)), { code: 'longTopic' });
});

test('la etiqueta de un tema: con tildes, largo o en otro alfabeto, es una que el archivo guarda tal cual', () => {
  assert.equal(topicTag('Agentes de Código'), 'topic-agentes-de-codigo');
  for (const x of ['机器学习', 'a'.repeat(90), 'uno dos tres cuatro cinco seis siete ocho nueve']) assert.match(topicTag(x), /^topic-[a-z0-9][a-z0-9-]{0,33}$/, x);
  assert.notEqual(topicTag('机器学习'), topicTag('日本語'));
});

test('un tema en tus playlists: en los dos idiomas, sin las palabras de relleno, lo más cercano primero', () => {
  const v = (title, channel = '') => ({ id: title, title, channel });
  const mine = [v('AI news of the week'), v('Cooking pasta'), v('Making animated films from the terminal'), v('AI for lawyers'), v('Animation styles for AI agents'), v('What is AI?'), v('機械学習入門'), v('Una charla', 'Fazt'), v('Content machine'), v('El contexto de un modelo'), v('AI agents at work'), v('More AI agents'), v('AI agents again'), ...Array.from({ length: 30 }, (_, i) => v(`AI diary ${i}`))];
  const titles = (q) => rankVideos(mine, q).map((x) => x.title);
  assert.deepEqual(titles('videos de hacer animaciones con agentes de IA'), ['Animation styles for AI agents', 'Making animated films from the terminal', 'AI agents at work', 'More AI agents', 'AI agents again'], 'primero lo que pocos tienen; lo que sólo dice «AI» sobra');
  assert.deepEqual(titles('context'), ['El contexto de un modelo'], '«content» es otra cosa');
  assert.equal(titles('IA').length, FOUND);
  assert.deepEqual(titles('機械学習'), ['機械学習入門']);
  assert.deepEqual(titles('fazt'), ['Una charla']);
  for (const q of ['jardinería', '!!!', 'constructor']) assert.deepEqual(titles(q), [], q);
  assert.equal(rankVideos(Array.from({ length: 90 }, (_, i) => v(`Agentes ${i}`)), 'agentes').length, FOUND);
});

test('buscar sale de tus playlists; a todo YouTube, sólo si lo pides', async () => {
  const OTHER = 'PLzzzzzzzzzzzz', BAD = 'PLmalmalmalma', HIDDEN = 'PLocultaoculta';
  const g = fakeGoogle({ videos: VIDEOS, playlists: { [PL]: { title: 'IA', items: ['aaaaaaaaaaa', 'bbbbbbbbbbb'] }, [OTHER]: { title: 'Pendiente', items: ['bbbbbbbbbbb'] }, [HIDDEN]: { title: 'Oculta', items: ['ccccccccccc'] } },
    mine: [{ id: PL, title: 'IA', items: [1] }, { id: OTHER, title: 'Pendiente', items: [1] }, { id: BAD, title: 'Rota', items: [1] }, { id: HIDDEN, title: 'Oculta', items: [1] }] });
  const outside = [];
  const fetch = async (url, o) => (String(url).startsWith('https://www.youtube.com/youtubei/v1/search') ? (outside.push(JSON.parse(o.body).query), res(RESULTS)) : g.fetch(url, o));
  const dir = tmp(), tokenFile = path.join(dir, 'token.json');
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, departments: { dir }, ...opts({ fetch, env: {}, tokenFile }) });
  const call = (method, p, body) => globalThis.fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const API = '/v1/plugins/youtube/api', tool = (args) => call('POST', '/v1/plugins/tools/youtube_search', { args });
  try {
    const none = await call('GET', `${API}/search?q=agentes`);
    assert.deepEqual([none.ok, none.code], [false, 'signIn'], 'sin tu cuenta se dice: no se sale a buscar afuera');
    s.plugins.live.get('youtube').youtube.accessToken = async () => 'at';
    await call('PUT', `${API}/playlists/${HIDDEN}/hidden`, { hidden: true });
    const got = await call('GET', `${API}/search?q=agente`);
    assert.deepEqual([got.where, got.videos.map((v) => [v.id, v.playlists]), got.skipped], ['mine', [['bbbbbbbbbbb', ['IA', 'Pendiente']]], ['Rota']], got.error);
    assert.deepEqual((await call('GET', `${API}/search?q=video+sin+subtitulos`)).videos, [], 'las que ocultaste no se miran');
    const said = (await tool({ topic: 'agents' })).text;
    assert.match(said, /^From the user's playlists \(could not read: Rota\):\n1\. "Agentes y skills".*in "IA", "Pendiente"/);
    assert.match((await tool({ topic: 'jardinería' })).text, /ask whether to search all of YouTube/);
    for (const where of ['mine', 'todo', '1', '']) assert.equal((await call('GET', `${API}/search?q=agentes&where=${where}`)).where, 'mine');
    await tool({ topic: 'agentes', all_youtube: 'false' });
    assert.deepEqual(outside, [], 'nada salió a todo YouTube');
    const all = await call('GET', `${API}/search?q=agentes&where=youtube`);
    assert.deepEqual([all.where, all.videos.length], ['youtube', 3]);
    assert.match((await tool({ topic: 'agentes', all_youtube: true })).text, /^From all of YouTube:/);
    assert.deepEqual(outside, ['agentes']);
  } finally { await s.close(); }
});

test('de un tema al contenido: por la API se eligen videos y se pide cualquiera de los de la galería; el artículo vuelve a su pedido, y se puede reintentar', async () => {
  const dir = tmp(), { fetch } = searching(() => RESULTS);
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, departments: { dir }, ...opts({ fetch, env: {}, tokenFile: null }) });
  const bin = path.join(dir, 'claude'); // an agent that does nothing
  fs.writeFileSync(bin, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const call = (method, p, body) => globalThis.fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const API = '/v1/plugins/youtube/api';
  try {
    await call('POST', '/v1/offices', { name: 'I+D', kind: 'research', harness: 'claude-code', bin });
    const got = await call('GET', `${API}/search?q=${encodeURIComponent('agentes de código')}&where=youtube`);
    assert.equal(got.status, 200, got.body.error);
    assert.deepEqual(got.body.videos.map((v) => v.state), ['unknown', 'unknown', 'unknown']);
    assert.equal((await call('GET', `${API}/search?q=`)).status, 400);
    const ask = await call('POST', `${API}/articles`, { topic: 'agentes de código', videos: ['aaaaaaaaaaa', 'bbbbbbbbbbb'], template: 'builtin:executive' });
    assert.equal(ask.status, 202, ask.body.error);
    assert.deepEqual(ask.body.request.playlist.topic, 'agentes de código');
    assert.equal(ask.body.request.tag, 'topic-agentes-de-codigo');
    const task = s.hub.tasks.get(ask.body.task.id);
    assert.match(task.text, /elegí sobre «agentes de código»/);
    assert.match(task.text, /Prompts que funcionan/);
    assert.match(task.text, /topic-agentes-de-codigo/);
    // the transcripts carry the topic, and no playlist
    const doc = s.store.listKnowledge({ kind: 'doc' }).find((e) => e.title === 'Prompts que funcionan');
    assert.ok(doc.tags.includes('topic-agentes-de-codigo') && !doc.tags.some((x) => x.startsWith('playlist')), doc.tags.join());
    await call('POST', '/v1/knowledge', { kind: 'article', title: 'Agentes', body: 'x', tags: ['youtube', 'topic-agentes-de-codigo'] });
    const mine = (await call('GET', `${API}/articles`)).body.requests.find((r) => r.id === ask.body.request.id);
    assert.equal(mine.article?.title, 'Agentes');
    const again = await call('POST', `${API}/articles/${ask.body.request.id}/retry`, {});
    assert.equal(again.status, 202, again.body.error);
    assert.equal(again.body.request.playlist.topic, 'agentes de código');
    // any agent, through the MCP tool
    const tool = await call('POST', '/v1/plugins/tools/youtube_search', { args: { topic: 'agentes de código', all_youtube: true } });
    assert.match(tool.body.text, /\n1\. "Prompts que funcionan" · Canal · 10:00 · hace 2 meses · https:/);
    // and she can be asked for it like anyone else
    assert.ok((await call('GET', '/v1/plugins')).body.plugins.find((p) => p.id === 'youtube').persona.actions.some((a) => a.id === 'search'));
  } finally { await s.close(); }
});
