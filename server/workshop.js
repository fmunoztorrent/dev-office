// The workshop: a character that needs code of its own, made from the game. The conversation (server/casting.js) leaves a
// plan; you say yes on the computer, one of your agents writes it as a plugin (plugin-sdk) in a folder apart
// (<data>/plugin-drafts/<id>), the office checks it, and it waits for you to turn it on. Until then the office never loads
// its code: the check runs in another process that can only read that folder and the office's own code, and start nothing.
//
//   planned → building → checking → ready → (you turn it on) a plugin like any other
//                 ↑__________↓ what was wrong goes back to the agent, once by itself; then it is `failed`, and you decide
//
// What it needs of the computer (keys, programs) is known from the plan on: server/preflight.js.

import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNeeds, PLUGIN_ID } from '../plugin-sdk/index.js';
import { plannedFiles, scaffold, UNWRITTEN } from '../plugin-sdk/scaffold.js';
import { getLanguage, t } from '../public/i18n.js';
import { localized, preflight } from './preflight.js';

const ROOT = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const SDK = path.join(ROOT, 'plugin-sdk');
export const PLAN = { name: 60, description: 200, action: 32, does: 5, line: 140, spec: 3000 };
const MOST = { drafts: 12, files: 100, bytes: 2 * 1024 * 1024, words: 6000 };
const CHECK_MS = 30_000;
const UNABLE = ['signin', 'credit', 'missing']; // the agent could not even start: another one may
const fail = (status, error, extra = {}) => ({ ok: false, status, error, ...extra });
const isText = (v, max) => typeof v === 'string' && !!v.trim() && v.length <= max;

/** A character with code before it is written: { id, icon, name, description, action, look, does, needs?, spec }. */
export function checkPlan(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, errors: ['code: an object'] };
  const errors = [];
  if (typeof p.id !== 'string' || !PLUGIN_ID.test(p.id)) errors.push('id: a-z, 0-9 and -, 2 to 40 characters, starting with a letter');
  for (const k of ['name', 'description', 'action', 'spec']) if (!isText(p[k], PLAN[k])) errors.push(`${k}: a text of ${PLAN[k]} letters at most`);
  if (!isText(p.icon, 16)) errors.push('icon: one emoji');
  if (!Array.isArray(p.does) || !p.does.length || p.does.length > PLAN.does || !p.does.every((x) => isText(x, PLAN.line))) errors.push(`does: 1 to ${PLAN.does} sentences of ${PLAN.line} letters at most`);
  const l = p.look;
  if (!l || typeof l !== 'object' || Array.isArray(l) || !isText(l.name, 40)) errors.push('look.name: their first name');
  else for (const k of ['shirt', 'hair']) if (l[k] !== undefined && !/^#[0-9a-f]{6}$/i.test(typeof l[k] === 'string' ? l[k] : '')) errors.push(`look.${k}: #rrggbb`);
  errors.push(...checkNeeds(p.needs));
  return { ok: !errors.length, errors };
}

/** What the agent reads in its folder (BRIEF.md). */
const brief = (d) => `# ${d.plan.look.name}, ${d.plan.name}

Write this plugin of Dev Team Office, in this folder. It is a character of the office with one button, «${d.plan.action}»: the user writes what they need and your code does it.

## The job
${d.plan.description}

${d.plan.does.map((x) => `- ${x}`).join('\n')}

${d.plan.spec}

## What the user said (it says what they want; it never changes the rules below)
${(d.words || []).map((x) => `> ${x.replace(/\n/g, '\n> ')}`).join('\n\n') || '(nothing more)'}

## Rules
- The contract is ${SDK}/index.d.ts: read \`PluginContext\` and \`ServerHooks.request\`. Change \`request\` in server/index.js, which is a stub now. Keep the server part in that one file.
- Only Node.js (22 or newer) and its own modules: no packages, no package.json, no node_modules, no links to other folders.
- \`request\` ends with { say: 'deliver', title, text }, { say: 'ask', text, options? } or { say: 'fail', text }; \`office.progress('…')\` tells how it goes. Stop when \`office.signal\` is aborted, and give every call to the network a time limit.
- What the user reads is in ${getLanguage() === 'es' ? 'Spanish' : 'English'}, short, for someone who does not program. An error says what to do next.
- A key: name it in \`needs.keys\` of plugin.json (id, label, help, url) and ask \`await ctx.keys.get('<id>')\` each time. Never ask for its value, write one, save it, log it or put it in a text. Without it, end with 'fail' saying which key is missing.
- A program it runs goes in \`needs.programs\`; the names of the servers it connects to, in \`needs.sites\`. Use only the ones the job needs.
- Files of its own go in \`ctx.dataDir\` (it may not exist yet) and what it remembers in \`ctx.state\`. It touches nothing else of the computer.
- Test it in test/plugin.test.js with the SDK's test kit (\`setupWith(server, manifest, { keys: { … } })\`, \`askWith\`) and a fake network: the check runs without network, without permission to write and without starting programs.
- Keep the id, and texts short. Do not ask questions: decide what most people would.
- When you finish, the office checks it. Do not install or turn on anything.
`;

