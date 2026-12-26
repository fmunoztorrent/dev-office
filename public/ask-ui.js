// The ask modal: questions (about an attached input, like the YouTube researcher's article, or straight
// from the dock) are answered by the agent chosen in the direct prompt, in a thread inside the game. Each
// answer can be followed up: the agent receives what was already asked and answered (and the input, when
// there is one). Enter makes a new line; Cmd/Ctrl+Enter sends. A request to do work goes to work as a task
// instead (POST /v1/prompt), like any direct prompt. The server saves each question/answer and each work
// prompt in the library (server/prompt-ledger.js).

import { t } from './i18n.js';
import { netError } from './net.js';
import { renderMarkdown } from './markdown.js';
import { readIntent, triageIntent, composeAsk, ASK_MAX } from './ask.js';
import { composePrompt, PROMPT_MAX } from './prompt-ui.js';
import { AGENT_NAME } from './targets.js';

const $ = (id) => document.getElementById(id);
const A = (k, vars) => t(`ui.ask.${k}`, vars);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const folderOf = (dir) => String(dir || '').split(/[\\/]/).filter(Boolean).pop() || String(dir || '');

export function createAsk() {
  const dlg = $('ask');
  const titleEl = $('ask-title');
  const thread = $('ask-thread'), text = $('ask-text'), note = $('ask-note'), go = $('ask-send'), inputBox = $('ask-input'), whoLine = $('ask-who');
  let state = null;
  let busy = false;

  function paintMode() {
    const withInput = !!state?.input;
    titleEl.dataset.i18n = withInput ? 'ui.ask.title' : 'ui.ask.titlePlain';
    titleEl.textContent = A(withInput ? 'title' : 'titlePlain');
    text.dataset.i18nPh = withInput ? 'ui.ask.placeholder' : 'ui.ask.placeholderPlain';
    text.placeholder = A(withInput ? 'placeholder' : 'placeholderPlain');
  }

  function paintInput() {
    inputBox.hidden = !state?.input;
    inputBox.replaceChildren();
    if (!state?.input) return;
    inputBox.title = A('inputHint');
    const label = el('span', 'dp-input-label', `${A('input')}:`);
    const name = el('span', 'dp-input-title', `${state.input.icon ? `${state.input.icon} ` : ''}${state.input.label || state.input.kind || ''} · ${state.input.title || ''}`);
    inputBox.append(label, name);
  }

  function paintWho() {
    if (!state) { whoLine.textContent = ''; return; }
    const agent = AGENT_NAME[state.agent] || state.agent;
    const parts = [A('who', { agent, model: state.model || t('who.ownModel') })];
    if (state.cwd) parts.push(A('where', { folder: folderOf(state.cwd) }));
    whoLine.textContent = parts.join(' · ');
    whoLine.title = state.cwd || '';
  }

  function paintThread() {
    if (!state) { thread.replaceChildren(); return; }
    const nodes = state.thread.map((m) => {
      if (m.role === 'user') return el('div', 'ask-msg ask-u', m.text);
      if (m.role === 'system') return el('p', 'ask-sys', m.text);
      const bubble = el('div', 'ask-msg ask-a');
      if (m.pending) bubble.append(el('span', 'ask-pending', A('thinking')));
      else if (m.error) { bubble.classList.add('err'); bubble.textContent = m.error; }
      else bubble.innerHTML = renderMarkdown(m.text);
      return bubble;
    });
    thread.replaceChildren(...nodes);
    thread.scrollTop = thread.scrollHeight;
  }

  async function sendQuestion(body) {
    const st = state;
    const composed = composeAsk(body, st.input, { history: st.history });
    if (composed === null) { note.textContent = A('tooLong', { n: ASK_MAX }); return; }
    busy = true;
    go.disabled = true;
    note.textContent = '';
    text.value = '';
    st.thread.push({ role: 'user', text: body });
    const answer = { role: 'assistant', pending: true };
    st.thread.push(answer);
    paintThread();
    try {
      const r = await fetch('/v1/instructions', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'answer', text: composed, title: body, agent: st.agent, ...(st.model ? { model: st.model } : {}), ...(st.cwd ? { cwd: st.cwd } : {}) }),
      });
      const out = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
      if (state !== st || !dlg.open) return;
      answer.pending = false;
      if (!out.ok) answer.error = A('failed', { error: out.error || `HTTP ${r.status}` });
      else { answer.text = out.answer; st.history.push({ q: body, a: out.answer }); }
    } catch (err) {
      if (state !== st || !dlg.open) return;
      answer.pending = false;
      answer.error = A('failed', { error: netError(err) });
    } finally {
      if (state === st) {
        busy = false;
        go.disabled = !st.agent;
        paintThread();
        text.focus();
      }
    }
  }

  async function sendWork(body) {
    const st = state;
    const kind = st.input?.label || st.input?.kind || '';
    const said = composePrompt(body, st.input, {
      head: st.input ? t('ui.prompt.inputHead', { kind, title: st.input.title || '', id: st.input.id ?? '' }) : '',
      more: st.input ? t('ui.prompt.inputMore', { id: st.input.id ?? '' }) : '',
    });
    if (said === null) { note.textContent = A('tooLong', { n: PROMPT_MAX }); return; }
    busy = true;
    go.disabled = true;
    note.textContent = '';
    try {
      const r = await fetch('/v1/prompt', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: said, title: body, agent: st.agent, model: st.model, ...(st.cwd ? { cwd: st.cwd } : {}), fresh: st.fresh }),
      });
      const out = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
      if (state !== st || !dlg.open) return;
      if (!out.ok) { note.textContent = out.error || '?'; return; }
      // It is work now: close the thread and let the office take the requirement (the task dispatches
      // the manager and the team in the game); a failure above keeps the thread open with its reason.
      text.value = '';
      st.fresh = false;
      state = null;
      busy = false;
      dlg.close();
    } catch (err) {
      if (state === st) note.textContent = netError(err);
    } finally {
      if (state === st) {
        busy = false;
        go.disabled = !st.agent;
        paintThread();
        text.focus();
      }
    }
  }

  async function sendNow() {
    if (!state || busy) return;
    const body = text.value.trim();
    if (!body) { note.textContent = A('empty'); return; }
    note.textContent = '';
    const st = state;
    const read = readIntent(body, { attached: true });
    let intent = read.intent;
    if (!read.certain) {
      busy = true;
      go.disabled = true;
      note.textContent = t('ui.prompt.triaging');
      try { intent = await triageIntent(body, { attached: true, fallback: read.intent }); }
      finally { if (state === st) { busy = false; go.disabled = !st.agent; } }
      if (state !== st || !dlg.open) return;
      note.textContent = '';
    }
    if (intent === 'do') { await sendWork(body); return; }
    await sendQuestion(body);
  }

  function open({ input = null, text: first = '', agent = '', model = '', cwd = '', fresh = false } = {}) {
    state = {
      input: input && typeof input === 'object' && (input.id || input.title) ? { ...input } : null,
      agent: String(agent || ''), model: String(model || ''), cwd: String(cwd || ''), fresh: !!fresh,
      thread: [], history: [],
    };
    busy = false;
    note.textContent = '';
    text.value = '';
    paintMode();
    paintInput();
    paintWho();
    paintThread();
    go.disabled = !state.agent;
    if (!dlg.open) dlg.showModal();
    if (first) sendQuestion(String(first));
    else text.focus();
  }

  function close() { if (dlg.open) dlg.close(); }

  $('ask-form').onsubmit = (e) => { e.preventDefault(); sendNow(); };
  text.onkeydown = (e) => {
    // Enter inserts a new line (the box is multi-line); Cmd/Ctrl+Enter sends.
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); sendNow(); }
  };
  $('ask-close').onclick = () => dlg.close();
  dlg.addEventListener('close', () => {
    state = null;
    busy = false;
    thread.replaceChildren();
    inputBox.replaceChildren();
    note.textContent = '';
  });
  return { open, close, isOpen: () => dlg.open };
}
