// Integration server: HTTP/JSON API + WebSocket, over TCP (localhost) and a Unix socket.
// Used by `npm start` (no interface) and the `dev-team-office` executable (with the office in the terminal).
//
// One instance is a company: it can hold several offices (teams or domains). Each viewer (the
// web, the terminal) watches one office at a time and receives only that office's data; the chosen
// one is saved in the settings. The settings (language, time zone, weather, herdr…) and each
// office's appearance are saved in the SQLite database.

import http from 'node:http';
import { EventEmitter } from 'node:events';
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
import { Kernel } from './kernel.js';
import { Orgs } from './domain/orgs.js';
import { foldersOf } from './orders.js';
import { Layouts } from './domain/layouts.js';
import { screenOfCharacter } from './screen-maker.js';
import { Apps } from './domain/apps.js';
import { officeApps, writer } from './app-maker.js';
import { guestDoor } from './guest-door.js';
import { linkOffices } from './links.js';
import { characters } from './cast.js';
import { cardOf } from '../public/sdk/abilities.js';
import { itemsOf } from '../character-sdk/index.js';
import { createCapabilities } from './capabilities.js';
import { spaceOf } from './space.js';
import { createHands } from './hands.js';
import { createSealed } from './sealed.js';
import { createKeys } from './keys.js';
import { Workshop } from './workshop.js';
import { Bodies } from './bodies.js';
import { Compactor, syncClaudeCompact } from './compact.js';
import { Narrator } from './narrator.js';
import { briefDepartment } from './people.js';
import { Mine } from './mine.js';
import { Standup } from './standup.js';
import { detectComponents } from './components.js';
import { refreshArchitecture } from './architecture.js';
import { detectKind, orderParts } from './systems.js';
import { search as ragSearch, createEmbedder, createIndexer } from './rag.js';
import { Sources } from './sources.js';
import { Antenna, officeStatus } from './antenna.js';
import { PluginHost } from './plugins.js';
import { ADDON_TYPES } from './addons.js';
import { AskDesk } from './asks.js';
import { Archive } from './archive.js';
import { setupDepartment, refreshDepartments } from './departments.js';
import { DirectiveDesk } from './directives.js';
import { LoopDesk } from './loops.js';
import { ConclusionLog } from './conclusions.js';
import { CurationDesk } from './curation.js';
import { expertOfTool } from './experts.js';
import { ActivityLog } from './activity.js';
import { Intelligence } from './intelligence.js';
import { TriageDesk } from './triage.js';
import { AdviceDesk } from './advice.js';
import { E2EDesk } from './e2e.js';
import { openStore, dbFile, MAIN_OFFICE } from './store.js';
import { OfficeWeathers } from './weathers.js';
import { officesOverview } from './overview.js';
import { openStartAgent } from './start-agent.js';
import { Launchers } from './launchers.js';
import { PromptLedger } from './prompt-ledger.js';
import { Herdr, paneRole, quote } from './herdr.js';
import { clip, normRole } from './roles.js';
import { SubPanes } from './subpanes.js';
import { ServiceHub } from './services.js';
import { PermissionDesk } from './permissions.js';
import { PromptHub } from './prompts.js';
import { defaultLook, setTheme } from '../public/sim.js';
import { detectHarness, projectRoot } from '../integrations/common/devteam.mjs';
import { t, setLanguage, getLanguage } from '../public/i18n.js';
import { insideDir as inside, insideDir, realDir } from './paths.js';
import { HttpError, sendJson } from './router.js';
import { LOOPBACK, MAX_BODY, checkBrowserAccess, checkPort, listenUnix, requestOf, serveStatic, urlOf } from './http.js';
import { officeRouter } from './routes/index.js';
import { officeMessages } from './messages.js';
import { IdeaDesk } from './ideas/index.js';
import { unfinishedIdeas } from './ideas/unfinished.js';
import { checkupIdeas } from './ideas/checkup.js';
import { everydayIdeas } from './ideas/everyday.js';
import { foundIdeas } from './ideas/found.js';

export const VERSION = '0.35.0';
export const DEFAULT_PORT = 4317;
export const DEFAULT_HOST = '127.0.0.1';
const CLI = fileURLToPath(new URL('../bin/dev-team-office.js', import.meta.url));
const WS_PATHS = new Set(['/v1/ws', '/ws']);

