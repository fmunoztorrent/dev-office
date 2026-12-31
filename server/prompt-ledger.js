// The prompt log in the archive: each prompt sent to an agent is saved as a library entry (kind
// "prompt") with the exact prompt, the agent and model that took it, the session id generated or
// continued for it, and its result when it is known: the answer of a question in the article
// thread, or what the task printed / left when it finished. The same entry is updated when the
// session or the result arrives; nothing is duplicated. Questions answered in the thread (no
// session) are saved on their own too, so a summary can be reused later as another prompt's input.

import { t } from '../public/i18n.js';

const TITLE_MAX = 200;
const PROMPT_MAX = 200_000;
const RESULT_MAX = 200_000;

const cleanTitle = (title, prompt, agent) => {
  const one = (s) => String(s ?? '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
  const text = one(title) || one(prompt) || t('promptLog.defaultTitle', { agent: agent || '' });
  return text.replace(/\s+/g, ' ').slice(0, TITLE_MAX);
};
const sourceOf = (from) => {
  const s = String(from ?? '').trim();
  return !s || /^you$/i.test(s) ? t('events.you') : s.slice(0, 60);
};
const resultOf = (task) => {
  if (typeof task?.result === 'string' && task.result.trim()) return task.result.trim().slice(0, RESULT_MAX);
  if (Array.isArray(task?.output) && task.output.length) return task.output.join('\n').trim().slice(0, RESULT_MAX);
  if (['failed', 'cancelled'].includes(task?.status) && task?.detail) return String(task.detail).trim().slice(0, RESULT_MAX);
  return '';
};
const bodyOf = (prompt, result) => {
  const p = String(prompt ?? '').trim().slice(0, PROMPT_MAX);
  const r = String(result ?? '').trim().slice(0, RESULT_MAX);
  return r ? t('promptLog.bodyWithResult', { prompt: p, result: r }) : t('promptLog.body', { prompt: p });
};

export class PromptLedger {
  /** @param archive the archive (server/archive.js): where the prompt entries live */
  constructor({ archive, now = () => Date.now() } = {}) {
    this.archive = archive;
    this.now = now;
    this.byTask = new Map(); // task id → { id, prompt, title, source, mode, origin, signature }
    this.seq = 0;
  }

  #origin() { return `prompt:${this.now().toString(36)}-${(++this.seq).toString(36)}`; }

  #data(record, task, cwd) {
    const result = resultOf(task);
    return {
      kind: 'prompt', title: record.title, body: bodyOf(record.prompt, result), tags: ['prompt'], source: record.source,
      config: {
        prompt: record.prompt, result, agent: String(task?.agent || ''), model: task?.model || '',
        session: task?.session || '', status: task?.status || 'new', mode: record.mode, taskId: task?.id || '', cwd: cwd || task?.cwd || '',
      },
    };
  }

  #save(record, task, cwd) {
    const data = this.#data(record, task, cwd);
    const payload = { ...data, ...(record.id ? { id: record.id } : { origin: record.origin }) };
    const out = this.archive.save(payload, { source: record.source, silent: true });
    if (!out?.ok) return null;
    record.id = out.entry.id;
    record.signature = JSON.stringify({ title: data.title, body: data.body, config: data.config });
    return out.entry;
  }

  /**
   * Starts (or syncs) the library entry of a prompt that a task took. `task` is the task the agent
   * accepted (its `session` may still be empty: syncTask fills it when it becomes known).
   */
  track(task, { prompt, title, from, mode = 'prompt', cwd = '' } = {}) {
    if (!this.archive || !task || prompt === undefined) return null;
    const key = String(task.id ?? '');
    if (key && this.byTask.has(key)) return this.syncTask(task);
    const record = {
      id: null, prompt: String(prompt ?? '').trim().slice(0, PROMPT_MAX), title: cleanTitle(title, prompt, task.agent),
      source: sourceOf(from), mode, origin: this.#origin(), signature: '',
    };
    const entry = this.#save(record, task, cwd);
    if (entry && key) this.byTask.set(key, record);
    return entry;
  }

  /** A task of before a restart: the entry it left open follows it again (how it was cut, and what comes if it is taken up). */
  adopt(task) {
    if (!this.archive?.store || !task?.id || this.byTask.has(task.id)) return null;
    const e = this.archive.store.listKnowledge({ kind: 'prompt', limit: 200 }).find((x) => x.config?.taskId === task.id && x.config?.cwd === (task.cwd || ''));
    if (!e || !['new', 'queued', 'sent', 'running', 'failed'].includes(e.config.status)) return null;
    this.byTask.set(task.id, { id: e.id, prompt: e.config.prompt || '', title: e.title, source: e.source || sourceOf(task.from), mode: e.config.mode || 'prompt', origin: e.origin || this.#origin(), signature: '' });
    return this.syncTask(task);
  }

  /** Updates the entry of a tracked task when its session, status or result changed. */
  syncTask(task) {
    if (!this.archive || !task) return null;
    const record = this.byTask.get(String(task.id ?? ''));
    if (!record?.id) return null;
    const data = this.#data(record, task);
    const signature = JSON.stringify({ title: data.title, body: data.body, config: data.config });
    if (signature === record.signature) return null;
    const out = this.archive.save({ ...data, id: record.id }, { source: record.source, silent: true });
    if (!out?.ok) return null;
    record.signature = signature;
    return out.entry;
  }

  /** Saves an answer from the thread (a question with no session id) as a prompt entry. */
  answer({ prompt, result, agent, model, cwd = '', title, from, mode = 'answer' } = {}) {
    if (!this.archive || prompt === undefined) return null;
    const record = {
      id: null, prompt: String(prompt ?? '').trim().slice(0, PROMPT_MAX), title: cleanTitle(title, prompt, agent),
      source: sourceOf(from), mode, origin: this.#origin(), signature: '',
    };
    const task = { agent, model, session: '', status: 'done', id: '', cwd };
    const data = this.#data(record, task, cwd);
    data.config.result = String(result ?? '').trim().slice(0, RESULT_MAX);
    data.config.mode = 'answer';
    data.config.taskId = '';
    data.body = bodyOf(record.prompt, data.config.result);
    const out = this.archive.save({ ...data, origin: record.origin }, { source: record.source, silent: true });
    if (!out?.ok) return null;
    record.id = out.entry.id;
    return out.entry;
  }
}
