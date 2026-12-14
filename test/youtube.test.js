// YouTube for the archive (server/youtube.js): your account (the Google sign-in), your playlists, each video's
// transcript from its captions, into the archive; the article R&D writes from them; and the spend ledger.
// Everything with a fake fetch: nothing goes out to the network and no agent is launched.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { YouTube, parseYouTube, isoSeconds, clock, parseCaptions, flatten, pickTrack, importVideos, transcriptDoc, playlistTag } from '../server/youtube.js';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { Archive } from '../server/archive.js';
import { setupDepartment, refreshDepartments, kitOf, dutyKinds } from '../server/departments.js';
import { Intelligence } from '../server/intelligence.js';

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
    const yt = new YouTube({ store, fetch: g.fetch, env: {}, tokenFile, now: () => now });
    assert.equal(yt.status().configured, false);
    assert.equal(yt.authUrl({ redirect: 'http://127.0.0.1:1/cb' }).code, 'noClient');
    // the JSON that Google Cloud gives you: its path in the settings, the secret stays in it
    assert.ok(store.setPrefs({ youtube: { clientFile } }).ok);
    assert.equal(store.setPrefs({ youtube: { clientFile: '{"installed":{}}' } }).ok, false, 'su contenido, no');
    const st = yt.status();
    assert.deepEqual([st.configured, st.from, st.type, st.connected], [true, 'file', 'desktop', false]);
    assert.doesNotMatch(JSON.stringify(st), /shh/);
    const a = yt.authUrl({ redirect: 'http://127.0.0.1:4390/v1/youtube/callback' });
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
    assert.deepEqual([exchange.get('code'), exchange.get('redirect_uri'), exchange.get('code_verifier')?.length > 40], ['the-code', 'http://127.0.0.1:4390/v1/youtube/callback', true]);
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
    const dead = new YouTube({ store, fetch: fakeGoogle({ refresh: 'dead' }).fetch, env: {}, tokenFile, now: () => now + 7200_000 });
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

test('el artículo (I+D): un tipo del archivo con su bajada, su portada y sus conclusiones, que se incorporan como las de un paper', () => {
  const store = openStore(':memory:');
  try {
    const out = store.createKnowledge({ kind: 'article', title: 'Cómo escribir prompts', body: '# Cómo…\n\n## Sources\n- [Video](https://youtu.be/aaaaaaaaaaa)', excerpt: '  Lo que   aprendimos  ', imagePrompt: 'A desk at dawn', proposals: [{ target: 'company', text: 'Di qué dejar fuera en cada instrucción' }] });
    assert.ok(out.ok, out.error);
    assert.deepEqual([out.entry.config.excerpt, out.entry.config.imagePrompt, out.entry.config.proposals.length], ['Lo que aprendimos', 'A desk at dawn', 1]);
    const inc = store.incorporatePaper(out.entry.id);
    assert.ok(inc.ok, inc.error);
    assert.match(store.getPrefs().standards, /Di qué dejar fuera/);
    // updating the body keeps what it had
    assert.equal(store.updateKnowledge(out.entry.id, { body: 'otro' }).entry.config.excerpt, 'Lo que aprendimos');
    assert.deepEqual(store.knowledgeCounts().article, 1);
  } finally { store.close(); }
});

test('pedir un artículo: va a I+D con las transcripciones de la playlist que ya están en el archivo', async () => {
  const store = openStore(':memory:');
  const runs = [];
  const archive = new Archive({ store, registry: { run: (x) => { runs.push(x); return { ok: true }; } } });
  try {
    store.createOffice({ name: 'I+D', kind: 'research' });
    const dir = tmp();
    const rd = setupDepartment({ store, archive, office: 'i-d', dir, bin: path.join(dir, 'no-claude') });
    assert.ok(rd.ok, rd.error);
    assert.match(archive.generate({ kind: 'article' }).error, /necesita sus fuentes/);
    const yt = new YouTube({ fetch: fakeGoogle({ videos: VIDEOS }).fetch, env: {}, tokenFile: null });
    await importVideos(yt, archive, { videos: ['aaaaaaaaaaa', 'bbbbbbbbbbb'], playlist: { id: PL, title: 'IA aplicada', url: `https://www.youtube.com/playlist?list=${PL}` } });
    const out = archive.generate({ kind: 'article', playlist: `https://www.youtube.com/playlist?list=${PL}`, text: 'para gerentes de producto' });
    assert.ok(out.ok, out.error);
    assert.equal(runs[0].target, rd.agent.id);
    assert.match(runs[0].text, /un artículo: para gerentes de producto/);
    assert.match(runs[0].text, /acción «Article»/);
    assert.match(runs[0].text, new RegExp(`etiqueta ${playlistTag(PL)}`));
    assert.match(runs[0].text, /- \[k\w+\] Prompts que funcionan \(https:\/\/www\.youtube\.com\/watch\?v=aaaaaaaaaaa\)/);
    assert.match(runs[0].text, /- \[k\w+\] Agentes y skills/);
    assert.match(runs[0].title, /📚 artículo: para gerentes de producto/);
    // without a direction, the playlist's title is the topic
    assert.ok(archive.generate({ kind: 'article', playlist: PL }).ok);
    assert.match(runs[1].text, /un artículo: IA aplicada/);
    // the executive floor sends it to R&D by its words
    assert.deepEqual([...dutyKinds('Un artículo sobre la playlist https://www.youtube.com/playlist?list=PLabc de IA')], ['research']);
    assert.deepEqual([...dutyKinds('Escribe un articulo de la playlist de YouTube del curso')], ['research']);
  } finally { store.close(); }
});

