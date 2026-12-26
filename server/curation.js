// The office's own knowledge loop: every `interval` minutes, when the office is idle, it reads what
// was concluded of the finished work (server/conclusions.js) and what the archive's search missed
// (the gaps), and proposes knowledge entries or guidelines for you to approve or discard. A proposal
// is one row per idea (its fingerprint); a discarded one is never asked again, even rephrased.
//
// The office is still the frontend: it proposes, you decide, and only then does it save (an entry to
// the archive, or a guideline to the company's standards, a department's or a project's instructions).

import { EventEmitter } from 'node:events';
import { t as tr } from '../public/i18n.js';
import { clip } from './roles.js';
import { ENVIRONMENT, failureCause } from './humanize.js';
import { MAIN_OFFICE, SUGGESTION_KINDS } from './store.js';
import { insideDir } from './paths.js';
import { silencesOffice } from '../public/purpose.js';

const STALE_MS = 30 * 60_000; // a session silent this long is not working any more
const MAX_PROPOSALS = 6; // per office, per look (the model may return more; the rest wait)
const MAX_BODY = 8000;

const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const slug = (s) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
/** A proposal's identity: the same idea, said with the same words, is the same row. */
export const fingerprintOf = (kind, target, title) => slug(`${kind} ${target} ${title}`);
/** The significant words of a text. */
const words = (s) => new Set(fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2));
/** Whether two short texts are mostly the same words (a rephrased idea). */
export const similar = (a, b) => {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return false;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / Math.min(A.size, B.size) >= 0.6;
};

