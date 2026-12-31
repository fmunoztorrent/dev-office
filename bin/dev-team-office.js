#!/usr/bin/env node
// dev-team-office: the office (a company with one or more offices) + the integration API.
// It is launched from a terminal: that is where the log with the agents' activity shows; the game
// opens in that same terminal (g) or in the browser, at the URL the server serves (o). Inside
// herdr, the agent opens in a new pane and orchestrates its work from there.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, DEFAULT_PORT, DEFAULT_HOST, VERSION, defaultSocketPath } from '../server/server.js';
import { listTeams, installTeam, installTeamSkills, removeTeamAgents } from '../server/team.js';
import { openStore, savedLanguage, dbFile } from '../server/store.js';
import { Bodies, bodyReport } from '../server/bodies.js';
import { detectHarness } from '../integrations/common/devteam.mjs';
import { t, has, setLanguage, getLanguage } from '../public/i18n.js';
import { systemZone, countryName, zoneInfo } from '../public/clock.js';
import { exportCharacter, parseCharacter, changedLook, characterFile } from '../public/character.js';
import { defaultLook } from '../public/sim.js';
import { exportSettings, importSettings } from '../server/settings-io.js';
import { normRole } from '../server/roles.js';
import { AgentHealth } from '../server/health.js';
import { AGENT_LABEL } from '../server/tasks.js';
import { compareVersions, installedVersion, openBrowser, officeMode, sameInstall, stopOffice, startOffice, officeWork, waitForWork } from '../server/lifecycle.js';
import { setupDepartment } from '../server/departments.js';
import { Archive } from '../server/archive.js';

// ---------------------------------------------------------------- argumentos

