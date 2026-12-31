// The dialogs of the map room (the company's room of the office, public/maproom.js: its tabs), in the web view:
//
//   directives  the company's directives, to read
//   order       your order: only words, the planning routes it; how your latest orders and the company are going
//   archive     the company's knowledge:
//               search it, read it, add to it, install a skill or a connector in some projects, or
//               ask an agent to write one
//
// They talk to the office over HTTP (/v1/orders, /v1/directives, /v1/knowledge, /v1/agents); what changes comes
// back over WebSocket and they redraw.

import { t } from './i18n.js';
import { netError } from './net.js';
import { renderMarkdown } from './markdown.js';
import { silencesOffice } from './purpose.js';
import { createPages } from './pages.js';

const $ = (id) => document.getElementById(id);
const KINDS = ['note', 'decision', 'doc', 'term', 'minute', 'skill', 'connector', 'paper', 'article', 'prompt'];
const ICON = { note: '📝', decision: '⚖️', doc: '📘', term: '📖', minute: '🗒️', skill: '🧩', connector: '🔌', paper: '🔬', article: '📰', prompt: '⌨' };

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return e;
}
const api = (path, body, method = body === undefined ? 'GET' : 'POST') =>
  fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));
/** The registered agents of every office (the projects), grouped by office. */
async function projectsByOffice(offices) {
  const all = ((await api('/v1/agents')).agents || []).filter((a) => a.registered);
  return offices.map((o) => ({ ...o, projects: all.filter((a) => a.office === o.id) })).concat(
    all.some((a) => !offices.find((o) => o.id === a.office)) ? [{ id: '?', name: '—', projects: all.filter((a) => !offices.find((o) => o.id === a.office)) }] : [],
  );
}

/**
 * Checkboxes: an office (all its projects) and each of its projects. Returns () => the chosen ids.
 * `extra(project)`: what goes after a project's name (its impact: why, and the components it touches).
 */
function scopePicker(box, groups, { checked = () => false, extra = () => null, onChange } = {}) {
  box.innerHTML = '';
  for (const g of groups) {
    const kids = g.projects.map((a) => el('input', { type: 'checkbox', value: a.id, checked: checked(a) }));
    const all = el('input', { type: 'checkbox', disabled: !g.projects.length });
    const sync = () => { all.checked = kids.length > 0 && kids.every((k) => k.checked); all.indeterminate = !all.checked && kids.some((k) => k.checked); };
    all.onchange = () => { for (const k of kids) k.checked = all.checked; onChange?.(); };
    kids.forEach((k) => { k.onchange = () => { sync(); onChange?.(); }; });
    sync();
    box.append(el('div', { class: 'fl-group' },
      el('label', { class: 'fl-office' }, all, el('b', {}, g.name), el('span', { class: 'fl-dim' }, g.projects.length ? t('exec.ui.all', { n: g.projects.length }) : t('exec.ui.none'))),
      g.projects.length ? el('div', { class: 'fl-projects' }, g.projects.map((a, i) => el('label', { class: 'fl-project', title: a.path }, kids[i], `${a.name}`, el('span', { class: 'fl-dim' }, ` · ${a.harness}`), extra(a)))) : null));
  }
  return () => [...box.querySelectorAll('.fl-projects input:checked')].map((i) => i.value);
}

// ---------------------------------------------------------------- the map room: the directives

/** The company's directives: its standards (prefs.standards), one per line, without list marks. */
export function directivesOf(standards = '') {
  return String(standards || '').split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
}

/**
 * The directives board: the company's directives, to read (nothing is sent from here). They are
 * changed in ⚙ › Company (the standards), or by incorporating a paper's or an article's conclusions.
 * @param getStandards  () => the company's standards (prefs.standards)
 */
export function createDirectivesUi({ getStandards = () => '' } = {}) {
  const dialog = $('directives');
  $('dv-close').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('dv-edit').onclick = () => dialog.close(); // its href takes you to ⚙ › Company

  function open() {
    if (!dialog.open) dialog.showModal();
    render();
  }

  function render() {
    const list = directivesOf(getStandards());
    $('dv-count').textContent = list.length ? t('exec.ui.directivesN', { n: list.length }) : '';
    $('dv-list').replaceChildren(...(list.length
      ? list.map((text, i) => {
        // one that would stop the office from seeing the work is shown, but it does not apply
        const off = silencesOffice(text);
        return el('li', { class: `dv-rule${off ? ' off' : ''}`, ...(off ? { title: t('purpose.refused') } : {}) }, el('span', { class: 'dv-n' }, `${i + 1}`),
          el('span', {}, el('span', { class: 'dv-text' }, text), off ? el('small', { class: 'purpose-off' }, `⛔ ${t('purpose.short')}`) : null));
      })
      : [el('li', { class: 'fl-empty' }, t('exec.ui.noDirectives'))]));
  }

  return { open, refresh() { if (dialog.open) render(); } };
}

