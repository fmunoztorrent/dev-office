// What you ask the office's characters, and how it passes from one to the next. Each request is a work, and every
// character talks about it in the same words, whatever they are inside (character-sdk/talk.js): how it is going, one
// question at a time, what they deliver or why they could not. Who answers is one of these, and nobody sees which:
//   · the agent of a plugin's persona (PluginHost.workerOf), with the MCP tools tell_office and deliver_work (or, if it
//     never calls them, what its run printed);
//   · a plugin's own code (its `request` hook, for an action with `own`);
//   · a character made of data (`use('crew', …)`: server/kernel.js), which may hand it to an agent of its own.
// The table `works` is the only record: a question waits there for days, and an answer calls whoever asked again.
//
// A work can be made from another one (`parent`) or from an archive entry (`source`): the YouTube
// researcher's article becomes the community manager's post, and the post the graphic designer's images.
//
// Which persona takes what is in each plugin's plugin.json: an action `takes` some kinds of work and `makes` one
// (`nextFor(kind)` lists who can go on from a work). The office never does the work itself: it only carries what
// one agent delivered to the brief of the next, and keeps it (table `works`) so you see it and choose what follows.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { ASKERS, MARKS, OPEN_STATES, TALK, checkMessage, newTalk } from '../character-sdk/talk.js';
import { t } from '../public/i18n.js';
import { insideDir } from './paths.js';
import { closingQuestion } from './questions.js';
import { welcome } from './newcomer.js';

const IMAGE_FILE = /\.(png|jpe?g|webp|gif)$/i;
export const WORK_KIND = /^[a-z][a-z0-9-]{1,30}$/;
const BRIEF_MAX = 3800;      // a task's text is up to 4000 (server/tasks.js): what of its source fits goes in it
const SOURCE_MIN = 600;      // …and at least this much of it (the rest: get_work or get_knowledge)
const BEFORE = 1800;         // of what they delivered, how much goes with what you ask on top of it
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const clip = (s, n) => String(s ?? '').slice(0, n);
const fail = (status, error, extra = {}) => ({ ok: false, status, error, ...extra });
const line = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const isOpen = (w) => OPEN_STATES.includes(w.status);

