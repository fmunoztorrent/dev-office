// The desk of the YouTube researcher (the youtube plugin's persona), in the web view: what
// youtube-content-by-playlist did, inside the game. She works every day in the departments the plugin is in (a
// resident: public/sim.js `setResidents`), and a click on her opens this dialog: she is the way in to all of it.
//
//   🔎 Search     a topic: the related videos, to pick from and ask for the same as with a playlist's (no account)
//   🎞 Playlists  yours (hidden ones only when you ask), newest first or oldest; a playlist's videos with
//                 their transcript's state (yes · captions · not checked · no captions), the transcript of
//                 the ones that have it, and the request: the videos you tick, a template of the gallery,
//                 your direction, where its key conclusions go and, for the videos without captions, the
//                 minutes to transcribe, which you accept or not (unticked, and untick it again when it changes)
//   🗂 Gallery    the presets (read-only: duplicate one to start yours) and your templates
//   📰 Articles   the requests (how each one is going) and the articles: their body, their key conclusions
//                 (copy them, incorporate them into the instructions) and a skill made from them
//
// It talks to the office over HTTP (its own routes, /v1/plugins/youtube/api/…, ../server/desk.js; /v1/knowledge/…
// for an article); what changes comes back over WebSocket (the plugin's state) and it redraws. Everything it uses
// of the office comes in its ctx (public/plugins.js): the texts, the helpers, the offices.

// the office's texts and its own (desk.…), and the helpers: set by createDesk
let t = (key) => key, T = (key) => key, netError = (err) => err?.message || String(err), renderMarkdown = (s) => s, silencesOffice = () => false;
const OWN = '/v1/plugins/youtube/api';

const $ = (id) => document.getElementById(id);
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return e;
}
/** Appends what there is: the DOM's own append writes a null or a false as text ("null" under a list). */
const add = (node, ...kids) => node.append(...kids.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
const api = (path, body, method = body === undefined ? 'GET' : 'POST') =>
  fetch(OWN + path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

export const TABS = ['search', 'playlists', 'gallery', 'articles'];
const STATE_ICON = { yes: '✔', likely: '◐', unknown: '?', no: '✖' };
const STORE_KEY = 'ytdesk:'; // what you chose to see, per browser (like the app's localStorage)
const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem(STORE_KEY + k); localStorage.setItem(STORE_KEY + k, v); } catch { return null; } return v; };

/** Videos sorted by date (when they were added to the playlist, else published), with their position to break ties. */
export function byDate(list, dir = 'newest') {
  const at = (v) => Date.parse(v.addedAt || v.publishedAt || '') || 0;
  return [...list].map((v, i) => ({ v, i })).sort((a, b) => (dir === 'oldest' ? at(a.v) - at(b.v) : at(b.v) - at(a.v)) || a.i - b.i).map((x) => x.v);
}

const VIDEOS_PAGE = 12; // how many of a playlist are shown at once

