// The apps (character-sdk/app.js): which there are, what you allow each one, and running them. Only rules, over ports: it
// knows nothing of the database, of the routes or of what a character is inside.
//
//   the recipe → checkApp → you turn it on, with the permissions you saw (appNeeds) → start: a run, step by step
//
// What it holds to:
//   · Nothing starts by itself: a run begins when you press the app's button, and has an end (its steps).
//   · A step checks its permission when it is used. An app that changes and asks for more stops until you allow it.
//   · A run is a record, never something in memory: it waits for a character, or for your yes, for days, and goes on after
//     a restart. A step that was halfway is done again only if doing it twice changes nothing.
//   · What a source or a character gave is data for the next one, never an order; and work for the team always waits for
//     your yes with its text in sight, because it may carry some of it.
//   · One that came with the office is changed over it: yours is a layer that `remove` takes off (as in own.js).
//
// A kept app:  { id, recipe | null (the office's, as it is), granted: [], at }
// A run:       { v, id, app, recipe, office, values, status, step, doing, work, left: { text, items, kind, work, who },
//                notes: [], wait, trail: [], result, error, at, endedAt, seen }

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { APP, APP_VERBS, answersOf, appNeeds, checkApp, fillStep, goes, inFormat, itemsIn } from '../../character-sdk/app.js';
import { fieldOf, passes } from '../../character-sdk/index.js';
import { ANY } from '../../public/sdk/abilities.js';
import { getLanguage, t } from '../../public/i18n.js';
import { memoryRepository } from './repository.js';

export const RUN_VERSION = 1;
/** `running`: runs of an app not over yet; `kept`: how many of the over ones; `quoted`: what of the one before goes in the words of the next. */
export const APPS = Object.freeze({ apps: 60, running: 3, kept: 20, items: APP.rows, state: 200_000, quoted: 2200, note: 1000, stepMs: 12 * 60_000 });
/** working ⇄ waiting (for your yes) → done | failed | cancelled. */
export const RUN_STATES = Object.freeze(['working', 'waiting', 'done', 'failed', 'cancelled']);
const isOpen = (r) => r.status === 'working' || r.status === 'waiting';

