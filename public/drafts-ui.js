// A character with code while it is being made (server/workshop.js), drawn inside the characters' dialog
// (public/crew-ui.js): what they will do, what they need from you and the one button of each moment. Making them and
// turning them on is done on the computer; on a phone you see how it goes.

import { t } from './i18n.js';
import { needsForm } from './keys-ui.js';

const W = (k, v) => t(`workshop.ui.${k}`, v);

/** Whether everything can be done from here, said before anything starts. `lacks`: what is missing on the computer. */
export function wayPart({ el, way, lacks = [] }) {
  if (way === 'computer') return el('section', { class: 'crew-way' }, el('p', {}, W('computer')), el('ul', { class: 'crew-lines' }, lacks.map((x) => el('li', {}, x.kind === 'program' ? t('keys.ui.install', { name: x.label }) : x.label))));
  return el('p', { class: 'crew-way' }, W(way === 'now' ? 'now' : 'turnOn'));
}

/**
 * @param d      one of GET /v1/drafts
 * @param board  this is a phone: only how it goes
 * @param api    (method, path, body) → what the office answers
 * @param onOn   (character id) => they work for you now
 */
export function draftView({ el, d, board, api, say, onOn }) {
  const lines = (title, list) => (list.length ? el('section', {}, el('h4', {}, title), el('ul', { class: 'crew-lines' }, list.map((x) => el('li', {}, x)))) : null);
  const act = (label, fn, cls = 'btn') => { const b = el('button', { type: 'button', class: cls }, label); b.onclick = async () => { b.disabled = true; await fn(); b.disabled = false; }; return b; };
  const post = (what) => api('POST', `/v1/drafts/${d.id}/${what}`);
  const form = d.status === 'ready' && !board ? needsForm({ el, plugin: d.id, needs: d, send: api, say }) : null;
  const make = async () => { const out = await post('build'); say(out.ok ? '' : out.error, !out.ok); };
  const turnOn = async () => {
    if (!(await form.save())) return;
    const out = await post('on');
    if (!out.ok) return say(out.error, true);
    say();
    onOn(`plugin:${out.id}`);
  };
  const main = board ? null : d.status === 'planned' ? act(W('build'), make) : d.status === 'failed' ? act(W('fix'), make) : d.status === 'ready' ? act(W('on'), turnOn) : null;
  const can = [...d.uses.map((x) => W(`uses.${x}`)), ...(d.sites.length ? [W('sites', { list: d.sites.join(', ') })] : [])];
  const waits = d.status === 'planned' || d.status === 'failed';
  return el('div', { class: 'lp-view' },
    el('div', { class: 'lp-head' }, el('h3', {}, `${d.look.name} · ${d.name}`), el('span', { class: `lp-status ${{ building: 'running', checking: 'running', failed: 'blocked' }[d.status] || 'paused'}` }, W(`status.${d.status}`))),
    el('p', { class: 'crew-about' }, d.description),
    d.error ? el('p', { class: 'lp-detail-msg blocked' }, d.error) : null,
    lines(t('crew.ui.does'), d.does),
    d.status === 'ready' ? lines(W('can'), can) : null, // (what you allow is in sight when you are about to)
    waits && d.missing.length ? wayPart({ el, way: 'computer', lacks: d.missing }) : null,
    form?.box ? el('section', {}, el('h4', {}, W('needs')), form.box) : null,
    ['building', 'checking'].includes(d.status) ? el('p', { class: 'fl-dim' }, W('building')) : null,
    board && !['building', 'checking'].includes(d.status) ? el('p', { class: 'fl-dim' }, W('kept')) : null,
    main ? el('div', { class: 'lp-btns crew-do' }, main) : null,
    main && waits ? el('p', { class: 'fl-dim' }, W('buildNote')) : null,
    d.details ? el('details', { class: 'crew-more' }, el('summary', {}, W('details')), el('pre', { class: 'draft-log' }, d.details)) : null,
    board ? null : el('div', { class: 'lp-btns' }, act(W('drop'), async () => { if (confirm(W('dropAsk', { name: d.look.name }))) { const out = await api('DELETE', `/v1/drafts/${d.id}`); if (!out.ok) say(out.error, true); } }, 's-mini')));
}
