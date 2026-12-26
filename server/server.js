// Integration server: HTTP/JSON API + WebSocket, over TCP (localhost) and a Unix socket.
// Used by `npm start` (no interface) and the `dev-team-office` executable (with the office in the terminal).
//
// One instance is a company: it can hold several offices (teams or domains). Each viewer (the
// web, the terminal) watches one office at a time and receives only that office's data; the chosen
// one is saved in the settings. The settings (language, time zone, weather, herdr…) and each
// office's appearance are saved in the SQLite database.

import { agentConnections } from './connections.js';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from './ws.js';
import { Company } from './company.js';
import { runDemo, demoScript, piDemoScript } from './demo.js';
import { TaskHub, AGENT_LABEL } from './tasks.js';
import { ClaudeReach } from './reach.js';
import { AgentHealth } from './health.js';
import { PipelineHub } from './pipeline.js';
import { AgentRegistry } from './registry.js';
import { ClarifyDesk } from './clarify.js';
import { Compactor, claudeCompactEnv, syncClaudeCompact } from './compact.js';
import { lastTask, suggestLearnings, saveRetro, learningsOf } from './retro.js';
import { Narrator } from './narrator.js';
import { namedRepos, orderTarget } from './people.js';
import { Mine } from './mine.js';
import { Standup } from './standup.js';
import { exportSettings, importSettings } from './settings-io.js';
import { companyMap, detectComponents } from './components.js';
import { architecture, refreshArchitecture } from './architecture.js';
import { detectKind, suggestUses, orderParts, ARTIFACT_KINDS } from './systems.js';
import { autonomyOf } from './guides.js';
import { search as ragSearch, createEmbedder, createIndexer } from './rag.js';
import { fromFile, fromUrl } from './ingest.js';
import { addItems, archiveSchema, itemsOf } from './archive-items.js';
import { Sources } from './sources.js';
import { Antenna, officeStatus } from './antenna.js';
import { PluginHost } from './plugins.js';
import { ADDON_TYPES } from './addons.js';
import { characters, passersBy } from './cast.js';
import { AskDesk } from './asks.js';
import { Archive } from './archive.js';
import { setupDepartment, refreshDepartments } from './departments.js';
import { DirectiveDesk } from './directives.js';
import { LoopDesk, draftLoop } from './loops.js';
import { ConclusionLog } from './conclusions.js';
import { CurationDesk } from './curation.js';
import { expertOfTool, knownSkills, personalSkillAgent, readSkill, skillAgent, suggestExpertActions } from './experts.js';
import { ActivityLog, reportText } from './activity.js';
import { Intelligence } from './intelligence.js';
import { TriageDesk } from './triage.js';
import { E2EDesk } from './e2e.js';
import { knownResources, RESOURCE_KINDS } from './resources.js';
import { openStore, dbFile, MAIN_OFFICE, RELATION_HOWS } from './store.js';
import { inferRelations, explainInfra } from './explore.js';
import { Weather, findPlaces } from './weather.js';
import { Launchers } from './launchers.js';
import { PromptLedger } from './prompt-ledger.js';
import { Herdr, HERDR_KIND, paneRole, quote } from './herdr.js';
import { clip, normRole } from './roles.js';
import { SubPanes } from './subpanes.js';
import { ServiceHub } from './services.js';
import { PermissionDesk } from './permissions.js';
import { PromptHub } from './prompts.js';
import { defaultLook, setTheme } from '../public/sim.js';
import { exportCharacter, parseCharacter, changedLook } from '../public/character.js';
import { detectHarness, projectRoot, HARNESSES, which } from '../integrations/common/devteam.mjs';
import { t, setLanguage, getLanguage } from '../public/i18n.js';
import { zoneInfo, systemZone } from '../public/clock.js';
import { insideDir as inside, insideDir, realDir } from './paths.js';
import { provisionTeam } from '../bin/team.js';

