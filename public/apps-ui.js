// The apps (📱, server/domain/apps.js): what you open that is not someone. The game draws every app the same way from its
// recipe, so none brings a screen of its own: its questions, one button, how it goes step by step, and the result in its
// format. Making one is talking, as with a character (crew-ui.js).
//
//   createApps().attention()   the runs that wait for your yes or ended and you have not seen, for the banner
//
// What a character or a model wrote is only ever written as text, or as the office's safe Markdown.

import { h, sheetDialog } from './dom.js';
import { getLanguage, t } from './i18n.js';
import { renderMarkdown } from './markdown.js';
import { failed } from './net.js';
import { PHONE } from './pan.js';
import { filesOf, talkPart } from './request-ui.js';
import { newTurn, unfinished, untilAnswered } from './talks.js';

const A = (k, v) => t(`apps.ui.${k}`, v);
const call = (method, path, body) => fetch(`/v1/${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json()).catch(failed);
const when = (ms) => new Date(ms).toLocaleString(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' });
const md = (text) => { const e = h('div', { class: 'pw-text md' }); e.innerHTML = renderMarkdown(text); return e; };

/** A value of a result, for somebody to read. */
export function shown(type, v) {
  if (v === null || v === undefined || v === '') return '';
  if (type === 'number') return Number(v).toLocaleString(getLanguage());
  if (type === 'date') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T12:00:00`).toLocaleDateString(getLanguage(), { dateStyle: 'medium' });
    const ms = /^\d{10,13}$/.test(v) ? (Number(v) < 1e11 ? Number(v) * 1000 : Number(v)) : Date.parse(v);
    return Number.isNaN(ms) ? String(v) : when(ms);
  }
  return String(v);
}
/** A result as text, to take it somewhere else: a table goes in columns a spreadsheet understands. */
export function plainOf(r) {
  if (!r.items) return r.text;
  const row = (x) => r.fields.map((f) => shown(f.type, x[f.id]).replace(/\s+/g, ' '));
  return r.as === 'table' ? [r.fields.map((f) => f.label), ...r.items.map(row)].map((c) => c.join('\t')).join('\n') : r.items.map((x) => `- ${row(x).filter(Boolean).join(' · ')}`).join('\n');
}

/**
 * @param office   () => the department you are in
 * @param make     what an app may need first: { character(), source(), models() } open their dialogs
 * @param onChange () => the banner may be another
 */
