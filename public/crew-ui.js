// The characters that work for you (server/kernel.js), in the web view: who there is, what each one does in words, what
// you allow them, and creating one by talking to the office's model (server/casting.js). Everything a recipe says comes
// from a model or a file: it is only ever written as text.
//
//   residents(office)   the ones at work on a floor, for the game (public/sim.js setResidents): 'crew:<id>'
//   attention()         what they have to tell you, for the banner (public/main.js attentionItems)

import { bodyField } from './bodies-ui.js';
import { t } from './i18n.js';
import { netError } from './net.js';
import { PHONE } from './pan.js';
import { createPages } from './pages.js';
import { callWorks, resultPart, talkPart } from './request-ui.js';

const C = (k, v) => t(`crew.ui.${k}`, v);
const PREFIX = 'crew:';
/** The character of a resident's id ('crew:lookout' → 'lookout'), or null. */
export const crewOf = (id) => (String(id ?? '').startsWith(PREFIX) ? String(id).slice(PREFIX.length) : null);

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return e;
}
const api = (method, path, body) => fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

/** Who works on a floor, as residents of the game. */
const residentsOf = (crew, office) => (crew || []).filter((c) => ['working', 'asks'].includes(c.status) && (!c.office || c.office === office))
  .map((c) => ({ id: `${PREFIX}${c.id}`, look: c.look, title: c.name, topic: c.name }));

/**
 * @param getOffices   () => the departments ([{ id, name }])
 * @param office       () => the one being watched
 * @param openSources  () => the switch, to connect a data source
 * @param openModels   () => ⚙ › Models
 * @param getSources   () => the data sources ([{ id, name, plugged }])
 * @param requests     what you asked them, while it goes on (public/request-ui.js)
 * @param onChange     () => who works, or what they have to say, changed
 */
