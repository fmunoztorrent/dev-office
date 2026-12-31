// What a Claude Code session asks you (a permission, a question with options, its plan), answered from the office:
// in the game or on your phone. Claude Code runs its PermissionRequest hook at the same time as it shows the
// dialog, and whoever answers first decides; our hook (integrations/claude-code/hook.mjs) waits here in a long
// poll. So it works in any terminal and in the desktop app, without herdr. The office never decides anything by
// itself: without your answer the hook says nothing and the dialog stays where it was.
//
// Its questions have the shape of the ones read from herdr's panes (server/prompts.js), with no pane.

import { EventEmitter } from 'node:events';
import { t } from '../public/i18n.js';
import { clip } from './roles.js';

const HOLD_MS = 50_000;           // how long a poll is held before it asks again
const GRACE_MS = 5_000;           // between two polls its hook is still there
const ALONE_MS = 11.5 * 3600_000; // what a job in the background waits for you before its usual «no»: you may be on
                                  // your phone, or asleep (a bit less than its hook's own limit, 12 h)
const TEXT_MAX = 6000;
const DONE_KEEP = 200;

// what could make the text on your screen be other than what will run: control characters and the ones that reorder text
const visible = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
/** The whole text, or its beginning and its end saying how much is missing: you never approve a cut text unaware. */
function whole(text, max = TEXT_MAX) {
  const s = visible(text);
  if (s.length <= max) return s;
  const half = Math.floor(max / 2);
  return `${s.slice(0, half)}\n\n${t('prompts.perm.cut', { n: s.length - 2 * half })}\n\n${s.slice(-half)}`;
}
const signed = (sign, text) => String(text ?? '').split('\n').map((l) => `${sign} ${l}`).join('\n');

/** What the tool would do, to the letter: a permission is given to exactly this. */
function detailOf(tool, input) {
  if (typeof input.command === 'string') return `$ ${input.command}`;
  const file = input.file_path || input.notebook_path || '';
  if (typeof input.new_string === 'string') return [file, signed('-', input.old_string), signed('+', input.new_string)].join('\n');
  if (Array.isArray(input.edits)) return [file, ...input.edits.map((e) => `${signed('-', e?.old_string)}\n${signed('+', e?.new_string)}`)].join('\n');
  if (typeof input.content === 'string') return [file, signed('+', input.content)].join('\n');
  if (file && Object.keys(input).length === 1) return file;
  return Object.entries(input).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n');
}

/** The rules Claude Code proposes so that it does not ask again, only for this session, and how to say them. */
function forSession(suggestions) {
  const list = (Array.isArray(suggestions) ? suggestions : []).filter((s) => (s?.type === 'addRules' && s.behavior === 'allow' && Array.isArray(s.rules) && s.rules.length) || (s?.type === 'setMode' && s.mode === 'acceptEdits') || (s?.type === 'addDirectories' && s.directories?.length));
  if (!list.length) return null;
  const said = list.flatMap((s) => (s.type === 'addRules' ? s.rules.map((r) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName)) : s.type === 'setMode' ? [t('prompts.perm.edits')] : s.directories));
  return { apply: list.map((s) => ({ ...s, destination: 'session' })), detail: whole(said.join(' · '), 1000) };
}