function parseArgs(argv) {
  const args = { _: [], rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { args.rest = argv.slice(i + 1); break; } // what follows is the command (dev-team-office pane -- npm test)
    if (a === '-h' || a === '--help') args.help = true;
    else if (a === '-v' || a === '--version') args.version = true;
    else if (a.startsWith('--no-')) args[a.slice(5)] = false;
    else if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split('=', 2);
      const next = argv[i + 1];
      let v = true;
      if (inline !== undefined) v = inline;
      else if (next !== undefined && !next.startsWith('--')) { v = next; i++; }
      args[k] = v;
    } else args._.push(a);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
// your Claude Code settings: the office keeps your auto-compaction threshold there (server/compact.js)
const CLAUDE_SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
// the agents installed on this machine that cannot tell the office what they do (bin/setup.js): it says so
const INTEGRATIONS = async () => (await import('./setup.js')).unconnected;
const port = Number(args.port || process.env.DEV_TEAM_OFFICE_PORT) || DEFAULT_PORT;
const host = args.host || process.env.DEV_TEAM_OFFICE_HOST || DEFAULT_HOST;
const socket = args.socket === false ? null : typeof args.socket === 'string' ? args.socket : defaultSocketPath();
// inside a pane the office opened, the URL comes in the environment
const base = !args.port && !args.host && process.env.DEV_TEAM_OFFICE_URL ? process.env.DEV_TEAM_OFFICE_URL.replace(/\/$/, '') : `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}`;
const tilde = (p) => (p && p.startsWith(os.homedir()) ? `~${p.slice(os.homedir().length)}` : p);
const str = (v) => (typeof v === 'string' ? v : undefined);

// the CLI messages, in the office's language (the one saved in the database, which this only reads)
setLanguage(savedLanguage());

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

async function api(path, body, method = body === undefined ? 'GET' : 'POST', { timeout = 2000 } = {}) {
  try {
    const res = await fetch(`${base}${path}`, method === 'GET' ? { signal: AbortSignal.timeout(timeout) } : {
      method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(timeout),
    });
    return await res.json();
  } catch {
    return null;
  }
}

async function runningOffice() {
  const h = await api('/v1/health');
  return h?.name === 'dev-team-office' ? h : null;
}

const colorMode = () => (args.color === '256' ? '256' : args.color === 'truecolor' ? 'truecolor' : undefined);

// ---------------------------------------------------------------- the office

/** Inside herdr: the agent, in a new pane (the one from --agent, or the one in the settings). */
async function launchAgent(server) {
  if (!server.herdr?.available || args.launch === false) return;
  const out = await server.launchStartAgent({ cwd: str(args.cwd) || process.cwd(), agent: str(args.agent) });
  if (out.ok) server.bus.emit('log', { ts: Date.now(), office: out.agent.office, text: t(out.reused ? 'console.startAgentOpen' : 'console.startAgent', { agent: `${out.agent.name} (${out.agent.harness})`, pane: out.pane, office: server.company.info(out.agent.office)?.name || '' }) });
  else if (!out.skipped) server.bus.emit('log', { ts: Date.now(), text: t('console.startFailed', { error: out.error }) });
}

// Inside herdr the terminal shows the activity monitor, not the game (--no-monitor: the previous one).
const wantsMonitor = () => args._[0] === 'monitor' || (process.env.HERDR_ENV === '1' && args.monitor !== false);

/** Starts the office and leaves the log in the terminal; with `game`, it goes straight into the game. */
async function cmdOpen({ game = false, notes: carried = [] } = {}) {
  // Without an interactive terminal (a script, a background process) there is no game in the terminal,
  // but the office stays alive for the browser, with the log.
  if (!process.stdout.isTTY || !process.stdin.isTTY) return cmdServe();
  const notes = [...carried];
  let started = false;
  let server;
  try {
    server = await startServer({ port, host, socket, log: (m) => { if (!started) notes.push(m); }, herdr: args.herdr !== false, claudeSettings: CLAUDE_SETTINGS, integrations: await INTEGRATIONS(), health: AgentHealth.real() });
    started = true;
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    const other = await runningOffice();
    if (!other) fail(t('cli.portBusyOther', { port }));
    // an office left running with an older version (from before an update): this one replaces it
    if (compareVersions(other.version, VERSION) < 0 && sameInstall(other) && (await officeWork(base)).length) {
      console.log(t('cli.busyKept', { old: other.version })); // never cut what its agents are doing: this one looks at it
    } else if (compareVersions(other.version, VERSION) < 0 && sameInstall(other) && (await stopOffice({ base })).stopped) {
      notes.push(t('cli.replaced', { old: other.version, version: VERSION }));
      return cmdOpen({ game, notes });
    }
    if (wantsMonitor()) return cmdMonitorRemote();
    return cmdWatch(`ws://${new URL(base).host}/v1/ws`, t('console.attached'));
  }
  if (wantsMonitor()) {
    const [{ runMonitor }, { localFeed }, { runTui }] = await Promise.all([import('../tui/monitor.js'), import('../tui/feeds.js'), import('../tui/app.js')]);
    const endpoints = [server.url, tilde(server.socket)].filter(Boolean);
    const feed = localFeed(server);
    setImmediate(() => { for (const n of notes) server.bus.emit('log', { ts: Date.now(), text: n }); });
    launchAgent(server).catch(() => {});
    await runMonitor({
      feed, server, colorMode: colorMode() || (process.env.COLORTERM ? 'truecolor' : '256'), info: { version: VERSION, url: server.url, local: true },
      onBrowser: () => openBrowser(server.url),
      onGame: async () => { const f = localFeed(server); try { await runTui({ feed: f, endpoints, colorMode: colorMode(), quitKey: 'log' }); } finally { f.close(); } },
    });
    feed.close();
    await server.close();
    process.exit(0);
  }
  const [{ runConsole }, { localFeed }, { runTui }] = await Promise.all([import('../tui/console.js'), import('../tui/feeds.js'), import('../tui/app.js')]);
  const endpoints = [server.url, tilde(server.socket)].filter(Boolean);
  const onGame = async () => {
    const feed = localFeed(server);
    try { await runTui({ feed, endpoints, colorMode: colorMode(), quitKey: 'log' }); } finally { feed.close(); }
  };
  const done = runConsole({ server, onGame, notes, version: VERSION, colorMode: colorMode() || (process.env.COLORTERM ? 'truecolor' : '256'), startInGame: game });
  launchAgent(server).catch(() => {});
  await done;
  await server.close();
  process.exit(0);
}

/** The monitor of an office that is already running (over WebSocket). */
async function cmdMonitorRemote() {
  if (!process.stdout.isTTY || !process.stdin.isTTY) fail(t('cli.needsTty'));
  const ws = `ws://${new URL(base).host}/v1/ws`;
  const [{ runMonitor }, { remoteFeed }, { runTui }] = await Promise.all([import('../tui/monitor.js'), import('../tui/feeds.js'), import('../tui/app.js')]);
  const feed = remoteFeed(ws);
  await runMonitor({
    feed, colorMode: colorMode() || (process.env.COLORTERM ? 'truecolor' : '256'), info: { version: VERSION, url: base, local: false },
    onBrowser: () => openBrowser(base),
    onGame: async () => { const f = remoteFeed(ws); try { await runTui({ feed: f, endpoints: [base], colorMode: colorMode(), quitKey: 'log' }); } finally { f.close(); } },
  });
  feed.close();
  process.exit(0);
}

async function cmdWatch(url, notice) {
  if (!process.stdout.isTTY || !process.stdin.isTTY) fail(t('cli.needsTty'));
  let ws = url || `ws://${new URL(base).host}/v1/ws`;
  if (/^https?:/.test(ws)) ws = ws.replace(/^http/, 'ws').replace(/\/?$/, '') + '/v1/ws';
  const [{ remoteFeed }, { runTui }] = await Promise.all([import('../tui/feeds.js'), import('../tui/app.js')]);
  const feed = remoteFeed(ws);
  await runTui({ feed, endpoints: [ws.replace(/^ws/, 'http').replace(/\/v1\/ws$/, '')], notice, colorMode: colorMode(), quitKey: 'quit' });
  feed.close();
  process.exit(0);
}

async function cmdServe() {
  const notes = [];
  let started = false;
  let server;
  try {
    server = await startServer({ port, host, socket, log: (m) => { if (!started) notes.push(m); }, herdr: args.herdr !== false, mode: 'background', claudeSettings: CLAUDE_SETTINGS, integrations: await INTEGRATIONS(), health: AgentHealth.real() });
    started = true;
  } catch (err) {
    if (err.code === 'EADDRINUSE') fail(t('cli.portBusy', { port }));
    throw err;
  }
  const { createLog } = await import('../tui/console.js');
  const log = createLog({ server, write: (s) => process.stdout.write(s), color: false });
  for (const n of notes) log.line({ text: n });
  if (str(args.agent)) launchAgent(server).catch(() => {});
  const stop = async () => { log.close(); await server.close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

async function cmdStatus() {
  const h = await runningOffice();
  if (!h) fail(t('cli.noOffice', { base }));
  console.log(t('cli.status', { version: h.version, pid: h.pid, uptime: h.uptime, url: h.url, socket: tilde(h.socket) || t('cli.noSocket') }));
}

// start / stop / restart: the office in the background, without a terminal of its own (the
// browser at its URL, the agents reporting to it). `dev-team-office` (the monitor) attaches to it.
async function cmdStart() {
  const h = await runningOffice();
  if (h && compareVersions(h.version, VERSION) >= 0) { console.log(t('cli.alreadyRunning', { version: h.version, url: base, pid: h.pid })); return; }
  if (h) return cmdRestart();
  const out = await startOffice({ base, port: args.port || process.env.DEV_TEAM_OFFICE_PORT });
  if (!out.ok) fail(t('cli.startFailed', { log: tilde(out.log) }));
  console.log(t('cli.started', { version: out.health.version, url: base, pid: out.health.pid }));
}

// Closing the office ends its agents in the background: with work in progress, it waits (unless --force).
async function untilFree() {
  if (args.force) return;
  let told = false;
  await waitForWork({ base, onWork: (tasks) => {
    console.log(t('cli.working'));
    for (const x of tasks) console.log(t('cli.workingOne', { agent: AGENT_LABEL[x.agent] || x.agent, title: x.text }));
    if (!told) console.log(t('cli.waitingWork'));
    told = true;
  } });
}

async function cmdStop() {
  await untilFree();
  const out = await stopOffice({ base });
  if (!out.ok) fail(t('cli.couldNot', { error: out.error }));
  console.log(out.stopped ? t('cli.stopped', { version: out.health.version, pid: out.health.pid }) : t('cli.notRunning', { base }));
}

async function cmdRestart() {
  await untilFree();
  const out = await stopOffice({ base });
  if (!out.ok) fail(t('cli.couldNot', { error: out.error }));
  const up = await startOffice({ base, port: args.port || process.env.DEV_TEAM_OFFICE_PORT });
  if (!up.ok) fail(t('cli.startFailed', { log: tilde(up.log) }));
  console.log(t('cli.restarted', { version: up.health.version, url: base, pid: up.health.pid }));
}

// After an install or an update (install.sh calls it with --if-outdated): an office still running
// an older version is restarted with the new one (--if-running: whatever its version, after a git pull). One in the background comes back by itself; one
// that lives in a terminal is closed, to be opened again there.
async function cmdRefresh() {
  const h = await runningOffice();
  const now = installedVersion() || VERSION;
  // --if-running (a git pull): the code changed even if the version did not
  if (!h || (!args['if-running'] && compareVersions(h.version, now) === 0) || !sameInstall(h)) return;
  await untilFree();
  const mode = officeMode(h); // before stopping it: an older office is recognized by its process
  const out = await stopOffice({ base });
  if (!out.stopped) { console.log(t('cli.refreshFailed', { version: h.version, error: out.error || '' })); return; }
  if (mode !== 'background') { console.log(t('cli.refreshTerminal', { old: h.version, version: now })); return; }
  const up = await startOffice({ base, port: args.port || process.env.DEV_TEAM_OFFICE_PORT });
  console.log(up.ok ? t('cli.refreshed', { old: h.version, version: up.health.version, url: base }) : t('cli.startFailed', { log: tilde(up.log) }));
}

async function cmdDemo() {
  const out = await api('/v1/commands', { action: args.pi ? 'demo-pi' : 'demo', speed: Number(args.speed) || 1, office: str(args.office) });
  if (!out) fail(t('cli.noOfficeOpen', { base }));
  console.log(out.ok ? t('cli.demoRunning') : t('cli.couldNot', { error: out.error }));
}

async function cmdSend() {
  const kind = args._[1];
  if (!kind) fail(t('cli.sendUsage'));
  const text = str(args.text);
  const role = str(args.role);
  const office = str(args.office);
  let out;
  if (kind === 'chat' || kind === 'poke') {
    out = await api('/v1/messages', { type: kind, text, role, from: args.from || 'CLI', office });
  } else {
    const input = args.file ? { file_path: args.file } : args.command ? { command: args.command } : undefined;
    out = await api(`/v1/events/${encodeURIComponent(args.source || 'cli')}`, {
      session: args.session || 'cli', kind, text, role, phase: args.phase, tool: args.tool, input, ok: args.ok !== 'false', office,
    });
  }
  if (!out) fail(t('cli.noOffice', { base }));
  console.log(out.ok ? t('cli.sendOk', { n: out.accepted ?? 1 }) : t('cli.sendErr', { error: out.error }));
}

async function cmdTask() {
  const text = args._.slice(1).join(' ').trim();
  const snap = await api('/v1/tasks');
  if (!snap) fail(t('cli.noOfficeOpen', { base }));
  if (!text || !args.agent) {
    const name = { 'claude-code': 'claude', opencode: 'opencode', pi: 'pi', codex: 'codex', antigravity: 'agy' };
    console.log(t('cli.sessions'));
    for (const a of snap.agents) console.log(`  --agent ${name[a.agent] || a.agent} --session ${a.session}   (${tilde(a.cwd)})`);
    if (!snap.agents.length) console.log(t('cli.none'));
    console.log(t('cli.launchers', { dir: tilde(snap.defaultCwd) }));
    for (const l of snap.launchers) console.log(`  --agent ${name[l.agent] || l.agent} --launch   ${l.available ? '' : t('cli.notFound', { cmd: l.agent })}`);
    console.log(t('cli.claudeHint'));
    if (!text) return;
    process.exit(1);
  }
  const out = await api('/v1/tasks', {
    text, agent: args.agent === 'claude' ? 'claude-code' : args.agent, session: str(args.session),
    mode: args.launch ? 'launch' : 'session', cwd: str(args.cwd), from: 'CLI', office: str(args.office),
  });
  if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
  console.log(`${out.task.id}: ${t(`taskStatus.${out.task.status}`)}${out.task.detail ? ` (${out.task.detail})` : ''}`);
}

async function cmdTasks() {
  const snap = await api('/v1/tasks');
  if (!snap) fail(t('cli.noOffice', { base }));
  for (const x of snap.tasks) console.log(`${x.id.padEnd(4)} ${t(`taskStatus.${x.status}`).padEnd(10)} ${x.agent.padEnd(11)} ${x.text}${x.detail ? `  · ${x.detail}` : ''}`);
  if (!snap.tasks.length) console.log(t('cli.noTasks'));
}

// The agents maintainer: through the API if an office is running (so open interfaces see it
// instantly), otherwise straight in the SQLite database.
async function cmdAgents() {
  const [, sub, ...rest] = args._;
  const office = await runningOffice();
  const harness = args.agent === 'claude' ? 'claude-code' : args.agent;
  if (sub === 'add') {
    const body = { path: rest.join(' '), harness, name: str(args.name), office: str(args.office), ...(args.instructions !== undefined ? { instructions: str(args.instructions) || '' } : {}) };
    let out;
    if (office) out = await api('/v1/agents', body);
    else { const store = openStore(); out = store.createAgent(body); store.close(); }
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.registered', { id: out.agent.id, path: tilde(out.agent.path) }));
    return;
  }
  // changes a registered project: its name, its department (--office) or its instructions
  if (sub === 'set') {
    const id = rest[0] || fail(t('cli.agentsUsage'));
    const patch = { ...(str(args.name) ? { name: str(args.name) } : {}), ...(str(args.office) ? { office: str(args.office) } : {}), ...(args.instructions !== undefined ? { instructions: str(args.instructions) || '' } : {}) };
    let out;
    if (office) out = await api(`/v1/agents/${encodeURIComponent(id)}`, patch, 'PUT');
    else { const store = openStore(); out = store.updateAgent(id, patch); store.close(); }
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.agentSaved', { id }));
    return;
  }
  if (sub === 'rm' || sub === 'remove' || sub === 'delete') {
    let out;
    if (office) out = await api(`/v1/agents/${encodeURIComponent(rest[0] || '')}`, undefined, 'DELETE');
    else { const store = openStore(); out = store.deleteAgent(rest[0]); store.close(); }
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.removed', { id: rest[0] }));
    return;
  }
  if (sub) fail(t('cli.unknownSub', { cmd: 'agents', sub }));
  let agents;
  if (office) agents = ((await api('/v1/agents'))?.agents || []).filter((a) => a.registered);
  else {
    const store = openStore();
    agents = store.listAgents().map((a) => { const d = detectHarness(a.path); return { ...a, kinds: d.kinds, sessions: [], entries: d.entries.filter((e) => e.harnesses.includes(a.harness)) }; });
    store.close();
  }
  if (!agents.length) console.log(t('cli.noAgents'));
  for (const a of agents) {
    console.log(`${a.id}  🏢 ${a.office || 'main'}\n  ${a.harness} · ${tilde(a.path)}${a.kinds.length ? ` · ${a.kinds.join(' + ')}` : ''}${a.sessions.some((x) => x.live) ? t('cli.openSession') : ''}`);
    console.log(`  --pipeline ${a.entries.map((e) => e.id).join(' | ')}`);
    if (a.instructions) console.log(`  📋 ${a.instructions.replace(/\n/g, '\n     ')}`);
  }
}

// The 3D bodies (server/bodies.js): `check` needs no office, only the contract.
async function cmdBodies() {
  const [, sub = 'list', ref] = args._, office = str(args.office) || 'main';
  const live = await runningOffice();
  const at = (what) => path.resolve(what || fail(t('body.cli.usage')));
  const read = () => { try { return fs.readFileSync(at(ref)); } catch (err) { return fail(t('cli.couldNot', { error: err.message })); } };
  const line = (b) => `${b.id}  ${b.name}${b.author ? ` · ${b.author}` : ''} · ${t(`body.use.${b.use || 'unknown'}`)} · ${t('body.weighs', { mb: (b.weight.bytes / 1048576).toFixed(1), triangles: b.weight.triangles })}`;
  if (sub === 'check') {
    const r = bodyReport(read());
    console.log(r.ok ? t('body.cli.good', { name: r.about.name || path.basename(ref) }) : t('body.cli.bad'));
    for (const e of [...r.errors, ...r.warnings.map((w) => `! ${w}`)]) console.log(`  ${e}`);
    if (!r.ok) process.exitCode = 1;
    return;
  }
  const store = openStore(), bodies = new Bodies(path.join(path.dirname(store.file), 'bodies'));
  try {
    if (sub === 'list') { const all = bodies.list(); console.log(all.length ? all.map(line).join('\n') : t('body.cli.none')); return; }
    if (sub === 'rm' && ref) { if (!bodies.remove(ref)) fail(t('err.notFound')); console.log(t('body.removed', { name: ref })); return; }
    if (sub !== 'add') fail(t('body.cli.usage'));
    const role = args.role === undefined ? null : normRole(str(args.role)) || fail(t('cli.characterRole'));
    const r = bodies.add(read(), path.basename(ref));
    if (!r.ok) fail(`${t('body.cli.bad')} ${r.error}`);
    console.log([t('body.added', { name: r.body.name }), line(r.body), ...r.warnings.map((w) => `! ${w}`)].join('\n'));
    if (!role) { console.log(t('body.cli.wornBy')); return; }
    const look = { ...(store.getAppearance(office)[role] || {}), body: r.body.id };
    const out = live ? await api('/v1/settings', { office, appearance: { [role]: look } }, 'PUT') : store.setAppearance({ [role]: look }, office);
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('body.cli.worn', { name: look.name || defaultLook(role).name, role }));
  } finally { store.close(); }
}

// A character as JSON, to share it (public/character.js): export one, or import one into a role.
async function cmdCharacter() {
  const [, sub, ref] = args._;
  const office = str(args.office) || 'main';
  const live = await runningOffice();
  if (sub === 'export') {
    const role = normRole(ref) || fail(t('cli.characterUsage'));
    let c;
    if (live) c = await api(`/v1/characters/${role}?office=${encodeURIComponent(office)}`);
    else { const store = openStore(); c = exportCharacter(role, { ...defaultLook(role), ...(store.getAppearance(office)[role] || {}) }); store.close(); }
    if (!c?.kind) fail(t('cli.couldNot', { error: c?.error || t('cli.noAnswer') }));
    const json = `${JSON.stringify(c, null, 2)}\n`;
    const out = str(args.out);
    if (!out) { process.stdout.write(json); return; }
    const file = path.resolve(out.endsWith('/') || (fs.existsSync(out) && fs.statSync(out).isDirectory()) ? path.join(out, characterFile(role, c.name)) : out);
    fs.writeFileSync(file, json);
    console.log(t('cli.characterExported', { name: c.name, file: tilde(file) }));
    return;
  }
  if (sub === 'import') {
    const file = ref || fail(t('cli.characterUsage'));
    let raw;
    try { raw = fs.readFileSync(path.resolve(file), 'utf8'); } catch (err) { fail(t('cli.couldNot', { error: err.message })); }
    const c = parseCharacter(raw);
    if (!c.ok) fail(t(`err.character.${c.error}`));
    const role = normRole(str(args.role)) || c.role || fail(t('cli.characterRole'));
    const look = changedLook(role, c.look);
    let out;
    if (live) out = await api(`/v1/characters/${role}?office=${encodeURIComponent(office)}`, JSON.parse(raw), 'PUT');
    else { const store = openStore(); out = store.setAppearance({ [role]: Object.keys(look).length ? look : null }, office); store.close(); }
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.characterImported', { name: c.look.name || defaultLook(role).name, role, office }));
    return;
  }
  fail(t('cli.characterUsage'));
}

// The company's offices: through the API if an office is running, otherwise in the database.
async function cmdOffices() {
  const [, sub, ...rest] = args._;
  const live = await runningOffice();
  const body = () => ({ ...(str(args.name) || (sub === 'add' && rest.length) ? { name: str(args.name) || rest.join(' ') } : {}), ...(args.instructions !== undefined ? { instructions: str(args.instructions) || '' } : {}), ...(args.timezone !== undefined ? { timezone: args.timezone === 'system' || args.timezone === true ? null : args.timezone } : {}), ...(args.location !== undefined ? { location: args.location === true ? null : args.location } : {}), ...(str(args.kind) ? { kind: str(args.kind) } : {}), ...(str(args.harness) ? { harness: str(args.harness) } : {}) });
  // offline, a research or marketing department gets its kit straight in the database (server/departments.js)
  const kit = (s, out) => { if (out.ok && out.office.kind !== 'dev') out.setup = setupDepartment({ store: s, archive: new Archive({ store: s, registry: null }), office: out.office, harness: str(args.harness) || 'claude-code' }); return out; };
  const run = async (method, path, b, local) => {
    if (live) return api(path, b, method);
    const store = openStore();
    try { return local(store); } finally { store.close(); }
  };
  if (sub === 'add') {
    const out = await run('POST', '/v1/offices', body(), (s) => kit(s, s.createOffice(body())));
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.officeAdded', { id: out.office.id, name: out.office.name, tz: out.office.timezone || systemZone() }));
    if (out.setup?.agent) console.log(t('cli.officeKit', { path: out.setup.agent.path, list: (out.setup.installed || []).filter((x) => x.ok).map((x) => x.name).join(', ') || '—' }));
    else if (out.setup && !out.setup.ok) console.log(`⚠ ${out.setup.error}`);
    return;
  }
  if (sub === 'set') {
    const id = rest[0];
    const out = await run('PUT', `/v1/offices/${encodeURIComponent(id || '')}`, body(), (s) => { const was = s.getOffice(id)?.kind; const r = s.updateOffice(id, body()); return r.ok && r.office.kind !== was ? kit(s, r) : r; });
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.officeSaved', { id }));
    return;
  }
  if (sub === 'rm' || sub === 'remove' || sub === 'delete') {
    const id = rest[0];
    const out = await run('DELETE', `/v1/offices/${encodeURIComponent(id || '')}`, undefined, (s) => s.deleteOffice(id));
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.officeRemoved', { id }));
    if (out.detached?.length) console.log(t('cli.pluginsDetached', { names: out.detached.map((x) => x.name || x.id).join(', ') }));
    return;
  }
  if (sub) fail(t('cli.officesUsage'));
  let list, view;
  if (live) { const r = await api('/v1/offices'); list = r?.offices || []; view = r?.view; }
  else {
    const store = openStore();
    const prefs = store.getPrefs();
    view = prefs.view.office;
    list = store.listOffices().map((o) => { const tz = o.timezone || prefs.timezone || systemZone(); return { ...o, name: o.name || t('offices.main'), timezone: tz, country: zoneInfo(tz).country, agents: store.listAgents().filter((a) => a.office === o.id).length }; });
    store.close();
  }
  console.log(t('cli.offices'));
  for (const o of list) console.log(t('cli.officeLine', { id: o.id, name: o.name, tz: o.timezone, country: o.country ? ` (${countryName(o.country, getLanguage())})` : '', agents: o.agents, viewing: o.id === view ? t('cli.viewing') : '' }));
}

/**
 * The city as it is stored: the first one of that name in the time zone's country, with its
 * coordinates (Open-Meteo's geocoder); without a connection, the name as is.
 */
async function cityLocation(name, timezone) {
  if (process.env.DEV_TEAM_OFFICE_WEATHER === 'off') return name;
  const { findPlaces } = await import('../server/weather.js');
  const hits = await findPlaces(name, { country: zoneInfo(timezone).country }).catch(() => []);
  return hits[0]?.location || name;
}

// The general settings (dev-team-office config [key] [value]).
// Every setting `config` reads and writes: the general ones (⚙ in the game), one value each.
const CONFIG_KEYS = [
  'lang', 'engine', 'theme', 'timezone', 'city', 'weather', 'view.office', 'view.mode', 'log.life', 'alerts.sound', 'alerts.notify', 'voice',
  'standards', 'capacity', 'autonomy.clarify', 'autonomy.autonomous', 'compact.auto', 'compact.at',
  'archive.push', 'archive.embeddings', 'archive.model', 'archive.url',
  'intelligence.provider', 'intelligence.harness', 'intelligence.model', 'intelligence.url', 'intelligence.timeout',
  'narrator.provider', 'narrator.harness', 'narrator.model', 'narrator.url', 'narrator.timeout',
  'curation.enabled', 'curation.interval', 'curation.useModel', 'curation.minGaps',
  'herdr.launch', 'herdr.subagents', 'herdr.direction', 'herdr.startAgent',
  'activity.record', 'activity.keep',
];
const CONFIG_BOOLS = ['weather', 'log.life', 'alerts.sound', 'alerts.notify', 'autonomy.clarify', 'autonomy.autonomous', 'compact.auto', 'archive.push', 'herdr.launch', 'herdr.subagents', 'curation.enabled', 'curation.useModel', 'activity.record'];
const CONFIG_NUMBERS = ['capacity', 'activity.keep', 'intelligence.timeout', 'narrator.timeout', 'curation.interval', 'curation.minGaps'];
/** A setting as `config` shows it: on/off, the limit with its unit, a long text cut. */
function configShown(key, value, prefs) {
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  // a department's tool: its preset, or how it is reached and its name
  if (key === 'compact.at') return prefs.compact.unit === 'pct' ? `${value}%` : `${Math.round(value / 1000)}k`;
  const s = String(value ?? '');
  return s.length > 60 ? `${s.slice(0, 59).replace(/\s+/g, ' ')}…` : s;
}
/** What `config <key> <value>` changes: the value typed, as the setting wants it. */
async function configPatch(store, key, raw) {
  let value = raw;
  if (CONFIG_BOOLS.includes(key)) {
    if (/^(on|true|yes|si|sí|1)$/i.test(raw)) value = true;
    else if (/^(off|false|no|0)$/i.test(raw)) value = false;
    else fail(t('cli.configBool', { key }));
  }
  if (CONFIG_NUMBERS.includes(key)) value = Number(raw);
  if (key === 'timezone' && (!raw || raw === 'system')) value = null;
  if (key === 'city') value = !raw || raw === 'zone' ? null : await cityLocation(raw, store.getPrefs().timezone || systemZone());
  if (key === 'standards') value = raw === '-' ? '' : raw;
  // the auto-compaction limit: 400k (tokens) or 80% (of the model's window)
  if (key === 'compact.at') {
    const m = /^(\d+(?:\.\d+)?)\s*(k|%)?$/i.exec(raw.trim());
    if (!m) fail(t('cli.configLimit'));
    return m[2] === '%' ? { compact: { unit: 'pct', at: Number(m[1]) } } : { compact: { unit: 'tokens', at: Number(m[1]) * (m[2] ? 1000 : 1) } };
  }
  const [a, b] = key.split('.');
  return { patch: b ? { [a]: { [b]: value } } : { [a]: value }, value };
}
async function cmdConfig() {
  const [, key, ...rest] = args._;
  const live = await runningOffice();
  const store = openStore();
  try {
    if (!key) {
      const p = store.getPrefs();
      console.log(t('cli.config', { file: tilde(store.file) }));
      const get = (k) => k.split('.').reduce((o, x) => o?.[x], p);
      const zone = p.timezone || systemZone();
      for (const k of CONFIG_KEYS) {
        const v = get(k);
        const shown = (v === null || v === undefined) ? (k === 'city' ? `zone (${zoneInfo(zone).city || zone})` : `system (${systemZone()})`) : configShown(k, v, p);
        console.log(`  ${k.padEnd(23)}${shown === '' ? '—' : shown}`);
      }
      return;
    }
    if (!CONFIG_KEYS.includes(key)) fail(t('cli.configUnknown', { key, keys: CONFIG_KEYS.join(', ') }));
    const raw = rest.join(' ').trim();
    const made = await configPatch(store, key, raw);
    const patch = made.patch || made;
    const out = live ? await api('/v1/settings', { prefs: patch }, 'PUT') : store.setPrefs(patch);
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    if (key === 'lang') setLanguage(made.value);
    const now = key.split('.').reduce((o, x) => o?.[x], out.prefs);
    const shown = (now === null || now === undefined) ? 'system' : configShown(key, now, out.prefs);
    console.log(t('cli.configSaved', { key, value: shown === '' ? '—' : shown }));
  } finally { store.close(); }
}

/**
 * Inside herdr, from an agent's pane: opens a pane next to it with an activity (a command, or
 * another agent with a prompt) and tells the office, which assigns it to a team member while it
 * stays open. Prints the pane (JSON) so you can keep using it with `herdr pane read`.
 */
async function cmdPane() {
  const text = (args.rest.length ? args.rest : args._.slice(1)).join(' ').trim();
  if (!text && !args.agent) fail(t('cli.paneUsage'));
  const { Herdr, HERDR_KIND } = await import('../server/herdr.js');
  const herdr = new Herdr();
  if (!herdr.available) fail(t('err.noHerdr'));
  const office = process.env.DEV_TEAM_OFFICE_OFFICE || str(args.office);
  const env = { DEV_TEAM_OFFICE_URL: base, ...(office ? { DEV_TEAM_OFFICE_OFFICE: office } : {}), ...(process.env.DEV_TEAM_OFFICE_SOCKET ? { DEV_TEAM_OFFICE_SOCKET: process.env.DEV_TEAM_OFFICE_SOCKET } : {}) };
  const direction = args.direction === 'down' ? 'down' : 'right';
  const title = str(args.title);
  const harness = args.agent === 'claude' ? 'claude-code' : str(args.agent);
  let out;
  try {
    out = harness
      ? await herdr.launchAgent({ harness, cwd: process.cwd(), prompt: text || undefined, env, direction, title: title || text, label: title || HERDR_KIND[harness] || harness })
      : await herdr.launchCommand({ command: text, cwd: process.cwd(), direction, env, title });
  } catch (err) { fail(t('err.herdrFailed', { error: err.message })); }
  const reported = await api('/v1/panes', { pane: out.pane, parent: herdr.pane, role: str(args.role), title: title || text || harness, command: harness ? undefined : text, agent: harness, office, cwd: process.cwd() });
  console.log(JSON.stringify({ pane: out.pane, ...(out.name ? { name: out.name } : {}), office: reported?.office || office || null, role: reported?.role || null }));
  if (!reported) console.error(t('cli.paneOffline'));
}

/**
 * Adds this folder (its project) to the office: starts it if it is not running, registers the project
 * with its agent and shows which character plays each subagent. Same as the join_office MCP tool.
 */
async function cmdJoin() {
  const { createMcp, startOfficeDetached } = await import('../server/mcp.js');
  const mcp = createMcp({ base, socket, version: VERSION, cwd: process.cwd(), openStore, env: process.env, startOffice: () => startOfficeDetached({ port }) });
  const harness = args.agent === 'claude' ? 'claude-code' : str(args.agent);
  const out = await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'join_office', arguments: { ...(args._[1] ? { path: args._[1] } : {}), ...(str(args.office) ? { office: str(args.office) } : {}), ...(str(args.name) ? { name: str(args.name) } : {}), ...(harness ? { harness } : {}), ...(args.open ? { open: true } : {}), ...(args.team === false ? { team: 'none' } : str(args.team) ? { team: str(args.team) } : {}) } } });
  mcp.close();
  const r = out.result;
  const text = r.content[0].text.split('\n\n{')[0];
  if (r.isError) fail(text);
  // the MCP answers the agents in English; the user reads it in their language
  let data = null;
  try { data = JSON.parse(r.content[0].text.slice(r.content[0].text.indexOf('\n\n{') + 2)); } catch { /* the agents' text, then */ }
  console.log(data ? joinText(data) : text);
}

