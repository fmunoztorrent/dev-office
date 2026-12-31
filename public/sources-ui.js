// The network switch (clicking it on the office's wall, or `n`): the data sources (server/sources.js) as cables
// in its ports. A click on a port plugs or unplugs that cable; under it, each source with what it needs from the
// environment (its ${VARIABLE}s, set or not, never their values), who it is shared with, a read to see what
// comes out of it, raw, and the form to add or change one (its fields come from its kind's driver). An antenna (a
// relay on the internet: server/antenna.js) also lists what Claude Duet or a remote session asked the office for,
// to accept (the manager sends it where it goes) or discard: nothing they ask runs by itself.

import { t, getLanguage } from './i18n.js';
import { netError } from './net.js';

const $ = (id) => document.getElementById(id);
const CABLE = { sqlite: '#ffd166', http: '#3f73f0', command: '#06d6a0', mcp: '#c86bfa', file: '#ff7a45', relay: '#7fe7ff' };

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return e;
}

/** A label of a driver ({ en, es } or a string) in the interface's language. */
const said = (l) => (l && typeof l === 'object' ? l[getLanguage()] || l.en || '' : String(l || ''));

/**
 * @param getOffices  () => the company's departments (a source can be for one of them, or for all)
 * @param onChange    (sources) => the list changed (the game redraws its cables; `waiting`: an antenna's requests)
 */
