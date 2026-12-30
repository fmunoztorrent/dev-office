// An order to the manager, followed from outside the office (server/domain/guests.js): you, from another office of yours, leave
// what you would write on the whiteboard and see how it goes, whatever it becomes: a review with questions, a task, or a
// directive to several projects. And what the office is on, for whoever may see it.
//
//   give({ text, by })   { ok, order } | { ok: false, error }        order: { kind: review | task | directive, id }
//   see(order)           { status, progress, question, text, error, order }   (`order`: what it is now)
//   answer(order, { text, skip }) · cancel(order)

import { createHash } from 'node:crypto';
import path from 'node:path';
import { t } from '../public/i18n.js';
import { insideDir, realDir } from './paths.js';

const GOING = new Set(['queued', 'sent', 'running', 'reviewing', 'approval', 'waiting']);
const orderOf = (out) => (out.directive ? { kind: 'directive', id: out.directive.id } : out.clarify && out.clarify.status !== 'sent' ? { kind: 'review', id: out.clarify.id } : out.task ? { kind: 'task', id: out.task.id } : null);

/** @param moved  (from, to) => a review became a task: the order is that one from now on */
export function createOrders({ brief, clarify, hub, directives, moved = () => {} }) {
  clarify.on('sent', ({ clarify: c, out }) => { if (out.task) moved(c.id, { kind: 'task', id: out.task.id }); });
  const none = { status: 'cancelled', progress: '', question: null, text: '', error: '' };
  const orders = {
    give({ text, by }) {
      const out = brief({ text, from: by });
      if (!out.ok) return { ok: false, status: 409, error: out.error };
      const order = orderOf(out);
      return order ? { ok: true, order } : { ok: false, status: 409, error: out.error || '?' };
    },
    see(order) {
      if (order.kind === 'review') {
        const c = clarify.items.get(order.id);
        if (c?.status === 'sent' && c.task) return orders.see({ kind: 'task', id: c.task });
        if (!c || c.status === 'cancelled') return { ...none, order };
        return { ...none, order, status: c.status === 'asking' ? 'asking' : 'working', question: c.status === 'asking' ? { text: c.questions.map((q, i) => (c.questions.length > 1 ? `${i + 1}. ${q}` : q)).join('\n') } : null };
      }
      if (order.kind === 'directive') {
        const d = directives.get(order.id);
        if (!d) return { ...none, order };
        const text = d.parts.map((p) => `- ${p.name}: ${t(`taskStatus.${p.status}`)}${p.detail ? ` — ${p.detail}` : ''}`).join('\n');
        return { ...none, order, status: { done: 'done', partial: 'done', failed: 'failed', interrupted: 'failed', cancelled: 'cancelled' }[d.status] || 'working', progress: `${d.done}/${d.total}`, text, error: text };
      }
      const x = hub.view(order.id);
      if (!x) return { ...none, order };
      const text = x.result || (x.output || []).join('\n');
      // it ended with a question: your answer goes on in the same conversation
      if (x.status === 'done' && x.question) return { ...none, order, status: 'asking', question: { text: x.question, closing: true }, text };
      return { ...none, order, status: GOING.has(x.status) ? 'working' : x.status, progress: x.detail || '', text, error: x.detail || '' };
    },
    answer(order, { text = '', skip = false }) {
      if (order.kind === 'review') { const n = clarify.items.get(order.id)?.questions.length || 1; return clarify.answer(order.id, skip ? { skip } : { answers: Array(n).fill(text) }); }
      if (order.kind === 'task' && skip) return hub.dismiss(order.id);
      if (order.kind === 'task') { const out = hub.reply(order.id, text); if (out.ok && out.task) moved(order.id, { kind: 'task', id: out.task.id }); return out; }
      return { ok: false, status: 409 };
    },
    cancel(order) { const at = { review: clarify, task: hub, directive: directives }[order.kind]; return at.cancel(order.id); },
  };
  return orders;
}

/**
 * The projects of the office, as something that may be shown to somebody: [{ id, name, dir }]. The id is of the folder and not
 * of the name: one that is registered later with the name of another that was deleted is not it, and is shown to nobody.
 */
export const foldersOf = (store) => store.listAgents().filter((a) => !a.path.split(path.sep).includes('plugin-agents')).map(({ name, path: dir }) => ({ id: `d-${createHash('sha256').update(realDir(dir)).digest('hex').slice(0, 20)}`, name, dir }));

/** What the office is on, the last first: [{ place, project: the id of the one its folder is in or null, session, what: how the agent calls it, at, now: it is being done }]. */
export function doingOf(company, projects = [], now = Date.now()) {
  const roots = projects.map((p) => ({ id: p.id, dir: realDir(p.dir) })).sort((a, b) => b.dir.length - a.dir.length);
  return company.list().flatMap((o) => [...(company.offices.get(o.id)?.sessions.values() || [])])
    .filter((s) => s.id !== 'office' && s.status !== 'ended' && (s.askedIn || s.cwd) && now - s.lastAt < 30 * 60_000)
    .sort((a, b) => b.lastAt - a.lastAt).slice(0, 30)
    .map((s) => { const at = s.askedIn || s.cwd, dir = realDir(at); return { place: path.basename(at), project: roots.find((r) => insideDir(dir, r.dir))?.id || null, session: s.id, what: String(s.title || '').slice(0, 160), at: s.lastAt, now: !!s.inTurn || s.status === 'waiting' }; });
}
