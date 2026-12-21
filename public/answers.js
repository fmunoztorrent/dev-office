// What the office can answer by itself, without asking an agent (and spending its tokens): the sheet's
// questions about the work in progress — what someone is doing, how much is left, how the team is going,
// whether anything is blocked — come from what the game already knows (what they do now, the story of
// the log, the session's plan, who waits for you). Questions that need to understand the project (what
// problem it solves, how it is built, its risks) still go to an agent. No DOM here.

import { t } from './i18n.js';

// the questions answered here (sheet.js: ui.act.<key>)
export const LOCAL_ASKS = new Set(['doing', 'left', 'teamHow', 'blocked']);
const STUCK = new Set(['blocked', 'waiting', 'red']);
const BUSY = new Set(['working', 'thinking', 'red', 'blocked', 'waiting']);
const itemText = (x) => String(x?.content || x?.text || x?.title || '').trim();
// the requirement's title, one line and short: the answer is spoken, not a document
const titleText = (title) => {
  const s = String(title || '').replace(/\s+/g, ' ').trim();
  return s.length > 90 ? `${s.slice(0, 89)}…` : s;
};

/**
 * The answer to one of the sheet's questions, or null when the office does not know it (then an agent is asked).
 *   person  { name, state, text }: who you asked (text: what they do now, in words)
 *   lines   their latest story lines, newest first ([{ text }])
 *   session the session they work in ({ title, todos: [{ content, status }] })
 *   people  the office's people ([{ name, state, text, busy }])
 *   prompts how many questions of the agents wait for you
 */
export function localAnswer(key, { person = null, lines = [], session = null, people = [], prompts = 0 } = {}) {
  const todos = (session?.todos || []).filter(itemText);
  const done = todos.filter((x) => x.status === 'completed').length;
  if (key === 'doing') {
    const now = person && BUSY.has(person.state) ? String(person.text || '').trim() : '';
    const last = String(lines[0]?.text || '').trim();
    if (!now && !last) return null;
    if (!now) return t('answers.lately', { what: last });
    const task = titleText(session?.title);
    return [
      task ? t('answers.task', { task }) : '',
      t('answers.doing', { what: now }),
      last && last !== now ? t('answers.before', { what: last }) : '',
    ].filter(Boolean).join(' ');
  }
  if (key === 'left') {
    if (!todos.length) return null;
    const left = todos.filter((x) => x.status !== 'completed');
    if (!left.length) return t('answers.leftNone', { total: todos.length });
    const now = left.find((x) => x.status === 'in_progress');
    const next = left.filter((x) => x !== now).slice(0, 3).map(itemText);
    return [
      t('answers.left', { done, total: todos.length }),
      now ? t('answers.leftNow', { what: itemText(now) }) : '',
      next.length ? t('answers.leftNext', { list: next.join('; ') }) : '',
      left.length - (now ? 1 : 0) > next.length ? t('answers.more', { n: left.length - (now ? 1 : 0) - next.length }) : '',
    ].filter(Boolean).join(' ');
  }
  if (key === 'teamHow') {
    const busy = people.filter((p) => p.busy ?? BUSY.has(p.state));
    const head = busy.length ? t('answers.team', { n: busy.length, list: busy.slice(0, 5).map((p) => `${p.name}${p.text ? `, ${p.text}` : ''}`).join('; ') }) : t('answers.teamIdle');
    return [head, todos.length ? t('answers.board', { done, total: todos.length }) : ''].filter(Boolean).join(' ');
  }
  if (key === 'blocked') {
    const stuck = people.filter((p) => STUCK.has(p.state));
    const out = stuck.map((p) => `${p.name} (${t(`answers.why.${p.state}`)}${p.text ? `: ${p.text}` : ''})`);
    if (!out.length && !prompts) return t('answers.nothingBlocked');
    return [out.length ? t('answers.stuck', { list: out.join('; ') }) : '', prompts ? t('answers.prompts', { n: prompts }) : ''].filter(Boolean).join(' ');
  }
  return null;
}
