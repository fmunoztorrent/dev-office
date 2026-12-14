// The dialogs of the two shared floors, in the web view:
//
//   directives  (the executive floor: the board, the company's screen, or `t` there) a new order for
//               several offices or projects at once, and how the latest ones are going
//   archive     (the shelves, the skills rack, the patch panel, or `t` there) the company's knowledge:
//               search it, read it, add to it, install a skill or a connector in some projects, or
//               ask an agent to write one
//
// They talk to the office over HTTP (/v1/directives, /v1/knowledge, /v1/agents); what changes comes
// back over WebSocket and they redraw.

import { t } from './i18n.js';
import { netError } from './net.js';
import { renderMarkdown } from './markdown.js';
import { renderImpact, impactQuestions } from './impact-ui.js';

const $ = (id) => document.getElementById(id);
const KINDS = ['note', 'decision', 'doc', 'term', 'minute', 'skill', 'connector', 'paper', 'article'];
const ICON = { note: '📝', decision: '⚖️', doc: '📘', term: '📖', minute: '🗒️', skill: '🧩', connector: '🔌', paper: '🔬', article: '📰' };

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

// ---------------------------------------------------------------- the executive floor: directives

/**
 * @param getDirectives  () => the latest directives (they come over WebSocket)
 * @param getOffices     () => the company's offices
 * @param getOverview    () => how each office is doing (server.js overview(): health, autonomy, flow)
 * @param hhmm           (ts) => the time, in the office's zone
 * @param onDepartment   (office) => a department was created from here (to set up its projects and people)
 */
