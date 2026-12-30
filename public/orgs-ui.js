// The organizations in the web view (server/domain/orgs.js): who is in each one and who reports to whom, as a tree. One
// thing to do in sight, adding someone; a person's title and boss open when you touch them. A character that joins stays
// yours: taking them out only takes them out.

import { h, sheetDialog } from './dom.js';
import { t } from './i18n.js';
import { netError } from './net.js';

const O = (k, v) => t(`orgs.ui.${k}`, v);
const api = (method, path = '', body) => fetch(`/v1/organizations${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

/** @param people  async () => who there is: [{ id, name, icon, title }] · @param invite  (organization id) => inviting somebody from your work to it */
export function createOrgs({ people, invite = () => {} }) {
  const box = sheetDialog({ id: 'orgs', app: 'orgs', who: 'manager', className: 'orgs-dlg', title: () => `👥 ${O('title')}`, closeLabel: () => t('settings.close') });
  const st = { orgs: [], id: null, editing: null, adding: false, naming: false, owning: false, cast: [], projects: [], people: [] };
  const problem = h('p', { class: 'b-problem', role: 'status' });
  const org = () => st.orgs.find((o) => o.id === st.id) || st.orgs[0] || null;

  async function load() { const out = await api('GET'); if (out.ok) Object.assign(st, { orgs: out.orgs, projects: out.projects || [], people: out.people || [] }); else problem.textContent = out.error; }
  /** Does something, and draws what is left. */
  const act = (fn) => async (e) => {
    e?.preventDefault?.();
    problem.textContent = '';
    const out = await fn();
    if (!out) return;
    if (!out.ok) { problem.textContent = out.error || '?'; return; }
    if (out.org) st.id = out.org.id;
    Object.assign(st, { editing: null, adding: false, naming: false, owning: false });
    await load();
    render();
  };
  const button = (text, onclick, cls = 'btn') => h('button', { type: 'button', class: cls, text, onclick });
  const field = (label, input) => h('label', { class: 'note' }, h('span', { text: label }), input);
  const bossPicker = (o, me, chosen) => h('select', {}, h('option', { value: '', text: O('nobody') }), o.members.filter((m) => m.character !== me).map((m) => h('option', { value: m.character, selected: m.character === chosen, text: m.name })));
  const back = () => { Object.assign(st, { editing: null, adding: false, naming: false, owning: false }); problem.textContent = ''; render(); };

  function naming(o) {
    const name = h('input', { type: 'text', maxlength: 60, placeholder: O('nameHint'), value: o?.name || '' });
    box.body.replaceChildren(field(O('name'), name), problem);
    box.foot.replaceChildren(...[st.orgs.length ? button(O('back'), back, 'btn ghost') : null, button(O(o ? 'save' : 'create'), act(() => (o ? api('PATCH', `/${o.id}`, { name: name.value }) : api('POST', '', { name: name.value }))))].filter(Boolean));
    name.focus();
  }

  function adding(o) {
    const inviting = button(O('invite'), () => { box.close(); invite(o.id); }, 'orgs-quiet');
    const free = [...st.people.map((p) => ({ ...p, title: O('person') })), ...st.cast].filter((c) => !o.members.some((m) => m.character === c.id));
    if (!free.length) { box.body.replaceChildren(h('p', { text: O('allIn') }), inviting); box.foot.replaceChildren(button(O('back'), back)); return; }
    const who = h('select', {}, free.map((c) => h('option', { value: c.id, text: `${c.name} · ${c.title}` })));
    const title = h('input', { type: 'text', maxlength: 60, placeholder: O('roleHint') }), boss = bossPicker(o, null, o.tree[0]?.character);
    box.body.replaceChildren(field(O('who'), who), inviting, field(O('role'), title), o.members.length ? field(O('boss'), boss) : '', h('p', { class: 'muted orgs-note', text: O('stillYours') }), problem);
    box.foot.replaceChildren(button(O('back'), back, 'btn ghost'), button(O('add'), act(() => api('POST', `/${o.id}/members`, { character: who.value, title: title.value, reportsTo: o.members.length ? boss.value || null : null }))));
  }

  function editing(o, m) {
    const path = `/${o.id}/members/${encodeURIComponent(m.character)}`;
    const title = h('input', { type: 'text', maxlength: 60, placeholder: O('roleHint'), value: m.title }), boss = bossPicker(o, m.character, m.reportsTo);
    box.body.replaceChildren(h('h3', { class: 'orgs-who', text: m.name }), field(O('role'), title), field(O('boss'), boss), button(O('leave'), act(() => api('DELETE', path)), 'orgs-quiet'), h('p', { class: 'muted orgs-note', text: O(m.character.startsWith('person:') ? 'leavePerson' : 'leaveNote') }), problem);
    box.foot.replaceChildren(button(O('back'), back, 'btn ghost'), button(O('save'), act(() => api('PATCH', path, { title: title.value, reportsTo: boss.value || null }))));
  }

  /** Which projects are the organization's: whoever is above you in it sees what you work on there. */
  function owning(o) {
    const all = st.projects.map((p) => ({ p, on: h('input', { type: 'checkbox', checked: o.projects.some((x) => x.id === p.id) }) }));
    box.body.replaceChildren(h('fieldset', { class: 'guest-who' }, h('legend', { text: O('projects') }), all.length ? all.map(({ p, on }) => h('label', {}, on, h('span', {}, h('b', { text: p.name }), h('small', { text: p.dir })))) : h('p', { text: O('noProjects') })), h('p', { class: 'muted orgs-note', text: O('projectsNote') }), problem);
    box.foot.replaceChildren(button(O('back'), back, 'btn ghost'), button(O('save'), act(() => api('PATCH', `/${o.id}`, { projects: all.filter((x) => x.on.checked).map((x) => x.p.id) }))));
  }

  const branch = (list) => h('ul', { class: 'orgs-tree' }, list.map((m) => h('li', {},
    h('button', { type: 'button', class: 'orgs-member', onclick: () => { st.editing = m.character; render(); } }, h('b', { text: m.name }), h('span', { text: m.gone ? O('gone') : m.title || O('noRole') }), m.sees ? h('span', { class: 'orgs-sees', text: `👁 ${O(m.sees === 'work' ? 'seesWork' : 'seesMoves')}` }) : null),
    m.reports.length ? branch(m.reports) : null)));

  function render() {
    if (!box.isOpen) return;
    const o = org();
    if (!o || st.naming) return naming(st.naming === 'edit' ? o : null);
    if (st.adding) return adding(o);
    if (st.owning) return owning(o);
    const m = o.members.find((x) => x.character === st.editing);
    if (m) return editing(o, m);
    const pick = st.orgs.length > 1 ? h('select', { 'aria-label': O('title'), onchange: (e) => { st.id = e.target.value; render(); } }, st.orgs.map((x) => h('option', { value: x.id, selected: x.id === o.id, text: x.name }))) : h('h3', { class: 'orgs-who', text: o.name });
    box.body.replaceChildren(pick, o.members.length ? branch(o.tree) : h('p', { text: O('empty') }),
      h('button', { type: 'button', class: 'orgs-member orgs-projects', onclick: () => { st.owning = true; render(); } }, h('b', { text: O('projects') }), h('span', { text: o.projects.map((p) => (p.gone ? O('gone') : p.name)).join(', ') || O('pickProjects') })),
      h('details', { class: 'orgs-more' }, h('summary', { text: O('more') }), h('div', { class: 'rq-options' }, button(O('rename'), () => { st.naming = 'edit'; render(); }, 'btn ghost'), button(O('another'), () => { st.naming = 'new'; render(); }, 'btn ghost'),
        button(O('remove'), act(() => (confirm(O('removeAsk', { name: o.name })) ? api('DELETE', `/${o.id}`).then((out) => { st.id = null; return out; }) : null)), 'btn ghost'))), problem);
    box.foot.replaceChildren(button(O('addSomeone'), () => { st.adding = true; render(); }));
  }

  return {
    async open() { box.open(); Object.assign(st, { editing: null, adding: false, naming: false, owning: false }); problem.textContent = ''; const [, cast] = await Promise.all([load(), people()]); st.cast = [{ id: 'you', name: t('events.you'), title: O('you') }, ...cast]; render(); },
    /** Something changed somewhere else: it is drawn again, unless you are in the middle of something. */
    async refresh() { if (!box.isOpen || st.editing || st.adding || st.naming || st.owning) return; await load(); render(); },
  };
}