export const VERSION = '0.35.0';
export const DEFAULT_PORT = 4317;
export const DEFAULT_HOST = '127.0.0.1';
const MAX_BODY = 16 * 1024 * 1024; // PostToolUse carries the tool's full result
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const CLI = fileURLToPath(new URL('../bin/dev-team-office.js', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.wasm': 'application/wasm' };
const WS_PATHS = new Set(['/v1/ws', '/ws']);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function defaultSocketPath() {
  return process.env.DEV_TEAM_OFFICE_SOCKET || path.join(os.homedir(), '.dev-team-office', 'office.sock');
}

// A task requested through the API does not choose an executable or arguments: only a registered
// agent (⚙ › Repositories) defines that, and it is used when sending it a prompt (/v1/agents/:id/prompt).
const publicTask = ({ launch, meta, ...task } = {}) => task;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/**
 * Starts the office. Rejects with code EADDRINUSE if the port is already taken.
 * @param db       the SQLite database: a path (~/.dev-team-office/office.db by default), ':memory:' or an open Store
 * @param weather  the weather outside (Open-Meteo): false to not query it, Weather options or an
 *                 instance (the same one for every office)
 * @param places   the city picker's search (Open-Meteo's geocoder): false to not query it, or
 *                 { fetch } (the tests); by default, unless DEV_TEAM_OFFICE_WEATHER=off
 * @param services the services left running in the background: a ServiceHub or its options (the tests)
 * @param herdr    true: if running inside herdr, opens agents in panes (the executable asks for it);
 *                 a Herdr instance (the tests); false/omitted: no herdr at all
 * @param mode     'terminal' (an interface lives in this process) or 'background' (`serve`): /v1/health
 *                 says it, so `update` knows whether it can bring the office back by itself
 * @returns {Promise<{company, office, url, socket, command, handleMessage, close, …}>}
 */
export async function startServer({ port = DEFAULT_PORT, host = DEFAULT_HOST, socket = defaultSocketPath(), log = () => {}, db, weather: weatherOpt, places: placesOpt, health: healthOpt, services: servicesOpt, herdr: herdrOpt, asks: asksOpt = {}, clarify: clarifyOpt = {}, launchers: launchersOpt = {}, rag: ragOpt = {}, standup: standupOpt = {}, mine: mineOpt = {}, loops: loopsOpt = {}, curation: curationOpt = {}, plugins: pluginsOpt = {}, claudeSettings = null, integrations = null, intelligence: intelOpt = {}, e2e: e2eOpt = {}, departments: deptOpt = {}, connections: connOpt = {}, sources: sourcesOpt = {}, antenna: antennaOpt = {}, permissions: permissionsOpt = {}, mode = 'terminal', outdatedAfter = 3000 } = {}) {
  const ownStore = !db || typeof db === 'string';
  const store = ownStore ? openStore(db || dbFile()) : db; // oficinas, agentes, ajustes e historial
  setLanguage(store.getPrefs().lang);
  // the graphic theme decides the cast's defaults (their names in the log and the texts, too)
  setTheme(store.getPrefs().theme);
  const company = new Company({ store });
  // Each session learns which subagent is which character from what its project's folder brings (the
  // project's subagents with their `role:`, their name or their description), even if its agent does not say.
  const rolesSeen = new Map();
  company.rolesFor = (cwd) => {
    if (!cwd || !fs.existsSync(cwd)) return null;
    const reg = store.listAgents().filter((a) => inside(cwd, a.path)).sort((a, b) => b.path.length - a.path.length)[0];
    const root = reg?.path || projectRoot(cwd);
    const hit = rolesSeen.get(root);
    if (hit && Date.now() - hit.at < 30_000) return hit.roles;
    let roles = null;
    try { roles = Object.fromEntries(detectHarness(root).subagents.filter((x) => x.scope === 'project' && x.role).map((x) => [x.name.toLowerCase(), x.role])); } catch { /* carpeta ilegible */ }
    rolesSeen.set(root, { at: Date.now(), roles });
    if (rolesSeen.size > 100) rolesSeen.delete(rolesSeen.keys().next().value);
    return roles;
  };
  // the folder's team changed (join installed one): it is read again and the sessions open there add it
  company.learnRoles = (dir) => {
    for (const k of [...rolesSeen.keys()]) if (inside(k, dir) || inside(dir, k)) rolesSeen.delete(k);
    const roles = company.rolesFor(dir) || {};
    for (const id of company.ids()) company.get(id).learnRoles(dir, roles);
    return roles;
  };
  const office = company.get(MAIN_OFFICE); // the main one (the one older clients used)
  const herdr = herdrOpt instanceof EventEmitter ? herdrOpt : herdrOpt === true ? new Herdr({ log }) : null;
  const officeUrl = () => `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}`;
  let socketPath = null;
  // the work log: one conclusion per finished task or run (server/conclusions.js)
  const conclusions = new ConclusionLog({ store });
  // can each agent work at all? (server/health.js): only the real office asks their CLIs
  const health = healthOpt || new AgentHealth();
  const hub = new TaskHub(company, { officeUrl: officeUrl(), store, herdr, prefs: () => store.getPrefs(), socket: null, conclusions, health });
  hub.officeName = (id) => company.info(id)?.name || '';
  // an event from a pane's agent says which session is in that pane: the task that opened it learns its session id
  const bindPaneSessions = (events, payload) => {
    const first = Array.isArray(payload) ? payload[0] || {} : payload || {};
    const pane = first.pane || first.herdr_pane;
    if (!pane || typeof pane !== 'string') return;
    for (const ev of events) if (ev.session && ev.session !== 'office') hub.paneSession(String(pane), ev.session);
  };
  const pipelines = new PipelineHub(company, hub, { store, conclusions });
  // the Claude Code sessions you have open (server/reach.js): what you send them, with their project's instructions on top
  const forClaude = (session) => {
    const task = hub.takeForClaude(session);
    if (!task) return null;
    const text = task.command || task.raw ? task.text : hub.brief(task.text, company.session(session)?.cwd, { office: task.office, scope: !!task.reads?.length, reads: task.reads, level: task.level });
    return { id: task.id, text, ...(task.command ? { command: task.command, args: task.args } : {}) };
  };
  const reach = hub.reach = new ClaudeReach({ take: forClaude });
  const registry = new AgentRegistry({ getAgents: () => store.listAgents(), hub, pipelines, office: company, prefs: () => store.getPrefs() });
  // side questions (btw) to each office's agent on duty
  const asks = new AskDesk({
    company, store, officeUrl,
    live: (duty) => {
      if (duty.harness !== 'claude-code' || !health.refusal('claude-code', duty.bin)) return null;
      const session = duty.sessionId && reach.has(duty.sessionId) ? duty.sessionId : reach.openIn(duty.cwd)?.session;
      return session ? async (text, title, office) => {
        const out = hub.submit({ text, title, agent: 'claude-code', session, office, from: t('events.you'), raw: true });
        const task = out.ok ? await hub.ended(out.task.id) : null;
        return task?.status === 'done' ? { answer: task.result } : { error: task?.detail || out.error };
      } : null;
    },
    ...asksOpt,
  });
  // a brief from you is reviewed first by the analyst: does it have everything? (server/clarify.js)
  // the agents installed here, and the relay of an instruction to the one you pick (server/launchers.js)
  const launchers = new Launchers({ hub, company, prefs: () => store.getPrefs(), ...launchersOpt });
  const clarify = new ClarifyDesk({ registry, store, company, ...clarifyOpt });
  const publicAsk = ({ id, office: o, agent, question, answer, status, error, from, forked, role, createdAt, updatedAt }) => ({ id, office: o, agent, question, answer, status, error, from, forked, role, createdAt, updatedAt });
  // the two floors that serve every office: the archive (the company's knowledge) and the executive one (directives)
  const archive = new Archive({ store, registry });
  // the prompts sent to agents go to the library too (kind "prompt": prompt, session and result)
  const promptLedger = new PromptLedger({ archive });
  hub.onTask = (task) => promptLedger.syncTask(task);
  for (const task of hub.tasks.values()) promptLedger.adopt(task); // the ones of before a restart
  launchers.ledger = promptLedger;
  // the archive as a RAG: its embeddings (optional) are made in the background after each save
  const embedder = createEmbedder(() => store.getPrefs(), ragOpt);
  const indexer = createIndexer(store, embedder);
  archive.on('saved', () => indexer.kick());
  // the departments made by an older version get this one's skills and expert actions (not the ones you changed)
  try { refreshDepartments({ store, archive, sources: ['the company', 'la empresa'] }); } catch (err) { log(`departments: ${err.message}`); }
  // the persona plugins (server/plugins.js): a character who brings a whole feature (YouTube's researcher), on or
  // off as you like. The office lends them what they work with; what they say and show goes out through here.
  // the switch's cables (server/sources.js): data sources you plug in, read raw by the agents, the plugins and you;
  // the plugins can bring kinds of their own
  let pluginsRef = null;
  const sources = new Sources({ store, drivers: () => pluginsRef?.sourceDrivers() || [], ...sourcesOpt });
  hub.sources = sources;
  const plugins = new PluginHost({
    store, log, ...pluginsOpt,
    services: {
      archive, registry, hub, company, sources,
      // a project registered by a plugin (the product owner's products): like POST /v1/agents
      register: (input) => {
        const out = store.createAgent(input);
        if (out.ok) { registry.changed(); out.agent = registry.target(out.agent.id); bus.emit('offices', company.list()); }
        return out;
      },
      broadcast: (msg) => broadcast(msg), say: (text) => say(text), floor: (where, kind, extra) => floor(where, kind, extra),
      base: () => `http://127.0.0.1:${port}`,
    },
  });
  // the tools you set up for a folder (its plugins' personas): what the agent launched there may use
  hub.allowsFor = (dir, harness) => plugins.allowsFor(dir, harness);
  pluginsRef = plugins;
  await plugins.start();
  // the daily standup, each morning in each office (and on demand)
  // how the daily's text names each one: "Diego (Backend)", with the office's names
  const personIn = (id, role) => {
    const look = { ...defaultLook(role), ...(store.getAppearance(id)?.[role] || {}) };
    return look.name ? `${look.name} (${look.title || t(`team.titles.${role}`, { g: look.sex })})` : role;
  };
  const standup = new Standup({ company, archive, store, hub, clarify, who: personIn, ...standupOpt });
  // what is yours: your private skills (in your personal folders) and your own tools (offered by the MCP)
  const mine = new Mine({ store, ...mineOpt });
  company.myToolRole = (name) => store.findMine('tool', name)?.config?.role || null;
  // the kind of artifact a file is in: the one you declared in a system (its deepest folder) or, otherwise,
  // the one detected in its component's folder or its repo (server/systems.js)
  let systemsSeen = { at: 0, list: [] };
  const systemsNow = () => { if (Date.now() - systemsSeen.at > 3000) systemsSeen = { at: Date.now(), list: store.listSystems() }; return systemsSeen.list; };
  company.kindFor = (cwd, file) => {
    const abs = file ? path.resolve(cwd || '/', String(file)) : cwd;
    if (!abs) return null;
    let best = null;
    for (const s of systemsNow()) for (const p of s.parts) {
      const f = p.path ? path.join(p.project, p.path) : p.project;
      if (insideDir(abs, f) && (!best || f.length > best.f.length)) best = { f, kind: p.kind };
    }
    if (best && best.kind !== 'other') return best.kind;
    const reg = store.listAgents().filter((a) => insideDir(abs, a.path)).sort((a, b) => b.path.length - a.path.length)[0];
    const root = reg?.path || (cwd && fs.existsSync(cwd) ? projectRoot(cwd) : null);
    if (!root) return null;
    const comp = detectComponents(root).find((c) => insideDir(abs, path.join(root, c.path)));
    const kind = comp?.kind && comp.kind !== 'other' ? comp.kind : detectKind(root);
    return kind === 'other' ? null : kind;
  };
  // the subject matter experts (server/experts.js): when an agent uses their skill, they come
  let expertsSeen = { at: 0, list: [] };
  const expertsNow = () => { if (Date.now() - expertsSeen.at > 3000) { try { expertsSeen = { at: Date.now(), list: store.listExperts() }; } catch { /* closing */ } } return expertsSeen.list; };
  // a plugin's persona is the expert of its skill while the plugin is on (she works at her own desk)
  company.expertFor = (tool, input) => expertOfTool([...plugins.personas(), ...expertsNow()], tool, input);
  const expertsChanged = () => { expertsSeen = { at: 0, list: [] }; bus.emit('experts'); };
  // the model the office leans on for judgment (⚙ › Models): the impact of an order (server/intelligence.js)
  // the activity log (server/activity.js): what you use, what the agents work on, what the models are asked
  const activity = new ActivityLog({ store });
  const onUsage = (u) => activity.model({ what: u.what, units: u.units });
  const intel = new Intelligence({ getPrefs: () => store.getPrefs(), onUsage, ...intelOpt });
  const intelModel = intel;
  // the lightweight triage of direct prompts when the words are ambiguous (server/triage.js)
  const triage = new TriageDesk({ intelligence: intel });
  // the narrator: a fast model of yours (prefs.narrator) or the rules, from the real log (server/narrator.js)
  const narrator = new Narrator({ model: new Intelligence({ getPrefs: () => store.getPrefs(), onUsage, ...intelOpt, prefKey: 'narrator' }), company });
  const directives = new DirectiveDesk({ store, registry, hub, pipelines, archive, company, intel });
  // the words of a department's plugins' duties (YouTube's researcher: a playlist, a YouTube video) send it the orders that say them
  directives.duties = (id) => plugins.dutyWords(id);
  // a plugin that needs the impact map of what the user asks (the head of product talks to the manager)
  plugins.services.directives = directives;
  // …or that tells a question from work, and answers the question without a task (the product owners)
  Object.assign(plugins.services, { triage, launchers });
  // the projects' loops: steps with success criteria, worked through on their own (server/loops.js)
  const { autostart: loopsStart = true, architecture: loopsArch, ...loopsRest } = loopsOpt;
  const architectureMonitor = loopsStart ? { refresh: () => refreshArchitecture(store), ...(loopsArch || {}) } : null;
  const loops = new LoopDesk({ store, registry, hub, pipelines, company, archive, architecture: architectureMonitor, ...loopsRest });
  // the office's own knowledge loop (server/curation.js): idle, it proposes knowledge and guidelines
  const { autostart: curationStart = true, ...curationRest } = curationOpt;
  const curation = new CurationDesk({ store, company, archive, hub, pipelines, intelligence: intel, ...curationRest });
  if (curationStart) curation.start();
  // the end-to-end tests, watched (server/e2e.js): what the Playwright reporter tells, with its traces
  const e2e = new E2EDesk({ store, company, dir: e2eOpt.dir || (store.file && store.file !== ':memory:' ? path.join(path.dirname(store.file), 'e2e-runs') : null), ...e2eOpt });
  if (loopsStart) loops.start();
  // the systems (server/systems.js), as the viewers see them: their order, their team and each artifact's repo
  const systemsPublic = () => {
    const agents = store.listAgents();
    return store.listSystems().map((s) => {
      const order = orderParts(s.parts);
      return {
        ...s, officeName: company.info(s.office)?.name || '', order: order.ok ? order.order : s.parts.map((p) => p.name),
        parts: s.parts.map((p) => { const a = agents.find((x) => x.path === p.project); return { ...p, target: a?.id || null, repo: a?.name || path.basename(p.project), owner: a?.office || null, shared: !!a && a.office !== s.office }; }),
      };
    });
  };
  const systemsChanged = () => { systemsSeen = { at: 0, list: [] }; bus.emit('systems'); };
  /** The areas with their projects (ids), the default one first. */
  const areasPublic = () => {
    const offices = store.listOffices();
    return store.listAreas().map((a) => ({ ...a, name: a.name || t('areas.default'), custom: !!a.name, projects: offices.filter((o) => o.area === a.id).map((o) => o.id) }));
  };
  const startedAt = Date.now();
  const bus = new EventEmitter(); // changes the interfaces see: settings, appearance, weather, offices, log
  const prefs = () => store.getPrefs();
  const view = () => prefs().view.office;
  const valid = (id) => (id && company.has(id) ? id : view());
  const say = (text, extra = {}) => { log(text); bus.emit('log', { ts: Date.now(), kind: 'server', text, ...extra }); };

  // ---------- the weather outside, per office (the ones in the same city share it) ----------

  const weatherShared = weatherOpt instanceof EventEmitter ? weatherOpt : null;
  weatherShared?.on('change', (cur) => { for (const oid of company.ids()) bus.emit('weather', oid, cur); });
  weatherShared?.start();
  const weathers = new Map(); // where → Weather
  const weatherKey = (id) => company.locationOf(id) || process.env.DEV_TEAM_OFFICE_LOCATION || company.zoneOf(id);
  function weatherOf(id) {
    if (weatherOpt === false || !prefs().weather) return null;
    if (weatherShared) return weatherShared;
    const key = weatherKey(id);
    let w = weathers.get(key);
    if (!w) {
      const tz = company.zoneOf(id), z = zoneInfo(tz);
      const own = company.locationOf(id) || process.env.DEV_TEAM_OFFICE_LOCATION;
      // without its own location: the coordinates of its time zone's city (no geocoding)
      w = new Weather({ log: (m) => say(m), ...(weatherOpt || {}), timezone: tz, location: own || (Number.isFinite(z.lat) ? `${z.lat},${z.lon}` : undefined), place: own ? undefined : z.city });
      w.on('change', (cur) => { for (const oid of company.ids()) if (weatherKey(oid) === key) bus.emit('weather', oid, cur); });
      weathers.set(key, w);
      w.start();
    }
    return w;
  }
  /** After changing zones, locations or the weather setting: drops the ones no longer used and notifies. */
  function refreshWeather() {
    const used = new Set(prefs().weather && weatherOpt !== false && !weatherShared ? company.ids().map(weatherKey) : []);
    for (const [key, w] of weathers) if (!used.has(key)) { w.stop(); weathers.delete(key); }
    for (const id of company.ids()) bus.emit('weather', id, weatherOf(id)?.current || null);
  }

  /** An office's full state, for a viewer watching it. */
  const fullState = (id = view()) => {
    id = valid(id);
    const p = pipelines.snapshot(id);
    return {
      ...company.get(id).snapshot(), ...hub.snapshot(id), pipelines: p.runs, projects: p.projects, targets: registry.targets(id),
      appearance: store.getAppearance(id), weather: weatherOf(id)?.current || null,
      office: company.info(id), offices: company.list(), prefs: prefs(), herdr: herdr ? herdr.status() : { available: false, panes: [] },
      asks: asks.list(id, 10), clarifications: clarify.list(id), services: services.list(id), prompts: promptsOf(id),
      directives: directives.list(), archive: archive.snapshot(), plugins: plugins.list(), engines: engines(), themes: themes(), overview: overview(), systems: systemsPublic(), loops: loops.list(), experts: store.listExperts(), e2e: e2e.list(),
      suggestions: curation.list({ office: id }), workLog: store.listWorkLog({ office: id, limit: 20 }),
    };
  };

  /**
   * What the executive floor sees of each office: who is working, who waits for you, what is running,
   * and its health: errors in the last hour, the context left of its agents (the lowest) and how long
   * it has been waiting for you → 'ok' | 'warn' | 'bad'.
   */
  function overview() {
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
  let stopDemo = null;

  // ---------- the services an agent leaves running in the background (server/services.js) ----------

  const services = servicesOpt instanceof ServiceHub ? servicesOpt : new ServiceHub(servicesOpt || {});
  services.start();
  company.on('raw', (id, raw, ev) => services.observe(id, raw, ev || {}));
  // the log tells it: who started it, and when it stopped
  const serviceNews = (kind) => (s) => company.ingest('office', { session: s.session || 'office', office: s.office, kind, role: s.role, text: s.name, service: s.id });
  services.on('up', serviceNews('service_up'));
  services.on('down', serviceNews('service_down'));

  /** Inside herdr: a pane below the agent's that follows the service's log (`tail -F`). */
  async function serviceTerminal(s) {
    if (!herdr?.available) return { ok: false, status: 409, error: t('err.noHerdr') };
    if (!s.log) return { ok: false, status: 409, error: t('err.serviceNoLog') };
    const from = company.paneOfSession?.(s.session) || herdr.pane;
    const { pane } = await herdr.launchCommand({
      command: `tail -n 200 -F ${quote(s.log)}`, cwd: s.cwd || undefined, from, direction: 'down', ratio: 0.35,
      office: s.office, role: s.role, title: clip(`📜 ${s.name}`, 60), kind: 'logs',
    });
    return { ok: true, pane };
  }

  // ---------- herdr: the agents in panes, and the panes they open ----------

  function trackPane(info) {
    if (!info?.pane) return;
    company.bindPane(info.pane, info.office || MAIN_OFFICE);
    // the agent's pane, or a subagent's: its own events tell its activity
    if (info.main || info.kind === 'sub' || info.kind === 'logs') return;
    company.ingest('herdr', { session: 'office', office: info.office || MAIN_OFFICE, kind: 'pane_open', pane: info.pane, role: info.role, text: info.title, agent: info.agent });
  }
  herdr?.on('open', (p) => {
    trackPane(p);
    say(t('herdr.opened', { pane: p.pane, title: p.title, office: company.info(p.office || MAIN_OFFICE)?.name || '' }), { office: p.office, pane: p.pane });
    bus.emit('herdr', herdr.status());
  });
  herdr?.on('close', (p) => {
    if (p.kind === 'sub') subPanes?.forget(p.pane);
    if (!p.main && p.kind !== 'sub' && p.kind !== 'logs') company.ingest('herdr', { session: 'office', office: p.office || MAIN_OFFICE, kind: 'pane_close', pane: p.pane, role: p.role, text: p.title });
    if (p.taskId) hub.paneSettled(p.pane);
    say(t('herdr.closed', { pane: p.pane, title: p.title }), { office: p.office, pane: p.pane });
    bus.emit('herdr', herdr.status());
  });
  herdr?.on('state', (p, status, was) => {
    if (was === 'working' && ['idle', 'done'].includes(status)) hub.paneSettled(p.pane);
    if (!p.main && p.kind !== 'logs') company.ingest('herdr', { session: 'office', office: p.office || MAIN_OFFICE, kind: 'pane_state', pane: p.pane, role: p.role, text: p.title, state: status });
    bus.emit('herdr', herdr.status());
  });
  // a pane an agent opened on its own, in a project's folder: the office adopts it
  herdr?.on('discover', (d) => {
    const parent = [...herdr.tracked.values()].find((x) => x.cwd && (inside(d.cwd, x.cwd) || inside(x.cwd, d.cwd)));
    herdr.track(d.pane, { office: parent?.office || company.officeForPath(d.cwd) || MAIN_OFFICE, role: paneRole({ agent: d.agent, title: d.title }), title: d.title, agent: d.agent, kind: d.agent ? 'agent' : 'command', cwd: d.cwd });
  });
  herdr?.start({ isProject: (cwd) => !!company.officeForPath(cwd) });

  // ---------- what the agents ask you on their screens: permissions and questions (server/prompts.js) ----------

  const prompts = new PromptHub({
    herdr: herdr?.available ? herdr : null,
    officeOf: (pane, cwd) => herdr?.tracked.get(pane)?.office || company.route({ pane, cwd }),
  });
  herdr?.on('screens', (screens) => prompts.round(screens));
  // herdr names Claude Code `claude`; the office, `claude-code`
  const harnessOf = (agent) => (agent === 'claude' ? 'claude-code' : agent || null);
  const publicPrompt = ({ id, rev, pane, session, agent, cwd, office: o, question, summary, options, cursor, since, no }) => ({ id, rev, pane, ...(session ? { session, no } : {}), agent: harnessOf(agent), cwd: cwd || null, project: cwd ? path.basename(cwd) : null, office: o, question, summary, options, cursor, since });
  // what a Claude Code session asks you, through its hook: in any terminal and in the desktop app (server/permissions.js)
  const permissions = new PermissionDesk({ officeOf: (p) => company.route({ session: p.session_id, pane: p.herdr_pane, cwd: p.cwd }), ...permissionsOpt });
  const promptsOf = (id) => {
    const asked = permissions.list(valid(id));
    // the same question read from its herdr pane is shown once
    return [...asked, ...prompts.list(valid(id)).filter((q) => !asked.some((a) => a.herdrPane && a.herdrPane === q.pane))].sort((a, b) => a.since - b.since).map(publicPrompt);
  };
  // a new question: the manager goes to your desk (the PO's) to ask, unless the agent's own event
  // (Claude Code's permission hook) has just sent him
  const lastWaiting = new Map(); // office → when its last 'waiting' came
  company.on('event', (id, ev) => { if (ev.kind === 'waiting') lastWaiting.set(id, Date.now()); });
  prompts.on('new', (q) => {
    if (Date.now() - (lastWaiting.get(q.office) || 0) < 20_000) return;
    // the session of that pane's agent (if its events said which pane it is in) waits for you
    const session = [...company.sessionPane].find(([, pane]) => pane === q.pane)?.[0] || 'office';
    const agent = AGENT_LABEL[harnessOf(q.agent)] || q.agent || t('prompts.theAgent');
    company.ingest('herdr', { session, office: q.office, kind: 'waiting', text: t('prompts.waiting', { agent, summary: q.summary || '' }) });
  });

  // the question left (you answered it, here or in its pane): whoever waited on it stops waiting for you.
  // Otherwise the session stayed "waiting" until its agent's next event, and the banner (with its sound)
  // came back asking you to answer in the terminal what was already answered.
  const waitedOn = (q, s) => s.id === 'office' || company.paneOfSession(s.id) === q.pane || (!!q.cwd && !!s.cwd && realDir(s.cwd) === realDir(q.cwd));
  const resume = (office, session) => company.ingest('herdr', { session, office, kind: 'resumed' });
  prompts.on('gone', (q) => {
    if (!company.has(q.office)) return;
    for (const s of company.get(q.office).sessions.values()) if (s.status === 'waiting' && waitedOn(q, s)) resume(q.office, s.id);
  });
  permissions.on('gone', (q) => {
    const s = company.has(q.office) ? company.get(q.office).sessions.get(q.session) : null;
    if (s?.status === 'waiting' && !permissions.list().some((a) => a.session === q.session)) resume(q.office, q.session);
  });
  // the agent's own notice of that question may arrive after you answered it: it is already answered
  company.on('event', (id, ev) => {
    if (ev.kind !== 'waiting' || ev.subId) return;
    const s = company.get(id).sessions.get(ev.session);
    const q = s && prompts.justAnswered().find((x) => x.office === id && waitedOn(x, s) && !prompts.list(id).some((p) => p.pane === x.pane));
    if (q) queueMicrotask(() => { if (s.status === 'waiting') resume(id, s.id); });
  });

  /** Your answer, pressed in the agent's pane: `option` (its number from 0) or `cancel`, for the question `rev` you saw. */
  async function answerPrompt(id, { rev, option, cancel } = {}) {
    const refused = (out) => ({ ...out, error: t(out.reason === 'option' ? 'err.promptOption' : out.status === 404 ? 'err.promptGone' : 'err.promptChanged') });
    if (permissions.get(id)) {
      const out = permissions.answer(id, { rev, option: option === undefined ? undefined : Number(option), cancel: cancel === true });
      if (!out.ok) return refused(out);
      if (!out.more) say(t(out.answer ? 'prompts.perm.answered' : 'prompts.perm.denied', { answer: out.answer || '' }));
      return out;
    }
    if (!herdr?.available) return String(id).startsWith('q-') ? { ok: false, status: 409, error: t('err.noHerdr') } : { ok: false, status: 404, error: t('err.promptGone') };
    if (!prompts.get(id)) return { ok: false, status: 404, error: t('err.promptGone') };
    try {
      const out = await prompts.answer(id, { rev, option: option === undefined ? undefined : Number(option), cancel: !!cancel });
      if (out.ok) say(t(out.answer ? 'prompts.answered' : 'prompts.cancelled', { answer: out.answer || '', pane: out.pane }), { pane: out.pane });
      if (!out.ok) return refused(out);
      return out;
    } catch (err) {
      return { ok: false, status: 500, error: t('err.herdrFailed', { error: err.message }) };
    }
  }

  // each subagent, in its pane (`dev-team-office follow`): its start opens it, its end closes it
  const subPanes = herdr ? new SubPanes({
    herdr, company, log: say,
    command: [process.execPath, CLI],
    env: () => ({ DEV_TEAM_OFFICE_URL: officeUrl() }),
    enabled: () => prefs().herdr.subagents !== false,
    who: (id, role) => store.getAppearance(id)?.[role]?.name || defaultLook(role)?.name || '',
    // a subagent that is over without having said so (its pane is gone, or its own process ended):
    // the office stops waiting for it, as if it had reported its end
    onEnded: (e, why) => {
      say(t(why === 'stale' ? 'herdr.subagentStale' : 'herdr.subagentOver', { title: e.title || e.role || e.subId }), { office: e.office, pane: e.pane });
      company.ingest('herdr', { session: e.session, office: e.office, kind: 'subagent_end', subId: e.subId, role: e.role, text: e.title });
    },
  }) : null;
  company.on('event', (id, event) => subPanes?.onEvent(id, event));

  /**
   * When the office opens inside herdr: the agent, in a new pane. Which one? The one in the settings
   * (⚙ › Terminal); on automatic, the registered agent of the folder where the office was opened, or
   * the CLI that folder has configured (or the first one installed).
   */
  async function launchStartAgent({ cwd = process.cwd(), agent: wanted } = {}) {
    if (!herdr?.available) return { ok: false, error: t('err.noHerdr') };
    const choice = wanted || prefs().herdr.startAgent;
    if (choice === 'none') return { ok: false, skipped: true };
    const installed = (h) => !!which(h === 'claude-code' && process.env.DEV_TEAM_OFFICE_CLAUDE_BIN || HARNESSES[h].bin);
    let a = choice && choice !== 'auto' ? store.getAgent(choice) || null : null;
    if (!a && ['claude-code', 'claude', 'pi', 'opencode', 'codex'].includes(choice)) a = { name: path.basename(cwd), path: cwd, harness: choice === 'claude' ? 'claude-code' : choice };
    if (!a) a = store.listAgents().filter((x) => inside(cwd, x.path)).sort((x, y) => y.path.length - x.path.length)[0] || null;
    if (!a) {
      const d = detectHarness(cwd);
      const harness = [...d.harnesses, 'claude-code', 'pi', 'opencode', 'codex'].find(installed);
      if (!harness) return { ok: false, error: t('herdr.noAgent') };
      a = { name: d.name || path.basename(cwd), path: cwd, harness };
    }
    if (!installed(a.harness) && !a.bin) return { ok: false, error: t('err.notInstalled', { bin: HARNESSES[a.harness]?.bin || a.harness }) };
    const where = a.office || company.officeForPath(a.path) || view();
    const label = `${AGENT_LABEL[a.harness] || a.harness} · ${a.name}`;
    const who = { id: a.id || null, name: a.name, harness: a.harness, path: a.path, office: where };
    // already open in this workspace, in its folder (the office restarted, or you opened it yourself): it is
    // followed, not opened again (every restart used to add one more pane with the same agent)
    const kind = HERDR_KIND[a.harness] || a.harness;
    // (a failed listing is asked again: an answer missing for a moment must not open a second agent)
    const panes = await herdr.list().catch(() => new Promise((r) => setTimeout(r, 400)).then(() => herdr.list()).catch(() => []));
    const open = panes.find((p) => p.agent === kind && p.pane_id !== herdr.pane && [p.foreground_cwd, p.cwd].some((d) => d && inside(d, a.path)));
    if (open) {
      const p = herdr.track(open.pane_id, { office: where, role: 'manager', title: label, agent: a.harness, kind: 'agent', cwd: a.path });
      p.main = true;
      return { ok: true, pane: open.pane_id, reused: true, agent: who };
    }
    const env = { DEV_TEAM_OFFICE_URL: officeUrl(), DEV_TEAM_OFFICE_OFFICE: where, ...(socketPath ? { DEV_TEAM_OFFICE_SOCKET: socketPath } : {}), ...(a.harness === 'claude-code' ? claudeCompactEnv(prefs()) : {}) };
    try {
      const out = await herdr.launchAgent({ harness: a.harness, cwd: a.path, bin: a.bin, args: a.args || [], env, direction: prefs().herdr.direction, office: where, officeName: company.info(where)?.name || '', role: 'manager', title: label, label });
      const p = herdr.tracked.get(out.pane);
      if (p) p.main = true;
      return { ok: true, pane: out.pane, agent: who };
    } catch (err) {
      return { ok: false, error: t('err.herdrFailed', { error: err.message }) };
    }
  }

  // ---------- what happens on the executive floor and in the archive (the game animates it, the log tells it) ----------

  function floor(where, kind, extra = {}) {
    bus.emit('floor', { floor: where, kind, ts: Date.now(), ...extra });
  }
  const officeName = (id) => company.info(id)?.name || id;
  directives.on('created', (d) => {
    const offices = [...new Set(d.parts.map((p) => p.office))];
    floor('exec', 'directive', { id: d.id, text: d.title, offices: offices.map(officeName), ids: offices, total: d.total, waiting: d.parts.filter((p) => p.status === 'waiting').length });
    say(t('exec.log.created', { title: d.title, n: d.total, offices: offices.map(officeName).join(', ') }), { floor: 'exec' });
  });
  // the planner on the executive floor: she reads the CEO's order, thinks, and routes it (or finds nowhere to send it)
  directives.on('plan', (x) => floor('exec', 'plan', { stage: x.stage, text: clip(x.text, 80), ok: x.ok, total: x.total }));
  directives.on('ended', (d) => {
    floor('exec', 'directive_end', { id: d.id, text: d.title, status: d.status, done: d.done, total: d.total });
    say(t('exec.log.ended', { title: d.title, status: t(`directiveStatus.${d.status}`), done: d.done, total: d.total }), { floor: 'exec' });
  });
  archive.on('saved', (e, created, opts = {}) => {
    if (opts.silent) return; // the automatic prompt log updates the library without a floor scene
    floor('archive', 'saved', { text: e.title, entryKind: e.kind, source: e.source, created });
    // the plugins that listen hear it (an article of YouTube's researcher: she says so)
    plugins.knowledge(e, created);
    if (e.kind !== 'minute') say(t(created ? 'archive.log.saved' : 'archive.log.updated', { kind: t(`knowledgeKind.${e.kind}`), title: e.title, who: e.source || t('events.you') }), { floor: 'archive' });
  });
  archive.on('removed', (e) => e && floor('archive', 'removed', { text: e.title, entryKind: e.kind }));
  archive.on('installed', (e, results) => {
    const ok = results.filter((r) => r.ok);
    floor('archive', 'installed', { text: e.name, entryKind: e.kind, count: ok.length });
    if (ok.length) say(t('archive.log.installed', { kind: t(`knowledgeKind.${e.kind}`), name: e.name, projects: ok.map((r) => r.name).join(', ') }), { floor: 'archive' });
  });
  archive.on('generate', (g) => {
    floor('archive', 'generate', { text: g.text, entryKind: g.kind });
    say(t('archive.log.generate', { kind: t(`knowledgeKind.${g.kind}`), text: clip(g.text, 80) }), { floor: 'archive' });
  });

  // ---------- actions shared by HTTP, WebSocket and the local interface ----------

  function command(action, { speed, office: id } = {}) {
    id = valid(id);
    switch (action) {
      case 'reset': company.reset(id); return true;
      case 'demo':
      case 'demo-pi':
        // one demo at a time: a second one says so (not "command not available")
        if (stopDemo) return 'busy';
        stopDemo = runDemo((p) => company.ingest(action === 'demo' ? 'claude-code' : 'pi', { ...p, office: id }), {
          script: action === 'demo' ? demoScript : piDemoScript, speed: Number(speed) || 1, onEnd: () => (stopDemo = null),
        });
        return true;
      case 'stop-demo': stopDemo?.(); return true;
      default: return false;
    }
  }

  /** Changes general settings: applies them (language, weather, zones) and notifies the interfaces. */
  function setPrefs(patch) {
    const out = store.setPrefs(patch);
    if (!out.ok) return out;
    if (patch.lang) setLanguage(out.prefs.lang);
    if (patch.lang || patch.engine || patch.theme) bus.emit('addons');
    if ('timezone' in patch || 'city' in patch || 'weather' in patch) refreshWeather();
    if ('compact' in patch) syncClaudeCompact(claudeSettings, out.prefs);
    bus.emit('prefs', out.prefs);
    // another theme: another cast (and its own customizations) in every office
    if (patch.theme && setTheme(out.prefs.theme)) for (const o of company.list()) bus.emit('appearance', o.id, store.getAppearance(o.id));
    if (patch.lang || 'timezone' in patch || 'city' in patch) bus.emit('offices', company.list());
    return out;
  }

  /** The engines and themes as the interfaces see them, with the one that is on of each. */
  const engines = () => store.addons.list('engine', prefs().engine);
  const themes = () => store.addons.list('theme', prefs().theme);
  /** An engine or a theme was installed or uninstalled: the clients know the new ones before the settings that name them. */
  function addonsChanged() {
    const p = prefs();
    bus.emit('addons');
    const recast = setTheme(p.theme);
    bus.emit('prefs', p);
    if (recast) for (const o of company.list()) bus.emit('appearance', o.id, store.getAppearance(o.id));
  }
  /** Turns one on or off, or uninstalls it or installs it again: { active?, installed? }. */
  function changeAddon(type, id, b) {
    const T = ADDON_TYPES[type], A = store.addons;
    if (!A.ids(type).includes(id)) return { ok: false, status: 404, error: t('addons.err.unknown', { id }) };
    const was = prefs()[type] === id;
    if (b.installed !== undefined) {
      // its setting goes first: installed again, it starts off
      if (!b.installed && was && id !== T.base) setPrefs({ [type]: T.base });
      const out = b.installed ? A.restore(type, id) : A.uninstall(type, id);
      if (!out.ok) return out;
      addonsChanged();
    }
    if (b.active !== undefined && A.ids(type).includes(id)) {
      const next = b.active ? id : prefs()[type] === id ? T.base : prefs()[type];
      if (!A.usable(type, next)) return { ok: false, status: 409, error: A.installed(type, id) ? A.found.get(`${type}:${id}`).error : t('addons.err.notInstalled', { id }) };
      const out = setPrefs({ [type]: next });
      if (!out.ok) return { ...out, status: 400 };
    }
    return { ok: true, [type]: A.list(type, prefs()[type]).find((x) => x.id === id) || null };
  }

  /** After importing settings: everything they touch is applied and the interfaces are told. */
  function settingsImported(out) {
    if (out.lang) setLanguage(out.lang);
    syncClaudeCompact(claudeSettings, store.getPrefs());
    setTheme(store.getPrefs().theme);
    officesChanged();
    bus.emit('addons');
    bus.emit('prefs', prefs());
    for (const o of company.list()) bus.emit('appearance', o.id, store.getAppearance(o.id));
  }

  /**
   * A department that is not software (R&D, marketing) gets its kit: a working folder with its agent,
   * its instructions, skills, connectors and experts (server/departments.js). `b`: { harness, path, bin }.
   */
  function setupDept(office, b = {}) {
    const dir = b.path || (deptOpt.dir ? path.join(deptOpt.dir, office.id) : null);
    const out = setupDepartment({ store, archive, office, harness: b.harness || deptOpt.harness || 'claude-code', dir, bin: b.bin || deptOpt.bin || null });
    if (out.ok) {
      if (out.experts.length) expertsChanged();
      bus.emit('appearance', office.id, store.getAppearance(office.id));
    }
    return out;
  }

  function officesChanged() {
    company.load();
    refreshWeather();
    registry.changed();
    bus.emit('offices', company.list());
  }

  /**
   * A brief to a department (the whiteboard's «New brief»): only the text; the manager decides where it goes.
   * The repo it names, the department's only one or the one at work; otherwise the ones its words reach (by the
   * impact map, no model): one gets it as a brief, several as a directive to them, in order. Nothing reached:
   * the manager asks you which. A brief to a repo passes the department's review first (clarify, its autonomy).
   */
  function briefToDepartment(msg, office) {
    const text = String(msg.text || '').trim();
    if (!text) return { ok: false, error: t('brief.pWrite') };
    const from = msg.from || t('events.you');
    // who runs it: the agent you picked (msg.agent, msg.model: checked by the route), or each project's own
    const who = msg.agent ? { agent: msg.agent, model: msg.model || null, bin: msg.bin || null } : {};
    // to a repo: its open session if it has one (it goes on there), otherwise a new one
    const toRepo = (x) => ({ ...clarify.review({ type: 'run', target: x.id, session: x.sessions?.find((s) => s.live)?.session ?? null, text, from, ...who }), target: x.name });
    const all = registry.targets().filter((x) => (x.office || 'main') === office);
    const to = orderTarget(store, registry, text, office);
    if (to.target) return toRepo(all.find((x) => x.id === to.target.id) || to.target);
    const here = all.filter((x) => x.registered);
    if (!here.length) {
      // nothing registered: an agent open in the department (its integration connected it) takes it
      const open = all.filter((x) => x.sessions?.some((s) => s.live));
      return open.length === 1 ? toRepo(open[0]) : { ok: false, error: to.error };
    }
    // nothing chosen by hand (it would count every project as reached); a whole department or its duties do not say which one
    const plan = directives.plan({ text });
    const reached = plan.ok ? plan.map.departments.flatMap((o) => o.projects).filter((p) => p.impacted && !['department', 'duty'].includes(p.why) && here.some((x) => x.id === p.id)) : [];
    if (reached.length === 1) return toRepo(here.find((x) => x.id === reached[0].id));
    if (reached.length > 1) {
      const out = directives.create({ text, targets: reached.map((p) => p.id), exact: true, ask: false, from, ...who });
      if (out.created?.length) officesChanged();
      return out.ok ? { ok: true, directive: out.directive, target: reached.map((p) => p.name).join(', ') } : out;
    }
    return { ok: false, error: to.error };
  }


  /**
   * A message shaped like the WebSocket protocol. `conn` is the connection that sends it
   * (null over HTTP or from the local interface). Returns { ok, ... }.
   */
  function handleMessage(msg, conn = null) {
    if (!msg || typeof msg !== 'object') return { ok: false, error: t('err.invalidMessage') };
    const here = valid(msg.office || conn?.view);
    switch (msg.type) {
      case 'event': {
        const source = String(msg.source || msg.payload?.source || conn?.agent || 'generic');
        const events = company.ingest(source, msg.payload ?? {});
        bindPaneSessions(events, msg.payload ?? {});
        return { ok: true, accepted: events.length, ids: events.map((e) => e.id) };
      }
      // An agent (Pi extension, OpenCode plugin…) registers to receive tasks.
      case 'register': {
        if (!conn) return { ok: false, error: t('err.registerWs') };
        conn.agent = String(msg.agent || 'agente');
        return hub.register(conn, msg);
      }
      case 'task_update':
        return conn ? hub.update(conn.id, msg) : { ok: false, error: t('err.updateWs') };
      case 'task':
        return hub.submit({ office: here, ...publicTask(msg) });
      // an order to the manager: right away, to the repository it names (or the project's only one), without
      // the analyst's review (server/people.js)
      case 'order': {
        const text = String(msg.text || '').trim();
        if (!text) return { ok: false, error: t('err.promptEmpty') };
        // the repository you picked, when the order did not say which (`repos` below)
        const picked = msg.target ? registry.targets().find((x) => x.registered && x.id === msg.target) : null;
        if (msg.target && !picked) return { ok: false, error: t('err.unknownAgent') };
        // the session whoever you told it to is working in, if you have it open: it goes on there. A repository
        // the order names comes first, and so does the one you picked
        const at = msg.session || company.get(here)?.roles?.[msg.role]?.session;
        const open = !picked && at ? registry.targets().find((x) => x.sessions?.some((s) => s.live && s.session === at)) : null;
        const named = open ? namedRepos(store, text, { office: here }) : [];
        if (open && (!named.length || named.some((a) => insideDir(open.path, a.path)))) {
          const out = registry.run({ target: open.id, session: at, text, from: msg.from || t('events.you'), clarified: true });
          return out.ok ? { ...out, target: open.name, said: t('people.onIt', { name: open.name }) } : { ...out, target: open.name };
        }
        const to = picked ? { target: picked } : orderTarget(store, registry, text, here);
        if (to.error) return { ok: false, error: to.error, repos: to.repos };
        const out = registry.run({ target: to.target.id, text, from: msg.from || t('events.you'), clarified: true });
        return out.ok ? { ...out, target: to.target.name, said: t('people.onIt', { name: to.target.name }) } : { ...out, target: to.target.name };
      }
      // «New brief»: only what you need, for the department you are in; the manager decides where it goes
      case 'brief':
        return briefToDepartment(msg, here);
      case 'task_cancel':
        return hub.cancel(msg.id);
      // A prompt for an agent, through an entry of its harness (what the whiteboard sends).
      case 'run':
        // a brief to a system (🧩 in the whiteboard's list): a directive to its artifacts, in order
        if (String(msg.target || '').startsWith('system:')) {
          const out = directives.create({ text: msg.text, systems: [String(msg.target).slice(7)], exact: true, ask: false, from: msg.from });
          return out.ok ? { ok: true, directive: out.directive } : out;
        }
        return clarify.review(msg);
      // your answers to the analyst's questions about a brief (or skip: the team decides)
      case 'clarify_answer':
        return clarify.answer(msg.id, { answers: Array.isArray(msg.answers) ? msg.answers : [], skip: !!msg.skip });
      case 'clarify_cancel':
        return clarify.cancel(msg.id);
      case 'standup':
        return msg.all ? standup.runAll({ from: t('events.you') }) : standup.run(here, { from: t('events.you') });
      // the executive floor: one order for several offices or projects, and cancelling it
      case 'directive': {
        const out = directives.create({ text: msg.text, title: msg.title, offices: msg.offices, targets: msg.targets, systems: msg.systems, answers: msg.answers, ask: msg.ask !== false, exact: !!msg.exact, from: msg.from });
        if (out.created?.length) officesChanged();
        return out;
      }
      case 'directive_cancel':
        return directives.cancel(msg.id);
      case 'pipeline_start':
        return pipelines.start(msg);
      case 'pipeline_cancel':
        return pipelines.cancel(msg.id);
      // The agent reports how the pipeline it is running is going.
      case 'pipeline_update':
        return pipelines.update(msg.id, msg);
      // btw: a side question to the office's agent on duty (it answers without being interrupted)
      case 'ask': {
        const out = asks.ask({ text: msg.text, office: here, from: msg.from, ...askTarget(msg) });
        return out.ok ? { ok: true, ask: publicAsk(out.ask) } : out;
      }
      case 'chat':
      case 'poke': {
        const events = company.ingest('generic', { kind: msg.type, session: msg.session || 'office', office: here, text: msg.text, from: msg.from, role: msg.role });
        return { ok: true, accepted: events.length };
      }
      case 'command': {
        const ok = command(msg.action, { ...msg, office: here });
        if (ok === 'busy') return { ok: false, error: t('err.demoRunning') };
        return ok ? { ok: true } : { ok: false, error: t('err.unknownCommand', { action: msg.action }) };
      }
      // The viewer chooses which office to watch (and it is saved).
      case 'view': {
        if (!company.has(msg.office)) return { ok: false, error: t('err.unknownOffice', { office: msg.office }) };
        if (conn) conn.view = msg.office;
        setPrefs({ view: { office: msg.office } });
        return { ok: true, state: conn ? undefined : fullState(msg.office) };
      }
      case 'prefs':
        return setPrefs(msg.prefs || {});
      // a browser page says it is from 0.8.2 or newer: it reloads itself when the version changes
      case 'client':
        if (conn) conn.client = String(msg.app || 'web');
        return { ok: true };
      default:
        return { ok: false, error: t('err.unknownType', { type: msg.type }) };
    }
  }

  // ---------- HTTP ----------

  // The agents installed here that are not connected (bin/setup.js `unconnected`): only the real office
  // passes `integrations` (it reads your HOME); looked at again at most every 30 s.
  let gaps = { at: 0, list: [] };
  const unconnected = () => {
    if (typeof integrations !== 'function') return [];
    if (Date.now() - gaps.at > 30_000) { try { gaps = { at: Date.now(), list: integrations() || [] }; } catch { gaps = { at: Date.now(), list: [] }; } }
    return gaps.list;
  };
  for (const a of unconnected()) log(t('server.unconnected', { agent: a.label, fix: a.fix }));
  const info = () => ({ ok: true, name: 'dev-team-office', version: VERSION, pid: process.pid, uptime: Math.round((Date.now() - startedAt) / 1000), url: `http://${host}:${port}`, socket: socketPath, lang: getLanguage(), herdr: !!herdr?.available, mode, root: path.dirname(path.dirname(CLI)), unconnected: unconnected() });
  // the request's JSON: an empty body is `{}`, and a body that is not JSON fails here and becomes a 400
  // in the handler's catch below (it already says what is wrong)
  const body = async (req) => {
    const raw = await readBody(req);
    if (!raw) return {};
    try { return JSON.parse(raw); } catch (err) { throw Object.assign(err, { status: 400 }); }
  };

  /** A request's address, or null when it is not one (`//`): a bad address must never take the office down. */
  const urlOf = (req) => { try { return new URL(req.url, 'http://localhost'); } catch { return null; } };
  const handler = (viaUnix) => async (req, res) => {
    const url = urlOf(req);
    if (!url) return json(res, 400, { ok: false, error: t('err.notFound') });
    const p = url.pathname;
    const q = (k) => url.searchParams.get(k) || undefined;
    try {
      if (!viaUnix) checkBrowserAccess(req, host, port);
      if (req.method === 'GET' && p === '/v1/health') return json(res, 200, info());
      if (req.method === 'GET' && (p === '/v1/state' || p === '/api/state')) return json(res, 200, fullState(q('office')));
      if (req.method === 'GET' && p === '/v1/weather') {
        const id = valid(q('office'));
        return json(res, 200, { ok: true, weather: weatherOf(id)?.current || null, enabled: !!weatherOf(id)?.enabled, office: id });
      }
      // the switch: the data sources (list, plug a new one, change, plug or unplug its cable, read it raw)
      if (p === '/v1/sources') {
        if (req.method === 'GET') return json(res, 200, { ok: true, sources: sources.list({ office: q('office') || null }), ...sources.kinds() });
        if (req.method === 'POST') { const out = sources.create(await body(req)); return json(res, out.ok ? 201 : out.status || 400, out); }
      }
      // the antenna's requests (Duet's office_request): waiting for you to accept or discard them
      if (req.method === 'GET' && p === '/v1/antenna') return json(res, 200, { ok: true, requests: antenna.requests(), connected: [...antenna.loops].filter(([, l]) => l.connected).map(([id]) => id) });
      const antm = p.match(/^\/v1\/antenna\/requests\/([a-z][a-z0-9-]{1,39}(?::|%3A)[\w-]{1,40})\/(accept|discard)$/i);
      if (antm && req.method === 'POST') { const out = await antenna.decide(decodeURIComponent(antm[1]), antm[2] === 'accept'); return json(res, out.ok ? 200 : out.status || 400, out); }
      const srcm = p.match(/^\/v1\/sources\/([a-z][a-z0-9-]{1,39})(\/read|\/plug|\/unplug)?$/);
      if (srcm) {
        const [, sid, sub] = srcm;
        if (!sub && req.method === 'GET') { const s = sources.get(sid); return s ? json(res, 200, { ok: true, source: s }) : json(res, 404, { ok: false, error: t('sources.err.unknown', { id: sid }) }); }
        if (!sub && req.method === 'PUT') { const out = sources.update(sid, await body(req)); return json(res, out.ok ? 200 : out.status || 400, out); }
        if (!sub && req.method === 'DELETE') { const out = sources.remove(sid); return json(res, out.ok ? 200 : out.status || 400, out); }
        if ((sub === '/plug' || sub === '/unplug') && req.method === 'POST') { const out = sources.plug(sid, sub === '/plug'); return json(res, out.ok ? 200 : out.status || 400, out); }
        if (sub === '/read' && (req.method === 'GET' || req.method === 'POST')) {
          const query = req.method === 'POST' ? await body(req) : Object.fromEntries(url.searchParams);
          const out = await sources.read(sid, query, { as: q('from') === 'agent' ? 'agents' : 'you' });
          return json(res, out.ok ? 200 : out.status || 502, out);
        }
      }
      // the services left running in the background: the list, what each one prints, and its pane
      if (req.method === 'GET' && p === '/v1/services') return json(res, 200, { ok: true, services: services.list(valid(q('office'))) });
      const sm = p.match(/^\/v1\/services\/([^/]+)\/(log|terminal)$/);
      if (sm) {
        const s = services.get(decodeURIComponent(sm[1]));
        if (!s) return json(res, 404, { ok: false, error: t('err.unknownService') });
        if (sm[2] === 'log' && req.method === 'GET') {
          const from = q('from') !== undefined ? Number(q('from')) : undefined;
          return json(res, 200, { ok: true, service: s.id, ...services.read(s.id, { from }) });
        }
        if (sm[2] === 'terminal' && req.method === 'POST') {
          try {
            const out = await serviceTerminal(s);
            return json(res, out.ok ? 200 : out.status, out);
          } catch (err) { return json(res, 500, { ok: false, error: err.message }); }
        }
      }
      // what the agents ask you on their screens, and your answer (pressed in the agent's pane)
      if (req.method === 'GET' && p === '/v1/prompts') return json(res, 200, { ok: true, prompts: promptsOf(q('office')) });
      const pm = p.match(/^\/v1\/prompts\/([^/]+)\/answer$/);
      if (pm && req.method === 'POST') {
        const out = await answerPrompt(decodeURIComponent(pm[1]), await body(req));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // the city picker: the cities of a time zone's country that start with what was typed
      if (req.method === 'GET' && p === '/v1/places') {
        const tz = q('timezone') || company.zoneOf(valid(q('office')));
        const country = zoneInfo(tz).country || null;
        const online = placesOpt !== false && (placesOpt?.fetch || process.env.DEV_TEAM_OFFICE_WEATHER !== 'off');
        if (!online) return json(res, 200, { ok: true, places: [], country, offline: true });
        try {
          return json(res, 200, { ok: true, places: await findPlaces(q('q'), { country, fetch: placesOpt?.fetch }), country });
        } catch (err) {
          return json(res, 200, { ok: true, places: [], country, offline: true, error: err.message });
        }
      }
      if (req.method === 'POST' && (p === '/v1/events' || p.startsWith('/v1/events/') || p === '/event' || p.startsWith('/event/'))) {
        const payload = await body(req);
        const fromPath = decodeURIComponent(p.replace(/^\/(v1\/events|event)\/?/, ''));
        const source = fromPath || q('source') || (!Array.isArray(payload) && payload.source) || 'generic';
        const events = company.ingest(source, payload);
        bindPaneSessions(events, payload);
        return json(res, 200, { ok: true, accepted: events.length, ids: events.map((e) => e.id) });
      }
      // ⚙ Settings: the general ones (language, time zone, weather, herdr…) and an office's appearance
      if (req.method === 'GET' && p === '/v1/settings') {
        const id = valid(q('office'));
        return json(res, 200, { office: { id, file: store.file, appearance: store.getAppearance(id), prefs: prefs() }, offices: company.list(), systemZone: systemZone(), herdr: herdr ? herdr.status() : { available: false } });
      }
      if (req.method === 'PUT' && p === '/v1/settings') {
        const b = await body(req);
        const id = valid(b.office || q('office'));
        const out = { ok: true };
        if (b.prefs) {
          const r = setPrefs(b.prefs);
          if (!r.ok) return json(res, 400, r);
          out.prefs = r.prefs;
          if (r.applied) out.tools = r.applied;
        }
        if (b.appearance) {
          const r = store.setAppearance(b.appearance, id);
          if (!r.ok) return json(res, 400, r);
          out.appearance = r.appearance;
          bus.emit('appearance', id, r.appearance);
        }
        return json(res, 200, out);
      }
      // Your settings as a JSON file (server/settings-io.js): to keep them or take them to another machine
      if (req.method === 'GET' && p === '/v1/settings/export') {
        // ?skills=0: without your skills' files
        const data = exportSettings(store, { app: VERSION, home: mine.home, skills: q('skills') !== '0' });
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="dev-team-office-settings-${data.exportedAt.slice(0, 10)}.json"`, 'cache-control': 'no-store' });
        return res.end(`${JSON.stringify(data, null, 2)}\n`);
      }
      if (req.method === 'POST' && p === '/v1/settings/import') {
        // where the file's skills go: ?skills=global|repos|none and, for repos, &repos=<id or folder>,…
        const skills = { to: q('skills') || 'global', repos: (q('repos') || '').split(',').map((x) => x.trim()).filter(Boolean) };
        const out = importSettings(store, await body(req), { mine, skills });
        if (!out.ok) return json(res, 400, out);
        settingsImported(out);
        return json(res, 200, out);
      }
      // Start over what you choose (⚙ › System): { parts: ['prefs', 'look', 'company', 'activity', 'archive'] }
      if (req.method === 'POST' && p === '/v1/reset') {
        const b = await body(req);
        const out = store.reset(b.parts);
        if (!out.ok) return json(res, 400, out);
        settingsImported({ lang: store.getPrefs().lang });
        if (out.reset.includes('look')) expertsChanged();
        return json(res, 200, out);
      }
      // The company's offices (teams or domains)
      if (req.method === 'GET' && p === '/v1/offices') return json(res, 200, { ok: true, offices: company.list(), view: view() });
      if (req.method === 'POST' && p === '/v1/offices') {
        const b = await body(req);
        const out = store.createOffice(b);
        if (out.ok) {
          if (out.office.kind !== 'dev') out.setup = setupDept(out.office, b);
          officesChanged();
          out.office = company.info(out.office.id);
          floor('exec', 'department', { text: out.office.name }); // operations takes note of the new department
        }
        return json(res, out.ok ? 201 : 400, out);
      }
      let m;
      // The daily standup now (it also happens by itself every morning): what happened since the last
      // one. /v1/standup is the company's: every department's at once.
      if (req.method === 'POST' && p === '/v1/standup') return json(res, 200, standup.runAll({ from: t('events.you') }));
      if (req.method === 'POST' && (m = p.match(/^\/v1\/offices\/([^/]+)\/standup$/))) {
        const id = decodeURIComponent(m[1]);
        if (!company.has(id)) return json(res, 404, { ok: false, error: t('err.unknownOffice', { office: id }) });
        return json(res, 200, standup.run(id, { from: t('events.you') }));
      }
      // What someone did lately, in one sentence (the narrator): ?role=<role>&sub=<subagent>&name=&title=
      if (req.method === 'GET' && (m = p.match(/^\/v1\/offices\/([^/]+)\/narrate$/))) {
        const id = decodeURIComponent(m[1]);
        if (!company.has(id)) return json(res, 404, { ok: false, error: t('err.unknownOffice', { office: id }) });
        return json(res, 200, await narrator.line(id, { role: normRole(q('role')) || q('role'), subId: q('sub') || null, name: q('name') || '', title: q('title') || '' }));
      }
      // The retro of a project (the rug, at the meeting table): GET its last task and the learnings the office
      // suggests; POST { learnings, task? }: the ones you keep go to the archive, and the team gathers
      if ((m = p.match(/^\/v1\/offices\/([^/]+)\/retro$/)) && (req.method === 'GET' || req.method === 'POST')) {
        const id = decodeURIComponent(m[1]);
        if (!company.has(id)) return json(res, 404, { ok: false, error: t('err.unknownOffice', { office: id }) });
        const task = lastTask({ hub, store, office: id });
        if (req.method === 'GET') return json(res, 200, { ok: true, task, suggestions: suggestLearnings(task) });
        const b = await body(req);
        const out = saveRetro({ archive, office: id, officeName: company.info(id)?.name, task: b.task && typeof b.task === 'object' ? b.task : task, learnings: b.learnings, from: t('events.you') });
        if (!out.ok) return json(res, 400, out);
        company.ingest('generic', { session: 'office', office: id, kind: 'retro', text: t('retro.event', { n: out.saved }), lines: learningsOf(b.learnings).slice(0, 6) });
        return json(res, 200, out);
      }
      if ((m = p.match(/^\/v1\/offices\/([^/]+)$/))) {
        const id = decodeURIComponent(m[1]);
        if (req.method === 'GET') { const o = company.info(id); return o ? json(res, 200, { ok: true, office: o }) : json(res, 404, { ok: false, error: t('err.unknownOffice', { office: id }) }); }
        if (req.method === 'PUT' || req.method === 'PATCH') {
          const b = await body(req);
          const before = store.getOffice(id)?.kind;
          const out = store.updateOffice(id, b);
          if (out.ok && out.office.kind !== 'dev' && out.office.kind !== before) out.setup = setupDept(out.office, b);
          if (out.ok) { officesChanged(); out.office = company.info(id); }
          return json(res, out.ok ? 200 : out.status || 400, out);
        }
        if (req.method === 'DELETE') {
          const old = store.getOffice(id);
          const out = store.deleteOffice(id);
          if (out.ok) {
            const detached = plugins.officeDeleted(old || { id }, out.detached || []);
            if (detached.length) {
              out.detached = detached;
              out.notice = t('settings.plugins.detached', { names: detached.map((x) => x.name).join(', ') });
              say(out.notice);
            } else delete out.detached;
            officesChanged();
          }
          return json(res, out.ok ? 200 : out.status || 400, out);
        }
      }
      // Who is who: what each character does, and what can be asked of the plugins' personas (server/cast.js)
      if (req.method === 'GET' && p === '/v1/characters') {
        const id = q('office');
        if (id && !store.getOffice(id)) return json(res, 404, { ok: false, error: t('err.unknownOffice', { office: id }) });
        return json(res, 200, { ok: true, characters: characters({ store, plugins, office: id || null }), others: passersBy() });
      }
      // A character as JSON, to share it (public/character.js): GET exports it, PUT imports one
      if ((m = p.match(/^\/v1\/characters\/([^/]+)$/))) {
        const role = normRole(decodeURIComponent(m[1]));
        if (!role) return json(res, 404, { ok: false, error: t('err.unknownRole', { role: decodeURIComponent(m[1]) }) });
        const id = valid(q('office'));
        if (req.method === 'GET') return json(res, 200, exportCharacter(role, { ...defaultLook(role), ...(store.getAppearance(id)[role] || {}) }));
        if (req.method === 'PUT') {
          const c = parseCharacter(await body(req));
          if (!c.ok) return json(res, 400, { ok: false, error: t(`err.character.${c.error}`) });
          const r = store.setAppearance({ [role]: Object.keys(changedLook(role, c.look)).length ? changedLook(role, c.look) : null }, id);
          if (!r.ok) return json(res, 400, r);
          bus.emit('appearance', id, r.appearance);
          return json(res, 200, { ok: true, role, appearance: r.appearance[role] || {} });
        }
      }
      // A project folder's instructions (also with each agent of ⚙ › Repositories): { path, instructions }
      if (req.method === 'PUT' && p === '/v1/projects/instructions') {
        const b = await body(req);
        const out = store.setProjectInstructions(b.path, b.instructions);
        if (out.ok) registry.changed();
        return json(res, out.ok ? 200 : 400, out);
      }
      // herdr: the panes the office follows, and the ones an agent announces (`dev-team-office pane`)
      if (req.method === 'GET' && p === '/v1/panes') return json(res, 200, { ok: true, ...(herdr ? herdr.status() : { available: false, panes: [] }) });
      if (req.method === 'POST' && p === '/v1/panes') {
        const b = await body(req);
        if (!b.pane) return json(res, 400, { ok: false, error: t('err.paneMissing') });
        const where = (company.has(b.office) && b.office) || company.paneOffice.get(String(b.parent)) || company.officeForPath(b.cwd) || MAIN_OFFICE;
        const pane = { office: where, role: paneRole({ role: b.role, agent: b.agent, title: b.title, command: b.command }), title: b.title || b.command || b.agent || b.pane, agent: b.agent || null, kind: b.agent ? 'agent' : 'command', cwd: b.cwd || null };
        if (herdr) herdr.track(String(b.pane), pane);
        else trackPane({ ...pane, pane: String(b.pane) });
        return json(res, 200, { ok: true, office: where, role: pane.role });
      }
      if (req.method === 'POST' && p === '/v1/herdr/launch') {
        const b = await body(req);
        const out = await launchStartAgent({ cwd: b.cwd, agent: b.agent });
        return json(res, out.ok ? 200 : 400, out);
      }
      // The agents maintainer: a full path + the CLI that serves it + its office. What its harness
      // brings (pipelines, commands) is detected; the prompt starts THAT pipeline.
      if (req.method === 'GET' && p === '/v1/agents') return json(res, 200, { agents: registry.targets(q('office')) });
      if (req.method === 'POST' && p === '/v1/agents') {
        const out = store.createAgent(await body(req));
        if (out.ok) { registry.changed(); out.agent = registry.target(out.agent.id); bus.emit('offices', company.list()); }
        return json(res, out.ok ? 201 : 400, out);
      }
      if (req.method === 'POST' && p === '/v1/agents/detect') {
        const dir = String((await body(req)).path || '').trim().replace(/^~(?=$|\/)/, os.homedir());
        if (!path.isAbsolute(dir)) return json(res, 400, { ok: false, error: t('err.fullPath') });
        const d = detectHarness(dir);
        return json(res, 200, { ok: true, exists: d.exists, name: d.name, kind: d.exists ? detectKind(dir) : null, harnesses: d.harnesses, kinds: d.kinds, entries: d.entries.map((e) => ({ id: e.id, label: e.label, harnesses: e.harnesses })) });
      }
      // The office team for the roles an agent lacks (`join` asks for it): { team?: pack }
      // the MCP connections an agent already has (its own configuration, read-only: names only), for a plugin's persona
      if (req.method === 'GET' && (m = p.match(/^\/v1\/agents\/([^/]+)\/mcp$/))) {
        const agent = store.listAgents().find((a) => a.id === decodeURIComponent(m[1]));
        if (!agent) return json(res, 404, { ok: false, error: t('err.unknownAgent', { agent: m[1] }) });
        return json(res, 200, { ok: true, agent: agent.id, harness: agent.harness, servers: agentConnections(agent, { home: connOpt.home || os.homedir() }) });
      }
      if (req.method === 'POST' && (m = p.match(/^\/v1\/agents\/([^/]+)\/team$/))) {
        const id = decodeURIComponent(m[1]);
        const a = store.getAgent(id);
        if (!a) return json(res, 404, { ok: false, error: t('err.unknownAgent') });
        const b = await body(req);
        const out = provisionTeam({ dir: a.path, harness: a.harness, ...(b.team ? { team: String(b.team) } : {}) });
        if (out.installed) { company.learnRoles(a.path); registry.forget(a.path); registry.changed(); }
        return json(res, 200, { ok: true, ...out, agent: registry.target(id) });
      }
      if ((m = p.match(/^\/v1\/agents\/([^/]+)$/)) && m[1] !== 'announce' && m[1] !== 'detect') {
        const id = decodeURIComponent(m[1]);
        if (req.method === 'GET') {
          const tg = registry.target(id);
          return tg ? json(res, 200, { ok: true, agent: tg, prompts: store.listPrompts({ agentId: id, limit: 20 }) }) : json(res, 404, { ok: false, error: t('err.unknownAgent') });
        }
        if (req.method === 'PUT' || req.method === 'PATCH') {
          const out = store.updateAgent(id, await body(req));
          if (out.ok) { registry.changed(); out.agent = registry.target(id); bus.emit('offices', company.list()); }
          return json(res, out.ok ? 200 : out.status || 400, out);
        }
        if (req.method === 'DELETE') {
          const out = store.deleteAgent(id);
          if (out.ok) { registry.changed(); bus.emit('offices', company.list()); }
          return json(res, out.ok ? 200 : out.status || 400, out);
        }
      }
      // The agents this machine can run (installed CLIs) and their models, and the relay of an instruction
      // to the one you pick: { text, agent, model?, project? | cwd?, title?, mode? } → a new session of that agent, or
      // with mode "answer" ({ …, timeout? }) its answer as text, waiting for it
      if (req.method === 'GET' && p === '/v1/launchers') return json(res, 200, { ok: true, launchers: await launchers.list() });
      if (req.method === 'POST' && p === '/v1/instructions') {
        const b = await body(req);
        // mode "answer": the agent's answer as text, waiting for it; otherwise the agent goes to work (a task)
        const out = b.mode === 'answer' ? await launchers.answer(b) : await launchers.relay({ ...b, agents: store.listAgents() });
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // A prompt straight to an agent: { text, agent?, model?, project?|cwd?, fresh? }; it continues that agent's
      // session there (open, or recent) unless `fresh`: the answer says which (continued: live | resumed | null)
      if (req.method === 'POST' && p === '/v1/prompt') {
        const out = await launchers.prompt({ ...(await body(req)), from: 'you', agents: store.listAgents() });
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // Send it a prompt: { text, entry?: the entry of its harness, session?: id | null (new session) }
      if (req.method === 'POST' && (m = p.match(/^\/v1\/agents\/([^/]+)\/prompt$/))) {
        const out = clarify.review({ ...(await body(req)), target: decodeURIComponent(m[1]) });
        return json(res, out.ok ? 200 : 400, out);
      }
      // «New brief» to a department: { text, office }; the manager decides where it goes (briefToDepartment)
      if (req.method === 'POST' && p === '/v1/briefs') {
        const b = await body(req);
        // the agent you picked to run it (and its model): it must be installed here
        if (b.agent) {
          const ok = await launchers.check({ agent: b.agent, model: b.model });
          if (!ok.ok) return json(res, ok.status || 400, ok);
          Object.assign(b, { agent: ok.agent, model: ok.model, bin: ok.bin });
        } else { delete b.model; delete b.bin; }
        const out = briefToDepartment(b, valid(b.office));
        return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'POST' && p === '/v1/run') {
        const out = clarify.review(await body(req));
        return json(res, out.ok ? 200 : 400, out);
      }
      // The analyst's questions about your briefs, and your answers
      if (req.method === 'GET' && p === '/v1/clarifications') return json(res, 200, { ok: true, clarifications: clarify.list(q('office') || undefined) });
      if (req.method === 'POST' && (m = p.match(/^\/v1\/clarifications\/([^/]+)\/(answer|cancel)$/))) {
        const id = decodeURIComponent(m[1]);
        const b = await body(req);
        const out = m[2] === 'cancel' ? clarify.cancel(id) : clarify.answer(id, { answers: Array.isArray(b.answers) ? b.answers : [], skip: !!b.skip });
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // the history of the prompts you sent (and how each ended); /v1/prompts itself is what agents ask you now
      if (req.method === 'GET' && p === '/v1/prompts/history') {
        return json(res, 200, { ok: true, prompts: store.listPrompts({ agentId: q('agent') || undefined, limit: Math.min(200, Number(q('limit')) || 50) }) });
      }
      // What the agents announce: projects and pipelines each session can run.
      if (req.method === 'GET' && p === '/v1/projects') return json(res, 200, { projects: pipelines.projects(q('office')) });
      if (req.method === 'POST' && p === '/v1/agents/announce') {
        const out = pipelines.announce(await body(req));
        return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'GET' && p === '/v1/pipelines') return json(res, 200, pipelines.snapshot(q('office')));
      if (req.method === 'POST' && p === '/v1/pipelines') {
        const out = pipelines.start(await body(req));
        return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'POST' && /^\/v1\/pipelines\/[^/]+\/(cancel|update)$/.test(p)) {
        const [, , , id, action] = p.split('/');
        const out = action === 'cancel' ? pipelines.cancel(decodeURIComponent(id)) : pipelines.update(decodeURIComponent(id), await body(req));
        return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'GET' && p === '/v1/tasks') return json(res, 200, hub.snapshot(q('office')));
      if (req.method === 'GET' && (m = p.match(/^\/v1\/tasks\/([^/]+)$/))) {
        const task = hub.view(decodeURIComponent(m[1]));
        return task ? json(res, 200, { ok: true, task }) : json(res, 404, { ok: false, error: t('err.unknownTask') });
      }
      if (req.method === 'POST' && p === '/v1/tasks') {
        const out = hub.submit(publicTask(await body(req)));
        return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'POST' && /^\/v1\/tasks\/[^/]+\/cancel$/.test(p)) {
        const out = hub.cancel(decodeURIComponent(p.split('/')[3]));
        return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'POST' && /^\/v1\/tasks\/[^/]+\/resume$/.test(p)) {
        const out = hub.resume(decodeURIComponent(p.split('/')[3]));
        return json(res, out.ok ? 200 : 400, out);
      }
      // what would be cut if the office closed now (dev-team-office stop, restart and update wait for it)
      if (req.method === 'GET' && p === '/v1/working') return json(res, 200, { ok: true, tasks: [...hub.working(), ...clarify.working()] });
      // Claude Code hook (integrations/claude-code/hook.mjs): records the event and returns what the
      // office has for that session. What to do with it is decided by the hook, on the agent's side.
      //   { task?: { id, text }, pipeline?: { id, pipeline, task }, cancel?: [id] }
      if (req.method === 'POST' && p === '/v1/hooks/claude-code') {
        const payload = await body(req);
        // `devteam_stage`: that Stop closes a pipeline stage, not the work
        if (payload.hook_event_name === 'Stop' && !payload.devteam_stage) hub.answered(payload.session_id, payload.last_assistant_message);
        if (!(payload.devteam_stage && payload.hook_event_name === 'Stop')) company.ingest('claude-code', payload);
        const session = payload.session_id;
        const wasOpen = reach.has(session);
        reach.onEvent(payload);
        permissions.onEvent(payload);
        if (session && payload.herdr_pane) hub.paneSession(String(payload.herdr_pane), session);
        const out = {};
        if (payload.hook_event_name === 'Stop' && session) {
          const run = pipelines.takeForClaude(session);
          if (run) out.pipeline = run;
          else {
            const task = forClaude(session);
            if (task) out.task = task;
          }
        }
        if (out.task || out.pipeline || payload.devteam_stage) reach.took(session);
        if (session && reach.has(session) !== wasOpen) registry.changed();
        const cancel = session ? pipelines.cancelsFor(session) : [];
        if (cancel.length) out.cancel = cancel;
        return json(res, 200, out);
      }
      // what a session asks you waits here for your answer: { decision }, { again } or { stop } (server/permissions.js)
      if (req.method === 'POST' && p === '/v1/hooks/claude-code/permission') {
        return json(res, 200, await permissions.wait(await body(req), (lost) => res.on('close', () => { if (!res.writableEnded) lost(); })));
      }
      // a free session waits here for what you send it: { task }, { again } or { stop } (server/reach.js)
      if (req.method === 'POST' && p === '/v1/hooks/claude-code/wait') {
        const b = await body(req);
        if (!b.session_id) return json(res, 400, { ok: false });
        const wasOpen = reach.has(b.session_id);
        const out = reach.wait(String(b.session_id), String(b.cwd || ''), (forget) => res.on('close', forget));
        if (!wasOpen) registry.changed();
        return json(res, 200, await out);
      }
      // btw over HTTP: { text, office?, from?, wait? } (with wait, it answers when the reply arrives)
      if (req.method === 'POST' && p === '/v1/ask') {
        const b = await body(req);
        const out = asks.ask({ text: b.text, office: valid(b.office), from: b.from, ...askTarget(b) });
        if (!out.ok) return json(res, 400, out);
        if (!b.wait) return json(res, 202, { ok: true, ask: publicAsk(out.ask) });
        const done = await out.done;
        return json(res, 200, { ok: done.status === 'answered', ask: publicAsk(done), ...(done.error ? { error: done.error } : {}) });
      }
      if (req.method === 'GET' && p === '/v1/asks') return json(res, 200, { ok: true, asks: asks.list(valid(q('office')), Number(q('limit')) || 20) });
      // The executive floor: directives (one order for several offices or projects) and how each office is doing
      if (req.method === 'GET' && p === '/v1/directives') return json(res, 200, { ok: true, directives: directives.list(Number(q('limit')) || 12), overview: overview() });
      // The company's map: departments → projects → components (detected from each folder, and the declared ones)
      if (req.method === 'GET' && p === '/v1/map') {
        const departments = companyMap(store, { name: (o) => officeName(o.id) });
        return json(res, 200, { ok: true, departments, resources: knownResources({ declared: store.listResources(), projects: departments.flatMap((o) => o.projects) }) });
      }
      // The architecture: the whole map as one graph (departments, projects, repositories, components and
      // infrastructure, with what uses what) and its review (server/architecture.js)
      if (req.method === 'GET' && p === '/v1/architecture') return json(res, 200, { ok: true, ...architecture(store, { name: (o) => officeName(o.id), areaName: (a) => a.name || t('areas.default') }) });
      // The infrastructure on the map: queues, topics, databases, third-party APIs, schedulers… (server/resources.js)
      if (req.method === 'GET' && p === '/v1/resources') return json(res, 200, { ok: true, resources: store.listResources(), kinds: RESOURCE_KINDS });
      if ((req.method === 'POST' && p === '/v1/resources') || (req.method === 'PUT' && (m = p.match(/^\/v1\/resources\/([^/]+)$/)))) {
        const b = await body(req);
        // a link's project may be a registered project's id (its folder) or a folder
        const agents = store.listAgents();
        const folder = (ref) => agents.find((a) => a.id === ref)?.path || ref;
        const links = (list) => (Array.isArray(list) ? list.map((l) => ({ ...l, project: folder(l?.project) })) : undefined);
        const out = store.saveResource({ ...b, ...(m ? { id: decodeURIComponent(m[1]) } : {}), links: links(b.links), addLinks: links(b.addLinks) });
        return json(res, out.ok ? (out.created ? 201 : 200) : out.status || 400, out);
      }
      if (req.method === 'DELETE' && (m = p.match(/^\/v1\/resources\/([^/]+)$/))) {
        const out = store.deleteResource(decodeURIComponent(m[1]));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // The model the office leans on (⚙ › Models): how it is set, and a small question to try it
      if (req.method === 'GET' && (p === '/v1/intelligence' || p === '/v1/narrator')) {
        const intel = p === '/v1/narrator' ? narrator.model : intelModel;
        // what is missing for it to work, as a code (key, model) or the agent CLI's own error, and said in words
        const problem = intel.problem();
        const problemText = !problem ? null : ['key', 'model'].includes(problem) ? t(`intel.problem.${problem}`) : problem;
        return json(res, 200, { ok: true, enabled: intel.enabled, model: intel.label, config: intel.config, problem, problemText });
      }
      if (req.method === 'POST' && (p === '/v1/intelligence/test' || p === '/v1/narrator/test')) {
        const intel = p === '/v1/narrator/test' ? narrator.model : intelModel;
        if (!intel.enabled) return json(res, 400, { ok: false, error: t('intel.off') });
        const out = await intel.test();
        return json(res, out.ok ? 200 : 502, out);
      }
      // Direct prompt triage (server/triage.js): rules first; ambiguous asks the intelligence model (ask | do)
      if (req.method === 'POST' && p === '/v1/triage') {
        const out = await triage.classify(await body(req));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      if (req.method === 'POST' && p === '/v1/components') {
        const b = await body(req);
        const a = store.listAgents().find((x) => x.id === b.project || x.path === b.project);
        if (!a) return json(res, 400, { ok: false, error: t('err.unknownProject', { project: b.project || '?' }) });
        const out = store.addComponent({ project: a.path, name: b.name, path: b.path, description: b.description });
        return json(res, out.ok ? 201 : 400, out);
      }
      if (req.method === 'DELETE' && (m = p.match(/^\/v1\/components\/([^/]+)$/))) {
        const out = store.deleteComponent(decodeURIComponent(m[1]));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // What is yours (⚙ › Mine): your private skills and your own tools (server/mine.js)
      if (req.method === 'GET' && p === '/v1/mine') return json(res, 200, { ok: true, ...mine.list() });
      // The systems (a product or business project) and their artifacts (server/systems.js)
      if (req.method === 'GET' && p === '/v1/systems') return json(res, 200, { ok: true, systems: systemsPublic(), kinds: ARTIFACT_KINDS });
      // what each artifact seems to be, what it would use and the order: a proposal for the form
      if (req.method === 'POST' && p === '/v1/systems/suggest') {
        const b = await body(req);
        const agents = store.listAgents();
        const parts = (Array.isArray(b.parts) ? b.parts : []).map((x) => {
          const a = agents.find((y) => y.id === x.project || y.path === x.project);
          const dir = a ? (x.path ? path.join(a.path, x.path) : a.path) : null;
          return { ...x, kind: x.kind || (dir ? detectKind(dir) : 'other'), uses: Array.isArray(x.uses) ? x.uses : [] };
        });
        const proposed = suggestUses(parts.map((x) => (b.redo ? { ...x, uses: [] } : x)));
        const order = orderParts(proposed);
        return json(res, 200, { ok: true, parts: proposed, order: order.ok ? order.order : null, error: order.ok ? undefined : order.error });
      }
      // a system as they were before (a script from an earlier version): it becomes a project and relations
      if (req.method === 'POST' && p === '/v1/systems') {
        const out = store.saveSystem(await body(req));
        if (out.ok) { officesChanged(); systemsChanged(); }
        return json(res, out.ok ? (out.created ? 201 : 200) : 400, out);
      }
      if ((req.method === 'PUT' || req.method === 'DELETE') && (m = p.match(/^\/v1\/systems\/([^/]+)$/))) {
        const out = store.deleteSystem(decodeURIComponent(m[1]));
        return json(res, out.status || 410, out);
      }
      // the company's areas: each one groups projects (⚙ › Company)
      if (req.method === 'GET' && p === '/v1/areas') return json(res, 200, { ok: true, areas: areasPublic() });
      if (req.method === 'POST' && p === '/v1/areas') {
        const out = store.createArea(await body(req));
        if (out.ok) officesChanged();
        return json(res, out.ok ? 201 : 400, out);
      }
      if ((m = p.match(/^\/v1\/areas\/([^/]+)$/)) && (req.method === 'PUT' || req.method === 'DELETE')) {
        const id = decodeURIComponent(m[1]);
        const out = req.method === 'PUT' ? store.updateArea(id, await body(req)) : store.deleteArea(id);
        if (out.ok) officesChanged();
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // what each repository uses of another (⚙ › Map, ⚙ › Repositories): declared, or found exploring
      if (req.method === 'GET' && p === '/v1/relations') return json(res, 200, { ok: true, relations: store.listRelations(q('agent') || null), hows: RELATION_HOWS });
      if (req.method === 'POST' && p === '/v1/relations') {
        const out = store.saveRelation(await body(req));
        if (out.ok) systemsChanged();
        return json(res, out.ok ? (out.created ? 201 : 200) : 400, out);
      }
      // exploring the folders (server/explore.js): the relations their code says, saved as found (yours stay yours)
      if (req.method === 'POST' && p === '/v1/relations/explore') {
        const out = refreshArchitecture(store);
        if (out.added.length) systemsChanged();
        return json(res, 200, { ok: true, ...out });
      }
      // what a repository does with a technology it uses: where, how and what for (server/explore.js)
      if (req.method === 'GET' && p === '/v1/resources/explain') {
        const a = store.getAgent(q('repo') || '');
        if (!a) return json(res, 404, { ok: false, error: t('err.unknownAgent') });
        return json(res, 200, { ok: true, repo: a.id, ...explainInfra(a.path, q('tech') || '') });
      }
      if (req.method === 'DELETE' && (m = p.match(/^\/v1\/relations\/([^/]+)$/))) {
        const out = store.deleteRelation(decodeURIComponent(m[1]));
        if (out.ok) systemsChanged();
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // a brief to a system: a directive to its artifacts, in the order of what each one uses
      if (req.method === 'POST' && (m = p.match(/^\/v1\/systems\/([^/]+)\/brief$/))) {
        const b = await body(req);
        const out = directives.create({ text: b.text, title: b.title, systems: [decodeURIComponent(m[1])], exact: true, ask: false, from: b.from });
        return json(res, out.ok ? 201 : 400, out);
      }
      // what an artifact leaves for the ones that use it (the MCP tool `handoff`)
      if (req.method === 'POST' && p === '/v1/handoff') {
        const b = await body(req);
        const out = directives.handoff({ cwd: b.cwd, text: b.text });
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // the subject matter experts (server/experts.js): a character who knows a skill
      if (req.method === 'GET' && p === '/v1/experts') return json(res, 200, { ok: true, experts: store.listExperts(), skills: knownSkills(store, { dirs: mine.list().dirs, home: mine.home }) });
      // the quick actions a skill offers, suggested from its SKILL.md (to fill an expert's buttons)
      if (req.method === 'GET' && p === '/v1/experts/suggest') return json(res, 200, { ok: true, actions: suggestExpertActions(store, q('skill'), { dirs: mine.list().dirs }) });
      // the instructions of a skill (its SKILL.md), to read them in a modal: from an expert's card or editor
      if (req.method === 'GET' && (m = p.match(/^\/v1\/skills\/([^/]+)$/))) {
        const name = decodeURIComponent(m[1]);
        const skill = readSkill(store, name, { dirs: mine.list().dirs, home: mine.home });
        if (!skill) return json(res, 404, { ok: false, error: t('err.expertNoSkillFile', { skill: name }) });
        return json(res, 200, { ok: true, skill });
      }
      // an expert's quick action: dispatch its prompt to the project agent that knows the skill
      if (req.method === 'POST' && (m = p.match(/^\/v1\/experts\/([^/]+)\/run$/))) {
        const expert = store.findExpert(decodeURIComponent(m[1]));
        if (!expert) return json(res, 404, { ok: false, error: t('err.unknownExpert', { expert: m[1] }) });
        const b = await body(req);
        const prompt = String(b.prompt ?? '').trim();
        if (!prompt) return json(res, 400, { ok: false, error: t('err.expertAction') });
        // the project whose folder has the skill; a personal skill (yours, a plugin's) is read by every agent, so any project can take it
        let agent = skillAgent(store, expert.skill), personal = false;
        if (!agent) {
          const where = (b.agent && store.listAgents().find((x) => x.id === b.agent || x.path === b.agent)) || null;
          if (readSkill(store, expert.skill, { dirs: mine.list().dirs, home: mine.home })) { agent = where || personalSkillAgent(store.listAgents()); personal = !!agent; }
        }
        if (!agent) return json(res, 400, { ok: false, error: t('err.expertNoAgent', { skill: expert.skill }) });
        const text = personal ? `${t('expert.useSkill', { skill: expert.skill })}\n\n${prompt}` : prompt;
        const out = clarify.review({ target: agent.id, entry: 'prompt', session: null, text, from: expert.look?.name || expert.skill });
        return json(res, out.ok ? 200 : 400, out.ok ? { ...out, agent: agent.name } : out);
      }
      if ((req.method === 'POST' && p === '/v1/experts') || (req.method === 'PUT' && (m = p.match(/^\/v1\/experts\/([^/]+)$/)))) {
        const out = store.saveExpert({ ...(await body(req)), ...(m ? { id: decodeURIComponent(m[1]) } : {}) });
        if (out.ok) expertsChanged();
        return json(res, out.ok ? (out.created ? 201 : 200) : 400, out);
      }
      if (req.method === 'DELETE' && (m = p.match(/^\/v1\/experts\/([^/]+)$/))) {
        const out = store.deleteExpert(decodeURIComponent(m[1]));
        if (out.ok) expertsChanged();
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // the end-to-end tests (server/e2e.js): the Playwright reporter tells; the screen asks
      if (req.method === 'POST' && p === '/v1/e2e') {
        const out = e2e.receive(await body(req));
        return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'GET' && p === '/v1/e2e') return json(res, 200, { ok: true, runs: e2e.list() });
      if ((m = p.match(/^\/v1\/e2e\/([\w.-]+)$/))) {
        if (req.method === 'GET') { const run = e2e.get(m[1]); return run ? json(res, 200, { ok: true, run }) : json(res, 404, { ok: false, error: t('e2e.unknown') }); }
        if (req.method === 'DELETE') { const out = e2e.remove(m[1]); return json(res, out.ok ? 200 : out.status || 400, out); }
      }
      if (req.method === 'GET' && (m = p.match(/^\/v1\/e2e\/([\w.-]+)\/(\d+)\/(frame|video|shot)(?:\/(\d+))?$/))) {
        const f = e2e.file(m[1], m[2], m[3], m[4] ?? 0);
        if (!f) return json(res, 404, { ok: false, error: t('e2e.unknown') });
        res.writeHead(200, { 'content-type': f.type, 'content-length': fs.statSync(f.path).size, 'cache-control': 'private, max-age=3600' });
        return fs.createReadStream(f.path).pipe(res);
      }
      // the projects' loops (server/loops.js): steps with success criteria, one after the other
      if (req.method === 'GET' && p === '/v1/loops') return json(res, 200, { ok: true, loops: loops.list() });
      if (req.method === 'POST' && p === '/v1/loops') {
        const out = loops.create(await body(req));
        return json(res, out.ok ? 201 : 400, out);
      }
      // a loop drafted from a prompt by an agent (or by the model chosen in ⚙ › Models): the form fills itself
      if (req.method === 'POST' && p === '/v1/loops/draft') {
        const b = await body(req);
        const a = store.listAgents().find((x) => x.id === b.project || x.path === b.project || x.name === b.project) || null;
        const ask = async (q) => {
          if (intel.enabled) return intel.ask(q);
          const fallback = new Intelligence({ ...intelOpt, getPrefs: () => ({ intelligence: { provider: 'agent', harness: a?.harness || intel.config.harness || 'pi', model: '', timeout: 90 } }) });
          return fallback.ask(q);
        };
        const out = await draftLoop({ prompt: b.prompt, project: a?.name || '', lang: getLanguage(), ask });
        return json(res, out.ok ? 200 : 400, out);
      }
      // the agent reports how the criteria of its step are going (the MCP tool `loop_report`)
      if (req.method === 'POST' && p === '/v1/loops/report') {
        const b = await body(req);
        const out = loops.report({ loop: b.loop, cwd: b.cwd, step: b.step, results: b.results, by: 'agent' });
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      if ((m = p.match(/^\/v1\/loops\/([^/]+)(?:\/(pause|resume|skip|tick|criteria|steps|mark))?$/))) {
        const id = decodeURIComponent(m[1]);
        if (req.method === 'GET' && !m[2]) { const l = loops.get(id); return l ? json(res, 200, { ok: true, loop: l }) : json(res, 404, { ok: false, error: t('err.unknownLoop', { loop: id }) }); }
        if (req.method === 'PUT' && !m[2]) { const out = loops.update(id, await body(req)); return json(res, out.ok ? 200 : out.status || 400, out); }
        if (req.method === 'DELETE' && !m[2]) { const out = loops.remove(id); return json(res, out.ok ? 200 : out.status || 400, out); }
        if (req.method === 'POST' && m[2]) {
          const b = await body(req);
          const out = m[2] === 'criteria' ? loops.addCriteria(id, { criteria: b.criteria ?? b.text, step: b.step })
            : m[2] === 'steps' ? loops.addSteps(id, b.steps ?? b.text)
              : m[2] === 'mark' ? loops.report({ loop: id, step: b.step, results: b.results ?? [{ criterion: b.criterion, met: b.met, note: b.note }], by: 'you' })
                : loops[m[2]](id);
          return json(res, out.ok ? 200 : out.status || 400, out);
        }
      }
      // the MCP server (in each agent) offers your tools that are on: whole, with their scripts
      if (req.method === 'GET' && p === '/v1/mine/tools') return json(res, 200, { ok: true, tools: store.listMine('tool').filter((x) => x.enabled) });
      if ((req.method === 'POST' && p === '/v1/mine') || (req.method === 'PUT' && (m = p.match(/^\/v1\/mine\/([^/]+)$/)))) {
        const out = mine.save({ ...(await body(req)), ...(m ? { id: decodeURIComponent(m[1]) } : {}) });
        return json(res, out.ok ? (out.created ? 201 : 200) : 400, out);
      }
      if (req.method === 'DELETE' && (m = p.match(/^\/v1\/mine\/([^/]+)$/))) {
        const out = mine.remove(decodeURIComponent(m[1]));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // the knowledge loop's proposals (server/curation.js): you approve or discard each one
      if (req.method === 'GET' && p === '/v1/suggestions') return json(res, 200, { ok: true, suggestions: curation.list({ office: q('office') || null, status: q('status') || null }) });
      if ((m = p.match(/^\/v1\/suggestions\/([^/]+)\/(approve|discard)$/))) {
        const id = decodeURIComponent(m[1]);
        const out = m[2] === 'approve' ? curation.approve(id) : curation.discard(id);
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      if (req.method === 'DELETE' && (m = p.match(/^\/v1\/suggestions\/([^/]+)$/))) {
        const out = store.deleteSuggestion(decodeURIComponent(m[1]));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // the work log (server/conclusions.js): the conclusions of the finished work
      if (req.method === 'GET' && p === '/v1/work-log') return json(res, 200, { ok: true, work: store.listWorkLog({ office: q('office') || null, since: q('since') ? Number(q('since')) : null }) });
      if (req.method === 'DELETE' && (m = p.match(/^\/v1\/work-log\/([^/]+)$/))) {
        const out = store.deleteWorkLog(decodeURIComponent(m[1]));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // the impact before it goes: the departments, projects and components it touches, and what is not on the map
      // (with `think`, the model chosen in ⚙ › Models adds its analysis: it takes a while)
      if (req.method === 'POST' && p === '/v1/directives/plan') {
        const b = await body(req);
        const args = { text: b.text, offices: b.offices, targets: b.targets ?? b.projects, systems: b.systems };
        const out = b.think ? await directives.think(args) : directives.plan(args);
        if (out.ok) floor('exec', b.think ? 'think' : 'impact', { text: clip(b.text, 80), total: out.map.targets.length, unknown: out.map.unknown.length, ok: out.insight?.ok });
        return json(res, out.ok ? 200 : 400, out);
      }
      // your answers for a single brief (the brief dialog's 🗺): on the map, and the lines its brief carries
      if (req.method === 'POST' && p === '/v1/impact/answers') {
        const b = await body(req);
        const out = directives.answer({ text: b.text, targets: b.targets, systems: b.systems, answers: b.answers, target: b.target });
        if (out.created?.length) officesChanged();
        if (out.registered?.length) { registry.changed(); bus.emit('offices', company.list()); }
        return json(res, out.ok ? 200 : 400, out);
      }
      // the CEO's order: only words; the planning decides where it goes (DirectiveDesk.order)
      if (req.method === 'POST' && p === '/v1/orders') {
        const b = await body(req);
        const out = await directives.order({ text: b.text, from: b.from });
        return json(res, out.ok ? 201 : out.noArea || out.purpose ? 422 : 400, out);
      }
      if (req.method === 'POST' && p === '/v1/directives') {
        const b = await body(req);
        const out = directives.create({ text: b.text, title: b.title, offices: b.offices, targets: b.targets ?? b.projects, systems: b.systems, answers: b.answers, ask: b.ask !== false, exact: !!b.exact, from: b.from });
        if (out.created?.length) { officesChanged(); for (const o of out.created) floor('exec', 'department', { text: o.name }); }
        if (out.registered?.length) { registry.changed(); bus.emit('offices', company.list()); }
        return json(res, out.ok ? 201 : out.needsAnswers ? 409 : 400, out);
      }
      if ((m = p.match(/^\/v1\/directives\/([^/]+)(\/cancel)?$/))) {
        const id = decodeURIComponent(m[1]);
        if (req.method === 'GET' && !m[2]) { const d = directives.get(id); return d ? json(res, 200, { ok: true, directive: d }) : json(res, 404, { ok: false, error: t('err.unknownDirective') }); }
        if (req.method === 'POST' && m[2]) { const out = directives.cancel(id); return json(res, out.ok ? 200 : out.status || 400, out); }
      }
      // The archive: the company's knowledge (notes, decisions, docs, minutes), its skills and its connectors
      if (req.method === 'GET' && p === '/v1/knowledge') {
        const query = q('q');
        const entries = archive.list({ kind: q('kind'), q: query, office: q('office'), limit: q('limit') });
        if (query && q('from') === 'agent') floor('archive', 'search', { text: query });
        return json(res, 200, { ok: true, entries, counts: archive.counts() });
      }
      if (req.method === 'POST' && p === '/v1/knowledge') {
        const out = archive.save(await body(req), { source: t('events.you') });
        return json(res, out.ok ? (out.created ? 201 : 200) : out.status || 400, out);
      }
      // The archive as a RAG: the chunks that answer a search, with an id to cite them (lexical and,
      // with an embedding provider, semantic). A search that finds nothing is recorded as a gap.
      if (req.method === 'GET' && p === '/v1/knowledge/search') {
        const query = q('q') || '';
        const out = await ragSearch(store, query, { office: q('office') || null, project: q('project') || null, k: Math.min(20, Number(q('k')) || 5), embedder, source: q('source') || null, gap: q('from') === 'agent' });
        if (query && q('from') === 'agent') floor('archive', 'search', { text: query });
        return json(res, 200, { ok: true, ...out });
      }
      // A document into the archive: { url } or { name, text | base64 }, plus kind, title, office, project, tags, validUntil
      // (a YouTube video's or playlist's URL: its transcripts, one document per video)
      if (req.method === 'POST' && p === '/v1/knowledge/import') {
        const b = await body(req);
        // a URL a plugin takes (a YouTube video's or playlist's: its transcripts, one document per video)
        const taken = b.url ? await plugins.importUrl(String(b.url), { ...b, from: b.from || t('events.you') }) : null;
        if (taken) return json(res, taken.ok ? 201 : taken.status || 400, taken);
        const doc = b.url ? await fromUrl(String(b.url)) : fromFile({ name: b.name, text: b.text, base64: b.base64 });
        if (!doc.ok) return json(res, 400, doc);
        const out = archive.save({ kind: b.kind || 'doc', title: b.title || doc.title, body: doc.text, origin: doc.origin, office: b.office || null, project: b.project || null, tags: b.tags, validUntil: b.validUntil ?? null }, { source: b.from || t('events.you') });
        return json(res, out.ok ? 201 : out.status || 400, out);
      }
      // What the agents searched and did not find: to fill it in
      if (req.method === 'GET' && p === '/v1/knowledge/gaps') return json(res, 200, { ok: true, gaps: store.listGaps({ office: q('office') || null }) });
      if (req.method === 'POST' && (m = p.match(/^\/v1\/knowledge\/gaps\/(\d+)\/resolve$/))) { const out = store.resolveGap(m[1]); return json(res, out.ok ? 200 : out.status || 400, out); }
      // The archive's standard way in (server/archive-items.js): its item's JSON Schema, and items of any kind, one or
      // many (JSON or NDJSON), with their content as text, a file or a URL; the same origin again updates its entry
      if (req.method === 'GET' && p === '/v1/archive/schema') return json(res, 200, { ok: true, ...archiveSchema() });
      if (req.method === 'POST' && p === '/v1/archive/items') {
        const ndjson = /ndjson|jsonl/i.test(String(req.headers['content-type'] || ''));
        const got = itemsOf(ndjson ? await readBody(req) : await body(req));
        if (got.error) return json(res, 400, { ok: false, error: got.error });
        const from = typeof req.headers['x-source'] === 'string' ? req.headers['x-source'].slice(0, 60) : t('events.you');
        const out = await addItems(got.items, { save: (x) => archive.save(x), store, source: from, importUrl: (url, opts) => plugins.importUrl(url, opts) });
        return json(res, out.failed === out.results.length ? 400 : out.created ? 201 : 200, out);
      }
      // How the archive is indexed (chunks, embeddings), and indexing it again
      if (req.method === 'GET' && p === '/v1/archive/index') return json(res, 200, { ok: true, ...store.indexStatus(embedder.model), embeddings: embedder.enabled, running: indexer.status.running, error: indexer.status.lastError });
      if (req.method === 'POST' && p === '/v1/archive/reindex') { const chunks = store.indexAll(); indexer.kick(); return json(res, 200, { ok: true, chunks }); }
      if (req.method === 'POST' && p === '/v1/knowledge/generate') {
        const out = archive.generate(await body(req));
        return json(res, out.ok ? 200 : 400, out);
      }
      // a paper's proposals, into the instructions (the company's standards, a department's, a project's)
      if (req.method === 'POST' && (m = p.match(/^\/v1\/knowledge\/([^/]+)\/incorporate$/))) {
        const b = await body(req);
        const out = store.incorporatePaper(decodeURIComponent(m[1]), { only: b.only ?? null });
        if (out.ok) {
          if (out.results.some((r) => r.ok && r.action === 'added' && r.target === 'office')) officesChanged();
          if (out.results.some((r) => r.ok && r.action === 'added' && r.target === 'company')) bus.emit('prefs', prefs());
          floor('archive', 'incorporated', { text: out.entry.title, n: out.results.filter((r) => r.ok && r.action === 'added').length });
          archive.emit('change');
        }
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      if ((m = p.match(/^\/v1\/knowledge\/([^/]+)(\/install)?$/))) {
        const id = decodeURIComponent(m[1]);
        if (m[2] && req.method === 'POST') {
          const b = await body(req);
          const out = archive.install(id, b.targets ?? b.projects);
          return json(res, out.ok ? 200 : out.status || 400, out);
        }
        if (!m[2] && req.method === 'GET') {
          const e = archive.get(id, { touch: q('from') === 'agent' });
          if (e && q('from') === 'agent') floor('archive', 'read', { text: e.title, entryKind: e.kind });
          // with its index: the chunks it was cut into, and how many have their embedding
          return e ? json(res, 200, { ok: true, entry: e, chunks: store.chunksOf(e.id) }) : json(res, 404, { ok: false, error: t('err.unknownKnowledge') });
        }
        if (!m[2] && (req.method === 'PUT' || req.method === 'PATCH')) {
          const out = archive.save({ ...(await body(req)), id });
          return json(res, out.ok ? 200 : out.status || 400, out);
        }
        if (!m[2] && req.method === 'DELETE') {
          const out = archive.remove(id);
          return json(res, out.ok ? 200 : out.status || 400, out);
        }
      }
      // the persona plugins (server/plugins.js): on or off, their departments, their persona; their MCP tools, and
      // their own routes (/v1/plugins/<id>/api/…)
      if (p === '/v1/plugins' && req.method === 'GET') return json(res, 200, { ok: true, plugins: plugins.list() });
      if (p === '/v1/plugins/tools' && req.method === 'GET') return json(res, 200, { ok: true, tools: plugins.tools() });
      if ((m = p.match(/^\/v1\/plugins\/tools\/([a-z0-9_]+)$/)) && req.method === 'POST') {
        const b = await body(req);
        const out = await plugins.callTool(m[1], b.args || {}, { from: b.from || t('events.you') });
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      if ((m = p.match(/^\/v1\/plugins\/([a-z][a-z0-9-]+)(\/data)?$/))) {
        const id = m[1];
        if (req.method === 'DELETE' && m[2]) { const out = plugins.purge(id); return json(res, out.ok ? 200 : out.status || 400, out); }
        if (req.method === 'PUT' && !m[2]) {
          const b = await body(req);
          let out = { ok: true };
          if (b.departments !== undefined) out = plugins.setDepartments(id, b.departments);
          if (out.ok && b.persona !== undefined) out = plugins.setPersona(id, b.persona);
          if (out.ok && b.agent !== undefined) out = plugins.setAgent(id, b.agent || null);
          if (out.ok && b.enabled !== undefined) out = await plugins.setEnabled(id, !!b.enabled);
          return json(res, out.ok ? 200 : out.status || 400, out.ok ? { ok: true, plugin: plugins.list().find((x) => x.id === id) } : out);
        }
      }
      // a plugin's personas: its own ("-") and the others, each one with the agent her work goes to
      if ((m = p.match(/^\/v1\/plugins\/([a-z][a-z0-9-]+)\/personas$/))) {
        if (req.method === 'GET') return plugins.found.has(m[1]) ? json(res, 200, { ok: true, personas: plugins.personasOf(m[1]) }) : json(res, 404, { ok: false, error: t('plugin.err.unknown', { id: m[1] }) });
        if (req.method === 'POST') { const out = plugins.addPersona(m[1], await body(req)); return json(res, out.ok ? 201 : out.status || 400, out); }
      }
      if ((m = p.match(/^\/v1\/plugins\/([a-z][a-z0-9-]+)\/personas\/(-|[a-z0-9][a-z0-9-]*)$/))) {
        const slug = m[2] === '-' ? '' : m[2]; // "-": the plugin's own persona
        if (req.method === 'PUT') { const out = plugins.updatePersona(m[1], slug, await body(req)); return json(res, out.ok ? 200 : out.status || 400, out); }
        if (req.method === 'DELETE') { const out = plugins.removePersona(m[1], slug); return json(res, out.ok ? 200 : out.status || 400, out); }
      }
      // the activity log: its report (GET ?days=30) and what you used of the office (POST { what } or { list: [what] })
      if (p === '/v1/activity' && req.method === 'GET') {
        const r = activity.report({ days: q('days') });
        return json(res, 200, { ok: true, ...r, text: reportText(r) });
      }
      if (p === '/v1/activity' && req.method === 'POST') {
        const b = await body(req);
        const list = (Array.isArray(b.list) ? b.list : [b.what]).slice(0, 50);
        const n = list.filter((w) => activity.ui(w, b.office || null)).length;
        return json(res, 200, { ok: true, n });
      }
      // a brief to a plugin's persona, from her floor (one of her actions and what you wrote)
      if ((m = p.match(/^\/v1\/plugins\/([a-z][a-z0-9-]+)\/brief$/)) && req.method === 'POST') {
        const b = await body(req);
        const out = plugins.brief(m[1], { action: b.action, text: b.text, office: b.office || null, from: b.from, source: b.source || null, count: b.count, persona: b.persona || '' });
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // the personas' work (server/works.js): what each one delivered, and passing it on to the next one
      if (p === '/v1/works/next' && req.method === 'GET') return json(res, 200, { ok: true, next: plugins.nextFor(String(q('kind') || '')) });
      if (p === '/v1/works' && req.method === 'GET') return json(res, 200, { ok: true, works: plugins.works.list({ plugin: q('plugin') || null, persona: url.searchParams.has('persona') ? url.searchParams.get('persona') : undefined, parent: q('parent') || null, sourceKnowledge: q('sourceKnowledge') || null, status: q('status') || null, limit: q('limit') || 20 }) });
      if (p === '/v1/works' && req.method === 'POST') {
        const b = await body(req);
        // the work it starts from: { work: "w-…" }, or just its id; anything else is said, not ignored
        const source = typeof b.source === 'string' && /^w-[\w-]+$/.test(b.source) ? { work: b.source } : b.source ?? null;
        if (source !== null && (typeof source !== 'object' || Array.isArray(source) || !Object.keys(source).length)) return json(res, 400, { ok: false, error: t('works.err.source') });
        const out = plugins.brief(String(b.plugin || ''), { action: b.action, text: b.text, office: b.office || null, from: b.from, source, count: b.count, persona: b.persona || '' });
        return json(res, out.ok ? 201 : out.status || 400, out);
      }
      if ((m = p.match(/^\/v1\/works\/(w-[\w-]+)$/))) {
        if (req.method === 'GET') { const w = plugins.works.get(m[1]); return w ? json(res, 200, { ok: true, work: w }) : json(res, 404, { ok: false, error: t('works.err.unknown', { id: m[1] }) }); }
        if (req.method === 'PATCH') { const out = plugins.works.rename(m[1], await body(req)); return json(res, out.ok ? 200 : out.status || 400, out); }
        if (req.method === 'DELETE') { const out = plugins.works.remove(m[1]); return json(res, out.ok ? 200 : out.status || 400, out); }
      }
      if ((m = p.match(/^\/v1\/works\/(w-[\w-]+)\/deliver$/)) && req.method === 'POST') {
        const out = plugins.works.deliver(m[1], await body(req));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      if (req.method === 'GET' && (m = p.match(/^\/v1\/works\/(w-[\w-]+)\/files\/(\d+)$/))) {
        const f = plugins.works.file(m[1], m[2]);
        if (!f) return json(res, 404, { ok: false, error: t('err.notFound') });
        res.writeHead(200, { 'content-type': f.type, 'content-length': fs.statSync(f.file).size, 'cache-control': 'no-cache' });
        return fs.createReadStream(f.file).pipe(res);
      }
      if ((m = p.match(/^\/v1\/plugins\/([a-z][a-z0-9-]+)\/api(\/.*)?$/))) {
        const out = await plugins.route(m[1], { method: req.method, path: m[2] || '', query: url.searchParams, body: () => body(req) });
        if (!out) throw new HttpError(404, t('err.notFound'));
        if (out.redirect) { res.writeHead(302, { location: out.redirect }); return res.end(); }
        if (out.page) return page(res, out.status || 200, out.page.title, out.page.text, out.page.close);
        return json(res, out.status || 200, out.json ?? { ok: true });
      }
      if (req.method === 'POST' && p === '/v1/messages') {
        const out = handleMessage(await body(req));
        return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'POST' && p === '/v1/commands') {
        const out = handleMessage({ ...(await body(req)), type: 'command' });
        return json(res, out.ok ? 200 : 400, out);
      }
      // the engines that draw the office and the themes of its people (server/addons.js)
      if ((m = p.match(/^\/v1\/(engine|theme)s$/)) && req.method === 'GET') return json(res, 200, { ok: true, [`${m[1]}s`]: m[1] === 'engine' ? engines() : themes() });
      if (/^\/v1\/(engine|theme)s\/scan$/.test(p) && req.method === 'POST') { store.addons.scan(); addonsChanged(); return json(res, 200, { ok: true, engines: engines(), themes: themes() }); }
      if ((m = p.match(/^\/v1\/(engine|theme)s\/([a-z][a-z0-9-]+)$/)) && req.method === 'PUT') {
        const out = changeAddon(m[1], m[2], await body(req));
        return json(res, out.ok ? 200 : out.status || 400, out);
      }
      // where more of them come from: your repositories and folders (server/marketplaces.js)
      if (p === '/v1/marketplaces' && req.method === 'GET') return json(res, 200, { ok: true, marketplaces: store.marketplaces.list(prefs().lang) });
      if ((m = p.match(/^\/v1\/marketplaces(?:\/([a-z][a-z0-9-]+)(?:\/(update|install))?)?$/)) && ['POST', 'DELETE'].includes(req.method)) {
        const M = store.marketplaces, [, id, what] = m;
        let out = null;
        if (req.method === 'DELETE' && id && !what) out = M.remove(id);
        else if (req.method === 'POST' && !id) out = await M.add((await body(req)).source);
        else if (req.method === 'POST' && what === 'update') out = await M.update(id);
        else if (req.method === 'POST' && what === 'install') { const b = await body(req); out = M.install(id, b.type, b.id); if (out.ok) addonsChanged(); }
        if (!out) throw new HttpError(404, t('err.notFound'));
        return json(res, out.ok ? 200 : out.status || 400, out.ok ? { ...out, marketplaces: M.list(prefs().lang) } : out);
      }
      // what the browser loads of them (their code and their assets)
      if (req.method === 'GET' && (m = p.match(/^\/(engine|theme)s\/([a-z][a-z0-9-]+)\/(.+)$/))) {
        const file = store.addons.file(m[1], m[2], decodeURIComponent(m[3]));
        return file ? serveFile(file, res) : json(res, 404, { ok: false, error: t('err.notFound') });
      }
      // a plugin's browser part (its client, its texts, its assets: never its server code)
      if (req.method === 'GET' && (m = p.match(/^\/plugins\/([a-z][a-z0-9-]+)\/(.+)$/))) {
        const file = plugins.file(m[1], decodeURIComponent(m[2]));
        return file ? serveFile(file, res) : json(res, 404, { ok: false, error: t('err.notFound') });
      }
      if (req.method === 'GET' && !p.startsWith('/v1/')) return serveStatic(p, res);
      throw new HttpError(404, t('err.notFound'));
    } catch (err) {
      json(res, err.status || 400, { ok: false, error: err.message });
    }
  };

  // ---------- WebSocket ----------
  //
  // client → server: { type: 'event' | 'chat' | 'poke' | 'command' | 'view' | 'prefs', ..., id? }
  //                  (with `id` it replies { type: 'ack', id, ... })
  // server → client: { type: 'hello' }, { type: 'snapshot', state }, { type: 'event', event, session, office },
  //                  { type: 'tasks' | 'pipelines' | 'targets' | 'appearance' | 'weather' | 'prefs' | 'offices', … }
  // Each viewer receives what belongs to the office it watches (conn.view).

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY });
  let connSeq = 0;
  const viewers = () => [...wss.clients].filter((c) => c.readyState === 1 && !c.conn?.agent);
  const viewOf = (c) => valid(c.conn?.view);
  const broadcast = (msg) => { const data = JSON.stringify(msg); for (const c of viewers()) c.send(data); };
  const toOffice = (id, msg) => { const data = JSON.stringify(msg); for (const c of viewers()) if (viewOf(c) === id) c.send(data); };
  /** To each viewer, its office's data (computed once per office). */
  const perOffice = (make) => {
    const cache = new Map();
    for (const c of viewers()) {
      const id = viewOf(c);
      if (!cache.has(id)) cache.set(id, JSON.stringify(make(id)));
      c.send(cache.get(id));
    }
  };
  company.on('event', (id, event, session) => toOffice(id, { type: 'event', event, session, office: id }));
  company.on('event', (id, event) => bus.emit('activity', id, event));
  // a turn that ended in an error (`turn_end` with its `error`) fails the task it was doing
  // (not while its subagents still work in the background: `pending`; their hand-back brings another turn)
  company.on('event', (_id, event) => { if ((event.kind === 'turn_end' && !event.pending) || event.kind === 'done') hub.sessionSettled(event.session, event.kind === 'turn_end' ? event.error : null); });
  // past your threshold, the agent is asked to compact its context (server/compact.js)
  const compactor = new Compactor({ prefs, hub, herdr, company });
  company.on('event', (id, event, session) => compactor.onEvent(id, event, session));
  // a turn ended: with the narrator's model on, who worked in it says what they did (a bubble)
  company.on('event', (id, event) => {
    if (event.kind !== 'turn_end' || !event.session || event.session === 'office') return;
    narrator.turnEnded(id, event.session, ({ role, text }) => company.ingest('generic', { session: 'office', office: id, kind: 'narrate', role, text })).catch(() => {});
  });
  // your threshold in your Claude Code's settings too (only the real office passes the file: never a test)
  syncClaudeCompact(claudeSettings, store.getPrefs());
  // a loop looks at whether its project is working or idle (server/loops.js)
  company.on('event', (id, event, session) => loops.onEvent(id, event, session));
  company.on('event', (id, event) => activity.onEvent(id, event));
  loops.on('change', (list) => broadcast({ type: 'loops', loops: list }));
  // the knowledge loop's proposals, and the conclusions it reads (server/curation.js)
  curation.on('change', () => perOffice((id) => ({ type: 'suggestions', suggestions: curation.list({ office: id }), workLog: store.listWorkLog({ office: id, limit: 20 }) })));
  e2e.on('change', (runs) => broadcast({ type: 'e2e', runs }));
  bus.on('experts', () => broadcast({ type: 'experts', experts: store.listExperts() }));
  // a plugin turned on or off, moved, or its persona changed: the clients get the list again
  plugins.on('change', () => broadcast({ type: 'plugins', plugins: plugins.list() }));
  // a department that gets an agent (or another kind, or loses one): its plugins' skills go to its folders
  // (not once the office is closing: its database may be closed already)
  const pluginSkills = () => { if (plugins.stopped) return; for (const x of plugins.list()) if (x.running) plugins.syncSkills(x.id); };
  registry.on('change', pluginSkills);
  bus.on('offices', () => { if (plugins.stopped) return; pluginSkills(); broadcast({ type: 'plugins', plugins: plugins.list() }); });
  company.on('reset', (id) => toOffice(id, { type: 'snapshot', state: fullState(id) }));
  services.on('change', (id) => toOffice(id, { type: 'services', services: services.list(id), office: id }));
  // the switch: its cables changed, or one carried data (its LED blinks)
  sources.on('change', () => broadcast({ type: 'sources', sources: sources.list() }));
  // the antenna (server/antenna.js): a relay cable stays connected while it is plugged in; what Duet and the remote
  // sessions send comes through it (their events replayed here, their requests waiting for you)
  const antenna = new Antenna({
    sources, say,
    local: (route, payload) => fetch(`http://127.0.0.1:${port}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000) }).then((r) => r.json()),
    brief: ({ text, office, from }) => briefToDepartment({ text, from }, valid(office)),
    status: () => officeStatus({ company, prompts: (id) => promptsOf(id).length }),
    ...antennaOpt,
  });
  antenna.on('change', (requests) => broadcast({ type: 'antenna', requests }));
  sources.on('read', (r) => broadcast({ type: 'source-read', ...r }));
  for (const from of [prompts, permissions]) from.on('change', (id) => toOffice(id, { type: 'prompts', prompts: promptsOf(id), office: id }));
  // the agents that are signed out show it before you send them anything: a look at the start, and now and then
  const lookHealth = () => { const by = new Map(); for (const a of store.listAgents()) if (!by.has(a.harness)) by.set(a.harness, a.bin || null); health.refresh(by).catch(() => {}); };
  const healthTimer = setInterval(lookHealth, 10 * 60_000);
  healthTimer.unref();
  hub.on('change', () => perOffice((id) => ({ type: 'tasks', ...hub.snapshot(id) })));
  pipelines.on('change', () => perOffice((id) => ({ type: 'pipelines', ...pipelines.snapshot(id) })));
  registry.on('change', () => perOffice((id) => ({ type: 'targets', targets: registry.targets(id) })));
  bus.on('appearance', (id, a) => toOffice(id, { type: 'appearance', appearance: a, office: id }));
  bus.on('weather', (id, w) => toOffice(id, { type: 'weather', weather: w, office: id }));
  bus.on('addons', () => broadcast({ type: 'addons', engines: engines(), themes: themes() }));
  bus.on('prefs', (pr) => broadcast({ type: 'prefs', prefs: pr }));
  bus.on('offices', (list) => broadcast({ type: 'offices', offices: list }));
  bus.on('herdr', (st) => broadcast({ type: 'herdr', herdr: st }));
  asks.on('change', (a) => toOffice(a.office, { type: 'ask', ask: publicAsk(a) }));
  clarify.on('change', (c) => toOffice(c.office, { type: 'clarify', clarify: c }));
  // the two floors every office shares: the directives, the archive and what happens on them
  directives.on('change', (list) => broadcast({ type: 'directives', directives: list }));
  bus.on('systems', () => broadcast({ type: 'systems', systems: systemsPublic() }));
  archive.on('change', () => broadcast({ type: 'archive', archive: archive.snapshot() }));
  bus.on('floor', (ev) => broadcast({ type: 'floor', event: ev }));
  // how each office is doing (the executive floor's wall): at most once a second
  let overviewTimer = null;
  const overviewSoon = () => { overviewTimer ??= setTimeout(() => { overviewTimer = null; broadcast({ type: 'overview', overview: overview() }); }, 1000); overviewTimer.unref?.(); };
  company.on('event', overviewSoon);
  hub.on('change', overviewSoon);
  lookHealth();
  for (const id of company.ids()) weatherOf(id);

  wss.on('connection', (ws, req) => {
    // `?office=<id>`: a viewer that watches that office without changing the chosen one (a subagent's pane)
    const wanted = new URL(req?.url || '/', 'http://localhost').searchParams.get('office');
    const conn = ws.conn = { id: ++connSeq, agent: null, view: wanted && company.has(wanted) ? wanted : view(), send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)) };
    ws.send(JSON.stringify({ type: 'hello', ...info() }));
    ws.send(JSON.stringify({ type: 'snapshot', state: fullState(conn.view) }));
    // A browser page (it sends an Origin, Node clients do not) that does not say `client` was loaded
    // from an older office (0.8.1 or before): its code cannot reload itself, so it is told to.
    const stale = req?.headers?.origin ? setTimeout(() => { if (!conn.client) conn.send({ type: 'error', error: t('server.outdatedPage', { version: VERSION }) }); }, outdatedAfter) : null;
    stale?.unref?.();
    ws.on('close', () => { clearTimeout(stale); hub.unregister(conn.id); });
    ws.on('message', (data) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return ws.send(JSON.stringify({ type: 'error', error: 'invalid json' })); }
      const out = handleMessage(msg, conn);
      if (msg?.type === 'view' && out.ok) ws.send(JSON.stringify({ type: 'snapshot', state: fullState(conn.view) }));
      // `task` uses `id` for its own task id; the ack goes with `ref`.
      const ref = ['task', 'pipeline_start', 'run'].includes(msg?.type) ? msg.ref : msg?.id;
      if (ref !== undefined) ws.send(JSON.stringify({ type: 'ack', id: ref, ...out }));
      else if (!out.ok) ws.send(JSON.stringify({ type: 'error', error: out.error }));
    });
  });

  const onUpgrade = (viaUnix) => (req, sock, head) => {
    const pathname = urlOf(req)?.pathname;
    try {
      if (!WS_PATHS.has(pathname)) throw new HttpError(404, 'not found');
      if (!viaUnix) checkBrowserAccess(req, host, port);
    } catch (err) {
      sock.end(`HTTP/1.1 ${err.status || 400} ${err.message}\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws, req));
  };

  // ---------- listeners ----------

  const tcp = http.createServer(handler(false));
  tcp.on('upgrade', onUpgrade(false));
  await new Promise((resolve, reject) => {
    tcp.once('error', reject);
    tcp.listen(port, host, () => { tcp.off('error', reject); resolve(); });
  });
  port = tcp.address().port; // in case 0 was requested (any free port)
  hub.officeUrl = officeUrl();
  // the plugged-in antennas connect to their relays now that the office has its address
  antenna.sync();

  let unix = null;
  if (socket) {
    try {
      unix = http.createServer(handler(true));
      unix.on('upgrade', onUpgrade(true));
      await listenUnix(unix, socket);
      socketPath = socket;
      hub.socket = socket;
    } catch (err) {
      unix = null;
      say(t('server.socketUnavailable', { file: socket, error: err.message }));
    }
  }

  say(t('server.started', { version: VERSION, url: `http://${host}:${port}` }));
  // From the browser: on a local machine, localhost and 127.0.0.1 are the same office.
  if (LOOPBACK.has(host)) say(t('server.browser', { urls: `http://127.0.0.1:${port}  ·  http://localhost:${port}` }));
  say(t('server.api', { socket: socketPath ? `  ·  socket: ${socketPath}` : '' }));

  return {
    company,
    plugins,
    activity,
    office,
    hub,
    pipelines,
    registry,
    asks,
    clarify,
    archive,
    embedder,
    indexer,
    standup,
    mine,
    directives,
    loops,
    curation,
    triage,
    e2e,
    overview,
    bus,
    herdr,
    subPanes,
    services,
    prompts,
    promptsOf,
    sources,
    antenna,
    systemsPublic,
    answerPrompt,
    appearance: (id = view()) => store.getAppearance(id),
    weatherOf,
    get weather() { return weatherOf(view()); },
    fullState,
    setPrefs,
    launchStartAgent,
    url: `http://${host}:${port}`,
    socket: socketPath,
    command,
    handleMessage,
    store,
    async close() {
      stopDemo?.();
      antenna.stop();
      standup.stop();
      loops.stop();
      await plugins.stop();
      curation.stop();
      e2e.close();
      indexer.stop();
      clearTimeout(overviewTimer);
      for (const w of weathers.values()) w.stop();
      weatherShared?.stop?.();
      herdr?.stop();
      services.stop();
      subPanes?.stop();
      clearInterval(healthTimer);
      reach.close();
      permissions.close();
      hub.stopAll();
      for (const c of wss.clients) c.terminate();
      // `close()` stops accepting new connections but waits for the open ones (a browser's keep-alive,
      // an idle socket): a terminal that quits would hang here and never reach `process.exit(0)`.
      // So after each `close()` we force the remaining connections shut.
      await Promise.all([tcp, unix].filter(Boolean).map((s) => new Promise((r) => {
        s.close(r);
        s.closeAllConnections?.();
      })));
      if (socketPath) fs.rmSync(socketPath, { force: true });
      if (ownStore) store.close();
    },
  };
}

// Only your user can open the Unix socket (0600) and it does not clash with other ports.
async function listenUnix(server, file) {
  // macOS limits a socket path to 104 bytes (sun_path).
  if (Buffer.byteLength(file) > 103) throw new Error(t('server.socketTooLong'));
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  if (fs.existsSync(file)) {
    const alive = await new Promise((resolve) => {
      const c = net.connect(file, () => { c.destroy(); resolve(true); });
      c.on('error', () => resolve(false));
    });
    if (alive) throw new Error(t('server.socketBusy'));
    fs.rmSync(file, { force: true }); // left over from a run that did not close properly
  }
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(file, () => { server.off('error', reject); resolve(); });
  });
  fs.chmodSync(file, 0o600);
}

// A website open in your browser must not be able to read or inject events into the office:
// foreign Hosts (DNS rebinding) and Origins from other sites are rejected. Non-browser clients
// (curl, hooks, plugins) send no Origin and pass.
/** Who a question is for: the character asked (`role`) and/or the session chosen (only when given). */
function askTarget(m) {
  const role = normRole(m?.role);
  // subId: a newcomer was asked (a subagent): its newcomer answers in the game, not its role's character
  return { ...(role ? { role } : {}), ...(typeof m?.session === 'string' && m.session ? { session: m.session } : {}), ...(typeof m?.subId === 'string' && m.subId ? { subId: m.subId.slice(0, 60) } : {}) };
}

function checkBrowserAccess(req, boundHost, port) {
  const hostHeader = req.headers.host || '';
  const hostname = hostHeader.replace(/:\d+$/, '');
  if (LOOPBACK.has(boundHost) && hostname && !LOOPBACK.has(hostname)) throw new HttpError(403, t('err.hostDenied'));
  const origin = req.headers.origin;
  if (!origin) return;
  try {
    const o = new URL(origin);
    if (o.host === hostHeader) return; // the web view itself
    if (LOOPBACK.has(o.hostname) && Number(o.port || 80) === port) return;
  } catch { /* invalid origin */ }
  throw new HttpError(403, t('err.originDenied'));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, t('err.tooLarge'))); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** A small page for the browser (the sign-in's way back), in the office's language. */
function page(res, status, title, text, close = '') {
  const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><body style="font:16px system-ui;background:#1d2230;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><main style="max-width:32em;text-align:center"><h1 style="font-size:20px">${esc(title)}</h1><p>${esc(text)}</p>${close ? `<p style="opacity:.7">${esc(close)}</p>` : ''}</main>`);
}

function json(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function serveStatic(pathname, res) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) return json(res, 403, { ok: false });
  return serveFile(file, res);
}

function serveFile(file, res) {
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { ok: false, error: 'not found' });
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
}
