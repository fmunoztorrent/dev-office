#!/usr/bin/env node
// Claude Code hook → Dev Team Office. Claude Code is the BACKEND: everything runs here; the
// office only sends requests and draws what happens.
//
// Configuration: see integrations/claude-code/settings.example.json (every event calls this
// file with `node`). It receives the hook's JSON on stdin.
//
// - Forwards every event to the office.
// - SessionStart / UserPromptSubmit: announces the project and its pipelines (.devteam/). On SessionStart
//   it also gives the session's commands the office's Playwright reporter ($PW_TEST_REPORTER, through
//   CLAUDE_ENV_FILE): its end-to-end tests show live in the office.
// - Stop: if a pipeline is running in this session, the stage that just finished is closed
//   (its summary is the transcript's last reply), its gate runs and the next one is decided.
//   If it has to continue, it prints {"decision":"block","reason":"<stage prompt>"}
//   and Claude continues in the same session. A stage that asks for a model different from the
//   session's runs as `claude -p --model …` (hooks cannot change the session's model) and its result
//   goes back to the pipeline. It also delivers tasks and pipelines the office has queued; a task
//   that is a command of your harness (Errementari's /task…) arrives expanded.
//
// - A second entry of SessionStart and Stop (DEV_TEAM_OFFICE_WAIT=1, `asyncRewake`) waits in the background while the
//   session is free: what you send it from the office wakes it (waitForWork).
//
// - PermissionRequest: what Claude asks you goes to the office too, and this waits for your answer while the dialog
//   stays on your screen (askTheOffice): whoever answers first decides. Without your answer it says nothing.
//
// It never breaks Claude: on any error it prints nothing and exits with 0. stdout only carries the
// Stop and PermissionRequest decisions (in UserPromptSubmit/SessionStart text on stdout would become context).

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SOCK = process.env.DEV_TEAM_OFFICE_SOCKET || path.join(os.homedir(), '.dev-team-office', 'office.sock');
const URL_BASE = process.env.DEV_TEAM_OFFICE_URL || 'http://127.0.0.1:4317';
const RUNS = path.join(os.homedir(), '.dev-team-office', 'claude-runs');
// This session's office (team), if the office opened it, and its herdr pane: so the office
// knows which team it belongs to and which pane holds it.
const WHERE = {
  ...(process.env.DEV_TEAM_OFFICE_OFFICE ? { devteam_office: process.env.DEV_TEAM_OFFICE_OFFICE } : {}),
  ...(process.env.HERDR_PANE_ID ? { herdr_pane: process.env.HERDR_PANE_ID } : {}),
};
const OFFICE_OF = { ...(WHERE.devteam_office ? { office: WHERE.devteam_office } : {}), ...(WHERE.herdr_pane ? { pane: WHERE.herdr_pane } : {}) };

async function loadLib() {
  const candidates = [process.env.DEV_TEAM_OFFICE_LIB, path.join(here, '..', 'common', 'devteam.mjs'), path.join(os.homedir(), '.dev-team-office', 'lib', 'devteam.mjs')];
  for (const c of candidates) if (c && fs.existsSync(c)) return import(pathToFileURL(c).href);
  return null;
}

// Events are sent without waiting but in order (they tell a story: phase → tools → end);
// before exiting it waits for all of them to arrive.
let chain = Promise.resolve();

/** POST to the office: through the Unix socket if it exists (only your user), otherwise over HTTP. */
function post(route, body, timeoutMs = 2000) {
  return (chain = chain.then(() => postNow(route, body, timeoutMs)));
}

