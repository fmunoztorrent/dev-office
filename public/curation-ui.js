// The knowledge loop's proposals in the web view (server/curation.js): the 💡 chip in the HUD lists
// the proposals the office made while it was idle. Each one: approve (it is saved: a knowledge entry,
// or a guideline into the instructions) or discard (it is never asked again, even rephrased).

import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const S = (k, v) => t(`suggestion.ui.${k}`, v);

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return e;
}

const clip = (s, n) => { const x = String(s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
const KIND_ICON = { note: '📝', decision: '✅', doc: '📄', term: '📖', guideline: '📋' };

/**
 * @param getSuggestions () => every suggestion (they arrive over WebSocket)
 * @param office        () => the office being watched (its id)
 */
export function createCuration({ getSuggestions = () => [], office = () => 'main' }) {
  const dialog = $('suggestions');
  const api = (path, method = 'POST') => fetch(path, { method }).then((r) => r.json()).catch(() => ({ ok: false, error: S('offline') }));
  const say = (text, bad = false) => { $('sg-msg').textContent = text || ''; $('sg-msg').classList.toggle('muted', !bad); };
  const mine = () => getSuggestions().filter((s) => (s.office || 'main') === office() && s.status === 'pending');

  $('sg-close').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  function open() {
    if (!dialog.open) dialog.showModal();
    render();
  }

  function render() {
    const list = mine();
    const box = $('sg-list');
    box.replaceChildren();
    if (!list.length) { box.append(el('li', { class: 'sg-empty' }, t('suggestion.empty'))); }
    for (const s of list) {
      const to = s.kind === 'guideline' ? S('toInstructions') : S('toArchive');
      const item = el('li', { class: `sg-item k-${s.kind}` },
        el('div', { class: 'sg-head' },
          el('span', { class: 'sg-kind' }, `${KIND_ICON[s.kind] || '📝'} ${t(`suggestionKind.${s.kind}`)}`),
          el('span', { class: 'sg-to' }, to),
          el('span', { class: 'sg-btns' },
            el('button', { type: 'button', class: 'btn', onclick: async () => { const r = await api(`/v1/suggestions/${s.id}/approve`); if (!r.ok) { say(r.error, true); return; } say(S('approved', { title: clip(s.title, 60) })); } }, t('suggestion.approve')),
            el('button', { type: 'button', class: 'btn ghost', onclick: async () => { const r = await api(`/v1/suggestions/${s.id}/discard`); if (!r.ok) { say(r.error, true); return; } say(S('discarded', { title: clip(s.title, 60) })); } }, t('suggestion.discard')))),
        el('div', { class: 'sg-title' }, clip(s.title, 300)),
        s.rationale ? el('div', { class: 'sg-why' }, clip(s.rationale, 200)) : null,
        s.body ? el('div', { class: 'sg-body' }, clip(s.body, 400)) : null);
      box.append(item);
    }
    const pend = mine().length;
    $('sg-approve-all').disabled = !pend;
    $('sg-discard-all').disabled = !pend;
  }

  $('sg-approve-all').onclick = async () => { const ids = mine().map((s) => s.id); let n = 0; for (const id of ids) { const r = await api(`/v1/suggestions/${id}/approve`); if (r.ok) n++; } say(S('approved', { title: `${n}` })); };
  $('sg-discard-all').onclick = async () => { const ids = mine().map((s) => s.id); for (const id of ids) await api(`/v1/suggestions/${id}/discard`); say(t('suggestion.discarded')); };

  return { open, refresh: render, pending: () => mine().filter((s) => s.status === 'pending').length };
}
