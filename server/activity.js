// The activity log: what happens in the office, kept to understand what is worked on, what is useful and what to
// improve (prefs.activity: on by default, `keep` days). Three kinds, counted per day (store.addActivity), never the
// text of a prompt or a command:
//
//   ui     what you use of the office: a settings section, a dialog, a floor, a plugin's persona, a key
//          (the browser sends them: POST /v1/activity, public/activity.js)
//   work   what the agents do, per department: their turns (how long, how many ended badly), who did what
//          (role:backend, expert:plugin:youtube…) and with which tools (tool:bash, tool:mcp__dev_team_office…)
//   model  what the office asks its own models (impact, narrator…) and how many tokens
//
// The report (`report`) puts it together for a period: the work by department, role, tool and expert, where it
// fails, the features you use and the ones you never touched. GET /v1/activity, MCP get_activity,
// `dev-team-office activity`.

import { SETTINGS_SECTIONS } from '../public/settings-sections.js';
import { t } from '../public/i18n.js';

/** What the browser may report (the rest is not counted): a feature in a word or two. */
export const UI_WHAT = /^(settings|dialog|floor|plugin|key|view|panel|action):[\w.:+-]{1,80}$/;

// what the office offers you, to say which ones you never used (settings sections are added from their list)
const FEATURES = [
  'dialog:services', 'dialog:agent-ask', 'dialog:board-view', 'dialog:directives', 'dialog:order', 'dialog:impact-graph', 'dialog:e2e', 'dialog:loops', 'dialog:suggestions', 'dialog:archive', 'dialog:work', 'dialog:clarify', 'dialog:phone', 'dialog:daily', 'dialog:inbox', 'dialog:lift', 'dialog:brief', 'dialog:plugin-brief',
  'floor:exec', 'floor:archive', 'view:iso', 'view:flat',
];

const toolWord = (tool) => {
  const s = String(tool || '').toLowerCase();
  if (!s) return '';
  // an MCP tool counts by its server (mcp__dev_team_office__save_knowledge → mcp__dev_team_office)
  const m = s.match(/^mcp__([a-z0-9_-]+?)__/);
  return (m ? `mcp__${m[1]}` : s).slice(0, 60);
};

export class ActivityLog {
  /** @param now () => ms (tests) */
  constructor({ store, now = Date.now }) {
    Object.assign(this, { store, now });
    this.turns = new Map(); // session → { office, at }
    this.lastPrune = 0;
  }