test('la skill de I+D trae la acción «Article» y el experto su botón; un departamento de antes se pone al día sin pisar lo tuyo', () => {
  const kit = kitOf('research');
  assert.match(kit.skills[0].body, /\| Article \|/);
  assert.match(kit.skills[0].body, /## Article[\s\S]*import_youtube[\s\S]*kind `article`[\s\S]*## Transcribe[\s\S]*TOOLS\.md › Transcribe/);
  assert.deepEqual(kit.experts[0].actions.map((a) => a.label), ['Paper sobre…', 'Paper de los vacíos', 'Artículo de una playlist…']);
  const store = openStore(':memory:');
  const archive = new Archive({ store, registry: null });
  try {
    store.createOffice({ name: 'I+D', kind: 'research' });
    const dir = tmp();
    assert.ok(setupDepartment({ store, archive, office: 'i-d', dir, bin: path.join(dir, 'no-claude') }).ok);
    // as an older version left it: the skill without the article, the expert with two actions
    const skill = store.findKnowledge('skill', 'paper');
    store.updateKnowledge(skill.id, { body: 'old body' });
    const ex = store.findExpert('paper');
    store.saveExpert({ ...ex, actions: ex.actions.slice(0, 2) });
    const r = refreshDepartments({ store, archive });
    assert.deepEqual(r, { skills: ['paper'], experts: ['paper'] });
    assert.match(store.findKnowledge('skill', 'paper').body, /## Article/);
    assert.match(fs.readFileSync(path.join(dir, '.claude/skills/paper/SKILL.md'), 'utf8'), /## Article/, 'instalada otra vez en su carpeta');
    assert.equal(store.findExpert('paper').actions.length, 3);
    assert.deepEqual(refreshDepartments({ store, archive }), { skills: [], experts: [] }, 'ya al día: nada');
    // one you changed stays as you left it
    archive.save({ id: skill.id, body: 'mine' }, { source: 'Tú' });
    store.updateKnowledge(skill.id, { source: 'Tú' });
    assert.deepEqual(refreshDepartments({ store, archive }).skills, []);
    assert.equal(store.findKnowledge('skill', 'paper').body, 'mine');
  } finally { store.close(); }
});

test('los gastos: cada uso de una herramienta pagada, por tipo, herramienta y departamento; y los tokens del modelo de la oficina', async () => {
  const store = openStore(':memory:');
  try {
    store.createOffice({ name: 'I+D', kind: 'research' });
    assert.ok(store.addSpend({ kind: 'transcribe', tool: 'openai-transcribe', what: 'Un video', units: 62, unit: 'minute', usd: 0.186, office: 'i-d', source: 'claude-code' }).ok);
    store.addSpend({ kind: 'transcribe', tool: 'openai-transcribe', what: 'Otro', units: 10, unit: 'minute', usd: 0.03, office: 'i-d' });
    store.addSpend({ kind: 'image', tool: 'antigravity', what: 'Portada' });
    store.addSpend({ kind: 'model', tool: 'anthropic · claude-haiku', what: 'narrator', units: 1200, unit: 'token', at: Date.now() - 40 * 86400_000 });
    for (const bad of [{ kind: 'lunch' }, { kind: 'image', unit: 'kg' }, { kind: 'image', usd: -1 }, { kind: 'image', units: 'many' }]) assert.throws(() => store.addSpend(bad), JSON.stringify(bad));
    const s = store.listSpend();
    assert.equal(s.n, 3, 'el de hace 40 días queda fuera de los 30');
    assert.equal(Math.round(s.total * 1000), 216);
    assert.equal(s.unknown, 1);
    assert.deepEqual(s.byTool.map((g) => [g.key, g.n, g.units, g.unit]), [['openai-transcribe', 2, 72, 'minute'], ['antigravity', 1, 1, 'call']]);
    assert.deepEqual(s.byOffice.map((g) => g.key), ['i-d', '']);
    assert.equal(s.byTool[1].usd, null, 'sin precio: no es US$ 0');
    assert.equal(store.listSpend({ since: 0 }).n, 4);
    // the office's own model: the tokens its API answers with go to the ledger
    const seen = [];
    const intel = new Intelligence({ getPrefs: () => ({ intelligence: { provider: 'anthropic', model: 'claude-haiku-5-5' } }), env: { ANTHROPIC_API_KEY: 'k' }, onUsage: (u) => seen.push(u), fetch: async () => res({ content: [{ type: 'text', text: '{"ok":true}' }], usage: { input_tokens: 100, output_tokens: 20 } }) });
    assert.equal((await intel.test()).ok, true);
    assert.deepEqual(seen, [{ tool: 'anthropic · claude-haiku-5-5', what: 'intelligence', units: 120 }]);
  } finally { store.close(); }
});

test('por la API, la CLI de la oficina y el MCP: el estado, el inicio de sesión, cargar una playlist, los gastos y report_spend', async () => {
  const g = fakeGoogle({ videos: VIDEOS, playlists: { [PL]: { title: 'IA aplicada', items: ['aaaaaaaaaaa', 'ccccccccccc'] } } });
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, youtube: { fetch: g.fetch, env: { DEV_TEAM_OFFICE_YOUTUBE_KEY: 'k', DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID: 'id', DEV_TEAM_OFFICE_GOOGLE_CLIENT_SECRET: 'sec' }, tokenFile: null } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, redirect: 'manual', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, headers: r.headers, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() }));
  try {
    let r = await call('GET', '/v1/youtube');
    assert.deepEqual([r.body.configured, r.body.connected, r.body.key], [true, false, true]);
    assert.equal(r.body.redirect, `${s.url.replace('localhost', '127.0.0.1')}/v1/youtube/callback`);
    assert.doesNotMatch(JSON.stringify(r.body), /sec/);
    // the sign-in: off to Google, and back with the code
    r = await call('GET', '/v1/youtube/login');
    assert.equal(r.status, 302);
    const state = new URL(r.headers.get('location')).searchParams.get('state');
    r = await call('GET', `/v1/youtube/callback?code=abc&state=${state}`);
    assert.equal(r.status, 200);
    assert.match(r.body, /Mi canal/);
    assert.equal((await call('GET', '/v1/youtube')).body.connected, true);
    r = await call('GET', '/v1/youtube/callback?code=abc&state=nope');
    assert.equal(r.status, 400);
    // a playlist's videos, and its transcripts into the archive (with the ones that have none)
    r = await call('GET', `/v1/youtube/videos?playlist=${PL}`);
    assert.deepEqual(r.body.videos.map((v) => [v.id, v.captions, v.entry]), [['aaaaaaaaaaa', true, null], ['ccccccccccc', false, null]]);
    r = await call('POST', '/v1/knowledge/import', { url: `https://www.youtube.com/playlist?list=${PL}`, office: 'main' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual([r.body.saved.length, r.body.missing.length, r.body.playlist.title], [1, 1, 'IA aplicada']);
    r = await call('GET', `/v1/youtube/videos?playlist=${PL}`);
    assert.ok(r.body.videos[0].entry, 'ahora está en el archivo');
    assert.equal((await call('POST', '/v1/youtube/import', { url: 'nada' })).status, 400);
    // the spend: reported, and read back
    r = await call('POST', '/v1/spend', { kind: 'transcribe', tool: 'openai-transcribe', what: 'Un video sin subtítulos', units: 62, unit: 'minute', usd: 0.19 });
    assert.equal(r.status, 201);
    r = await call('GET', '/v1/spend?days=7');
    assert.deepEqual([r.body.n, r.body.total, r.body.ask], [1, 0.19, true]);
    assert.equal((await call('POST', '/v1/spend', { kind: 'nope' })).status, 400);
    // the MCP: the playlist and loading it, for the agents (the office running)
    const { createMcp } = await import('../server/mcp.js');
    const mcp = createMcp({ base: s.url, socket: null, cwd: tmp(), openStore: () => s.store, env: {} });
    const tool = (name, args) => mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }).then((x) => x.result);
    let m = await tool('youtube_videos', { playlist: PL });
    assert.match(m.content[0].text, /"IA aplicada" \(2 videos, tag playlist-plabcdefghijkl\)/);
    assert.match(m.content[0].text, /ccccccccccc "Un video sin subtítulos" · 1:02:10 · no captions/);
    m = await tool('import_youtube', { url: `https://www.youtube.com/playlist?list=${PL}` });
    assert.match(m.content[0].text, /already in the archive/);
    assert.match(m.content[0].text, /no captions — needs TOOLS\.md › Transcribe/);
    m = await tool('report_spend', { kind: 'image', tool: 'antigravity', what: 'Portada' });
    assert.match(m.content[0].text, /Recorded: image · antigravity · Portada/);
    assert.equal(s.store.listSpend().n, 2);
    // signing out
    assert.equal((await call('POST', '/v1/youtube/logout', {})).body.was, true);
  } finally { await s.close(); }
});