/** What `join` did, in the user's language: from the data join_office returns. */
function joinText(d) {
  const J = (k, v) => t(`cli.join.${k}`, v);
  const p = d.project;
  const role = (r) => t(`team.titles.${r}`);
  const reload = (h, fresh) => (h === 'claude-code' && !fresh ? J('reload.claude-code-warm') : J(`reload.${h}`));
  const mine = d.team.filter((x) => x.scope === 'project').length;
  const global = d.team.length - mine;
  const line = (x) => `  ${x.name}${x.scope === 'project' ? '' : J('globalTag')} → ${x.role ? `${x.character} (${role(x.role)})${x.how === 'declared' ? '' : J('by', { how: J(`how.${x.how}`) })}` : J('noRole')}`;
  const g = d.given;
  return [
    d.running ? J(d.started ? 'started' : 'running', { url: d.url }) : J('notRunning', { what: J(p.registered ? 'registered' : 'saved') }),
    J(p.registered ? 'added' : 'already', { name: p.name, harness: p.harness, path: tilde(p.path), office: p.office }),
    ...(g ? [`${g.whole ? J('wholeTeam', { team: g.team, n: g.files.length, dir: path.relative(p.path, g.dir) || g.dir }) : J('someTeam', { roles: g.agents.map((x) => role(x.role)).join(', '), names: g.agents.map((x) => x.name).join(', '), team: g.team, dir: path.relative(p.path, g.dir) || g.dir })} ${reload(p.harness, g.fresh)}`] : []),
    ...(d.legacy?.length ? [J('legacy', { n: d.legacy.length, list: d.legacy.map((f) => path.basename(f)).join(', '), harness: p.harness === 'claude-code' ? 'claude' : p.harness, dir: tilde(p.path) })] : []),
    d.team.length ? `${J('team', { n: mine, global: global ? J('global', { n: global }) : '' })}\n${d.team.slice(0, 30).map(line).join('\n')}` : J('none'),
    ...(d.roleIssues?.length ? [J('issues', { list: d.roleIssues.join('; ') })] : []),
    d.running ? `${J('watch', { url: d.url })}${process.env.HERDR_ENV === '1' ? J('watchHerdr') : ''}` : '',
  ].filter(Boolean).join('\n');
}

