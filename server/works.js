// The plugins' work, and how it passes from one persona to the next. Each brief to a plugin's persona is a work:
// it goes to the agent that does her work (PluginHost.workerOf) and comes back as what that agent delivered —
// its text, its files and its data — with the MCP tool deliver_work (or, if it never calls it, what its run
// printed). A work can be made from another one (`parent`) or from an archive entry (`source`): the YouTube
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
import { t } from '../public/i18n.js';
import { insideDir } from './paths.js';

export const IMAGE_FILE = /\.(png|jpe?g|webp|gif)$/i;
export const WORK_KIND = /^[a-z][a-z0-9-]{1,30}$/;
const MAX_TEXT = 20_000;     // what a work keeps of what it delivered
const BRIEF_MAX = 3800;      // a task's text is up to 4000 (server/tasks.js): what of its source fits goes in it
const SOURCE_MIN = 600;      // …and at least this much of it (the rest: get_work or get_knowledge)
const MAX_FILES = 12;
const MAX_DATA = 50_000;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const clip = (s, n) => String(s ?? '').slice(0, n);
const fail = (status, error) => ({ ok: false, status, error });

/** The paths in a text that look like files (absolute, or ~/…): what a run that never delivered may have made. */
export function pathsIn(text) {
  return [...new Set([...String(text ?? '').matchAll(/(?:^|[\s(`"'«])((?:~|\/)[^\s`"'»)]+\.[A-Za-z0-9]{2,5})/g)].map((m) => m[1].replace(/[.,;:]+$/, '')))];
}

export class Works extends EventEmitter {
  /**
   * @param store  the database (its `works` table, the agents, the archive's entries)
   * @param host   the plugin host (server/plugins.js): the plugins that are on, their actions and who does their work
   * @param hub    the tasks (server/tasks.js): how each work's brief is going (null: only deliveries count)
   */
  constructor({ store, host, hub = null }) {
    super();
    Object.assign(this, { store, host, hub });
    // a task the hub no longer keeps (it is of long ago): a work still going only waits for its delivery
    for (const w of store.listWorks({ status: 'working', limit: 500 })) if (w.taskId && !hub?.tasks?.has(w.taskId)) store.updateWork(w.id, { taskId: null });
    this.follow = () => this.#follow();
    hub?.on('change', this.follow);
    this.#follow(); // what a restart cut while the office was closed
  }

  close() { this.hub?.off('change', this.follow); }

  // ---------------------------------------------------------------- a brief that is a work

  /**
   * A brief to a plugin's persona, kept as a work: one of her actions (`action`, plugin.json) or one of the plugin's
   * own (`kind` and `brief`: the whole text, for what the plugin asks itself: its channels, a publication), made
   * from another work (`from: { work }`) or an archive entry (`from: { knowledge }`), with what you wrote (`text`)
   * and how many (`count`, for an action that takes one). It goes to the agent that does her work.
   * { ok, work, task, agent, office } or { ok: false, status, error }.
   */
  create({ plugin, persona = '', action = '', text = '', from = null, count = null, office = null, by, kind = null, title = null, brief = null, parent = null, data = null } = {}) {
    const host = this.host;
    if (!host.live.has(plugin)) return fail(host.found.has(plugin) ? 409 : 404, t(host.found.has(plugin) ? 'plugin.err.off' : 'plugin.err.unknown', { id: plugin }));
    persona = String(persona || '');
    if (persona && !host.persona(plugin, persona)) return fail(404, t('plugin.err.personaUnknown', { slug: persona }));
    const act = action ? host.actions(plugin).find((a) => a.id === action) : null;
    if (action && !act) return fail(400, t('plugin.err.action', { action }));
    if (!act && !(kind && WORK_KIND.test(kind) && String(brief ?? '').trim())) return fail(400, t('plugin.err.empty'));

    // what it is made from: a work (its kind must be one the action takes) or an archive entry
    let src = null;
    if (from?.work) {
      const w = this.store.getWork(from.work);
      if (!w) return fail(404, t('works.err.unknown', { id: from.work }));
      if (w.status !== 'done') return fail(409, t('works.err.notDone', { title: w.title }));
      src = { kind: w.kind, title: w.title, id: w.id, who: host.persona(w.plugin, w.persona || '')?.look?.name || w.plugin, text: w.text, files: w.files, work: w };
    } else if (from?.knowledge) {
      const e = this.store.getKnowledge(from.knowledge);
      if (!e) return fail(404, t('err.unknownKnowledge'));
      src = { kind: e.kind, title: e.title, id: e.id, who: t('works.archive'), text: [e.config?.excerpt, e.body].filter(Boolean).join('\n\n'), files: [], knowledge: e };
    }
    if (act && src && !act.takes.includes(src.kind)) return fail(400, t('works.err.takes', { action: act.label, kind: src.kind }));

    const words = clip(String(text ?? '').trim(), 8000);
    if (act && !words && !src && !act.prompt) return fail(400, t('plugin.err.empty'));
    if (act && !words && !src && /\s$/.test(act.prompt)) return fail(400, t('plugin.err.empty')); // "…a post about " needs its subject

    const worker = host.workerOf(plugin, office, persona);
    if (worker.error) return fail(worker.status || 400, worker.error);
    if (!worker.agent) return fail(409, t('works.err.noWorker', { name: host.persona(plugin, persona)?.look?.name || plugin }));
    if (!host.services.registry?.run) return fail(503, t('plugin.err.noAgent', { office: worker.office?.name || '' }));

    const id = `w-${randomUUID().slice(0, 8)}`;
    const n = act?.count && Number(count) ? Math.max(1, Math.min(act.count.max, Math.round(Number(count)))) : 0;
    const subject = words || (src ? `«${src.title}»` : '');
    const head = act ? (act.prompt ? `${act.prompt}${/\s$/.test(act.prompt) ? '' : '\n\n'}${subject}` : subject) : String(brief).trim();
    // where her tools file is, whole (a skill's "tools/…" could be read as its own folder); another persona's is her
    // own file (her agent's MCP server may have another name)
    const toolsAt = path.join(worker.agent.path, 'tools', `${plugin}${persona ? `.${persona}` : ''}.md`);
    const tool = fs.existsSync(toolsAt) ? t(persona ? 'works.brief.tool' : 'works.brief.toolOwn', { file: toolsAt, own: `tools/${plugin}.md` }) : '';
    const rest = [head, n ? act.count.prompt.replace(/\{n\}/g, String(n)) : '', tool, t('works.brief.deliver', { id })].filter(Boolean);
    const room = BRIEF_MAX - rest.join('\n\n').length - 2;
    if (room < (src ? SOURCE_MIN : 0)) return fail(400, t('err.taskTooLong', { n: BRIEF_MAX }));
    const lines = [...rest.slice(0, -1), src ? this.#sourceBlock(src, room) : '', rest.at(-1)].filter(Boolean);
    const name = host.persona(plugin, persona)?.look?.name || '';
    const label = title || `${act?.label || t(`works.kind.${kind}`)}${src ? ` · ${src.title}` : words ? ` · ${words}` : ''}`;
    const work = this.store.createWork({
      id, plugin, persona: persona || null, action: act?.id || null, kind: act?.makes || kind || 'work', title: clip(label.replace(/\s+/g, ' ').trim(), 200),
      status: 'working', office: worker.office?.id || null, agent: worker.agent.id, parent: src?.work ? src.work.id : parent || null,
      source: src?.knowledge ? { knowledge: src.knowledge.id } : null, data,
    });
    const out = host.services.registry.run({ target: worker.agent.id, entry: 'prompt', text: lines.join('\n\n'), title: `${name ? `${name} · ` : ''}${work.title}`.slice(0, 300), from: by || t('events.you'), background: true });
    if (!out.ok) { this.store.deleteWork(id); return fail(400, out.error); }
    const saved = this.store.updateWork(id, { taskId: out.task?.id || null });
    this.emit('change', saved);
    return { ok: true, work: this.view(saved), task: out.task || null, agent: worker.agent.id, office: worker.office?.id || null };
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
   * its folder: the browser shows them) and its data (for the plugin: the channels, what was published…).
   * { ok, work } or { ok: false, status, error }.
   */
  deliver(id, { text = '', title = '', files = [], data = null } = {}) {
    const w = this.store.getWork(id);
    if (!w) return fail(404, t('works.err.unknown', { id }));
    const agent = this.store.listAgents().find((a) => a.id === w.agent);
    const list = (Array.isArray(files) ? files : [files]).filter((f) => typeof f === 'string' && f.trim()).slice(0, MAX_FILES)
      .map((f) => path.resolve(f.trim().replace(/^~(?=$|\/)/, os.homedir())));
    for (const f of list) {
      if (!fs.statSync(f, { throwIfNoEntry: false })?.isFile()) return fail(400, t('works.err.noFile', { file: f }));
      if (agent && !insideDir(path.dirname(f), agent.path)) return fail(400, t('works.err.outside', { file: f, dir: agent.path }));
    }
    let keep = null;
    if (data !== null && data !== undefined) {
      if (typeof data !== 'object' || Array.isArray(data)) return fail(400, t('works.err.data'));
      if (JSON.stringify(data).length > MAX_DATA) return fail(400, t('works.err.data'));
      keep = data;
    }
    const body = clip(String(text ?? '').trim(), MAX_TEXT);
    if (!body && !list.length && !keep) return fail(400, t('works.err.empty'));
    const next = this.store.updateWork(id, { status: 'done', text: body, files: list, data: keep ? { ...(w.data || {}), ...keep } : w.data, error: '', ...(String(title).trim() ? { title: clip(String(title).trim(), 200) } : {}) });
    this.emit('change', next);
    return { ok: true, work: this.view(next) };
  }

  /** A work's task ended without a delivery: what its run printed is its result; a failed one, its error. */
  #follow() {
    const tasks = this.hub?.tasks;
    if (!tasks) return;
    // a task that failed and was taken up again: its work goes on
    for (const task of tasks.values()) {
      if (!(task.tries > 1) || !['queued', 'sent', 'running'].includes(task.status)) continue;
      for (const w of this.store.listWorks({ status: 'failed', limit: 200 })) if (w.taskId === task.id) this.emit('change', this.store.updateWork(w.id, { status: 'working', error: '' }));
    }
    for (const w of this.store.listWorks({ status: 'working', limit: 200 })) {
      const task = w.taskId && tasks.get(w.taskId);
      if (!task || !['done', 'failed', 'cancelled'].includes(task.status)) continue;
      let next;
      if (task.status === 'done') {
        const text = (task.output || []).join('\n').trim();
        const agent = this.store.listAgents().find((a) => a.id === w.agent);
        const files = pathsIn(text).map((f) => path.resolve(f.replace(/^~(?=$|\/)/, os.homedir())))
          .filter((f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile() && (!agent || insideDir(path.dirname(f), agent.path))).slice(0, MAX_FILES);
        next = this.store.updateWork(w.id, { status: 'done', text: clip(text, MAX_TEXT) || t('works.noDelivery'), files });
      } else next = this.store.updateWork(w.id, { status: 'failed', error: clip(task.detail || task.status, 500) });
      this.emit('change', next);
    }
  }

  // ---------------------------------------------------------------- what you see of them

  /** A work as the clients see it: its files with their address, its children and who can go on from it. */
  view(w, { children = true } = {}) {
    if (!w) return null;
    const persona = this.host.persona(w.plugin, w.persona || '') || this.host.persona(w.plugin);
    return {
      ...w,
      who: persona?.look?.name || w.plugin, icon: this.host.found.get(w.plugin)?.manifest?.icon || '🧩',
      files: w.files.map((f, i) => ({ path: f, name: path.basename(f), image: IMAGE_FILE.test(f), url: `/v1/works/${encodeURIComponent(w.id)}/files/${i}` })),
      children: children ? this.store.listWorks({ parent: w.id, limit: 50 }).reverse().map((c) => this.view(c, { children: false })) : undefined,
      // it failed with its task still known: it can be taken up again (POST /v1/tasks/<id>/resume)
      canResume: w.status === 'failed' && this.hub?.tasks?.get(w.taskId)?.status === 'failed',
      next: w.status === 'done' ? this.host.nextFor(w.kind) : [],
    };
  }

  get(id) { return this.view(this.store.getWork(id)); }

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
    this.store.deleteWork(id);
    this.emit('change', { ...w, removed: true });
    return { ok: true };
  }

  /** One of a work's files, for the browser: { file, type } (only an image, only if it is still there), or null. */
  file(id, n) {
    const w = this.store.getWork(id);
    const f = w?.files?.[Number(n)];
    if (!f || !IMAGE_FILE.test(f) || !fs.statSync(f, { throwIfNoEntry: false })?.isFile()) return null;
    return { file: f, type: MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream' };
  }
}