// ---------------------------------------------------------------- the map room: your orders

/**
 * Your order, as the CEO (the map room's first tab): only what the company must do. The planning routes it (POST /v1/orders: the impact of its words, and the
 * model's analysis if there is one): nobody is picked by hand. Under it, how your latest orders are
 * going and how each department is doing.
 * @param getDirectives  () => the latest orders (they come over WebSocket)
 * @param getOffices     () => the company's offices
 * @param getOverview    () => how each office is doing (server.js overview(): health, autonomy, flow)
 * @param onSent         (directive) => it went out ({ id, text, ids }: the tour takes you to the offices that took it)
 * @param hhmm           (ts) => the time, in the office's zone
 */
export function createOrderUi({ getDirectives = () => [], getOffices = () => [], getOverview = () => [], onSent = () => {}, hhmm = (ts) => new Date(ts).toLocaleTimeString() } = {}) {
  const dialog = $('order');
  const st = { busy: false };
  $('or-close').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('or-text').onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('or-form').requestSubmit(); };

  /** A line under the order: a problem (red) or that it went well. */
  const say = (text, good = false) => { $('or-msg').textContent = text; $('or-msg').classList.toggle('ok', good); };

  /** Opens it; `text`: an order already written (a brief that touches several repos). */
  function open({ text } = {}) {
    if (!st.busy) say('');
    if (text) $('or-text').value = text;
    if (!dialog.open) dialog.showModal();
    render();
    $('or-text').focus();
  }

  $('or-form').onsubmit = async (e) => {
    e.preventDefault();
    if (st.busy) return;
    const text = $('or-text').value.trim();
    if (!text) return say(t('exec.ui.write'));
    st.busy = true;
    $('or-go').disabled = true;
    say('');
    $('or-planning').hidden = false;
    $('or-planning-text').textContent = t('exec.ui.planning');
    try {
      const out = await api('/v1/orders', { text });
      if (!out.ok) { say(out.error || '?'); return; }
      $('or-text').value = '';
      const where = [...new Set(out.directive.parts.map((p) => getOffices().find((o) => o.id === p.office)?.name || p.office))].join(', ');
      say([t('exec.ui.routed', { n: out.directive.total, where }), out.ignored?.length ? t('exec.ui.ignored', { what: out.ignored.map((x) => `«${x}»`).join(', ') }) : ''].filter(Boolean).join(' '), true);
      render();
      onSent({ id: out.directive.id, text: out.directive.title, ids: out.directive.parts.map((p) => p.office) });
    } finally {
      st.busy = false;
      $('or-go').disabled = false;
      $('or-planning').hidden = true;
    }
  };

  function render() {
    const ul = $('or-list');
    ul.innerHTML = '';
    const list = getDirectives();
    if (!list.length) ul.append(el('li', { class: 'fl-empty' }, t('exec.ui.empty')));
    for (const d of list) {
      ul.append(el('li', { class: `dv-item ${d.status}` },
        el('div', { class: 'dv-top' },
          el('b', { class: 'dv-title', title: d.text }, d.title),
          el('span', { class: `fl-pill ${d.status}` }, t(`directiveStatus.${d.status}`)),
          el('span', { class: 'fl-dim' }, `${t('exec.ui.progress', { done: d.done, total: d.total })} · ${hhmm(d.createdAt)}`),
          d.status === 'running' ? el('button', { type: 'button', class: 'fl-mini', onclick: async () => { const out = await api(`/v1/directives/${encodeURIComponent(d.id)}/cancel`, {}); if (!out.ok) say(out.error); } }, t('exec.ui.stop')) : null),
        el('ul', { class: 'dv-parts' }, d.parts.map((p) => el('li', { class: p.status, title: p.detail || '' },
          el('span', { class: 'dot' }), `${p.name}`, p.handoff ? el('span', { title: t('exec.ui.handoffLeft') }, ' 🤝') : null, el('span', { class: 'fl-dim' }, ` · ${(getOffices().find((o) => o.id === p.office)?.name) || p.office} · ${t(`taskStatus.${p.status}`)}${p.detail ? ` — ${p.detail}` : ''}`))))));
    }
    renderCompany();
  }

  /** The company: per department, its health now, its autonomy and how its briefs flowed in 7 days. */
  function renderCompany() {
    const table = $('or-company');
    const C = (k, v) => t(`exec.ui.co.${k}`, v);
    const rows = getOverview().map((o) => {
      const f = o.flow || {};
      const ended = (f.done || 0) + (f.failed || 0);
      const why = [o.waiting ? C('waiting', { n: o.waiting, min: o.waitMin || 0 }) : '', o.errors ? C('errors', { n: o.errors }) : '', Number.isFinite(o.context) ? C('context', { pct: Math.round(o.context * 100) }) : ''].filter(Boolean).join(' · ');
      return el('tr', {},
        el('th', { scope: 'row' }, el('span', { class: `dv-hp ${o.health || 'ok'}`, title: t(`exec.ui.health.${o.health || 'ok'}`) }), o.name),
        el('td', { class: 'fl-dim' }, why || C('fine')),
        el('td', {}, o.autonomy && o.autonomy !== 'company' ? t(`settings.offices.autonomyLevel.${o.autonomy}`) : C('companyAutonomy')),
        el('td', {}, f.briefs ? C('flow', { n: f.briefs, done: f.done || 0 }) : '—'),
        el('td', {}, ended ? `${Math.round(((f.done || 0) / ended) * 100)}%` : '—'),
        el('td', {}, Number.isFinite(f.leadMin) ? C('lead', { min: f.leadMin }) : '—'));
    });
    table.replaceChildren(
      el('thead', {}, el('tr', {}, ...['dept', 'now', 'autonomy', 'briefs', 'ok', 'lead'].map((k) => el('th', { scope: 'col' }, C(`col.${k}`))))),
      el('tbody', {}, ...rows));
  }

  return { open, refresh() { if (dialog.open) render(); } };
}