/** A subagent's pane: what it is doing, live (the office opens it by itself inside herdr). */
async function cmdFollow() {
  const session = str(args.session), sub = str(args.sub);
  if (!session || !sub) fail(t('follow.usage'));
  const { runFollow } = await import('../tui/follow.js');
  const view = runFollow({ url: base, office: str(args.office) || process.env.DEV_TEAM_OFFICE_OFFICE, session, sub, colorMode: colorMode() || (process.env.COLORTERM ? 'truecolor' : '256') });
  const stop = () => { view.close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGHUP', stop);
}

async function cmdPrompt() {
  const [, id, ...rest] = args._;
  const text = rest.join(' ').trim();
  if (!id || !text) fail(t('cli.promptUsage'));
  if (!(await runningOffice())) fail(t('cli.noOfficeOpen', { base }));
  const out = await api(`/v1/agents/${encodeURIComponent(id)}/prompt`, {
    text, entry: str(args.pipeline) || 'prompt', session: args.new ? null : undefined, from: 'CLI',
  });
  if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
  const x = out.task || out.run;
  console.log(`${x.id}: ${x.status}${x.detail ? ` (${x.detail})` : ''}`);
}

// Installing = leaving everything connected: integration, hooks, MCP and skills for each agent (bin/setup.js).
const onlyAgents = () => [...args._.slice(1), ...(str(args.only) ? args.only.split(',') : [])].map((x) => x.trim()).filter(Boolean);

async function cmdSetup() {
  const { setup, shellProfile, profileHasPath, addPathToProfile } = await import('./setup.js');
  const out = setup({ only: onlyAgents(), dry: !!args['dry-run'] });
  if (!out.ok) fail(out.error);
  console.log(t('setup.title', { version: VERSION }));
  for (const l of out.lines) console.log(l);
  if (out.dry) { console.log(`\n${t('setup.dryDone')}`); return; }
  const bin = out.bin;
  if (!bin || bin.onPath) { console.log(`\n${t('setup.done')}`); return; }
  // the command is not on this terminal's PATH: the next terminals can have it (the shell's profile)
  const profile = shellProfile();
  let inProfile = profileHasPath(bin.dir, profile);
  if (!inProfile && wantsPath(t('setup.profileAsk', { dir: tilde(bin.dir), file: tilde(profile.file) }))) {
    addPathToProfile(bin.dir, { profile });
    console.log(t('setup.profileAdded', { file: tilde(profile.file) }));
    inProfile = true;
  }
  console.log(`\n${t(inProfile ? 'setup.doneNewTerminal' : 'setup.doneFullPath', { cmd: tilde(bin.link), dir: tilde(bin.dir) })}`);
}

/**
 * Add the command's folder to the shell's profile? DEV_TEAM_OFFICE_MODIFY_PATH=1 or 0 answers it;
 * from the installer the terminal asks (Enter is yes); `setup` by hand only says how.
 */
function wantsPath(question) {
  const env = String(process.env.DEV_TEAM_OFFICE_MODIFY_PATH || '').toLowerCase();
  if (['1', 'yes', 'y', 'true'].includes(env)) return true;
  if (['0', 'no', 'n', 'false'].includes(env)) return false;
  if (!process.env.DEV_TEAM_OFFICE_FROM_INSTALLER) return false;
  const reply = askTty(`\n${question} [Y/n] `);
  return reply !== null && !/^\s*n/i.test(reply);
}

/** A question in the terminal, even when stdin is the installer itself (curl | sh). null without a terminal. */
function askTty(question) {
  let fd;
  try { fd = fs.openSync('/dev/tty', 'r+'); } catch { return null; }
  try {
    fs.writeSync(fd, question);
    const buf = Buffer.alloc(256);
    return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, null));
  } catch { return null; } finally { fs.closeSync(fd); }
}

