// Inviting people from outside, in the web view (server/domain/guests.js): who, which of your characters they may ask,
// and the link to send them. What they ask waits here for your yes, and in the banner at the top (`attention`). What a
// guest writes is only ever put on the page as text.

import { h, sheetDialog } from './dom.js';
import { t } from './i18n.js';
import { netError } from './net.js';

const G = (k, v) => t(`guests.ui.${k}`, v);
const api = (method, path = '', body) => fetch(`/v1/invitations${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

/** @param onChange  () => what waits for you changed */
export function createGuests({ onChange = () => {} } = {}) {
  const box = sheetDialog({ id: 'invite', app: 'invite', who: 'manager', className: 'orgs-dlg', title: () => `🤝 ${G('title')}`, closeLabel: () => t('settings.close') });
  const st = { invitations: [], asks: [], offers: [], outside: false, page: 'list', link: null };
  const problem = h('p', { class: 'b-problem', role: 'status' });
  const button = (text, onclick, cls = 'btn') => h('button', { type: 'button', class: cls, text, onclick });

  async function load() { const out = await api('GET'); if (out.ok) { const { invitations, asks, offers, outside } = out; Object.assign(st, { invitations, asks, offers, outside }); onChange(); } return out; }
  const act = (fn) => async () => {
    problem.textContent = '';
    const out = await fn();
    if (!out) return;
    if (!out.ok) { problem.textContent = out.error || '?'; return; }
    if (out.link) Object.assign(st, { page: 'link', link: out });
    await load();
    render();
  };
  const decide = (a, how) => act(() => api('POST', `/asks/${a.id}/${how}`));
  const go = (page) => () => { st.page = page; problem.textContent = ''; render(); };

  const askCard = (a) => h('article', { class: 'guest-ask' }, h('b', { text: G('asks', { guest: a.guest, name: a.name }) }), h('p', { text: a.text }),
    h('div', { class: 'rq-options' }, button(G('yes'), decide(a, 'accept')), button(G('no'), decide(a, 'decline'), 'btn ghost')));

  const inviteRow = (i) => h('li', {}, h('details', { class: 'orgs-more' },
    h('summary', {}, h('b', { text: i.name }), ` · ${i.open ? i.who.map((c) => c.name).join(', ') : G('closed')}`),
    h('div', { class: 'rq-options' },
      button(G('newLink'), act(() => (confirm(G('newLinkAsk', { name: i.name })) ? api('POST', `/${i.id}/link`) : null)), 'btn ghost'),
      i.open ? button(G(i.auto ? 'askMe' : 'dontAskMe'), act(() => (i.auto || confirm(G('autoAsk', { name: i.name })) ? api('PATCH', `/${i.id}`, { auto: !i.auto }) : null)), 'btn ghost') : null,
      i.open ? button(G('close'), act(() => api('POST', `/${i.id}/close`)), 'btn ghost') : button(G('remove'), act(() => (confirm(G('removeAsk', { name: i.name })) ? api('DELETE', `/${i.id}`) : null)), 'btn ghost'))));

  function form() {
    const name = h('input', { type: 'text', maxlength: 60, placeholder: G('nameHint') });
    // (who can do several things opens them when ticked, all of them in: you take out what you do not lend)
    const who = st.offers.map((c) => {
      const can = c.can.map((a) => ({ a, on: h('input', { type: 'checkbox', checked: true }) }));
      const parts = c.can.length > 1 ? h('div', { class: 'guest-can', hidden: true }, can.map(({ a, on }) => h('label', {}, on, h('span', { text: a.label })))) : null;
      return { c, can, parts, on: h('input', { type: 'checkbox', onchange: (e) => { if (parts) parts.hidden = !e.target.checked; } }) };
    });
    box.body.replaceChildren(h('label', { class: 'note' }, h('span', { text: G('name') }), name),
      h('fieldset', { class: 'guest-who' }, h('legend', { text: G('who') }), who.flatMap(({ c, on, parts }) => [h('label', {}, on, h('span', {}, h('b', { text: `${c.icon} ${c.name}`.trim() }), h('small', { text: c.can.map((a) => a.label).join(' · ') }))), parts])),
      h('p', { class: 'muted orgs-note', text: G('youDecide') }), problem);
    box.foot.replaceChildren(...[st.invitations.length ? button(G('back'), go('list'), 'btn ghost') : null,
      button(G('make'), act(() => api('POST', '', { name: name.value, grants: who.filter((x) => x.on.checked).map(({ c, can }) => ({ character: c.id, can: can.filter((x) => x.on.checked).map((x) => x.a.id) })) })))].filter(Boolean));
    name.focus();
  }

  function linkPage() {
    const link = h('input', { type: 'text', readonly: true, value: st.link.link, 'aria-label': G('link'), onfocus: (e) => e.target.select() });
    const copy = button(G('copy'), async () => { try { await navigator.clipboard.writeText(st.link.link); copy.textContent = G('copied'); } catch { link.focus(); } });
    box.body.replaceChildren(h('p', { text: G('linkFor', { name: st.link.invitation.name }) }), link, h('p', { class: 'muted orgs-note', text: G('once') }), st.link.outside ? '' : h('p', { class: 'guest-here', text: G('onlyHere') }));
    box.foot.replaceChildren(button(G('done'), go('list'), 'btn ghost'), copy);
  }

  function render() {
    if (!box.isOpen) return;
    if (st.page === 'link') return linkPage();
    if (!st.offers.length && !st.invitations.length) { box.body.replaceChildren(h('p', { text: G('noOffers') }), problem); box.foot.replaceChildren(button(G('done'), () => box.close())); return; }
    if (st.page === 'form' || !st.invitations.length) return form();
    box.body.replaceChildren(...st.asks.map(askCard), h('ul', { class: 'orgs-tree' }, st.invitations.map(inviteRow)), problem);
    box.foot.replaceChildren(button(G('another'), go('form')));
  }

  return {
    async open() { box.open(); st.page = 'list'; problem.textContent = ''; const out = await load(); if (!out.ok) problem.textContent = out.error; render(); },
    async refresh() { await load(); if (box.isOpen && st.page === 'list' && st.invitations.length) render(); },
    get waiting() { return st.asks.length; },
    /** What waits for your yes, for the banner. */
    attention() {
      return st.asks.map((a) => ({ key: `g:${a.id}`, who: a.guest, what: G('wants', { name: a.name, text: a.text.replace(/\s+/g, ' ').slice(0, 140) }), since: a.at, label: t('attention.see'), go: () => this.open(),
        acts: [{ label: G('yes'), run: () => this.settle(a, 'accept') }, { label: G('no'), quiet: true, run: () => this.settle(a, 'decline') }] }));
    },
    /** Your answer from the banner; one that could not start says why in the dialog. */
    async settle(a, how) { const out = await api('POST', `/asks/${a.id}/${how}`); if (!out.ok) { await this.open(); problem.textContent = out.error || '?'; } else await this.refresh(); },
  };
}