// ---------------------------------------------------------------- the archive

/**
 * @param getOffices  () => the company's offices (an entry can be for one of them)
 * @param hhmm        (ts) => the time, in the office's zone
 */
export function createArchiveUi({ getOffices = () => [], hhmm = (ts) => new Date(ts).toLocaleString(), openPrompt = null }) {
  const dialog = $('archive');
  const A = (k, v) => t(`archive.ui.${k}`, v);
  const st = { kind: '', q: '', entries: [], counts: {}, gaps: [], view: 'list', current: null, timer: null, answering: null };
  $('ar-close').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('ar-q').oninput = () => { clearTimeout(st.timer); st.timer = setTimeout(() => { st.q = $('ar-q').value.trim(); load(); }, 220); };
  $('ar-new').onclick = () => edit(null);
  $('ar-ask').onclick = () => ask();
  const pages = createPages({ dialog, pages: { list: [$('ar-list'), $('ar-tabs'), $('ar-q'), $('ar-import'), $('ar-ask'), $('ar-new')], detail: [$('ar-detail')] }, back: 'list', word: () => t('ui.pageBack') });
  $('ar-import').onclick = () => importer();

  /** Opens the archive: { kind } shows only that kind, { create: true } a new entry. */
  async function open({ kind = '', create = false } = {}) {
    st.kind = KINDS.includes(kind) || kind === 'gaps' ? kind : '';
    $('ar-msg').textContent = '';
    if (!dialog.open) dialog.showModal();
    await load();
    if (create) edit(null, { kind: st.kind || 'note' });
    else { pages.go('list'); show(st.current?.id || null); $('ar-q').focus({ preventScroll: true }); }
  }

  async function load() {
    const qs = new URLSearchParams({ limit: '200', ...(st.kind && st.kind !== 'gaps' ? { kind: st.kind } : {}), ...(st.q ? { q: st.q } : {}) });
    const [out, gaps] = await Promise.all([api(`/v1/knowledge?${qs}`), api('/v1/knowledge/gaps')]);
    st.entries = st.kind === 'gaps' ? [] : out.entries || [];
    st.counts = out.counts || {};
    st.gaps = gaps.gaps || [];
    renderTabs();
    renderList();
  }

  function renderTabs() {
    const nav = $('ar-tabs');
    nav.innerHTML = '';
    const total = KINDS.reduce((n, k) => n + (st.counts[k] || 0), 0);
    for (const k of ['', ...KINDS]) {
      nav.append(el('button', { type: 'button', role: 'tab', ...((k ? st.counts[k] : total) ? {} : { 'data-empty': '' }), 'aria-selected': String(st.kind === k), onclick: () => { st.kind = k; load(); } },
        `${k ? `${ICON[k]} ${A(`kinds.${k}`)}` : A('all')} `, el('span', { class: 'fl-dim' }, String(k ? st.counts[k] || 0 : total))));
    }
    // what the agents searched and did not find
    nav.append(el('button', { type: 'button', role: 'tab', ...(st.gaps.length ? {} : { 'data-empty': '' }), class: st.gaps.length ? 'ar-gaps-tab' : '', 'aria-selected': String(st.kind === 'gaps'), onclick: () => { st.kind = 'gaps'; load(); } },
      `${A('gaps')} `, el('span', { class: 'fl-dim' }, String(st.gaps.length))));
  }

  function renderList() {
    const ul = $('ar-list');
    ul.innerHTML = '';
    if (st.kind === 'gaps') return renderGaps(ul);
    if (!st.entries.length) ul.append(el('li', { class: 'fl-empty' }, st.q ? A('none', { q: st.q }) : A('empty')));
    for (const e of st.entries) {
      ul.append(el('li', { class: `ar-item${st.current?.id === e.id ? ' sel' : ''}`, tabindex: '0', onclick: () => pick(e.id), onkeydown: (ev) => { if (ev.key === 'Enter') pick(e.id); } },
        el('span', { class: 'ar-icon', title: t(`knowledgeKind.${e.kind}`) }, ICON[e.kind] || '📄'),
        el('div', { class: 'ar-what' },
          el('b', {}, e.name ? `${e.name} — ${e.title}` : e.title),
          el('span', { class: 'fl-dim' }, [e.excerpt, ...(e.tags || []).map((x) => `#${x}`)].filter(Boolean).join('  ')))));
    }
  }

  const pick = (id) => { pages.go('detail'); return show(id); };

  async function show(id) {
    st.view = 'show';
    if (!id) pages.go('list');
    const box = $('ar-detail');
    box.innerHTML = '';
    if (!id) { st.current = null; box.append(el('p', { class: 'fl-empty' }, A('pickOne'))); renderList(); return; }
    const out = await api(`/v1/knowledge/${encodeURIComponent(id)}`);
    if (!out.ok) { $('ar-msg').textContent = out.error; return; }
    const e = st.current = out.entry;
    const chunks = out.chunks || [];
    renderList();
    const office = [e.office ? getOffices().find((o) => o.id === e.office)?.name || e.office : A('company'), e.project ? `📁 ${e.project.split('/').filter(Boolean).pop()}` : null].filter(Boolean).join(' · ');
    const expired = e.validUntil && e.validUntil < Date.now();
    // the readable text, as a document; the index (its chunks and embeddings) underneath
    const read = el('div', { class: 'ar-read' });
    // renderMarkdown escapes everything first, so innerHTML is safe here.
    // pi-lens-ignore: no-inner-html-js
    read.innerHTML = renderMarkdown(e.body || '');
    const download = () => {
      const a = el('a', { href: URL.createObjectURL(new Blob([`# ${e.title}\n\n${e.body || ''}\n`], { type: 'text/markdown' })), download: `${(e.name || e.title).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || e.id}.md` });
      document.body.append(a); a.click(); a.remove();
    };
    const usePrompt = e.body && openPrompt ? el('button', {
      type: 'button', class: 'fl-mini', title: A('useAsPrompt'),
      onclick: () => {
        dialog.close();
        openPrompt?.({ input: { kind: e.kind, id: e.id, title: e.title, body: e.body, icon: ICON[e.kind], label: t(`knowledgeKind.${e.kind}`) } });
      },
    }, `⌨ ${A('useAsPrompt')}`) : null;
    const statusText = e.kind === 'prompt' && e.config?.status ? (() => { const k = `taskStatus.${e.config.status}`; const v = t(k); return v === k ? e.config.status : v; })() : '';
    const promptMeta = e.kind === 'prompt' && e.config
      ? [e.config.agent && `${A('agent')}: ${e.config.agent}`, e.config.model && `${A('model')}: ${e.config.model}`, e.config.session && `${A('session')}: ${e.config.session}`, statusText && `${A('state')}: ${statusText}`].filter(Boolean).join(' · ')
      : '';
    box.append(...[
      el('header', { class: 'ar-head' },
        el('span', { class: `fl-pill k-${e.kind}` }, `${ICON[e.kind]} ${t(`knowledgeKind.${e.kind}`)}`),
        el('h3', {}, e.name ? e.name : e.title),
        el('div', { class: 'ar-actions' },
          e.body ? el('button', { type: 'button', class: 'fl-mini', onclick: download }, A('download')) : null,
          el('button', { type: 'button', class: 'fl-mini', onclick: () => edit(e) }, A('edit')),
          el('button', { type: 'button', class: 'fl-mini danger', onclick: () => remove(e) }, A('remove')))),
      e.name ? el('p', { class: 'ar-desc' }, e.title) : null,
      el('p', { class: 'fl-dim' }, [office, e.origin && A('origin', { origin: e.origin }), e.source && A('by', { who: e.source }), A('uses', { n: e.uses }), hhmm(e.updatedAt),
        e.validUntil ? `${A('validUntil')}: ${new Date(e.validUntil).toLocaleDateString()}${expired ? ` (${A('expired')})` : ''}` : null, ...(e.tags || []).map((x) => `#${x}`)].filter(Boolean).join(' · ')),
      promptMeta ? el('p', { class: 'fl-dim ar-prompt-meta' }, promptMeta) : null,
      usePrompt ? el('div', { class: 'ar-row' }, usePrompt) : null,
      e.kind === 'connector' && e.config ? el('pre', { class: 'ar-config' }, e.config.url ? e.config.url : [e.config.command, ...(e.config.args || [])].join(' ')) : null,
      // an article: its standfirst and the brief of its cover image (marketing can make it)
      e.kind === 'article' && e.config?.excerpt ? el('p', { class: 'ar-lead' }, e.config.excerpt) : null,
      e.kind === 'article' && e.config?.imagePrompt ? el('p', { class: 'fl-dim' }, `🎨 ${A('imagePrompt')}: ${e.config.imagePrompt}`) : null,
      e.body ? read : null,
      chunks.length ? el('details', { class: 'ar-index' },
        el('summary', {}, A('index', { n: chunks.length, e: chunks.filter((c) => c.embedded).length })),
        el('ol', {}, chunks.map((c) => el('li', {}, c.heading ? el('b', {}, c.heading) : null, el('span', {}, c.text))))) : null,
    ].filter(Boolean));
    if (e.kind === 'skill' || e.kind === 'connector') installBox(box, e);
    if (e.kind === 'paper' || e.kind === 'article') incorporateBox(box, e);
  }

  /**
   * A paper's proposals (R&D): the instructions it proposes for the company, a department or a project.
   * The ones you tick go into those instructions (the ones already in are marked).
   */
  function incorporateBox(box, e) {
    const list = e.config?.proposals || [];
    const where = (p) => (p.target === 'company' ? `🏛 ${A('toCompany')}` : p.target === 'office' ? `🏢 ${getOffices().find((o) => o.id === p.ref)?.name || p.ref}` : `📁 ${String(p.ref || '').split('/').filter(Boolean).pop()}`);
    const art = e.kind === 'article';
    const wrap = el('section', { class: 'ar-install ar-proposals' }, el('h4', {}, A(art ? 'conclusions' : 'proposals')));
    if (!list.length) { wrap.append(el('p', { class: 'fl-dim' }, A(art ? 'noConclusions' : 'noProposals'))); box.append(wrap); return; }
    // a proposal that would stop the office from seeing the work is never incorporated (public/purpose.js)
    const off = list.map((p) => silencesOffice(p.text));
    const checks = list.map((p, i) => el('input', { type: 'checkbox', checked: !p.applied && !off[i], disabled: !!p.applied || off[i] }));
    const go = el('button', { type: 'button', class: 'btn', disabled: list.every((p, i) => p.applied || off[i]) }, A('incorporate'));
    go.onclick = async () => {
      const only = list.map((p, i) => i).filter((i) => checks[i].checked && !list[i].applied);
      if (!only.length) { $('ar-msg').textContent = A('pickProposals'); return; }
      go.disabled = true;
      const out = await api(`/v1/knowledge/${encodeURIComponent(e.id)}/incorporate`, { only });
      const added = (out.results || []).filter((r) => r.ok && r.action === 'added').length;
      $('ar-msg').textContent = out.ok ? A('incorporated', { n: added }) : out.error || '?';
      $('ar-msg').classList.toggle('ok', !!out.ok);
      show(e.id);
    };
    wrap.append(el('p', { class: 'fl-dim' }, A(art ? 'conclusionsHint' : 'proposalsHint')),
      el('ul', { class: 'ar-results' }, list.map((p, i) => el('li', { class: p.applied ? 'ok' : '' },
        el('label', {}, checks[i], ' ', el('b', {}, where(p)), ' — ', p.text, p.applied ? el('span', { class: 'fl-dim' }, ` · ✓ ${A('applied')}`) : null,
          off[i] ? el('span', { class: 'purpose-off', title: t('purpose.refused') }, ` · ⛔ ${t('purpose.short')}`) : null)))),
      el('div', { class: 'ar-row' }, go));
    box.append(wrap);
  }

  async function installBox(box, e) {
    const wrap = el('section', { class: 'ar-install' }, el('h4', {}, A('install')), el('p', { class: 'fl-dim' }, A('installHint')));
    const pick = el('div', { class: 'fl-scope' });
    const results = el('ul', { class: 'ar-results' });
    const go = el('button', { type: 'button', class: 'btn' }, A('installGo'));
    wrap.append(pick, el('div', { class: 'ar-row' }, go), results);
    box.append(wrap);
    const groups = await projectsByOffice(getOffices());
    const chosen = scopePicker(pick, groups);
    go.onclick = async () => {
      const targets = chosen();
      if (!targets.length) { $('ar-msg').textContent = t('exec.ui.pick'); return; }
      go.disabled = true;
      const out = await api(`/v1/knowledge/${encodeURIComponent(e.id)}/install`, { targets });
      go.disabled = false;
      results.innerHTML = '';
      $('ar-msg').textContent = out.ok ? '' : out.error || '';
      for (const r of out.results || []) {
        results.append(el('li', { class: r.ok ? 'ok' : 'err', title: r.file || '' }, `${r.ok ? '✓' : '✗'} ${r.name || r.target}: `,
          r.ok ? t(`archive.action.${r.action}`) : t(`archive.reason.${r.reason}`), r.rel ? el('span', { class: 'fl-dim' }, ` · ${r.rel}`) : null));
      }
    };
  }

  /** The form: a new entry (null) or that one. */
  function edit(e, { kind } = {}) {
    st.view = 'edit'; pages.go('detail');
    const box = $('ar-detail');
    box.innerHTML = '';
    const k = e?.kind || kind || st.kind || 'note';
    const f = {
      kind: el('select', {}, KINDS.map((x) => el('option', { value: x, selected: x === k }, `${ICON[x]} ${t(`knowledgeKind.${x}`)}`))),
      name: el('input', { type: 'text', value: e?.name || '', maxlength: '40', placeholder: 'deploy-staging' }),
      title: el('input', { type: 'text', value: e?.title || '', maxlength: '200' }),
      command: el('input', { type: 'text', value: e?.config?.command || '', placeholder: 'npx -y @acme/mcp-server' }),
      args: el('input', { type: 'text', value: (e?.config?.args || []).join(' ') }),
      url: el('input', { type: 'text', value: e?.config?.url || '', placeholder: 'https://mcp.example.com/mcp' }),
      tags: el('input', { type: 'text', value: (e?.tags || []).join(', ') }),
      office: el('select', {}, el('option', { value: '' }, A('company')), getOffices().map((o) => el('option', { value: o.id, selected: e?.office === o.id }, o.name))),
      project: el('select', {}, el('option', { value: '' }, A('anyProject'))),
      until: el('input', { type: 'date', value: e?.validUntil ? new Date(e.validUntil).toISOString().slice(0, 10) : '' }),
      body: el('textarea', { rows: '12', maxlength: String(1024 * 1024) }, e?.body || ''),
    };
    projectOptions(f.project, e?.project);
    const row = (label, input, cls = '') => el('label', { class: `b-field ${cls}` }, el('span', {}, label), input);
    const tagsRow = row(A('tags'), f.tags);
    const titleRow = row(A('titleField'), f.title), nameRow = row(A('name'), f.name), cmdRow = row(A('command'), f.command), argsRow = row(A('args'), f.args), urlRow = row(A('url'), f.url);
    const bodyLabel = el('span', {});
    const sync = () => {
      const kk = f.kind.value;
      nameRow.hidden = !['skill', 'connector'].includes(kk);
      for (const r of [cmdRow, argsRow, urlRow]) r.hidden = kk !== 'connector';
      titleRow.firstChild.textContent = A(kk === 'skill' ? 'descField' : kk === 'connector' ? 'infoField' : kk === 'term' ? 'termField' : 'titleField');
      bodyLabel.textContent = A(kk === 'skill' ? 'instructions' : kk === 'connector' ? 'setup' : kk === 'term' ? 'definition' : 'body');
      tagsRow.firstChild.textContent = A(kk === 'term' ? 'synonyms' : 'tags');
    };
    f.kind.onchange = sync;
    const save = el('button', { type: 'button', class: 'btn' }, A('save'));
    save.onclick = async () => {
      // a command written as one line: the first word is the command, the rest its arguments
      let command = f.command.value.trim(), args = f.args.value.trim() ? f.args.value.trim().split(/\s+/) : [];
      if (command.includes(' ') && !args.length) [command, ...args] = command.split(/\s+/);
      const body = {
        kind: f.kind.value, title: f.title.value, body: f.body.value, tags: f.tags.value, office: f.office.value || null,
        project: f.project.value || null, validUntil: f.until.value ? Date.parse(`${f.until.value}T23:59:59`) : null,
        ...(['skill', 'connector'].includes(f.kind.value) ? { name: f.name.value || f.title.value } : {}),
        ...(f.kind.value === 'connector' ? { config: f.url.value.trim() ? { url: f.url.value.trim() } : { command, args } } : {}),
      };
      save.disabled = true;
      const out = e ? await api(`/v1/knowledge/${encodeURIComponent(e.id)}`, body, 'PUT') : await api('/v1/knowledge', body);
      save.disabled = false;
      if (!out.ok) { $('ar-msg').textContent = out.error || '?'; return; }
      $('ar-msg').textContent = A('saved');
      // it answered a gap: the agents will find it now
      if (st.answering) { await api(`/v1/knowledge/gaps/${st.answering}/resolve`, {}); st.answering = null; }
      if (st.kind === 'gaps') st.kind = '';
      await load();
      show(out.entry.id);
    };
    box.append(
      el('div', { class: 'ar-form', 'data-form': '' }, row(A('kind'), f.kind), nameRow, titleRow, cmdRow, argsRow, urlRow, tagsRow, row(A('office'), f.office), row(A('project'), f.project), row(A('validUntil'), f.until),
        el('label', { class: 'note' }, bodyLabel, f.body)),
      el('div', { class: 'ar-row', 'data-form-foot': '' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => show(e?.id || null) }, A('back')), save),
    );
    sync();
    (e ? f.title : f.kind.value === 'note' ? f.title : f.name).focus();
  }

  /** The registered projects, to give an entry a project's scope. */
  async function projectOptions(select, current) {
    const all = ((await api('/v1/agents')).agents || []).filter((a) => a.registered);
    const seen = new Set();
    for (const a of all) {
      if (seen.has(a.path)) continue;
      seen.add(a.path);
      select.append(el('option', { value: a.path, selected: current === a.path }, `📁 ${a.name}`));
    }
    if (current && !seen.has(current)) select.append(el('option', { value: current, selected: true }, `📁 ${current}`));
  }

  /** What the agents searched and did not find: answer it, or dismiss it. */
  function renderGaps(ul) {
    ul.append(el('li', { class: 'fl-dim ar-gaps-hint' }, st.gaps.length ? A('gapsHint') : A('gapsEmpty')));
    for (const g of st.gaps) {
      ul.append(el('li', { class: 'ar-item ar-gap' },
        el('span', { class: 'ar-icon' }, '🕳'),
        el('div', { class: 'ar-what' },
          el('b', {}, g.query),
          el('span', { class: 'fl-dim' }, [A('gapTimes', { n: g.count }), g.source, hhmm(g.lastAt)].filter(Boolean).join(' · ')),
          el('span', { class: 'ar-row' },
            el('button', { type: 'button', class: 'fl-mini', onclick: () => { st.answering = g.id; edit(null, { kind: 'note' }); $('ar-detail').querySelector('input[maxlength="200"]').value = g.query; } }, A('gapAnswer')),
            el('button', { type: 'button', class: 'fl-mini', onclick: async () => { await api(`/v1/knowledge/gaps/${g.id}/resolve`, {}); load(); } }, A('gapDismiss'))))));
    }
    // R&D answers them all at once: a paper on the gaps, the most repeated first
    if (st.gaps.length) {
      const go = el('button', { type: 'button', class: 'fl-mini' }, `🔬 ${A('gapsPaper')}`);
      go.onclick = async () => {
        go.disabled = true;
        const out = await api('/v1/knowledge/generate', { kind: 'paper', gaps: true });
        go.disabled = false;
        $('ar-msg').textContent = out.ok ? A('gapsPaperSent') : out.error || '?';
        $('ar-msg').classList.toggle('ok', !!out.ok);
      };
      ul.append(el('li', { class: 'ar-row' }, go));
    }
  }

  /** Loading documents: files (picked or dropped) or a web address; their readable text is kept and indexed. */
  async function importer() {
    st.view = 'import'; pages.go('detail');
    const box = $('ar-detail');
    box.innerHTML = '';
    const files = el('input', { type: 'file', multiple: true, accept: '.md,.markdown,.txt,.csv,.tsv,.json,.yaml,.yml,.xml,.html,.htm,.pdf,.docx,.odt,.rtf,.epub' });
    const drop = el('label', { class: 'ar-drop' }, el('span', {}, A('drop')), files);
    const url = el('input', { type: 'url', placeholder: 'https://…', 'aria-label': A('importUrl') });
    const kind = el('select', {}, ['doc', 'note', 'decision', 'term'].map((x) => el('option', { value: x }, `${ICON[x]} ${t(`knowledgeKind.${x}`)}`)));
    const office = el('select', {}, el('option', { value: '' }, A('company')), getOffices().map((o) => el('option', { value: o.id }, o.name)));
    const project = el('select', {}, el('option', { value: '' }, A('anyProject')));
    projectOptions(project);
    const tags = el('input', { type: 'text' });
    const until = el('input', { type: 'date' });
    const log = el('ul', { class: 'ar-results' });
    const go = el('button', { type: 'button', class: 'btn' }, A('importGo'));
    const picked = [];
    const list = () => { log.innerHTML = ''; for (const f of picked) log.append(el('li', {}, `📄 ${f.name}`)); };
    files.onchange = () => { picked.push(...files.files); list(); };
    drop.ondragover = (ev) => { ev.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (ev) => { ev.preventDefault(); drop.classList.remove('over'); picked.push(...ev.dataTransfer.files); list(); };
    const TEXTUAL = /\.(md|markdown|txt|text|csv|tsv|json|ya?ml|xml|html?|log|ini|toml|sql)$/i;
    go.onclick = async () => {
      const common = { kind: kind.value, office: office.value || null, project: project.value || null, tags: tags.value, validUntil: until.value ? Date.parse(`${until.value}T23:59:59`) : null };
      go.disabled = true;
      log.innerHTML = '';
      let n = 0, last = null;
      const one = async (label, body) => {
        const li = el('li', {}, A('importing', { name: label }));
        log.append(li);
        const out = await api('/v1/knowledge/import', { ...common, ...body });
        li.className = out.ok ? 'ok' : 'err';
        li.textContent = out.ok ? `✓ ${out.entry.title}` : `✗ ${A('importFailed', { name: label, error: out.error || '?' })}`;
        if (out.ok) { n++; last = out.entry.id; }
      };
      for (const f of picked) {
        if (TEXTUAL.test(f.name)) await one(f.name, { name: f.name, text: await f.text() });
        else {
          const bytes = new Uint8Array(await f.arrayBuffer());
          let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          await one(f.name, { name: f.name, base64: btoa(bin) });
        }
      }
      if (url.value.trim()) await one(url.value.trim(), { url: url.value.trim() });
      picked.length = 0;
      go.disabled = false;
      $('ar-msg').textContent = A('imported', { n });
      if (n) { st.kind = ''; await load(); if (n === 1 && last) show(last); }
    };
    const row = (label, input) => el('label', { class: 'b-field' }, el('span', {}, label), input);
    box.append(
      el('h3', {}, A('importTitle')),
      el('p', { class: 'fl-dim' }, A('importHint')),
      el('div', { class: 'ar-form', 'data-form': '' }, drop, row(A('importUrl'), url), row(A('kind'), kind), row(A('office'), office), row(A('project'), project), row(A('tags'), tags), row(A('validUntil'), until)),
      el('div', { class: 'ar-row', 'data-form-foot': '' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => show(st.current?.id || null) }, A('back')), go),
      log,
    );
  }


  async function remove(e) {
    if (!confirm(A('removeAsk', { title: e.name || e.title }))) return;
    const out = await api(`/v1/knowledge/${encodeURIComponent(e.id)}`, undefined, 'DELETE');
    if (!out.ok) { $('ar-msg').textContent = out.error || '?'; return; }
    $('ar-msg').textContent = A('removed');
    st.current = null;
    await load();
    show(null);
  }

  /** Ask an agent: it writes the skill (or connector, note, doc) and saves it with save_knowledge. */
  async function ask() {
    st.view = 'ask'; pages.go('detail');
    const box = $('ar-detail');
    box.innerHTML = '';
    const targets = ((await api('/v1/agents')).agents || []).filter((a) => a.exists !== false);
    const first = ['connector', 'paper', 'article'].includes(st.kind) ? st.kind : 'skill';
    const kind = el('select', {}, ['skill', 'connector', 'note', 'doc', 'paper', 'article'].map((x) => el('option', { value: x, selected: x === first }, `${ICON[x]} ${t(`knowledgeKind.${x}`)}`)));
    const text = el('textarea', { rows: '4', placeholder: A('describePh') });
    const agent = el('select', {}, targets.map((a) => el('option', { value: a.id }, `${a.name} · ${a.harness}${a.sessions?.some((s) => s.live) ? ' ●' : ''}`)));
    // a paper goes to R&D: its agent first, when the company has a research department
    const research = new Set(getOffices().filter((o) => o.kind === 'research').map((o) => o.id));
    const toResearch = () => { const r = targets.find((a) => research.has(a.office)); if ((kind.value === 'paper' || kind.value === 'article') && r) agent.value = r.id; };
    kind.onchange = toResearch;
    toResearch();
    const go = el('button', { type: 'button', class: 'btn', disabled: !targets.length }, '▶');
    go.onclick = async () => {
      go.disabled = true;
      const out = await api('/v1/knowledge/generate', { kind: kind.value, text: text.value, target: agent.value });
      go.disabled = false;
      $('ar-msg').textContent = out.ok ? A('asked', { agent: agent.selectedOptions[0]?.textContent || '' }) : out.error || '?';
      $('ar-msg').classList.toggle('ok', !!out.ok);
      if (out.ok) text.value = '';
    };
    box.append(el('div', { class: 'ar-form', 'data-form': '' },
      el('label', { class: 'b-field' }, el('span', {}, A('kind')), kind),
      el('label', { class: 'note' }, el('span', {}, A('describe')), text),
      el('label', { class: 'b-field' }, el('span', {}, A('agent')), targets.length ? agent : el('span', { class: 'fl-dim' }, A('noTargets'))),
      el('div', { class: 'ar-row', 'data-form-foot': '' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => show(st.current?.id || null) }, A('back')), go)));
    text.focus();
  }

  return {
    open,
    /** The archive changed (over WebSocket): the list is reloaded if it is open. */
    refresh() { if (dialog.open) load(); },
  };
}