export function createApps({ office = () => 'main', make = {}, onChange = () => {} } = {}) {
  const box = sheetDialog({ id: 'apps', app: 'apps', who: 'manager', className: 'apps-dlg', title: () => `📱 ${A('title')}`, closeLabel: () => t('settings.close') });
  const problem = h('p', { class: 'b-problem', role: 'status' });
  // where you are: { at: 'home' } | { at: 'app', id } | { at: 'run', id } | { at: 'make', talk }
  let apps = [], runs = new Map(), here = { at: 'home' }, past = [], turn = 0;
  const kept = unfinished('app');
  const filled = new Map(); // what you were writing in each app: a redraw does not take it
  const phone = () => matchMedia(PHONE).matches;

  const button = (text, onclick, cls = 'btn') => h('button', { type: 'button', class: cls, text, onclick });
  /** A button that asks the office for something and says what went wrong. `apps-set`: it decides what an app is or may do, not only a run. */
  const act = (text, fn, cls = 'btn') => { const b = button(text, async () => { b.disabled = true; problem.textContent = ''; const out = await fn(); b.disabled = false; if (out && !out.ok) problem.textContent = out.error || '?'; }, `${cls} apps-act`); return b; };
  const back = (to = { at: 'home' }) => button(A('back'), () => go(to), 'btn ghost');
  const lines = (title, list) => (list?.length ? h('section', { class: 'apps-part' }, h('h4', { text: title }), h('ul', { class: 'crew-lines' }, list.map((x) => h('li', { text: x })))) : null);
  const draw = (body, foot) => { box.body.replaceChildren(...[...body, problem].filter(Boolean)); box.foot.replaceChildren(...foot.filter(Boolean)); };

  async function load() { const out = await call('GET', 'apps'); if (!out.ok) { problem.textContent = out.error; return; } apps = out.apps; }
  /** Goes to a screen, and draws it with what the office says now. */
  async function go(to) {
    here = to; problem.textContent = '';
    const mine = ++turn;
    if (to.at === 'home') await load();
    if (to.at === 'app') { const out = await call('GET', `apps/${to.id}`); if (mine !== turn) return; if (!out.ok) return go({ at: 'home' }); apps = apps.some((a) => a.id === to.id) ? apps.map((a) => (a.id === to.id ? out.app : a)) : [...apps, out.app]; past = out.runs; }
    if (to.at === 'run' && !runs.has(to.id)) { const out = await call('GET', `app-runs/${to.id}`); if (!out.ok) return go({ at: 'home' }); runs.set(to.id, out.run); }
    if (mine === turn) { render(); box.body.scrollTop = 0; }
  }
  const render = () => { if (box.isOpen) ({ home, app, run, make: talk })[here.at](); };

  // ---------------------------------------------------------------- the apps, and one of them

  function home() {
    const open = (id) => [...runs.values()].filter((r) => r.app === id && r.open);
    draw([
      apps.length ? h('ul', { class: 'apps-grid' }, apps.map((a) => {
        const going = open(a.id), waits = going.some((r) => r.status === 'waiting' || r.work?.status === 'asking');
        return h('li', {}, h('button', { type: 'button', class: 'apps-tile', onclick: () => go({ at: 'app', id: a.id }) }, h('span', { class: 'apps-icon', 'aria-hidden': 'true', text: a.icon }), h('b', { text: a.name }), going.length ? h('small', { text: A(waits ? 'waits' : 'going') }) : null));
      })) : h('p', { text: A('empty') }),
      h('p', { class: 'muted apps-note', text: A('hint') }),
    ], [button(A('make'), () => startTalk(), 'btn apps-set')]);
  }

  function field(x, values) {
    const set = (e) => { values[x.id] = e.target.value; }, value = String(values[x.id] ?? x.value ?? '');
    const input = x.type === 'choice' ? h('select', { onchange: set }, x.value === '' ? h('option', { value: '', text: A('pick') }) : null, x.options.map((o) => h('option', { value: o, selected: o === value, text: o })))
      : x.type === 'long' ? h('textarea', { rows: 4, maxlength: 4000, placeholder: x.hint, oninput: set })
      : h('input', { type: { number: 'number', date: 'date' }[x.type] || 'text', step: x.type === 'number' ? 'any' : null, maxlength: 4000, placeholder: x.hint, oninput: set });
    if (x.type !== 'choice') input.value = value;
    return h('label', { class: 'note' }, h('span', { text: x.label }), input);
  }

  function app() {
    const a = apps.find((x) => x.id === here.id), on = a.status === 'on';
    if (!filled.has(a.id)) filled.set(a.id, {});
    const values = filled.get(a.id), [seen, folded] = [a.asks.filter((x) => !x.folded), a.asks.filter((x) => x.folded)];
    const change = () => startTalk(a);
    draw([
      h('div', { class: 'apps-head' }, h('span', { class: 'apps-icon', 'aria-hidden': 'true', text: a.icon }), h('div', {}, h('h3', { text: a.name }), a.description ? h('p', { text: a.description }) : null)),
      a.blocked ? h('p', { class: 'apps-warn', text: a.blocked }) : null,
      // (what you allow is never folded while you are about to allow it)
      on ? null : lines(A('does'), a.does), on ? null : lines(A('needs'), a.needs.map((n) => n.text)),
      on ? seen.map((x) => field(x, values)) : null, on && folded.length ? h('details', { class: 'crew-more' }, h('summary', { text: A('details') }), folded.map((x) => field(x, values))) : null,
      past.length ? h('section', { class: 'apps-part' }, h('h4', { text: A('before') }), h('ul', { class: 'apps-past' }, past.slice(0, 5).map((r) => h('li', {}, h('button', { type: 'button', onclick: () => { runs.set(r.id, r); go({ at: 'run', id: r.id }); } }, h('b', { text: r.answers.map((x) => x.value).join(' · ') || when(r.at) }), h('span', { text: `${A(`status.${r.status}`)} · ${when(r.at)}` })))))) : null,
      on ? h('details', { class: 'crew-more' }, h('summary', { text: A('how') }), lines(A('does'), a.does), lines(A('needs'), a.needs.map((n) => n.text)),
        phone() ? null : h('div', { class: 'rq-options apps-set' }, button(A('change'), change, 'btn ghost'), act(A('off'), () => call('POST', `apps/${a.id}/off`).then((o) => { if (o.ok) go(here); return o; }), 'btn ghost'), leave(a))) : phone() || a.status === 'new' && !a.yours && !a.changed ? null : h('div', { class: 'rq-options apps-set' }, button(A('change'), change, 'btn ghost'), leave(a)),
    ].flat(), [back(), on ? act(a.action, async () => {
      const out = await call('POST', `apps/${a.id}/run`, { answers: values, office: office() });
      if (out.ok) { filled.delete(a.id); if (!runs.has(out.run.id)) runs.set(out.run.id, out.run); go({ at: 'run', id: out.run.id }); }
      return out;
    }) : act(A(a.status === 'new' ? 'on' : 'allow'), () => call('POST', `apps/${a.id}/on`, { needs: a.needs.map((n) => n.id) }).then((o) => { if (o.ok || o.needs) go(here); return o; }), 'btn apps-set')]);
  }
  /** Yours goes; one of the office's with your changes is as it came. */
  const leave = (a) => (a.yours || a.changed ? act(A(a.yours ? 'remove' : 'undo'), async () => { if (!confirm(A(a.yours ? 'removeAsk' : 'undoAsk', { name: a.name }))) return null; const out = await call('DELETE', `apps/${a.id}`); if (out.ok) { for (const r of [...runs.values()]) if (r.app === a.id) runs.delete(r.id); go(a.yours ? { at: 'home' } : here); } return out; }, 'btn ghost') : null);

  // ---------------------------------------------------------------- one time it runs

  function resultOf(r) {
    const cell = (f, v) => (f.type === 'link' && v ? h('a', { href: v, target: '_blank', rel: 'noopener noreferrer', text: new URL(v).hostname.replace(/^www\./, '') }) : shown(f.type, v));
    if (!r.items) return r.text ? md(r.text) : null;
    if (!r.items.length) return h('p', { text: A('nothing') });
    if (r.as === 'table') return h('table', { class: 'apps-table', 'data-raw': '' }, h('thead', {}, h('tr', {}, r.fields.map((f) => h('th', { scope: 'col', text: f.label })))), h('tbody', {}, r.items.map((x) => h('tr', {}, r.fields.map((f) => h('td', { 'data-label': f.label, class: f.type === 'number' ? 'n' : null }, cell(f, x[f.id])))))));
    const [first, ...rest] = r.fields;
    return h('ul', { class: 'apps-list', 'data-raw': '' }, r.items.map((x) => h('li', {}, h('b', {}, cell(first, x[first.id])), rest.filter((f) => x[f.id] !== null).map((f) => h('span', {}, `${f.label}: `, cell(f, x[f.id]))))));
  }

  function run() {
    const r = runs.get(here.id);
    if (!r) return go({ at: 'home' });
    const to = { at: 'app', id: r.app }, say = (how, body) => () => call('POST', `app-runs/${r.id}/${how}`, body?.() ?? {}).then((o) => { if (o.ok) hear(o.run); return o; });
    const mark = { done: '✓', skipped: '–', now: '●', next: '○', failed: '✕', cancelled: '✕' };
    const steps = h('ol', { class: 'apps-steps' }, r.steps.map((s) => h('li', { class: s.status }, h('i', { 'aria-hidden': 'true', text: mark[s.status] }), h('span', { text: s.text }), s.note ? h('small', { text: s.note }) : null)));
    const body = [h('h3', { class: 'apps-title', text: `${r.icon} ${r.name}` }), r.answers.length ? h('p', { class: 'muted apps-note', 'data-raw': '', text: r.answers.map((x) => x.value).join(' · ') }) : null], foot = [back(to)];
    if (r.status === 'waiting') {
      const team = r.wait.kind === 'team', text = h('textarea', { rows: team ? 9 : 2, maxlength: 4000, 'aria-label': A(team ? 'work' : 'changes'), placeholder: team ? '' : A('changes') });
      if (team) text.value = r.wait.text;
      body.push(steps, team ? h('h4', { text: A('work') }) : null, r.wait.shows ? md(r.wait.shows) : null, team ? null : h('p', { class: 'rq-q', text: r.wait.text }), text);
      foot.splice(0, 1, act(A('stop'), say('cancel'), 'btn ghost'), act(A(team ? 'give' : 'yes'), say('accept', () => ({ text: text.value }))));
    } else if (r.open) {
      body.push(steps, r.work ? talkPart(r.work) : h('div', { class: 'rq working' }, h('p', { class: 'rq-now' }, h('span', { class: 'rq-dot', 'aria-hidden': 'true' }), h('span', { text: A('now') }))), r.work ? null : act(A('stop'), say('cancel'), 'btn ghost'), h('p', { class: 'muted apps-note', text: A('close') }));
    } else if (r.status === 'done') {
      const files = r.result && filesOf(r.result);
      body.push(r.result?.loose ? h('p', { class: 'muted apps-note', text: A('loose') }) : null, r.result && resultOf(r.result), files, h('details', { class: 'crew-more' }, h('summary', { text: A('steps') }), steps));
      const copy = button(A('copy'), async () => { try { await navigator.clipboard.writeText(plainOf(r.result)); copy.textContent = A('copied'); } catch { problem.textContent = A('noCopy'); } });
      if (r.result && (r.result.text || r.result.items?.length)) foot.push(copy);
    } else {
      body.push(steps, r.error ? h('p', { class: 'apps-warn', text: r.error }) : null);
      if (r.status === 'failed') foot.push(act(A('again'), say('again')));
    }
    draw(body, foot);
    if (!r.open && !r.seen) { r.seen = true; call('POST', `app-runs/${r.id}/seen`); onChange(); }
  }

  /** Something happened in a run: it is kept, drawn if you are looking at it, and said in the banner. */
  function hear(r) {
    if (!r?.id) return;
    const was = runs.get(r.id);
    if (r.removed) runs.delete(r.id); else runs.set(r.id, r);
    if (!box.isOpen) return onChange();
    // (what you are writing is not taken off by somebody saying how they go)
    const writing = box.body.contains(document.activeElement?.closest?.('textarea, input, select'));
    if (here.at === 'run' && here.id === r.id && !(writing && was?.status === r.status && was?.work?.status === r.work?.status)) render(); else if (here.at === 'home') home();
    onChange();
  }

  // ---------------------------------------------------------------- making one by talking

  async function startTalk(was = null, words = '') {
    const k = (!was && !words && kept.load()) || { was, messages: [], recipe: was?.recipe || null, about: null, missing: null, noModel: false, draft: words };
    await go({ at: 'make', talk: k });
    if (k.turn && here.talk === k) ask(k); // (it was cut while they thought: the answer may be there already)
  }
  /** What you said last goes to the office, until it answers. */
  async function ask(k) {
    const mine = () => here.talk === k, keep = () => { if (mine() && !k.was) kept.save({ ...k, away: false }); };
    k.away = false; keep(); problem.textContent = ''; render();
    const out = await untilAnswered(() => call('POST', 'apps/make', { turn: k.turn, messages: k.messages, recipe: k.recipe, id: k.was?.id }), { going: mine, onAway: () => { k.away = true; if (mine()) render(); } });
    if (!mine()) return;
    k.turn = null;
    if (!out.ok) { k.draft = k.messages.pop().text; k.noModel = !!out.noModel; problem.textContent = out.error; } else {
      k.messages.push({ who: 'model', text: out.say });
      k.missing = out.missing;
      if (out.recipe) Object.assign(k, { recipe: out.recipe, about: out.about });
    }
    keep();
    render();
  }
  function talk() {
    const k = here.talk, text = h('textarea', { rows: k.messages.length ? 3 : 5, maxlength: 4000, placeholder: A('placeholder'), 'aria-label': A('hello') });
    text.value = k.draft;
    text.addEventListener('input', () => { k.draft = text.value; });
    const send = () => {
      const said = text.value.trim();
      if (!said || k.turn) return;
      k.messages.push({ who: 'you', text: said });
      Object.assign(k, { draft: '', missing: null, noModel: false, turn: newTurn() });
      ask(k);
    };
    text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !phone()) { e.preventDefault(); send(); } });
    const tell = (m) => h('li', { class: m.who, text: m.text });
    const first = k.missing && make[k.missing.what], ready = k.about;
    draw([
      h('ol', { class: 'crew-talk', 'aria-live': 'polite' }, tell({ who: 'model', text: k.was ? A('helloChange', { name: k.was.name }) : A('hello') }), k.messages.map(tell), k.turn ? tell({ who: 'model wait', text: t(k.away ? 'crew.ui.away' : 'crew.ui.thinking') }) : null),
      k.missing ? h('p', { class: 'apps-warn', text: k.missing.text }) : null,
      first && !(phone() && k.missing.what === 'source') ? button(A(`first.${k.missing.what}`), () => { box.close(); first(); }, 'btn ghost') : null,
      k.noModel && make.models && !phone() ? button(t('crew.ui.models'), () => { box.close(); make.models(); }, 'btn ghost') : null,
      ready ? h('article', { class: 'crew-card' }, h('h4', { text: `${k.recipe.icon || '📱'} ${typeof k.recipe.name === 'string' ? k.recipe.name : k.recipe.name[getLanguage()] || Object.values(k.recipe.name)[0]}` }), lines(A('does'), ready.does), h('p', { class: 'apps-note', text: ready.gives }), lines(A('needs'), ready.needs.map((n) => n.text)),
        act(A('ready'), async () => {
          const saved = await call('POST', 'apps', k.recipe);
          let out = saved.ok ? await call('POST', `apps/${k.recipe.id}/on`, { needs: ready.needs.map((n) => n.id) }) : saved;
          // (on already, and the answer got lost on the way)
          if (!out.ok && !k.was) { const now = await call('GET', `apps/${k.recipe.id}`); if (now.app?.status === 'on') out = { ok: true }; }
          if (out.ok) { if (!k.was) kept.forget(); filled.delete(k.recipe.id); await go({ at: 'app', id: k.recipe.id }); }
          return out;
        })) : null,
      text,
    ], [button(A('back'), () => { if (!k.was) kept.forget(); go(k.was ? { at: 'app', id: k.was.id } : { at: 'home' }); }, 'btn ghost'), h('button', { type: 'button', class: ready ? 'btn ghost' : 'btn', disabled: !!k.turn, onclick: send, text: t('crew.ui.send') })]);
    box.body.querySelector('.crew-talk').lastElementChild.scrollIntoView({ block: 'nearest' });
    if (!k.turn && !phone()) text.focus({ preventScroll: true });
  }

  const waits = () => [...runs.values()].filter((r) => r.status === 'waiting');
  return {
    /** The apps, or one time one of them ran. */
    /** One of the apps, by its id. */
    /** Making one, with what you want already written. */
    async create(words) { box.open(); await startTalk(null, words); },
    async show(id) { box.open(); await go({ at: 'app', id }); },
    async open(id = null) { box.open(); await go(id ? { at: 'run', id } : { at: 'home' }); },
    set(list) {
      const was = here.at === 'run' ? runs.get(here.id) : null;
      runs = new Map((Array.isArray(list) ? list : []).map((r) => [r.id, r]));
      // (the connection came back: the one you are looking at may have ended meanwhile, and nobody told this screen)
      if (was && !runs.has(was.id)) runs.set(was.id, was);
      if (box.isOpen && was?.open) call('GET', `app-runs/${was.id}`).then((out) => { if (out.ok) { runs.set(was.id, was); hear(out.run); } });
      else if (box.isOpen && here.at === 'home') home();
      onChange();
    },
    hear,
    /** Something changed in which there are, or in who they ask: drawn again, unless you are in the middle of something. */
    async refresh() { if (box.isOpen && here.at === 'home') { await load(); if (here.at === 'home') render(); } },
    get waiting() { return waits().length; },
    attention: () => [
      ...waits().map((r) => ({ key: `r:${r.id}:${r.steps.findIndex((s) => s.status === 'now')}`, who: `${r.icon} ${r.name}`, what: r.wait.kind === 'team' ? A('reads') : r.wait.text, since: r.at, label: t('attention.see'), go: () => open(r.id) })),
      ...[...runs.values()].filter((r) => ['done', 'failed'].includes(r.status) && !r.seen).map((r) => ({ key: `r:${r.id}:${r.status}`, who: `${r.icon} ${r.name}`, what: A(r.status === 'done' ? 'isReady' : 'couldNot'), since: r.endedAt || r.at, label: t('attention.see'), quiet: true, go: () => open(r.id) })),
    ],
  };
  function open(id) { document.getElementById('inbox')?.close(); box.open(); return go({ at: 'run', id }); }
}