/** The question of a request, as the game shows it, and what each option decides. `step`: which of its questions, and what you marked. */
function present({ tool, input, suggestions }, step) {
  const allow = (more = {}) => ({ behavior: 'allow', updatedInput: input, ...more });
  const no = { behavior: 'deny', message: 'The user said no to this from Dev Team Office. Do not try to do the same in another way: go on with what does not need it, or ask what they prefer.' };
  if (tool === 'AskUserQuestion') {
    const q = input.questions[step.at];
    const options = q.options.map((o) => ({ label: visible(o.label), detail: visible(o.description) }));
    if (q.multiSelect) {
      options.forEach((o, i) => { o.label = `${step.marked.has(i) ? '☑' : '☐'} ${o.label}`; });
      if (step.marked.size) options.push({ label: t('prompts.perm.marked', { n: step.marked.size }), detail: '' });
    }
    const n = input.questions.length;
    return { question: whole(`${n > 1 ? `${step.at + 1}/${n} · ` : ''}${q.question}`), summary: clip(visible(q.question), 160), options, no };
  }
  if (tool === 'ExitPlanMode') {
    return {
      question: whole(input.plan || t('prompts.perm.plan')), summary: t('prompts.perm.plan'), no: { ...no, message: 'The user did not approve the plan from Dev Team Office. Keep planning: ask them what to change.' },
      options: [{ label: t('prompts.perm.planYes'), detail: '', out: allow() }, { label: t('prompts.perm.planNo'), detail: '' }],
    };
  }
  const why = clip(visible(input.description || ''), 200);
  const always = forSession(suggestions);
  const head = t('prompts.perm.may', { tool: visible(tool) });
  return {
    question: whole([why ? `${head} ${why}` : head, detailOf(tool, input)].filter(Boolean).join('\n\n')),
    summary: why ? `${head} ${why}` : head, no,
    options: [
      { label: t('prompts.perm.once'), detail: '', out: allow() },
      ...(always ? [{ label: t('prompts.perm.session'), detail: always.detail, out: allow({ updatedPermissions: always.apply }) }] : []),
      { label: t('prompts.perm.no'), detail: '' },
    ],
  };
}

const okAsk = (input) => Array.isArray(input.questions) && input.questions.length > 0 && input.questions.every((q) => q?.question && Array.isArray(q.options) && q.options.length);

export class PermissionDesk extends EventEmitter {
  /** @param officeOf  (payload) => the office of that session */
  constructor({ officeOf = () => null, holdMs = HOLD_MS, graceMs = GRACE_MS, aloneMs = ALONE_MS, now = () => Date.now() } = {}) {
    super();
    Object.assign(this, { officeOf, holdMs, graceMs, aloneMs, now });
    this.asks = new Map();  // id → what waits for you
    this.done = new Map();  // id → what was decided, for a poll that comes late
    this.gaveUp = new Set(); // jobs in the background you did not answer once: the next ones do not wait
    this.rev = 0;
  }