async function cmdUninstall() {
  const { uninstall } = await import('./setup.js');
  const out = uninstall({ only: onlyAgents(), dry: !!args['dry-run'], purge: !!args.purge });
  for (const l of out.lines) console.log(l);
}

async function cmdDoctor() {
  const { doctor } = await import('./setup.js');
  const out = await doctor({ base });
  console.log(t('doctor.title', { version: VERSION }));
  for (const c of out.checks) console.log(`${c.ok ? '✓' : c.optional ? '·' : '✗'} ${c.text}${c.fix ? `\n    → ${c.fix}` : ''}`);
  console.log(`\n${t(out.ok ? 'doctor.ok' : 'doctor.fail')}`);
  if (!out.ok) process.exitCode = 1;
}

// Updating: an installed copy is replaced by the latest version (with the same installer, which
// never downgrades: it gets the running version in DEV_TEAM_OFFICE_UPDATE_FROM); a git clone is
// updated with git. The installer is downloaded to a temp file first, retrying over HTTP/1.1
// if the default attempt fails.
async function cmdUpdate() {
  const { ROOT_DIR } = await import('./setup.js');
  const { spawnSync } = await import('node:child_process');
  const fresh = (...a) => spawnSync(process.execPath, [path.join(ROOT_DIR, 'bin', 'dev-team-office.js'), ...a], { stdio: 'inherit' });
  if (fs.existsSync(path.join(ROOT_DIR, '.git'))) return updateClone(ROOT_DIR, spawnSync, fresh);
  const url = process.env.DEV_TEAM_OFFICE_INSTALLER || 'https://raw.githubusercontent.com/fmunoztorrent/dev-office/main/install.sh';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-team-office-update-'));
  try {
    const file = path.join(dir, 'install.sh');
    const get = (extra, stderr) => spawnSync('curl', ['-fsSL', '--retry', '3', '--retry-delay', '1', ...extra, '-o', file, url], { stdio: ['ignore', 'ignore', stderr] }).status === 0;
    if (!get([], 'ignore') && !get(['--http1.1'], 'inherit')) { process.exitCode = 1; return; }
    const r = spawnSync('sh', [file], { stdio: 'inherit', env: { ...process.env, DEV_TEAM_OFFICE_UPDATE_FROM: VERSION } });
    process.exitCode = r.status ?? 1;
    // the office still running keeps its old code: the new one (a fresh process) restarts it
    if (r.status === 0) spawnSync(process.execPath, [path.join(ROOT_DIR, 'bin', 'dev-team-office.js'), 'restart', '--if-outdated'], { stdio: 'inherit' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// A git clone is updated with `git pull --ff-only` (never a merge or a rebase of your work). If
// the code changed, the new code (fresh processes) runs setup, so the copies the agents use
// (hooks, extension, plugin, skills) are the new ones, and restarts the office of this clone.
function updateClone(root, spawnSync, fresh) {
  const head = () => spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  console.log(t('cli.updateGit', { dir: tilde(root) }));
  const before = head();
  const r = spawnSync('git', ['-C', root, 'pull', '--ff-only'], { stdio: 'inherit' });
  if (r.status !== 0) { console.log(t('cli.updateGitFailed', { dir: tilde(root) })); process.exitCode = 1; return; }
  if (head() === before) return;
  fresh('setup');
  fresh('restart', '--if-running');
}

// The team packs shipped with the package: they are listed and installed into a harness's agents.
async function cmdTeam() {
  const [, sub, ...rest] = args._;
  if (!sub || sub === 'list') {
    const teams = listTeams(str(args.from));
    if (!teams.length) { console.log(t('cli.teamNone')); return; }
    console.log(t('cli.teams'));
    for (const tm of teams) {
      console.log(`${tm.name}${tm.description ? ` — ${tm.description}` : ''}`);
      for (const [role, r] of Object.entries(tm.roles)) console.log(`  ${role.padEnd(10)} ${r.skill || ''}${r.agent ? ` · ${r.agent}` : ''}`);
    }
    return;
  }
  if (sub === 'install') {
    const team = rest[0];
    const harness = str(args.agent);
    if (!team || !harness) fail(t('cli.teamUsage'));
    const p = str(args.project);
    const project = args.project === true ? process.cwd() : p ? path.resolve(p) : undefined;
    const out = installTeam({ team, harness, project, from: str(args.from) });
    if (!out.ok) fail(out.error);
    for (const l of out.lines) console.log(l);
    return;
  }
  // the team as skills (what `join` gives), or taking away the role subagents the office left before
  if (sub === 'skills' || sub === 'remove') {
    const harness = str(args.agent);
    const project = path.resolve(str(args.project) || process.cwd());
    if (!harness) fail(t('cli.teamUsage'));
    if (sub === 'remove') {
      const { removed } = removeTeamAgents({ dir: project, harness, team: rest[0] || undefined, from: str(args.from) });
      console.log(removed.length ? t('cli.teamRemoved', { n: removed.length, list: removed.map((f) => path.relative(project, f)).join(', ') }) : t('cli.teamNothing'));
      return;
    }
    const out = installTeamSkills({ team: rest[0] || 'example', harness, project, from: str(args.from) });
    if (!out.ok) fail(out.error);
    for (const f of out.files) console.log(`✓ ${path.relative(project, f)}`);
    for (const f of out.kept) console.log(t('cli.teamKept', { file: path.relative(project, f) }));
    return;
  }
  fail(t('cli.teamUsage'));
}

// btw: a side question to an office's agent on duty (like Claude Code's /btw).
async function cmdBtw() {
  const text = (args.rest.length ? args.rest : args._.slice(1)).join(' ').trim();
  if (!text) fail(t('cli.btwUsage'));
  if (!(await runningOffice())) fail(t('cli.noOfficeOpen', { base }));
  let out = null;
  try {
    const res = await fetch(`${base}/v1/ask`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, office: str(args.office) || process.env.DEV_TEAM_OFFICE_OFFICE, from: 'CLI', wait: true }), signal: AbortSignal.timeout(240_000),
    });
    out = await res.json();
  } catch { /* no answer */ }
  if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
  console.log(out.ask.answer);
}

// Your settings as a JSON file (server/settings-io.js): export them, or import them. Through the API if an
// office is running (so it applies them right away), otherwise straight in the SQLite database.
async function cmdSettings() {
  const [, sub, ref] = args._;
  const live = await runningOffice();
  if (sub === 'export') {
    let data;
    if (live) data = await api(`/v1/settings/export${args.skills === false ? '?skills=0' : ''}`);
    else { const store = openStore(); data = exportSettings(store, { app: VERSION, home: os.homedir(), skills: args.skills !== false }); store.close(); }
    if (!data?.kind) fail(t('cli.couldNot', { error: data?.error || t('cli.noAnswer') }));
    const json = `${JSON.stringify(data, null, 2)}\n`;
    const out = str(args.out);
    if (!out) { process.stdout.write(json); return; }
    const file = path.resolve(out.endsWith('/') || (fs.existsSync(out) && fs.statSync(out).isDirectory()) ? path.join(out, `dev-team-office-settings-${data.exportedAt.slice(0, 10)}.json`) : out);
    fs.writeFileSync(file, json);
    console.log(t('cli.settingsExported', { file: tilde(file) }));
    return;
  }
  if (sub === 'import') {
    if (!ref) fail(t('cli.settingsUsage'));
    let raw;
    try { raw = JSON.parse(fs.readFileSync(path.resolve(ref), 'utf8')); } catch (err) { fail(err instanceof SyntaxError ? t('err.settingsFile.json') : t('cli.couldNot', { error: err.message })); }
    // where its skills go: --skills global (your personal folders, the default) | repos (with --repos a,b) | none
    const to = args.skills === false ? 'none' : str(args.skills) || 'global';
    if (!['global', 'repos', 'none'].includes(to)) fail(t('cli.settingsUsage'));
    const repos = (str(args.repos) || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => (x.includes('/') || x.startsWith('~') ? path.resolve(x.replace(/^~(?=$|\/)/, os.homedir())) : x));
    let out;
    if (live) out = await api(`/v1/settings/import?skills=${to}&repos=${encodeURIComponent(repos.join(','))}`, raw);
    else { const store = openStore(); out = importSettings(store, raw, { skills: { to, repos } }); store.close(); }
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('settings.general.ioDone', out.applied));
    for (const x of out.installed || []) if (x.action !== 'same') console.log(`  ✓ ${t('cli.skillInstalled', { name: x.name, dir: tilde(x.dir) })}`);
    for (const x of out.skipped || []) console.log(`  ✖ ${x.what}: ${x.error}`);
    return;
  }
  fail(t('cli.settingsUsage'));
}