/** The videos whose title has every word you look for (without accents or case). */
export function matchVideos(list, text = '') {
  const plain = (x) => String(x || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words = plain(text).split(/\s+/).filter(Boolean);
  return words.length ? list.filter((v) => { const title = plain(v.title); return words.every((w) => title.includes(w)); }) : list;
}

/** The key conclusions as a Markdown list, ready to paste into another agent's prompt or a skill. */
export function conclusionsMarkdown(article) {
  return (article?.config?.proposals || []).map((p) => `- ${p.text}`).join('\n');
}

/** Her desk's dialog, made once (with the office's dialog classes: it looks like the others). */
function makeDialog() {
  if ($('ytdesk')) return $('ytdesk');
  const d = el('dialog', { id: 'ytdesk', 'data-app': 'e2e', class: 'brief floors-dlg archive-dlg yt-dlg', 'aria-labelledby': 'yt-title' },
    el('div', { class: 'ar-card' },
      el('header', { class: 'brief-head' }, el('span', { class: 'pin', 'aria-hidden': 'true' }), el('h2', { id: 'yt-title' }, '🎬 YouTube'), el('button', { type: 'button', class: 'brief-x', id: 'yt-close', 'aria-label': t('settings.close') }, '✕')),
      el('nav', { id: 'yt-tabs', class: 'tabs ar-tabs', role: 'tablist' }),
      el('section', { id: 'yt-body', class: 'yt-body' }),
      el('footer', { class: 'brief-foot' },
        el('p', { id: 'yt-msg', class: 'b-problem muted', role: 'status', 'aria-live': 'polite' }),
        el('button', { type: 'button', class: 'btn ghost', id: 'yt-done' }, T('desk.ui.close')))));
  document.body.append(d);
  return d;
}

/**
 * @param ctx  what the office lends the plugin's browser part (public/plugins.js): t (its texts), tr (the office's),
 *             lib (netError, renderMarkdown, silencesOffice), offices() (where an article's key conclusions can go),
 *             persona() (her name goes on her desk's title), hhmm(ts) (a date and time, in the office's zone)
 */
export function createDesk(ctx) {
  ({ netError, renderMarkdown, silencesOffice } = ctx.lib);
  t = ctx.tr; T = ctx.t;
  const getOffices = () => ctx.offices();
  const getExpert = () => ctx.persona();
  const hhmm = (ts) => ctx.hhmm(ts);
  const dialog = makeDialog();
  const U = (k, v) => T(`desk.ui.${k}`, v);
  const st = { tab: null, topic: '', found: null, playlist: null, article: null, desk: null, editing: null, writings: [], writeData: new Map(), writeTimer: null };
  const say = (text, good = false) => { $('yt-msg').textContent = text || ''; $('yt-msg').classList.toggle('ok', good); };
  $('yt-close').onclick = () => dialog.close();
  $('yt-done').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { clearInterval(st.writeTimer); st.writeTimer = null; });

  /** Opens her desk: { tab } one of TABS (the one you were on, by default); `office`: the floor she was clicked on. */
  async function open({ tab, office } = {}) {
    if (office !== undefined) st.office = office || null;
    if (TABS.includes(tab)) { st.tab = tab; st.playlist = null; st.article = null; }
    say('');
    // the first time, the tab you put first
    st.tab ||= (ctx.screen?.blocks() || []).find((b) => b.state !== 'hidden' && TABS.includes(b.id))?.id || 'search';
    const name = getExpert()?.look?.name;
    $('yt-title').textContent = name ? U('titleOf', { name }) : U('title');
    if (!dialog.open) dialog.showModal();
    await render();
    if (st.writings.length) watchWriting();
  }

  function tabs() {
    const nav = $('yt-tabs');
    nav.innerHTML = '';
    for (const id of TABS) {
      nav.append(el('button', { type: 'button', role: 'tab', 'data-block': id, 'aria-selected': String(st.tab === id), onclick: () => { st.tab = id; st.playlist = null; st.article = null; st.editing = null; say(''); render(); } }, U(`tabs.${id}`)));
    }
    ctx.screen?.dress(dialog);
  }

  async function render() {
    tabs();
    st.desk = await api(`/desk${st.office ? `?office=${encodeURIComponent(st.office)}` : ''}`);
    const box = $('yt-body');
    box.innerHTML = '';
    add(box, department());
    if (st.writings.length && !(st.tab === 'articles' && st.article)) { paintWritings(); add(box, writingBox); }
    if (st.tab === 'search') await search(box);
    else if (st.tab === 'playlists') await (st.playlist ? playlist(box) : playlists(box));
    else if (st.tab === 'gallery') await gallery(box);
    else await (st.article ? article(box) : articles(box));
  }

  // ---------------------------------------------------------------- who writes (her agent)

  // she needs no department: you pick one of the agent CLIs installed here (it works in a folder of her own,
  // made by the office) and, to get the best prose, the model and reasoning effort it should use
  function department() {
    const d = st.desk?.department || {};
    const cfg = d.config || {};
    const current = d.agent || null;
    const wrap = el('div', { class: 'yt-dept yt-agent' });
    if (current) {
      const model = cfg.model || current.model || '';
      const effort = cfg.effort || current.effort || '';
      const bits = [model ? `${U('model')}: ${model}` : '', effort ? `${U('effort')}: ${effort}` : ''].filter(Boolean);
      add(wrap, el('p', { class: 'fl-dim yt-dept-line' },
        `🎬 ${U('dept', { name: current.name, harness: current.harness })}${bits.length ? ` · ${bits.join(' · ')}` : ''} `,
        el('a', { href: '#settings/plugins/youtube', onclick: () => dialog.close() }, U('configureLink'))));
      const warned = ctx.warning?.(current.harness);
      if (warned) add(wrap, el('p', { class: 'agent-warning' }, `⚠ ${warned}`));
      return wrap;
    }
    add(wrap, el('p', { class: 'b-problem' }, U('noDept')));
    const pick = el('select', { 'aria-label': U('pickAgent') }, el('option', { value: '' }, U('loadingAgents')));
    const model = el('select', { 'aria-label': U('model') }, el('option', { value: '' }, U('ownModel')));
    const effort = el('select', { 'aria-label': U('effort') }, el('option', { value: '' }, U('effortOwn')),
      ['low', 'medium', 'high', 'xhigh', 'max'].map((x) => el('option', { value: x }, x)));
    effort.value = cfg.effort || '';
    const go = el('button', { type: 'button', class: 'btn', disabled: true }, U('useAgent'));
    let launchers = [];
    const fillModels = (keep) => {
      const me = launchers.find((x) => x.id === pick.value);
      const list = me?.models || [];
      const opts = [el('option', { value: '' }, U('ownModel')), ...list.map((x) => el('option', { value: x.id }, x.id))];
      if (keep && !list.some((x) => x.id === keep)) opts.push(el('option', { value: keep }, keep));
      model.replaceChildren(...opts);
      model.value = keep || '';
    };
    fetch('/v1/launchers').then((r) => r.json()).then((out) => {
      launchers = (out.launchers || []).filter((x) => x.available && x.id !== 'antigravity');
      pick.replaceChildren(...(launchers.length ? launchers.map((x) => el('option', { value: x.id }, x.name || x.id)) : [el('option', { value: '' }, U('noAgents'))]));
      if (current?.harness && launchers.some((x) => x.id === current.harness)) pick.value = current.harness;
      fillModels(cfg.model || current?.model || '');
      go.disabled = !launchers.length || !pick.value;
    }).catch(() => {});
    pick.onchange = () => fillModels('');
    go.onclick = async () => {
      if (!pick.value) return;
      go.disabled = true;
      const out = await fetch('/v1/plugins/youtube', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: `cli:${pick.value}` }) }).then((r) => r.json()).catch((e) => ({ ok: false, error: e.message }));
      if (!out.ok) { go.disabled = false; say(out.error || '?'); return; }
      const saved = await api('/agent', { model: model.value, effort: effort.value }, 'PUT');
      go.disabled = false;
      if (!saved.ok) { say(saved.error || '?'); return; }
      say(current ? U('agentSaved') : U('agentSet', { agent: pick.selectedOptions[0]?.textContent || pick.value }), true);
      render();
    };
    const row = (label, input) => el('label', { class: 'b-field yt-agent-field' }, el('span', {}, label), input);
    add(wrap, el('div', { class: 'ar-row yt-agent-row' }, row(U('pickAgent'), pick), row(U('model'), model), row(U('effort'), effort), go));
    return wrap;
  }

  // ---------------------------------------------------------------- ✍ the article being written

  // Cards kept across redraws: a loader per request while her agent writes, then each article (and, for
  // social media, its image proposal), or what went wrong. They are followed every few seconds while the
  // desk is open (a task's end does not reach the desk by WebSocket).
  const writingBox = el('section', { class: 'yt-writings', role: 'status', 'aria-live': 'polite' });

  function startWriting(requests) {
    for (const request of requests) {
      if (st.writings.some((x) => x.id === request.id)) continue;
      st.writings.push({ id: request.id, line: `${request.template ? `${request.template.name} · ` : ''}${U('reqLine', { n: request.videos.length, playlist: request.playlist.title })}` });
      st.writeData.set(request.id, { r: { status: 'working' }, a: null });
    }
    paintWritings();
    watchWriting();
  }

  function watchWriting() {
    clearInterval(st.writeTimer);
    const tick = async () => {
      if (!st.writings.length || !dialog.open) { clearInterval(st.writeTimer); st.writeTimer = null; return; }
      const out = await api('/articles');
      if (!out.ok || !st.writings.length) return;
      let working = 0;
      for (const w of st.writings) {
        const r = out.requests.find((x) => x.id === w.id);
        const a = r?.article ? out.articles.find((x) => x.id === r.article.id) : null;
        st.writeData.set(w.id, { r: r || { status: 'unknown' }, a });
        if (r && r.status === 'working') working++;
      }
      paintWritings();
      if (!working) { clearInterval(st.writeTimer); st.writeTimer = null; }
    };
    st.writeTimer = setInterval(tick, 4000);
    tick();
  }

  function dropWriting(id) {
    st.writings = st.writings.filter((x) => x.id !== id);
    st.writeData.delete(id);
    paintWritings();
    if (!st.writings.length) { clearInterval(st.writeTimer); st.writeTimer = null; writingBox.remove(); }
  }

  async function retryRequest(id) {
    const res = await api(`/articles/${encodeURIComponent(id)}/retry`, { office: st.desk?.department?.office?.id || undefined }, 'POST');
    if (!res.ok) { say(res.error || '?'); return null; }
    return res;
  }

  async function discardRequest(id) {
    const res = await api(`/articles/${encodeURIComponent(id)}`, undefined, 'DELETE');
    if (!res.ok) { say(res.error || '?'); return false; }
    return true;
  }

  function paintWritings() {
    const name = getExpert()?.look?.name || st.desk?.department?.office?.name || '';
    writingBox.innerHTML = '';
    for (const w of st.writings) {
      const { r, a } = st.writeData.get(w.id) || { r: { status: 'working' }, a: null };
      const card = el('section', { class: `yt-writing ${r.status || 'working'}` });
      const close = el('button', { type: 'button', class: 'yt-x', 'aria-label': t('settings.close') || '✕', onclick: () => dropWriting(w.id) }, '✕');
      if (r.status === 'working' || !r.status) {
        add(card, el('div', { class: 'yt-loader', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
          el('div', {}, el('b', {}, U('writing', { name })), el('p', { class: 'fl-dim' }, w.line || ''), el('p', { class: 'fl-dim' }, U('writingHint'))));
      } else if (r.status === 'done' && r.article) {
        add(card, el('div', { class: 'yt-grow' },
          el('b', {}, U('writingDone', { title: r.article.title })),
          el('div', { class: 'ar-row' }, el('button', { type: 'button', class: 'btn', onclick: () => { st.tab = 'articles'; st.article = r.article.id; st.writings = []; st.writeData.clear(); clearInterval(st.writeTimer); st.writeTimer = null; render(); } }, U('openArticle'))),
          nextBox(r.article.id)), close);
      } else {
        const retry = el('button', { type: 'button', class: 'yt-x', title: U('retry'), 'aria-label': U('retry'), onclick: async () => {
          retry.disabled = true;
          const res = await retryRequest(w.id);
          retry.disabled = false;
          if (!res) return;
          dropWriting(w.id);
          startWriting(res.requests || [res.request]);
          $('yt-body').querySelector('.yt-dept')?.after(writingBox);
        } }, '↻');
        const discard = el('button', { type: 'button', class: 'yt-x', title: U('discard'), 'aria-label': U('discard'), onclick: async () => {
          if (!(await discardRequest(w.id))) return;
          dropWriting(w.id);
        } }, '✕');
        add(card, el('p', { class: 'b-problem yt-grow' }, r.status === 'answered' ? U('writingAnswered') : U('writingFailed', { error: r.error || U(`status.${r.status}`) })),
          el('div', { class: 'yt-acts' }, retry, discard));
      }
      writingBox.append(card);
    }
  }

  /**
   * Who goes on from an article (server/works.js): the actions of the plugins that are on that take one — a post
   * for social media by the community manager, its images by the graphic designer… Nothing when none is on.
   * When done image works from this article exist, the social-media step uses the image as its source so the
   * post agent gets both the image files and the article text.
   */
  function nextBox(id, imageWorks = []) {
    const box = el('div', { class: 'yt-next' });
    if (imageWorks.length) {
      // social-media posts go from the image (which already knows its article); other steps go from the article
      const doneImage = imageWorks[0];
      ctx.lib.nextSteps(box, {
        kind: 'image', source: { work: doneImage.id },
        filterKinds: ['post'],
        onSent: (out, step) => say(t('works.ui.sent', { name: step.name || '', title: out.work?.title || '' }), true),
      });
      ctx.lib.nextSteps(box, {
        kind: 'article', source: { knowledge: id },
        filterKinds: ['image'],
        onSent: (out, step) => say(t('works.ui.sent', { name: step.name || '', title: out.work?.title || '' }), true),
      });
    } else {
      ctx.lib.nextSteps(box, { kind: 'article', source: { knowledge: id }, onSent: (out, step) => say(t('works.ui.sent', { name: step.name || '', title: out.work?.title || '' }), true) });
    }
    return box;
  }

  // ---------------------------------------------------------------- 🎞 playlists

  /**
   * Not signed in: the sign-in right here, always (Google's page in its own tab; this waits for the account
   * and redraws). Without the OAuth app yet, the button waits for it, and its JSON's path is given right here
   * too (the same pref as ⚙ › YouTube: the secret stays in that file).
   */
  function signIn(status) {
    const go = el('a', { class: `btn${status.configured ? '' : ' disabled'}`, href: `${OWN}/login`, target: '_blank', rel: 'noopener', 'aria-disabled': String(!status.configured) }, U('login'));
    go.onclick = (e) => {
      if (!status.configured) { e.preventDefault(); file?.focus(); return; }
      say(U('waiting'), true);
      clearInterval(st.loginTimer);
      let n = 0;
      st.loginTimer = setInterval(async () => {
        const now = await api('');
        if (now.connected) { clearInterval(st.loginTimer); say(U('connectedNow', { channel: now.channel?.title || '—' }), true); if (dialog.open && st.tab === 'playlists') render(); }
        else if (++n > 90 || !dialog.open) { clearInterval(st.loginTimer); if (dialog.open) say(U('loginTimeout')); }
      }, 2000);
    };
    const box = el('div', { class: 'yt-signin' }, el('p', {}, U('notConnected')));
    let file = null;
    if (!status.configured) {
      file = el('input', { type: 'text', value: status.clientFile || '', placeholder: '~/Downloads/client_secret_….json', spellcheck: 'false' });
      const save = el('button', { type: 'button', class: 'btn ghost' }, U('saveClient'));
      save.onclick = async () => {
        save.disabled = true;
        const out = await api('/settings', { clientFile: file.value.trim() }, 'PUT');
        save.disabled = false;
        if (!out.ok) { say(out.error || '?'); return; }
        const now = await api('');
        if (!now.configured) { say(U('clientBad')); return; }
        say('');
        render(); // the button works now
      };
      add(box, [
        el('p', { class: 'fl-dim' }, U('needClient'), ' ', el('a', { href: '#settings/plugins', onclick: () => dialog.close() }, U('howTo'))),
        status.clientFile && status.clientFileOk === false ? el('p', { class: 'b-problem' }, U('clientBad')) : null,
        el('div', { class: 'yt-client' }, el('label', { class: 'note' }, el('span', {}, U('clientFile')), file), save),
      ].filter(Boolean));
    }
    add(box, el('div', { class: 'ar-row yt-go' }, go));
    return box;
  }

  async function playlists(box) {
    const status = await api('');
    // not being able to ask is not being signed out
    if (!status.ok) { say(status.error || '?'); return; }
    if (!status.connected) { add(box, signIn(status)); return; }
    const showHidden = remember('showHidden') === '1';
    const out = await api(`/playlists${showHidden ? '?hidden=1' : ''}`);
    const hidden = el('input', { type: 'checkbox', checked: showHidden, onchange: (e) => { remember('showHidden', e.target.checked ? '1' : '0'); render(); } });
    add(box, el('div', { class: 'ar-row yt-tools' },
      el('label', { class: 'yt-check' }, hidden, U('showHidden')),
      el('button', { type: 'button', class: 'btn ghost', onclick: () => render() }, U('refresh'))));
    if (!out.ok) { say(out.error || '?'); return; }
    if (!out.playlists.length) { add(box, el('p', { class: 'fl-dim' }, U('none'))); return; }
    add(box, el('ul', { class: 'yt-list' }, out.playlists.map((p) => el('li', { class: p.hidden ? 'yt-hidden' : '' },
      el('button', { type: 'button', class: 'yt-open', onclick: () => { st.playlist = p.id; render(); } }, el('b', {}, p.title), ' ', el('span', { class: 'fl-dim' }, U('videosN', { n: p.count ?? '?' })), p.hidden ? el('span', { class: 's-tag' }, U('hiddenTag')) : null),
      el('button', { type: 'button', class: 'btn ghost', onclick: async () => { await api(`/playlists/${encodeURIComponent(p.id)}/hidden`, { hidden: !p.hidden }, 'PUT'); render(); } }, p.hidden ? U('unhide') : U('hide'))))));
  }

  async function playlist(box) {
    const out = await api(`/videos?playlist=${encodeURIComponent(st.playlist)}`);
    const top = el('div', { class: 'ar-row yt-tools' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.playlist = null; render(); } }, U('back')));
    add(box, top);
    if (!out.ok) { say(out.error || '?'); return; }
    top.append(el('h3', {}, el('a', { href: out.playlist.url, target: '_blank', rel: 'noopener' }, out.playlist.title)));
    await picker(box, out, { playlist: out.playlist.url });
  }

  // ---------------------------------------------------------------- 🔎 videos about a topic

  /**
   * You write a topic and pick among what your playlists have about it. All of YouTube is another button, after having
   * looked in yours: only you press it. What was found stays while you look at the other tabs.
   */
  async function search(box) {
    const topic = el('input', { type: 'search', maxlength: '120', value: st.topic, placeholder: U('topicPh'), 'aria-label': U('topic'), enterkeyhint: 'search' });
    const go = el('button', { type: 'submit', class: 'btn' }, U('search'));
    const form = el('form', { class: 'yt-find yt-topic' }, topic, go);
    const hint = el('p', { class: 'fl-dim', role: 'status' });
    const found = el('div', { class: 'yt-found' });
    add(box, form, hint, found);
    topic.oninput = () => { st.topic = topic.value; };
    /** The other place to look for the same topic. */
    const other = (words, where) => el('button', { type: 'button', class: 'btn ghost yt-where', onclick: () => look(words, where) }, U(where === 'youtube' ? 'searchAll' : 'searchMine'));
    const show = async () => {
      found.innerHTML = '';
      hint.hidden = !!st.found?.videos.length;
      if (!st.found) { hint.textContent = U('searchHint'); return; }
      const out = st.found, words = out.playlist.topic, all = out.where === 'youtube';
      const skipped = out.skipped ? el('p', { class: 'fl-dim' }, U('searchSkipped', { names: out.skipped.join(', ') })) : null;
      if (!out.videos.length) {
        hint.textContent = U(all ? 'searchNone' : 'searchNoneMine', { topic: words });
        add(found, skipped, other(words, all ? 'mine' : 'youtube'));
        return;
      }
      const from = el('div', { class: 'ar-row yt-tools yt-from' }, el('b', {}, U(all ? 'fromAll' : 'fromMine')), other(words, all ? 'mine' : 'youtube'));
      add(found, from, skipped);
      await picker(found, out, { topic: words }, [form, from, skipped].filter(Boolean));
    };
    async function look(words, where) {
      say('');
      const buttons = [go, ...found.querySelectorAll('.yt-where')];
      for (const b of buttons) b.disabled = true;
      go.textContent = U('searching');
      const out = await api(`/search?q=${encodeURIComponent(words)}${where === 'youtube' ? '&where=youtube' : ''}`);
      for (const b of buttons) b.disabled = false;
      go.textContent = U('search');
      if (!form.isConnected) { if (out.ok) st.found = out; return; }
      // your playlists need your account: signing in, or all of YouTube if that is what you want
      if (out.code === 'signIn' || out.code === 'reauth') {
        const status = await api('');
        st.found = null;
        hint.hidden = true;
        found.innerHTML = '';
        add(found, status.ok ? signIn(status) : null, other(words, 'youtube'));
        return;
      }
      if (!out.ok) { say(out.error || '?'); return; } // what was found before stays
      st.found = out;
      await show();
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      const words = topic.value.trim();
      if (words) look(words, 'mine'); else topic.focus();
    };
    await show();
    if (!st.found && !matchMedia('(pointer: coarse)').matches) topic.focus();
  }

  // ---------------------------------------------------------------- picking videos, and what to make with them

  /**
   * The videos to pick from and the request. `source`: what goes with it ({ playlist } or { topic }: those come in
   * order of relevance and are few, so they need no sorting nor filter). `aside`: what is put away while you ask.
   */
  async function picker(box, out, source, aside = []) {
    const ranked = !!source.topic;
    const sort = remember('sort') || 'newest';
    const videos = ranked ? out.videos : byDate(out.videos, sort);
    const count = (s) => videos.filter((v) => v.state === s).length;
    const order = el('select', { 'aria-label': U('newest'), onchange: (e) => { remember('sort', e.target.value); render(); } }, ['newest', 'oldest'].map((k) => el('option', { value: k, selected: k === sort }, U(k))));
    const find = el('input', { type: 'search', placeholder: U('findVideo'), 'aria-label': U('findVideo') });
    // the selection: nothing ticked at first, and kept while you search
    const checks = new Map();
    const reader = el('div', { class: 'yt-reader', hidden: true });
    const all = el('input', { type: 'checkbox', checked: false });
    const cards = videos.map((v) => {
      const c = el('input', { type: 'checkbox', checked: false, 'aria-label': v.title, onchange: () => update() });
      checks.set(v.id, c);
      const badge = el('span', { class: `yt-state ${v.state}`, title: U(`stateHint.${v.state}`) }, `${STATE_ICON[v.state]} ${U(`states.${v.state}`)}`);
      // a transcript that is there can be read (it never fetches anything: reading must not cost)
      const state = v.state === 'yes' ? el('button', { type: 'button', class: 'yt-state-btn', onclick: (e) => { e.preventDefault(); transcript(v, reader); } }, badge) : ranked && v.state === 'unknown' ? null : badge; // (of what was found nobody knows yet: saying it on every one is noise)
      // touching a video ticks it for the article (never leaves for YouTube)
      return el('li', {}, el('label', { class: 'yt-video' }, c, el('span', { class: 'yt-video-text' }, el('b', {}, v.title),
        el('span', { class: 'fl-dim' }, [v.channel && ranked ? v.channel : '', v.playlists ? U('inPlaylist', { names: v.playlists.join(', ') }) : '', v.ago || (v.addedAt || v.publishedAt || '').slice(0, 10), v.duration || ''].filter(Boolean).join(' · '), ' ', state))));
    });
    // a few at a time: the rest on demand, or by searching
    let shown = ranked ? videos.length : VIDEOS_PAGE;
    const more = el('button', { type: 'button', class: 'btn ghost yt-more', onclick: () => { shown += VIDEOS_PAGE; filter(); } });
    const nothing = el('p', { class: 'fl-dim', hidden: true }, U('noMatch'));
    const matching = () => matchVideos(videos, find.value);
    function filter() {
      const list = matching(), on = new Set(list.slice(0, shown).map((v) => v.id));
      videos.forEach((v, n) => { cards[n].hidden = !on.has(v.id); });
      more.hidden = list.length <= shown;
      more.textContent = U('moreVideos', { n: list.length - shown });
      nothing.hidden = list.length > 0;
      update();
    }
    find.oninput = () => { shown = VIDEOS_PAGE; filter(); };
    all.onchange = () => { for (const v of matching()) checks.get(v.id).checked = all.checked; update(); };
    const picking = el('div', { class: 'yt-step' },
      ranked ? null : el('div', { class: 'yt-find' }, find, order),
      el('div', { class: 'ar-row yt-tools' }, el('label', { class: 'yt-check yt-all' }, all, U('all')),
        ranked ? null : el('span', { class: 'fl-dim yt-summary' }, U('summary', { yes: count('yes'), likely: count('likely'), unknown: count('unknown'), no: count('no') }))),
      reader, el('ul', { class: 'yt-videos' }, cards), nothing, more);
    add(box, picking);

    // the request: a template, your direction, where its conclusions go, and the transcription quote
    const lib = await api('/templates');
    const tpl = el('select', { 'aria-label': U('template') }, el('option', { value: '' }, U('noTemplate')),
      el('optgroup', { label: U('presetsGroup') }, (lib.presets || []).map((x) => el('option', { value: x.id }, x.name))),
      (lib.custom || []).length ? el('optgroup', { label: U('customGroup') }, lib.custom.map((x) => el('option', { value: x.id }, x.name))) : null);
    const tplHint = el('p', { class: 'fl-dim yt-hint' });
    const offices = getOffices();
    const target = el('select', { 'aria-label': U('target') },
      el('option', { value: 'company' }, U('targets.company')), el('option', { value: 'skill' }, U('targets.skill')),
      offices.map((o) => el('option', { value: o.id }, U('targets.office', { name: o.name }))),
      el('option', { value: 'none' }, U('targets.none')));
    const prompt = el('textarea', { rows: '2', maxlength: '2000', placeholder: U('promptPh') });
    const mode = el('select', { 'aria-label': U('mode') }, el('option', { value: 'all' }, U('modeAll', { n: 1 })), el('option', { value: 'each' }, U('modeEach', { n: 1 })));
    const quoteBox = el('div', { class: 'yt-quote', hidden: true });
    const accept = el('input', { type: 'checkbox' });
    const go = el('button', { type: 'button', class: 'btn' });
    const row = (label, input) => el('label', { class: 'b-field' }, el('span', {}, label), input);
    const modeRow = row(U('mode'), mode);
    let lastQuote = '';
    const chosenN = el('span', { class: 'yt-chosen', 'aria-live': 'polite' });
    const clear = el('button', { type: 'button', class: 'btn ghost', title: U('clearChosen'), 'aria-label': U('clearChosen'), onclick: () => { for (const c of checks.values()) c.checked = false; update(); } }, '✕');
    const next = el('button', { type: 'button', class: 'btn', onclick: () => step(true) }, U('askArticle'));
    const back = el('button', { type: 'button', class: 'btn ghost', onclick: () => step(false) }, U('backVideos'));
    let writing = false;
    function step(on) {
      writing = on;
      for (const x of aside) x.hidden = on;
      picking.hidden = clear.hidden = next.hidden = chosenN.hidden = on;
      asking.hidden = back.hidden = go.hidden = !on;
      if (on) $('yt-body').scrollTop = 0;
    }
    const chosen = () => videos.filter((v) => checks.get(v.id)?.checked);
    function update() {
      const sel = chosen();
      const here = matching(), ticked = here.filter((v) => checks.get(v.id).checked).length;
      all.checked = here.length > 0 && ticked === here.length;
      all.indeterminate = ticked > 0 && ticked < here.length;
      if (!sel.length && writing) step(false);
      chosenN.textContent = sel.length ? U('chosen', { n: sel.length }) : U('chooseHint');
      next.disabled = clear.disabled = !sel.length;
      mode.options[0].textContent = U('modeAll', { n: sel.length });
      mode.options[1].textContent = U('modeEach', { n: sel.length });
      modeRow.hidden = sel.length < 2;
      go.textContent = U('generate', { n: sel.length });
      go.disabled = !sel.length || !st.desk?.department?.agent;
      // the quote: the videos known to have no captions; any change to it unticks the consent
      const no = sel.filter((v) => v.state === 'no');
      const min = Math.ceil(no.reduce((s, v) => s + (v.seconds || 0), 0) / 60);
      const key = `${no.length}:${min}`;
      if (key !== lastQuote) { accept.checked = false; lastQuote = key; }
      quoteBox.hidden = !no.length;
      quoteBox.innerHTML = '';
      if (no.length) {
        const tool = out.quote?.tool;
        add(quoteBox, 
          el('p', {}, tool ? U('quote', { n: no.length, min, tool: tool.name }) : U('quoteNoTool')),
          tool?.paid && tool.cost ? el('p', { class: 'yt-cost' }, U('quoteCost', { cost: tool.cost })) : null,
          el('label', { class: 'yt-check' }, accept, U('accept')));
      }
    }
    tpl.onchange = () => {
      const x = [...(lib.presets || []), ...(lib.custom || [])].find((y) => y.id === tpl.value);
      tplHint.textContent = x?.description || '';
      // a template made for the company says where its conclusions go
      if (x?.target === 'company' || x?.target === 'skill') target.value = x.target;
      else if (x?.target === 'office' && target.value === 'company' && offices[0]) target.value = offices[0].id;
    };
    go.onclick = async () => {
      const sel = chosen();
      if (!sel.length) { say(U('pick')); return; }
      go.disabled = true;
      go.classList.add('busy');
      go.textContent = U('sending');
      const res = await api('/articles', { office: st.desk?.department?.office?.id || undefined, ...source, videos: sel.map((v) => v.id), template: tpl.value || undefined, prompt: prompt.value.trim() || undefined, for: target.value, transcribe: accept.checked, ...(sel.length > 1 && mode.value === 'each' ? { perVideo: true } : {}) });
      go.classList.remove('busy');
      update();
      if (!res.ok) { say(res.error || '?'); if (res.quote) update(); return; }
      say(U('asked', { name: st.desk?.department?.agent?.name || '' }), true);
      prompt.value = '';
      for (const c of checks.values()) c.checked = false;
      update();
      step(false);
      startWriting(res.requests || [res.request]);
      $('yt-body').querySelector('.yt-dept')?.after(writingBox);
      writingBox.scrollIntoView({ block: 'nearest' });
    };
    const asking = el('div', { class: 'ar-form yt-ask', hidden: true }, row(U('template'), tpl), tplHint, row(U('target'), target), modeRow,
      el('label', { class: 'note' }, el('span', {}, U('prompt')), prompt), quoteBox);
    // what you can do, always at hand under the list: first which videos, then how the article goes
    const bar = el('div', { class: 'yt-bar' }, chosenN, clear, back, next, go);
    add(box, asking, bar);
    step(false);
    filter();
  }

  async function transcript(v, reader) {
    const out = await api(`/v1/knowledge/${encodeURIComponent(v.entry)}`);
    reader.hidden = false;
    reader.innerHTML = '';
    add(reader, el('div', { class: 'ar-row' }, el('b', {}, `${U('transcript')}: ${v.title}`), el('button', { type: 'button', class: 'btn ghost', onclick: () => { reader.hidden = true; } }, '✕')),
      out.ok ? el('pre', { class: 'yt-transcript' }, out.entry.body) : el('p', { class: 'b-problem' }, out.error || '?'));
    reader.scrollIntoView({ block: 'nearest' });
  }

  // ---------------------------------------------------------------- 🗂 the gallery

  async function gallery(box) {
    const lib = await api('/templates');
    const card = (x, preset) => el('li', { class: `yt-tpl${preset ? ' preset' : ''}` },
      el('b', {}, x.name), x.description ? el('p', { class: 'fl-dim' }, x.description) : null,
      el('details', {}, el('summary', {}, U('body')), el('p', { class: 'yt-tpl-body' }, x.body)),
      el('div', { class: 'ar-row' },
        el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.editing = { name: U('copyOf', { name: x.name }), description: x.description || '', body: x.body }; render(); } }, U('duplicate')),
        preset ? null : el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.editing = { ...x }; render(); } }, U('edit')),
        preset ? null : el('button', { type: 'button', class: 'btn ghost', onclick: async () => {
          if (!confirm(U('removeAsk', { name: x.name }))) return;
          const out = await api(`/templates/${encodeURIComponent(x.id)}`, undefined, 'DELETE');
          say(out.ok ? U('removed') : out.error || '?', !!out.ok);
          render();
        } }, U('remove'))));
    if (st.editing) add(box, editor());
    else add(box, el('div', { class: 'ar-row yt-tools' }, el('button', { type: 'button', class: 'btn', onclick: () => { st.editing = { name: '', description: '', body: '' }; render(); } }, U('newTpl'))));
    add(box, 
      el('h3', {}, U('custom')),
      (lib.custom || []).length ? el('ul', { class: 'yt-tpls' }, lib.custom.map((x) => card(x, false))) : el('p', { class: 'fl-dim' }, U('noCustom')),
      el('h3', {}, U('presets')),
      el('ul', { class: 'yt-tpls' }, (lib.presets || []).map((x) => card(x, true))),
    );
  }

  function editor() {
    const x = st.editing;
    const name = el('input', { type: 'text', maxlength: '80', value: x.name });
    const description = el('input', { type: 'text', maxlength: '200', value: x.description || '' });
    const body = el('textarea', { rows: '6', maxlength: '4000', value: x.body });
    const save = el('button', { type: 'button', class: 'btn' }, U('save'));
    save.onclick = async () => {
      const data = { name: name.value, description: description.value, body: body.value };
      const out = x.id ? await api(`/templates/${encodeURIComponent(x.id)}`, data, 'PUT') : await api('/templates', data);
      if (!out.ok) { say(out.error || '?'); return; }
      st.editing = null;
      say(U('saved'), true);
      render();
    };
    const row = (label, input) => el('label', { class: 'b-field' }, el('span', {}, label), input);
    setTimeout(() => name.focus(), 0);
    return el('div', { class: 'ar-form yt-editor' }, row(U('name'), name), row(U('description'), description), el('label', { class: 'note' }, el('span', {}, U('body')), body),
      el('div', { class: 'ar-row' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.editing = null; render(); } }, U('cancel')), save));
  }

  // ---------------------------------------------------------------- 📰 the articles

  async function articles(box) {
    const out = await api('/articles');
    if (!out.ok) { say(out.error || '?'); return; }
    add(box, el('h3', {}, U('requests')));
    add(box, out.requests.length
      ? el('ul', { class: 'yt-list' }, out.requests.slice(0, 12).map((r) => {
        const failed = ['failed', 'cancelled', 'answered', 'unknown'].includes(r.status);
        const retry = failed ? el('button', { type: 'button', class: 'btn ghost yt-icon', title: U('retry'), 'aria-label': U('retry'), onclick: async () => {
          retry.disabled = true;
          const res = await retryRequest(r.id);
          retry.disabled = false;
          if (!res) return;
          startWriting(res.requests || [res.request]);
          render();
        } }, '↻') : null;
        const discard = failed ? el('button', { type: 'button', class: 'btn ghost yt-icon', title: U('discard'), 'aria-label': U('discard'), onclick: async () => {
          if (await discardRequest(r.id)) render();
        } }, '✕') : null;
        return el('li', { class: `yt-req ${r.status}` },
          el('span', {}, `${r.template ? `${r.template.name} · ` : ''}${U('reqLine', { n: r.videos.length, playlist: r.playlist.title })}`),
          el('span', { class: 'fl-dim' }, hhmm(r.at)),
          r.article ? el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.article = r.article.id; render(); } }, `📰 ${U('status.done')}`) : el('span', { class: `yt-status ${r.status}`, title: r.error || '' }, r.status === 'working' ? el('span', { class: 'yt-loader small', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')) : null, U(`status.${r.status}`)),
          retry && discard ? el('span', { class: 'yt-req-acts' }, retry, discard) : null);
      }))
      : el('p', { class: 'fl-dim' }, U('noRequests')));
    add(box, el('h3', {}, U('list')));
    add(box, out.articles.length
      ? el('ul', { class: 'yt-list' }, out.articles.map((a) => el('li', {},
        el('button', { type: 'button', class: 'yt-open', onclick: () => { st.article = a.id; render(); } }, el('b', {}, a.title), a.excerpt ? el('span', { class: 'fl-dim' }, ` — ${a.excerpt}`) : null),
        el('span', { class: 'fl-dim' }, hhmm(a.createdAt)))))
      : el('p', { class: 'fl-dim' }, U('noArticles')));
  }

  async function article(box) {
    const [out, imagesOut] = await Promise.all([
      api(`/v1/knowledge/${encodeURIComponent(st.article)}`),
      api(`/v1/works?sourceKnowledge=${encodeURIComponent(st.article)}&status=done&limit=20`),
    ]);
    add(box, el('div', { class: 'ar-row yt-tools' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.article = null; render(); } }, U('backList'))));
    if (!out.ok) { say(out.error || '?'); return; }
    const e = out.entry;
    // only the most recent image work (the "cover"): one at a time keeps the article view clean
    const allImageWorks = (imagesOut.ok ? imagesOut.works : []).filter((w) => w.kind === 'image' && w.files?.some((f) => f.image));
    const imageWorks = allImageWorks.slice(0, 1);
    const proposals = e.config?.proposals || [];
    // a conclusion that would stop the office from seeing the work is never incorporated (public/purpose.js)
    const off = proposals.map((p) => silencesOffice(p.text));
    const ticks = proposals.map((p, i) => el('input', { type: 'checkbox', checked: !off[i], disabled: !!p.applied || off[i] }));
    const done = el('p', { class: 'yt-done', role: 'status', 'aria-live': 'polite' });
    if (st.incorporated?.id === e.id) { done.textContent = st.incorporated.text; done.classList.toggle('bad', !st.incorporated.good); }
    const copy = el('button', { type: 'button', class: 'btn ghost' }, U('copy'));
    copy.onclick = async () => { try { await navigator.clipboard.writeText(conclusionsMarkdown(e)); say(U('copied'), true); } catch (err) { say(String(err?.message || err)); } };
    const inc = el('button', { type: 'button', class: 'btn', disabled: !proposals.some((p) => !p.applied) }, U('incorporate'));
    inc.onclick = async () => {
      const only = ticks.map((c, i) => (c.checked && !c.disabled ? i : null)).filter((i) => i !== null);
      if (!only.length) return;
      inc.disabled = true;
      const r = await api(`/v1/knowledge/${encodeURIComponent(e.id)}/incorporate`, { only });
      st.incorporated = { id: e.id, ...incorporatedText(r, proposals) };
      render();
    };
    const skill = el('button', { type: 'button', class: 'btn ghost', disabled: !st.desk?.department?.agent }, U('skill'));
    skill.onclick = async () => { skill.disabled = true; const r = await api(`/articles/${encodeURIComponent(e.id)}/skill`, { office: st.desk?.department?.office?.id || undefined }); say(r.ok ? U('skillAsked') : r.error || '?', !!r.ok); };
    // the article as input for a prompt to any agent the office can launch: the prompt dialog shows it attached
    const usePrompt = el('button', { type: 'button', class: 'btn ghost', onclick: () => ctx.lib.openPrompt?.({
      input: { kind: 'article', id: e.id, title: e.title, body: e.body, excerpt: e.config?.excerpt, icon: '📰', label: U('inputArticle') },
    }) }, U('useAsPrompt'));
    const where = (p) => (p.target === 'company' ? U('targets.company') : p.target === 'office' ? U('targets.office', { name: getOffices().find((o) => o.id === p.ref)?.name || p.ref }) : p.target === 'none' ? U('targets.none') : p.ref);
    const body = el('div', { class: 'md yt-md' });
    body.innerHTML = renderMarkdown(e.body || '');
    add(box, 
      el('h3', {}, e.title),
      e.config?.excerpt ? el('p', { class: 'ar-lead' }, e.config.excerpt) : null,
      e.tags?.length ? el('p', { class: 'fl-dim' }, e.tags.map((x) => `#${x}`).join(' ')) : null,
      proposals.length ? el('section', { class: 'yt-conclusions' },
        el('h4', {}, U('conclusions')),
        el('ul', {}, proposals.map((p, i) => el('li', {}, el('label', {}, ticks[i], ' ', p.text), el('span', { class: 'fl-dim' }, ` · ${where(p)}${p.applied ? ` · ✔ ${U('applied')}` : ''}`), off[i] ? el('span', { class: 'purpose-off', title: t('purpose.refused') }, ` · ⛔ ${t('purpose.short')}`) : null))),
        el('div', { class: 'ar-row' }, copy, skill, usePrompt, inc), done) : el('div', { class: 'ar-row' }, skill, usePrompt),
      imageWorks.length ? el('div', { class: 'yt-images' },
        el('p', { class: 'fl-dim' }, `🎨 ${U('articleImages', { n: allImageWorks.length })}`),
        el('div', { class: 'pw-files' }, imageWorks.flatMap((w) => w.files.filter((f) => f.image).map((f) => el('a', { href: f.url, target: '_blank', rel: 'noopener', class: 'pw-img-wrap' }, el('img', { src: f.url, alt: f.name, loading: 'lazy' })))))) : null,
      nextBox(e.id, imageWorks),
      e.config?.imagePrompt ? el('p', { class: 'fl-dim' }, `🎨 ${U('cover')}: ${e.config.imagePrompt}`) : null,
      body,
    );
  }

  /** What an incorporation did, said where it went: { text, good }. */
  function incorporatedText(r, proposals) {
    if (!r.ok) return { text: r.error || '?', good: false };
    const added = r.results.filter((x) => x.ok && x.action === 'added');
    const bad = r.results.filter((x) => !x.ok);
    const where = [...new Set(added.map((x) => (x.target === 'company' ? U('where.company') : U('where.office', { name: getOffices().find((o) => o.id === x.ref)?.name || x.ref || x.target }))))].join(', ');
    const parts = [];
    if (added.length) parts.push(U('incorporatedTo', { n: added.length, where }));
    else if (!bad.length) parts.push(U('incorporatedThere'));
    if (bad.length) parts.push(U('incorporateFailed', { n: bad.length, why: [...new Set(bad.map((x) => x.error || (x.action === 'purpose' ? t('purpose.short') : x.action)))].join(', ') }));
    return { text: parts.join(' '), good: !bad.length };
  }

  return {
    open,
    /** Her desk changed (over WebSocket): it redraws if it is open and you are not writing in it. */
    refresh() {
      if (!dialog.open) return;
      if (st.writings.length) watchWriting();
      if (!st.editing && st.tab !== 'search' && !(st.tab === 'playlists' && st.playlist)) render();
    },
    isOpen: () => dialog.open,
    /** The plugin was turned off: her desk goes away. */
    destroy() {
      clearInterval(st.writeTimer); clearInterval(st.loginTimer);
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