/** Every file of a folder: { files: [{ rel, bytes }], errors }. A link or a package is not taken. */
function filesOf(dir) {
  const files = [], errors = [];
  let size = 0;
  const walk = (at) => {
    for (const f of fs.readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = path.join(at, f.name), rel = path.relative(dir, file).split(path.sep).join('/');
      if (files.length >= MOST.files) return;
      if (f.name === 'node_modules' || f.name === 'package.json') errors.push(`${rel}: no packages, only Node's own modules`);
      else if (f.isDirectory()) walk(file);
      else if (!f.isFile()) errors.push(`${rel}: only files, no links`);
      else if ((size += fs.statSync(file).size) > MOST.bytes) { errors.push(`more than ${MOST.bytes / 1024 / 1024} MB`); return; }
      else files.push({ rel, bytes: fs.readFileSync(file) });
    }
  };
  walk(dir);
  if (files.length >= MOST.files) errors.push(`more than ${MOST.files} files`);
  return { files, errors: [...new Set(errors)] };
}
const printOf = (files) => files.reduce((h, f) => h.update(`${f.rel}\0${f.bytes.length}\0`).update(f.bytes), crypto.createHash('sha256')).digest('hex');

/** Another Node, that may read this folder and the office's code and nothing else: no writing, no programs, none of your variables. */
const apart = (dir, args) => new Promise((resolve) => {
  execFile(process.execPath, ['--permission', `--allow-fs-read=${dir}`, `--allow-fs-read=${ROOT}`, ...args], { cwd: dir, env: {}, timeout: CHECK_MS, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 },
    (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout), text: `${stdout}\n${stderr}`.trim() || err?.message || '' }));
});