  #add(x) {
    try { return this.store.addActivity({ at: this.now(), ...x }); } catch { return false; /* closing, or a database without it */ }
  }

  /** An agent's event (company 'event'): its turns, who worked and with what. */
  onEvent(office, ev = {}) {
    if (!ev || !office) return;
    const session = ev.session ? String(ev.session) : '';
    if (ev.kind === 'task' && session && !ev.subId) this.turns.set(session, { office, at: ev.ts || this.now() });
    else if (ev.kind === 'tool_start') {
      const who = ev.role === 'sme' && ev.expert?.id ? `expert:${ev.expert.id}` : ev.role ? `role:${ev.role}` : '';
      if (who) this.#add({ kind: 'work', what: who, office });
      const tool = toolWord(ev.tool);
      if (tool) this.#add({ kind: 'work', what: `tool:${tool}`, office });
      if (ev.subId) this.#add({ kind: 'work', what: 'subagent', office });
    } else if ((ev.kind === 'turn_end' && !ev.pending) || ev.kind === 'done') {
      const t = this.turns.get(session);
      if (!t) return;
      this.turns.delete(session);
      this.#add({ kind: 'work', what: 'turn', office: t.office, ms: Math.max(0, (ev.ts || this.now()) - t.at), fail: !!ev.error });
    }
    this.#prune();
  }

  /** Something of the office you used (the browser's report). Returns whether it was counted. */
  ui(what, office = null) {
    const w = String(what || '');
    if (!UI_WHAT.test(w)) return false;
    return this.#add({ kind: 'ui', what: w, office: office || null });
  }

  /** A call of the office to its own model (server/intelligence.js `onUsage`). */
  model({ what = 'model', units = 0 } = {}) {
    return this.#add({ kind: 'model', what: `model:${String(what).slice(0, 40)}`, units });
  }

  #prune() {
    if (this.now() - this.lastPrune < 3600_000) return;
    this.lastPrune = this.now();
    try { this.store.pruneActivity(); } catch { /* next time */ }
  }

  /**
   * The activity of the last `days` days, put together:
   *   { since, days, record, work: { turns, hours, fails, byOffice: [{ office, turns, hours, fails }], roles, experts,
   *     tools, subagents }, ui: [{ what, n }], unused: [what], model: [{ what, n, tokens }] }
   */
  report({ days = 30 } = {}) {
    const d = Math.min(3650, Math.max(1, Math.round(Number(days) || 30)));
    const since = new Date(this.now() - (d - 1) * 86400_000).toISOString().slice(0, 10);
    const rows = this.store.listActivity({ since });
    const sum = (list, key) => {
      const m = new Map();
      for (const r of list) {
        const k = key(r);
        const x = m.get(k) || { what: k, n: 0, ms: 0, fails: 0, units: 0 };
        x.n += r.n; x.ms += r.ms; x.fails += r.fails; x.units += r.units;
        m.set(k, x);
      }
      return [...m.values()].sort((a, b) => b.n - a.n || String(a.what).localeCompare(String(b.what)));
    };
    const work = rows.filter((r) => r.kind === 'work');
    const turns = work.filter((r) => r.what === 'turn');
    const offices = new Map((this.store.listOffices?.() || []).map((o) => [o.id, o.name || (o.id === 'main' ? t('offices.main') : o.id)]));
    const hours = (ms) => Math.round((ms / 3600_000) * 10) / 10;
    const by = (prefix) => sum(work.filter((r) => r.what.startsWith(prefix)), (r) => r.what.slice(prefix.length)).map((x) => ({ what: x.what, n: x.n }));
    const ui = sum(rows.filter((r) => r.kind === 'ui'), (r) => r.what).map((x) => ({ what: x.what, n: x.n }));
    const used = new Set(ui.map((x) => x.what));
    const features = [...SETTINGS_SECTIONS.map((s) => `settings:${s}`), ...FEATURES];
    return {
      since, days: d, record: !!this.store.getPrefs().activity?.record,
      work: {
        turns: turns.reduce((s, r) => s + r.n, 0),
        hours: hours(turns.reduce((s, r) => s + r.ms, 0)),
        fails: turns.reduce((s, r) => s + r.fails, 0),
        byOffice: sum(turns, (r) => r.office || '').map((x) => ({ office: x.what, name: offices.get(x.what) || x.what, turns: x.n, hours: hours(x.ms), fails: x.fails })),
        roles: by('role:'), experts: by('expert:'), tools: by('tool:').slice(0, 20),
        subagents: work.filter((r) => r.what === 'subagent').reduce((s, r) => s + r.n, 0),
      },
      ui,
      unused: features.filter((f) => !used.has(f)),
      model: sum(rows.filter((r) => r.kind === 'model'), (r) => r.what.replace(/^model:/, '')).map((x) => ({ what: x.what, n: x.n, tokens: x.units })),
    };
  }
}

/** The report in words (English: for agents and the CLI's --json readers; the CLI says it in the user's language). */
export function reportText(r) {
  const lines = [`Activity since ${r.since} (${r.days} days)${r.record ? '' : ' — recording is OFF (⚙ › General › Activity)'}`];
  lines.push('', `Work: ${r.work.turns} turn(s), ${r.work.hours} h, ${r.work.fails} ended badly, ${r.work.subagents} subagent call(s).`);
  for (const o of r.work.byOffice) lines.push(`  - ${o.name}: ${o.turns} turn(s), ${o.hours} h, ${o.fails} failed`);
  const list = (title, xs) => { if (xs.length) lines.push(`${title}: ${xs.map((x) => `${x.what} ${x.n}`).join(', ')}`); };
  list('Roles', r.work.roles);
  list('Experts and plugins', r.work.experts);
  list('Tools', r.work.tools);
  list('What you used', r.ui);
  if (r.unused.length) lines.push(`Never used: ${r.unused.join(', ')}`);
  if (r.model.length) lines.push(`Models: ${r.model.map((x) => `${x.what} ${x.n} call(s), ${x.tokens} tokens`).join('; ')}`);
  return lines.join('\n');
}