function postNow(route, body, timeoutMs) {
  const data = JSON.stringify(body);
  if (fs.existsSync(SOCK)) {
    return new Promise((resolve) => {
      const req = http.request({ socketPath: SOCK, path: route, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }, timeout: timeoutMs }, (res) => {
        let out = '';
        res.on('data', (d) => { out += d; });
        res.on('end', () => { try { resolve(JSON.parse(out || '{}')); } catch { resolve(null); } });
      });
      req.on('error', () => resolve(null));
      req.on('timeout', () => { req.destroy(); resolve(null); });
      req.end(data);
    });
  }
  return fetch(`${URL_BASE}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: data, signal: AbortSignal.timeout(timeoutMs) })
    .then((r) => r.json()).catch(() => null);
}

const readStdin = () => new Promise((resolve) => {
  let s = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => { s += d; });
  process.stdin.on('end', () => resolve(s));
});

// Installed twice (as a plugin and with `dev-team-office setup` in ~/.claude/settings.json), the
// plugin's hook stays quiet: each event arrives only once.
function duplicatedByPlugin() {
  if (!process.argv.includes('--plugin')) return false;
  try {
    const settings = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'settings.json'), 'utf8'));
    return JSON.stringify(settings.hooks || {}).includes('dev-team-office');
  } catch { return false; }
}

// How full the session's context is: the transcript's last assistant message says what it read
// (input + cache) and wrote; the window is 1M if the model says so or it is already past 200k.
// After a compaction (its boundary comes after the last answer) it is not known until the next answer.
// It reads only the end of the file (the last MB), and never fails.
const CONTEXT_EVENTS = new Set(['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'Stop', 'PreCompact']);
function contextOf(file) {
  if (!file) return null;
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, 1 << 20);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].includes('"compact_boundary"')) return null;
      if (!lines[i].includes('"usage"')) continue;
      let e;
      try { e = JSON.parse(lines[i]); } catch { continue; }
      const u = e.message?.usage;
      if (e.type !== 'assistant' || !u || e.isSidechain) continue;
      const used = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.output_tokens || 0);
      if (!used) continue;
      const max = /\[1m\]/i.test(String(e.message.model || '')) || used > 200_000 ? 1_000_000 : 200_000;
      return { used, max, ...(e.message.model ? { model: String(e.message.model).slice(0, 120) } : {}) };
    }
  } catch { /* no transcript: no bar */ } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* closed */ }
  }
  return null;
}

/**
 * The wait of a free session (its own hook entry, with `asyncRewake`: it runs in the background and wakes Claude with
 * code 2): what you send from the office arrives while nobody is typing. It ends when the session works again (the
 * office says so), when Claude is gone, or after its time. Never in a `claude -p`, nor in what the office launched.
 */
async function waitForWork() {
  const input = JSON.parse((await readStdin()) || '{}');
  const env = process.env;
  if (!input.session_id || duplicatedByPlugin() || env.DEV_TEAM_OFFICE_BTW || env.DEV_TEAM_OFFICE_LAUNCHED || env.DEV_TEAM_OFFICE_SESSION_ALIAS || env.CLAUDE_CODE_ENTRYPOINT === 'sdk-cli') return 0;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const parent = process.ppid, claude = Number(env.CLAUDE_PID) || 0;
  const alive = () => { if (process.ppid !== parent) return false; if (claude) try { process.kill(claude, 0); } catch (err) { return err.code === 'EPERM'; } return true; };
  const watch = setInterval(() => { if (!alive()) process.exit(0); }, 5000);
  watch.unref();
  await pause(1500); // the turn's own Stop goes first
  while (alive()) {
    const out = await postNow('/v1/hooks/claude-code/wait', { session_id: input.session_id, cwd: input.cwd }, 70_000);
    if (out?.stop) return 0;
    if (!out?.task) { if (!out?.again) await pause(5000); continue; } // no office, or an older one: later
    const lib = await loadLib();
    const { command, args, text } = out.task;
    const body = (command && lib?.expandClaudeCommand(input.cwd, command, args ?? '')) || text;
    process.stderr.write(newTask(body, command));
    return 2;
  }
  return 0;
}
const newTask = (body, command) => `Nueva tarea enviada por el usuario desde Dev Team Office${command ? ` (/${command})` : ''}. Hazla ahora:\n\n${body}`;

/**
 * A permission, a question or a plan of Claude's, answered from the office (server/permissions.js): Claude Code shows its
 * dialog at the same time and ends this process if you answer there. A `claude -p` of yours is left alone; one the
 * office launched (nobody is at its screen) waits hours for you, wherever you are, and then goes on with its usual «no».
 */
async function askTheOffice(input, session) {
  const env = process.env;
  const alone = !!(env.DEV_TEAM_OFFICE_LAUNCHED || env.DEV_TEAM_OFFICE_SESSION_ALIAS);
  if (input.permission_mode === 'dontAsk' || (!alone && env.CLAUDE_CODE_ENTRYPOINT === 'sdk-cli')) return;
  const parent = process.ppid;
  setInterval(() => { if (process.ppid !== parent) process.exit(0); }, 2000).unref();
  const ask = { id: randomUUID(), session_id: session, agent_id: input.agent_id, cwd: input.cwd, tool_name: input.tool_name, tool_input: input.tool_input, permission_suggestions: input.permission_suggestions, ...WHERE, ...(alone ? { alone } : {}) };
  for (let lost = 0; lost < 10;) {
    const out = await postNow('/v1/hooks/claude-code/permission', ask, 70_000);
    if (out?.decision) { process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: out.decision } })); return; }
    if (out?.again) lost = 0;
    else if (out) return; // it was answered on the computer, or an office that does not know about this
    else lost++; // the office may be starting again
    if (!out) await new Promise((r) => setTimeout(r, 2000));
  }
}

async function main() {
  // a side question (btw) launched by the office: it is not the team's work, it is not reported
  if (process.env.DEV_TEAM_OFFICE_BTW || duplicatedByPlugin()) return;
  const input = JSON.parse((await readStdin()) || '{}');
  const event = input.hook_event_name;
  // A stage running as a child `claude -p` reports its tools as the session that launched it;
  // its start, its prompt and its end are not the session's (the pipeline accounts for them).
  const child = !!process.env.DEV_TEAM_OFFICE_SESSION_ALIAS;
  const session = process.env.DEV_TEAM_OFFICE_SESSION_ALIAS || input.session_id;
  if (!session || (child && ['SessionStart', 'UserPromptSubmit', 'Stop', 'SessionEnd'].includes(event))) return;
  const stateFile = path.join(RUNS, `${String(session).replace(/[^\w-]/g, '_')}.json`);
  // with a pipeline in progress, Stop closes a stage: it is not "done"
  const stage = event === 'Stop' && fs.existsSync(stateFile);
  const context = !child && !input.agent_id && CONTEXT_EVENTS.has(event) ? contextOf(input.transcript_path) : null;
  const told = await post('/v1/hooks/claude-code', { ...input, ...WHERE, session_id: session, ...(stage ? { devteam_stage: true } : {}), ...(context ? { devteam_context: context } : {}) });
  if (event === 'PermissionRequest') { if (told) await askTheOffice(input, session); return; }
  const directive = told || {};
  if (child) return;

  const lib = await loadLib();
  if (!lib) return;
  if (event === 'SessionStart' && process.env.CLAUDE_ENV_FILE) {
    // the session's commands get the office's Playwright reporter: its e2e tests show live in the office
    try {
      const env = lib.e2eEnv?.() || {};
      const file = process.env.CLAUDE_ENV_FILE;
      const had = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (env.PW_TEST_REPORTER && !had.includes('PW_TEST_REPORTER=')) fs.appendFileSync(file, `export PW_TEST_REPORTER='${env.PW_TEST_REPORTER.replace(/'/g, "'\\''")}'\n`);
    } catch { /* never in the way of the session */ }
  }
  if (event === 'SessionStart' || event === 'UserPromptSubmit') {
    const project = lib.loadProject(input.cwd);
    if (project.hasConfig) await post('/v1/agents/announce', { agent: 'claude-code', session, cwd: input.cwd, project: lib.catalogEntry(project), ...OFFICE_OF });
    return;
  }
  if (event !== 'Stop') return;

  const report = (e) => post('/v1/events/generic', { source: 'claude-code', session, cwd: input.cwd, ...OFFICE_OF, ...e });
  const onStatus = (st) => post(`/v1/pipelines/${encodeURIComponent(st.id)}/update`, st);
  const save = (run) => { fs.mkdirSync(RUNS, { recursive: true, mode: 0o700 }); fs.writeFileSync(stateFile, JSON.stringify(run.toJSON()), { mode: 0o600 }); };
  const clear = () => fs.rmSync(stateFile, { force: true });

  let run = null;
  try { run = lib.PipelineRun.restore(JSON.parse(fs.readFileSync(stateFile, 'utf8')), { report, onStatus }); } catch { /* no pipeline in progress */ }
  if (run && directive.cancel?.includes(run.id)) { run.cancel(); clear(); return; }

  let step = null;
  if (run) {
    step = await run.advance(lib.lastAssistantText(input.transcript_path));
  } else if (directive.pipeline) {
    const project = lib.loadProject(input.cwd);
    const pipeline = project.pipelines.find((p) => p.id === directive.pipeline.pipeline);
    if (!pipeline) { await onStatus({ id: directive.pipeline.id, status: 'failed', detail: `no hay un pipeline "${directive.pipeline.pipeline}" en ${project.dir}/.devteam/` }); return; }
    run = new lib.PipelineRun({ id: directive.pipeline.id, project, pipeline, task: directive.pipeline.task, report, onStatus, models: directive.pipeline.models || null });
    step = run.start();
  }

  // Stages with another model: `claude -p --model …` (the session cannot change model). The ones
  // that ask for no model, or for the one the session already has, stay in the session.
  const team = run ? lib.loadProject(run.project.dir).team : {};
  const opts = team.harnessOptions?.['claude-code'] || {};
  const sessionModel = lib.lastAssistantModel(input.transcript_path);
  while (step?.action === 'prompt' && step.stage.model && !lib.sameModel(step.stage.model, sessionModel)) {
    const res = await lib.claudeChild({
      prompt: step.prompt, model: step.stage.model, agent: step.stage.native && step.stage.harness === 'claude-code' ? step.stage.agent : undefined,
      cwd: run.project.dir, bin: opts.bin, args: opts.args,
      env: { DEV_TEAM_OFFICE_SESSION_ALIAS: session, DEV_TEAM_OFFICE_URL: URL_BASE },
    });
    step = res.ok ? await run.advance(res.output) : run.fail(`claude -p --model ${step.stage.model}: ${res.output}`);
  }

  if (step?.action === 'prompt') {
    save(run);
    process.stdout.write(JSON.stringify({ decision: 'block', reason: step.prompt }));
  } else if (run) {
    clear(); // finished or failed: Claude stops normally
  } else if (directive.task) {
    // a command of your harness (e.g. Errementari's /task): Stop cannot run it, so it hands Claude
    // its expanded content, as if you had typed it
    const { command, args, text } = directive.task;
    const body = (command && lib.expandClaudeCommand(input.cwd, command, args ?? '')) || text;
    process.stdout.write(JSON.stringify({ decision: 'block', reason: newTask(body, command) }));
  }
}

if (process.env.DEV_TEAM_OFFICE_WAIT) waitForWork().catch(() => 0).then((code) => process.exit(code));
else main().catch(() => {}).then(() => chain).finally(() => process.exit(0));
