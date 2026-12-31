// The direct prompt (⌨ in the dock, `k`): what you write goes as it is to the agent you pick (the last one you used, or
// the first one installed) with the model you pick (or its own), in a registered project's folder or the office's. The office decides whether it continues
// a context (POST /v1/prompt): that agent's session open there, or its last one there if it is recent; the dialog says
// which before you send, and you can ask for a new session instead. A question (with an attached input or straight from
// the dock) opens the answer thread, where the answer is shown and followed up; only work is delegated at once. A plugin
// may hand it an input (an article from the YouTube researcher's desk: { kind, id, title, body… }): it shows attached
// (it cannot be removed) and goes with the prompt (what does not fit whole is named with its archive id). Opened from
// the dock it has no input and no article list.
//
// If someone of yours advises you (server/advice.js), they read a work request before it goes. Only when there is something
// worth stopping for, their sentence stays here with what you could do instead; sending again sends it as it is.

import { t } from './i18n.js';
import { netError } from './net.js';
import { fillWho, installedOf } from './who.js';
import { readIntent, triageIntent } from './ask.js';

const $ = (id) => document.getElementById(id);
const P = (k, v) => t(`ui.prompt.${k}`, v);
const LAST = 'dto.prompt.agent', LAST_WHERE = 'dto.prompt.where';
const ADVICE_MS = 7000;
const RECENT_MS = 12 * 3600_000;
export const PROMPT_MAX = 4000; // matches server/tasks.js TEXT_MAX: one task's text
const opt = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const sameDir = (a, b) => !!a && !!b && a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

/**
 * The text the agent receives: the attached input first (as much of it as fits in `max`), then what you
 * wrote. `head` introduces the input and `more` says where the rest is; null when it does not fit.
 */
export function composePrompt(text, input = null, { head = '', more = '', max = PROMPT_MAX } = {}) {
  const asked = String(text ?? '').trim();
  if (!input) return asked.length <= max ? asked : null;
  const kind = input.label || input.kind || '';
  const top = head || `📥 ${kind} «${input.title || ''}»${input.id != null ? ` (${input.id})` : ''}`.trim();
  const tail = String(asked ? `\n\n${asked}` : '');
  if (top.length + tail.length > max) return null;
  const room = max - top.length - tail.length;
  const src = String(input.text ?? input.body ?? '').trim();
  if (!src) return top + tail;
  const all = src.split('\n').map((line) => `│ ${line}`);
  const total = all.reduce((n, l) => n + 1 + l.length, 0);
  if (total <= room) return `${[top, ...all].join('\n')}${tail}`;
  // it does not fit whole: keep room for the line naming where the rest is
  const budget = room - (more ? 1 + more.length : 0);
  const lines = [];
  let used = 0;
  for (const l of all) {
    if (used + 1 + l.length > budget) break;
    lines.push(l);
    used += 1 + l.length;
  }
  if (more && used + 1 + more.length <= room) lines.push(more);
  return `${[top, ...lines].join('\n')}${tail}`;
}

/**
 * Where a direct prompt can go: the registered projects' folders, once each. A plugin persona's own folder
 * (<data>/plugin-agents/<plugin>, where her agent lives) is not a project destination, and neither is the
 * office's own folder repeated: the first choice is already the office (to improve the game itself).
 */
export function promptTargets(agents = [], officeDir = '') {
  const seen = new Set();
  return (Array.isArray(agents) ? agents : []).filter((x) => {
    if (!x?.registered || !x.path) return false;
    if (String(x.path).split(/[\\/]/).includes('plugin-agents')) return false;
    if (officeDir && sameDir(x.path, officeDir)) return false;
    if (seen.has(x.path)) return false;
    seen.add(x.path);
    return true;
  });
}

/**
 * @param getSessions  () => the sessions the browser knows (Map id → { source, cwd, lastAt, status })
 * @param getLive      () => the agents connected now ([{ agent, session, cwd }])
 * @param defaultCwd   () => the office's folder
 * @param hhmm         (ts) => a time in the office's zone
 * @param advised      () => someone advises you (asked only then: without one, nothing waits)
 * @param onWay        ({ kind, id }, text) => you take what they offer: someone, an app, making one of them
 * @param onAsk        ({ input, text, agent, model, cwd, fresh }) => opens the answer thread when a
 *                     question is asked (about an attached input, or straight from the dock)
 */
