// The desk of the YouTube researcher (the youtube plugin's persona), in the web view: what
// youtube-content-by-playlist did, inside the game. She works every day in the departments the plugin is in (a
// resident: public/sim.js `setResidents`), and a click on her opens this dialog: she is the way in to all of it.
//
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
  fetch(path.replace(/^\/v1\/youtube/, OWN), { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

export const TABS = ['playlists', 'gallery', 'articles'];
const STATE_ICON = { yes: '✔', likely: '◐', unknown: '?', no: '✖' };
const STORE_KEY = 'ytdesk:'; // what you chose to see, per browser (like the app's localStorage)
const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem(STORE_KEY + k); localStorage.setItem(STORE_KEY + k, v); } catch { return null; } return v; };

/** Videos sorted by date (when they were added to the playlist, else published), with their position to break ties. */
export function byDate(list, dir = 'newest') {
  const at = (v) => Date.parse(v.addedAt || v.publishedAt || '') || 0;
  return [...list].map((v, i) => ({ v, i })).sort((a, b) => (dir === 'oldest' ? at(a.v) - at(b.v) : at(b.v) - at(a.v)) || a.i - b.i).map((x) => x.v);
}

/** The key conclusions as a Markdown list, ready to paste into another agent's prompt or a skill. */
export function conclusionsMarkdown(article) {
  return (article?.config?.proposals || []).map((p) => `- ${p.text}`).join('\n');
}