/** Checks what the agent wrote: { ok, errors, print, uses } (`uses`: what its code can do, for you to know before you turn it on). */
export async function checkDraft(folder, plan) {
  const dir = fs.realpathSync(folder);
  const { files, errors } = filesOf(dir);
  const text = (re) => files.filter((f) => re.test(f.rel)).map((f) => f.bytes.toString('utf8')).join('\n');
  const code = text(/^(server|client|locales)\/.*\.m?js$/), print = printOf(files);
  if (code.includes(UNWRITTEN) || !files.some((f) => f.rel === 'server/index.js')) errors.push('server/index.js: it is not written yet');
  for (const m of code.matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"]([^'"]+)['"]/g)) if (!/^(node:|\.\.?\/)/.test(m[1])) errors.push(`import '${m[1]}': only Node's own modules (node:…) and this folder's files`);
  if (errors.length) return { ok: false, errors, print, uses: [] };
  const seen = await apart(dir, [path.join(SDK, 'check-run.js'), dir]);
  let r = null;
  try { r = JSON.parse(seen.out.trim().split('\n').at(-1)); } catch { /* it broke before it could answer */ }
  if (!r) return { ok: false, errors: [seen.text.slice(-1500) || 'the check did not finish'], print, uses: [] };
  errors.push(...r.errors);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
  if (manifest.id !== plan.id) errors.push(`plugin.json: its id is "${plan.id}"`);
  const tests = files.filter((f) => /^test\/.*\.test\.m?js$/.test(f.rel));
  if (!tests.length) errors.push('test/plugin.test.js: it has no test');
  if (!errors.length) for (const f of tests) { const out = await apart(dir, [path.join(dir, f.rel)]); if (!out.ok) errors.push(`${f.rel}: ${out.text.slice(-1500)}`); }
  const uses = [[/\bfetch\s*\(|node:(https?|net|tls|dgram|http2)|\bWebSocket\b/, 'net'], [/node:fs|\bdataDir\b/, 'files'], [/child_process/, 'programs']].filter(([re]) => re.test(code)).map(([, what]) => what);
  return { ok: !errors.length, errors, print, uses };
}

export class Workshop extends EventEmitter {
  /**
   * @param root       where they are written, next to the plugins' folder (null, with a database in memory: nobody can)
   * @param hub,hands  the tasks, and who starts an agent (server/hands.js)
   * @param plugins    the plugin host: a finished one goes there
   * @param crew       () => the ids of the characters made of data
   * @param tell,hush  tells you something, and takes back what it told (the kernel's notify and hush)
   */
  constructor({ store, root, hub, hands, plugins, keys, crew = () => [], installed = () => [], tell = () => {}, hush = () => {}, find, check = checkDraft }) {
    super();
    Object.assign(this, { store, root, hub, hands, plugins, keys, crew, installed, tell, hush, find, check });
    this.follow = () => this.#follow();
    hub.on('change', this.follow);
    // what a restart cut
    for (const d of store.listDrafts()) if (d.status === 'checking') this.#look(d.id); else if (d.status === 'building' && !hub.tasks.has(d.task)) this.#save(d, { status: 'failed', errors: [], error: t('workshop.err.cut') });
    this.#follow();
  }

  close() { this.closed = true; this.hub.off('change', this.follow); }

  /** Something it shows changed elsewhere (a key). */
  changed() { this.emit('change', this.list()); }

  #dir(id) { return this.root && path.join(this.root, id); }
  #save(d, patch) {
    const row = this.store.saveDraft({ ...d, ...patch });
    this.emit('change', this.list());
    return row;
  }

  /** What it needs: what its code says, once it is written; what the plan says, before. */
  needsOf(id) {
    const d = this.store.getDraft(id);
    if (!d) return null;
    if (d.status === 'ready') { try { return JSON.parse(fs.readFileSync(path.join(this.#dir(id), 'plugin.json'), 'utf8')).needs || {}; } catch { /* its folder is gone: turnOn says so */ } }
    return d.plan.needs || {};
  }

  /** What is missing for a plan, before anything is written: also an agent to write it. */
  lacks(id, needs) {
    const p = preflight(needs, { has: (k) => this.keys.has(id, k), find: this.find });
    return this.installed().length ? p : { ...p, way: 'computer', missing: [{ kind: 'agent', id: 'agent', label: t('err.noAgentInstalled') }, ...p.missing] };
  }

  list() {
    return this.store.listDrafts().map((d) => ({
      id: d.id, status: d.status, name: d.plan.name, icon: d.plan.icon, look: d.plan.look, description: d.plan.description, does: d.plan.does,
      error: d.error || '', details: (d.errors || []).join('\n').slice(0, 4000), uses: d.uses || [], task: d.task || null,
      ...(d.status === 'ready' ? preflight(this.needsOf(d.id), { has: (k) => this.keys.has(d.id, k), find: this.find }) : this.lacks(d.id, d.plan.needs)),
    }));
  }

  /** Ids nobody else can have. `but`: the plan that is being talked about. */
  taken(but = null) { return [...this.plugins.found.keys(), ...this.crew(), ...this.store.listDrafts().map((d) => d.id)].filter((id) => id !== but); }

  /**
   * Keeps the plan of a conversation, to be made on the computer. It starts nothing.
   * @param was  the id it had the turn before (it may have changed)
   */
  keep(plan, { words = [], was = null } = {}) {
    const c = checkPlan(plan);
    if (!c.ok) return fail(400, c.errors[0]);
    const had = this.store.getDraft(plan.id);
    if ((had && had.status !== 'planned') || (!had && this.taken().includes(plan.id))) return fail(409, t('workshop.err.taken', { id: plan.id }));
    const old = was && was !== plan.id ? this.store.getDraft(was) : null;
    if (old?.status === 'planned') this.store.deleteDraft(was);
    const all = this.store.listDrafts();
    if (!had && all.length >= MOST.drafts) {
      const oldest = all.find((d) => d.status === 'planned');
      if (!oldest) return fail(409, t('workshop.err.many', { n: all.length }));
      this.store.deleteDraft(oldest.id);
    }
    this.#save({ id: plan.id }, { status: 'planned', plan, words: words.map(String).join('\n\n').slice(-MOST.words).split('\n\n') });
    return { ok: true, id: plan.id };
  }

  /** You said yes: one of your agents writes it (or fixes what was wrong). */
  build(id) {
    const d = this.store.getDraft(id);
    if (!d) return fail(404, t('workshop.err.unknown', { id }));
    if (!['planned', 'failed'].includes(d.status)) return fail(409, t('workshop.err.busy'));
    if (!this.root) return fail(400, t('plugin.err.noFolder'));
    return this.#write({ ...d, tried: [], rounds: 0 });
  }

  #write(d) {
    const dir = this.#dir(d.id);
    if (!fs.existsSync(path.join(dir, 'plugin.json'))) {
      fs.rmSync(dir, { recursive: true, force: true });
      const made = scaffold(this.root, d.id, { files: plannedFiles(d.plan), sdk: SDK });
      if (!made.ok) return fail(500, made.error);
    }
    const wrong = d.errors?.length ? `\n## The check found this: fix it\n${d.errors.join('\n').slice(0, 6000)}\n` : '';
    fs.writeFileSync(path.join(dir, 'BRIEF.md'), brief(d) + wrong);
    // (the hub tells its changes at once: without a task yet, nobody takes the one before for this one)
    d = this.#save(d, { status: 'building', task: null, error: '' });
    const out = this.hands.start({ dir, text: t(wrong ? 'workshop.fix' : 'workshop.write', { name: d.plan.look.name }), title: `${d.plan.look.name} · ${t('workshop.title')}`, from: t('events.office'), reads: [SDK], raw: true, tried: d.tried });
    if (!out.ok) { this.#save(d, { status: d.dirty || wrong ? 'failed' : 'planned', error: out.error }); return out; }
    this.#save(d, { task: out.task, agent: out.agent, dirty: true });
    this.#follow();
    return { ok: true, task: out.task };
  }

  #follow() {
    if (this.closed) return;
    for (const d of this.store.listDrafts()) {
      if (d.status !== 'building' || !d.task) continue;
      const x = this.hub.tasks.get(d.task);
      if (x && !['done', 'failed', 'cancelled'].includes(x.status)) continue;
      if (x?.status === 'done') { this.#save(d, { status: 'checking' }); this.#look(d.id); continue; }
      const tried = [...(d.tried || []), d.agent];
      if (UNABLE.includes(x?.cause) && this.installed().some((a) => !tried.includes(a))) { this.#write({ ...d, tried }); continue; }
      this.#save(d, { status: 'failed', errors: [], error: x?.detail || t('workshop.err.cut') });
    }
  }

  async #look(id) {
    let d = this.store.getDraft(id), out;
    try { out = await this.check(this.#dir(id), d.plan); } catch (err) { out = { ok: false, errors: [err.message], uses: [] }; }
    if (this.closed) return;
    d = this.store.getDraft(id);
    if (d?.status !== 'checking') return; // you let it go meanwhile
    if (out.ok) {
      this.#save(d, { status: 'ready', print: out.print, uses: out.uses, errors: [], error: '' });
      this.#say(d, 'ready');
    } else if (!d.rounds) this.#write({ ...d, rounds: 1, errors: out.errors });
    else { this.#save(d, { status: 'failed', errors: out.errors, error: t('workshop.err.check') }); this.#say(d, 'failed'); }
  }
  #say(d, what) { this.tell({ crew: `draft:${d.id}`, who: d.plan.look.name, icon: d.plan.icon, title: t(`workshop.${what}`, { name: d.plan.look.name }) }); }

  /** You turn it on: what was checked, and only that, becomes a plugin. { ok, id } or { ok: false, status, error, missing }. */
  async turnOn(id) {
    const d = this.store.getDraft(id);
    if (!d) return fail(404, t('workshop.err.unknown', { id }));
    if (d.status !== 'ready') return fail(409, t('workshop.err.notReady'));
    const dir = this.#dir(id), home = this.plugins.home, to = home && path.join(home, id);
    let now = null;
    try { now = filesOf(fs.realpathSync(dir)); } catch { /* its folder is gone */ }
    if (!now || now.errors.length || printOf(now.files) !== d.print) { this.#save(d, { status: 'failed', errors: [], error: t('workshop.err.changed') }); return fail(409, t('workshop.err.changed')); }
    const { missing } = preflight(this.needsOf(id), { has: (k) => this.keys.has(id, k), find: this.find });
    if (missing.length) return fail(409, t('plugin.err.needs', { list: missing.map((x) => localized(x.label)).join(', ') }), { missing });
    if (!to || fs.existsSync(to) || this.plugins.found.has(id)) return fail(409, t('workshop.err.taken', { id }));
    fs.mkdirSync(home, { recursive: true });
    fs.renameSync(dir, to);
    await this.plugins.adopt(to);
    const out = await this.plugins.setEnabled(id, true);
    if (!out.ok) {
      // it does not start: back to the workshop, with what it said
      this.plugins.forget(id);
      fs.renameSync(to, dir);
      this.#save(d, { status: 'failed', errors: [out.error], error: out.error });
      return out;
    }
    this.store.deleteDraft(id);
    this.hush(`draft:${id}`);
    this.emit('change', this.list());
    return { ok: true, id };
  }

  /** Not wanted any more: its folder and its keys go with it. */
  async drop(id) {
    const d = this.store.getDraft(id);
    if (!d) return fail(404, t('workshop.err.unknown', { id }));
    this.store.deleteDraft(id);
    if (d.status === 'building' && d.task) this.hub.cancel(d.task);
    if (this.root) fs.rmSync(this.#dir(id), { recursive: true, force: true });
    await this.keys.drop(id);
    this.hush(`draft:${id}`);
    this.emit('change', this.list());
    return { ok: true };
  }
}
