// Direct prompt triage: when the words alone do not tell whether a prompt is a question to answer in
// the conversation or work to hand to the agent, a lightweight model (the office's intelligence model)
// reads it and answers ask | do with a confidence. Rules stay first: only the ambiguous fallback asks
// the model, and if it is off, slow, fails or is unsure, the rules' default stands. The model only
// classifies: it never runs work or decides a destination.

import { t as tr } from '../public/i18n.js';
import { readIntent } from '../public/ask.js';

export const TRIAGE_MAX = 4000; // matches the direct prompt's top (public/prompt-ui.js)
export const TRIAGE_MIN_CONFIDENCE = 0.6;
export const TRIAGE_TIMEOUT = 5; // seconds; the configured intelligence timeout can lower it
export const TRIAGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'confidence'],
  properties: {
    intent: { type: 'string', enum: ['ask', 'do'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
  },
};

/** The model's answer, checked: { intent, confidence } or null. */
export function normalizeTriage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const intent = raw.intent === 'ask' ? 'ask' : raw.intent === 'do' ? 'do' : null;
  if (!intent) return null;
  const n = Number(raw.confidence);
  return { intent, confidence: Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0 };
}

/** What the model is asked to classify: the prompt, whether an input is attached, and the schema. */
export function triagePrompt({ text, attached = true } = {}) {
  const system = [
    'You classify one prompt the user wrote in a coding agent office. Decide whether it is a question to answer conversationally in the chat or a request for work for an agent to perform.',
    '- ask: wants information, an explanation, an opinion, a written answer, a definition, a suggestion, or conversation (a greeting, a small talk). Nothing should be created, changed, run, installed, published or executed.',
    '- do: wants work done: create, write, modify, fix, build, refactor, run, test, install, configure, publish, save to the archive, send somewhere, or carry out a plan.',
    'A conversational lead-in (perfecto, ahora, ok, gracias, perfect, now) is not a question by itself: judge what follows it. Asking for a written list, summary, comparison or explanation is ask, not do.',
    attached ? 'An input (an article or document) is attached: asking about it is ask; asking to do something with it (create a post, save a skill, publish) is do.' : 'No input is attached.',
    'Never invent work. If the prompt is ambiguous, give the most likely intent with a lower confidence.',
    'Answer with one JSON object only: {"intent":"ask"|"do","confidence":0.0-1.0}.',
  ].join('\n');
  const user = `THE PROMPT\n${String(text ?? '').slice(0, TRIAGE_MAX)}`;
  return { system, user };
}

export class TriageDesk {
  /**
   * @param intelligence the model (server/intelligence.js): read-only classifier; off means rules only
   * @param timeout      seconds for one classification (never more than the intelligence timeout)
   */
  constructor({ intelligence = null, timeout = TRIAGE_TIMEOUT } = {}) {
    Object.assign(this, { intelligence, timeout });
  }

  get enabled() { return !!this.intelligence?.enabled; }

  /**
   * { ok: true, intent: 'ask' | 'do', confidence, source: 'rules' | 'model' }, or { ok: false, status, error }.
   * Clear words are answered by the rules without calling the model; only an ambiguous prompt asks it.
   */
  async classify({ text, attached = true } = {}) {
    const raw = String(text ?? '').trim();
    if (!raw) return { ok: false, status: 400, error: tr('err.taskEmpty') };
    if (raw.length > TRIAGE_MAX) return { ok: false, status: 413, error: tr('err.taskTooLong', { n: TRIAGE_MAX }) };
    const rule = readIntent(raw, { attached: !!attached });
    if (rule.certain) return { ok: true, intent: rule.intent, confidence: 1, source: 'rules' };
    if (!this.enabled) return { ok: true, intent: rule.intent, confidence: 0, source: 'rules' };
    const { system, user } = triagePrompt({ text: raw, attached: !!attached });
    const out = await this.intelligence.ask({ system, user, schema: TRIAGE_SCHEMA, timeout: this.timeout });
    const parsed = out.ok ? normalizeTriage(out.json) : null;
    if (parsed && parsed.confidence >= TRIAGE_MIN_CONFIDENCE) return { ok: true, intent: parsed.intent, confidence: parsed.confidence, source: 'model' };
    return { ok: true, intent: rule.intent, confidence: 0, source: 'rules' };
  }
}