/** Her desk's dialog, made once (with the office's dialog classes: it looks like the others). */
function makeDialog() {
  if ($('ytdesk')) return $('ytdesk');
  const d = el('dialog', { id: 'ytdesk', class: 'brief floors-dlg archive-dlg yt-dlg', 'aria-labelledby': 'yt-title' },
    el('div', { class: 'ar-card' },
      el('header', { class: 'brief-head' }, el('span', { class: 'pin', 'aria-hidden': 'true' }), el('h2', { id: 'yt-title' }, '🎬 YouTube'), el('button', { type: 'button', class: 'brief-x', id: 'yt-close', 'aria-label': t('settings.close') }, '✕')),
      el('nav', { id: 'yt-tabs', class: 'tabs ar-tabs', role: 'tablist' }),
      el('section', { id: 'yt-body', class: 'yt-body' }),
      el('footer', { class: 'brief-foot' }, el('p', { id: 'yt-msg', class: 'b-problem muted', role: 'status', 'aria-live': 'polite' }))));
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
  const st = { tab: 'playlists', playlist: null, article: null, desk: null, editing: null, writing: null, writeTimer: null };
  const say = (text, good = false) => { $('yt-msg').textContent = text || ''; $('yt-msg').classList.toggle('ok', good); };
  $('yt-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { clearInterval(st.writeTimer); st.writeTimer = null; });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  /** Opens her desk: { tab } one of TABS (the one you were on, by default); `office`: the floor she was clicked on. */
  async function open({ tab, office } = {}) {
    if (office !== undefined) st.office = office || null;
    if (TABS.includes(tab)) { st.tab = tab; st.playlist = null; st.article = null; }
    say('');
    const name = getExpert()?.look?.name;
    $('yt-title').textContent = name ? U('titleOf', { name }) : U('title');
    if (!dialog.open) dialog.showModal();
    await render();
    if (st.writing) watchWriting();
  }

  function tabs() {
    const nav = $('yt-tabs');
    nav.innerHTML = '';
    for (const id of TABS) {
      nav.append(el('button', { type: 'button', role: 'tab', 'aria-selected': String(st.tab === id), onclick: () => { st.tab = id; st.playlist = null; st.article = null; st.editing = null; say(''); render(); } }, U(`tabs.${id}`)));
    }
  }

  async function render() {
    tabs();
    st.desk = await api(`/v1/youtube/desk${st.office ? `?office=${encodeURIComponent(st.office)}` : ''}`);
    const box = $('yt-body');
    box.innerHTML = '';
    add(box, department());
    if (st.writing && !(st.tab === 'articles' && st.article)) add(box, writingCard);
    if (st.tab === 'playlists') await (st.playlist ? playlist(box) : playlists(box));
    else if (st.tab === 'gallery') await gallery(box);
    else await (st.article ? article(box) : articles(box));
  }

  // ---------------------------------------------------------------- who writes (her agent)

  // she needs no department: without an agent, you pick one of the agent CLIs installed here (it works in a folder
  // of her own, made by the office) and she is ready
  function department() {
    const d = st.desk?.department || {};
    if (d.agent) return el('p', { class: 'fl-dim yt-dept' }, `🎬 ${U('dept', { name: d.agent.name, harness: d.agent.harness })}`);
    const pick = el('select', { 'aria-label': U('pickAgent') }, el('option', { value: '' }, U('loadingAgents')));
    const go = el('button', { type: 'button', class: 'btn', disabled: true }, U('useAgent'));
    fetch('/v1/launchers').then((r) => r.json()).then((out) => {
      const list = (out.launchers || []).filter((x) => x.available && x.id !== 'antigravity');
      pick.replaceChildren(...(list.length ? list.map((x) => el('option', { value: x.id }, x.name || x.id)) : [el('option', { value: '' }, U('noAgents'))]));
      go.disabled = !list.length;
    }).catch(() => {});
    go.onclick = async () => {
      go.disabled = true;
      const out = await fetch('/v1/plugins/youtube', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: `cli:${pick.value}` }) }).then((r) => r.json()).catch((e) => ({ ok: false, error: e.message }));
      go.disabled = false;
      if (!out.ok) { say(out.error || '?'); return; }
      say(U('agentSet', { agent: pick.selectedOptions[0]?.textContent || pick.value }), true);
      render();
    };
    return el('div', { class: 'yt-nodept' }, el('p', { class: 'b-problem' }, U('noDept')), el('div', { class: 'ar-row' }, pick, go));
  }

  // ---------------------------------------------------------------- ✍ the article being written

  // One card, kept across redraws: a loader while her agent writes, then the article (and, for social
  // media, the image proposal), or what went wrong. Its request is followed every few seconds while the
  // desk is open (a task's end does not reach the desk by WebSocket).
  const writingCard = el('section', { class: 'yt-writing', role: 'status', 'aria-live': 'polite' });

  function startWriting(request) {
    st.writing = { id: request.id, line: `${request.template ? `${request.template.name} · ` : ''}${U('reqLine', { n: request.videos.length, playlist: request.playlist.title })}` };
    paintWriting({ status: 'working' });
    watchWriting();
  }

  function watchWriting() {
    clearInterval(st.writeTimer);
    const tick = async () => {
      if (!st.writing || !dialog.open) { clearInterval(st.writeTimer); return; }
      const out = await api('/v1/youtube/articles');
      if (!out.ok || !st.writing) return;
      const r = out.requests.find((x) => x.id === st.writing.id);
      const a = r?.article ? out.articles.find((x) => x.id === r.article.id) : null;
      paintWriting(r || { status: 'unknown' }, a);
      if (r && r.status !== 'working') { clearInterval(st.writeTimer); st.writeTimer = null; }
    };
    st.writeTimer = setInterval(tick, 4000);
    tick();
  }

  function paintWriting(r, a = null) {
    const name = getExpert()?.look?.name || st.desk?.department?.office?.name || '';
    const close = el('button', { type: 'button', class: 'yt-x', 'aria-label': t('settings.close') || '✕', onclick: () => { st.writing = null; clearInterval(st.writeTimer); writingCard.remove(); } }, '✕');
    writingCard.className = `yt-writing ${r.status}`;
    writingCard.innerHTML = '';
    if (r.status === 'working' || r.status === 'unknown') {
      add(writingCard, el('div', { class: 'yt-loader', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
        el('div', {}, el('b', {}, U('writing', { name })), el('p', { class: 'fl-dim' }, st.writing?.line || ''), el('p', { class: 'fl-dim' }, U('writingHint'))));
      return;
    }
    if (r.status === 'done' && r.article) {
      add(writingCard, el('div', { class: 'yt-grow' },
        el('b', {}, U('writingDone', { title: r.article.title })),
        el('div', { class: 'ar-row' }, el('button', { type: 'button', class: 'btn', onclick: () => { st.tab = 'articles'; st.article = r.article.id; st.writing = null; render(); } }, U('openArticle'))),
        nextBox(r.article.id)), close);
      return;
    }
    add(writingCard, el('p', { class: 'b-problem yt-grow' }, r.status === 'answered' ? U('writingAnswered') : U('writingFailed', { error: r.error || U(`status.${r.status}`) })), close);
  }

  /**
   * Who goes on from an article (server/works.js): the actions of the plugins that are on that take one — a post
   * for social media by the community manager, its images by the graphic designer… Nothing when none is on.
   */
  function nextBox(id) {
    const box = el('div', { class: 'yt-next' });
    ctx.lib.nextSteps(box, { kind: 'article', source: { knowledge: id }, onSent: (out, step) => say(t('works.ui.sent', { name: step.name || '', title: out.work?.title || '' }), true) });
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
        const now = await api('/v1/youtube');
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
        const out = await api('/v1/youtube/settings', { clientFile: file.value.trim() }, 'PUT');
        save.disabled = false;
        if (!out.ok) { say(out.error || '?'); return; }
        const now = await api('/v1/youtube');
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
    const status = await api('/v1/youtube');
    if (!status.connected) { add(box, signIn(status)); return; }
    const showHidden = remember('showHidden') === '1';
    const out = await api(`/v1/youtube/playlists${showHidden ? '?hidden=1' : ''}`);
    const hidden = el('input', { type: 'checkbox', checked: showHidden, onchange: (e) => { remember('showHidden', e.target.checked ? '1' : '0'); render(); } });
    add(box, el('div', { class: 'ar-row yt-tools' },
      el('label', { class: 'yt-check' }, hidden, U('showHidden')),
      el('button', { type: 'button', class: 'btn ghost', onclick: () => render() }, U('refresh'))));
    if (!out.ok) { say(out.error || '?'); return; }
    if (!out.playlists.length) { add(box, el('p', { class: 'fl-dim' }, U('none'))); return; }
    add(box, el('ul', { class: 'yt-list' }, out.playlists.map((p) => el('li', { class: p.hidden ? 'yt-hidden' : '' },
      el('button', { type: 'button', class: 'yt-open', onclick: () => { st.playlist = p.id; render(); } }, el('b', {}, p.title), ' ', el('span', { class: 'fl-dim' }, U('videosN', { n: p.count ?? '?' })), p.hidden ? el('span', { class: 's-tag' }, U('hiddenTag')) : null),
      el('button', { type: 'button', class: 'btn ghost', onclick: async () => { await api(`/v1/youtube/playlists/${encodeURIComponent(p.id)}/hidden`, { hidden: !p.hidden }, 'PUT'); render(); } }, p.hidden ? U('unhide') : U('hide'))))));
  }

  async function playlist(box) {
    const out = await api(`/v1/youtube/videos?playlist=${encodeURIComponent(st.playlist)}`);
    add(box, el('div', { class: 'ar-row yt-tools' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.playlist = null; render(); } }, U('back'))));
    if (!out.ok) { say(out.error || '?'); return; }
    const sort = remember('sort') || 'newest';
    const videos = byDate(out.videos, sort);
    const count = (s) => videos.filter((v) => v.state === s).length;
    const order = el('select', { onchange: (e) => { remember('sort', e.target.value); render(); } }, ['newest', 'oldest'].map((k) => el('option', { value: k, selected: k === sort }, U(k))));
    add(box, 
      el('h3', {}, el('a', { href: out.playlist.url, target: '_blank', rel: 'noopener' }, out.playlist.title)),
      el('div', { class: 'ar-row yt-tools' }, el('span', { class: 'fl-dim yt-summary' }, U('summary', { yes: count('yes'), likely: count('likely'), unknown: count('unknown'), no: count('no') })), order),
    );
    // the selection: every video ticked at first
    const checks = new Map();
    const reader = el('div', { class: 'yt-reader', hidden: true });
    const all = el('input', { type: 'checkbox', checked: true, 'aria-label': U('all') });
    const rows = videos.map((v) => {
      const c = el('input', { type: 'checkbox', checked: true, onchange: () => update() });
      checks.set(v.id, c);
      const badge = el('span', { class: `yt-state ${v.state}`, title: U(`stateHint.${v.state}`) }, `${STATE_ICON[v.state]} ${U(`states.${v.state}`)}`);
      // a transcript that is there can be read (it never fetches anything: reading must not cost)
      const state = v.state === 'yes' ? el('button', { type: 'button', class: 'yt-state-btn', onclick: () => transcript(v, reader) }, badge) : badge;
      return el('tr', {}, el('td', {}, c), el('td', {}, el('a', { href: v.url, target: '_blank', rel: 'noopener' }, v.title)),
        el('td', { class: 'fl-dim' }, (v.addedAt || v.publishedAt || '').slice(0, 10)), el('td', { class: 'fl-dim' }, v.duration || ''), el('td', {}, state));
    });
    all.onchange = () => { for (const c of checks.values()) c.checked = all.checked; update(); };
    add(box, el('div', { class: 'ar-yt-list' }, el('table', { class: 'ar-yt' },
      el('thead', {}, el('tr', {}, el('th', {}, all), el('th', {}, U('video')), el('th', {}, U('added')), el('th', {}, U('duration')), el('th', {}, U('state')))),
      el('tbody', {}, rows))), reader);

    // the request: a template, your direction, where its conclusions go, and the transcription quote
    const lib = await api('/v1/youtube/templates');
    const tpl = el('select', { 'aria-label': U('template') }, el('option', { value: '' }, U('noTemplate')),
      el('optgroup', { label: U('presetsGroup') }, (lib.presets || []).map((x) => el('option', { value: x.id }, x.name))),
      (lib.custom || []).length ? el('optgroup', { label: U('customGroup') }, lib.custom.map((x) => el('option', { value: x.id }, x.name))) : null);
    const tplHint = el('p', { class: 'fl-dim yt-hint' });
    const offices = getOffices();
    const target = el('select', { 'aria-label': U('target') },
      el('option', { value: 'company' }, U('targets.company')), el('option', { value: 'skill' }, U('targets.skill')),
      offices.map((o) => el('option', { value: o.id }, U('targets.office', { name: o.name }))));
    const prompt = el('textarea', { rows: '2', maxlength: '2000', placeholder: U('promptPh') });
    const quoteBox = el('div', { class: 'yt-quote', hidden: true });
    const accept = el('input', { type: 'checkbox' });
    const go = el('button', { type: 'button', class: 'btn' });
    let lastQuote = '';
    const chosen = () => videos.filter((v) => checks.get(v.id)?.checked);
    function update() {
      const sel = chosen();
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
      const res = await api('/v1/youtube/articles', { office: st.desk?.department?.office?.id || undefined, playlist: out.playlist.url, videos: sel.map((v) => v.id), template: tpl.value || undefined, prompt: prompt.value.trim() || undefined, for: target.value, transcribe: accept.checked });
      go.classList.remove('busy');
      update();
      if (!res.ok) { say(res.error || '?'); if (res.quote) update(); return; }
      say(U('asked', { name: st.desk?.department?.agent?.name || '' }), true);
      prompt.value = '';
      startWriting(res.request);
      $('yt-body').querySelector('.yt-dept')?.after(writingCard);
      writingCard.scrollIntoView({ block: 'nearest' });
    };
    const row = (label, input) => el('label', { class: 'b-field' }, el('span', {}, label), input);
    add(box, el('div', { class: 'ar-form yt-ask' }, row(U('template'), tpl), tplHint, row(U('target'), target),
      el('label', { class: 'note' }, el('span', {}, U('prompt')), prompt), quoteBox, el('div', { class: 'ar-row' }, go)));
    update();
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
    const lib = await api('/v1/youtube/templates');
    const card = (x, preset) => el('li', { class: `yt-tpl${preset ? ' preset' : ''}` },
      el('b', {}, x.name), x.description ? el('p', { class: 'fl-dim' }, x.description) : null,
      el('details', {}, el('summary', {}, U('body')), el('p', { class: 'yt-tpl-body' }, x.body)),
      el('div', { class: 'ar-row' },
        el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.editing = { name: U('copyOf', { name: x.name }), description: x.description || '', body: x.body }; render(); } }, U('duplicate')),
        preset ? null : el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.editing = { ...x }; render(); } }, U('edit')),
        preset ? null : el('button', { type: 'button', class: 'btn ghost', onclick: async () => {
          if (!confirm(U('removeAsk', { name: x.name }))) return;
          const out = await api(`/v1/youtube/templates/${encodeURIComponent(x.id)}`, undefined, 'DELETE');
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
      const out = x.id ? await api(`/v1/youtube/templates/${encodeURIComponent(x.id)}`, data, 'PUT') : await api('/v1/youtube/templates', data);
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
    const out = await api('/v1/youtube/articles');
    if (!out.ok) { say(out.error || '?'); return; }
    add(box, el('h3', {}, U('requests')));
    add(box, out.requests.length
      ? el('ul', { class: 'yt-list' }, out.requests.slice(0, 12).map((r) => el('li', { class: `yt-req ${r.status}` },
        el('span', {}, `${r.template ? `${r.template.name} · ` : ''}${U('reqLine', { n: r.videos.length, playlist: r.playlist.title })}`),
        el('span', { class: 'fl-dim' }, hhmm(r.at)),
        r.article ? el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.article = r.article.id; render(); } }, `📰 ${U('status.done')}`) : el('span', { class: `yt-status ${r.status}`, title: r.error || '' }, r.status === 'working' ? el('span', { class: 'yt-loader small', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')) : null, U(`status.${r.status}`)))))
      : el('p', { class: 'fl-dim' }, U('noRequests')));
    add(box, el('h3', {}, U('list')));
    add(box, out.articles.length
      ? el('ul', { class: 'yt-list' }, out.articles.map((a) => el('li', {},
        el('button', { type: 'button', class: 'yt-open', onclick: () => { st.article = a.id; render(); } }, el('b', {}, a.title), a.excerpt ? el('span', { class: 'fl-dim' }, ` — ${a.excerpt}`) : null),
        el('span', { class: 'fl-dim' }, hhmm(a.createdAt)))))
      : el('p', { class: 'fl-dim' }, U('noArticles')));
  }

  async function article(box) {
    const out = await api(`/v1/knowledge/${encodeURIComponent(st.article)}`);
    add(box, el('div', { class: 'ar-row yt-tools' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => { st.article = null; render(); } }, U('backList'))));
    if (!out.ok) { say(out.error || '?'); return; }
    const e = out.entry;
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
    skill.onclick = async () => { skill.disabled = true; const r = await api(`/v1/youtube/articles/${encodeURIComponent(e.id)}/skill`, { office: st.desk?.department?.office?.id || undefined }); say(r.ok ? U('skillAsked') : r.error || '?', !!r.ok); };
    const where = (p) => (p.target === 'company' ? U('targets.company') : p.target === 'office' ? U('targets.office', { name: getOffices().find((o) => o.id === p.ref)?.name || p.ref }) : p.ref);
    const body = el('div', { class: 'md yt-md' });
    body.innerHTML = renderMarkdown(e.body || '');
    add(box, 
      el('h3', {}, e.title),
      e.config?.excerpt ? el('p', { class: 'ar-lead' }, e.config.excerpt) : null,
      e.tags?.length ? el('p', { class: 'fl-dim' }, e.tags.map((x) => `#${x}`).join(' ')) : null,
      proposals.length ? el('section', { class: 'yt-conclusions' },
        el('h4', {}, U('conclusions')),
        el('ul', {}, proposals.map((p, i) => el('li', {}, el('label', {}, ticks[i], ' ', p.text), el('span', { class: 'fl-dim' }, ` · ${where(p)}${p.applied ? ` · ✔ ${U('applied')}` : ''}`), off[i] ? el('span', { class: 'purpose-off', title: t('purpose.refused') }, ` · ⛔ ${t('purpose.short')}`) : null))),
        el('div', { class: 'ar-row' }, copy, skill, inc), done) : el('div', { class: 'ar-row' }, skill),
      nextBox(e.id),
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
      if (st.writing) watchWriting();
      if (!st.editing && !(st.tab === 'playlists' && st.playlist)) render();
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