export function createPrompt({ getSessions = () => new Map(), getLive = () => [], defaultCwd = () => '', hhmm = (ts) => new Date(ts).toLocaleTimeString(), onAsk = null, advised = () => false, onWay = () => {} } = {}) {
  const dlg = $('prompt');
  const agent = $('dp-agent'), where = $('dp-where'), text = $('dp-text'), fresh = $('dp-fresh'), note = $('dp-note'), ctx = $('dp-context'), go = $('dp-send'), inputBox = $('dp-input');
  const summary = $('dp-summary');
  let installed = [], projects = [], input = null, who = () => ({ agent: agent.value, model: '' }), sending = false, heard = ''; // (heard: the text they already had their say about)

  /** The input attached to the prompt (an article): its name. It stays attached; none from the dock. */
  function paintInput() {
    inputBox.hidden = !input;
    inputBox.replaceChildren();
    if (!input) return;
    inputBox.title = P('inputHint');
    const label = el('span', 'dp-input-label', `${P('input')}:`);
    const name = el('span', 'dp-input-title', `${input.icon ? `${input.icon} ` : ''}${input.label || input.kind || ''} · ${input.title || ''}`);
    inputBox.append(label, name);
  }

  const advice = $('dp-advice');
  /** What they have to say, with what you could do instead; nothing (null) takes it away. */
  function tell(out) {
    advice.hidden = !out;
    go.textContent = out ? t('advice.anyway') : P('send');
    advice.replaceChildren(...(out ? [el('b', '', [out.who.name, out.who.title].filter(Boolean).join(' · ')), el('p', '', out.say), ...(out.ways.length ? [ways(out.ways)] : [])] : []));
  }
  function ways(list) {
    const row = el('div', 'dp-ways');
    row.append(...list.map((w) => {
      const b = el('button', 'btn ghost', w.label);
      b.type = 'button';
      b.onclick = () => {
        const said = text.value.trim();
        if (w.kind === 'agent') { agent.value = w.id; agent.dispatchEvent(new Event('change')); tell(null); send(); return; }
        dlg.close(); text.value = ''; onWay(w, typeof w.text === 'string' && w.text ? w.text : said);
      };
      return b;
    }));
    return row;
  }
  /** Whether it is worth stopping: they are asked once for each text, and you never wait long for it. */
  async function counsel(body) {
    if (input || heard === body || !advised()) return false;
    heard = body;
    const out = await fetch('/v1/advise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: body, agent: agent.value }), signal: AbortSignal.timeout?.(ADVICE_MS) }).then((r) => r.json()).catch(() => null);
    if (!out?.ok || !out.say || !out.who || !dlg.open || text.value.trim() !== body) return false;
    tell({ ...out, ways: Array.isArray(out.ways) ? out.ways.filter((w) => w.kind !== 'agent' || installed.some((x) => x.id === w.id)) : [] });
    return true;
  }

  const dir = () => where.value || defaultCwd();
  /** What sending now would do: go on in its open session, continue its last one there, or start one. */
  function preview() {
    const picked = agent.selectedOptions[0]?.textContent || '';
    summary.textContent = agent.value && where.options.length ? P('summary', { agent: picked, where: where.selectedOptions[0]?.dataset.name || '' }) : picked || P('none');
    if (!agent.value) { ctx.textContent = P('none'); return; }
    if (fresh.checked) { ctx.textContent = P('newOne'); return; }
    const live = getLive().find((c) => c.agent === agent.value && c.session && sameDir(c.cwd, dir()));
    if (live) { ctx.textContent = P('live', { session: live.session }); return; }
    const last = [...getSessions().values()].filter((s) => s.source === agent.value && sameDir(s.cwd, dir()) && Date.now() - s.lastAt < RECENT_MS).sort((a, b) => b.lastAt - a.lastAt)[0];
    ctx.textContent = last && ['claude-code', 'opencode', 'pi'].includes(agent.value) ? P('resumable', { at: hhmm(last.lastAt) }) : P('newOne');
  }

  async function open({ input: next = null } = {}) {
    input = next && typeof next === 'object' && (next.id || next.title) ? { ...next } : null;
    paintInput();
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
      // one entry per folder (two agents registered on the same folder are the same place); never a plugin's
      projects = promptTargets(a.agents || [], defaultCwd());
    } catch (err) { note.textContent = netError(err); }
    who = fillWho(agent, $('dp-model'), installed, { keep: { agent: agent.value || localStorage.getItem(LAST) || '', model: $('dp-model').value }, onChange: preview });
    const first = !where.options.length, was = where.value;
    const base = defaultCwd().split('/').filter(Boolean).pop() || defaultCwd();
    const place = (value, text, name, title) => { const o = opt(value, text); o.title = title; o.dataset.name = name; return o; };
    where.replaceChildren(place('', `${P('office')} (${base})`, P('officeShort'), defaultCwd()), ...projects.map((p) => place(p.path, p.name || p.id, p.name || p.id, p.path)));
    // where: what you had picked; the first time, where you sent the last one, or your project (the office's own folder is to improve the game)
    const last = localStorage.getItem(LAST_WHERE), has = (path) => projects.some((p) => p.path === path);
    if (!first) { if (has(was)) where.value = was; } else if (last !== '') where.value = has(last) ? last : projects[0]?.path || '';
    go.disabled = !installed.length;
    preview();
    text.focus();
  }

  async function send(e) {
    e?.preventDefault();
    if (sending) return;
    const body = text.value.trim();
    if (!body) { note.textContent = P('empty'); return; }
    sending = true;
    go.disabled = true;
    note.textContent = '';
    try {
      // A question (with an input attached or straight from the dock) is answered in the thread modal;
      // only work goes as a task to the agent. Clear words decide by rules; if they are ambiguous, the
      // lightweight triage model breaks the tie, and on any failure the rules' default stands.
      const read = readIntent(body, { attached: !!input });
      let intent = read.intent;
      if (!read.certain) {
        note.textContent = P('triaging');
        intent = await triageIntent(body, { attached: !!input, fallback: read.intent });
        if (!dlg.open) return;
      }
      if (onAsk && intent === 'ask') {
        const asked = { input: input ? { ...input } : null, text: body, ...who(), cwd: dir(), fresh: fresh.checked };
        text.value = '';
        fresh.checked = false;
        dlg.close();
        onAsk(asked);
        return;
      }
      if (await counsel(body)) { note.textContent = ''; return; }
      const said = composePrompt(body, input, {
        head: input ? P('inputHead', { kind: input.label || input.kind || '', title: input.title || '', id: input.id ?? '' }) : '',
        more: input ? P('inputMore', { id: input.id ?? '' }) : '',
      });
      if (said === null) { note.textContent = P('tooLong', { n: PROMPT_MAX }); return; }
      note.textContent = '';
      const r = await fetch('/v1/prompt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: said, title: body, ...who(), cwd: dir(), fresh: fresh.checked }) });
      const out = await r.json();
      if (!out.ok) { note.textContent = out.error || '?'; return; }
      localStorage.setItem(LAST, agent.value); localStorage.setItem(LAST_WHERE, where.value);
      text.value = ''; heard = '';
      fresh.checked = false;
      input = null;
      paintInput();
      dlg.close();
    } catch (err) {
      note.textContent = netError(err);
    } finally {
      sending = false;
      go.disabled = !installed.length;
    }
  }

  dlg.addEventListener('close', () => { input = null; heard = ''; paintInput(); tell(null); });
  text.addEventListener('input', () => { if (!advice.hidden) tell(null); });
  where.onchange = fresh.onchange = preview;
  $('dp-form').onsubmit = send;
  text.onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); };
  $('dp-close').onclick = () => dlg.close();
  $('open-prompt').onclick = () => open();
  return { open, isOpen: () => dlg.open };
}