// The daily on demand, to be told the latest: what each one did since the last daily and what they are on
// (the team gathers at the table in the game too). --all: the company's, every department's.
async function cmdDaily() {
  if (!(await runningOffice())) fail(t('cli.noOfficeOpen', { base }));
  const office = str(args.office) || process.env.DEV_TEAM_OFFICE_OFFICE || 'main';
  const out = await api(args.all ? '/v1/standup' : `/v1/offices/${encodeURIComponent(office)}/standup`, {});
  if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
  console.log(out.text.replace(/\*\*/g, ''));
}

// `dev-team-office architecture` (also `map`): the company's architecture as an outline, in your language:
// each department with its repositories, their components and infrastructure, each project in the order a
// change goes, and the review. The same one the agents read with the MCP tool get_architecture (in
// English). From the running office, or from the database when it is not running. --json: the whole graph.
async function cmdArchitecture() {
  const { architecture, architectureText } = await import('../server/architecture.js');
  let g;
  if (await runningOffice()) {
    g = await api('/v1/architecture');
    if (!g?.ok) fail(t('cli.couldNot', { error: g?.error || t('cli.noAnswer') }));
  } else {
    const store = openStore();
    try { g = architecture(store, { name: (o) => o.name || t('offices.main'), areaName: (a) => a.name || t('areas.default') }); } finally { store.close(); }
  }
  if (args.json) return console.log(JSON.stringify({ nodes: g.nodes, edges: g.edges, findings: g.findings, stats: g.stats }, null, 2));
  console.log(architectureText(g, {
    say: (key, vars) => t(`arch.text.${key}`, vars),
    how: (h) => (has(`arch.text.how.${h}`) ? t(`arch.text.how.${h}`) : h),
    relHow: (h) => (has(`arch.how.${h}`) ? t(`arch.how.${h}`) : h),
    finding: (f) => (has(`arch.findings.${f.code}`) ? t(`arch.findings.${f.code}`, f.vars) : f.code),
  }));
}

