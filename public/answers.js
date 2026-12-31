// What the office can answer by itself, without asking an agent (and spending its tokens): the sheet's
// questions about the work in progress — what someone is doing, how much is left, how the team is going,
// whether anything is blocked — come from what the game already knows (what they do now, the story of
// the log, the session's plan, who waits for you). Questions that need to understand the project (what
// problem it solves, how it is built, its risks) still go to an agent. No DOM here.

import { t } from './i18n.js';
import { goalOf, lower } from './goal.js';

// the questions answered here (sheet.js: ui.act.<key>)
export const LOCAL_ASKS = new Set(['doing', 'left', 'teamHow', 'blocked']);
const STUCK = new Set(['blocked', 'waiting', 'red']);
const BUSY = new Set(['working', 'thinking', 'red', 'blocked', 'waiting']);
const itemText = (x) => String(x?.content || x?.text || x?.title || '').trim();

/**
 * The answer to one of the sheet's questions, or null when the office does not know it (then an agent is asked).
 *   person  { name, state, text, busy, goal }: who you asked (text: the tool they use now, in words; goal: a subagent's own task)
 *   lines   their latest story lines, newest first ([{ text }])
 *   session the session they work in ({ title, todos: [{ content, status }] })
 *   people  the office's people ([{ name, state, text, busy, goal }]; goal: what they are working on)
 *   prompts how many questions of the agents wait for you
 */
export function localAnswer(key, { person = null, lines = [], session = null, people = [], prompts = 0 } = {}) {
  const todos = (session?.todos || []).filter(itemText);
  const done = todos.filter((x) => x.status === 'completed').length;
  if (key === 'doing') {
    const busy = !!person && (person.busy ?? BUSY.has(person.state));
    const now = busy ? String(person.text || '').trim() : '';
    const last = String(lines[0]?.text || '').trim();
    // what they are after, not the file they have open: the tool they use is the answer only when nobody said the goal
    const goal = !busy ? null : person.goal ? { doing: '', step: person.goal, asked: '' } : goalOf(session);
    if (!goal && !now) return last && !busy ? t('answers.lately', { what: last }) : null;
    if (!goal) return [t('answers.doing', { what: lower(now) }), last && last !== now ? t('answers.before', { what: last }) : ''].filter(Boolean).join(' ');
    if (!goal.step) return t('answers.task', { task: goal.asked });
    return [
      goal.doing ? t('answers.doing', { what: goal.doing }) : t('answers.step', { what: goal.step }),
      goal.total > 1 ? t('answers.nth', { n: goal.n, total: goal.total }) : '',
      goal.asked && goal.asked !== goal.step ? t('answers.asked', { task: goal.asked }) : '',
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
    // whoever is on the same thing goes together: «Diego y Andrés, arreglando el sitio»
    const on = new Map();
    for (const p of busy.slice(0, 5)) { const what = p.goal || p.text || ''; on.set(what, [...(on.get(what) || []), p.name]); }
    const names = (l) => (l.length > 1 ? t('narrate.list', { first: l.slice(0, -1).join(', '), last: l.at(-1) }) : l[0]);
    const head = busy.length ? t('answers.team', { n: busy.length, list: [...on].map(([what, who]) => `${names(who)}${what ? `, ${what}` : ''}`).join('; ') }) : t('answers.teamIdle');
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
