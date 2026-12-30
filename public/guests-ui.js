// Inviting, in the web view (server/domain/guests.js): yourself from another office of yours, somebody you work with, or
// somebody from outside; which of your characters they may ask, and the link to send them. What they ask waits here for your yes, and in the banner at the top (`attention`). What a
// guest writes is only ever put on the page as text.

import { h, sheetDialog } from './dom.js';
import { t } from './i18n.js';
import { netError } from './net.js';

const G = (k, v) => t(`guests.ui.${k}`, v);
const api = (method, path = '', body) => fetch(`/v1/invitations${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

/** @param onChange  () => what waits for you changed · @param make  () => making a character to lend */
export function createGuests({ onChange = () => {}, make = () => {} } = {}) {
  const box = sheetDialog({ id: 'invite', app: 'invite', who: 'manager', className: 'orgs-dlg', title: () => `🤝 ${G('title')}`, closeLabel: () => t('settings.close') });
  const st = { invitations: [], asks: [], offers: [], orgs: [], projects: [], org: '', above: true, outside: false, page: 'list', link: null, role: 'mate', draft: {}, id: null };
  const problem = h('p', { class: 'b-problem', role: 'status' });
  const button = (text, onclick, cls = 'btn') => h('button', { type: 'button', class: cls, text, onclick });

  async function load() {
    const [out, work] = await Promise.all([api('GET'), fetch('/v1/organizations').then((r) => r.json()).catch(() => ({}))]);
    Object.assign(st, { orgs: work.orgs || [], projects: work.projects || [] });
    if (!st.orgs.some((o) => o.id === st.org)) st.org = st.orgs[0]?.id || '';
    if (out.ok) { const { invitations, asks, offers, outside } = out; Object.assign(st, { invitations, asks, offers, outside }); onChange(); }
    return out;
  }
  const act = (fn) => async () => {
    problem.textContent = '';
    const out = await fn();
    if (!out) return;
    if (!out.ok) { problem.textContent = out.error || '?'; return; }
    if (out.link) Object.assign(st, { page: 'link', link: out, draft: {} });
    else if (st.page === 'edit') st.page = 'list';
    await load();
    render();
  };
  const decide = (a, how) => act(() => api('POST', `/asks/${a.id}/${how}`));
  const go = (page) => () => { Object.assign(st, { page, draft: {} }); problem.textContent = ''; render(); };
  /** A box that keeps what was written in it while the rest of the form changes. */
  const kept = (key, attrs) => h('input', { type: 'text', maxlength: 60, ...attrs, value: st.draft[key] ?? attrs.value ?? '', oninput: (e) => { st.draft[key] = e.target.value; } });
  const ticked = (key, first = false) => h('input', { type: 'checkbox', checked: st.draft[key] ?? first, onchange: (e) => { st.draft[key] = e.target.checked; } });

  const askCard = (a) => h('article', { class: 'guest-ask' }, h('b', { text: G('asks', { guest: a.guest, name: a.name }) }), h('p', { text: a.text }),
    h('div', { class: 'rq-options' }, button(G('yes'), decide(a, 'accept')), button(G('no'), decide(a, 'decline'), 'btn ghost')));

  const inviteRow = (i) => h('li', {}, h('details', { class: 'orgs-more' },
    h('summary', {}, h('b', { text: i.name }), ` · ${i.open ? [i.role === 'me' ? G('everyone') : [...i.who.map((c) => (c.gone ? G('notLent', { name: c.name }) : c.name)), ...st.orgs.filter((o) => o.members.some((m) => m.character === `person:${i.id}`)).map((o) => G('isIn', { name: o.name }))].join(', '), i.seen ? G('seen', { at: new Date(i.seen).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : G('notYet')].join(' · ') : G('closed')}`),
    sees(i),
    h('div', { class: 'rq-options' },
      i.open ? button(G('edit'), () => { st.id = i.id; go('edit')(); }, 'btn ghost') : null,
      button(G('newLink'), act(() => (confirm(G('newLinkAsk', { name: i.name })) ? api('POST', `/${i.id}/link`) : null)), 'btn ghost'),
      i.open ? button(G(i.auto ? 'askMe' : 'dontAskMe'), act(() => (i.auto || confirm(G('autoAsk', { name: i.name })) ? api('PATCH', `/${i.id}`, { auto: !i.auto }) : null)), 'btn ghost') : null,
      i.open ? button(G('close'), act(() => api('POST', `/${i.id}/close`)), 'btn ghost') : button(G('remove'), act(() => (confirm(G('removeAsk', { name: i.name })) ? api('DELETE', `/${i.id}`) : null)), 'btn ghost'))));

  /** Whom they may ask, for what: { fields, grants() }. `had`: what they were given before, that stays theirs whether or not it is lent now. */
  function lending(had = []) {
    const old = (c, a) => had.some((g) => g.character === c && g.can.includes(a));
    const gone = had.filter((g) => !st.offers.some((c) => c.id === g.character)).map((g) => ({ c: { id: g.character, name: G('notLent', { name: g.name }), icon: '', can: [] }, can: g.can.map((id) => ({ a: { id }, on: { checked: true } })), first: true }));
    // (who can do several things opens them when ticked, all of them in: you take out what you do not lend)
    const who = [...st.offers.map((c) => { const first = had.some((g) => g.character === c.id); return { c, first, can: c.can.map((a) => ({ a, on: ticked(`${c.id} ${a.id}`, !first || old(c.id, a.id)) })) }; }), ...gone].map((x) => {
      const on = ticked(x.c.id, x.first), parts = x.c.can.length > 1 ? h('div', { class: 'guest-can', hidden: !on.checked }, x.can.map(({ a, on: one }) => h('label', {}, one, h('span', { text: a.label })))) : null;
      if (parts) on.addEventListener('change', () => { parts.hidden = !on.checked; });
      return { ...x, on, parts };
    });
    return {
      fields: who.length ? [h('fieldset', { class: 'guest-who' }, h('legend', { text: G('who') }), who.flatMap(({ c, on, parts }) => [h('label', {}, on, h('span', {}, h('b', { text: `${c.icon} ${c.name}`.trim() }), h('small', { text: c.can.map((a) => a.label).join(' · ') }))), parts]))]
        : [h('p', { class: 'muted orgs-note', text: G('nobodyToLend') }), button(G('makeOne'), () => { box.close(); make(); }, 'orgs-quiet')],
      grants: () => who.filter((x) => x.on.checked).map(({ c, can }) => ({ character: c.id, can: can.filter((x) => x.on.checked).map((x) => x.a.id) })),
    };
  }

  /** What was given, changed: the link stays the same. */
  function edit(i) {
    const name = kept('name', { value: i.name }), perDay = h('input', { type: 'number', min: 1, max: 100, value: st.draft.perDay ?? i.perDay, oninput: (e) => { st.draft.perDay = e.target.value; } }), lent = i.role === 'me' ? null : lending(i.grants.map((g) => ({ ...g, name: i.who.find((w) => w.character === g.character)?.name || g.character })));
    box.body.replaceChildren(h('label', { class: 'note' }, h('span', { text: G('name') }), name), ...(lent ? [...lent.fields, h('label', { class: 'note' }, h('span', { text: G('perDay') }), perDay)] : []), problem);
    box.foot.replaceChildren(button(G('back'), go('list'), 'btn ghost'), button(G('save'), act(() => api('PATCH', `/${i.id}`, { name: name.value, ...(lent ? { grants: lent.grants(), perDay: Number(perDay.value) } : {}) }))));
  }

  /** Exactly what that person sees of your work now: the same the office tells them. */
  const sees = (i) => (i.role !== 'mate' || !i.open ? null : h('div', { class: 'guest-sees' }, h('b', { text: G('seesNow', { name: i.name }) }), i.sees.length ? h('ul', {}, i.sees.slice(0, 8).map((x) => h('li', { text: [x.place, x.what, x.now ? G('now') : new Date(x.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ') })), i.sees.length > 8 ? h('li', { text: G('andMore', { n: i.sees.length - 8 }) }) : null) : h('p', { text: G('seesNothing') })));

  function form() {
    const lent = lending(), name = kept('name', { placeholder: G('nameHint') });
    const me = st.role === 'me', mate = st.role === 'mate';
    // somebody from your work has a place in your organization, and that says what they see (server/domain/orgs.js)
    const org = st.orgs.find((o) => o.id === st.org) || null, fresh = kept('org', { placeholder: G('orgHint') }), title = kept('title', { placeholder: G('titleHint') });
    const pick = h('select', { onchange: (e) => { st.org = e.target.value; render(); } }, st.orgs.map((o) => h('option', { value: o.id, selected: o.id === st.org, text: o.name })), h('option', { value: '', selected: !org, text: G('orgNew') }));
    const side = (above) => h('label', {}, h('input', { type: 'radio', name: 'guest-side', checked: st.above === above, onchange: () => { st.above = above; } }), h('span', {}, h('b', { text: G(above ? 'above' : 'beside') }), h('small', { text: G(above ? 'aboveSees' : 'besideSees') })));
    const shown = st.projects.map((p) => ({ p, on: ticked(p.id) }));
    const place = () => (mate ? { title: title.value, above: st.above, ...(org ? { org: org.id } : { new: fresh.value, projects: shown.filter((x) => x.on.checked).map((x) => x.p.id) }) } : null);
    const looks = !mate ? [] : [st.orgs.length ? h('label', { class: 'note' }, h('span', { text: G('org') }), pick) : null, org ? null : h('label', { class: 'note' }, h('span', { text: G(st.orgs.length ? 'orgName' : 'org') }), fresh),
      h('fieldset', { class: 'guest-who' }, h('legend', { text: G('side') }), side(true), side(false)),
      h('label', { class: 'note' }, h('span', { text: G('jobTitle') }), title),
      org ? h('p', { class: 'muted orgs-note', text: org.projects.length ? G('orgProjects', { list: org.projects.map((p) => p.name).join(', ') }) : G('orgNoProjects') })
        : shown.length ? h('fieldset', { class: 'guest-who' }, h('legend', { text: G('projects') }), shown.map(({ p, on }) => h('label', {}, on, h('span', {}, h('b', { text: p.name }), h('small', { text: p.dir }))))) : null].filter(Boolean);
    if (me && !name.value) name.value = G('meName');
    const kinds = h('fieldset', { class: 'guest-who' }, h('legend', { text: G('kind') }), ['mate', 'guest', 'me'].map((r) => h('label', {}, h('input', { type: 'radio', name: 'guest-kind', checked: st.role === r, onchange: () => { if (st.draft.name === G('meName')) delete st.draft.name; st.role = r; render(); } }), h('span', {}, h('b', { text: G(`role.${r}`) }), h('small', { text: G(`does.${r}`) })))));
    box.body.replaceChildren(kinds, h('label', { class: 'note' }, h('span', { text: G(me ? 'nameMe' : 'name') }), name),
      ...looks, ...(me ? [] : lent.fields),
      h('p', { class: 'muted orgs-note', text: G(me ? 'meNote' : 'youDecide') }), problem);
    box.foot.replaceChildren(...[st.invitations.length ? button(G('back'), go('list'), 'btn ghost') : null,
      button(G('make'), act(() => api('POST', '', { role: st.role, name: name.value, place: place(), grants: me ? [] : lent.grants() })))].filter(Boolean));
    if (!me) name.focus();
  }

  function linkPage() {
    const link = h('input', { type: 'text', readonly: true, value: st.link.link, 'aria-label': G('link'), onfocus: (e) => e.target.select() });
    const copy = button(G('copy'), async () => { try { await navigator.clipboard.writeText(st.link.link); copy.textContent = G('copied'); } catch { link.focus(); } });
    box.body.replaceChildren(h('p', { text: G(st.link.invitation.role === 'guest' ? 'linkFor' : st.link.invitation.role === 'me' ? 'linkMe' : 'linkMate', { name: st.link.invitation.name }) }), link, h('p', { class: 'muted orgs-note', text: G('once') }), st.link.outside ? '' : h('p', { class: 'guest-here', text: G('onlyHere') }));
    box.foot.replaceChildren(button(G('done'), go('list'), 'btn ghost'), copy);
  }

  function render() {
    if (!box.isOpen) return;
    if (st.page === 'link') return linkPage();
    const one = st.page === 'edit' && st.invitations.find((i) => i.id === st.id);
    if (one) return edit(one);
    if (st.page === 'form' || !st.invitations.length) return form();
    box.body.replaceChildren(...st.asks.map(askCard), h('ul', { class: 'orgs-tree' }, st.invitations.map(inviteRow)), problem);
    box.foot.replaceChildren(button(G('another'), go('form')));
  }

  return {
    /** Inviting somebody from your work to an organization. */
    async invite(org) { box.open(); Object.assign(st, { page: 'form', role: 'mate', draft: {}, org }); problem.textContent = ''; await load(); render(); },
    async open() { box.open(); Object.assign(st, { page: 'list', draft: {} }); problem.textContent = ''; const out = await load(); if (!out.ok) problem.textContent = out.error; render(); },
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