// `dev-team-office engines …` and `themes …`: the engines that draw the office and the themes of its people
// (server/addons.js): which there are, the one that is on, installing one from a folder and taking it away; and, for
// whoever makes one, a new folder and the check of the contract. With the office open, it is told of the change.
async function cmdAddons(type) {
  const kind = `${type}s`;
  const [, sub = 'list', id, ...rest] = args._;
  const usage = () => fail(t('cli.addonsUsage', { kind }));
  const live = await runningOffice();
  const store = openStore();
  try {
    const A = store.addons;
    const show = (x) => {
      const where = t(`cli.addons${x.base ? 'Base' : x.builtin ? 'Builtin' : 'Yours'}`);
      console.log(`${x.active ? '●' : x.installed ? '○' : '·'} ${x.icon} ${x.id.padEnd(14)} ${x.name}${x.version ? ` · v${x.version}` : ''} · ${where}${x.installed ? '' : ` · ${t('cli.addonsOut')}`}${x.error ? ` · ✖ ${x.error}` : ''}`);
      if (x.description) console.log(`    ${x.description}`);
    };
    const get = (name) => A.list(type, store.getPrefs()[type]).find((x) => x.id === name);
    const change = async (name, patch) => {
      if (live) return api(`/v1/${kind}/${encodeURIComponent(name)}`, patch, 'PUT');
      if (!A.ids(type).includes(name)) return { ok: false, error: t('addons.err.unknown', { id: name }) };
      const base = A.ids(type)[0], on = store.getPrefs()[type] === name;
      if (patch.installed === false) { if (on && name !== base) store.setPrefs({ [type]: base }); return A.uninstall(type, name); }
      if (patch.installed) return A.restore(type, name);
      if (patch.active && !A.installed(type, name)) return { ok: false, error: t('addons.err.notInstalled', { id: name }) };
      return patch.active || on ? store.setPrefs({ [type]: patch.active ? name : base }) : { ok: true };
    };
    const done = (out) => { if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') })); return out; };
    if (sub === 'list' || sub === 'ls') { A.list(type, store.getPrefs()[type]).forEach(show); return; }
    if (sub === 'on' || sub === 'use') { if (!id) usage(); done(await change(id, { active: true })); show(get(id)); return; }
    // off, without an id: the base one again
    if (sub === 'off') { const was = id || store.getPrefs()[type]; done(await change(was, { active: false })); show(get(store.getPrefs()[type])); return; }
    if (sub === 'install') {
      if (!id) usage();
      // a folder with its manifest, one that was set aside, or one of your sources' (dev-team-office marketplace)
      const folder = fs.existsSync(path.join(id, ADDON_MANIFEST[type])), known = !folder && A.ids(type).includes(id);
      const sources = folder || (known && !A.installed(type, id)) ? [] : store.marketplaces.having(type, id);
      if (sources.length > 1 && !rest[0]) fail(t('cli.marketWhich', { id, kind, list: sources.join(', ') }));
      const out = done(sources.length ? store.marketplaces.install(rest[0] || sources[0], type, id) : known ? await change(id, { installed: true }) : A.install(type, id));
      if (live && (sources.length || !known)) done(await api(`/v1/${kind}/scan`, {}));
      const name = known ? id : out.id;
      A.scan();
      console.log(t(out.updated ? 'cli.addonsUpdated' : 'cli.addonsInstalled', { id: name, kind }));
      show(get(name));
      return;
    }
    if (sub === 'uninstall' || sub === 'remove') { if (!id) usage(); done(await change(id, { installed: false })); console.log(t('cli.addonsUninstalled', { id })); return; }
    if (sub === 'new' || sub === 'create') {
      if (!id) usage();
      const { scaffold } = await import('../server/addon-kit.js');
      const out = done(scaffold(type, A.folder(type), id, { name: rest.join(' ') || undefined }));
      if (live) await api(`/v1/${kind}/scan`, {});
      console.log(t('cli.addonsNew', { id, kind, dir: tilde(out.dir) }));
      return;
    }
    if (sub === 'check') {
      const { checkAddon } = await import('../server/addon-kit.js');
      const dirs = !id ? [...A.found.values()].filter((x) => x.type === type).map((x) => x.dir) : [fs.existsSync(id) ? path.resolve(id) : A.found.get(`${type}:${id}`)?.dir || path.resolve(id)];
      let bad = 0;
      for (const dir of dirs) {
        const r = await checkAddon(type, dir);
        if (!r.ok) bad++;
        console.log(`${r.ok ? '✔' : '✖'} ${r.id}  ${tilde(dir)}`);
        for (const e of r.errors) console.log(`    ✖ ${e}`);
        for (const w of r.warnings) console.log(`    · ${w}`);
      }
      if (bad) process.exitCode = 1;
      return;
    }
    usage();
  } finally { store.close(); }
}
// `dev-team-office marketplace …`: the repositories and folders engines and themes are installed from (server/marketplaces.js)
async function cmdMarketplace() {
  const [, sub = 'list', ...words] = args._, what = words.join(' ');
  const usage = () => fail(t('cli.marketUsage'));
  const store = openStore();
  try {
    const M = store.marketplaces, lang = store.getPrefs().lang;
    const done = (out) => { if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') })); return out; };
    const show = (m) => {
      console.log(`${m.kind === 'git' ? '⇣' : '▸'} ${m.id}  ${m.name === m.id ? '' : `${m.name} · `}${m.kind === 'folder' ? tilde(m.source) : m.source}${m.error ? ` · ✖ ${m.error}` : ''}`);
      for (const x of m.items) console.log(`    ${x.icon} ${x.id.padEnd(14)} ${x.name}${x.version ? ` · v${x.version}` : ''} · ${t(`addons.state.${x.state}`, { v: x.installed })}${x.error ? ` · ✖ ${x.error}` : ''}`);
    };
    if (sub === 'list' || sub === 'ls') { const all = M.list(lang); if (all.length) all.forEach(show); else console.log(t('cli.marketNone')); return; }
    if (sub === 'add') {
      if (!what) usage();
      const out = done(await M.add(what, { cwd: process.cwd() })), m = M.list(lang).find((x) => x.id === out.id);
      show(m);
      const first = m.items.find((x) => !x.error && x.state === 'new');
      if (first) console.log(t('cli.marketAdded', { kind: `${first.type}s`, id: first.id }));
      return;
    }
    if (sub === 'update') { for (const id of what ? [what] : M.list(lang).map((m) => m.id)) { done(await M.update(id)); show(M.list(lang).find((m) => m.id === id)); } return; }
    if (sub === 'remove' || sub === 'rm') { if (!what) usage(); done(M.remove(what)); console.log(t('cli.marketRemoved', { id: what })); return; }
    usage();
  } finally { store.close(); }
}

const ADDON_MANIFEST = { engine: 'engine.json', theme: 'theme.json' };

// `dev-team-office plugins …`: the persona plugins (server/plugins.js): which are there, on or off, the departments
// each one works in, its data, and its tools. Asks the running office; with it off, works on the database (the
// change is seen when it opens).
async function cmdPlugins() {
  const [, sub = 'list', id, ...rest] = args._;
  const live = await runningOffice();
  const local = async (fn) => {
    const { PluginHost } = await import('../server/plugins.js');
    const store = openStore();
    try { const host = new PluginHost({ store }); await host.discover(); return await fn(host, store); } finally { store.close(); }
  };
  const show = (x) => {
    const where = x.departments.length ? x.departments.join(', ') : t('cli.pluginsNowhere');
    console.log(`${x.enabled ? '●' : '○'} ${x.icon} ${x.id.padEnd(14)} ${x.name} · v${x.version}${x.builtin ? '' : ` · ${t('cli.pluginsYours')}`}${x.error ? ` · ✖ ${x.error}` : ''}`);
    console.log(`    ${t('cli.pluginsIn', { where: x.chosen ? where : `${where} (${t('cli.pluginsAuto', { kinds: x.kinds.join(', ') || '—' })})` })}${x.persona ? ` · ${x.persona.look.name}` : ''}`);
  };
  // a new plugin of yours, from the SDK's template, and the contract checked on a folder
  if (sub === 'new' || sub === 'create') {
    if (!id) fail(t('cli.pluginsUsage'));
    const { scaffold } = await import('../plugin-sdk/scaffold.js');
    const root = path.join(path.dirname(dbFile()), 'plugins');
    const out = scaffold(root, id, { name: rest.join(' ') || undefined });
    if (!out.ok) fail(t('cli.couldNot', { error: out.error }));
    console.log(t('cli.pluginsNew', { id, dir: out.dir.replace(os.homedir(), '~') }));
    return;
  }
  if (sub === 'check') {
    const { checkPlugin } = await import('../plugin-sdk/index.js');
    const { BUILTIN_DIR } = await import('../server/plugins.js');
    const mine = path.join(path.dirname(dbFile()), 'plugins');
    const dirs = id ? [fs.existsSync(id) ? path.resolve(id) : [mine, BUILTIN_DIR].map((d) => path.join(d, id)).find((d) => fs.existsSync(d)) || path.resolve(id)]
      : [BUILTIN_DIR, mine].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => path.join(d, x.name)) : []));
    let bad = 0;
    for (const dir of dirs) {
      const r = await checkPlugin(dir);
      if (!r.ok) bad++;
      console.log(`${r.ok ? '✔' : '✖'} ${path.basename(dir)}  ${dir.replace(os.homedir(), '~')}`);
      for (const e of r.errors) console.log(`    ✖ ${e}`);
      for (const w of r.warnings) console.log(`    · ${w}`);
    }
    if (bad) process.exit(1);
    return;
  }
  if (sub === 'list' || sub === 'ls') {
    const list = live ? (await api('/v1/plugins'))?.plugins : await local(async (h) => h.list());
    if (!list?.length) { console.log(t('cli.pluginsNone')); return; }
    list.forEach(show);
    return;
  }
  const put = async (patch) => {
    if (!id) fail(t('cli.pluginsUsage'));
    const out = live ? await api(`/v1/plugins/${encodeURIComponent(id)}`, patch, 'PUT') : await local(async (h, store) => {
      if (!h.found.has(id)) return { ok: false, error: t('plugin.err.unknown', { id }) };
      if (patch.departments !== undefined) { const r = h.setDepartments(id, patch.departments); if (!r.ok) return r; }
      if (patch.enabled !== undefined) store.savePlugin(id, { enabled: patch.enabled });
      return { ok: true, plugin: h.list().find((x) => x.id === id) };
    });
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    show(out.plugin);
  };
  if (sub === 'on' || sub === 'enable') return put({ enabled: true });
  if (sub === 'off' || sub === 'disable') return put({ enabled: false });
  if (sub === 'departments' || sub === 'in') return put({ departments: !rest.length || rest[0] === 'auto' ? null : rest.flatMap((x) => x.split(',')).filter(Boolean) });
  if (sub === 'purge') {
    if (!id) fail(t('cli.pluginsUsage'));
    const out = live ? await api(`/v1/plugins/${encodeURIComponent(id)}/data`, undefined, 'DELETE') : await local(async (h) => h.purge(id));
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.pluginsPurged', { id, n: out.dropped.length }));
    return;
  }
  if (sub === 'tools') {
    if (!live) fail(t('cli.noOfficeOpen', { base }));
    const out = await api('/v1/plugins/tools');
    for (const x of out?.tools || []) console.log(`${x.name.padEnd(22)} ${x.plugin.padEnd(12)} ${x.title}`);
    return;
  }
  // a plugin's tool, by its name: `plugins run import_youtube url=https://…` (or --json '{…}')
  if (sub === 'run') {
    if (!id) fail(t('cli.pluginsUsage'));
    if (!live) fail(t('cli.noOfficeOpen', { base }));
    let input = {};
    if (args.json) { try { input = JSON.parse(String(args.json)); } catch { fail(t('cli.configJson', { key: '--json' })); } }
    for (const kv of rest) { const at = kv.indexOf('='); if (at > 0) input[kv.slice(0, at)] = kv.slice(at + 1); }
    const out = await api(`/v1/plugins/tools/${encodeURIComponent(id)}`, { args: input, from: 'CLI' }, 'POST', { timeout: 20 * 60_000 });
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(out.text);
    return;
  }
  fail(t('cli.pluginsUsage'));
}