const fail = (status, error, extra = {}) => ({ ok: false, status, error, ...extra });
const say = (v) => (v && typeof v === 'object' ? v[getLanguage()] ?? v.en ?? Object.values(v)[0] ?? '' : String(v ?? ''));
const clip = (s, n) => { const x = String(s ?? '').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
/** An item in a line, for somebody to read. */
const lineOf = (x) => { const v = ['title', 'name', 'text', 'summary', 'id'].map((k) => fieldOf(x, k)).find((y) => typeof y === 'string' && y.trim()); return clip((v ?? Object.values(x).filter((y) => y !== null && typeof y !== 'object').join(' · ')).replace(/\s+/g, ' '), 300); };
const textOf = (left) => (left ? left.text || (left.items || []).map((x) => `- ${lineOf(x)}`).join('\n') : '');
/** As many items as fit in the record. */
function fitting(items) {
  const out = [];
  let size = 0;
  for (const x of items.slice(0, APPS.items)) { size += JSON.stringify(x)?.length ?? 0; if (size > APPS.state) break; out.push(x); }
  return out;
}

export class Apps extends EventEmitter {
  /**
   * @param repo   the apps you have or changed; `runs`, what they did (repository.js)
   * @param own    the ones that come with the office: [recipe]
   * @param ports  what a step uses, each one lent by the office:
   *   cards()                          who there is and what each one can do (public/sdk/abilities.js)
   *   works                            who carries a request: { create, get, cancel, on('change') } (server/works.js)
   *   read(source, query, at) · look(what, office) · search(query, office, limit)   → items
   *   write({ ask, data, format })     → { text } or, with fields in the format, { items }
   *   save({ title, body, kind, office, app }) · team(text, office)   → { ok, target?, error? }
   *   source(id)                       → { name } or null
   */
  constructor({ repo = memoryRepository(), runs = memoryRepository(), own = [], ports = {}, now = Date.now, stepMs = APPS.stepMs, log = () => {} } = {}) {
    super();
    Object.assign(this, { repo, runs, ports, now, stepMs, log, own: new Map(own.map((a) => [a.id, a])), going: new Set() });
    // whose request each one is: a request moves many times, and most are of nobody here
    this.asked = new Map(runs.all().filter((r) => r.work && r.status === 'working').map((r) => [r.work, r.id]));
    this.heard = (w) => this.#hear(w);
    ports.works?.on('change', this.heard);
  }

  /** What a restart left halfway goes on, or says it was cut. */
  resume() {
    for (const r of this.runs.all()) {
      if (r.status !== 'working') continue;
      if (r.work) this.#hear(this.ports.works.get(r.work) || { id: r.work, removed: true });
      else if (r.doing && r.step < r.recipe.does.length && !APP_VERBS[r.recipe.does[r.step].do].again) this.#end(r, 'failed', t('apps.err.cut'));
      else this.#go(r.id);
    }
  }
  close() { this.closed = true; this.ports.works?.off?.('change', this.heard); }

  // ---------------------------------------------------------------- which there are

  #row(id) { return this.repo.get(id) || (this.own.has(id) ? { id, recipe: null, granted: [] } : null); }
  #recipe(row) { return row && (row.recipe || this.own.get(row.id)) || null; }
  #name(ref) { const c = this.ports.cards().find((x) => x.id === ref); return c ? c.name : ref.split(':').slice(1).join(':'); }

  /** An app in words, for whoever turns it on: what it does and what you allow it. */
  describe(recipe) {
    const said = (v) => say(v).replace(/\{(\w+)[^}]*\}/g, (_, id) => { const x = (recipe.asks || []).find((y) => y.id === id); return x ? `[${say(x.label).replace(/[¿?:]/g, '').trim()}]` : '…'; });
    return {
      does: recipe.does.map((s) => t(`apps.does.${s.do}`, {
        who: s.to ? this.#name(s.to) : '', text: clip(said(s.text ?? s.ask ?? s.title ?? s.query), 200), source: s.source ? this.ports.source?.(s.source)?.name || s.source : '',
        what: s.what ? t(`crew.view.${s.what}`) : '', count: said(String(s.count ?? '')),
      }).replace(/:? («»|"")/, '')),
      needs: appNeeds(recipe).map((id) => ({ id, text: id.startsWith('ask:') ? t('apps.need.ask', { name: this.#name(id.slice(4)) }) : id.startsWith('source:') ? t('crew.need.source', { name: this.ports.source?.(id.slice(7))?.name || id.slice(7) }) : t(`apps.need.${id.replace(':', '_')}`) })),
      gives: t(`apps.gives.${recipe.gives?.as || 'text'}`),
    };
  }

  /** Why it cannot run now, in words, or '': somebody it asks is not there or cannot. */
  #blocked(recipe) {
    const cards = this.ports.cards();
    for (const s of recipe.does) {
      if (s.do === 'read' && this.ports.source && !this.ports.source(s.source)) return t('crew.err.source', { id: s.source });
      if (s.do !== 'ask') continue;
      const c = cards.find((x) => x.id === s.to);
      if (!c) return t('apps.err.who', { id: s.to });
      if (!c.ready) return t('apps.err.cannot', { name: c.name, why: c.reason }).replace(/: $/, '.');
      if (!c.can.some((x) => x.id === (s.can || '')) && (s.can || !s.text)) return t('apps.err.can', { name: c.name, can: s.can || '' });
    }
    return '';
  }

  #view(row) {
    const recipe = this.#recipe(row), needs = appNeeds(recipe), on = row.granted.length > 0 || !!row.on;
    return {
      id: row.id, icon: recipe.icon || '📱', name: say(recipe.name), description: say(recipe.description), action: say(recipe.action),
      // whose it is: yours, the office's as it came, or the office's with your changes over it
      yours: !this.own.has(row.id), changed: this.own.has(row.id) && !!row.recipe,
      status: !on ? 'new' : needs.every((n) => row.granted.includes(n)) ? 'on' : 'asks', blocked: this.#blocked(recipe),
      asks: (recipe.asks || []).map((x) => ({ id: x.id, type: x.type, label: say(x.label), hint: say(x.hint), options: x.options || null, value: x.value ?? '', optional: !!x.optional, folded: x.value !== undefined || !!x.optional })),
      ...this.describe(recipe), recipe,
    };
  }
  list() { return [...new Set([...this.own.keys(), ...this.repo.all().map((r) => r.id)])].map((id) => this.#row(id)).filter((r) => this.#recipe(r)).map((r) => this.#view(r)); }
  get(id) { const row = this.#row(id); return this.#recipe(row) ? this.#view(row) : null; }
  #with(id, fn) { const row = this.#row(id), recipe = this.#recipe(row); return recipe ? fn(row, recipe) : fail(404, t('apps.err.unknown', { id })); }
  #keep(row) { this.repo.save({ ...row, at: this.now() }); this.emit('change'); return { ok: true, app: this.get(row.id) }; }

  /** Adds an app, or changes one: over the office's, what you wrote is a layer of yours. It runs once you turn it on. */
  save(recipe) {
    const { ok, errors } = checkApp(recipe);
    if (!ok) return fail(400, t('apps.err.recipe', { error: errors[0] }), { errors });
    const had = this.repo.get(recipe.id);
    if (!had && this.repo.all().length >= APPS.apps) return fail(409, t('apps.err.many', { n: APPS.apps }));
    return { ...this.#keep({ ...(had || { id: recipe.id, granted: [] }), recipe }), created: !had };
  }

  /** You turn it on, with the permissions you saw. If they are not the ones it asks for now, nothing is given. */
  turnOn(id, { needs = [] } = {}) {
    return this.#with(id, (row, recipe) => {
      const want = appNeeds(recipe);
      if (!Array.isArray(needs) || want.length !== needs.length || want.some((n) => !needs.includes(n))) return fail(409, t('apps.err.needs'), { needs: this.describe(recipe).needs });
      return this.#keep({ ...row, on: true, granted: want });
    });
  }
  turnOff(id) { return this.#with(id, (row) => this.#keep({ ...row, on: false, granted: [] })); }

  /** One of yours goes, with what it did; one of the office's is as it came. */
  remove(id) {
    return this.#with(id, () => {
      for (const r of this.runs.all().filter((x) => x.app === id)) { if (isOpen(r)) this.cancel(r.id); this.runs.remove(r.id); }
      this.repo.remove(id);
      this.emit('change');
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- a run

  /** You press its button: { ok, run }. Everything that can be known before is checked before anybody works. */
  start(id, { answers = {}, office = null } = {}) {
    return this.#with(id, (row, recipe) => {
      const app = this.#view(row);
      if (app.status !== 'on') return fail(409, t(`apps.err.${app.status === 'new' ? 'off' : 'needs'}`));
      const { values, missing, wrong } = answersOf(recipe, answers);
      const which = (ids) => app.asks.filter((x) => ids.includes(x.id)).map((x) => x.label).join(', ');
      if (missing.length) return fail(400, t('apps.err.missing', { what: which(missing) }), { missing });
      if (wrong.length) return fail(400, t('apps.err.wrong', { what: which(wrong) }), { wrong });
      if (app.blocked) return fail(409, app.blocked);
      const all = this.runs.all().filter((r) => r.app === id);
      if (all.filter(isOpen).length >= APPS.running) return fail(429, t('apps.err.running', { n: APPS.running }));
      for (const r of all.filter((x) => !isOpen(x)).slice(0, -(APPS.kept - 1))) this.runs.remove(r.id);
      const run = { v: RUN_VERSION, id: `r-${randomUUID().slice(0, 8)}`, app: id, recipe, office, values, status: 'working', step: 0, doing: false, work: null, left: null, notes: [], wait: null, trail: [], result: null, error: '', at: this.now(), endedAt: null, seen: false };
      this.#put(run);
      this.#go(run.id);
      return { ok: true, run: this.run(run.id) };
    });
  }

  #put(r) { const was = this.runs.get(r.id)?.work; if (was) this.asked.delete(was); if (r.work && r.status === 'working') this.asked.set(r.work, r.id); this.runs.save(r); this.emit('run', this.#runView(r)); return r; }
  #end(r, status, error = '') { return this.#put({ ...r, status, error: clip(error, 500), doing: false, wait: null, endedAt: this.now(), trail: status === 'done' ? r.trail : [...r.trail, { step: r.step, status }] }); }

  /** Its steps, one after another, until one waits for somebody. */
  async #go(id) {
    if (this.going.has(id)) return;
    this.going.add(id);
    try {
      for (let r = this.runs.get(id); r && r.status === 'working' && !r.work && !this.closed; r = this.runs.get(id)) {
        if (r.step >= r.recipe.does.length) { await this.#finish(r); continue; }
        const raw = r.recipe.does[r.step];
        if (!goes(raw, r.values)) { this.#put({ ...r, step: r.step + 1, trail: [...r.trail, { step: r.step, status: 'skipped' }] }); continue; }
        const need = APP_VERBS[raw.do].needs(raw);
        if (need && !this.repo.get(r.app)?.granted.includes(need)) { this.#end(r, 'failed', t('apps.err.needs')); break; }
        this.#put({ ...r, doing: true });
        const next = await this.#within(this.#step(r, raw));
        // stopped meanwhile: what it brought is of nobody
        const now = this.runs.get(id);
        if (this.closed || !now || now.status !== 'working' || now.step !== r.step) break;
        if (next.wait) this.#put({ ...now, doing: false, status: 'waiting', wait: next.wait });
        else if (next.work) { this.#put({ ...now, doing: false, work: next.work }); this.#hear(this.ports.works.get(next.work)); } else this.#put(this.#past(now, next));
      }
    } catch (err) {
      const r = !this.closed && this.runs.get(id);
      if (r && isOpen(r)) this.#end(r, 'failed', err?.message || '?');
    } finally { this.going.delete(id); }
    // (an answer that came while this was ending)
    const r = !this.closed && this.runs.get(id);
    if (r && r.status === 'working' && !r.work) this.#go(id);
  }

  /** The step is done: what it left, and on to the next one. */
  #past(r, { left = r.left, notes = r.notes, note = '' } = {}) { return { ...r, doing: false, work: null, wait: null, status: 'working', step: r.step + 1, left, notes, trail: [...r.trail, { step: r.step, status: 'done', ...(note ? { note } : {}) }] }; }

  #within(work) {
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(t('crew.err.slow'))), this.stepMs); timer.unref?.(); });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
  }

  /** Whether this is the step whose result is the app's: then whoever does it is told the format. */
  #last(r) { return !r.recipe.does.slice(r.step + 1).some((s) => APP_VERBS[s.do].leaves && goes(s, r.values)); }
  /** The format, in words for a character or a model; '' when any text will do. */
  #format(g) {
    if (!g) return '';
    const fields = g.fields?.map((f) => `${f.id} (${say(f.label)}${f.type && f.type !== 'text' ? `, ${t(`apps.type.${f.type}`)}` : ''})`).join(', ');
    return [fields ? t('apps.format.fields', { fields }) : '', g.like ? t('apps.format.like', { like: g.like }) : ''].filter(Boolean).join('\n');
  }

  /** One step: { left?, note? } when it is over, { work } or { wait } when somebody has to do something. */
  async #step(r, raw) {
    const P = this.ports, left = r.left, last = this.#last(r);
    // (its texts, in the language of the office, before the answers go in: an answer is never read again)
    const { when: _, ...plain } = raw, words = Object.fromEntries(Object.entries(plain).map(([k, v]) => [k, ['text', 'ask', 'title'].includes(k) ? say(v) : v]));
    const s = fillStep(words, { ...r.values, last: clip(textOf(left), APPS.quoted) });
    const list = (items) => ({ left: { text: '', items: fitting(items), kind: null, work: null, who: '' }, note: t('apps.found', { n: items.length }) });
    switch (raw.do) {
      case 'read': return list(await P.read(s.source, s.query || {}, s.items || ''));
      case 'office': return list(await P.look(s.what, r.office));
      case 'search': return list(await P.search(String(s.query), r.office, Number(s.limit) || 10));
      case 'keep': return list((left?.items || []).filter((x) => passes(x, { where: s.where, any: s.any }, this.now())));
      case 'first': {
        const n = Math.max(1, Math.round(Number(s.count) || 1)), items = [...(left?.items || [])], by = (x) => { const v = fieldOf(x, s.by); return typeof v === 'number' ? v : String(v ?? ''); };
        if (s.by) items.sort((a, b) => { const [x, y] = [by(a), by(b)]; return (typeof x === typeof y ? (x < y ? -1 : x > y ? 1 : 0) : String(x).localeCompare(String(y))) * (s.desc ? -1 : 1); });
        return list(items.slice(0, n));
      }
      case 'write': {
        const gives = last ? r.recipe.gives : null;
        const out = await P.write({ ask: [s.ask, ...r.notes].join('\n'), data: this.#data(left), format: gives || null });
        return { left: { text: out.text || '', items: out.items || null, kind: null, work: null, who: '' }, notes: [] };
      }
      case 'check': return { wait: { kind: 'check', text: s.text } };
      case 'team': return { wait: { kind: 'team', text: s.text } };
      case 'save': {
        const out = await P.save({ title: clip(s.title, 200), body: textOf(left) || s.title, kind: s.kind || 'note', office: r.office, app: r.app });
        if (!out?.ok) throw new Error(out?.error || '?');
        return {};
      }
      case 'ask': {
        const can = P.cards().find((c) => c.id === s.to)?.can.find((x) => x.id === (s.can || ''));
        // whoever can go on from what there is gets it whole; the rest, as data among your words
        const whole = !!left?.work && !!can && (can.takes.includes(ANY) || can.takes.includes(left.kind));
        const data = whole || !left || /\{last\b/.test(say(raw.text)) ? '' : this.#quoted(left);
        const text = [s.text || '', ...r.notes, last ? this.#format(r.recipe.gives) : '', data].filter(Boolean).join('\n\n');
        const out = P.works.create({ character: s.to, action: s.can || '', text, from: whole ? { work: left.work } : null, count: Number(s.count) || null, office: r.office, app: r.id });
        if (!out.ok) throw new Error(out.error);
        return { work: out.work.id };
      }
      default: throw new Error(raw.do);
    }
  }

  #data(left) { return left ? (left.items ? JSON.stringify(left.items) : left.text) : ''; }
  #quoted(left) { const text = left.items ? left.items.map((x) => JSON.stringify(x)).join('\n') : left.text; return text ? `${t('works.brief.data')}\n${clip(text, APPS.quoted).split('\n').map((l) => `│ ${l}`).join('\n')}` : ''; }

  /** Something moved in a request: if it is of a run, that run goes on. */
  #hear(w) {
    if (this.closed || !w?.id) return;
    const r = this.asked.has(w.id) && this.runs.get(this.asked.get(w.id));
    if (!r || r.work !== w.id || r.status !== 'working') return;
    if (w.removed) { this.#end({ ...r, work: null }, 'failed', t('apps.err.gone')); return; }
    if (w.status === 'done') {
      const done = this.ports.works.get(w.id);
      this.#put(this.#past(r, { left: { text: done.text || '', items: itemsIn(done), kind: done.kind, work: done.id, who: done.who }, notes: [] }));
      this.#go(r.id);
    } else if (w.status === 'failed') this.#end({ ...r, work: null }, 'failed', w.error || t('works.status.failed'));
    else if (w.status === 'cancelled') this.#end({ ...r, work: null }, 'cancelled');
    else this.emit('run', this.#runView(r));
  }

  /** What there is at the end, in the format of the app. What does not fit in it is shown as it came, and says so. */
  async #finish(r) {
    const g = r.recipe.gives || { as: 'text' }, left = r.left;
    const base = { as: g.as, fields: g.fields?.map((f) => ({ id: f.id, label: say(f.label), type: f.type || 'text' })) || null, items: null, text: '', work: left?.work || null, loose: false };
    let result = { ...base, text: textOf(left) };
    if (base.fields) {
      let items = left?.items ? inFormat(left.items, base.fields) : null;
      if (!items && textOf(left) && this.repo.get(r.app)?.granted.includes('think')) {
        this.#put({ ...r, doing: true });
        try { items = inFormat((await this.#within(this.ports.write({ ask: t('apps.format.put'), data: this.#data(left), format: g }))).items, base.fields); } catch (err) { this.log(`app ${r.app}: ${err.message}`); }
      }
      result = items ? { ...base, items } : { ...result, as: 'text', loose: true };
    }
    const now = this.runs.get(r.id);
    if (!this.closed && now?.status === 'working') this.#end({ ...now, result }, 'done');
  }

  // ---------------------------------------------------------------- what you say to it

  #run(id, fn) { const r = this.runs.get(id); return r ? fn(r) : fail(404, t('apps.err.noRun')); }

  /** Your yes to what it shows (`text`: what to change, or the work for the team as you leave it). */
  async accept(id, { text = '' } = {}) {
    return this.#run(id, async (r) => {
      if (r.status !== 'waiting') return fail(409, t('apps.err.notWaiting'));
      const said = typeof text === 'string' ? text.trim() : '';
      if (r.wait.kind === 'check') {
        this.#put(this.#past(r, { notes: said ? [...r.notes, t('apps.note', { text: clip(said, APPS.note) })] : r.notes }));
        this.#go(id);
        return { ok: true, run: this.run(id) };
      }
      if (!this.repo.get(r.app)?.granted.includes('team')) return fail(409, t('apps.err.needs'));
      // (it is taken before it is sent: two yes do not give the work twice)
      this.#put({ ...r, status: 'working', doing: true, wait: null });
      const out = await Promise.resolve(this.ports.team(clip(said || r.wait.text, APP.text), r.office)).catch((err) => ({ ok: false, error: err.message }));
      const now = this.runs.get(id);
      if (!now || now.status !== 'working') return fail(409, t('apps.err.notWaiting'));
      if (!out?.ok) { this.#put({ ...r, wait: { ...r.wait, text: said || r.wait.text } }); return fail(400, out?.error || '?'); }
      const told = t('apps.toTeam', { target: out.target || t('apps.theTeam') });
      // (an app that gives something shows that; one that only hands work over says who has it)
      this.#put(this.#past(now, { note: told, ...(r.recipe.gives ? {} : { left: { text: told, items: null, kind: null, work: null, who: '' } }) }));
      this.#go(id);
      return { ok: true, run: this.run(id) };
    });
  }

  /** You do not want it any more: whoever has a part of it stops. */
  cancel(id) {
    return this.#run(id, (r) => {
      if (!isOpen(r)) return fail(409, t('apps.err.over'));
      this.#end({ ...r, work: null }, 'cancelled');
      if (r.work) this.ports.works.cancel(r.work);
      return { ok: true, run: this.run(id) };
    });
  }

  /** One that failed goes on from the step where it did: what was already done is not paid twice. */
  again(id) {
    return this.#run(id, (r) => {
      if (r.status !== 'failed') return fail(409, t('apps.err.notFailed'));
      const app = this.get(r.app);
      if (!app || app.status !== 'on') return fail(409, t('apps.err.off'));
      const blocked = this.#blocked(r.recipe);
      if (blocked) return fail(409, blocked);
      this.#put({ ...r, status: 'working', error: '', endedAt: null, seen: false, trail: r.trail.slice(0, -1) });
      this.#go(id);
      return { ok: true, run: this.run(id) };
    });
  }
  /** You have seen how it ended. */
  seen(id) { return this.#run(id, (r) => { if (!isOpen(r) && !r.seen) this.#put({ ...r, seen: true }); return { ok: true, run: this.run(id) }; }); }
  forget(id) { return this.#run(id, (r) => { if (isOpen(r)) return fail(409, t('apps.err.stopFirst')); this.runs.remove(id); this.emit('run', { id, app: r.app, removed: true }); return { ok: true }; }); }

  /** A run as the clients see it. */
  #runView(r) {
    const { does } = this.describe(r.recipe), at = new Map(r.trail.map((x) => [x.step, x]));
    const work = r.work ? this.ports.works.get(r.work) : null, made = r.result?.work ? this.ports.works.get(r.result.work) : null;
    return {
      id: r.id, app: r.app, icon: r.recipe.icon || '📱', name: say(r.recipe.name), status: r.status, open: isOpen(r), at: r.at, endedAt: r.endedAt, seen: isOpen(r) ? false : r.seen, error: r.error,
      answers: (r.recipe.asks || []).filter((x) => r.values[x.id] !== '').map((x) => ({ id: x.id, label: say(x.label), value: r.values[x.id] })),
      steps: does.map((text, i) => ({ text, status: at.get(i)?.status || (isOpen(r) && i === r.step ? 'now' : 'next'), note: at.get(i)?.note || '' })),
      // what it shows you and asks; and who has it now, with their question if they have one
      wait: r.wait ? { ...r.wait, shows: r.wait.kind === 'check' ? textOf(r.left) : '' } : null, work,
      result: r.result ? { ...r.result, files: made?.files || [] } : null,
    };
  }
  run(id) { const r = this.runs.get(id); return r ? this.#runView(r) : null; }
  /** What an app did, the newest first. */
  history(app) { return this.runs.all().filter((r) => r.app === app).reverse().map((r) => this.#runView(r)); }
  /** What a screen needs when it opens: what is not over, and what ended and you have not seen. */
  current() { return this.runs.all().filter((r) => isOpen(r) || (!r.seen && r.status !== 'cancelled')).map((r) => this.#runView(r)); }
}