export function createSources({ getOffices = () => [], onChange = () => {} } = {}) {
  const S = (k, v) => t(`sourcesUi.${k}`, v);
  const dialog = $('sources');
  const st = { sources: [], kinds: [], presets: {}, editing: null, preview: null, confirm: null, requests: [], said: {} };
  /** The sources with how many requests each antenna holds (the game's port blinks for them). */
  const changed = () => onChange(st.sources.map((x) => ({ ...x, waiting: st.requests.filter((r) => r.source === x.id).length })));

  $('src-close').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('src-new').onclick = () => edit({});

  async function api(path, { method = 'GET', body } = {}) {
    const r = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const out = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    if (!r.ok || out.ok === false) throw new Error(out.error || `HTTP ${r.status}`);
    return out;
  }

  /** Brings the list (and the kinds the switch offers) from the server. */
  async function load() {
    try {
      const out = await api('/v1/sources');
      st.sources = out.sources || [];
      st.kinds = out.kinds || [];
      st.presets = out.presets || {};
      st.requests = (await api('/v1/antenna').catch(() => ({}))).requests || st.requests;
      changed();
      if (dialog.open) render();
    } catch (e) { if (dialog.open) status(netError(e), 'err'); }
  }
  /** The list as it came over WebSocket ({ type: 'sources' }). */
  function set(list) {
    st.sources = Array.isArray(list) ? list : [];
    changed();
    if (dialog.open && !st.editing) render();
  }
  /** An antenna's requests as they came over WebSocket ({ type: 'antenna' }). */
  function setRequests(list) {
    st.requests = Array.isArray(list) ? list : [];
    changed();
    if (dialog.open && !st.editing) render();
  }

  function open() {
    if (!dialog.open) dialog.showModal();
    st.editing = null;
    st.preview = null;
    render();
    load();
  }

  function status(text, kind = '') { const s = $('src-status'); s.textContent = text || ''; s.className = `src-status ${kind}`; }

  const kindOf = (k) => st.kinds.find((x) => x.kind === k) || { kind: k, icon: '🔌', label: k, fields: [] };

  function render() {
    status('');
    $('src-empty').hidden = st.sources.length > 0;
    // the switch's front: a port per source, its cable in (plugged) or hanging (unplugged)
    $('src-ports').replaceChildren(...st.sources.map((s) => el('button', {
      type: 'button', class: `src-port${s.plugged ? ' on' : ''}${s.last && s.last.ok === false ? ' bad' : ''}`,
      style: `--cable:${CABLE[s.kind] || '#e9ecf5'}`, title: `${s.name} · ${S(s.plugged ? 'unplug' : 'plug')}`,
      'aria-pressed': String(!!s.plugged), 'aria-label': `${s.name}: ${S(s.plugged ? 'plugged' : 'unplugged')}`,
      onclick: () => plug(s),
    }, el('span', { class: 'src-led', 'aria-hidden': 'true' }), el('span', { class: 'src-jack', 'aria-hidden': 'true' }), el('span', { class: 'src-cable', 'aria-hidden': 'true' }))));
    $('src-list').replaceChildren(...st.sources.map(card));
    $('src-form').hidden = !st.editing;
    $('src-list').hidden = !!st.editing;
    $('src-new').hidden = !!st.editing;
    if (st.editing) form();
  }

  function card(s) {
    const k = kindOf(s.kind);
    const office = s.office ? getOffices().find((o) => o.id === s.office)?.name || s.office : S('allDepartments');
    const missing = (s.needs || []).filter((n) => !n.set);
    const preview = st.preview?.id === s.id ? st.preview : null;
    return el('li', { class: `src-card${s.plugged ? '' : ' off'}` },
      el('div', { class: 'src-top' },
        el('span', { class: 'src-dot', style: `--cable:${CABLE[s.kind] || '#e9ecf5'}`, 'aria-hidden': 'true' }),
        el('b', {}, s.name),
        el('span', { class: 'src-kind' }, `${k.icon} ${said(k.label)}`),
        el('span', { class: 'src-state' }, S(s.plugged ? 'plugged' : 'unplugged'))),
      el('p', { class: 'src-meta' }, [
        S('for', { office }),
        [s.share?.agents && S('shareAgents'), s.share?.plugins && S('sharePlugins')].filter(Boolean).join(' · ') || S('shareNone'),
        s.last ? S(s.last.ok ? 'lastOk' : 'lastBad') : '',
      ].filter(Boolean).join(' · ')),
      s.note ? el('p', { class: 'src-note' }, s.note) : null,
      (s.needs || []).length ? el('p', { class: `src-needs${missing.length ? ' miss' : ''}` }, S('needs'), ...(s.needs || []).map((n) => el('code', { class: n.set ? 'set' : 'unset', title: S(n.set ? 'varSet' : 'varUnset') }, `${n.set ? '●' : '○'} ${n.name}`))) : null,
      el('div', { class: 'src-actions' },
        el('button', { type: 'button', onclick: () => read(s) }, `📖 ${S('read')}`),
        el('button', { type: 'button', onclick: () => edit(s) }, S('edit')),
        el('button', { type: 'button', class: st.confirm === s.id ? 'danger' : '', onclick: () => remove(s) }, st.confirm === s.id ? S('removeSure') : S('remove'))),
      preview ? el('pre', { class: `src-preview${preview.ok ? '' : ' err'}` }, preview.text) : null,
      s.kind === 'relay' ? asked(s) : null);
  }

  /** What came through an antenna asking for work: accept it (to the manager) or discard it. */
  function asked(s) {
    const mine = st.requests.filter((r) => r.source === s.id);
    const said = st.said[s.id];
    return el('div', { class: 'src-requests' },
      el('p', { class: 'src-req-title' }, mine.length ? S('requests', { n: mine.length }) : S('noRequests')),
      ...mine.map((r) => el('div', { class: 'src-req' },
        el('p', {}, el('b', {}, `📡 ${r.from}`), r.project ? el('span', { class: 'src-kind' }, ` · ${r.project}`) : null),
        el('p', { class: 'src-req-text' }, r.text),
        el('div', { class: 'src-actions' },
          el('button', { type: 'button', onclick: () => decide(s, r, false) }, S('discard')),
          el('button', { type: 'button', class: 'primary', onclick: () => decide(s, r, true) }, `✔ ${S('accept')}`)))),
      said ? el('p', { class: `src-req-said${said.ok ? '' : ' err'}` }, said.text) : null);
  }

  async function decide(s, r, accept) {
    try {
      const out = await api(`/v1/antenna/requests/${encodeURIComponent(r.key)}/${accept ? 'accept' : 'discard'}`, { method: 'POST' });
      st.said[s.id] = { ok: true, text: accept ? S('accepted', { target: out.target || '—' }) : S('discarded') };
      st.requests = st.requests.filter((x) => x.key !== r.key);
      changed();
    } catch (e) { st.said[s.id] = { ok: false, text: netError(e) }; }
    render();
  }

  async function plug(s) {
    try {
      await api(`/v1/sources/${s.id}/${s.plugged ? 'unplug' : 'plug'}`, { method: 'POST' });
      await load();
    } catch (e) { status(netError(e), 'err'); }
  }

  async function read(s) {
    st.preview = { id: s.id, ok: true, text: S('reading') };
    render();
    try {
      const out = await api(`/v1/sources/${s.id}/read`, { method: 'POST', body: {} });
      const what = out.rows ? S('rows', { n: out.rows.length }) : '';
      const data = out.rows || out.data;
      const body = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
      st.preview = { id: s.id, ok: true, text: `${what ? `${what}\n` : ''}${String(body ?? '').slice(0, 6000)}${String(body ?? '').length > 6000 ? '\n…' : ''}` };
    } catch (e) {
      st.preview = { id: s.id, ok: false, text: netError(e) };
    }
    render();
  }

  async function remove(s) {
    // a second click confirms: the cable and its settings go (the data it read was never kept)
    if (st.confirm !== s.id) { st.confirm = s.id; render(); return; }
    st.confirm = null;
    try { await api(`/v1/sources/${s.id}`, { method: 'DELETE' }); await load(); } catch (e) { status(netError(e), 'err'); }
  }

  /** Opens the form: a new source ({}) or one to change. */
  function edit(s) {
    st.editing = { id: s.id || null, kind: s.kind || st.kinds[0]?.kind || 'http', name: s.name || '', config: { ...(s.config || {}) }, office: s.office || '', share: { agents: true, plugins: true, ...(s.share || {}) }, note: s.note || '', preset: '' };
    render();
    $('src-f-name').focus();
  }

  function form() {
    const f = st.editing, k = kindOf(f.kind);
    const kindSel = el('select', { id: 'src-f-kind', disabled: !!f.id, onchange: (e) => {
      const v = e.target.value;
      if (v.startsWith('preset:')) {
        const p = st.presets[v.slice(7)];
        Object.assign(f, { kind: p.kind, preset: v.slice(7), name: f.name || p.name, config: { ...p.config, args: (p.config.args || []).join('\n') } });
      } else Object.assign(f, { kind: v, preset: '', config: {} });
      render();
    } },
    ...st.kinds.map((x) => el('option', { value: x.kind, selected: x.kind === f.kind && !f.preset }, `${x.icon} ${said(x.label)}`)),
    ...Object.entries(st.presets).map(([id, p]) => el('option', { value: `preset:${id}`, selected: f.preset === id }, `⌨ ${p.name} (${S('preset')})`)));
    const fields = k.fields.map((fd) => {
      const id = `src-fd-${fd.key}`;
      const value = Array.isArray(f.config[fd.key]) ? f.config[fd.key].join('\n') : f.config[fd.key] ?? '';
      const set = (e) => { f.config[fd.key] = e.target.value; };
      const input = fd.type === 'textarea' ? el('textarea', { id, rows: 3, placeholder: fd.placeholder || '', oninput: set }, String(value))
        : fd.type === 'select' ? el('select', { id, onchange: set }, el('option', { value: '' }, '—'), ...(fd.options || []).map((o) => el('option', { value: o, selected: o === value }, o)))
          : el('input', { id, type: fd.type === 'url' ? 'url' : 'text', value: String(value), placeholder: fd.placeholder || '', oninput: set, required: !!fd.required });
      return el('label', { class: 'src-field', for: id }, el('span', {}, said(fd.label) + (fd.required ? ' *' : '')), input);
    });
    const offices = el('select', { id: 'src-f-office', onchange: (e) => { f.office = e.target.value; } },
      el('option', { value: '' }, S('allDepartments')),
      ...getOffices().map((o) => el('option', { value: o.id, selected: o.id === f.office }, o.name)));
    const check = (key) => el('label', { class: 'src-check' },
      el('input', { type: 'checkbox', checked: !!f.share[key], onchange: (e) => { f.share[key] = e.target.checked; } }),
      S(key === 'agents' ? 'shareAgents' : 'sharePlugins'));
    $('src-form').replaceChildren(
      el('label', { class: 'src-field', for: 'src-f-kind' }, el('span', {}, S('kind')), kindSel),
      el('label', { class: 'src-field', for: 'src-f-name' }, el('span', {}, S('name')), el('input', { id: 'src-f-name', type: 'text', value: f.name, required: true, oninput: (e) => { f.name = e.target.value; } })),
      ...fields,
      el('p', { class: 'src-hint' }, S('secretsHint')),
      el('label', { class: 'src-field', for: 'src-f-office' }, el('span', {}, S('department')), offices),
      el('div', { class: 'src-shares' }, el('span', {}, S('shareWith')), check('agents'), check('plugins')),
      el('label', { class: 'src-field', for: 'src-f-note' }, el('span', {}, S('note')), el('input', { id: 'src-f-note', type: 'text', value: f.note, placeholder: S('notePlaceholder'), oninput: (e) => { f.note = e.target.value; } })),
      el('div', { class: 'src-actions', 'data-form-foot': '' },
        el('button', { type: 'button', onclick: () => { st.editing = null; render(); } }, S('cancel')),
        el('button', { type: 'button', class: 'primary', onclick: save }, S(f.id ? 'save' : 'plugIn'))));
  }

  async function save() {
    const f = st.editing;
    const body = { name: f.name.trim(), kind: f.kind, config: f.config, office: f.office || null, share: f.share, note: f.note };
    try {
      if (f.id) await api(`/v1/sources/${f.id}`, { method: 'PUT', body });
      else await api('/v1/sources', { method: 'POST', body });
      st.editing = null;
      await load();
    } catch (e) { status(netError(e), 'err'); }
  }

  return { open, load, set, setRequests, get list() { return st.sources; }, get requests() { return st.requests; } };
}
