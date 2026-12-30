// Your other offices in the web view (server/domain/peers.js): which there are, how things are in each one and whom you may
// ask there. One thing to do in sight, connecting one: you paste the link that was made there (public/guests-ui.js) and say
// what you call it. Its people are in your Contacts like anyone else. All that comes from there is only put here as text.

import { h, sheetDialog } from './dom.js';
import { t } from './i18n.js';
import { netError } from './net.js';

const P = (k, v) => t(`peers.ui.${k}`, v);
const api = (method, path = '', body) => fetch(`/v1/peers${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

/** @param talk  (character) => opens the conversation with someone · @param onChange  () => how they are changed */
export function createPeers({ talk, onChange = () => {} }) {
  const box = sheetDialog({ id: 'peers', app: 'peers', who: 'manager', className: 'orgs-dlg', title: () => `🌐 ${P('title')}`, closeLabel: () => t('settings.close') });
  const st = { offices: [], page: 'list', id: null };
  const problem = h('p', { class: 'b-problem', role: 'status' });
  const button = (text, onclick, cls = 'btn') => h('button', { type: 'button', class: cls, text, onclick });
  const go = (page, id = null) => () => { Object.assign(st, { page, id }); problem.textContent = ''; render(); };
  const field = (label, input) => h('label', { class: 'note' }, h('span', { text: label }), input);

  async function load() { const out = await api('GET'); if (out.offices) { st.offices = out.offices; onChange(); } return out; }
  /** Does something, once, and draws what is left. */
  const act = (fn) => async (e) => {
    const b = e.currentTarget;
    problem.textContent = '';
    b.disabled = true;
    const out = await fn();
    b.disabled = false;
    if (!out) return;
    if (!out.ok) { problem.textContent = out.error || '?'; return; }
    await load();
    go('list')();
  };

  const ago = (at) => { const m = Math.round((Date.now() - at) / 60_000); return m < 1 ? P('now') : m < 60 ? P('minutes', { n: m }) : new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const state = (o) => (o.problem ? P(`problem.${o.problem}`, { at: ago(o.seen) }) : [P(`role.${o.role}`), o.waits ? P('waits', { n: o.waits }) : ''].filter(Boolean).join(' · '));

  const line = (x) => h('li', {}, h('b', { text: x.place }), h('span', { text: [x.what, x.now ? P('now') : ago(x.at)].filter(Boolean).join(' · ') }));
  const card = (o) => h('article', { class: 'peer' },
    h('header', {}, h('b', { text: o.name }), h('span', { class: o.problem ? 'peer-off' : '', text: state(o) })),
    o.problem || o.role === 'guest' ? null : h('div', {}, h('h3', { text: P('doing') }), o.doing.length ? [h('ul', {}, o.doing.slice(0, 6).map(line)), o.doing.length > 6 ? h('details', { class: 'orgs-more' }, h('summary', { text: P('before', { n: o.doing.length - 6 }) }), h('ul', {}, o.doing.slice(6).map(line))) : null] : h('p', { text: P('quiet') })),
    o.problem ? null : o.characters.length ? h('div', {}, h('h3', { text: P('people') }), h('div', { class: 'peer-people' }, o.characters.map((c) => h('button', { type: 'button', class: 'btn ghost', disabled: !c.ready, title: c.does, text: `${c.icon} ${c.name}`.trim(), onclick: () => { box.close(); talk(c.id); } })))) : h('p', { text: P('nobody') }),
    h('details', { class: 'orgs-more' }, h('summary', { text: P('more') }), h('div', { class: 'rq-options' }, button(P('newLink'), go('form', o.id), 'btn ghost'),
      button(P('leave'), act(() => (confirm(P('leaveAsk', { name: o.name })) ? api('DELETE', `/${o.id}`) : null)), 'btn ghost'))));

  function form() {
    const old = st.offices.find((o) => o.id === st.id);
    const link = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://…/g/#…' }), name = h('input', { type: 'text', maxlength: 40, placeholder: P('nameHint'), value: old?.name || '' });
    box.body.replaceChildren(h('p', { class: 'orgs-note', text: P('how') }), field(P('link'), link), field(P('name'), name), problem);
    box.foot.replaceChildren(...[st.offices.length ? button(P('back'), go('list'), 'btn ghost') : null,
      button(P('connect'), act(() => api(old ? 'PATCH' : 'POST', old ? `/${old.id}` : '', { link: link.value, name: name.value })))].filter(Boolean));
    link.focus();
  }

  function render() {
    if (!box.isOpen) return;
    if (st.page === 'form' || !st.offices.length) return form();
    box.body.replaceChildren(...st.offices.map(card), problem);
    box.foot.replaceChildren(button(P('another'), go('form')));
  }

  return {
    async open() { box.open(); Object.assign(st, { page: 'list', id: null }); problem.textContent = ''; const out = await load(); if (!out.offices) problem.textContent = out.error || '?'; render(); },
    async refresh() { await load(); if (box.isOpen && st.page === 'list' && st.offices.length) render(); },
    load,
    /** Whom you may ask there, for the contacts. */
    people: () => st.offices.flatMap((o) => o.characters.map((c) => ({ id: c.id, name: c.name, title: `${o.name}${c.does ? ` · ${c.does}` : ''}`, now: '', busy: false, waits: false, can: !o.problem && c.ready }))),
  };
}
