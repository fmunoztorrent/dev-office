// The direct prompt (⌨ in the dock, `k`): what you write goes as it is to the agent you pick (the last one you used, or
// the first one installed) with the model you pick (or its own), in a registered project's folder or the office's. The office decides whether it continues
// a context (POST /v1/prompt): that agent's session open there, or its last one there if it is recent; the dialog says
// which before you send, and you can ask for a new session instead.

import { t } from './i18n.js';
import { netError } from './net.js';
import { fillWho, installedOf } from './who.js';

const $ = (id) => document.getElementById(id);
const P = (k, v) => t(`ui.prompt.${k}`, v);
const LAST = 'dto.prompt.agent';
const RECENT_MS = 12 * 3600_000;
const opt = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });
const sameDir = (a, b) => !!a && !!b && a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

/**
 * @param getSessions  () => the sessions the browser knows (Map id → { source, cwd, lastAt, status })
 * @param getLive      () => the agents connected now ([{ agent, session, cwd }])
 * @param defaultCwd   () => the office's folder
 * @param hhmm         (ts) => a time in the office's zone
 */
export function createPrompt({ getSessions = () => new Map(), getLive = () => [], defaultCwd = () => '', hhmm = (ts) => new Date(ts).toLocaleTimeString() } = {}) {
  const dlg = $('prompt');
  const agent = $('dp-agent'), where = $('dp-where'), text = $('dp-text'), fresh = $('dp-fresh'), note = $('dp-note'), ctx = $('dp-context'), go = $('dp-send');
  let installed = [], projects = [], who = () => ({ agent: agent.value, model: '' });

  const dir = () => where.value || defaultCwd();
  /** What sending now would do: go on in its open session, continue its last one there, or start one. */
  function preview() {
    if (!agent.value) { ctx.textContent = P('none'); return; }
    if (fresh.checked) { ctx.textContent = P('newOne'); return; }
    const live = getLive().find((c) => c.agent === agent.value && c.session && sameDir(c.cwd, dir()));
    if (live) { ctx.textContent = P('live', { session: live.session }); return; }
    const last = [...getSessions().values()].filter((s) => s.source === agent.value && sameDir(s.cwd, dir()) && Date.now() - s.lastAt < RECENT_MS).sort((a, b) => b.lastAt - a.lastAt)[0];
    ctx.textContent = last && ['claude-code', 'opencode', 'pi'].includes(agent.value) ? P('resumable', { at: hhmm(last.lastAt) }) : P('newOne');
  }

  async function open() {
    note.textContent = '';
    if (!dlg.open) dlg.showModal();
    // the first time the lists are still coming (finding the installed agents takes a moment): say so, never blank
    if (!agent.options.length) {
      agent.replaceChildren(opt('', P('loading')));
      $('dp-model').replaceChildren(opt('', P('loading')));
      go.disabled = true;
    }
    text.focus();
    try {
      const [l, a] = await Promise.all([fetch('/v1/launchers').then((r) => r.json()), fetch('/v1/agents').then((r) => r.json())]);
      installed = installedOf(l);
      // one entry per folder (two agents registered on the same folder are the same place)
      projects = (a.agents || []).filter((x, i, all) => x.registered && x.path && all.findIndex((y) => y.registered && y.path === x.path) === i);
    } catch (err) { note.textContent = netError(err); }
    who = fillWho(agent, $('dp-model'), installed, { keep: { agent: agent.value || localStorage.getItem(LAST) || '', model: $('dp-model').value }, onChange: preview });
    const was = where.value;
    const base = defaultCwd().split('/').filter(Boolean).pop() || defaultCwd();
    where.replaceChildren(Object.assign(opt('', `${P('office')} (${base})`), { title: defaultCwd() }), ...projects.map((p) => Object.assign(opt(p.path, p.name || p.id), { title: p.path })));
    if (projects.some((p) => p.path === was)) where.value = was;
    go.disabled = !installed.length;
    preview();
    text.focus();
  }

  async function send(e) {
    e.preventDefault();
    const body = text.value.trim();
    if (!body) { note.textContent = P('empty'); return; }
    go.disabled = true;
    note.textContent = '';
    try {
      const r = await fetch('/v1/prompt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: body, ...who(), cwd: dir(), fresh: fresh.checked }) });
      const out = await r.json();
      if (!out.ok) { note.textContent = out.error || '?'; return; }
      localStorage.setItem(LAST, agent.value);
      text.value = '';
      fresh.checked = false;
      const name = agent.selectedOptions[0]?.textContent || agent.value;
      note.textContent = out.continued === 'live' ? P('sentLive') : out.continued === 'resumed' ? P('sentResumed') : P('sentNew', { agent: name });
      preview();
    } catch (err) { note.textContent = netError(err); } finally { go.disabled = !installed.length; }
  }

  where.onchange = fresh.onchange = preview;
  $('dp-form').onsubmit = send;
  text.onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); };
  $('dp-close').onclick = () => dlg.close();
  $('open-prompt').onclick = open;
  return { open, isOpen: () => dlg.open };
}