/** The model's answer, checked: { proposals: [{ kind, title, body, target, rationale }] }. */
export function normalizeProposals(raw) {
  if (!raw || typeof raw !== 'object') return [];
  return (Array.isArray(raw.proposals) ? raw.proposals : []).slice(0, 40).map((p) => ({
    kind: SUGGESTION_KINDS.includes(p?.kind) ? p.kind : 'note',
    title: String(p?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
    body: String(p?.body ?? '').trim().slice(0, MAX_BODY),
    target: String(p?.target ?? 'company').trim().slice(0, 300),
    rationale: String(p?.rationale ?? '').replace(/\s+/g, ' ').trim().slice(0, 600),
  })).filter((p) => p.title);
}

/** Where a proposal goes: 'company', 'office:<id>' or 'project:<folder>'. */
export function normalizeTarget(target, store) {
  const t = String(target ?? '').trim();
  if (!t || t === 'company') return 'company';
  const m = /^(office|project):(.+)$/.exec(t);
  if (m) return m[1] === 'office' ? (store.getOffice(m[2]) ? `office:${store.getOffice(m[2]).id}` : 'company') : `project:${m[2]}`;
  // a folder: the project's (the deepest registered agent containing it), or the company's
  const agents = store.listAgents();
  const hit = agents.filter((a) => insideDir(t, a.path)).sort((a, b) => b.path.length - a.path.length)[0];
  if (hit) return `project:${hit.path}`;
  const office = store.findOffice(t);
  return office ? `office:${office.id}` : 'company';
}

/** The model's prompt: the finished work and the gaps, and the archive it should not repeat. */
export function proposalPrompt({ office, work, gaps, known }) {
  const system = [
    'You are the office\'s memory. You read what the team finished and what it searched for and did not find, and you propose what the company should keep: knowledge entries and guidelines.',
    'Answer with one JSON object:',
    '- proposals: an array (at most 6) of what is worth keeping. Each one: kind (note | decision | doc | term | guideline), title (short), body (the actual content, in Markdown, complete and useful on its own), target (company, or a department id/name, or a project folder — only one you can infer from the list below), rationale (one sentence: why, from the evidence).',
    'Rules: propose only what is not already in the archive; never invent facts beyond the evidence; a guideline is an imperative instruction, short and general; a doc explains, a decision states what was decided and why, a term defines a business word.',
    'Reply with the JSON object only.',
  ].join('\n');
  const user = [
    `THE OFFICE: ${office}`,
    '',
    'FINISHED WORK (what was asked, how it ended, what was learned):',
    ...work.map((w) => `- [${w.status}] ${w.task}${w.learnings.length ? `\n  learned: ${w.learnings.join(' | ')}` : ''}`),
    '',
    'SEARCHES THAT FOUND NOTHING (gaps):',
    ...gaps.map((g) => `- "${g.query}" (×${g.count})`),
    '',
    'WHAT THE ARCHIVE ALREADY HAS (do not repeat it):',
    ...known.map((k) => `- [${k.kind}] ${k.title}`),
  ].filter(Boolean).join('\n');
  return { system, user };
}

const obj = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const str = { type: 'string' };
/** The schema the model's proposals must follow. */
export const PROPOSAL_SCHEMA = obj({
  proposals: { type: 'array', items: obj({ kind: { type: 'string', enum: SUGGESTION_KINDS }, title: str, body: str, target: str, rationale: str }) },
});

/**
 * The failures that happened more than once in the same project, with the same words (numbers and paths aside):
 * [{ project, detail, tasks }]. One failure is an accident; the same one twice is worth telling the next agent.
 */
export function repeatedFailures(work) {
  const by = new Map();
  for (const w of work) {
    if (w.status !== 'failed' || !w.detail) continue;
    const same = fold(w.detail.replace(/(?:~|\/)[^\s:'"]+/g, ' ').replace(/\d+/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!same) continue;
    const key = `${w.project || ''}\n${same}`;
    if (!by.has(key)) by.set(key, { project: w.project, detail: w.detail, tasks: [] });
    by.get(key).tasks.push(w.task);
  }
  return [...by.values()].filter((x) => x.tasks.length > 1);
}

export class CurationDesk extends EventEmitter {
  /**
   * @param store        the database (the work log, the suggestions, the archive)
   * @param company      the offices (server/company.js): their sessions, to know when they are idle
   * @param archive      the archive (server/archive.js): where an approved entry is saved
   * @param hub          the tasks (server/tasks.js): what is still open
   * @param pipelines    the pipeline runs (server/pipeline.js): what is still open
   * @param intelligence the model (server/intelligence.js): reads and proposes (off: rules only)
   * @param now          () => the time (the tests move it)
   */
  constructor({ store, company, archive, hub, pipelines, intelligence = null, now = () => Date.now(), tickMs = 15_000, autostart = true } = {}) {
    super();
    Object.assign(this, { store, company, archive, hub, pipelines, intelligence, now, tickMs });
    this.timer = null;
    this.running = false;
    this.nextLook = now();
    if (autostart) this.start();
    hub?.on?.('change', () => this.emit('change'));
    pipelines?.on?.('change', () => this.emit('change'));
  }

  get prefs() { return this.store.getPrefs?.().curation || {}; }
  get enabled() { return this.prefs.enabled !== false; }
  get intervalMs() { return Math.max(5, Number(this.prefs.interval) || 30) * 60_000; }

  start() { if (this.timer) return; this.timer = setInterval(() => { this.tick().catch(() => {}); }, this.tickMs); this.timer.unref?.(); }
  stop() { clearInterval(this.timer); this.timer = null; }

  /** Is this office free to be analyzed? (no open task or run, no session in the middle of a turn or waiting). */
  officeIdle(officeId) {
    for (const t of this.hub?.tasks?.values?.() || []) if ((t.office || MAIN_OFFICE) === officeId && ['queued', 'sent', 'running'].includes(t.status)) return false;
    for (const r of this.pipelines?.runs?.values?.() || []) if ((r.office || MAIN_OFFICE) === officeId && ['queued', 'sent', 'running'].includes(r.status)) return false;
    const o = this.company.get?.(officeId);
    const now = this.now();
    for (const s of o?.sessions?.values?.() || []) {
      if (s.id === 'office') continue;
      if (now - (s.lastAt || 0) > STALE_MS) continue;
      if (s.status === 'active' || s.status === 'waiting') return false;
    }
    return true;
  }

  /** Looks at the offices that are due and idle (sends nothing: it only proposes, you decide). */
  async tick() {
    if (!this.enabled || this.running) return;
    const now = this.now();
    if (now < this.nextLook) return;
    this.nextLook = now + this.intervalMs;
    this.running = true;
    try {
      for (const id of this.company.ids?.() || [MAIN_OFFICE]) {
        try { if (this.officeIdle(id)) await this.#look(id); } catch { /* one office cannot stop the others */ }
      }
    } finally { this.running = false; }
  }

  /** What a look sees: the conclusions since the last one, and the open gaps, in this office's scope. */
  #material(officeId) {
    // what failed for the machine's or the account's fault teaches nothing about the work: not even the model sees it
    const work = this.store.listWorkLog({ office: officeId, limit: 60 }).filter((w) => !(w.status === 'failed' && ENVIRONMENT.has(w.cause || failureCause(w.detail)))).slice(0, 30);
    const repeated = repeatedFailures(work);
    const gaps = (this.store.listGaps?.({ office: officeId, limit: 40 }) || []).filter((g) => g.count >= (Number(this.prefs.minGaps) || 2));
    return { work, gaps, repeated };
  }

  /** The archive's existing entries (titles and kinds), to not propose what is already there. */
  #known(officeId) {
    return (this.store.listKnowledge({ office: officeId, limit: 500 }) || []).map((k) => ({ kind: k.kind, title: k.title }));
  }

  /** A proposal, unless the same idea was already proposed (pending, approved or discarded), or is already in the archive. */
  #offer(officeId, { kind, title, body, target, rationale, source }) {
    const t = normalizeTarget(target, this.store);
    const fp = fingerprintOf(kind, t, title);
    if (this.store.suggestionByFingerprint?.(fp)) return false;
    // a discarded idea is never asked again, even said with other words
    for (const d of this.store.dismissedSuggestions?.() || []) if (d.fingerprint === fp || similar(d.title, title)) return false;
    // nor what the archive already has
    for (const k of this.#known(officeId)) if (fold(k.title) === fold(title) || similar(k.title, title)) return false;
    const out = this.store.saveSuggestion?.({ fingerprint: fp, kind, title, body, target: t, rationale, source, office: officeId });
    return !!(out && out.ok);
  }

  /** The rule-based proposals (no model): the repeated gaps, and the failures that repeat. */
  #byRules(officeId, { repeated, gaps }) {
    let n = 0;
    for (const g of gaps) {
      if (n >= MAX_PROPOSALS) break;
      const title = clip(g.query, 300);
      if (this.#offer(officeId, { kind: 'doc', title, body: tr('curation.gapBody', { count: g.count }), target: g.office || g.project || 'company', rationale: tr('curation.gap', { query: clip(g.query, 120), count: g.count }), source: 'rules' })) n++;
    }
    for (const w of repeated) {
      if (n >= MAX_PROPOSALS) break;
      const title = clip(tr('curation.repeatedTitle', { detail: clip(w.detail, 160) }), 300);
      const body = tr('curation.repeatedBody', { n: w.tasks.length, detail: w.detail, tasks: w.tasks.slice(0, 5).map((x) => `- ${clip(x, 200)}`).join('\n') });
      if (this.#offer(officeId, { kind: 'note', title, body, target: w.project || 'company', rationale: tr('curation.repeated', { n: w.tasks.length }), source: 'rules' })) n++;
    }
    return n;
  }

  /** The model-based proposals, on top of the rules (it reads the same material). */
  async #byModel(officeId, { work, gaps }) {
    if (!this.intelligence?.enabled) return 0;
    const { system, user } = proposalPrompt({ office: this.company.info?.(officeId)?.name || officeId, work, gaps, known: this.#known(officeId) });
    const out = await this.intelligence.ask({ system, user, schema: PROPOSAL_SCHEMA });
    if (!out.ok) return 0;
    let n = 0;
    for (const p of normalizeProposals(out.json)) {
      if (n >= MAX_PROPOSALS) break;
      if (this.#offer(officeId, { ...p, source: 'model' })) n++;
    }
    return n;
  }

  async #look(officeId) {
    const { work, gaps, repeated } = this.#material(officeId);
    const before = this.store.suggestionCounts?.().pending || 0;
    let n = this.#byRules(officeId, { repeated, gaps });
    if (this.prefs.useModel !== false) n += await this.#byModel(officeId, { work, gaps });
    const pending = (this.store.suggestionCounts?.().pending || 0) - before;
    if (pending > 0) this.emit('proposed', officeId, this.store.listSuggestions?.({ office: officeId, status: 'pending' }) || []);
    return { office: officeId, proposed: pending, rules: n };
  }

  // ---------------------------------------------------------------- what you decide

  get(id) { return this.store.getSuggestion(id); }
  list({ office = null, status = null, limit = 50 } = {}) { return this.store.listSuggestions({ office, status, limit }); }

  /** Approves: saves the knowledge entry (or the guideline) and marks the proposal approved. */
  approve(id) {
    const s = this.store.getSuggestion(id);
    if (!s) return { ok: false, status: 404, error: tr('err.unknownSuggestion') };
    if (s.status !== 'pending') return { ok: false, error: tr('err.notPending') };
    const out = this.#apply(s);
    if (!out.ok) return out;
    this.store.setSuggestionStatus(id, 'approved');
    this.#log(s, tr('curation.log.approved', { title: clip(s.title, 60) }));
    this.emit('change');
    return { ok: true, suggestion: this.store.getSuggestion(id), applied: out.applied };
  }

  /** Discards (or, for an approved one, removes it and never asks again): its fingerprint is kept. */
  discard(id) {
    const s = this.store.getSuggestion(id);
    if (!s) return { ok: false, status: 404, error: tr('err.unknownSuggestion') };
    this.store.setSuggestionStatus(id, 'discarded');
    this.#log(s, tr('curation.log.discarded', { title: clip(s.title, 60) }));
    this.emit('change');
    return { ok: true, suggestion: this.store.getSuggestion(id) };
  }

  /** Where a proposal lands when you approve it: an archive entry, or an instruction. */
  #apply(s) {
    const target = s.target || 'company';
    if (s.kind === 'guideline') {
      // a guideline is added to the instructions (the company's, a department's, a project's), like a paper's
      const line = s.body.replace(/\s+/g, ' ').trim() || s.title;
      // what would stop the office from seeing the work is never added (public/purpose.js)
      if (silencesOffice(line)) return { ok: false, error: tr('purpose.refused') };
      if (target === 'company') {
        const cur = this.store.getPrefs?.().standards || '';
        const out = this.store.setPrefs({ standards: `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}${line}`.slice(0, 4000) });
        return out.ok ? { ok: true, applied: 'standards' } : out;
      }
      if (target.startsWith('office:')) {
        const id = target.slice(7);
        const cur = this.store.getOffice(id)?.instructions || '';
        const out = this.store.updateOffice(id, { instructions: `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}${line}`.slice(0, 4000) });
        return out.ok ? { ok: true, applied: 'office' } : out;
      }
      const folder = target.startsWith('project:') ? target.slice(8) : target;
      const cur = this.store.getProjectInstructions?.(folder) || '';
      const out = this.store.setProjectInstructions(folder, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}${line}`.slice(0, 4000));
      return out.ok ? { ok: true, applied: 'project' } : out;
    }
    // a knowledge entry: its scope is the target (company-wide, a department, or a project)
    const office = target.startsWith('office:') ? target.slice(7) : null;
    const project = target.startsWith('project:') ? target.slice(8) : null;
    const out = this.archive.save({ kind: s.kind, title: s.title, body: s.body, ...(office ? { office } : {}), ...(project ? { project } : {}), tags: ['curation'] }, { source: tr('curation.from') });
    return out.ok ? { ok: true, applied: 'archive', entry: out.entry } : out;
  }

  #log(s, text) {
    try { this.company.ingest?.('generic', { session: 'office', office: s.office || MAIN_OFFICE, kind: 'curation', phase: s.kind, ok: true, text }); } catch { /* the log cannot break the loop */ }
  }
}