  #settle(ask, decision, { answered = false } = {}) {
    if (!this.asks.delete(ask.id)) return;
    clearTimeout(ask.grace); clearTimeout(ask.limit);
    this.done.set(ask.id, decision);
    if (this.done.size > DONE_KEEP) this.done.delete(this.done.keys().next().value);
    this.#reply(ask, decision ? { decision } : { stop: true });
    this.emit('gone', ask, { answered });
    this.emit('change', ask.office);
  }
  #reply(ask, out) {
    const { reply } = ask;
    ask.reply = null;
    if (reply) { clearTimeout(reply.timer); reply.resolve(out); }
  }

  /**
   * The hook of a request asks: { id, session_id, cwd, tool_name, tool_input, permission_suggestions, alone }.
   * Resolves with { decision } (what to tell Claude Code), { again: true } or { stop: true } (nobody decides here).
   * `gone` is called with what to do when that connection is lost.
   */
  wait(p = {}, gone = () => {}) {
    const id = String(p.id || '');
    const input = p.tool_input && typeof p.tool_input === 'object' ? p.tool_input : {};
    if (!/^[\w-]{8,64}$/.test(id) || !p.session_id || !p.tool_name || (p.tool_name === 'AskUserQuestion' && !okAsk(input))) return Promise.resolve({ stop: true });
    if (this.done.has(id)) { const d = this.done.get(id); return Promise.resolve(d ? { decision: d } : { stop: true }); }
    const session = String(p.session_id);
    let ask = this.asks.get(id);
    if (!ask) {
      if (p.alone && this.gaveUp.has(session)) return Promise.resolve({ stop: true });
      ask = {
        id, session, sub: p.agent_id || null, agent: 'claude-code', cwd: p.cwd || null, pane: null, herdrPane: p.herdr_pane || null, office: this.officeOf(p), since: this.now(), rev: ++this.rev,
        tool: String(p.tool_name), input, suggestions: p.permission_suggestions, step: { at: 0, marked: new Set(), answers: {} }, reply: null,
      };
      ask.shown = present(ask, ask.step);
      this.asks.set(id, ask);
      if (p.alone) { ask.limit = setTimeout(() => { this.gaveUp.add(session); this.#settle(ask, null); }, this.aloneMs); ask.limit.unref?.(); }
      this.emit('new', this.get(id));
      this.emit('change', ask.office);
    }
    clearTimeout(ask.grace);
    this.#reply(ask, { again: true });
    return new Promise((resolve) => {
      const reply = { resolve, timer: setTimeout(() => { if (ask.reply === reply) { this.#reply(ask, { again: true }); this.#grace(ask); } }, this.holdMs) };
      reply.timer.unref?.();
      ask.reply = reply;
      // its hook is gone: Claude Code ended it, because you answered on the computer
      gone(() => { if (ask.reply === reply) { clearTimeout(reply.timer); ask.reply = null; this.#grace(ask); } });
    });
  }
  #grace(ask) {
    clearTimeout(ask.grace);
    ask.grace = setTimeout(() => this.#settle(ask, null), this.graceMs);
    ask.grace.unref?.();
  }

  /** The session's own events: the tool that was waiting has run, or the session moved on. */
  onEvent({ session_id: session, hook_event_name: event, tool_name: tool, tool_input: input, agent_id: sub } = {}) {
    if (!session || !this.asks.size) return;
    const ended = ['Stop', 'UserPromptSubmit', 'SessionEnd'].includes(event);
    const ran = ['PostToolUse', 'PostToolUseFailure'].includes(event);
    if (!ended && !ran) return;
    if (event === 'SessionEnd') this.gaveUp.delete(session);
    for (const a of [...this.asks.values()]) {
      if (a.session !== session) continue;
      if (event === 'SessionEnd' || (ended && !a.sub && !sub) || (ran && a.tool === tool && (a.sub || null) === (sub || null) && JSON.stringify(a.input) === JSON.stringify(input))) this.#settle(a, null);
    }
  }

  #public(a) { const { id, rev, session, agent, cwd, pane, herdrPane, office, since, shown } = a; return { id, rev, session, agent, cwd, pane, herdrPane, office, since, question: shown.question, summary: shown.summary, options: shown.options.map(({ label, detail }) => ({ label, detail })), cursor: -1, no: a.tool === 'AskUserQuestion' }; }
  get(id) { const a = this.asks.get(id); return a ? this.#public(a) : null; }
  list(office) { return [...this.asks.values()].filter((a) => !office || a.office === office).sort((a, b) => a.since - b.since).map((a) => this.#public(a)); }

  /** Your answer: `option` (from 0) or `cancel` (no), for the question `rev` you saw. */
  answer(id, { rev, option, cancel = false } = {}) {
    const ask = this.asks.get(id);
    if (!ask) return { ok: false, status: 404 };
    // giving a permission needs to say which question it is for
    if (Number(rev) !== ask.rev) return { ok: false, status: 409, reason: 'changed' };
    if (cancel) { this.#settle(ask, ask.shown.no, { answered: true }); return { ok: true, answer: null }; }
    const chosen = Number.isInteger(option) ? ask.shown.options[option] : null;
    if (!chosen) return { ok: false, status: 400, reason: 'option' };
    if (ask.tool !== 'AskUserQuestion') { this.#settle(ask, chosen.out || ask.shown.no, { answered: true }); return { ok: true, answer: chosen.label }; }
    const { step, input } = ask;
    const q = input.questions[step.at];
    const next = () => { ask.rev = ++this.rev; ask.shown = present(ask, step); this.emit('change', ask.office); return { ok: true, answer: chosen.label, more: true }; };
    if (q.multiSelect && option < q.options.length) { if (!step.marked.delete(option)) step.marked.add(option); return next(); }
    step.answers[q.question] = q.multiSelect ? q.options.filter((_, i) => step.marked.has(i)).map((o) => o.label).join(', ') : q.options[option].label;
    step.marked = new Set();
    if (++step.at < input.questions.length) return next();
    this.#settle(ask, { behavior: 'allow', updatedInput: { ...input, answers: step.answers } }, { answered: true });
    return { ok: true, answer: step.answers[q.question] };
  }

  /** The office closes: every hook asks again later (another office may be starting). */
  close() { for (const a of this.asks.values()) { clearTimeout(a.grace); clearTimeout(a.limit); this.#reply(a, { again: true }); } this.asks.clear(); }
}