export function defaultSocketPath() {
  return process.env.DEV_TEAM_OFFICE_SOCKET || path.join(os.homedir(), '.dev-team-office', 'office.sock');
}

// A task requested through the API does not choose an executable or arguments: only a registered
// agent (⚙ › Repositories) defines that, and it is used when sending it a prompt (/v1/agents/:id/prompt).
const publicTask = ({ launch, meta, ...task } = {}) => task;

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
export async function startServer({ port = DEFAULT_PORT, host = DEFAULT_HOST, socket = defaultSocketPath(), log = () => {}, db, weather: weatherOpt, places: placesOpt, health: healthOpt, services: servicesOpt, herdr: herdrOpt, asks: asksOpt = {}, clarify: clarifyOpt = {}, launchers: launchersOpt = {}, rag: ragOpt = {}, standup: standupOpt = {}, mine: mineOpt = {}, links: linksOpt = {}, loops: loopsOpt = {}, curation: curationOpt = {}, plugins: pluginsOpt = {}, kernel: kernelOpt = {}, keys: keysOpt = {}, workshop: workshopOpt = {}, claudeSettings = null, integrations = null, intelligence: intelOpt = {}, e2e: e2eOpt = {}, departments: deptOpt = {}, connections: connOpt = {}, sources: sourcesOpt = {}, antenna: antennaOpt = {}, permissions: permissionsOpt = {}, mode = 'terminal', outdatedAfter = 3000 } = {}) {
  const ownStore = !db || typeof db === 'string';
  // the address first: when another office is there, this one must not have brought its data up to date
  if (ownStore && port) await checkPort(port, host);
  const store = ownStore ? openStore(db || dbFile(), { office: true }) : db; // oficinas, agentes, ajustes e historial
  setLanguage(store.getPrefs().lang);
  // the graphic theme decides the cast's defaults (their names in the log and the texts, too)
  setTheme(store.getPrefs().theme);
  const company = new Company({ store });
  company.setMaxListeners(30); // each part of the office follows its events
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
  hub.setMaxListeners(30);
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
  // the kernel (server/kernel.js): the characters made of data (character-sdk), with their clock, memory and permissions
  const { autostart: kernelStart = true, ...kernelRest } = kernelOpt;
  const capabilities = createCapabilities({ installed: () => launchers.installed(), home: connOpt.home });
  const hands = createHands({ hub, installed: () => launchers.installed(), can: capabilities.has, mayUse: (id) => kernel.mayUse(id), root: store.file && store.file !== ':memory:' ? path.join(path.dirname(store.file), 'crew-agents') : null });
  const search = async (query, office, limit) => (await ragSearch(store, query, { office, k: limit, embedder, gap: false })).results.map((x) => ({ id: String(x.entryId), title: x.title, text: x.text || '', kind: x.kind || '' }));
  const kernel = new Kernel({
    store, log, ...kernelRest,
    services: {
      sources, zone: (id) => company.zoneOf(valid(id)),
      save: (entry, opts) => archive.save(entry, opts),
      ask: (o) => intel.ask(o),
      propose: ({ text, office, from }) => briefToDepartment({ text, from }, valid(office)),
      search,
      view: (what, office) => officeItems(what, office), hand: (x) => hands.hand(x),
    },
  });
  const keys = createKeys({ store, ...keysOpt });
  const plugins = new PluginHost({
    store, log, ...pluginsOpt,
    services: {
      kernel, archive, registry, hub, company, sources, keys,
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
  hub.allowsFor = (dir, harness) => [...plugins.allowsFor(dir, harness), ...hands.allowsFor(dir, harness)];
  pluginsRef = plugins;
  // the characters made of data are asked like any other, and tell how they go at their desk
  // what somebody else asks for is done with nothing of yours at hand
  plugins.works.sealed = createSealed({ find: () => launchers.claude() });
  plugins.works.use('crew', { lend: (id) => kernel.lend(id), find: (id) => kernel.asked(id), who: (id) => kernel.who(id), start: (id, request, line) => kernel.answer(id, request, line), instead: (tried, who) => hands.another(kernel.mayUse(String(who).replace(/^crew:/, '')), tried) });
  plugins.works.on('change', (w, x) => { if (x?.said && w.plugin.startsWith('crew:')) kernel.emit('say', { id: w.plugin.slice(5), office: w.office, text: x.said }); });
  await plugins.start().then(() => pluginsOpt.watch !== false && plugins.watch(pluginsOpt.watch));
  // who is in which organization: rules over a repository (server/domain)
  const everyone = () => characters({ store, plugins, kernel, peers }), ours = () => everyone().filter((c) => c.kind !== 'peer').map(cardOf);
  const orgs = new Orgs({ repo: store.records('org'), known: (id) => links.person(id) || everyone().find((c) => c.id === id) || null, projects: () => foldersOf(store), people: () => links.people() });
  const layouts = new Layouts({ repo: store.records('layout'), screenOf: (id) => { const c = everyone().find((x) => x.id === id); return screenOfCharacter(c, c?.plugin ? plugins.screen(c.plugin) : null); } });
  // the apps: what you open that is not someone. Each port is what the characters already use
  const apps = new Apps({
    repo: store.records('app'), runs: store.records('app-run'), own: officeApps(log), log,
    ports: {
      cards: () => everyone().map(cardOf), works: plugins.works, search, source: (id) => sources.get(id), look: (what, office) => officeItems(what, office), write: writer((q) => madeWith().ask(q)),
      read: async (id, query, at) => { const out = await sources.read(id, query, { as: 'plugins' }); if (!out.ok) throw new Error(out.error || '?'); return itemsOf(out, at); },
      save: async ({ app, ...entry }) => archive.save(entry, { source: `app:${app}` }), team: async (text, office) => briefToDepartment({ text }, valid(office)),
    },
  });
  // the characters with code that are being made: written by an agent of yours, checked apart, turned on by you
  const workshop = new Workshop({
    store, hub, hands, plugins, keys, root: plugins.home && path.join(path.dirname(plugins.home), 'plugin-drafts'),
    crew: () => kernel.list().map((x) => x.id), installed: () => launchers.installed(), tell: (x) => kernel.notify(x), hush: (id) => kernel.hush(id), ...workshopOpt,
  });
  /** The office itself as items, for the characters that look at it (character-sdk VIEWS). */
  function officeItems(what, office) {
    const ids = office ? [valid(office)] : company.ids();
    const here = (x) => ids.includes(x.office || MAIN_OFFICE);
    if (what === 'tasks') return [...hub.tasks.values()].filter(here).map(taskItem);
    if (what === 'services') return services.list().filter(here).map((x) => ({ id: x.id, title: x.name, status: x.status, office: x.office, at: x.startedAt }));
    if (what === 'proposals') return ids.flatMap((id) => curation.list({ office: id })).filter((x, i, all) => x.status === 'pending' && all.findIndex((y) => y.id === x.id) === i).map((x) => ({ id: x.id, title: x.title, text: x.body || '', kind: x.kind }));
    if (what === 'agents') return registry.targets().filter((x) => x.registered && here(x)).map((x) => ({ id: x.id, title: x.name, agent: x.harness, working: !!x.sessions?.some((q) => q.live), office: x.office }));
    // what waits for your answer
    return ids.flatMap((id) => [
      ...promptsOf(id).map((x) => ({ id: x.id, title: x.summary || x.agent, at: x.since })),
      ...clarify.list(id).filter((x) => x.status === 'asking').map((x) => ({ id: x.id, title: x.text, at: x.createdAt })),
      ...[...hub.tasks.values()].filter((x) => x.question && (x.office || MAIN_OFFICE) === id).map((x) => ({ id: x.id, title: x.question, at: x.updatedAt })),
    ]).map((x) => ({ ...x, title: String(x.title || '').replace(/\s+/g, ' ').trim() }));
  }
  const taskItem = (x) => ({ id: x.id, title: String(x.text || '').split('\n')[0].slice(0, 200), status: x.status, agent: x.agent || '', cause: x.cause || '', office: x.office || MAIN_OFFICE, at: x.updatedAt });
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
  // the lightweight triage of direct prompts when the words are ambiguous (server/triage.js)
  const triage = new TriageDesk({ intelligence: intel });
  const advice = new AdviceDesk({ intelligence: intel, log, advisers: (office) => kernel.advisers(office), around: () => ({ cards: ours(), apps: apps.list(), agents: capabilities.list() }) });
  // the narrator: a fast model of yours (prefs.narrator) or the rules, from the real log (server/narrator.js)
  const narrator = new Narrator({ model: new Intelligence({ getPrefs: () => store.getPrefs(), onUsage, ...intelOpt, prefKey: 'narrator' }), company });
  const directives = new DirectiveDesk({ store, registry, hub, pipelines, archive, company, intel });
  // who comes in from outside, and the other offices you go in to
  const links = linkOffices({ store, keys, works: plugins.works, cards: ours, brief: (msg, office) => briefToDepartment(msg, office), clarify, hub, directives, company, orgs, waits: () => company.ids().reduce((n, id) => n + promptsOf(id).length, 0) }, linksOpt), { guests, peers } = links;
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
  // what to do next (server/ideas): each source brings what it knows, and nothing starts until you give it
  const projectsOf = (office) => store.listAgents().filter((a) => (a.office || MAIN_OFFICE) === office && !a.path.split(path.sep).includes('plugin-agents')).map(({ id, name, path: dir, harness }) => ({ id, name, path: dir, harness }));
  /** The model of ⚙ › Models or, without one, an agent of yours answering a question (read-only). */
  const modelOr = (harness, timeout = 90) => (intel.enabled ? intel : new Intelligence({ ...intelOpt, getPrefs: () => ({ intelligence: { provider: 'agent', harness: harness || intel.config.harness || 'pi', model: '', timeout } }) }));
  // what makes something by talking (a character, an app), and writes for an app: the office's model, or an agent of a project
  const madeWith = () => { const own = store.listAgents()[0]?.harness; return own ? modelOr(own, 120) : intel; };
  const askModel = (q, harness) => modelOr(harness).ask(q);
  const readmeOf = (p) => { try { const f = fs.readdirSync(p.path).find((n) => /^readme(\.|$)/i.test(n)); return f ? fs.readFileSync(path.join(p.path, f), 'utf8') : ''; } catch { return ''; } };
  const memoOf = (name) => ({ get: (office) => store.getMemo(`${name}:${office}`), set: (office, v) => store.setMemo(`${name}:${office}`, v) });
  const found = foundIdeas({ memory: memoOf('ideas-found'), projects: projectsOf, readme: readmeOf, ask: (q, [p]) => askModel(q, p.harness), done: (office) => [...hub.tasks.values()].filter((x) => x.office === office).map((x) => x.title) });
  const ideas = new IdeaDesk({
    memory: memoOf('ideas'), log,
    run: {
      order: (x) => handleMessage({ type: 'order', text: x.text, target: x.target, role: x.role, office: x.office }),
      resume: (x) => hub.resume(x.task),
      work: (x) => plugins.brief(x.plugin, { action: x.action, text: x.text, persona: x.persona, office: x.office, from: t('events.you') }),
    },
  })
    .use('unfinished', unfinishedIdeas({ tasks: () => [...hub.tasks.values()] }))
    .use('found', found)
    .use('checkup', checkupIdeas({ projects: projectsOf }))
    .use('everyday', everydayIdeas({ projects: projectsOf, kindOf: (id) => store.getOffice(id)?.kind || 'dev' }))
    .use('plugins', ({ office }) => plugins.ideas(office));
  // the end-to-end tests, watched (server/e2e.js): what the Playwright reporter tells, with its traces
  // the 3D bodies of the characters (public/sdk/body.js), next to the database
  const bodies = new Bodies(store.file && store.file !== ':memory:' ? path.join(path.dirname(store.file), 'bodies') : null);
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

  const weathers = new OfficeWeathers({ company, options: weatherOpt, on: () => prefs().weather, say, changed: (id, current) => bus.emit('weather', id, current) });
  const weatherOf = (id) => weathers.of(id), refreshWeather = () => weathers.refresh();

  /** An office's full state, for a viewer watching it. */
  const fullState = (id = view()) => {
    id = valid(id);
    const p = pipelines.snapshot(id);
    return {
      ...company.get(id).snapshot(), ...hub.snapshot(id), pipelines: p.runs, projects: p.projects, targets: registry.targets(id),
      appearance: store.getAppearance(id), weather: weatherOf(id)?.current || null,
      office: company.info(id), offices: company.list(), prefs: prefs(), herdr: herdr ? herdr.status() : { available: false, panes: [] },
      asks: asks.list(id, 10), clarifications: clarify.list(id), services: services.list(id), prompts: promptsOf(id),
      directives: directives.list(), archive: archive.snapshot(), plugins: plugins.list(), crew: kernel.list(), drafts: workshop.list(), alerts: kernel.alerts(), works: plugins.works.current(), appRuns: apps.current(), engines: engines(), themes: themes(), overview: overview(), systems: systemsPublic(), loops: loops.list(), experts: store.listExperts(), e2e: e2e.list(),
      suggestions: curation.list({ office: id }), workLog: store.listWorkLog({ office: id, limit: 20 }),
    };
  };

  const overview = () => officesOverview({ company, store, hub });
  let stopDemo = null;

  // ---------- the services an agent leaves running in the background (server/services.js) ----------

  const services = servicesOpt instanceof ServiceHub ? servicesOpt : new ServiceHub(servicesOpt || {});
  services.start();
  company.on('raw', (id, raw, ev) => services.observe(id, raw, ev || {}));
  // the log tells it: who started it, and when it stopped
  const serviceNews = (kind) => (s) => company.ingest('office', { session: s.session || 'office', office: s.office, kind, role: s.role, text: s.name, service: s.id });
  services.on('up', serviceNews('service_up'));
  services.on('down', serviceNews('service_down'));
  // what wakes up a character (character-sdk EVENTS)
  for (const k of ['up', 'down']) services.on(k, (x) => kernel.event(`service.${k}`, { id: x.id, title: x.name, text: x.name, office: x.office }));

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

  const launchStartAgent = (what) => openStartAgent({ herdr, store, company, prefs, view, env: (office) => ({ DEV_TEAM_OFFICE_URL: officeUrl(), DEV_TEAM_OFFICE_OFFICE: office, ...(socketPath ? { DEV_TEAM_OFFICE_SOCKET: socketPath } : {}) }) }, what);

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

  // a brief to a department: only the text; the manager decides where it goes (server/people.js)
  const briefToDepartment = (msg, office) => briefDepartment({ store, registry, clarify, directives, officesChanged }, msg, office);

  /**
   * A message shaped like the WebSocket protocol (server/messages.js). `conn` is the connection that sends it
   * (null over HTTP or from the local interface). Returns { ok, ... }.
   */
  const messages = officeMessages({
    store, company, hub, registry, clarify, directives, pipelines, asks, standup, publicAsk, publicTask, askTarget,
    briefToDepartment, bindPaneSessions, officesChanged, command, setPrefs, fullState,
  });
  function handleMessage(msg, conn = null) {
    if (!msg || typeof msg !== 'object') return { ok: false, error: t('err.invalidMessage') };
    const handle = Object.hasOwn(messages, String(msg.type)) ? messages[msg.type] : null;
    return handle ? handle(msg, { conn, here: valid(msg.office || conn?.view) }) : { ok: false, error: t('err.unknownType', { type: msg.type }) };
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
  // The antenna is made further down (it needs the port); everything else is here already.
  const router = officeRouter({
    // the office's parts
    store, company, hub, pipelines, registry, launchers, clarify, asks, reach, permissions, services, herdr, archive, embedder, indexer, standup, narrator,
    directives, loops, curation, triage, advice, activity, e2e, bodies, mine, sources, kernel, plugins, workshop, keys, ideas, bus, orgs, guests, links, peers, guestDoor: guestDoor(guests), guestUrl: () => ({ here: `http://127.0.0.1:${port}`, outside: antenna.guestBase() }), models: { intelligence: intel, narrator: narrator.model }, antenna: () => antenna,
    // what it knows and does with them
    info, version: VERSION, view, valid, prefs, setPrefs, fullState, overview, officeName, say, floor, weatherOf, places: placesOpt, home: connOpt.home,
    promptsOf, answerPrompt, serviceTerminal, trackPane, launchStartAgent, bindPaneSessions, forClaude, handleMessage, briefToDepartment, askTarget, askModel, publicAsk, publicTask,
    setupDept, officesChanged, areasPublic, systemsPublic, systemsChanged, expertsChanged, settingsImported, engines, themes, addonsChanged, changeAddon,
    // without a model in ⚙ › Models, the agent of one of your projects answers (read-only); with no project, nobody
    castModel: () => madeWith(), apps, layouts, capabilities, space: () => spaceOf({ store, kernel, apps, plugins, workshop, layouts, orgs, mine, peers }),
    // the recommended tasks: asking an agent for more, and whether there is somewhere to work and someone to do it
    more: (office) => found.look(office), ready: (office) => ({ projects: projectsOf(office).length, agents: launchers.installed().length }),
  });

  const handler = (viaUnix) => async (req, res) => {
    const url = urlOf(req);
    if (!url) return sendJson(res, 400, { ok: false, error: t('err.notFound') });
    try {
      if (!viaUnix) checkBrowserAccess(req, host, port);
      if (await router.handle(requestOf(req, res, url))) return;
      // what is not a route is a file of the game
      if (req.method === 'GET' && !url.pathname.startsWith('/v1/')) return serveStatic(url.pathname, res);
      throw new HttpError(404, t('err.notFound'));
    } catch (err) {
      sendJson(res, err.status || 400, { ok: false, error: err.message });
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
  // the kernel's characters: who works, what they say and what they have to tell you
  kernel.on('change', (crew) => broadcast({ type: 'crew', crew }));
  workshop.on('change', (drafts) => broadcast({ type: 'drafts', drafts }));
  kernel.on('alerts', (alerts) => broadcast({ type: 'alerts', alerts }));
  // what they say and do on the scene: the game moves them, whatever engine draws it
  kernel.on('say', (x) => broadcast({ type: 'crew-act', what: 'say', ...x }));
  kernel.on('act', (x) => broadcast({ type: 'crew-act', ...x }));
  company.on('event', (id, ev) => { if (ev.kind === 'waiting') kernel.event('agent.waiting', { id: ev.session, title: ev.text || '', text: ev.text || '', office: id }); });
  archive.on('saved', (e, created) => { if (created && e) kernel.event('archive.new', { id: String(e.id), title: e.title, text: String(e.body || '').slice(0, 2000), office: e.office || null }, { by: /^crew:/.test(e.source || '') ? e.source.slice(5) : null }); });
  const ended = new Map([...hub.tasks.values()].map((x) => [x.id, x.status]));
  hub.on('change', () => {
    for (const x of hub.tasks.values()) {
      if (ended.get(x.id) === x.status) continue;
      ended.set(x.id, x.status);
      if (['done', 'failed'].includes(x.status)) kernel.event(`task.${x.status}`, { ...taskItem(x), text: x.question || '' });
    }
  });
  if (kernelStart) kernel.start();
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
    guests: { any: () => guests.any, door: guestDoor(guests) },
    ...antennaOpt,
  });
  // (only that something changed: whoever may see it asks for it)
  orgs.on('change', () => broadcast({ type: 'orgs' }));
  layouts.on('change', () => broadcast({ type: 'screens' }));
  apps.on('change', () => broadcast({ type: 'apps' }));
  apps.on('run', (run) => broadcast({ type: 'app-run', run }));
  plugins.on('change', () => broadcast({ type: 'apps' })); // (who they ask may be another)
  apps.resume();
  links.resume();
  guests.on('change', () => { broadcast({ type: 'guests' }); antenna.guestsChanged(); });
  peers.on('change', () => broadcast({ type: 'peers' }));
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
      links.close();
      standup.stop();
      loops.stop();
      apps.close();
      await kernel.stop();
      workshop.close();
      await plugins.stop();
      curation.stop();
      e2e.close();
      indexer.stop();
      clearTimeout(overviewTimer);
      weathers.stop();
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

/** Who a question is for: the character asked (`role`) and/or the session chosen (only when given). */
function askTarget(m) {
  const role = normRole(m?.role);
  // subId: a newcomer was asked (a subagent): its newcomer answers in the game, not its role's character
  return { ...(role ? { role } : {}), ...(typeof m?.session === 'string' && m.session ? { session: m.session } : {}), ...(typeof m?.subId === 'string' && m.subId ? { subId: m.subId.slice(0, 60) } : {}), ...(typeof m?.after === 'string' && m.after ? { after: m.after.slice(0, 60) } : {}) };
}
