// The recommended tasks: what there is to do, on the card of whoever is free and all together (💡), each with its
// «Assign». They come from the office (server/ideas), which finds them without spending; nothing starts until you
// give one. Another part can offer one of its own for a while (`offer`): the welcome's practice task.
import { t } from './i18n.js';
import { h, sheetDialog } from './dom.js';
import { netError } from './net.js';

const FRESH_MS = 60_000;
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

/**
 * @param office    () => the id of the office you watch
 * @param person    (role) => { name, … } who does that work, or null
 * @param face      (canvas, role) => draws them
 * @param board     () => this is a phone: nothing is set up from it
 * @param onGiven   (role, said, idea) => one was given: they say so
 * @param addProject () => where a project is added
 */
export function createIdeas({ office, person, face, board = () => false, onGiven = () => {}, addProject = () => {} }) {
  const box = sheetDialog({ id: 'ideas', app: 'ideas', who: 'manager', className: 'ideas-dlg', title: () => t('ideas.title'), closeLabel: () => t('settings.close') });
  let had = { office: '', at: 0, data: null }, wait = null, offered = [];

  /** The office's ideas, as it has them (asked again only when they may have changed). */
  function load({ again = false } = {}) {
    const id = office();
    if (!again && had.data && had.office === id && Date.now() - had.at < FRESH_MS) return Promise.resolve(had.data);
    wait ??= fetch(`/v1/ideas?office=${encodeURIComponent(id)}`).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err), ideas: [] })).then((data) => {
      wait = null;
      if (data.ok) had = { office: id, at: Date.now(), data };
      return data;
    });
    return wait;
  }

  /** One idea: what it is, what you gain, and giving it. `to`: whose card it is on (the person is not repeated). */
  function card(x, { to = null } = {}) {
    const role = x.role || to || 'manager', p = person(role);
    const note = h('p', { class: 'b-problem', role: 'status' });
    const give = h('button', { type: 'button', class: 'btn idea-give', text: t('ideas.assign') });
    const tags = [!to && (x.who || p?.name) && t('ideas.forWho', { name: x.who || p.name }), x.project && t('ideas.inProject', { name: x.project.name }), x.check && t('ideas.check')].filter(Boolean);
    const portrait = !to && p ? h('canvas', { class: 'idea-face', width: 48, height: 48, 'aria-hidden': 'true' }) : null;
    if (portrait) face(portrait, role);
    const no = x.run ? null : h('button', { type: 'button', class: 'idea-no', 'aria-label': `${t('ideas.notNow')}: ${x.title}`, title: t('ideas.notNow'), text: '✕' });
    const it = h('article', { class: `idea${to ? ' small' : ''}`, 'data-idea': x.id }, portrait,
      h('div', { class: 'idea-text' }, h('b', { text: x.title }), x.why ? h('p', { text: x.why }) : null, tags.length ? h('p', { class: 'idea-tags', text: tags.join(' · ') }) : null, note),
      h('div', { class: 'idea-acts' }, give, no));
    give.onclick = async () => {
      give.disabled = true; give.textContent = t('ideas.assigning'); note.textContent = '';
      const out = x.run ? await x.run(to || role) : await post('/v1/ideas/assign', { office: office(), id: x.id, role: to || role });
      if (!it.isConnected && !out.ok) return;
      give.textContent = t(out.ok ? 'ideas.given' : 'ideas.assign');
      give.disabled = !!out.ok;
      if (!out.ok) { note.textContent = out.error || '?'; return; }
      no?.remove();
      had.at = 0;
      it.classList.add('given');
      if (box.isOpen) box.close();
      onGiven(to || role, out.said || t('ideas.onIt'), x);
    };
    if (no) no.onclick = async () => { no.disabled = true; const out = await post('/v1/ideas/dismiss', { office: office(), id: x.id }); had.at = 0; if (out.ok) it.remove(); else { no.disabled = false; note.textContent = out.error || '?'; } };
    return it;
  }

  /** Nothing to recommend yet: why, and what to do about it. */
  const nothing = (data) => (!data.ok ? [h('p', { class: 'ideas-none', text: data.error || t('ideas.empty') })]
    : data.projects ? [h('p', { class: 'ideas-none', text: t('ideas.empty') })]
      : board() ? [h('p', { class: 'ideas-none', text: t('ideas.noProjectPhone') })]
        : [h('p', { class: 'ideas-none', text: t('ideas.noProject') }), h('button', { type: 'button', class: 'btn', text: t('ideas.addProject'), onclick: () => { box.close(); addProject(); } })]);

  function foot(data) {
    const f = box.foot;
    f.hidden = !data.projects;
    const ask = h('button', { type: 'button', class: 'btn ghost', text: t('ideas.more') });
    ask.onclick = () => {
      const go = h('button', { type: 'button', class: 'btn', text: t('ideas.moreGo') }), says = h('span', { class: 'muted', role: 'status', text: t('ideas.moreAsk') });
      go.onclick = async () => {
        go.disabled = true; says.textContent = t('ideas.looking');
        const out = await post('/v1/ideas/more', { office: office() });
        if (!box.isOpen) return;
        if (out.ok) return paint(true);
        says.textContent = out.error || '?'; go.disabled = false;
      };
      f.replaceChildren(says, go);
      go.focus();
    };
    f.replaceChildren(h('span', { class: 'muted', role: 'note', text: t('ideas.cost') }), ask); // (a note: an engine never hides what it costs)
  }
  async function paint(again = false) {
    const { body } = box;
    if (!body.childElementCount) body.replaceChildren(h('p', { class: 'ideas-none', role: 'status', text: t('ideas.looking') }));
    const data = await load({ again });
    const list = [...offered, ...(data.ideas || [])];
    body.replaceChildren(...(list.length ? [h('p', { class: 'ideas-lead', text: t(data.agents === 0 ? 'ideas.noAgent' : 'ideas.lead') }), ...list.map((x) => card(x))] : nothing(data)));
    foot(data);
  }

  return {
    open() { box.open(); paint(); },
    get isOpen() { return box.isOpen; },
    /** What someone who is free could do, for their card: at most `most`. It fills itself in; with nothing for them, it stays empty. */
    forPerson(role, name, { most = 2 } = {}) {
      const el = h('div', { class: 'ideas-for' });
      load().then((data) => {
        const mine = [...offered, ...(data.ideas || []).filter((x) => x.role === role)];
        if (!mine.length) return;
        el.append(h('p', { class: 'sheet-idle', text: t('ideas.forIdle', { name }) }), ...mine.slice(0, most).map((x) => card(x, { to: role })));
        if ((data.ideas || []).length > most) el.append(h('button', { type: 'button', class: 'idea-all', text: t('ideas.all'), onclick: () => this.open() }));
      });
      return el;
    },
    /** An idea of another part of the page ({ id, title, why, run(role) → { ok, said } }), first in every list until it is taken back. */
    offer(idea) { offered = [idea, ...offered]; return () => { offered = offered.filter((x) => x !== idea); }; },
    /** Something changed (an office, a project): the next look asks again. */
    stale() { had.at = 0; },
  };
}
