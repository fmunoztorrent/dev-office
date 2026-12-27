// How each office is doing, at a glance: who is working, who waits for you, what is running, and its health: errors in
// the last hour, the context left of its agents (the lowest) and how long it has been waiting for you → 'ok' | 'warn' | 'bad'.
import { autonomyOf } from './guides.js';
import { MAIN_OFFICE } from './store.js';

export function officesOverview({ company, store, hub }) {
  const now = Date.now();
  const agents = store.listAgents();
  const flow = store.flowByOffice({ since: now - 7 * 86400_000 });
  return company.ids().map((id) => {
    const o = company.get(id);
    const live = [...o.sessions.values()].filter((s) => s.id !== 'office' && ['active', 'waiting'].includes(s.status) && now - s.lastAt < 15 * 60_000);
    const last = [...o.sessions.values()].filter((s) => s.id !== 'office').sort((a, b) => b.lastAt - a.lastAt)[0];
    const errors = o.log.filter((e) => e.ts >= now - 3600_000 && ((e.kind === 'tool_end' && e.ok === false && e.phase !== 'red') || e.kind === 'error')).length;
    const left = live.filter((s) => s.context?.max > 0).map((s) => Math.max(0, 1 - s.context.used / s.context.max));
    const context = left.length ? Math.round(Math.min(...left) * 100) / 100 : null;
    const waiting = live.filter((s) => s.status === 'waiting');
    const waitMin = waiting.length ? Math.floor((now - Math.min(...waiting.map((s) => s.waiting?.since || s.lastAt))) / 60_000) : 0;
    const health = waitMin >= 15 || errors >= 10 || (context !== null && context < 0.1) ? 'bad'
      : waiting.length || errors >= 3 || (context !== null && context < 0.25) ? 'warn' : 'ok';
    return {
      id, name: company.info(id)?.name || id, agents: agents.filter((a) => a.office === id).length,
      working: live.filter((s) => s.status === 'active').length, waiting: waiting.length,
      tasks: [...hub.tasks.values()].filter((x) => (x.office || MAIN_OFFICE) === id && ['queued', 'sent', 'running'].includes(x.status)).length,
      title: live.sort((a, b) => b.lastAt - a.lastAt)[0]?.title || '', lastAt: last?.lastAt || null,
      errors, context, waitMin, health,
      // how it works on its own, and how its briefs flowed in the last 7 days
      autonomy: autonomyOf(store, id).level || 'company', flow: flow[id] || { briefs: 0, done: 0, failed: 0, leadMin: null },
    };
  });
}