/** A file or a URL into the archive (a URL a plugin takes, like a YouTube playlist's: its transcripts). */
async function cmdArchiveImport(ref) {
  if (!ref) fail(t('cli.archiveUsage'));
  const live = await runningOffice();
  const office = str(args.office) || null;
  const tags = str(args.tags) || undefined;
  const isUrl = /^https?:\/\//i.test(ref) || /^[\w-]{11}$/.test(ref) || /^(PL|UU|LL|FL|OL|RD)[\w-]{10,}$/.test(ref);
  let body;
  if (isUrl) body = { url: ref };
  else {
    const file = path.resolve(ref.replace(/^~(?=$|\/)/, os.homedir()));
    if (!fs.existsSync(file)) fail(t('cli.couldNot', { error: `${tilde(file)}: ENOENT` }));
    const buf = fs.readFileSync(file);
    body = /\.(pdf|docx|odt|rtf|epub)$/i.test(file) ? { name: path.basename(file), base64: buf.toString('base64') } : { name: path.basename(file), text: buf.toString('utf8') };
  }
  let out;
  // a playlist's transcripts take a while (one request per video): up to 20 minutes
  if (live) out = await api('/v1/knowledge/import', { ...body, office, tags, from: 'CLI' }, 'POST', { timeout: 20 * 60_000 });
  else {
    const { fromFile, fromUrl } = await import('../server/ingest.js');
    const { PluginHost } = await import('../server/plugins.js');
    const store = openStore();
    const archive = new Archive({ store, registry: null });
    const plugins = new PluginHost({ store, services: { archive } });
    try {
      // a URL a plugin that is on takes (a YouTube playlist's), with the plugins started here; else the page
      if (isUrl) { await plugins.start(); out = await plugins.importUrl(ref, { office, tags: tags ? tags.split(',') : [], from: 'CLI' }); }
      if (!out) {
        const doc = isUrl ? await fromUrl(ref) : fromFile(body);
        out = doc.ok ? archive.save({ kind: 'doc', title: doc.title, body: doc.text, origin: doc.origin, office: office && store.findOffice(office)?.id, tags }, { source: 'CLI' }) : doc;
      }
    } finally { await plugins.stop(); store.close(); }
  }
  if (!out?.ok && !out?.missing?.length) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
  if (out.entry) { console.log(t('cli.archiveImported', { id: out.entry.id, title: out.entry.title })); return; }
  console.log(t('cli.importedMany', { n: out.saved.filter((x) => x.action !== 'there').length, there: out.saved.filter((x) => x.action === 'there').length, missing: out.missing.length }));
  for (const x of out.missing) console.log(t('cli.importedMissing', { title: x.title, min: Math.round((x.seconds || 0) / 60) }));
  for (const x of out.failed) console.log(`  ✖ ${x.title}: ${x.error}`);
}

// `dev-team-office archive import|article`: a document into the archive; an article asked of R&D.
async function cmdArchive() {
  const [, sub, ref, ...rest] = args._;
  if (sub === 'import') return cmdArchiveImport(ref);
  if (sub === 'article') {
    if (!ref) fail(t('cli.archiveUsage'));
    if (!(await runningOffice())) fail(t('cli.noOfficeOpen', { base }));
    const out = await api('/v1/knowledge/generate', { kind: 'article', tag: ref, text: rest.join(' ').trim() || undefined, from: 'CLI' });
    if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
    console.log(t('cli.articleAsked'));
    return;
  }
  fail(t('cli.archiveUsage'));
}

// `dev-team-office activity`: what happened in the office (server/activity.js): the work by department, role, tool
// and expert, where it fails, what you used and what you never touched. --json: as it is.
async function cmdActivity() {
  const days = Number(args.days) || 30;
  if (!(await runningOffice())) fail(t('cli.activityOff'));
  const out = await api(`/v1/activity?days=${days}`);
  if (!out?.ok) fail(t('cli.couldNot', { error: out?.error || t('cli.noAnswer') }));
  if (args.json) { const { text, ok, ...data } = out; console.log(JSON.stringify(data, null, 2)); return; }
  console.log(out.text);
}

// `dev-team-office e2e -- <command>`: the end-to-end tests with the office watching: its Playwright
// reporter in their environment, and the trace on when the command is Playwright's (server/e2e.js).
async function cmdE2e() {
  const cmd = args.rest.length ? args.rest : args._.slice(1);
  if (!cmd.length) fail(t('cli.e2eUsage'));
  const { e2eReporter } = await import('../integrations/common/devteam.mjs');
  const { e2eCommand } = await import('../server/e2e.js');
  const reporter = e2eReporter();
  if (!reporter) fail(t('cli.e2eNoReporter'));
  if (!(await runningOffice())) console.error(t('cli.e2eNoOffice', { base }));
  const argv = e2eCommand(cmd);
  const { spawn } = await import('node:child_process');
  const child = spawn(argv[0], argv.slice(1), { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, PW_TEST_REPORTER: reporter, DEV_TEAM_OFFICE_URL: base } });
  child.on('error', (err) => fail(err.message));
  child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
}

// `dev-team-office relay`: the antenna's relay (integrations/relay/relay.mjs), to run on a machine on the internet:
// Claude Duet connects to it as a remote MCP connector, remote sessions send it their hooks, and the office takes
// it all from the inside (a `relay` cable in the switch). `relay keys` makes its three keys and says where each goes.
async function cmdRelay() {
  const { serveRelay, newKey } = await import('../integrations/relay/relay.mjs');
  const sub = args._[1];
  if (sub === 'keys') {
    const url = String(args.url || 'https://relay.example.com').replace(/\/+$/, '');
    const keys = { office: newKey(), connector: newKey(), events: newKey() };
    return console.log(t('cli.relayKeys', { url, ...keys, ref: '${DTO_RELAY_OFFICE_KEY}' }));
  }
  if (sub && sub !== 'serve') fail(t('cli.relayUsage'));
  const env = process.env;
  const keys = { office: env.DTO_RELAY_OFFICE_KEY, connector: env.DTO_RELAY_CONNECTOR_KEY, events: env.DTO_RELAY_EVENTS_KEY };
  if (!keys.office || !keys.connector || !keys.events) fail(t('cli.relayNoKeys'));
  const r = await serveRelay({ port: Number(args.port || env.PORT) || 8787, host: args.host || env.HOST || '0.0.0.0', keys, log: args.quiet ? () => {} : (line) => console.log(`${new Date().toISOString()} ${line}`) });
  console.log(t('cli.relayListening', { url: r.url }));
  const stop = () => r.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

// The MCP server (stdio): Claude Code, Codex, OpenCode, Gemini or Cursor register it via `setup`.
async function cmdMcp() {
  const { runMcp, startOfficeDetached } = await import('../server/mcp.js');
  await runMcp({
    base, socket: process.env.DEV_TEAM_OFFICE_SOCKET || socket, version: VERSION, openStore,
    startOffice: () => startOfficeDetached({ port: args.port || process.env.DEV_TEAM_OFFICE_PORT }),
  });
  process.exit(0);
}

// ---------------------------------------------------------------- main

const HELP = () => t('cli.help', { version: VERSION, port: DEFAULT_PORT, host: DEFAULT_HOST });
if (args.help) { console.log(HELP()); process.exit(0); }
if (args.version) { console.log(VERSION); process.exit(0); }

const commands = {
  open: () => cmdOpen({ game: !!args.game }), game: () => cmdOpen({ game: true }), monitor: () => cmdOpen(), serve: cmdServe, start: cmdStart, stop: cmdStop, restart: () => (args['if-outdated'] || args['if-running'] ? cmdRefresh() : cmdRestart()), watch: () => cmdWatch(args._[1]), status: cmdStatus,
  demo: cmdDemo, send: cmdSend, task: cmdTask, tasks: cmdTasks, install: cmdSetup, setup: cmdSetup, uninstall: cmdUninstall, doctor: cmdDoctor, update: cmdUpdate, agents: cmdAgents, offices: cmdOffices, departments: cmdOffices, character: cmdCharacter, bodies: cmdBodies, body: cmdBodies, config: cmdConfig,
  pane: cmdPane, follow: cmdFollow, join: cmdJoin, prompt: cmdPrompt, team: cmdTeam, mcp: cmdMcp, btw: cmdBtw, daily: cmdDaily, standup: cmdDaily, architecture: cmdArchitecture, map: cmdArchitecture, e2e: cmdE2e, plugins: cmdPlugins, plugin: cmdPlugins, engines: () => cmdAddons('engine'), engine: () => cmdAddons('engine'), marketplace: cmdMarketplace, marketplaces: cmdMarketplace, themes: () => cmdAddons('theme'), theme: () => cmdAddons('theme'), relay: cmdRelay, archive: cmdArchive, activity: cmdActivity, settings: cmdSettings, help: () => console.log(HELP()),
};
const cmd = commands[args._[0] || 'open'];
if (!cmd) fail(`${t('cli.unknownCommand', { cmd: args._[0] })}\n\n${HELP()}`);
cmd().catch((err) => fail(err.code === 'ERR_OFFICE_DB' ? err.message : err.stack || err.message));