export function createDirectivesUi({ getDirectives = () => [], getOffices = () => [], getOverview = () => [], hhmm = (ts) => new Date(ts).toLocaleTimeString(), onDepartment }) {
  const dialog = $('directives');
  const st = { chosen: () => [], busy: false, groups: [], plan: null, ask: null, picked: [], gen: 0 };
  $('dv-close').onclick = () => dialog.close();
  $('dv-cancel').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('dv-text').onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('dv-form').requestSubmit(); };

  /** A line under the form: a problem (red) or that it went well. */
  const say = (text, good = false) => { $('dv-msg').textContent = text; $('dv-msg').classList.toggle('ok', good); };

  /** Opens the dialog; `text`: an order already written (a brief that touches several repos). */
  async function open({ text } = {}) {
    say('');
    if (text) $('dv-text').value = text;
    if (!dialog.open) dialog.showModal();
    render();
    const groups = await projectsByOffice(getOffices());
    st.groups = groups;
    const any = groups.some((g) => g.projects.length);
    $('dv-offices').hidden = !any;
    $('dv-none').hidden = any;
    // nothing ticked: what goes to the impact map is what you pick, never a default (a ticked repo
    // counts as impacted, and with one project that used to mark every repo of it)
    st.chosen = scopePicker($('dv-offices'), groups);
    renderSystems();
    forget();
    $('dv-text').focus();
  }

  /** The systems (a product and its artifacts): choosing one checks its artifacts' repos; they go in its order. */
  async function renderSystems() {
    const box = $('dv-systems');
    const out = await api('/v1/systems');
    const list = (out.systems || []).filter((s) => s.parts.some((p) => p.target));
    box.hidden = !list.length;
    box.replaceChildren(...(list.length ? [el('span', { class: 'fl-label' }, t('exec.ui.systems')), ...list.map((s) => {
      const box2 = el('input', { type: 'checkbox' });
      box2.onchange = () => {
        for (const p of s.parts) {
          const k = p.target && $('dv-offices').querySelector(`.fl-projects input[value="${CSS.escape(p.target)}"]`);
          if (k && k.checked !== box2.checked) { k.checked = box2.checked; k.dispatchEvent(new Event('change')); }
        }
      };
      return el('label', { class: 'fl-system', title: s.parts.map((p) => `${p.name}: ${p.repo}`).join('\n') }, box2, el('b', {}, `🧩 ${s.name}`), el('span', { class: 'fl-dim' }, ` · ${s.order.join(' → ')}`));
    })] : []));
  }

  // ------------------------------------------------ the impact map: what the order touches, before it goes

  /** The text changed: the map has to be made again (the button goes back to 🗺). */
  function forget() {
    st.plan = null;
    st.gen++;
    st.ask = null;
    $('dv-map').hidden = true;
    renderImpact($('dv-impact'), null);
    $('dv-ask').replaceChildren();
    $('dv-ask')._kept = null;
    $('dv-go').textContent = t('exec.ui.mapBtn');
  }
  $('dv-text').addEventListener('input', () => { if (st.plan) forget(); });

  /** 🗺: the departments, projects and components it touches (checked), its tree, and the questions about what is not on the map; then the model's analysis, if there is one. */
  async function mapIt(text) {
    st.picked = st.chosen();
    const out = await api('/v1/directives/plan', { text, targets: st.picked });
    if (!out.ok) return say(out.error || '?');
    st.plan = { text };
    showMap(text, out.map);
    $('dv-go').textContent = t('exec.ui.send');
    think(text, out.map);
  }

  /** The map on the dialog: who gets it (checked: what it touches, and what you had checked), the tree and the questions. */
  function showMap(text, m, { status = '', keep = false } = {}) {
    const before = new Set(keep ? st.chosen() : []);
    const byId = new Map(m.departments.flatMap((o) => o.projects).map((p) => [p.id, p]));
    st.chosen = scopePicker($('dv-offices'), st.groups, {
      checked: (a) => !!byId.get(a.id)?.impacted || before.has(a.id),
      extra: (a) => {
        const p = byId.get(a.id);
        if (!p?.impacted) return null;
        const comps = p.components.filter((c) => c.impacted);
        return el('span', { class: 'dv-why' }, ` ${t(`impact.why.${p.why}`, { via: p.via || '' })}`, ...comps.map((c) => el('span', { class: 'dv-comp', title: c.path || '' }, `🧩 ${c.name}`)));
      },
    });
    $('dv-offices').hidden = false;
    $('dv-none').hidden = true;
    const touched = m.departments.filter((o) => o.impacted).length;
    $('dv-map').hidden = false;
    $('dv-map').textContent = m.matched ? t('exec.ui.mapNote', { n: m.targets.length, d: touched }) : t('impact.none');
    renderImpact($('dv-impact'), m, { title: text, status });
    st.ask = impactQuestions($('dv-ask'), m.unknown, { projects: st.groups.flatMap((g) => g.projects.map((a) => ({ id: a.id, name: a.name, dept: g.name }))), offices: getOffices() });
  }

  /** The model's analysis (⚙ › Intelligence), when it arrives: the same map, with its judgment. */
  async function think(text, m) {
    const gen = ++st.gen;
    const info = await api('/v1/intelligence');
    if (gen !== st.gen) return;
    if (!info.enabled) { renderImpact($('dv-impact'), m, { title: text, status: t('impact.ui.thinkOff') }); return; }
    renderImpact($('dv-impact'), m, { title: text, status: t('impact.ui.thinking', { model: info.model }) });
    const out = await api('/v1/directives/plan', { text, targets: st.picked, think: true });
    // the order changed while it thought: that analysis is not for this one
    if (gen !== st.gen || st.plan?.text !== text) return;
    if (!out.ok) return say(out.error || '?');
    const i = out.insight || {};
    const status = i.ok ? t('impact.ui.thought', { model: i.model || info.model, s: Math.round((i.ms || 0) / 100) / 10 }) : t('impact.ui.thinkFailed', { model: i.model || info.model, error: i.error || '?' });
    showMap(text, out.map, { status, keep: true });
  }

  // A department that does not exist yet: created here (its projects, people and instructions, in ⚙ › Departments)
  $('dv-dept').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('dv-dept-add').click(); } };
  $('dv-dept-add').onclick = async () => {
    const name = $('dv-dept').value.trim();
    if (!name) { say(t('exec.ui.deptName')); $('dv-dept').focus(); return; }
    const out = await api('/v1/offices', { name });
    if (!out.ok) return say(out.error || '?');
    $('dv-dept').value = '';
    say(t('exec.ui.deptCreated', { name: out.office.name }), true);
    onDepartment?.(out.office);
    const groups = await projectsByOffice([...getOffices().filter((o) => o.id !== out.office.id), out.office]);
    $('dv-offices').hidden = false;
    $('dv-none').hidden = true;
    st.chosen = scopePicker($('dv-offices'), groups);
  };

  $('dv-form').onsubmit = async (e) => {
    e.preventDefault();
    if (st.busy) return;
    const text = $('dv-text').value.trim();
    if (!text) return say(t('exec.ui.write'));
    st.busy = true;
    $('dv-go').disabled = true;
    try {
      // first the map: what it touches, and what has to be asked
      if (!st.plan || st.plan.text !== text) { say(''); await mapIt(text); return; }
      const targets = st.chosen();
      if (st.ask?.missing()) return say(t('exec.ui.answerAll'));
      const answers = st.ask?.answers() || [];
      if (!targets.length && !answers.some((a) => ['exists', 'create', 'repo', 'newRepo'].includes(a.action) && a.project !== '')) return say(t('exec.ui.pick'));
      st.gen++; // an analysis still on its way is not needed any more
      const out = await api('/v1/directives', { text, targets, answers, exact: true });
      for (const o of out.created || []) onDepartment?.(o);
      if (!out.ok) { if (out.needsAnswers) showMap(text, out.map, { keep: true }); say(out.error || '?'); return; }
      $('dv-text').value = '';
      forget();
      say(t('exec.ui.sent', { n: out.directive.total }) + (out.created?.length ? ` · ${t('exec.ui.deptCreated', { name: out.created.map((o) => o.name).join(', ') })}` : ''), true);
      render();
    } finally {
      st.busy = false;
      $('dv-go').disabled = false;
    }
  };

  function render() {
    const ul = $('dv-list');
    ul.innerHTML = '';
    const list = getDirectives();
    if (!list.length) ul.append(el('li', { class: 'fl-empty' }, t('exec.ui.empty')));
    for (const d of list) {
      ul.append(el('li', { class: `dv-item ${d.status}` },
        el('div', { class: 'dv-top' },
          el('b', { class: 'dv-title', title: d.text }, d.title),
          el('span', { class: `fl-pill ${d.status}` }, t(`directiveStatus.${d.status}`)),
          el('span', { class: 'fl-dim' }, `${t('exec.ui.progress', { done: d.done, total: d.total })} · ${hhmm(d.createdAt)}`),
          d.status === 'running' ? el('button', { type: 'button', class: 'fl-mini', onclick: async () => { const out = await api(`/v1/directives/${encodeURIComponent(d.id)}/cancel`, {}); if (!out.ok) $('dv-msg').textContent = out.error; } }, t('exec.ui.stop')) : null),
        el('ul', { class: 'dv-parts' }, d.parts.map((p) => el('li', { class: p.status, title: p.detail || '' },
          el('span', { class: 'dot' }), `${p.name}`, p.handoff ? el('span', { title: t('exec.ui.handoffLeft') }, ' 🤝') : null, el('span', { class: 'fl-dim' }, ` · ${(getOffices().find((o) => o.id === p.office)?.name) || p.office} · ${t(`taskStatus.${p.status}`)}${p.detail ? ` — ${p.detail}` : ''}`))))));
    }
    renderCompany();
  }

  /** The company: per department, its health now, its autonomy and how its briefs flowed in 7 days. */
  function renderCompany() {
    const table = $('dv-company');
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
export function createArchiveUi({ getOffices = () => [], hhmm = (ts) => new Date(ts).toLocaleString() }) {
  const dialog = $('archive');
  const A = (k, v) => t(`archive.ui.${k}`, v);
  const st = { kind: '', q: '', entries: [], counts: {}, gaps: [], view: 'list', current: null, timer: null, answering: null };
  $('ar-close').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('ar-q').oninput = () => { clearTimeout(st.timer); st.timer = setTimeout(() => { st.q = $('ar-q').value.trim(); load(); }, 220); };
  $('ar-new').onclick = () => edit(null);
  $('ar-ask').onclick = () => ask();
  $('ar-import').onclick = () => importer();
  $('ar-youtube').onclick = () => youtube();

  /** Opens the archive: { kind } shows only that kind, { create: true } a new entry. */
  async function open({ kind = '', create = false } = {}) {
    st.kind = KINDS.includes(kind) || kind === 'gaps' ? kind : '';
    $('ar-msg').textContent = '';
    if (!dialog.open) dialog.showModal();
    await load();
    if (create) edit(null, { kind: st.kind || 'note' });
    else { show(st.current?.id || null); $('ar-q').focus(); }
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
      nav.append(el('button', { type: 'button', role: 'tab', 'aria-selected': String(st.kind === k), onclick: () => { st.kind = k; load(); } },
        `${k ? `${ICON[k]} ${A(`kinds.${k}`)}` : A('all')} `, el('span', { class: 'fl-dim' }, String(k ? st.counts[k] || 0 : total))));
    }
    // what the agents searched and did not find
    nav.append(el('button', { type: 'button', role: 'tab', class: st.gaps.length ? 'ar-gaps-tab' : '', 'aria-selected': String(st.kind === 'gaps'), onclick: () => { st.kind = 'gaps'; load(); } },
      `${A('gaps')} `, el('span', { class: 'fl-dim' }, String(st.gaps.length))));
  }

  function renderList() {
    const ul = $('ar-list');
    ul.innerHTML = '';
    if (st.kind === 'gaps') return renderGaps(ul);
    if (!st.entries.length) ul.append(el('li', { class: 'fl-empty' }, st.q ? A('none', { q: st.q }) : A('empty')));
    for (const e of st.entries) {
      ul.append(el('li', { class: `ar-item${st.current?.id === e.id ? ' sel' : ''}`, tabindex: '0', onclick: () => show(e.id), onkeydown: (ev) => { if (ev.key === 'Enter') show(e.id); } },
        el('span', { class: 'ar-icon', title: t(`knowledgeKind.${e.kind}`) }, ICON[e.kind] || '📄'),
        el('div', { class: 'ar-what' },
          el('b', {}, e.name ? `${e.name} — ${e.title}` : e.title),
          el('span', { class: 'fl-dim' }, [e.excerpt, ...(e.tags || []).map((x) => `#${x}`)].filter(Boolean).join('  ')))));
    }
  }

  async function show(id) {
    st.view = 'show';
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
    const checks = list.map((p) => el('input', { type: 'checkbox', checked: !p.applied, disabled: !!p.applied }));
    const go = el('button', { type: 'button', class: 'btn', disabled: list.every((p) => p.applied) }, A('incorporate'));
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
        el('label', {}, checks[i], ' ', el('b', {}, where(p)), ' — ', p.text, p.applied ? el('span', { class: 'fl-dim' }, ` · ✓ ${A('applied')}`) : null)))),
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
    st.view = 'edit';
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
      el('div', { class: 'ar-form' }, row(A('kind'), f.kind), nameRow, titleRow, cmdRow, argsRow, urlRow, tagsRow, row(A('office'), f.office), row(A('project'), f.project), row(A('validUntil'), f.until),
        el('label', { class: 'note' }, bodyLabel, f.body)),
      el('div', { class: 'ar-row' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => show(e?.id || null) }, A('back')), save),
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
    st.view = 'import';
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
      el('div', { class: 'ar-form' }, drop, row(A('importUrl'), url), row(A('kind'), kind), row(A('office'), office), row(A('project'), project), row(A('tags'), tags), row(A('validUntil'), until)),
      el('div', { class: 'ar-row' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => show(st.current?.id || null) }, A('back')), go),
      log,
    );
  }

  /**
   * YouTube: a playlist (yours, with the sign-in in ⚙ › YouTube, or any public one by its URL) or a video;
   * its videos, with their captions and whether they are already in the archive; their transcripts into the
   * archive; and an article from them, asked of R&D.
   */
  async function youtube() {
    st.view = 'youtube';
    const Y = (k, v) => t(`archive.ui.yt.${k}`, v);
    const box = $('ar-detail');
    box.innerHTML = '';
    const status = await api('/v1/youtube');
    const say = (text, good = false) => { $('ar-msg').textContent = text; $('ar-msg').classList.toggle('ok', good); };
    const url = el('input', { type: 'url', placeholder: 'https://www.youtube.com/playlist?list=…', 'aria-label': Y('url') });
    const mine = el('select', { 'aria-label': Y('mine') }, el('option', { value: '' }, Y('pick')));
    const office = el('select', {}, el('option', { value: '' }, A('company')), getOffices().map((o) => el('option', { value: o.id }, o.name)));
    const table = el('div', { class: 'ar-yt-list' });
    const log = el('ul', { class: 'ar-results' });
    const direction = el('textarea', { rows: '2', placeholder: Y('directionPh') });
    const load = el('button', { type: 'button', class: 'btn ghost' }, Y('load'));
    const importGo = el('button', { type: 'button', class: 'btn', disabled: true }, Y('import'));
    const article = el('button', { type: 'button', class: 'btn', disabled: true }, Y('article'));
    let shown = null; // { playlist, videos } or { video }
    const checks = new Map();
    const picked = () => [...checks].filter(([, c]) => c.checked).map(([id]) => id);
    const account = status.connected
      ? el('p', { class: 'fl-dim' }, Y('connected', { channel: status.channel?.title || '—' }))
      : el('p', { class: 'fl-dim' }, status.configured ? Y('notConnected') : Y('notConfigured'), ' ',
        el('a', { href: '#settings/youtube', onclick: () => dialog.close() }, Y('toSettings')));
    if (status.connected) {
      api('/v1/youtube/playlists').then((out) => {
        if (!out.ok) { say(out.error || '?'); return; }
        for (const p of out.playlists) mine.append(el('option', { value: p.id }, `${p.title} (${p.count})`));
      });
    }
    mine.onchange = () => { if (mine.value) { url.value = `https://www.youtube.com/playlist?list=${mine.value}`; show(); } };
    const render = () => {
      table.innerHTML = '';
      checks.clear();
      if (!shown) return;
      if (shown.video) { table.append(el('p', {}, `🎬 ${shown.video}`)); importGo.disabled = false; article.disabled = true; return; }
      const all = el('input', { type: 'checkbox', checked: true, 'aria-label': Y('all') });
      const rows = shown.videos.map((v) => {
        const c = el('input', { type: 'checkbox', checked: true });
        checks.set(v.id, c);
        return el('tr', { class: v.entry ? 'ok' : '' },
          el('td', {}, c),
          el('td', {}, el('a', { href: v.url, target: '_blank', rel: 'noopener' }, v.title)),
          el('td', { class: 'fl-dim' }, v.duration),
          el('td', { title: v.captions ? Y('captions') : Y('noCaptions') }, v.captions ? '✔' : '✖'),
          el('td', { class: 'fl-dim' }, v.entry ? `📘 ${Y('inArchive')}` : ''));
      });
      all.onchange = () => { for (const c of checks.values()) c.checked = all.checked; };
      const noCap = shown.videos.filter((v) => !v.captions);
      const minutes = Math.round(noCap.reduce((s, v) => s + (v.seconds || 0), 0) / 60);
      table.append(
        el('p', {}, el('b', {}, shown.playlist.title), ' ', el('span', { class: 'fl-dim' }, Y('count', { n: shown.videos.length, inArchive: shown.videos.filter((v) => v.entry).length }))),
        noCap.length ? el('p', { class: 'fl-dim' }, Y('noCaptionsNote', { n: noCap.length, min: minutes })) : null,
        el('table', { class: 'ar-yt' }, el('thead', {}, el('tr', {}, el('th', {}, all), el('th', {}, Y('video')), el('th', {}, '⏱'), el('th', {}, Y('cc')), el('th', {}, ''))), el('tbody', {}, rows)),
      );
      importGo.disabled = !shown.videos.length;
      article.disabled = !shown.videos.length;
    };
    async function show() {
      const ref = url.value.trim();
      if (!ref) { say(Y('needUrl')); return; }
      say('');
      load.disabled = true;
      const isList = /[?&]list=|^(PL|UU|LL|FL|OL|RD)[\w-]{10,}$/.test(ref);
      const out = isList ? await api(`/v1/youtube/videos?playlist=${encodeURIComponent(ref)}`) : { ok: true, video: ref };
      load.disabled = false;
      if (!out.ok) { shown = null; render(); say(out.error || '?'); return; }
      shown = out;
      render();
    }
    load.onclick = show;
    url.onkeydown = (ev) => { if (ev.key === 'Enter') show(); };
    importGo.onclick = async () => {
      if (!shown) return;
      const videos = shown.video ? [] : picked();
      if (!shown.video && !videos.length) { say(Y('pickVideos')); return; }
      importGo.disabled = true;
      log.innerHTML = '';
      log.append(el('li', {}, Y('importing', { n: shown.video ? 1 : videos.length })));
      const out = await api('/v1/youtube/import', { url: url.value.trim(), ...(shown.video ? {} : { videos }), office: office.value || null });
      log.innerHTML = '';
      for (const x of out.saved || []) log.append(el('li', { class: 'ok' }, `✓ ${x.title}${x.action === 'there' ? ` (${Y('there')})` : ''}`));
      for (const x of out.missing || []) log.append(el('li', { class: 'err' }, `✖ ${Y('missing', { title: x.title, min: Math.round((x.seconds || 0) / 60) })}`));
      for (const x of out.failed || []) log.append(el('li', { class: 'err' }, `✗ ${x.title}: ${x.error}`));
      importGo.disabled = false;
      const n = (out.saved || []).filter((x) => x.action !== 'there').length;
      say(out.ok ? Y('imported', { n, missing: (out.missing || []).length }) : out.error || '?', !!out.ok);
      if (!shown.video) show();
    };
    article.onclick = async () => {
      if (!shown?.playlist) return;
      article.disabled = true;
      const sources = shown.videos.filter((v) => checks.get(v.id)?.checked && v.entry).map((v) => v.entry);
      const out = await api('/v1/knowledge/generate', { kind: 'article', playlist: shown.playlist.url, sources, text: direction.value.trim() || shown.playlist.title });
      article.disabled = false;
      say(out.ok ? Y('asked') : out.error || '?', !!out.ok);
    };
    const row = (label, input) => el('label', { class: 'b-field' }, el('span', {}, label), input);
    box.append(
      el('h3', {}, Y('title')),
      el('p', { class: 'fl-dim' }, Y('hint')),
      account,
      el('div', { class: 'ar-form' }, status.connected ? row(Y('mine'), mine) : null, row(Y('url'), el('div', { class: 'ar-row' }, url, load)), row(A('office'), office)),
      table,
      el('div', { class: 'ar-row' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => show_(st.current?.id || null) }, A('back')), importGo),
      log,
      el('div', { class: 'ar-form' }, el('label', { class: 'note' }, el('span', {}, Y('direction')), direction)),
      el('div', { class: 'ar-row' }, article),
    );
    url.focus();
  }
  const show_ = (id) => show(id);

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
    st.view = 'ask';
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
    box.append(el('div', { class: 'ar-form' },
      el('label', { class: 'b-field' }, el('span', {}, A('kind')), kind),
      el('label', { class: 'note' }, el('span', {}, A('describe')), text),
      el('label', { class: 'b-field' }, el('span', {}, A('agent')), targets.length ? agent : el('span', { class: 'fl-dim' }, A('noTargets'))),
      el('div', { class: 'ar-row' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => show(st.current?.id || null) }, A('back')), go)));
    text.focus();
  }

  return {
    open,
    /** The archive changed (over WebSocket): the list is reloaded if it is open. */
    refresh() { if (dialog.open) load(); },
  };
}