export function createCrew({ getOffices = () => [], office = () => 'main', openSources = () => {}, openModels = () => {}, getSources = () => [], requests = null, onChange = () => {} } = {}) {
  let crew = [], alerts = [];
  const st = { id: null, talk: null, trial: null, busy: false, drafts: {} };
  let dlg = null, ui = null, pages = null;

  function build() {
    if (dlg) return;
    ui = {
      list: el('ul', { class: 'lp-list' }), detail: el('section', { class: 'lp-detail' }), msg: el('p', { class: 'b-problem muted', role: 'status', 'aria-live': 'polite' }),
      file: el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importFile }),
    };
    ui.make = el('button', { type: 'button', class: 'btn', onclick: () => talk() });
    ui.say = el('div', { class: 'crew-say', hidden: true });
    ui.import = el('button', { type: 'button', class: 'btn ghost', onclick: () => ui.file.click() });
    dlg = el('dialog', { id: 'crew', class: 'brief floors-dlg crew-dlg', 'aria-labelledby': 'crew-title' },
      el('div', { class: 'lp-card' },
        el('header', { class: 'brief-head' }, el('span', { class: 'pin', 'aria-hidden': 'true' }), ui.title = el('h2', { id: 'crew-title' }),
          el('button', { type: 'button', class: 'brief-x', 'aria-label': t('settings.close'), onclick: () => dlg.close() }, '✕')),
        el('div', { class: 'lp-panes' }, ui.list, ui.detail),
        el('footer', { class: 'brief-foot' }, ui.msg, ui.file, ui.import, ui.make, ui.say)));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    pages = createPages({ dialog: dlg, pages: { list: [ui.list, ui.make, ui.import], detail: [ui.detail] }, back: 'list', word: () => t('ui.pageBack') });
  }
  // a phone is a board: it follows who works and sends them to it; who works, and with what permission, is decided on the computer
  const board = () => matchMedia(PHONE).matches;
  const say = (text = '', bad = false) => { ui.msg.textContent = text; ui.msg.classList.toggle('muted', !bad); };

  function open(id = null) {
    build();
    if (!dlg.open) dlg.showModal();
    if (id) { st.id = id; st.talk = null; }
    st.trial = null;
    say();
    render();
    pages.go(st.talk || id ? 'detail' : 'list');
  }

  // ---------------------------------------------------------------- the list and one of them

  function render() {
    if (!dlg?.open) return;
    const talking = !!st.talk;
    // (its texts, each time: the game's language may come after it is made)
    ui.title.textContent = `🎭 ${C('title')}`; ui.make.textContent = C('make'); ui.import.textContent = C('import');
    dlg.classList.toggle('talking', talking);
    ui.make.hidden = ui.import.hidden = talking || board();
    ui.say.hidden = !talking;
    const rank = { asks: 0, working: 1, resting: 2, candidate: 3 };
    ui.list.replaceChildren(...crew.filter((c) => !board() || c.status !== 'candidate').sort((a, b) => rank[a.status] - rank[b.status]).map((c) => el('li', {},
      el('button', { type: 'button', class: `lp-pick ${c.status}`, 'aria-pressed': String(!talking && c.id === st.id), onclick: () => { st.talk = null; st.trial = null; st.id = c.id; say(); render(); pages.go('detail'); } },
        el('b', {}, `${c.icon} ${c.look.name}`), el('small', {}, `${c.name} · ${C(`status.${c.status}`)}`)))));
    if (talking) return renderTalk();
    const c = crew.find((x) => x.id === st.id);
    // creating is the way in while nobody is picked; with someone picked, their own button is the one that matters
    ui.make.className = c ? 'btn ghost' : 'btn';
    ui.detail.replaceChildren(c ? view(c) : el('div', { class: 'crew-empty' }, el('p', {}, C('hint')), el('p', { class: 'fl-dim' }, C(board() ? 'pickBoard' : 'pickOne'))));
  }

  const lines = (title, list) => (list?.length ? el('section', {}, el('h4', {}, title), el('ul', { class: 'crew-lines' }, list.map((x) => el('li', {}, x)))) : null);
  const about = (c) => [lines(C('wakes'), c.wakes), lines(C('does'), c.does), lines(C('needs'), c.needs.map((n) => n.text))];

  /** What a trial would have told you. */
  function trialBox(out) {
    if (!out) return null;
    if (!out.ok) return el('p', { class: 'lp-detail-msg blocked' }, out.error);
    if (!out.did.length) return el('p', { class: 'lp-detail-msg' }, C('wouldNot', { n: out.saw }));
    return el('div', { class: 'lp-detail-msg' }, el('b', {}, C('wouldTell')), out.did.map((d) => [el('p', {}, d.text), d.items?.length ? items(d.items.slice(0, 6)) : null]));
  }
  const items = (list) => el('ul', { class: 'crew-lines' }, list.map((x) => el('li', {}, /^https?:\/\//.test(x.link || '') ? el('a', { href: x.link, target: '_blank', rel: 'noopener noreferrer' }, x.text) : x.text)));

  /** What only you know, in sight; what already has an answer that suits most people, folded. */
  function inputsForm(c, answers) {
    const field = asking(answers), [asked, rest] = [true, false].map((on) => (c.inputs || []).filter((x) => !!x.asked === on).map(field));
    return [asked, rest.length ? el('details', { class: 'crew-more' }, el('summary', {}, C('more')), rest) : null];
  }
  function asking(answers) {
    return (x) => {
      const set = (e) => { answers[x.id] = e.target.value; };
      const field = x.type === 'source'
        ? el('select', { onchange: set }, el('option', { value: '' }, C('pick')), getSources().filter((s) => s.plugged).map((s) => el('option', { value: s.id, selected: s.id === answers[x.id] }, s.name)))
        : el('input', { type: x.type === 'number' ? 'number' : 'text', value: answers[x.id] ?? '', oninput: set });
      return el('label', { class: 'note' }, el('span', {}, x.label), field, x.type === 'source' && !getSources().some((s) => s.plugged) ? el('button', { type: 'button', class: 's-mini', onclick: () => openSources() }, C('connect')) : null);
    };
  }

  const runText = (r) => `${new Date(r.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} · ${r.ok ? r.did.join(' · ') || C('nothing') : r.error}`;

  function view(c) {
    const answers = Object.fromEntries((c.inputs || []).map((x) => [x.id, x.value]));
    let where = c.office || '';
    const idle = c.status === 'candidate';
    const act = (label, fn, cls = 'btn ghost') => { const b = el('button', { type: 'button', class: cls }, label); b.onclick = async () => { b.disabled = true; await fn(b); b.disabled = false; }; return b; };
    const hire = async () => {
      // with their questions answered the permissions name the real source: you see the ones they will have
      let out = await api('POST', `/v1/crew/${c.id}/hire`, { needs: c.needs.map((n) => n.id), inputs: answers, office: where || null });
      if (out.status === 409 && out.needs && confirm(`${C('needs')}:\n${out.needs.map((n) => `· ${n.text}`).join('\n')}`)) out = await api('POST', `/v1/crew/${c.id}/hire`, { needs: out.needs.map((n) => n.id), inputs: answers, office: where || null });
      say(out.ok ? C('hired', { name: c.look.name }) : out.error, !out.ok);
    };
    const trial = async (b) => { b.textContent = C('trying'); st.trial = await api('POST', '/v1/crew/try', { id: c.id, inputs: answers, office: where || null }); b.textContent = C('try'); box.replaceChildren(trialBox(st.trial) || ''); box.scrollIntoView({ block: 'nearest' }); };
    const box = el('div', { class: 'crew-trial', role: 'status' }, trialBox(st.trial));
    const offices = getOffices();
    // asking them something, and what became of it: the same for every character (request-ui.js)
    const working = c.status === 'working' && !!c.action;
    const words = working && c.words ? el('textarea', { rows: 2, maxlength: 8000, placeholder: C('askWhat'), 'aria-label': C('askWhat'), value: st.drafts[c.id] || '', oninput: (e) => { st.drafts[c.id] = e.target.value; } }) : null;
    const ask = async () => {
      const text = words?.value.trim() || '';
      if (words && !text) return words.focus();
      // (they start before the answer comes back, and that draws this again: what you wrote is taken off first)
      if (words) { words.value = ''; delete st.drafts[c.id]; }
      const out = await callWorks('POST', '', { character: `${PREFIX}${c.id}`, text });
      if (!out.ok) { if (words) { words.value = st.drafts[c.id] = text; } return say(out.error, true); }
      say();
      requests?.hear(out.work);
    };
    const asks = el('div', { class: 'crew-asks' }), going = working && !!requests?.of(PREFIX + c.id).length;
    if (working) askedOf(c, asks);
    const mine = !board();
    // one thing to do, in sight; how they work and what is changed once in a while, folded
    const main = idle || c.status === 'asks' ? (mine ? act(idle ? C('hire') : C('allow'), hire, 'btn') : null)
      : c.status === 'resting' ? act(C('work'), () => api('POST', `/v1/crew/${c.id}/work`), 'btn')
      : working ? act(c.action, ask, 'btn') : null;
    // (someone who waits for your words does nothing meanwhile: pausing them is with the rest, folded)
    const rest = c.status === 'working' ? act(C('rest'), () => api('POST', `/v1/crew/${c.id}/rest`)) : null;
    const other = idle ? act(C('try'), trial) : words ? null : rest;
    const last = c.runs[0];
    return el('div', { class: 'lp-view' },
      el('div', { class: 'lp-head' }, el('h3', {}, `${c.look.name} · ${c.name}`), el('span', { class: `lp-status ${{ working: 'running', asks: 'blocked' }[c.status] || 'paused'}` }, C(`status.${c.status}`))),
      c.description ? el('p', { class: 'crew-about' }, c.description) : null,
      c.gives?.length && !words ? el('p', { class: 'fl-dim' }, `${C('gives')}: ${c.gives.join(' · ')}`) : null,
      c.error ? el('p', { class: 'lp-detail-msg blocked' }, c.error) : null,
      idle ? inputsForm(c, answers) : null,
      idle && offices.length > 1 ? el('label', { class: 'note' }, el('span', {}, C('department')), el('select', { onchange: (e) => { where = e.target.value; } }, el('option', { value: '' }, C('all')), offices.map((o) => el('option', { value: o.id, selected: o.id === where }, o.name)))) : null,
      // (what you allow is never folded while you are about to allow it)
      idle || c.status === 'asks' ? lines(C('needs'), c.needs.map((n) => n.text)) : null,
      // what goes on comes first; asking for something else waits below, folded
      going ? asks : null,
      going && words ? el('details', { class: 'crew-more', open: !!st.drafts[c.id] }, el('summary', {}, t('works.ui.another')), words, main) : null,
      going ? null : [words, main || other ? el('div', { class: 'lp-btns crew-do' }, main, other) : null, box, asks],
      last && !working ? el('section', {}, el('h4', {}, C('last')), el('p', { class: 'fl-dim' }, runText(last))) : null,
      el('details', { class: 'crew-more' }, el('summary', {}, C('how')),
        lines(C('wakes'), c.wakes), lines(C('does'), c.does), idle || c.status === 'asks' ? null : lines(C('needs'), c.needs.map((n) => n.text)),
        c.runs.length > (working ? 0 : 1) ? lines(C('lately'), c.runs.slice(working ? 0 : 1).map(runText)) : null,
        mine ? el('section', {}, el('h4', {}, t('body.label')), bodyField({ el, value: c.look.body, name: c.look.name, onPick: async (id, said, ok = true) => {
          if ((id || false) !== (c.look.body || false)) {
            const out = await api('PUT', `/v1/crew/${c.id}/body`, { body: id || null });
            if (!out.ok) return say(out.error, true);
            c.look.body = id;
          }
          if (said) say(said, !ok);
        } })) : null,
        words || (mine && (c.yours || !idle)) ? el('div', { class: 'lp-btns' },
          words ? rest : null,
          mine && c.yours ? act(C('change'), () => talk(c)) : null,
          mine && c.yours ? act(C('share'), () => download(c)) : null,
          mine && act(C('fire'), async () => { if (confirm(C('fireAsk', { name: c.look.name }))) { await api('DELETE', `/v1/crew/${c.id}`); st.id = null; render(); } }, 'btn ghost danger')) : null));
  }

  /** What you asked someone: what goes on now, whole, and the last thing they delivered; the rest, by name. */
  async function askedOf(c, box) {
    const out = await callWorks('GET', `?plugin=${encodeURIComponent(PREFIX + c.id)}&limit=12`);
    if (!box.isConnected || box.contains(document.activeElement?.closest?.('textarea'))) return;
    const all = out.works || [], open = all.filter((w) => w.open), ended = all.filter((w) => !w.open && w.status !== 'cancelled');
    const [last, ...before] = open.length ? [] : ended; // (while something goes on, only that)
    const changed = (w) => requests?.hear(w);
    const one = (w) => el('section', { class: 'crew-ask' }, el('h4', {}, `${t('works.ui.asked')}: ${w.asked || w.title}`), talkPart(w, { changed }) || resultPart(w, { changed }));
    box.replaceChildren(...open.map(one), ...(last ? [one(last)] : []),
      ...(before.length ? [el('details', { class: 'crew-more' }, el('summary', {}, t('works.ui.before')), el('ul', { class: 'crew-lines' }, before.map((w) => el('li', {}, el('button', { type: 'button', class: 'rq-quiet', onclick: () => requests?.open(w.id) }, w.title)))))] : []));
    if (last) requests?.seen(last);
  }
  requests?.listen((w) => {
    const box = dlg?.open && !st.talk && w.character === `${PREFIX}${st.id}` && ui.detail.querySelector('.crew-asks');
    if (!box) return;
    if (ui.detail.contains(document.activeElement?.closest?.('textarea'))) askedOf({ id: st.id }, box); else render();
  });

  function download(c) {
    const a = el('a', { href: URL.createObjectURL(new Blob([`${JSON.stringify(c.recipe, null, 2)}\n`], { type: 'application/json' })), download: `${c.id}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function importFile() {
    const file = ui.file.files[0];
    ui.file.value = '';
    if (!file) return;
    let recipe;
    try { recipe = JSON.parse(await file.text()); } catch { return say(C('badFile'), true); }
    const out = await api('POST', '/v1/crew', recipe);
    if (!out.ok) return say(out.error, true);
    st.id = out.character.id;
    say(C('imported', { name: out.character.look.name }));
    render();
  }

  // ---------------------------------------------------------------- creating one by talking

  /** The conversation: about someone new, or to change one of yours. */
  function talk(c = null) {
    build();
    if (!dlg.open) dlg.showModal();
    st.talk = { messages: [], recipe: c?.recipe || null, about: null, was: c, missing: null, noModel: false, trial: null, draft: '' };
    say();
    render();
    pages.go('detail');
  }

  function renderTalk() {
    const k = st.talk;
    const text = el('textarea', { rows: 2, maxlength: 4000, placeholder: C('placeholder'), 'aria-label': C('hello'), value: k.draft, oninput: (e) => { k.draft = e.target.value; } });
    const send = async () => {
      const said = text.value.trim();
      if (!said || st.busy) return;
      k.messages.push({ who: 'you', text: said });
      Object.assign(k, { draft: '', missing: null, noModel: false, trial: null });
      st.busy = true; say(); renderTalk();
      const out = await api('POST', '/v1/crew/cast', { messages: k.messages, recipe: k.recipe });
      st.busy = false;
      if (st.talk !== k) return;
      if (!out.ok) { k.messages.pop(); k.draft = said; k.noModel = !!out.noModel; say(out.error, true); return renderTalk(); }
      k.messages.push({ who: 'model', text: out.say });
      k.missing = out.missing;
      if (out.recipe) { k.recipe = out.recipe; k.about = out.about; }
      renderTalk();
    };
    text.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
    const hire = async (b) => {
      b.disabled = true;
      const saved = await api('POST', '/v1/crew', k.recipe);
      const out = saved.ok ? await api('POST', `/v1/crew/${k.recipe.id}/hire`, { needs: k.about.needs.map((n) => n.id), office: k.was?.office || null }) : saved;
      if (!out.ok) { b.disabled = false; return say(out.error, true); }
      st.talk = null; st.id = k.recipe.id;
      say(C('hired', { name: k.recipe.look.name }));
      render();
    };
    const ready = k.about;
    const tell = (m) => el('li', { class: m.who }, m.text);
    const log = el('ol', { class: 'crew-talk', 'aria-live': 'polite' }, tell({ who: 'model', text: C('hello') }), k.messages.map(tell), st.busy ? tell({ who: 'model wait', text: C('thinking') }) : null);
    ui.detail.replaceChildren(el('div', { class: 'lp-view' },
      el('div', { class: 'lp-head' }, el('h3', {}, k.was ? `${k.was.look.name} · ${k.was.name}` : C('make')), el('button', { type: 'button', class: 's-mini', onclick: () => { st.talk = null; say(); render(); } }, C('back'))),
      log,
      k.missing ? el('button', { type: 'button', class: 'btn ghost', onclick: () => openSources() }, C('connect')) : null,
      k.noModel ? el('button', { type: 'button', class: 'btn ghost', onclick: () => { dlg.close(); openModels(); } }, C('models')) : null,
      ready ? el('article', { class: 'crew-card' },
        el('h4', {}, `${k.recipe.icon || '🧑'} ${k.recipe.look.name}`), about(k.about), trialBox(k.trial),
        el('div', { class: 'lp-btns' },
          el('button', { type: 'button', class: 'btn', onclick: (e) => hire(e.currentTarget) }, k.was ? C('allow') : C('hire')),
          el('button', { type: 'button', class: 'btn ghost', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = C('trying'); k.trial = await api('POST', '/v1/crew/try', { recipe: k.recipe }); if (st.talk === k) renderTalk(); } }, C('try')))) : null));
    ui.say.replaceChildren(text, el('button', { type: 'button', class: ready ? 'btn ghost' : 'btn', disabled: st.busy, onclick: send }, C('send')));
    // what came last is what you see: their trial, the answer, what you wrote
    (k.trial ? ui.detail.querySelector('.crew-card .lp-detail-msg') : log.lastElementChild)?.scrollIntoView({ block: k.trial ? 'nearest' : 'start' });
    if (!st.busy) text.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- what they have to tell you

  async function settle(id, what) {
    const out = await api('POST', `/v1/alerts/${encodeURIComponent(id)}/${what}`);
    return out;
  }
  /** One alert, whole: its items and their links. */
  function openAlert(a) {
    document.getElementById('inbox')?.close();
    const box = el('dialog', { class: 'brief crew-alert', 'aria-labelledby': 'crew-alert-title' });
    const msg = el('p', { class: 'b-problem', role: 'status' });
    const end = (what) => async (e) => {
      const b = e.currentTarget; b.disabled = true;
      const out = await settle(a.id, what);
      if (!out.ok) { b.disabled = false; msg.textContent = out.error; return; }
      box.close();
    };
    box.append(el('div', { class: 'lp-card' },
      el('header', { class: 'brief-head' }, el('span', { class: 'pin', 'aria-hidden': 'true' }), el('h2', { id: 'crew-alert-title' }, `${a.icon} ${a.who}`), el('button', { type: 'button', class: 'brief-x', 'aria-label': t('settings.close'), onclick: () => box.close() }, '✕')),
      el('div', { class: 'brief-body' }, el('p', { class: 'crew-title' }, a.title), a.items.length ? items(a.items) : null, msg),
      el('footer', { class: 'brief-foot' }, a.kind === 'work'
        ? [el('button', { type: 'button', class: 'btn ghost', onclick: end('done') }, C('drop')), el('button', { type: 'button', class: 'btn', onclick: end('accept') }, C('accept'))]
        : el('button', { type: 'button', class: 'btn', onclick: end('done') }, C('seen')))));
    box.addEventListener('close', () => box.remove());
    document.body.append(box);
    box.showModal();
  }

  return {
    open, talk,
    get list() { return crew; },
    get alerts() { return alerts; },
    set(next) { crew = Array.isArray(next) ? next : []; onChange(); if (dlg?.open && !st.talk && !dlg.contains(document.activeElement?.closest?.('input, select, textarea'))) render(); },
    setAlerts(next) { alerts = Array.isArray(next) ? next : []; onChange(); },
    residents: (id = office()) => residentsOf(crew, id),
    /** The residents with something to tell you. */
    raised: () => [...new Set(alerts.map((a) => `${PREFIX}${a.crew}`))],
    attention: () => alerts.map((a) => ({
      key: `a:${a.id}:${a.items.length}`, who: a.who, what: a.title, since: a.at, label: t('attention.see'), quiet: !a.urgent, go: () => openAlert(a),
      acts: [{ label: t('attention.see'), run: () => openAlert(a) }, { label: a.kind === 'work' ? C('drop') : C('seen'), quiet: true, run: () => settle(a.id, 'done') }],
    })),
  };
}