/** The paths in a text that look like files (absolute, or ~/…): what a run that never delivered may have made. */
export function pathsIn(text) {
  return [...new Set([...String(text ?? '').matchAll(/(?:^|[\s(`"'«])((?:~|\/)[^\s`"'»)]+\.[A-Za-z0-9]{2,5})/g)].map((m) => m[1].replace(/[.,;:]+$/, '')))];
}

const ENDED = ['done', 'failed', 'cancelled'];
const UNABLE = ['signin', 'credit', 'missing']; // why an agent could not even start (server/humanize.js, failureCause)
/** Who a work was asked to, as a request names them: plugin:<id>[:<persona>] or crew:<id>. */
const characterOf = (w) => (w.plugin.includes(':') ? w.plugin : `plugin:${w.plugin}${w.persona ? `:${w.persona}` : ''}`);
/** What tells an agent how to talk with the office about its work (it goes at the end of each brief of its). */
export const howToTalk = (id) => `${t('works.brief.tell', { id })}\n\n${t('works.brief.deliver', { id })}`;

/** What was already asked and answered, for an agent that starts again without its conversation. */
export const answersBlock = (answers = []) => (answers.length ? `${t('works.brief.answers')}\n${answers.map((a) => `- ${a.question} → ${a.answer}`).join('\n')}` : '');
/** What you said of what a character delivered before, for whoever does the next one ('' without any). */
export const tasteBlock = (taste = []) => (taste.length ? `${t('works.brief.taste')}\n${taste.map((x) => `- ${x}`).join('\n')}` : '');
/** What kind of character a work was asked to, when it is not a plugin's: 'crew' (or null). */
const sortOf = (w) => (w.plugin.includes(':') ? w.plugin.split(':')[0] : null);

export class Works extends EventEmitter {
  /**
   * @param store  the database (its `works` table, the agents, the archive's entries)
   * @param host   the plugin host (server/plugins.js): the plugins that are on, their actions and who does their work
   * @param hub    the tasks (server/tasks.js): how each work's brief is going (null: only deliveries count)
   */
  constructor({ store, host, hub = null, silentMs = TALK.silentMs, sealed = null }) {
    super();
    Object.assign(this, { store, host, hub, silentMs, sealed }); // `sealed`: who works for somebody else (server/sealed.js)
    this.others = new Map(); // who can be asked besides the plugins' personas: kind → { find, start } (use)
    this.turns = new Map(); // work id → the routine answering it now: { stop }
    // a routine lives in the office: what it was doing ended with it. A question that waits does not
    for (const w of store.listWorks({ status: 'working', limit: 500 })) if (w.talk && w.talk.inside !== 'agent' && !w.talk.far) store.updateWork(w.id, { status: 'failed', error: t('works.err.cut') });
    // a task the hub no longer keeps (it is of long ago): a work still going only waits for its delivery
    for (const w of store.listWorks({ status: 'working', limit: 500 })) if (w.taskId && !hub?.tasks?.has(w.taskId)) store.updateWork(w.id, { taskId: null });
    this.follow = () => this.#follow();
    hub?.on('change', this.follow);
    this.#follow(); // what a restart cut while the office was closed
  }

  close() { this.closed = true; this.hub?.off('change', this.follow); for (const x of this.turns.values()) x.stop(); this.turns.clear(); }

  /**
   * Another kind of character that can be asked, by its prefix in `character` ('crew:lookout'):
   *   find(id)                 → { ok, name, icon, office, action, words } | { ok: false, status, error }
   *   start(id, request, line) → an Outcome (talk.d.ts), or { task }: an agent has it, and it is who delivers
   *   instead(tried, character) → whether another agent can take a request that these could not even start (optional)
   *   far                       their work is done somewhere else: what was going on when the office closed goes on (resume)
   *   lend(id)                  → { ok, name, ask }: how it works for somebody else, with nothing of yours (server/sealed.js). Without it, only for you
   *   only                      who may ask them (kinds of ASKERS; without it, anyone) · cancel(work): it is not wanted any more
   * What find gives may bring `actions` ([{ id }]: what they can be asked by name) and `alone` (nothing made here goes to them).
   */
  use(kind, other) { this.others.set(kind, other); return this; }
  /** What a character does for somebody else, with nothing of yours: { ok, name, ask }. Who does not say how, does not. */
  lend(character) { const [sort, id] = String(character).split(':'); return this.others.get(sort)?.lend?.(id) || { ok: false }; }
  /** The office is whole again: the works of that kind that are done somewhere else go on from where they were. */
  resume(kind) {
    for (const w of this.store.listWorks({ status: 'working', limit: 500 })) if (sortOf(w) === kind && w.talk?.far) this.#begin(w);
  }

  // ---------------------------------------------------------------- a brief that is a work

  /**
   * A brief to a plugin's persona, kept as a work: one of her actions (`action`, plugin.json) or one of the plugin's
   * own (`kind` and `brief`: the whole text, for what the plugin asks itself: its channels, a publication), made
   * from another work (`from: { work }`) or an archive entry (`from: { knowledge }`), with what you wrote (`text`)
   * and how many (`count`, for an action that takes one). It goes to the agent that does her work.
   * `character` (plugin:<id>[:<persona>], crew:<id>) says who instead of `plugin` and `persona`, and then the words are
   * enough: any character can be asked without knowing its actions. `by`: who asks (a name:
   * you; or an Asker of talk.d.ts, that only the office makes). `app`: the run of an app it is a step of (domain/apps.js), which
   * is who tells you how it ended. `after`: the work of that same character it goes on from («make it shorter»): they get what
   * they delivered then, and what you say now is on top of it.
   * { ok, work, task, agent, office } or { ok: false, status, error }.
   */
  create({ character = '', plugin, persona = '', action = '', text = '', from = null, count = null, office = null, by, kind = null, title = null, brief = null, parent = null, data = null, app = null, after = null } = {}) {
    const host = this.host;
    by = by && typeof by === 'object' ? { kind: by.kind, id: String(by.id || ''), name: clip(by.name, 60) } : { kind: 'you', id: 'you', name: clip(by, 60) || t('events.you') };
    // the one place that says who may ask whom
    if (!ASKERS.includes(by.kind)) return fail(403, t('works.err.mayNot'));
    // for somebody else, only whoever can do it in a closed room, and never from something of yours
    if (by.kind === 'guest' && (from || !this.sealed || !this.lend(character).ok)) return fail(403, t('works.err.notLent'));
    let before = null;
    if (after) {
      before = this.store.getWork(after);
      if (!before || characterOf(before) !== String(character) || by.kind !== 'you') return fail(404, t('works.err.unknown', { id: after }));
      if (before.status !== 'done') return fail(409, t('works.err.notDone', { title: before.title }));
      if (!String(text ?? '').trim()) return fail(400, t('plugin.err.empty'));
      [from, action] = [null, ''];
    }
    if (character) {
      const [sort, id, slug = ''] = String(character).split(':');
      if (sort !== 'plugin') return this.#askOther(sort, id, { text, from, office, by, action, app, after: before?.id || null });
      [plugin, persona] = [id, slug];
    }
    if (!host.live.has(plugin)) return fail(host.found.has(plugin) ? 409 : 404, t(host.found.has(plugin) ? 'plugin.err.off' : 'plugin.err.unknown', { id: plugin }));
    persona = String(persona || '');
    if (persona && !host.persona(plugin, persona)) return fail(404, t('plugin.err.personaUnknown', { slug: persona }));
    const words = clip(String(text ?? '').trim(), TALK.request), her = host.actions(plugin);
    let act = action ? her.find((a) => a.id === action) : null, plain = false;
    if (action && !act) return fail(400, t('plugin.err.action', { action }));
    // what it is made from: a work (its kind must be one the action takes) or an archive entry
    let made = this.#sourceOf(from);
    if (!made.ok) return made;
    const routine = typeof host.live.get(plugin).request === 'function';
    // going on from a delivery: just what you say, over it, and it is still the same kind of thing
    if (before) { [plain, brief, kind] = [true, words, before.kind]; if (!routine) made = this.#sourceOf({ work: before.id }); }
    const src = made.src;
    // asked in words, like anyone else: the one action that fits what they were given, or, with several, just what you say
    if (!act && !brief && character && (words || src)) {
      const fit = her.filter((a) => (src ? a.takes.includes(src.kind) : !a.takes.length));
      if (fit.length === 1) [act] = fit;
      else if (words) [plain, brief] = [true, words];
    }
    if (!act && !plain && !(kind && WORK_KIND.test(kind) && String(brief ?? '').trim())) return fail(400, t('plugin.err.empty'));
    if (act && src && !act.takes.includes(src.kind)) return fail(400, t('works.err.takes', { action: act.label, kind: src.kind }));

    if (act && !act.own && !words && !src && !act.prompt) return fail(400, t('plugin.err.empty'));
    if (act && !act.own && !words && !src && /\s$/.test(act.prompt)) return fail(400, t('plugin.err.empty')); // "…a post about " needs its subject

    const waiting = this.#openOf(plugin, persona);
    if (waiting >= TALK.open) return fail(429, t('works.err.many', { n: waiting }));
    const talk = { ...newTalk(by), text: words, from: src ? (src.work ? { work: src.id } : { knowledge: src.id }) : null, ...(plain ? { plain } : {}), ...(app ? { app } : {}), ...(before ? { after: before.id } : {}) };
    if (act?.own || (plain && routine)) {
      if (!routine) return fail(409, t('works.err.noRoutine', { action: act.label }));
      const saved = this.store.createWork({
        id: `w-${randomUUID().slice(0, 8)}`, plugin, persona: persona || null, action: act?.id || null, kind: act?.makes || (before && kind) || 'report', title: clip(line(plain ? words : `${act.label}${src ? ` · ${src.title}` : words ? ` · ${words}` : ''}`), TALK.title), status: 'working',
        office: office || host.departmentsOf(plugin, persona)[0]?.id || null, parent: src?.work ? src.id : parent || null, source: src?.knowledge ? { knowledge: src.id } : null, data: count ? { ...data, count } : data, talk: { ...talk, inside: 'own' },
      });
      return this.#begin(saved);
    }

    const worker = host.workerOf(plugin, office, persona);
    if (worker.error) return fail(worker.status || 400, worker.error);
    if (!worker.agent) return fail(409, t('works.err.noWorker', { name: host.persona(plugin, persona)?.look?.name || plugin }));
    if (!host.services.registry?.run) return fail(503, t('plugin.err.noAgent', { office: worker.office?.name || '' }));

    const id = `w-${randomUUID().slice(0, 8)}`;
    const told = this.#briefOf({ id, act, brief, words, src, count, plugin, persona, folder: worker.agent.path, by, taste: this.#tasteOf({ plugin, persona, talk }) });
    if (!told.ok) return told;
    const name = host.persona(plugin, persona)?.look?.name || '';
    const label = title || (plain && words) || `${act?.label || t(`works.kind.${kind}`)}${src ? ` · ${src.title}` : words ? ` · ${words}` : ''}`;
    const work = this.store.createWork({
      id, plugin, persona: persona || null, action: act?.id || null, kind: act?.makes || kind || (plain ? 'report' : 'work'), title: clip(label.replace(/\s+/g, ' ').trim(), 200),
      status: 'working', office: worker.office?.id || null, agent: worker.agent.id, parent: src?.work ? src.work.id : parent || null,
      source: src?.knowledge ? { knowledge: src.knowledge.id } : null, data, talk: { ...talk, inside: 'agent' },
    });
    const out = host.services.registry.run({ target: worker.agent.id, entry: 'prompt', text: told.text, title: `${name ? `${name} · ` : ''}${work.title}`.slice(0, 300), from: by.name, background: true });
    if (!out.ok) { this.store.deleteWork(id); return fail(400, out.error); }
    const saved = this.store.updateWork(id, { taskId: out.task?.id || null });
    this.emit('change', saved);
    return { ok: true, work: this.view(saved), task: out.task || null, agent: worker.agent.id, office: worker.office?.id || null };
  }

  /** What a persona's agent is told: { ok, text }. `answers`: what was already asked and answered, when its conversation is gone. */
  #briefOf({ id, act, brief, words, src, count, plugin, persona, folder, answers = [], by = null, taste = [] }) {
    const n = act?.count && Number(count) ? Math.max(1, Math.min(act.count.max, Math.round(Number(count)))) : 0;
    const subject = words || (src ? `«${src.title}»` : '');
    const head = act ? (act.prompt ? `${act.prompt}${/\s$/.test(act.prompt) ? '' : '\n\n'}${subject}` : subject) : String(brief).trim();
    // where her tools file is, whole (a skill's "tools/…" could be read as its own folder); another persona's is her
    // own file (her agent's MCP server may have another name)
    const toolsAt = path.join(folder, 'tools', `${plugin}${persona ? `.${persona}` : ''}.md`);
    const tool = fs.existsSync(toolsAt) ? t(persona ? 'works.brief.tool' : 'works.brief.toolOwn', { file: toolsAt, own: `tools/${plugin}.md` }) : '';
    const rest = [head, n ? act.count.prompt.replace(/\{n\}/g, String(n)) : '', answersBlock(answers), tasteBlock(taste), tool, this.host.wants?.(plugin, persona) || '', howToTalk(id)].filter(Boolean);
    const room = BRIEF_MAX - rest.join('\n\n').length - 2;
    if (room < (src ? SOURCE_MIN : 0)) return fail(400, t('err.taskTooLong', { n: BRIEF_MAX }));
    return { ok: true, text: [...rest.slice(0, -1), src ? this.#sourceBlock(src, room) : '', rest.at(-1)].filter(Boolean).join('\n\n') };
  }

  /** What a request starts from, whole: { ok, src } (null: nothing), or why it cannot. */
  #sourceOf(from) {
    if (from?.work) {
      const w = this.store.getWork(from.work);
      if (!w) return fail(404, t('works.err.unknown', { id: from.work }));
      if (w.status !== 'done') return fail(409, t('works.err.notDone', { title: w.title }));
      return { ok: true, src: { kind: w.kind, title: w.title, id: w.id, who: this.#who(w).name, text: w.text, files: w.files, work: w } };
    }
    if (from?.knowledge) {
      const e = this.store.getKnowledge(from.knowledge);
      if (!e) return fail(404, t('err.unknownKnowledge'));
      return { ok: true, src: { kind: e.kind, title: e.title, id: e.id, who: t('works.archive'), text: [e.config?.excerpt, e.body].filter(Boolean).join('\n\n'), files: [], knowledge: e } };
    }
    return { ok: true, src: null };
  }

  /** How many requests of someone are not over (one whose agent is long gone does not count). */
  #openOf(plugin, persona = '') { return OPEN_STATES.flatMap((status) => this.store.listWorks({ plugin, persona, status, limit: 100 })).filter((w) => w.status === 'asking' || w.taskId || this.turns.has(w.id)).length; }

  // ---------------------------------------------------------------- whoever is not a plugin's persona

  #askOther(sort, id, { text, from, office, by, action, app, after }) {
    const other = this.others.get(sort), who = other?.find(id) || fail(404, t('works.err.nobody', { id: `${sort}:${id}` }));
    if (!who.ok) return who;
    if (other.only && !other.only.includes(by.kind)) return fail(403, t('works.err.mayNot'));
    if (action && !who.actions?.some((a) => a.id === action)) return fail(400, t('plugin.err.action', { action }));
    if (from && who.alone) return fail(400, t('works.err.alone', { name: who.name }));
    const words = String(text ?? '').trim();
    if (who.words && !words) return fail(400, t('plugin.err.empty'));
    const made = this.#sourceOf(from), plugin = `${sort}:${id}`;
    if (!made.ok) return made;
    const waiting = this.#openOf(plugin);
    if (waiting >= TALK.open) return fail(429, t('works.err.many', { n: waiting }));
    return this.#begin(this.store.createWork({
      id: `w-${randomUUID().slice(0, 8)}`, plugin, action: action || null, kind: 'report', title: clip(line(words || who.action), TALK.title), status: 'working', office: who.office || office || null,
      parent: made.src?.work ? made.src.id : null, source: made.src?.knowledge ? { knowledge: made.src.id } : null,
      talk: { ...newTalk(by), text: clip(words, TALK.request), from: made.src ? from : null, inside: by.kind === 'guest' ? 'sealed' : sort, ...(other.far ? { far: true } : {}), ...(app ? { app } : {}), ...(after ? { after } : {}) },
    }));
  }

  /** The request as whoever answers it gets it (talk.d.ts, CharacterRequest): the same each time, with one answer more. */
  #requestOf(w) {
    const src = this.#sourceOf(w.talk.from).src, taste = this.#tasteOf(w);
    return {
      v: w.talk.v, id: w.id, character: characterOf(w), action: w.action, text: this.#wordsOf(w), source: src ? { kind: src.kind, title: src.title, text: src.text, files: [...src.files] } : null,
      by: w.talk.by, answers: w.talk.answers.map(({ question, answer }) => ({ question, answer })), office: w.office, at: w.createdAt, ...(w.talk.tried ? { tried: w.talk.tried } : {}), ...(w.data?.count ? { count: w.data.count } : {}), ...(taste.length ? { taste } : {}),
    };
  }
  /** What you say, with what they delivered before under it when it goes on from there (as much as fits). */
  #wordsOf(w) {
    const words = w.talk.text || '', old = w.talk.after && this.store.getWork(w.talk.after);
    if (!old || characterOf(old) !== characterOf(w)) return words;
    const top = `${words}\n\n${t('works.brief.after', { asked: clip(line(old.talk?.text || old.title), 300) })}\n`;
    return clip(top + [clip(old.text, BEFORE), ...old.files.map((f) => `- ${f}`)].filter(Boolean).join('\n'), TALK.request);
  }
  /** What you said of what they delivered, the last thing first. It is yours: nobody who asks from outside, nor somebody else's office, gets it. */
  #tasteOf({ plugin, persona = null, talk }) {
    if (!talk || talk.by?.kind === 'guest' || talk.far) return [];
    return this.store.listWorks({ plugin, persona: persona || '', status: 'done', limit: 60 }).filter((w) => w.talk?.mark && w.talk.by?.kind !== 'guest').sort((a, b) => b.talk.mark.at - a.talk.mark.at).slice(0, TALK.taste)
      .map(({ title, talk: { mark } }) => t(`works.taste.${mark.v}`, { title: clip(line(title), 80), why: mark.why || t('works.taste.noWhy') }));
  }

  /** For somebody else: in a closed room, whatever the character is and however it was called. */
  #closed(w, ports) {
    const who = this.lend(characterOf(w));
    return who.ok && this.sealed ? this.sealed.answer(who, this.#requestOf(w), ports) : { say: 'fail', text: t('works.err.notLent') };
  }

  /** Calls the routine that answers a work (a plugin's code, a data character), and holds it to the contract. */
  #begin(w) {
    const stop = new AbortController();
    let timer;
    const turn = { stop: () => { clearTimeout(timer); stop.abort(); } };
    this.turns.set(w.id, turn);
    // what it says once it was cancelled, given up or called again is of nobody
    const mine = () => !this.closed && this.turns.get(w.id) === turn;
    const over = () => { if (this.turns.get(w.id) === turn) this.turns.delete(w.id); turn.stop(); };
    const heard = () => { clearTimeout(timer); timer = setTimeout(() => { if (!mine()) return; over(); this.tell(w.id, { say: 'fail', text: t('works.err.silent') }); }, this.silentMs); timer.unref?.(); };
    const ports = { progress: (text) => { if (!mine()) return; heard(); this.tell(w.id, { say: 'progress', text }); }, still: () => { if (mine()) heard(); }, signal: stop.signal };
    heard();
    const run = w.talk.by?.kind === 'guest' ? () => this.#closed(w, ports) : sortOf(w) ? () => this.others.get(sortOf(w)).start(w.plugin.split(':')[1], this.#requestOf(w), ports) : () => this.host.live.get(w.plugin)?.request(this.#requestOf(w), ports);
    const answer = (m) => {
      if (!mine()) return;
      over();
      if (m?.task) { this.emit('change', this.store.updateWork(w.id, { taskId: m.task, talk: { ...this.store.getWork(w.id).talk, inside: 'agent' } })); this.#follow(); return; }
      const out = m?.say === 'progress' ? fail(400, t('works.err.noEnd')) : this.tell(w.id, m ?? { say: 'fail', text: t('works.noDelivery') });
      if (!out.ok) this.tell(w.id, { say: 'fail', text: clip(out.error, TALK.reason) || '?' });
    };
    Promise.resolve().then(run).then(answer, (err) => answer({ say: 'fail', text: clip(line(err?.message), TALK.reason) || '?' }));
    this.emit('change', w);
    return { ok: true, work: this.view(w), task: null, agent: null, office: w.office };
  }

  // ---------------------------------------------------------------- what they say, and what you answer

  /**
   * What a character says about its work (talk.js): the same door for all of them. { ok, work }, or why it was refused, in
   * words it can act on.
   */
  tell(id, m) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    const { ok, errors } = checkMessage(m);
    if (!ok) return fail(400, errors[0], { errors });
    if (m.say === 'deliver') return this.deliver(id, m);
    if (!isOpen(w)) return fail(409, t('works.err.over', { status: t(`works.status.${w.status}`) }));
    const talk = w.talk || { ...newTalk({ kind: 'you', id: 'you', name: t('events.you') }), inside: 'agent' };
    if (m.say === 'progress') {
      const text = clip(line(m.text), TALK.progress);
      return this.#said(this.store.updateWork(id, { talk: { ...talk, said: [...talk.said, { at: Date.now(), text }].slice(-TALK.said) } }), { said: text });
    }
    if (m.say === 'ask') {
      if (w.status === 'asking') return fail(409, t('works.err.asked'));
      if (talk.answers.length >= TALK.asks) return fail(409, t('works.err.enough', { n: TALK.asks }));
      return this.#said(this.store.updateWork(id, { status: 'asking', talk: { ...talk, question: { text: m.text.trim(), options: m.options?.length ? m.options.map((x) => x.trim()) : null, at: Date.now() } } }));
    }
    return this.#said(this.store.updateWork(id, { status: 'failed', error: clip(m.text.trim(), TALK.reason), talk: { ...talk, question: null } }));
  }

  #said(w, extra) { this.emit('change', w, extra); return { ok: true, work: this.view(w) }; }

  /**
   * Your answer to what they asked: they are called again with it. `skip`: that they decide (or, if it ended with a question
   * after doing its work, that it is fine like that).
   */
  answer(id, { text = '', skip = false } = {}) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    if (w.status !== 'asking') return fail(409, t('works.err.notAsking'));
    if (skip && w.talk.question.closing) return this.#said(this.store.updateWork(id, { status: 'done', talk: { ...w.talk, question: null } }));
    const said = skip ? t('works.decide') : clip(String(text ?? '').trim(), TALK.answer);
    if (!said) return fail(400, t('err.taskEmpty'));
    const talk = { ...w.talk, question: null, answers: [...w.talk.answers, { question: w.talk.question.text, answer: said, at: Date.now() }] };
    const task = this.hub?.tasks?.get(w.taskId);
    // a routine is called again with what it was asked and your answer; so is an agent whose conversation is no longer kept
    if (w.talk.by?.kind === 'guest' || w.talk.inside !== 'agent' || !task) return this.#again(w, talk);
    // it asked, and its turn has not ended yet: the answer goes when it does (#follow)
    if (task && !ENDED.includes(task.status)) return this.#said(this.store.updateWork(id, { status: 'working', talk: { ...talk, pending: said } }));
    const sent = this.#pass(w, said);
    return sent.ok ? this.#said(this.store.updateWork(id, { status: 'working', text: '', files: [], taskId: sent.task.id, talk })) : sent;
  }

  /** The same request once more, with your answers: nobody has to remember it but the record. */
  #again(w, talk) {
    if (talk.by?.kind === 'guest') return this.#begin(this.store.updateWork(w.id, { status: 'working', text: '', files: [], taskId: null, talk: { ...talk, inside: 'sealed' } }));
    const [sort, id] = [sortOf(w), w.plugin.split(':')[1]];
    if (sort || talk.inside === 'own') {
      const here = sort ? this.others.get(sort)?.find(id) : { ok: typeof this.host.live.get(w.plugin)?.request === 'function', error: t('works.err.away') };
      if (!here?.ok) return fail(409, here?.error || t('works.err.away'));
      return this.#begin(this.store.updateWork(w.id, { status: 'working', text: '', files: [], taskId: null, talk: { ...talk, inside: sort || 'own' } }));
    }
    const act = this.host.live.has(w.plugin) && this.host.actions(w.plugin).find((a) => a.id === w.action), agent = this.store.listAgents().find((a) => a.id === w.agent);
    if (!(act || talk.plain) || !agent) return fail(409, t('works.err.away'));
    const told = this.#briefOf({ id: w.id, act, brief: talk.text, words: talk.text || '', src: this.#sourceOf(talk.after ? { work: talk.after } : talk.from).src, count: w.data?.count, plugin: w.plugin, persona: w.persona || '', folder: agent.path, answers: talk.answers, by: talk.by, taste: this.#tasteOf(w) });
    const out = told.ok ? this.host.services.registry.run({ target: agent.id, entry: 'prompt', text: told.text, title: `${this.#who(w).name} · ${w.title}`.slice(0, 300), from: talk.by.name, background: true }) : told;
    return out.ok ? this.#said(this.store.updateWork(w.id, { status: 'working', text: '', files: [], taskId: out.task?.id || null, talk })) : fail(out.status || 409, out.error);
  }

  /** The answer goes to the agent that asked, in its own conversation (or, if it cannot continue one, told what went before). */
  #pass(w, said) {
    const out = this.hub?.reply?.(w.taskId, `${said}\n\n${howToTalk(w.id)}`, { title: `${this.#who(w).name} · ${said}` }) || fail(409, t('works.err.away'));
    return out.ok ? out : fail(out.status || 409, out.error);
  }

  /**
   * What you think of what they delivered: { mark: 'up' | 'down' | null (you take it back), why }. It stays with the work, and
   * they are reminded of it the next time you ask them for something.
   */
  react(id, { mark = null, why = '' } = {}) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    if (mark !== null && !MARKS.includes(mark)) return fail(400, t('works.err.mark'));
    if (w.status !== 'done') return fail(409, t('works.err.notDone', { title: w.title }));
    const talk = w.talk || { ...newTalk({ kind: 'you', id: 'you', name: t('events.you') }), inside: 'agent' };
    return this.#said(this.store.updateWork(id, { talk: { ...talk, seen: true, mark: mark ? { v: mark, why: clip(line(why), TALK.why), at: Date.now() } : undefined } }, { still: true }), { seen: true });
  }

  /** You have seen how it ended (and whatever else that character had finished): it is not news any more. */
  seen(id) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    for (const x of this.#news().filter((x) => x.plugin === w.plugin && x.persona === w.persona)) this.emit('change', this.store.updateWork(x.id, { talk: { ...x.talk, seen: true } }, { still: true }), { seen: true });
    return { ok: true, work: this.view(this.store.getWork(id)) };
  }
  /** What ended and you have not seen: what a plugin asks for itself is not yours to see. */
  #news() { return ['done', 'failed'].flatMap((status) => this.store.listWorks({ status, limit: 60 })).filter((w) => w.talk && !w.talk.seen && !w.talk.app && (w.action || w.talk.plain || sortOf(w))); }

  /** You do not want it any more: whoever has it stops, and what they say later is refused. */
  cancel(id) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    if (!isOpen(w)) return fail(409, t('works.err.over', { status: t(`works.status.${w.status}`) }));
    const task = this.hub?.tasks?.get(w.taskId);
    if (task && !ENDED.includes(task.status)) { const out = this.hub.cancel(task.id); if (!out.ok) return fail(409, out.error); }
    const turn = this.turns.get(id);
    this.turns.delete(id);
    turn?.stop();
    Promise.resolve(this.others.get(sortOf(w))?.cancel?.(id)).catch(() => {});
    return this.#said(this.store.updateWork(id, { status: 'cancelled', error: '', talk: w.talk ? { ...w.talk, question: null, pending: undefined } : null }));
  }

  /**
   * What the next brief carries of what it is made from: who left it, its files and as much of its text as fits in
   * `room` (the rest is said to be there: get_work, or get_knowledge for an archive entry).
   */
  #sourceBlock(src, room) {
    const kind = t(`works.kind.${src.kind}`) === `works.kind.${src.kind}` ? src.kind : t(`works.kind.${src.kind}`);
    const top = t(src.knowledge ? 'works.brief.fromArchive' : 'works.brief.from', { who: src.who, kind, title: src.title, id: src.id });
    const files = src.files?.length ? `${t('works.brief.files')}\n${src.files.map((f) => `- ${f}`).join('\n')}` : '';
    const more = t(src.knowledge ? 'works.brief.moreArchive' : 'works.brief.more', { id: src.id });
    let left = room - top.length - files.length - more.length - 4;
    const out = [];
    for (const line of String(src.text || '').trim().split('\n')) {
      const l = `│ ${line}`;
      if (l.length + 1 > left) { out.push(more); break; }
      out.push(l);
      left -= l.length + 1;
    }
    return [top, out.join('\n'), files].filter(Boolean).join('\n');
  }

  // ---------------------------------------------------------------- what the agent delivers

  /**
   * What the agent delivered for a work (MCP deliver_work, POST /v1/works/<id>/deliver): its text, its files (inside
   * its folder: the browser shows them), its data (for the plugin: the channels, what was published…) and what you may want to
   * ask next (`next`), and the character you asked them to make (`character`): they join the office (newcomer.js).
   * { ok, work } or { ok: false, status, error }.
   */
  deliver(id, { text = '', title = '', files = [], data = null, next: then = [], character = null } = {}) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    if (w.status === 'cancelled') return fail(409, t('works.err.over', { status: t('works.status.cancelled') }));
    const root = this.#folderOf(w);
    const list = (Array.isArray(files) ? files : [files]).filter((f) => typeof f === 'string' && f.trim()).slice(0, TALK.files)
      .map((f) => path.resolve(f.trim().replace(/^~(?=$|\/)/, os.homedir())));
    for (const f of list) {
      if (!fs.statSync(f, { throwIfNoEntry: false })?.isFile()) return fail(400, t('works.err.noFile', { file: f }));
      if (root !== undefined && !(root && insideDir(path.dirname(f), root))) return fail(400, t('works.err.outside', { file: f, dir: root || '—' }));
    }
    let keep = null;
    if (data !== null && data !== undefined) {
      if (typeof data !== 'object' || Array.isArray(data)) return fail(400, t('works.err.data'));
      if (JSON.stringify(data).length > TALK.data) return fail(400, t('works.err.data'));
      keep = data;
    }
    const body = clip(String(text ?? '').trim(), TALK.text);
    if (!body && !list.length && !keep) return fail(400, t('works.err.empty'));
    let made = w.talk?.made || null;
    if (character && !made) {
      const { ok, errors } = checkMessage({ say: 'deliver', text: 'x', character });
      if (!ok) return fail(400, errors[0], { errors });
      // only for you, who asked for it: not in a step of an app, nor for a guest, nor from another office
      if (!w.talk || w.talk.by?.kind !== 'you' || w.talk.app || w.talk.far || w.talk.inside !== 'agent') return fail(403, t('crew.newcomer.no'));
      const came = welcome({ kernel: this.host.services?.kernel, store: this.store }, character, { office: w.office });
      if (!came.ok) return came;
      made = { character: came.id, name: came.name };
    }
    // (what they suggest to ask next is only that: one that does not fit is left out, the work is not refused for it)
    const follow = [...new Set((Array.isArray(then) ? then : []).filter((x) => typeof x === 'string').map(line).filter((x) => x && x.length <= TALK.option))].slice(0, TALK.next);
    const next = this.store.updateWork(id, { status: 'done', text: body, files: list, data: keep ? { ...(w.data || {}), ...keep } : w.data, error: '', ...(w.talk ? { talk: { ...w.talk, question: null, pending: undefined, next: follow, ...(made ? { made } : {}) } } : {}), ...(line(title) ? { title: clip(line(title), TALK.title) } : {}) });
    this.emit('change', next);
    return { ok: true, work: this.view(next) };
  }

  /** Where the files of a work may be: its agent's folder, or its plugin's; null, nowhere (undefined: its agent is no longer here). */
  #folderOf(w) {
    if (w.talk?.far) return this.others.get(sortOf(w))?.folder || null;
    if (w.talk?.inside === 'own') return this.host.dataDir ? path.join(this.host.dataDir, w.plugin) : null;
    if (w.agent) return this.store.listAgents().find((a) => a.id === w.agent)?.path;
    return w.plugin.includes(':') ? this.hub?.tasks?.get(w.taskId)?.cwd || null : undefined;
  }

  /** A work's task ended without a delivery: what its run printed is its result (or its question); a failed one, its error. */
  #follow() {
    const tasks = this.hub?.tasks;
    if (!tasks) return;
    // a task that failed and was taken up again: its work goes on
    for (const task of tasks.values()) {
      if (!(task.tries > 1) || !['queued', 'sent', 'running'].includes(task.status)) continue;
      for (const w of this.store.listWorks({ status: 'failed', limit: 200 })) if (w.taskId === task.id) this.emit('change', this.store.updateWork(w.id, { status: 'working', error: '' }));
    }
    for (const w of OPEN_STATES.flatMap((status) => this.store.listWorks({ status, limit: 200 }))) {
      const task = w.taskId && tasks.get(w.taskId);
      if (!task || !ENDED.includes(task.status)) continue;
      const talk = w.talk;
      if (task.status !== 'done') {
        // signed out, without credit or not installed: it did nothing, so another of your agents takes it from the start
        const idle = task.status === 'failed' && UNABLE.includes(task.cause), tried = [...(talk?.tried || []), task.agent];
        if (idle && sortOf(w) && w.status === 'working' && !talk.pending && this.others.get(sortOf(w))?.instead?.(tried, w.plugin) && this.#again(w, { ...talk, tried }).ok) continue;
        const why = (idle && this.hub.health?.warning?.(task.agent)) || task.detail || task.status;
        this.emit('change', this.store.updateWork(w.id, { status: task.status, error: clip(why, TALK.reason), ...(talk ? { talk: { ...talk, question: null } } : {}) }));
        continue;
      }
      if (w.status === 'asking') continue; // its turn ended, as it should: it waits for you
      if (talk?.pending) {
        // taken off the record before it is sent: sending it changes the tasks, which comes back here, and each time it was
        // still written would open one more session
        this.store.updateWork(w.id, { taskId: null, talk: { ...talk, pending: undefined } });
        const sent = this.#pass(w, talk.pending);
        this.emit('change', this.store.updateWork(w.id, sent.ok ? { taskId: sent.task.id } : { status: 'failed', error: clip(sent.error, TALK.reason) }));
        continue;
      }
      const text = (task.output || []).join('\n').trim(), root = this.#folderOf(w);
      const files = pathsIn(text).map((f) => path.resolve(f.replace(/^~(?=$|\/)/, os.homedir())))
        .filter((f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile() && (root === undefined || (root && insideDir(path.dirname(f), root)))).slice(0, TALK.files);
      const found = { text: clip(text, TALK.text) || t('works.noDelivery'), files };
      // it never called the office, and its last words are a question: they are its question
      const asks = talk && talk.answers.length < TALK.asks ? closingQuestion(task.tail || text) : '';
      this.emit('change', this.store.updateWork(w.id, asks ? { ...found, status: 'asking', talk: { ...talk, question: { text: asks, options: null, at: Date.now(), closing: true } } } : { ...found, status: 'done' }));
    }
  }

  // ---------------------------------------------------------------- what you see of them

  /** A work as the clients see it: its files with their address, its children and who can go on from it. */
  view(w, { children = true } = {}) {
    if (!w) return null;
    const who = this.#who(w), { talk, ...rest } = w;
    return {
      ...rest,
      who: who.name, icon: who.icon, character: characterOf(w),
      // the conversation (talk.js): who asked, how it is going, what it asks and what you answered
      by: talk?.by || null, progress: isOpen(w) ? talk?.said.at(-1)?.text || '' : '', said: talk?.said || [], question: talk?.question || null,
      answers: talk?.answers || [], open: isOpen(w), asked: talk?.text || '', from: talk?.from || null, after: talk?.after || null, follow: w.status === 'done' ? talk?.next || [] : [], made: talk?.made || null, mark: talk?.mark ? { v: talk.mark.v, why: talk.mark.why } : null, seen: isOpen(w) ? false : !talk || !!talk.seen || !!talk.app || !(w.action || sortOf(w)),
      files: w.files.map((f, i) => ({ path: f, name: path.basename(f), image: IMAGE_FILE.test(f), url: `/v1/works/${encodeURIComponent(w.id)}/files/${i}` })),
      children: children ? this.store.listWorks({ parent: w.id, limit: 50 }).reverse().map((c) => this.view(c, { children: false })) : undefined,
      // it failed with its task still known: it can be taken up again (POST /v1/tasks/<id>/resume)
      canResume: w.status === 'failed' && this.hub?.tasks?.get(w.taskId)?.status === 'failed',
      // (who can take it from here, as buttons that send it; what they suggest you ask next is `follow`, words)
      next: w.status === 'done' ? this.host.nextFor(w.kind) : [],
    };
  }

  /** Whose work it is: { name, icon }. */
  #who(w) {
    const [sort, id] = String(w.plugin).split(':');
    if (id) { const x = this.others.get(sort)?.who?.(id); return { name: x?.name || id, icon: x?.icon || '🧑' }; }
    const persona = this.host.persona(w.plugin, w.persona || '') || this.host.persona(w.plugin);
    return { name: persona?.look?.name || w.plugin, icon: this.host.found.get(w.plugin)?.manifest?.icon || '🧩' };
  }

  get(id) { return this.view(this.store.getWork(id)); }

  /** What a screen needs when it opens: the ones that are not over and the ones that ended and you have not seen. */
  current() { return [...this.open(), ...this.#news().map((w) => this.view(w))]; }

  /** The ones that are not over, newest first. */
  open() { return OPEN_STATES.flatMap((status) => this.list({ status, limit: 50 })).sort((a, b) => b.createdAt - a.createdAt); }

  /** A plugin's works (or a work's children), newest first. */
  list({ plugin = null, persona, parent = null, sourceKnowledge = null, status = null, limit = 20 } = {}) { return this.store.listWorks({ plugin, persona, parent, sourceKnowledge, status, limit }).map((w) => this.view(w)); }

  /** Updates a work's title (and optional note stored in data.note). Only title and note can be changed by the user. */
  rename(id, { title = '', note = '' } = {}) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    const patch = {};
    if (String(title).trim()) patch.title = clip(String(title).trim(), 200);
    if (note !== undefined) patch.data = { ...(w.data || {}), note: String(note).slice(0, 2000) };
    if (!Object.keys(patch).length) return { ok: true, work: this.view(w) };
    const next = this.store.updateWork(id, patch);
    this.emit('change', next);
    return { ok: true, work: this.view(next) };
  }

  /** A work and what was made from it go (their files stay where the agent left them). */
  remove(id) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    const turn = this.turns.get(id);
    this.turns.delete(id);
    turn?.stop();
    this.store.deleteWork(id);
    this.emit('change', { ...w, removed: true });
    return { ok: true };
  }

  /** One of a work's files, for the browser: { file, type } (only an image, only if it is still there), or null. */
  file(id, n, kinds = IMAGE_FILE) {
    const w = this.store.getWork(id);
    const f = w?.files?.[Number(n)];
    if (!f || !kinds.test(f) || !fs.statSync(f, { throwIfNoEntry: false })?.isFile()) return null;
    return { file: f, type: MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream' };
  }
}
