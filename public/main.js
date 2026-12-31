import { createPan, PHONE } from './pan.js';
import { createGame, TEAM, personOf, phaseInfo } from './game.js';
import { applyAppearance, DREAMS, teamNames, setExperts, expertPerson, faceOf, setTheme } from './sim.js';
import { AGENT_NAME, TASK_STATUS } from './targets.js';
import { createSettings } from './settings-ui.js';
import { createServices } from './services-ui.js';
import { createSources } from './sources-ui.js';
import { createCrew, crewOf } from './crew-ui.js';
import { createRequests } from './request-ui.js';
import { createBoardView } from './board-ui.js';
import { createPrompts } from './prompts-ui.js';
import { createDirectivesUi, createOrderUi, createArchiveUi } from './floors-ui.js';
import { createPlugins } from './plugins.js';
import { createLoops } from './loops-ui.js';
import { createCuration } from './curation-ui.js';
import { createPhone } from './phone-ui.js';
import { createPrompt } from './prompt-ui.js';
import { createAsk } from './ask-ui.js';
import { skillButton } from './skill-ui.js';
import { createPulse } from './pulse-ui.js';
import { createE2E } from './e2e-ui.js';
import { createTour } from './tour.js';
import { createMapRoom } from './maproom.js';
import { fillWho, installedOf } from './who.js';
import { createActivity } from './activity.js';
import { createAddons } from './addons.js';
import { createStart } from './starting.js';
import { ACTIONS, createInterface } from './interface.js';
import { createFrame } from './frame.js';
import { createDialogs } from './dialogs.js';
import { getRenderer, PERSON } from './sdk/index.js';
import { drawSprite, setPortraits } from './sprite.js';
import { watchPixelIcons, selectIcons, setPixelIcons } from './pixel-icons.js';
import { t, ta, setLanguage, onLanguage, getLanguage, timeOf } from './i18n.js';
import { netError } from './net.js';
import { watchPictures } from './picture.js';
import { thresholdOf, kTokens } from './compact.js';
import { createStory, sentence } from './story.js';
import { sheetActions, waitHolder, ADVISORS } from './sheet.js';
import { localAnswer, LOCAL_ASKS } from './answers.js';
import { askKey, goalLine, lower } from './goal.js';
import { whyOf } from './why.js';
import { createCast } from './cast.js';
import { waitingAsks, withPast } from './ask.js';
import { createContacts } from './contacts-ui.js';
import { createConversation } from './conversation.js';
import { createFace } from './face-ui.js';
import { createGuests } from './guests-ui.js';
import { createPeers } from './peers-ui.js';
import { createOrgs } from './orgs-ui.js';
import { createSpace } from './space-ui.js';
import { createScreens } from './screen-ui.js';
import { createApps } from './apps-ui.js';
import { modelsInUse } from './models-hud.js';
import { createMore } from './more-ui.js';
import { createIdeas } from './ideas-ui.js';
import { createConnect } from './connect-ui.js';
import { createWelcome } from './welcome.js';
import { createCarried } from './carried.js';
import { askOnce, createVoice, micButton } from './voice.js';
import { createWhere, isAway } from './where.js';
import { h, sheetDialog } from './dom.js';

const $ = (id) => document.getElementById(id);
const OFFICE_SESSION = 'office'; // chat, greetings and panes: not an agent session

const sessions = new Map();
let focus = null;      // session pinned by the user (null = the most recent)
let selected = null;
let ws;
let tasks = { tasks: [], agents: [], launchers: [], defaultCwd: '' };
let runs = [];
let targets = []; // registered agents (⚙ › Repositories) and open sessions, with what their harness brings
let offices = []; // the company's offices (the selector, top left)
let office = null; // the one being watched: { id, name, timezone, country, city, … }
let prefs = null;  // the general settings (language, zone, weather, herdr, log)
let herdr = { available: false, panes: [] };
let services = []; // the services the agents left running in the background (the rack, the ▶ chip)
let asking = [];   // what the agents ask you on their screens (inside herdr): the ✋ chip
let clarifications = []; // the analyst's reviews of your briefs (server/clarify.js): her questions wait for you
// the map room: your latest orders and how each department is doing
let directives = [];
let overview = [];
let loops = []; // the projects' loops (server/loops.js): the 🔁 chip and its dialog
let suggestions = []; // the office's own proposals (server/curation.js): the 📥 chip and its dialog

// The interface as data, for an engine that brings its own (public/interface.js): every button of the game and what
// it does. The parts an engine takes over are hidden while it draws, and come back when it goes or fails.
/** Where this device keeps things, or null (a private window). */
function storage() { try { return globalThis.localStorage; } catch { return null; } }
/** The browser can only hear you with its service: you say yes or no, knowing it. */
function askEars() {
  const dialog = sheetDialog({ id: 'ears', app: 'contacts', who: 'manager', title: () => t('voice.web.title'), closeLabel: () => t('settings.close') });
  return new Promise((done) => {
    const say = (yes) => () => { done(yes); dialog.close(); };
    dialog.body.replaceChildren(h('p', { text: t('voice.web.lead') }), h('p', { class: 'hint', text: t('voice.web.note') }));
    dialog.foot.replaceChildren(h('button', { type: 'button', class: 'btn ghost', text: t('voice.web.no'), onclick: say(false) }), h('button', { type: 'button', class: 'btn', text: t('voice.web.yes'), onclick: say(true) }));
    dialog.dlg.addEventListener('close', () => { done(false); dialog.dlg.remove(); }, { once: true });
    dialog.open();
  });
}
const running = () => services.filter((s) => s.status === 'running').length;
/** Someone was pressed, by their id on the scene or in the contacts: you go and talk to them, also when they have a question of an agent for you. */
const pressPerson = (id) => select(who(id) ? id : game.sim?.resident(id)?.id ?? id);
const where = createWhere();
// what you choose goes with you to the next screen (the office keeps it), and talking aloud
const carried = createCarried({ store: storage(), save: (patch) => fetch('/v1/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefs: patch }) }).then((r) => r.ok) });
const voice = createVoice({ mode: () => carried.get('voice'), lang: getLanguage, allow: askOnce({ store: storage(), ask: askEars }) });
const gui = createInterface({
  t,
  person: (id) => pressPerson(id),
  panels: {
    feed: { open: () => feed.open, close: () => toggleFeed(false) },
    sheet: { open: () => !!selected && !$('sheet').hidden, close: () => select(null) },
    settings: { open: () => !!settings?.isOpen(), close: () => settings.close() },
  },
  dialogs: createDialogs({ about: (app) => t(`interface.actions.${app}.1`) }),
  frame: createFrame({ at: () => $('screen').getBoundingClientRect() }),
  actions: {
    prompt: { run: () => promptUi.open() },
    ideas: { run: () => ideas.open() },
    brief: { run: () => openBrief() },
    board: { run: () => (boardView.hasTickets() ? boardView.open() : openBrief()) },
    contacts: { run: (id) => contacts.open(id), count: () => everyone().filter((p) => p.waits).length },
    apps: { run: () => appsUi.open(), count: () => appsUi.waiting },
    work: { run: () => openWork() },
    activity: { run: () => toggleFeed(), count: () => feed.unread, on: () => feed.open },
    daily: { run: () => openDaily() },
    retro: { run: () => openRetro() },
    loops: { run: () => loopsUi.open(), count: () => loopsUi.mine().filter((l) => l.status === 'blocked').length, on: () => loopsUi.mine().some((l) => l.status === 'running') },
    prompts: { run: () => promptsUi.open(), count: () => asking.length, hidden: () => !asking.length },
    suggestions: { run: () => curationUi.open(), count: () => curationUi.pending(), hidden: () => !suggestions.length },
    orders: { run: () => orderUi.open() },
    directives: { run: () => directivesUi.open() },
    archive: { run: () => archiveUi.open({ kind: '' }) },
    map: { run: () => settings.open('architecture') },
    maproom: { run: () => mapRoom.open() },
    space: { run: () => spaceUi.open() },
    orgs: { run: () => orgsUi.open() },
    invite: { run: () => guestsUi.open(), count: () => guestsUi.waiting },
    peers: { run: () => peersUi.open() },
    departments: { run: () => openLift(), go: (id) => pickFloor(id) },
    services: { run: () => servicesUi.open(), count: running },
    sources: { run: () => sourcesUi.open() },
    e2e: { run: () => e2eUi.open(), hidden: () => !e2eUi.any },
    welcome: { run: () => welcome.start() },
    guide: { run: () => select('manager') },
    view: { run: () => toggleView() },
    fullscreen: { run: () => toggleFullscreen(), hidden: () => !canFullscreen(), on: () => isFullscreen() },
    settings: { run: () => settings.open() },
  },
  away: () => isAway(), elsewhere: ({ label }) => where({ label, path: [t('more.title'), label] }),
  read: () => ({
    lang: getLanguage(), offices: offices.map(({ id, name }) => ({ id, name })), office: office?.id || null, time: hhmm(Date.now()),
    connected, context, models: inUse.map(([who, model]) => ({ who, model })), 
    // (who of this scene it is; somebody who is not on this floor is written to)
    attention: attentionItems().map((x) => ({ ...x, person: !x.person ? null : game.person(x.person) ? x.person : game.sim?.resident(x.person)?.id ?? null })),
  }),
});
let lostAt = 0; // when the office stopped answering
let connected = false, context = null, inUse = []; // what the bar at the top left and the counter say now
/** The engine that draws now, and the parts of the interface it brings. */
function handOver() {
  const now = getRenderer(game.renderer);
  const { look } = gui.own($('screen'), now);
  setPixelIcons(!look);
  setPortraits(now?.overrides.includes('portraits') ? game.portrait : null);
  renderOffices(); renderSheet(true); settings?.appearanceChanged?.();
  trackOverlays();
}

// the whiteboard: with tickets it expands to show them as post-its; without them, a new brief
// with a question pending, clicking the manager (hand up) opens the questions
let castHears = null; // what tells the characters' port that a request moved
// the characters, for an engine that puts them to work (its own apps): what each one can do, asking them, how it goes
const cast = createCast({
  t, office: () => office?.id || null,
  requests: { listen: (fn) => { castHears = fn; }, open: (id) => requests.open(id) },
  fetchJson: (method, path, body) => fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json(), (err) => ({ ok: false, error: netError(err) })),
});
const game = createGame($('office'), {
  ui: gui, cast, keep: (id) => carried.of(id),
  // the engine that was on failed: the base one draws again, and it is said (public/addons.js)
  onRendererError: (id, e) => addons.engineFailed(id, e),
  // a plugin's persona (the YouTube researcher) is the way in to what the plugin does: a click on her opens it
  onSelect: (id) => pressPerson(id),
  onBoardClick: () => (boardView.hasTickets() ? boardView.open() : openBrief()),
  onRackClick: () => servicesUi.open(),
  // the meeting table's rug: a daily or a retro
  onRugClick: (at) => rugMenu(at),
  // the map room (top right): orders, directives, the archive, the map; the switch on the wall: the data sources
  onArchiveClick: () => mapRoom.open(),
  onSwitchClick: () => sourcesUi.open(),
  // over someone (or their desk): what they are on now and what you can do with them
  onHover: (id, at) => deskTip(id, at),
  // the office's door: the departments (where to go)
  onDoorClick: () => openLift(),
});
// on a phone, the office at a size you can touch, and a finger to move over it (an engine that fills any shape does without)
const pan = createPan({
  screen: $('screen'), canvas: $('office'),
  pad: () => {
    const s = $('screen').getBoundingClientRect(), box = (e) => (!e.hidden && e.getClientRects().length ? e.getBoundingClientRect() : null);
    const over = [document.querySelector('.screen .hud-tl'), $('attention'), $('setup-note')].map(box).filter(Boolean), cards = [$('sheet'), $('feed')].map(box).filter(Boolean);
    // (a card is at the bottom of a phone held upright, and at the right of one on its side)
    const aside = cards.filter((r) => r.width < s.width * 0.7), under = [box($('dock')), ...cards.filter((r) => !aside.includes(r))].filter(Boolean);
    return { right: Math.max(0, ...aside.map((r) => s.right - r.left)), top: Math.max(0, ...over.map((r) => r.bottom - s.top)) + 8, bottom: Math.max(0, ...under.map((r) => s.bottom - r.top)) + 8 };
  },
  // it starts on the team
  start: () => {
    const all = Object.values(game.scene?.team || {});
    if (!all.length) return null;
    const mid = (k) => all.reduce((n, a) => n + a[k], 0) / all.length;
    return game.project(mid('x'), mid('y')) || { x: 0.5, y: 0.5 };
  },
});
// the engines that draw the office and the themes of its people: each one in its folder, loaded when it is on
const starting = createStart($('screen')); // nothing is drawn until the one that is on is there
const addons = createAddons({
  game,
  only: new URLSearchParams(location.search).get('renderer'), // another engine, only on this screen: ?renderer=plan
  onError: (text) => sysLine(text),
  onEngine: () => { if (prefs) game.setView(viewOf(prefs)); showView(); handOver(); },
  onArt: () => { renderSheet(true); settings?.appearanceChanged?.(); },
  onChange: () => settings?.addonsChanged?.(),
});
const boardView = createBoardView({
  getBoard: () => game.sim.board,
  onBrief: () => openBrief(),
  // where the small whiteboard is on the page (in either view)
  boardRect: () => {
    const r = $('office').getBoundingClientRect(), b = game.boardBox();
    if (!b) return null; // a renderer that cannot say where it is: the board just opens
    return { left: r.left + b.x * r.width, top: r.top + b.y * r.height, width: b.w * r.width, height: b.h * r.height };
  },
});
const zone = () => office?.timezone || null;
const hhmm = (ts) => timeOf(ts, zone());

// ---------------------------------------------------------------- idioma

/** The HTML's fixed texts (data-i18n, -title, -aria, -ph) in the game's language. */
function applyI18n() {
  document.documentElement.lang = getLanguage();
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = t(e.dataset.i18n);
  for (const e of document.querySelectorAll('[data-i18n-title]')) e.title = t(e.dataset.i18nTitle);
  for (const e of document.querySelectorAll('[data-i18n-aria]')) e.setAttribute('aria-label', t(e.dataset.i18nAria));
  for (const e of document.querySelectorAll('[data-i18n-ph]')) e.placeholder = t(e.dataset.i18nPh);
}
onLanguage(() => {
  applyI18n();
  select(selected);
  renderSessions();
  renderContext();
  renderModelsHud();
  renderOffices();
  onTasks(tasks);
  onRuns(runs);
  settings.refresh?.(true);
  renderServicesChip();
  servicesUi.refresh();
  renderAskChip();
  promptsUi.refresh();
  gui.changed();
});

// ---------------------------------------------------------------- socket

let served = null; // the office version this page was loaded from
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/v1/ws`);
  ws.onopen = () => { setConn(true); ws.send(JSON.stringify({ type: 'client', app: 'web' })); sourcesUi.load(); };
  ws.onclose = () => { setConn(false); setTimeout(connect, 1500); };
  ws.onmessage = (m) => {
    let msg;
    try { msg = JSON.parse(m.data); } catch { return; } // a frame that is not ours: nothing to do
    // the office was restarted with another version (an update): this page has the old code
    if (msg.type === 'hello') { if (served && msg.version && msg.version !== served) location.reload(); served = msg.version || served; connectUi.set(msg.unconnected); }
    if (msg.type === 'snapshot') {
      const st = msg.state;
      addons.set(st); // the themes' casts, before the settings that name one
      if (st.prefs) onPrefs(st.prefs);
      onOffices(st.offices || [], st.office);
      onHerdr(st.herdr);
      onSnapshot(st);
      if (st.tasks) onTasks(st);
      onRuns(st.pipelines || []);
      onTargets(st.targets);
      onLoops(st.loops || []);
      onSuggestions(st.suggestions || []);
      crewUi.set(st.crew || []);
      guestsUi.refresh();
      peersUi.refresh();
      crewUi.setDrafts(st.drafts || []);
      crewUi.setAlerts(st.alerts || []);
      requests.set(st.works);
      appsUi.set(st.appRuns);
      contacts.again(); face.again();
      for (const w of st.works || []) castHears?.(w);
      cast.refresh();
      e2eUi.update(st.e2e || []);
      onExperts(st.experts || []);
      plugins.set(st.plugins || []);
      plugins.again();
      onServices(st.services || []);
      onPrompts(st.prompts || []);
      clarifications = st.clarifications || [];
      renderAttention();
      onFloors(st);
      screens.refresh();
      ideas.stale();
      starting.ready.then(greet);
    }
    if (msg.type === 'directives') onFloors({ directives: msg.directives });
    if (msg.type === 'overview') onFloors({ overview: msg.overview });
    if (msg.type === 'archive') onFloors({ archive: msg.archive });
    if (msg.type === 'floor') onFloorEvent(msg.event);
    if (msg.type === 'plugins') { plugins.set(msg.plugins || []); settings?.pluginsChanged?.(); cast.refresh(); screens.refresh(); }
    if (msg.type === 'plugin') onPluginEvent(msg.id, msg.event);
    if (msg.type === 'crew') { crewUi.set(msg.crew); cast.refresh(); }
    if (msg.type === 'orgs') orgsUi.refresh();
    if (msg.type === 'screens') screens.refresh();
    if (msg.type === 'apps') appsUi.refresh();
    if (msg.type === 'app-run') appsUi.hear(msg.run);
    if (msg.type === 'guests') guestsUi.refresh();
    if (msg.type === 'peers') peersUi.refresh();
    if (msg.type === 'work') onWork(msg.work);
    if (msg.type === 'drafts') crewUi.setDrafts(msg.drafts);
    if (msg.type === 'alerts') crewUi.setAlerts(msg.alerts);
    if (msg.type === 'crew-act' && (!msg.office || msg.office === office?.id)) game.sim.perform(`crew:${msg.id}`, msg);
    if (msg.type === 'addons') addons.set(msg);
    if (msg.type === 'prefs') onPrefs(msg.prefs);
    if (msg.type === 'offices') onOffices(msg.offices, msg.offices.find((o) => o.id === office?.id));
    if (msg.type === 'herdr') onHerdr(msg.herdr);
    if (msg.type === 'pipelines') onRuns(msg.runs);
    if (msg.type === 'targets') onTargets(msg.targets);
    if (msg.type === 'loops') onLoops(msg.loops);
    if (msg.type === 'suggestions' && msg.suggestions) onSuggestions(msg.suggestions);
    if (msg.type === 'e2e') e2eUi.update(msg.runs);
    if (msg.type === 'experts') { onExperts(msg.experts); settings?.expertsChanged?.(msg.experts); }
    if (msg.type === 'services' && msg.office === office?.id) onServices(msg.services);
    if (msg.type === 'sources') sourcesUi.set(msg.sources);
    if (msg.type === 'source-read') game.sourceRead(msg.id, msg.ok);
    if (msg.type === 'antenna') sourcesUi.setRequests(msg.requests);
    if (msg.type === 'prompts' && msg.office === office?.id) onPrompts(msg.prompts);
    if (msg.type === 'clarify' && msg.clarify?.office === office?.id) onClarify(msg.clarify);
    if (msg.type === 'snapshot' || msg.type === 'appearance') { applyAppearance((msg.state || msg).appearance || {}); renderSheet(true); settings?.appearanceChanged?.(); }
    if (msg.type === 'snapshot' || msg.type === 'weather') { game.sim.setWeather((msg.state ? msg.state.weather : msg.weather) || null); }
    if (msg.type === 'event') onEvent(msg.event, msg.session);
    if (msg.type === 'ask') onAsk(msg.ask);
    if (msg.type === 'tasks') onTasks(msg);
    if (msg.type === 'ack' && msg.ok === false && !askAck(msg)) alertTask(msg.error);
    if (msg.type === 'ack' && msg.ok) askRefs.delete(msg.id);
    if (msg.type === 'ack' && msg.ok && msg.run) $('brief').close();
    if (msg.type === 'error') alertTask(msg.error);
  };
}
const send = (obj) => ws?.readyState === 1 && ws.send(JSON.stringify(obj));

// ---------------------------------------------------------------- the services in the background

// the switch's cables: the data sources (the game draws one per source on the office's wall)
// the characters made of data (server/kernel.js): creating them, hiring them and what they tell you
// what you asked any character, while it goes on (server/works.js)
const requests = createRequests({ onChange: () => { syncResidents(); renderAttention(); }, talk: (id) => !!everyone().some((x) => x.id === id) && (contacts.open(id), true) });
/** One of them asks you something, or ended: whoever it is says it at their desk (a plugin's persona, in onPluginEvent). */
function onWork(w) {
  const news = requests.hear(w);
  castHears?.(w);
  if (news && crewOf(w.character)) game.sim.resident(w.character)?.say(t(`works.say.${news}`, { title: w.title }), 6000);
  contacts.refresh(); face.refresh(); // (what each one is on)
}
voice.on(() => { contacts.refresh(); face.refresh(); }); // (the voices of this browser came: they can be heard)
const peersUi = createPeers({ talk: (id) => contacts.open(id), onChange: () => contacts.refresh() });
const guestsUi = createGuests({ onChange: () => renderAttention(), make: () => crewUi.talk() });
const orgsUi = createOrgs({ invite: (org) => guestsUi.invite(org), people: () => fetch('/v1/characters').then((r) => r.json()).then((out) => out.characters || []).catch(() => []) });
const spaceUi = createSpace({ make: () => crewUi.talk(), go: (what) => { const id = what.slice(what.indexOf(':') + 1); if (what.startsWith('app:')) appsUi.show(id); else if (what.startsWith('peer:')) peersUi.open(); else crewUi.open(id); } });
const appsUi = createApps({
  office: () => office?.id || 'main', onChange: () => renderAttention(),
  make: { character: () => crewUi.talk(), source: () => sourcesUi.open(), models: () => settings.open('models') },
});
// how you want each character's screen: every screen they open passes through it
const screens = createScreens();
const crewUi = createCrew({
  requests, screens,
  getOffices: () => offices, office: () => office?.id || 'main', getSources: () => sourcesUi.list || [], openSources: () => sourcesUi.open(), openModels: () => settings.open('models'),
  onChange: () => { syncResidents(); renderAttention(); contacts.refresh(); },
  onHired: (id) => contacts.open(id), // (they are in the office, and this is where you talk to them)
});
const sourcesUi = createSources({ getOffices: () => offices, onChange: (list) => game.setSources(list) });
const servicesUi = createServices({ getServices: () => services, getHerdr: () => herdr, who: (role) => personOf(role)?.name || '', hhmm: (ts) => hhmm(ts) });

function onServices(list) {
  services = list || [];
  game.setServices(services);
  renderServicesChip();
  servicesUi.refresh();
}

/** The ▶ chip in the HUD: how many are running (it shows up with the first one). */
function renderServicesChip() {
  gui.changed();
  const n = running();
  const chip = $('svc-chip');
  chip.hidden = !services.length;
  chip.textContent = `▶ ${n}`;
  chip.classList.toggle('idle', !n);
  chip.title = t('ui.servicesKey', { n });
  chip.setAttribute('aria-label', chip.title);
}
$('svc-chip').onclick = () => servicesUi.open();

// ---------------------------------------------------------------- the projects' loops

// the e2e tests an agent runs (server/e2e.js): the mini screen and its expanded player
const e2eUi = createE2E();

const loopsUi = createLoops({
  getLoops: () => loops,
  getProjects: () => targets.filter((x) => x.registered).map((x) => ({ id: x.id, name: x.name })),
  office: () => office?.id || 'main',
});
// what each session was last seen doing (the status card's lines)
const doing = new Map();
createPulse({ getSessions: () => [...sessions.values()], getDoing: () => doing, agentName: (src) => AGENT_NAME[src] || src });
// The dock's bubble: hovering (or focusing) a button says what it does. The native tooltip is moved aside so both do not show.
{
  const screen = $('screen');
  const tip = el('div', 'dock-tip');
  tip.hidden = true;
  tip.setAttribute('role', 'tooltip');
  screen.append(tip);
  const show = (b) => {
    if (b.title) { b.dataset.tip = b.title; b.removeAttribute('title'); }
    if (!b.dataset.tip) return;
    tip.textContent = b.dataset.tip;
    tip.hidden = false;
    const br = b.getBoundingClientRect(), sr = screen.getBoundingClientRect();
    tip.style.left = `${br.left - sr.left + br.width / 2}px`;
    tip.style.top = `${br.top - sr.top - tip.offsetHeight - 12}px`;
  };
  const hide = () => { tip.hidden = true; };
  for (const ev of ['mouseover', 'focusin']) screen.addEventListener(ev, (e) => { const b = e.target.closest?.('.hud-btn'); if (b) show(b); });
  for (const ev of ['mouseout', 'focusout']) screen.addEventListener(ev, (e) => { if (e.target.closest?.('.hud-btn')) hide(); });
}
let experts = []; // the company's experts (⚙ › Company › Characters › Experts)
const phone = createPhone({ getExperts: () => experts, personOf: (x) => expertPerson(x) });
function onExperts(list) { experts = Array.isArray(list) ? list : []; setExperts([...experts, ...plugins.list.filter((p) => p.running && p.persona).map((p) => p.persona)]); phone.refresh(); syncResidents(); gui.changed(); }

// ---------------------------------------------------------------- the persona plugins (public/plugins.js)

// the plugins that are on: their personas work every day on their departments' floors, and a click on one
// opens what the plugin does (its own dialog). The office says which there are (hello, `plugins`).
// what you use of the office, for its activity log (public/activity.js)
const activity = createActivity();
const plugins = createPlugins({
  getOffices: () => offices,
  hhmm: (ts) => `${new Date(ts).toLocaleDateString(getLanguage())} ${hhmm(ts)}`,
  // ⚙ › Plugins too: its buttons («Configure», a persona's own page) are there once its browser part loaded
  onChange: () => { setExperts([...experts, ...plugins.allPersonas()]); syncResidents(); settings?.pluginsChanged?.(); },
  onSeen: (w) => requests.seen(w),
  screens,
  onError: (text) => sysLine(text),
  // a plugin may open the direct prompt with one of its things attached (the YouTube article)
  openPrompt: (opts) => promptUi.open(opts),
  warningFor: (harness) => warningFor(harness),
});
/** The personas who work every day in the office you watch, at their desks. */
function syncResidents() {
  game.sim.setResidents([...plugins.personasFor(office?.id), ...crewUi.residents(office?.id || 'main')]);
  game.sim.raise([...crewUi.raised(), ...requests.raised()]);
}
/** Something a plugin said: its persona says it on this floor, if she works here. */
function onPluginEvent(id, ev = {}) {
  const out = plugins.event(id, ev);
  const persona = out?.persona || ev.persona || '';
  const expert = `plugin:${id}${persona ? `:${persona}` : ''}`;
  // she goes to talk with the manager (the head of product asking about an order)
  if (out?.meet) game.sim.deliberate(expert, out.meet.with || 'manager', out.meet.lines || []);
  const r = out?.say && game.sim.resident(expert);
  if (!r) return;
  r.say(out.say, out.ms || 5000);
  if (out.working) r.setState('working', out.working);
}
function onLoops(list) {
  loops = Array.isArray(list) ? list : [];
  renderLoopChip();
  loopsUi.refresh();
}
// the knowledge loop's proposals (server/curation.js): the 📥 chip and its dialog
const curationUi = createCuration({ getSuggestions: () => suggestions, office: () => office?.id || 'main' });
function onSuggestions(list) {
  suggestions = Array.isArray(list) ? list : [];
  renderSugChip();
  curationUi.refresh();
}
/** The 📥 chip in the HUD: the office's proposals waiting for your answer (it shows up with the first one). */
function renderSugChip() {
  gui.changed();
  const n = curationUi.pending();
  const chip = $('sug-chip');
  chip.hidden = !suggestions.length;
  chip.textContent = `📥 ${n}`;
  chip.classList.toggle('idle', !n);
  chip.title = t('suggestion.ui.chip', { n });
  chip.setAttribute('aria-label', chip.title);
}
$('sug-chip').onclick = () => curationUi.open();
/** The 🔁 chip in the HUD: the office's loops that are going (it shows up with the first one); red if one waits for you. */
function renderLoopChip() {
  gui.changed();
  const mine = loopsUi.mine();
  const going = mine.filter((l) => l.status === 'running').length;
  const blocked = mine.filter((l) => l.status === 'blocked').length;
  const chip = $('loop-chip');
  chip.hidden = !mine.length;
  chip.textContent = `🔁 ${going}${blocked ? ` ✋${blocked}` : ''}`;
  chip.classList.toggle('idle', !going && !blocked);
  chip.classList.toggle('blocked', !!blocked);
  chip.title = t('loop.ui.chip', { n: going, blocked });
  chip.setAttribute('aria-label', chip.title);
}
$('loop-chip').onclick = () => loopsUi.open();
// a prompt straight to an agent (⌨, `k`): it continues that agent's context there, or starts one; with an
// input attached (the YouTube article), a question is answered in the ask modal's thread instead
const askUi = createAsk();
const promptUi = createPrompt({ getSessions: () => sessions, getLive: () => tasks.agents || [], defaultCwd: () => tasks.defaultCwd || '', hhmm, onAsk: (q) => askUi.open(q),
  advised: () => crewUi.list.some((c) => c.status === 'working' && c.recipe?.wakes?.[0]?.on === 'prompt'),
  onWay({ kind, id }, text) {
    if (kind === 'character') contacts.open(id, text); else if (kind === 'app') appsUi.show(id);
    else if (kind === 'new-character') crewUi.talk(null, null, text); else if (kind === 'new-app') appsUi.create(text);
  } });

// ---------------------------------------------------------------- what the agents ask you

const promptsUi = createPrompts({
  getPrompts: () => asking,
  agentName: (a) => AGENT_NAME[a] || a,
  answer: (id, choice) => answerPrompt(id, choice),
});

const answerPrompt = (id, choice) => fetch(`/v1/prompts/${encodeURIComponent(id)}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(choice) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));
/** The question of an agent as the manager tells it, with its answers. */
function promptNote(p) {
  const say = (choice) => () => answerPrompt(p.id, { rev: p.rev, ...choice }).then((out) => (out.ok ? '' : out.error || t('prompts.failed')));
  return {
    key: `prompt:${p.id}:${p.rev}`, now: true, title: t('prompts.asks', { agent: AGENT_NAME[p.agent] || p.agent || t('prompts.theAgent') }), items: [{ text: p.question || '' }].filter((x) => x.text),
    acts: [...p.options.map((o, i) => ({ label: o.label, hint: o.detail || '', run: say({ option: i }) })), ...(p.no === false ? [] : [{ label: t(p.pane ? 'prompts.cancel' : 'prompts.perm.cancel'), run: say({ cancel: true }) }])],
  };
}

function onPrompts(list) {
  asking = list || [];
  renderAskChip();
  promptsUi.refresh();
  renderAttention();
  face.refresh(); contacts.refresh();
}

// ---------------------------------------------------------------- waiting for you

// Whatever needs your answer: the analyst's questions about a brief, what an agent asks on its screen
// (inside herdr) and the sessions that stopped to wait for you (a permission, their question tool).
// It shows as a big pulsing banner at the top with the screen's edge lit up, in the tab's title, and
// (if you want, in ⚙ › General) with a sound and a system notification. It stays until you answer.
const alertPrefs = () => carried.get('alerts');
const announced = new Set();
const baseTitle = document.title;

function attentionItems() {
  const items = [];
  for (const c of clarifications) {
    if (c.status !== 'asking') continue;
    items.push({ key: `c:${c.id}`, who: TEAM.manager.name, what: t('attention.clarify', { name: TEAM.manager.name, n: c.questions.length }), since: c.createdAt, label: t('attention.answer'), go: () => openClarify(c.id) });
  }
  for (const p of asking) items.push({ key: `p:${p.id}:${p.rev}`, person: 'manager', who: AGENT_NAME[p.agent] || p.agent || t('prompts.theAgent'), what: p.summary || '', since: p.since || Date.now(), label: t('attention.answer'), go: () => promptsUi.open() });
  // cut short by a restart: nothing starts again by itself (it spends tokens), so you say it
  for (const x of tasks?.tasks || []) {
    if (x.status !== 'failed' || x.cause !== 'restart') continue;
    const say = async (what) => {
      const out = await fetch(`/v1/tasks/${encodeURIComponent(x.id)}/${what}`, { method: 'POST' }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));
      if (!out.ok) alertTask(out.error);
    };
    items.push({
      key: `t:${x.id}:${x.updatedAt}`, who: x.text, what: t('attention.cut'), since: x.updatedAt, label: t('attention.see'), go: () => openInbox(),
      acts: [{ label: t('attention.resume'), run: () => say('resume') }, { label: t('attention.drop'), quiet: true, run: () => say('cancel') }],
    });
  }
  // it worked in the background and ended with a question: your answer makes it go on
  for (const x of tasks?.tasks || []) {
    if (!x.question) continue;
    items.push({
      key: `q:${x.id}`, who: AGENT_NAME[x.agent] || x.agent, what: t('attention.asked', { text: x.question.replace(/\s+/g, ' ') }), since: x.updatedAt, label: t('attention.answer'), go: () => openReply(x),
      acts: [{ label: t('attention.answer'), run: () => { $('inbox').close(); openReply(x); } }, { label: t('attention.noNeed'), quiet: true, run: () => replyTask(x.id, { dismiss: true }).then((out) => { if (!out.ok) alertTask(out.error); }) }],
    });
  }
  items.push(...crewUi.attention(), ...requests.attention(), ...appsUi.attention(), ...guestsUi.attention());
  for (const w of sessionWaits()) {
    items.push({
      key: `s:${w.session}:${w.since}`, who: w.who, what: w.what, since: w.since,
      // outside herdr the office cannot press anything for you: you answer in the agent's terminal.
      // The button takes you to whoever brings it (the manager, hand up), whose sheet says what it waits for.
      label: t('attention.terminal'), go: () => select(w.holder),
    });
  }
  return items.sort((a, b) => a.since - b.since);
}

/**
 * The sessions waiting for you that the office cannot answer for you (no question on a herdr screen):
 * what each one waits for, which agent and project, and who brings it in the game (`holder`: the role
 * that asked, or the manager with his hand up).
 */
function sessionWaits() {
  const out = [];
  for (const s of sessions.values()) {
    const w = s.status === 'waiting' && s.waiting;
    if (!w || Date.now() - w.since > 6 * 3600_000 || asking.some((p) => (p.session ? p.session === s.id : p.cwd && s.cwd && p.cwd === s.cwd))) continue;
    const agent = AGENT_NAME[s.source] || s.source || t('prompts.theAgent');
    out.push({
      session: s.id, agent, project: projectOf(s.id), since: w.since,
      who: [agent, projectOf(s.id)].filter(Boolean).join(' · '),
      what: w.question ? [t('attention.question', { text: w.text }), w.choices?.length ? t('attention.choices', { list: w.choices.join(' · ') }) : ''].filter(Boolean).join(' — ') : w.text,
      holder: waitHolder(w.role, TEAM),
    });
  }
  return out.sort((a, b) => a.since - b.since);
}

function renderAttention() {
  gui.changed();
  const items = attentionItems();
  const bar = $('attention');
  bar.hidden = !items.length; // on every floor: wherever you are, you see it
  if (!items.length && selected) renderActions();
  if (!items.length && $('inbox').open) $('inbox').close();
  $('screen').classList.toggle('waiting', items.length > 0);
  document.title = items.length ? `${t('attention.title', { n: items.length })} · ${baseTitle}` : baseTitle;
  if (!items.length) return;
  const first = items[0];
  $('attention-who').textContent = items.length > 1 ? `${t('attention.many', { n: items.length })} · ` : `${t('attention.one', { who: first.who })} · `;
  $('attention-what').textContent = items.length > 1 ? `${first.who}: ${first.what}` : first.what;
  const min = Math.floor((Date.now() - first.since) / 60_000);
  $('attention-since').textContent = min >= 1 ? t('attention.since', { min }) : '';
  $('attention-go').textContent = first.label;
  $('attention-go').onclick = first.go;
  $('attention-all').hidden = items.length < 2;
  $('attention-all').textContent = t('attention.all', { n: items.length });
  if ($('inbox').open) renderInbox(items);
  if (selected) renderActions(); // a sheet that shows a wait follows it
  // something new: a sound and, if you allowed it, a system notification
  const fresh = items.filter((x) => !announced.has(x.key));
  for (const x of items) announced.add(x.key);
  if (fresh.length) announce(fresh[0]);
}
setInterval(renderAttention, 15_000); // the "for N min" grows

// ---------------------------------------------------------------- what the page lays over the office
// The card on the right sits between the waiting banner and the dock (their heights go to the stylesheet:
// --attention-h, --dock-h), and the game keeps people's bubbles and badges out of everything the page lays
// over its canvas (scene.covered, as fractions of it).
const OVERLAYS = ['attention', 'tour', 'setup-note', 'dock', 'sheet', 'feed', 'e2e-mini', 'open-prompt', 'models-hud'];
const overlayEls = () => [...OVERLAYS.map((id) => $(id)), ...document.querySelectorAll('.screen .hud-tl')].filter(Boolean);
const shownEl = (el) => !el.hidden && el.getClientRects().length > 0;

function trackOverlays() {
  const bar = $('attention'), dock = $('dock');
  const note = $('setup-note');
  $('screen').style.setProperty('--attention-h', `${(shownEl(bar) ? bar.offsetHeight + 10 : 0) + (shownEl(note) ? note.offsetHeight + 10 : 0)}px`);
  $('screen').style.setProperty('--attention-only-h', shownEl(bar) ? `${bar.offsetHeight + 10}px` : '0px');
  $('screen').style.setProperty('--dock-h', shownEl(dock) ? `${dock.offsetHeight}px` : '0px');
  const c = $('office').getBoundingClientRect();
  if (!c.width || !c.height) return;
  game.setCovered(overlayEls().filter(shownEl).map((el) => {
    const r = el.getBoundingClientRect();
    return { x: (r.left - c.left) / c.width, y: (r.top - c.top) / c.height, w: r.width / c.width, h: r.height / c.height };
  }).filter((r) => r.w > 0 && r.h > 0));
}
if (typeof ResizeObserver === 'function') {
  const watch = new ResizeObserver(trackOverlays);
  for (const el of [...overlayEls(), $('office')]) watch.observe(el); // shown, hidden or resized
}
setInterval(trackOverlays, 1000); // and where they end up after sliding in

/** The inbox: everything waiting for you, in one list (oldest first), each with its own button. */
function renderInbox(items = attentionItems()) {
  const ol = $('inbox-list');
  ol.innerHTML = '';
  for (const x of items) {
    const min = Math.floor((Date.now() - x.since) / 60_000);
    const go = el('button', 'btn', x.label);
    go.type = 'button';
    go.onclick = () => { $('inbox').close(); x.go(); };
    const text = el('div', 'inbox-text');
    text.append(el('b', '', x.who), el('span', '', x.what));
    const li = el('li');
    li.append(text, el('span', 'inbox-since', min >= 1 ? t('attention.since', { min }) : t('attention.now')));
    if (x.acts) {
      const acts = el('div', 'inbox-acts');
      for (const a of x.acts) {
        const b = el('button', a.quiet ? 'btn ghost' : 'btn', a.label);
        b.type = 'button';
        b.onclick = async () => { for (const y of acts.children) y.disabled = true; await a.run(); for (const y of acts.children) y.disabled = false; };
        acts.append(b);
      }
      li.append(acts);
    } else li.append(go);
    ol.append(li);
  }
}
const replyTask = (id, what) => fetch(`/v1/tasks/${encodeURIComponent(id)}/reply`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(what) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));
/** Your answer to a task that ended asking you something: what it said, and a box to write in. */
function openReply(task) {
  let dlg = $('task-reply');
  if (!dlg) { dlg = el('dialog', 'brief retro task-reply'); dlg.id = 'task-reply'; dlg.setAttribute('aria-labelledby', 'task-reply-title'); document.body.append(dlg); }
  const form = el('form');
  const x = el('button', 'brief-x', '✕');
  x.type = 'button'; x.setAttribute('aria-label', t('settings.close')); x.onclick = () => dlg.close();
  const title = el('h2', '', `${t('attention.replyTitle')} · ${AGENT_NAME[task.agent] || task.agent}`);
  title.id = 'task-reply-title';
  const head = el('header', 'brief-head');
  head.append(el('span', 'pin', ''), title, x);
  const said = el('pre', 'pr-q', task.question);
  const text = el('textarea');
  text.rows = 4; text.maxLength = 3000; text.required = true; text.placeholder = t('attention.replyLabel'); text.setAttribute('aria-label', t('attention.replyLabel'));
  const note = el('p', 'b-problem', '');
  const body = el('div', 'brief-body');
  body.append(el('p', 'hint', task.text), said, text, note);
  const ok = el('button', 'btn', t('attention.replySend'));
  ok.type = 'submit';
  const foot = el('footer', 'brief-foot');
  foot.append(el('span', 'muted', t('attention.replyHint')), ok);
  form.append(head, body, foot);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!text.value.trim()) return;
    ok.disabled = true;
    const out = await replyTask(task.id, { text: text.value });
    ok.disabled = false;
    if (out.ok) dlg.close(); else note.textContent = out.error || '✖';
  };
  dlg.replaceChildren(form);
  if (!dlg.open) dlg.showModal();
  // all it said, not only the question
  fetch(`/v1/tasks/${encodeURIComponent(task.id)}`).then((r) => r.json()).then((r) => { const all = (r.task || r).said; if (all && said.isConnected) { said.textContent = all; said.scrollTop = said.scrollHeight; } }).catch(() => {});
}
function openInbox() { renderInbox(); if (!$('inbox').open) $('inbox').showModal(); }
$('attention-all').onclick = openInbox;

/**
 * 🗣 (or d): the daily on demand, to be told the latest. In an office, its daily (the team also gathers
 * at the table); on the executive floor, the company's: every department's at once.
 * Each one tells what happened since the previous daily, and what they are on now.
 */
/** The rug's menu, next to the pointer: call a daily, or a retro of the last task. */
function rugMenu(at) {
  let menu = $('rug-menu');
  if (!menu) { menu = el('div', 'rug-menu'); menu.id = 'rug-menu'; menu.setAttribute('role', 'menu'); $('screen').append(menu); }
  const item = (label, hint, go) => {
    const b = el('button', '', label);
    b.type = 'button'; b.title = hint; b.setAttribute('role', 'menuitem');
    b.onclick = () => { menu.hidden = true; go(); };
    return b;
  };
  menu.replaceChildren(el('b', '', t('ui.rug.title')), item(`🗣 ${t('ui.rug.daily')}`, t('ui.rug.dailyHint'), openDaily), item(`🔁 ${t('ui.rug.retro')}`, t('ui.rug.retroHint'), openRetro));
  menu.hidden = false;
  const box = $('screen').getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(at.x - box.left, box.width - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(at.y - box.top, box.height - menu.offsetHeight - 8))}px`;
  menu.querySelector('button').focus();
  const away = (e) => { if (!menu.contains(e.target)) { menu.hidden = true; document.removeEventListener('pointerdown', away, true); } };
  setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
  menu.onkeydown = (e) => { if (e.key === 'Escape') menu.hidden = true; };
}

/** The retro: the project's last task, the learnings the office suggests, and the ones you keep go to the archive. */
async function openRetro() {
  const id = office?.id || 'main';
  let dlg = $('retro');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'retro'; dlg.dataset.app = 'retro'; dlg.dataset.who = 'manager'; dlg.className = 'brief retro'; document.body.append(dlg); }
  const r = await fetch(`/v1/offices/${encodeURIComponent(id)}/retro`).then((x) => x.json()).catch((err) => ({ ok: false, error: netError(err) }));
  const text = document.createElement('textarea');
  text.rows = 7; text.maxLength = 4000; text.placeholder = t('ui.retro.ph');
  text.value = (r.suggestions || []).map((x) => `- ${x}`).join('\n');
  const note = el('p', 'b-problem', r.ok ? '' : r.error || '✖');
  const save = el('button', 'btn', t('ui.retro.save'));
  save.type = 'submit';
  const form = document.createElement('form');
  form.method = 'dialog';
  form.onsubmit = async (e) => {
    e.preventDefault();
    save.disabled = true;
    const out = await fetch(`/v1/offices/${encodeURIComponent(id)}/retro`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ learnings: text.value }) }).then((x) => x.json()).catch((err) => ({ ok: false, error: netError(err) }));
    save.disabled = false;
    if (!out.ok) { note.textContent = out.error || '✖'; return; }
    dlg.close();
  };
  const head = el('header', 'brief-head');
  const x = el('button', 'brief-x', '✕');
  x.type = 'button'; x.setAttribute('aria-label', t('settings.close')); x.onclick = () => dlg.close();
  head.append(el('span', 'pin', ''), el('h2', '', `🔁 ${t('ui.retro.title')} · ${office?.name || id}`), x);
  const body = el('div', 'brief-body');
  body.append(
    el('p', 'hint', r.task ? t('ui.retro.about', { task: r.task.text, status: t(`ui.retro.status.${['done', 'failed', 'running'].includes(r.task.status) ? r.task.status : 'other'}`) }) : t('ui.retro.noTask')),
    el('p', 'hint', r.suggestions?.length ? t('ui.retro.suggested', { n: r.suggestions.length }) : t('ui.retro.write')),
    text, note);
  const foot = el('footer', 'brief-foot');
  foot.append(el('span', 'muted', t('ui.retro.where')), save);
  form.append(head, body, foot);
  dlg.replaceChildren(form);
  if (!dlg.open) dlg.showModal();
  text.focus();
}

/** The daily: this department's (d, 🗣) or the company's, every department at once (the map room). */
async function openDaily({ company = false } = {}) {
  const dlg = $('daily');
  const id = office?.id || 'main';
  $('daily-title').textContent = company ? t('ui.dailyCompany') : `${t('ui.daily')} · ${office?.name || id}`;
  $('daily-body').replaceChildren(el('p', 'quiet', '…'));
  $('daily-note').textContent = '';
  if (!dlg.open) dlg.showModal();
  let out;
  try { out = await (await fetch(company ? '/v1/standup' : `/v1/offices/${encodeURIComponent(id)}/standup`, { method: 'POST' })).json(); } catch (err) { out = { ok: false, error: netError(err) }; }
  if (!out?.ok) { $('daily-body').replaceChildren(el('p', 'quiet', out?.error || '✖')); return; }
  const reports = out.reports || [out];
  $('daily-body').replaceChildren(...reports.map((r) => dailyBlock(r, company)));
  $('daily-note').textContent = reports.some((r) => r.entry) ? t('ui.dailyArchived') : '';
}
/** One department's daily: who did what (with their office's names), what waits for you and what is open. */
function dailyBlock(r, company) {
  const box = el('section');
  const head = el('h3', '', company ? `${r.name || r.office} ` : '');
  head.append(el('small', '', r.from || t('ui.dailyFirst')));
  box.append(head);
  if (r.empty) box.append(el('p', 'quiet', t('ui.dailyQuiet')));
  else {
    const ul = el('ul');
    for (const l of r.lines) {
      const li = el('li');
      li.style.setProperty('--c', personOf(l.role)?.shirt || '#ffd166');
      li.append(el('b', '', r.people?.[l.role] || personOf(l.role)?.name || l.role), document.createTextNode(l.text));
      ul.append(li);
    }
    box.append(ul);
  }
  for (const [key, list] of [['ui.dailyWaiting', r.waiting], ['ui.dailyOpen', r.open]]) {
    if (!list?.length) continue;
    const p = el('div', 'tail');
    p.append(el('b', '', t(key)), ...list.map((x) => el('div', '', `· ${x}`)));
    box.append(p);
  }
  return box;
}
$('daily-again').onclick = () => openDaily();
$('daily-close').onclick = () => $('daily').close();
$('inbox-close').onclick = () => $('inbox').close();

function announce(item) {
  const p = alertPrefs();
  if (p.sound && !item.quiet) chime();
  if (p.notify && 'Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    try { new Notification(t('attention.notifyTitle'), { body: `${item.who}: ${item.what}`, tag: item.key }); } catch { /* not allowed here */ }
  }
}
/** Two soft notes (no audio files: WebAudio). Browsers allow it after your first click on the page. */
let audio = null;
function chime() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const now = audio.currentTime;
    [[880, 0], [1320, 0.16]].forEach(([f, at]) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, now + at); g.gain.exponentialRampToValueAtTime(0.18, now + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.35);
      o.connect(g).connect(audio.destination);
      o.start(now + at); o.stop(now + at + 0.4);
    });
  } catch { /* no audio */ }
}

// ---------------------------------------------------------------- the analyst's questions about a brief

let clarifyOpen = null;
function onClarify(c) {
  clarifications = [...clarifications.filter((x) => x.id !== c.id), c].slice(-30);
  if (clarifyOpen === c.id && c.status !== 'asking') $('clarify').close();
  renderAttention();
}
function openClarify(id) {
  const c = clarifications.find((x) => x.id === id && x.status === 'asking');
  if (!c) return;
  clarifyOpen = id;
  $('cl-title').textContent = t('clarify.ui.title', { name: TEAM.manager.name });
  $('cl-brief').textContent = `${c.name}: ${c.text}`;
  const ol = $('cl-questions');
  ol.innerHTML = '';
  c.questions.forEach((q, i) => {
    const li = el('li');
    const area = el('textarea');
    area.rows = 2; area.maxLength = 1000; area.placeholder = t('clarify.ui.placeholder'); area.dataset.i = String(i);
    li.append(el('p', 'cl-q', q), area);
    ol.append(li);
  });
  const dlg = $('clarify');
  if (!dlg.open) dlg.showModal();
  ol.querySelector('textarea')?.focus();
}
const clarifyReply = (body) => { if (!clarifyOpen) return; send({ type: 'clarify_answer', id: clarifyOpen, ...body }); $('clarify').close(); };
$('cl-form').onsubmit = (e) => { e.preventDefault(); clarifyReply({ answers: [...$('cl-questions').querySelectorAll('textarea')].map((x) => x.value) }); };
$('cl-skip').onclick = () => clarifyReply({ skip: true });
$('cl-cancel').onclick = () => { if (clarifyOpen) send({ type: 'clarify_cancel', id: clarifyOpen }); $('clarify').close(); };
$('cl-close').onclick = () => $('clarify').close();
$('clarify').addEventListener('close', () => { clarifyOpen = null; });
$('cl-questions').onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('cl-form').requestSubmit(); };

/** The ✋ chip in the HUD: it shows up while an agent is waiting for your answer. */
function renderAskChip() {
  const chip = $('ask-chip');
  const first = asking[0];
  chip.hidden = !first;
  if (!first) return;
  const agent = AGENT_NAME[first.agent] || first.agent || t('prompts.theAgent');
  chip.textContent = `✋ ${asking.length > 1 ? t('prompts.chipMany', { n: asking.length }) : t('prompts.chip', { agent })}`;
  chip.title = `${first.summary || ''} (r)`;
  chip.setAttribute('aria-label', `${chip.textContent}: ${chip.title}`);
}
$('ask-chip').onclick = () => promptsUi.open();

/** The view of the settings: the front one or the isometric one (another engine has its own). */
const viewOf = (p) => (p.view?.mode === 'iso' ? 'iso' : 'flat');
/** The page, as the view that is on. */
function showView() {
  $('screen').dataset.view = game.view;
  $('screen').toggleAttribute('data-fluid', game.fluid);
  pan.allow(!game.fluid);
  gui.changed();
}
function onPrefs(p) {
  prefs = p;
  carried.take(p);
  // the company's directives (its standards): in the map room
  directivesUi.refresh();
  starting.until(addons.use(p).then(() => gui.dressed)); // the engine that draws and the art of the theme
  // the graphic theme: another cast, and another drawing of the people
  if (setTheme(p.theme) || game.theme !== (p.theme || 'pixel')) {
    game.setTheme(p.theme);
   
    renderSheet(true);
    settings?.appearanceChanged?.();
  }
  feed.life = !!p.log?.life;
  $('feed-life').checked = feed.life;
  // the office view: front (the usual one) or isometric top-down, as saved in the settings
  game.setView(viewOf(p));
  showView();
  setLanguage(p.lang);
  settings?.refresh?.();
  renderContext(); // the auto-compaction's limit on the bar
  renderModelsHud();
}

// ---------------------------------------------------------------- the offices

function onOffices(list, current) {
  offices = list || [];
  const changed = current && current.id !== office?.id;
  if (current) office = current;
  syncResidents();
  if (current && current.id === wanted) wanted = null;
  if (office) { game.sim.setZone(office.timezone); game.sim.setPlace(office.place); }
  renderOffices();
  if (changed) sysLine(t('ui.viewing', { name: office.name, tz: office.timezone }));
  settings?.refresh?.();
}

/** The selector, top left: the company's departments (the office you watch). */
function renderOffices() {
  gui.changed();
  const sel = $('office-select');
  sel.innerHTML = '';
  for (const o of offices) sel.append(new Option(`🏢 ${o.name}`, o.id));
  sel.value = office?.id || '';
  // its icon in pixel art, in front of the selector (an option only draws text)
  selectIcons(sel, $('office-pick-icon'));
}
// the office asked for, until its snapshot arrives (the elevator does not wait for it)
let wanted = null;
function viewOffice(id) {
  if (!id || id === (wanted || office?.id)) return;
  wanted = id;
  send({ type: 'view', office: id });
}
$('office-select').onchange = (e) => { selectIcons(e.target, $('office-pick-icon')); pickFloor(e.target.value); };
/** o: the next department (after the last one, the first again). */
function nextOffice() { moveFloor(1); }

// ---------------------------------------------------------------- the map room

const directivesUi = createDirectivesUi({ getStandards: () => prefs?.standards || '' });
const orderUi = createOrderUi({ getDirectives: () => directives, getOffices: () => offices, getOverview: () => overview, hhmm: (ts) => hhmm(ts), onSent: (d) => tour.start(d, offices) });
const archiveUi = createArchiveUi({ getOffices: () => offices, hhmm: (ts) => `${new Date(ts).toLocaleDateString(getLanguage())} ${hhmm(ts)}`, openPrompt: (o) => promptUi.open(o) });
const mapRoom = createMapRoom({
  orders: () => orderUi.open(),
  directives: () => directivesUi.open(),
  archive: () => archiveUi.open({ kind: '' }),
  map: () => settings.open('architecture'),
  daily: () => openDaily({ company: true }),
});

function onFloors({ directives: d, overview: o, archive: a } = {}) {
  if (d) { directives = d; orderUi.refresh(); }
  if (o) { overview = o; orderUi.refresh(); }
  if (a) archiveUi.refresh();
}

// ---------------------------------------------------------------- the tour: from the map room to the offices

// an order you give in the map room: off to the offices that took it, one after the other (public/tour.js)
const tour = createTour({
  go: (id) => {
    game.sim.entrance.doorAt = performance.now(); // in through the office's door
    viewOffice(id);
  },
  sign: (title) => {
    $('tour-title').textContent = title || '';
    $('tour-title').title = title || '';
    $('tour').hidden = !title;
    if (title) for (const id of ['order', 'directives']) if ($(id).open) $(id).close(); // the order is sent: watch it go
  },
});
$('tour-stop').onclick = () => tour.stop();

/**
 * What happens in the map room (the company's orders and its archive): the manager tells the archive's news
 * by its glass, and the log tells it all.
 */
function onFloorEvent(ev = {}) {
  if (ev.floor === 'archive') archiveNews(ev);
  if (ev.kind === 'directive_end') tour.end(ev.id);
  const kind = (k) => t(`knowledgeKind.${k || 'note'}`);
  const line = {
    directive: () => t('exec.log.created', { title: ev.text, n: ev.total || 0, offices: (ev.offices || []).join(', ') }),
    department: () => t('exec.log.department', { name: ev.text }),
    directive_end: () => t('exec.log.ended', { title: ev.text, status: t(`directiveStatus.${ev.status}`), done: ev.done ?? 0, total: ev.total ?? 0 }),
    saved: () => (ev.entryKind === 'minute' ? null : t(ev.created ? 'archive.log.saved' : 'archive.log.updated', { kind: kind(ev.entryKind), title: ev.text, who: ev.source || t('events.you') })),
    installed: () => (ev.count ? t('floors.archive.react.installed', { name: ev.text, n: ev.count }) : null),
    incorporated: () => t('archive.log.incorporated', { title: ev.text, n: ev.n || 0 }),
    generate: () => t('archive.log.generate', { kind: kind(ev.entryKind), text: ev.text }),
    read: () => t('floors.archive.react.read', { title: ev.text }),
    search: () => t('floors.archive.react.search', { title: ev.text }),
  }[ev.kind]?.();
  if (line) sysLine(line, `sys floor-${ev.floor}`);
}

/** What came into the archive, told in the office by its glass (sim.archiveNews). */
function archiveNews(ev) {
  const text = String(ev.text || ''), kind = t(`knowledgeKind.${ev.entryKind || 'note'}`);
  const said = {
    saved: () => (ev.entryKind === 'minute' ? null : [t('floors.archive.react.saved', { title: text, kind }), '📄']),
    read: () => [t('floors.archive.react.read', { title: text })],
    search: () => [t('floors.archive.react.search', { title: text })],
    installed: () => (ev.count ? [t('floors.archive.react.installed', { name: text, n: ev.count })] : null),
    generate: () => [t('floors.archive.react.generate', { text, kind })],
    incorporated: () => [t('floors.archive.react.incorporated', { title: text, n: ev.n || 0 }), ev.n ? '🎉' : null],
    say: () => [text, ev.icon, ev.n || 1],
    removed: () => [t('floors.archive.react.removed', { title: text })],
  }[ev.kind]?.();
  if (said) game.sim.archiveNews(...said);
}

/** The door's panel and PageUp/PageDown: the previous (-1) or next (+1) department. */
function moveFloor(step) {
  const stops = offices.map((o) => o.id);
  if (!stops.length) return;
  const i = Math.max(0, stops.indexOf(wanted || office?.id));
  pickFloor(stops[(i + step + stops.length) % stops.length]);
}
/**
 * The company's departments: clicking the office's door opens this panel, a button per department, and takes
 * you to the one you press (in through its door).
 */
function openLift() {
  const dlg = $('lift');
  const here = wanted || office?.id;
  const stops = offices.map((o, i) => ({ value: o.id, label: `🏢 ${o.name}`, mark: String(offices.length - i) }));
  const ol = $('lift-floors');
  ol.innerHTML = '';
  for (const st of stops) {
    const on = st.value === here;
    const b = el('button', `lift-btn${on ? ' here' : ''}`);
    b.type = 'button';
    b.append(el('span', 'lift-dot', st.mark), el('span', 'lift-name', st.label), ...(on ? [el('span', 'lift-here', t('floors.lift.here'))] : []));
    if (on) b.setAttribute('aria-current', 'true');
    b.onclick = () => { dlg.close(); if (!on) { game.sim.entrance.doorAt = performance.now(); pickFloor(st.value); } };
    const li = el('li');
    li.append(b);
    ol.append(li);
  }
  if (!dlg.open) dlg.showModal();
  (ol.querySelector('.here') || ol.querySelector('button'))?.focus();
}
$('lift-close').onclick = () => $('lift').close();
$('lift').onclick = (e) => { if (e.target === $('lift')) $('lift').close(); }; // a click outside the panel closes it

function pickFloor(value) {
  tour.stop(); // you chose where to go: the tour is over
  viewOffice(value);
}

function onHerdr(st) {
  herdr = st || { available: false, panes: [] };
  renderPanes();
}


// The connection: said only when it is lost (connected is the normal state, it needs no chip)
function setConn(on) {
  connected = on;
  gui.changed();
  if (on) lostAt = 0; else lostAt ||= Date.now();
  // a moment without it is the office restarting; more, and it is said since when, and what to look at
  const long = !on && Date.now() - lostAt > 10_000;
  $('conn').className = `conn ${on ? 'on' : 'off'}${long ? ' long' : ''}`; // (long: it is seen whatever an engine draws by itself)
  $('conn').textContent = long ? t('conn.since', { at: hhmm(lostAt) }) : t(on ? 'conn.live' : 'conn.offline');
  $('conn').dataset.i18n = on ? 'conn.live' : 'conn.offline';
  $('conn').hidden = on;
}

function onSnapshot(state) {
  game.reset();
  sessions.clear();
  for (const s of state.sessions) if (s.id !== OFFICE_SESSION) sessions.set(s.id, s);
  // restore working characters and subagent ghosts without animations (transparent to the user)
  if (state.roles || state.sessions) game.restore(state.roles || {}, state.sessions || []);
  $('log').querySelectorAll('li[data-ev]').forEach((li) => li.remove()); // the events arrive again with the snapshot
  story.clear();
  state.log.forEach((ev) => addLog(ev, { quiet: true }));
  catchUpAsks(state.asks);
  if (focus && !sessions.has(focus)) focus = null;
  renderSessions();
  renderContext();
  renderModelsHud();
  renderSheet(true);
}

function onEvent(ev, session) {
  if (session && session.id !== OFFICE_SESSION) sessions.set(session.id, session);
  if (ev.session && ev.text && ['tool_start', 'phase', 'thinking', 'task', 'todos'].includes(ev.kind) && !ev.subId) doing.set(ev.session, { text: ev.text, at: Date.now() });
  if (ev.session && ['turn_end', 'done', 'session_end'].includes(ev.kind) && !ev.subId) doing.delete(ev.session);
  const current = currentSession();
  // Events from other sessions move the team all the same, but the board shows the focused session.
  game.handle(ev.kind === 'subagent_start' ? { ...ev, project: projectOf(ev.session) } : ev);
  if (ev.kind === 'chat') heardReply(ev);
  if (!current || ev.session === current.id) { game.setBoard(currentSession()); boardView.refresh(); }
  addLog(ev);
  renderSessions();
  renderContext();
  renderModelsHud();
  if (ev.kind === 'waiting' || session?.status === 'waiting' || $('screen').classList.contains('waiting')) renderAttention();
  if (selected === ev.role) renderSheet();
}

// ---------------------------------------------------------------- the activity (bottom left)

// What the agents do and the office's life, as a log you read. It opens with 📰 or `a`; closed, a
// counter tells you what is new.
const feed = { open: false, unread: 0, life: true };

function toggleFeed(open = !feed.open) {
  feed.open = open;
  gui.changed();
  $('feed').hidden = !open;
  $('open-log').setAttribute('aria-expanded', String(open));
  if (open) { feed.unread = 0; renderBadge(); scrollLog(true); }
}
function renderBadge() {
  gui.changed();
  const b = $('feed-badge');
  b.hidden = !feed.unread;
  b.textContent = feed.unread > 99 ? '99+' : String(feed.unread);
}
/** Follows the end of the log, unless the user scrolled up to read. */
function scrollLog(force) {
  const box = $('log').parentElement;
  if (force || box.scrollHeight - box.scrollTop - box.clientHeight < 60) box.scrollTop = box.scrollHeight;
}

function pushLine(li, { quiet = false } = {}) {
  const ol = $('log');
  const stick = ol.parentElement.scrollHeight - ol.parentElement.scrollTop - ol.parentElement.clientHeight < 60;
  ol.append(li);
  while (ol.children.length > 300) ol.firstChild.remove();
  if (stick) scrollLog(true);
  if (!feed.open && !quiet) { feed.unread++; renderBadge(); }
}
$('open-log').onclick = () => toggleFeed();
$('feed-close').onclick = () => toggleFeed(false);
$('feed-clear').onclick = () => { $('log').innerHTML = ''; };
// the office's life in the log (chit-chat, dreams, lunch, fires): shown or not, and it is saved
$('feed-life').onchange = (e) => {
  feed.life = e.target.checked;
  send({ type: 'prefs', prefs: { log: { life: feed.life } } });
  sysLine(t(feed.life ? 'ui.lifeOn' : 'ui.lifeOff'));
};

// ---------------------------------------------------------------- the context bar

/** The context left, as a health bar next to the weather: the focused session's or, without a
 * chosen one, the latest session whose agent reports it. It is always there on an office's floor:
 * empty and grey until an agent reports its context (Claude Code, Pi and OpenCode do). */
function renderContext() {
  const cur = currentSession();
  const s = cur?.context?.max > 0 || focus ? cur : [...sessions.values()].filter((x) => x.context?.max > 0).sort((a, b) => b.lastAt - a.lastAt)[0];
  const c = s?.context?.max > 0 ? s.context : null;
  context = c && { agent: AGENT_NAME[s.source] || s.source || '', left: Math.max(0, Math.min(1, 1 - c.used / c.max)), used: c.used, max: c.max, compacted: !!c.compacted };
  gui.changed();
  const bar = $('ctx-bar');
  bar.classList.toggle('none', !c);
  bar.classList.toggle('compacted', !!c?.compacted);
  $('ctx-mark').hidden = true;
  $('ctx-used').textContent = '';
  if (!c) {
    game.sim.setContext(null);
    $('ctx-fill').style.width = $('ctx-trail').style.width = '0%';
    $('ctx-who').textContent = '';
    $('ctx-pct').textContent = '—';
    bar.title = t('ui.contextNone');
    $('ctx-meter').removeAttribute('aria-valuenow');
    $('ctx-meter').setAttribute('aria-label', bar.title);
    bar.classList.remove('mid', 'low');
    return;
  }
  const left = Math.max(0, Math.min(1, 1 - c.used / c.max));
  const pct = Math.round(left * 100);
  game.sim.setContext(c.compacted ? null : left); // running out tires the team (sim.js)
  $('ctx-fill').style.width = `${left * 100}%`;
  $('ctx-trail').style.width = `${left * 100}%`;
  $('ctx-who').textContent = AGENT_NAME[s.source] || s.source || ''; // whose context it is
  $('ctx-pct').textContent = c.compacted ? '🗜' : `${pct}%`;
  // the tokens used (a 1M window barely moves the %) and where it compacts by itself
  $('ctx-used').textContent = c.compacted ? '' : kTokens(c.used);
  const at = thresholdOf(prefs, c);
  if (at) { $('ctx-mark').hidden = false; $('ctx-mark').style.left = `${(1 - at / c.max) * 100}%`; }
  const label = t('ui.contextAria', { pct, used: kTokens(c.used), max: kTokens(c.max) });
  bar.title = `${t('ui.context', { agent: AGENT_NAME[s.source] || s.source || '' })} · ${projectOf(s.id) || ''}`.replace(/ · $/, '') + `\n${c.compacted ? t('ui.contextCompacted') : label}${at ? `\n${t('ui.contextLimit', { at: kTokens(at) })}` : ''}`;
  $('ctx-meter').setAttribute('aria-valuenow', String(pct));
  $('ctx-meter').setAttribute('aria-label', label);
  bar.classList.toggle('mid', pct <= 50 && pct > 25);
  bar.classList.toggle('low', pct <= 25);
}

/**
 * The models in use, bottom left, as a game's counter: each session mid-turn (the agents report its model),
 * the running tasks' and pipeline stages'. It goes away when nothing is running: never a stale line.
 */
function renderModelsHud() {
  const box = $('models-hud');
  if (!box) return;
  const lines = modelsInUse({
    sessions: [...sessions.values()].map((s) => ({ ...s, source: AGENT_NAME[s.source] || s.source || '?' })),
    tasks: (tasks.tasks || []).map((t) => ({ ...t, agent: AGENT_NAME[t.agent] || t.agent || '?' })),
    runs: (runs || []).map((r) => ({ ...r, stages: (r.stages || []).map((st) => ({ ...st, role: personOf(st.role)?.name || st.role })) })),
  });
  inUse = lines;
  gui.changed();
  if (!lines.length) { box.hidden = true; box.replaceChildren(); return; }
  box.replaceChildren(
    el('div', 'mh-title', t('ui.models.title')),
    ...lines.map(([who, model]) => { const line = el('div', 'mh-line'); line.append(el('span', 'mh-who', who), document.createTextNode(` · ${model}`)); return line; }));
  box.hidden = false;
}

// An office can hold several projects (a few backends and their BFFs…): each session's project is
// its folder, and when more than one is active the log says which one each line is about.
const projectOf = (session) => { const cwd = sessions.get(session)?.cwd; return cwd ? cwd.split('/').filter(Boolean).pop() : ''; };
const severalProjects = () => new Set([...sessions.values()].filter((s) => s.cwd && Date.now() - s.lastAt < 6 * 3600_000).map((s) => s.cwd)).size > 1;

// What the agents do with their tools is told as a story (story.js): one line per person and stretch
// of work, which grows ("Diego reads 3 files and searches the code"); the commands are in its tooltip.
const story = createStory();
const storyLis = new Map(); // story line id → its <li>
function storyLine(ev, { line, isNew }, opts) {
  let li = storyLis.get(line.id);
  if (isNew || !li?.isConnected) {
    li = el('li', 'story');
    li.dataset.ev = '1';
    storyLis.set(line.id, li);
    for (const id of storyLis.keys()) { if (storyLis.size <= 300) break; storyLis.delete(id); }
    pushLine(li, opts);
  }
  const cfg = personOf(ev.role) || (ev.expert ? expertPerson(ev.expert) : null);
  const name = el('b', '', `${cfg?.name || t('events.office')} `);
  if (cfg) name.style.color = cfg.shirt;
  const project = severalProjects() ? projectOf(ev.session) : '';
  const body = el('span', line.trips ? 'trip' : '');
  body.append(name, ...(project ? [el('span', 'proj', `[${project}] `)] : []), document.createTextNode(line.text));
  li.replaceChildren(el('time', '', hhmm(line.first)), body);
  li.title = [AGENT_NAME[ev.source] || ev.source, ...line.details].filter(Boolean).join('\n');
  if (!isNew) scrollLog();
}

function addLog(ev, opts) {
  if (ev.kind === 'context' || ev.kind === 'resumed') return; // the context bar; an answered wait (it only lowers the banner)
  const told = story.tell(ev);
  if (told?.skip) return;
  if (told) { storyLine(ev, told, opts); return; }
  story.mark();
  const li = document.createElement('li');
  li.dataset.ev = '1';
  const cfg = personOf(ev.role) || (ev.expert ? expertPerson(ev.expert) : null);
  const who = ev.kind === 'chat' || ev.kind === 'poke' ? ev.from : cfg?.name || t('events.office');
  let text = ev.text || ev.kind;
  if (ev.kind === 'phase') {
    const ph = phaseInfo(ev.phase);
    text = `${ph.icon} ${ph.label}${ev.text ? `: ${ev.text}` : ''}`;
  }
  if (ev.kind === 'phase_end') text = t('events.turnEnd', { text: ev.text ? `: ${ev.text}` : '' });
  if (ev.kind === 'task' && ev.text) text = t('events.asks', { text: ev.text.length > 220 ? `${ev.text.slice(0, 219)}…` : ev.text }); // what you asked for
  if (ev.kind === 'pane_open' || ev.kind === 'pane_close') text = `🪟 ${ev.pane} · ${ev.text}${ev.kind === 'pane_close' ? ' ✔' : ''}`;
  if (ev.kind === 'standup') text = t('events.standup', { text: ev.text || '' });
  if (ev.kind === 'clarify') text = t(`events.clarify.${ev.phase}`, { project: ev.project || '', n: ev.n || 0, text: ev.text || '' });
  if (ev.kind === 'btw') text = ev.phase === 'ask' ? `❓ btw: ${ev.text}` : ev.phase === 'answer' ? `💡 ${ev.text}` : `✖ btw: ${ev.text}`;
  // a sentence goes after the name ("Marco ends the turn"); anything else after a colon
  const name = el('b', '', `${ev.kind === 'btw' && ev.phase === 'ask' ? ev.from : who}${/^\p{Ll}/u.test(text) ? ' ' : ': '}`);
  if (cfg) name.style.color = cfg.shirt;
  const body = el('span', ev.ok === false || (ev.kind === 'btw' && ev.phase === 'failed') ? 'err' : '');
  const project = severalProjects() ? projectOf(ev.session) : '';
  body.append(name, ...(project ? [el('span', 'proj', `[${project}] `)] : []), document.createTextNode(text));
  if (ev.source) li.title = AGENT_NAME[ev.source] || ev.source; // which agent: on hover, not on every line
  li.append(el('time', '', hhmm(ev.ts)), body);
  pushLine(li, opts);
}

// What they do on their own initiative (chit-chat, dreams, lunch, bathroom, fires) shows up too.
const seenLife = new WeakSet();
const NOISY = new Set(['deskchat', 'coffee']); // happens very often: only when asked to see everything
function pollLife() {
  for (const j of game.sim.journal) {
    if (seenLife.has(j)) continue;
    seenLife.add(j);
    if (!feed.life || NOISY.has(j.kind)) continue;
    const li = el('li', `life${j.kind === 'fire' ? ' event-fire' : ''}`);
    li.append(el('time', '', hhmm(j.ts)), el('b', '', '* '), document.createTextNode(j.text));
    pushLine(li, { quiet: !['fire', 'repaired', 'lunch', 'requirement'].includes(j.kind) });
  }
}
setInterval(pollLife, 400);

function sysLine(text, cls = 'sys') {
  const li = el('li', cls, text);
  pushLine(li, { quiet: true });
  return li;
}

// ---------------------------------------------------------------- talking to the characters

// You talk to each one on their sheet: what you say and what they answer stay there, like a chat.
// A question goes to the agent of the project and the task that character is working on, and they
// answer it (btw: in a forked session, without interrupting it). Anything else is said out loud and
// they answer in their own words. On your own sheet (the PO's) you talk to the whole team.
const talks = new Map(); // role → [{ who: 'you' | 'them', text, ts, ask?, status? }]
const isQuestion = (text) => /\?\s*$/.test(text) || /^\s*¿/.test(text);
function talk(role, line) {
  const list = talks.get(role) || [];
  const entry = { ts: Date.now(), ...line };
  list.push(entry);
  while (list.length > 400) list.shift();
  talks.set(role, list);
  if (selected === role) renderTalk();
  contacts.refresh(); face.refresh();
  return entry; // the one in the chat: changing it changes the chat
}

const asked = new Map(); // a question (its text, then its id) → whose chat it goes to (a newcomer's is not their role's)
// Who you ask about the project whatever they are doing (server/asks.js, ADVISORS): the manager (the
// team, the project, and orders). The rest are asked about what they are doing, so only while they do something.
const busyNow = (p) => !!p && (!!p.ghost || p.badges?.size > 0 || ['working', 'thinking', 'red', 'blocked', 'waiting'].includes(p.state));
const idleWorker = (id = selected) => !!id && !ADVISORS.has(id) && !busyNow(who(id));

/** Who to talk to for what: buttons to the manager and the whiteboard. */
function routes() {
  const li = el('li', 'talk-guide');
  const row = el('div', 'routes');
  for (const [key, role] of [['now', 'manager']]) {
    const p = who(role);
    if (!p) continue;
    const b = el('button', 'route', t(`ui.route.${key}`, { name: p.cfg.name }));
    b.type = 'button';
    b.style.borderLeftColor = p.cfg.shirt;
    b.onclick = () => select(role);
    row.append(b);
  }
  const board = el('button', 'route', t('ui.route.board'));
  board.type = 'button';
  board.title = t('ui.route.boardTitle');
  board.onclick = () => { select(null); openBrief(); };
  row.append(board);
  li.append(el('b', '', t('ui.talkGuide')), row);
  return li;
}

// The answer to a question that never reached an agent (the ack of its `ask`): someone who is not
// working says who to go to instead; anything else is why it could not be asked.
const askRefs = new Map(); // ack id → the pending line
let askSeq = 0;
function askAck(msg) {
  const line = askRefs.get(msg.id);
  if (!line) return false;
  askRefs.delete(msg.id);
  queueMicrotask(() => { contacts.refresh(); face.refresh(); });
  if (line.status !== 'asking') return true;
  Object.assign(line, msg.code === 'idle' ? { status: undefined, text: msg.error, guide: true, ask: undefined } : { status: 'failed', text: t('ui.btwFailed', { error: msg.error || '' }), ask: undefined });
  renderTalk();
  return true;
}
/** What you say to someone, from their card or their conversation (contacts-ui.js). */
function say(text, id = selected, after = null) {
  const q = String(text || '').trim();
  if (!q || !id) return;
  if (ws?.readyState !== 1) { talk(id, { who: 'them', text: t('conn.offline'), status: 'failed' }); return; }
  // «¿qué estás haciendo?» written by hand is the same as its button: the office knows, nobody is interrupted
  const known = askKey(q);
  if (known && !after && !idleWorker(id) && answerHere(known, q, id)) return;
  talk(id, { who: 'you', text: q });
  const p = who(id);
  if (after || isQuestion(q)) { // (going on from an answer is asking them again)
    const line = talk(id, { who: 'them', text: '', status: 'asking', ask: 'pending', question: q });
    asked.set(q, id);
    const ref = `ask:${++askSeq}`;
    askRefs.set(ref, line);
    // a newcomer answers from their own session (their subagent's), as one of their role
    return p?.ghost ? askBtw(q, p.role, p.session, p.subId, ref, after) : askBtw(q, id, focus, undefined, ref, after);
  }
  if (p?.ghost) {
    // a newcomer is only in this office's game: they answer here, in their own words
    const lines = ta('sim.chatReplies', teamNames());
    const line = lines[Math.floor(Math.random() * lines.length)] || '👍';
    p.say(line, 3500);
    setTimeout(() => talk(p.id, { who: 'them', text: line, by: p.id }), 300);
    return;
  }
  // what is not a question is an order, whoever you tell it to: it goes to work right away
  giveOrder(q, id);
}

/** An order said to someone of the team: an agent does it. Several repositories and none named: you pick one there. */
function giveOrder(text, role, target) {
  fetch('/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'order', text, role, target, session: focus || undefined, office: office?.id || 'main' }) })
    .then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }))
    .then((r) => {
      const pick = !r?.ok && r?.repos?.length ? r.repos.map((x) => ({ label: x.name, run: () => giveOrder(text, role, x.id) })) : null;
      const line = r?.ok ? r.said : pick ? t('ui.whichRepo') : r?.error || '✖';
      talk(role, { who: 'them', text: line, by: role, status: r?.ok || pick ? undefined : 'failed', pick });
      game.agents[role]?.say(line, 4000);
    });
}

// btw: a side question to the agent on duty (about the domain, the team or the office). It answers
// in a forked session, without interrupting it; the answer shows on that character's sheet (or, if
// it is not open, in a card at the top) and in the log.
let btwTimer = null;
function askBtw(question, role = selected, session = focus, subId, id, after) {
  // the character you asked answers, from the project and the task it is working on (or the chosen session)
  send({ type: 'ask', text: question, role: role || undefined, session: session || undefined, subId: subId || undefined, after: after || undefined, id });
}
/** Back after being away (a phone in your pocket): what was answered meanwhile goes to the chat that was waiting for it. */
function catchUpAsks(asks) {
  for (const [role, lines] of [...talks]) {
    for (const [line, a] of waitingAsks(lines, asks)) {
      line.ask = a.id;
      asked.set(a.id, role);
      if (asked.get(a.question) === role) asked.delete(a.question);
      if (a.status !== 'asking') onAsk({ ...a, role });
    }
  }
}
function onAsk(a) {
  if (!a || (office && a.office !== office.id)) return;
  // the conversation with whom was asked: its pending line becomes the answer
  if (!asked.has(a.id) && asked.has(a.question)) { asked.set(a.id, asked.get(a.question)); asked.delete(a.question); }
  const role = asked.get(a.id) || a.role || 'manager';
  const list = talks.get(role) || [];
  let line = list.find((x) => x.ask === a.id) || list.findLast((x) => x.ask === 'pending' && x.question === a.question);
  if (!line && a.status === 'asking') line = talk(role, { who: 'them', text: '', status: 'asking', question: a.question });
  if (line) {
    line.ask = a.id;
    line.status = a.status;
    line.text = a.status === 'answered' ? a.answer : a.status === 'failed' ? t('ui.btwFailed', { error: a.error || '' }) : '';
    if (selected === role) renderTalk();
    contacts.refresh(); face.refresh();
  }
  if (contacts.with(role) || (selected === role && !$('sheet').hidden)) { $('btw-card').hidden = true; return; } // it is already on their sheet, or in their conversation
  const card = $('btw-card');
  clearTimeout(btwTimer);
  card.hidden = false;
  card.classList.toggle('asking', a.status === 'asking');
  card.classList.toggle('failed', a.status === 'failed');
  $('btw-q').textContent = a.question;
  const who = personOf(a.role)?.name || '';
  $('btw-who').textContent = [who, a.agent].filter(Boolean).join(' · ');
  $('btw-a').textContent = a.status === 'asking' ? t('ui.btwThinking') : a.status === 'answered' ? a.answer : t('ui.btwFailed', { error: a.error || '' });
  if (a.status !== 'asking') btwTimer = setTimeout(() => { if (!card.matches(':hover')) card.hidden = true; }, a.status === 'answered' ? 60_000 : 15_000);
}
$('btw-close').onclick = () => { clearTimeout(btwTimer); $('btw-card').hidden = true; };

/** Someone said something out loud: whoever answers in the office (their bubble) goes to the chat. */
function heardReply(ev) {
  const role = ev.role || 'manager';
  const who = role; // you give the orders: the team answers you
  const text = game.agents[who]?.bubble?.text;
  if (!talks.get(role)?.some((x) => x.who === 'you' && x.text === ev.text)) talk(role, { who: 'you', text: ev.text, from: ev.from });
  if (text) talk(role, { who: 'them', text, by: who });
}

// What you can do with someone, one click each (sheet.js): a question they can answer (it is sent as
// if you wrote it) or a place to go. Someone of the team who is not working has nothing to tell you:
// no actions, just what they did last and the box to give them work.
const GO = {
  board: () => { select(null); openBrief(); },
  daily: () => { select(null); openDaily(); },
  architecture: () => { select(null); settings.open('architecture'); },
};
function actionsFor(id = selected) {
  if (who(id)?.resident) return []; // (what they can be asked is in the conversation)
  const waiting = !isNewcomer(id) && sessionWaits().some((w) => w.holder === id);
  return sheetActions(id, { idle: idleWorker(id), waiting, present: (r) => !!who(r) }).map((a) => {
    if (a.ask) return { ask: true, label: `💬 ${t(`ui.act.${a.ask}`)}`, run: () => (LOCAL_ASKS.has(a.ask) && answerHere(a.ask)) || say(t(`ui.act.${a.ask}`)) };
    if (a.go === 'route') return { label: t(`ui.route.${a.key}`, { name: who(a.to).cfg.name }), color: who(a.to).cfg.shirt, run: () => select(a.to) };
    return { label: t(`ui.act.${a.go}`), run: GO[a.go] };
  });
}

/** A subagent's own task (what it was sent to do), or ''. */
const ownTask = (p) => (p?.subId ? String(sessions.get(p.session)?.subagents?.find((x) => x.id === p.subId)?.desc || '').trim() : '');
/** What someone is working on, in a few words (goal.js), or '' when nobody said: never the file they have open. */
function goalNow(p) {
  if (!busyNow(p)) return '';
  return ownTask(p) || goalLine(sessions.get(sessionOfActor(p)));
}

/** What someone's work is for (why.js): its epic or what you asked for, in a few words; '' when they are free or nobody said. */
function whyNow(p) {
  const id = p.expert || p.id, mine = requests.of(id)[0];
  if (!mine && !busyNow(p)) return '';
  return whyOf({ work: mine, works: requests.list(), session: sessions.get(sessionOfActor(p)), directives, loops })?.text || '';
}
/** The same on a card, next to `now` (what they are on): '' when that already says it. */
function whyLine(p, now = '') {
  const why = whyNow(p);
  return why && !now.toLowerCase().includes(why.replace(/…$/, '').toLowerCase()) ? t('cast.forWhat', { what: lower(why) }) : '';
}
/** … over their heads, for whatever draws the office. */
function tellWhy() {
  game.setWhy(Object.fromEntries([...Object.values(game.agents), ...game.sim.ghosts].map((p) => [p.id, whyNow(p)]).filter(([, text]) => text)));
}
setInterval(tellWhy, 700);
/** … and who is thinking about what you told them, or waits for you, wherever you did. */
setInterval(() => {
  const withYou = (p) => conversation.mood(p.resident ? { id: p.expert, via: 'work' } : { id: p.id, via: 'talk' });
  game.setChat(Object.fromEntries([...Object.values(game.agents), ...game.sim.ghosts].map((p) => [p.id, withYou(p)]).filter(([, mood]) => mood)));
}, 300);

/** A sheet question the office knows the answer to (answers.js): answered here, without an agent's tokens. */
function answerHere(key, question = t(`ui.act.${key}`), id = selected) {
  const p = who(id);
  if (!p || !id) return false;
  const people = [...Object.values(game.agents), ...game.sim.ghosts.filter((g) => !g.gone)].map((x) => ({ name: x.cfg?.name || x.role, state: x.state, text: x.text, busy: busyNow(x), goal: goalNow(x) }));
  // the session they are working in now (its title is the requirement their answer names), or the latest one
  const session = sessions.get(sessionOfActor(p)) || (p.session && sessions.get(p.session)) || currentSession();
  const text = localAnswer(key, { person: { name: p.cfg.name, state: p.state, text: p.text, busy: busyNow(p), goal: ownTask(p) }, lines: story.recent(p.ghost ? { subId: p.subId } : { role: id }, 2), session, people, prompts: asking.length });
  if (!text) return false;
  talk(id, { who: 'you', text: question });
  talk(id, { who: 'them', text, by: id });
  return true;
}

let talkIdle = false; // they are not working: nothing to ask them, but work to give (it changes when they start)
function renderActions() {
  const box = $('sheet-actions');
  talkIdle = idleWorker();
  box.replaceChildren();
  if (!who()) return;
  // what they bring you from an agent that waits for you comes first, and instead of their usual
  // suggestions: a team question or a daily has nothing to do with it
  const waits = isNewcomer() ? [] : sessionWaits().filter((w) => w.holder === selected);
  for (const w of waits) {
    const card = el('div', 'sheet-wait');
    card.append(el('b', '', t('ui.wait.title', { agent: w.agent })), el('q', '', w.what || t('ui.wait.nothing')), el('p', '', t('ui.wait.how', { agent: w.agent, where: w.project ? t('ui.wait.where', { project: w.project }) : '' })));
    box.append(card);
  }
  // free: what they could do, ready to be given (and the box below, to write it yourself)
  if (talkIdle && !waits.length) box.append(ideas.forPerson(selected, who().cfg.name));
  for (const a of actionsFor()) {
    const b = el('button', `act${a.ask ? ' ask' : ''}`, a.label);
    b.type = 'button';
    if (a.color) b.style.borderLeftColor = a.color;
    b.onclick = a.run;
    box.append(b);
  }
}

function renderTalk() {
  const ol = $('sheet-talk');
  const list = talks.get(selected) || [];
  ol.innerHTML = '';
  ol.hidden = !list.length; // no conversation yet: no empty box
  for (const x of list.slice(-12)) {
    const by = x.who === 'you' ? null : who(x.by || selected)?.cfg;
    const li = el('li', `${x.who}${x.status ? ` ${x.status}` : ''}`);
    const name = el('b', '', x.who === 'you' ? (x.from && x.from !== t('events.you') ? x.from : t('ui.you')) : by?.name || '');
    if (by) name.style.color = by.shirt;
    li.append(name, el('span', '', x.status === 'asking' ? t('ui.btwThinking') : x.text));
    ol.append(li);
    if (x.guide) ol.append(routes());
    if (x.pick) {
      const row = el('div', 'routes');
      for (const p of x.pick) {
        const b = el('button', 'route', p.label);
        b.type = 'button';
        b.onclick = () => { x.pick = null; renderTalk(); p.run(); };
        row.append(b);
      }
      const li = el('li', 'talk-guide');
      li.append(row);
      ol.append(li);
    }
  }
  ol.scrollTop = ol.scrollHeight;
}
const micOfCard = micButton({ voice, box: $('say-text'), send: () => sayIt(true), fail: (text) => (face.who ? face.fail(text) : text && alertTask(text)) });
if (micOfCard) $('say-go').before(micOfCard);
$('sheet-say').onsubmit = (e) => { e.preventDefault(); sayIt(); };
function sayIt(aloud = false) {
  const text = $('say-text').value;
  $('say-text').value = '';
  fitSay();
  if (!face.who) { say(text); return; }
  const to = face.who;
  // (what could not be sent is not lost: it goes back to the box)
  if (text.trim()) face.write(text.trim(), aloud).then((went) => { if (!went && face.who === to && !$('say-text').value) { $('say-text').value = text; fitSay(); } });
}

// ---------------------------------------------------------------- the work (📋): the session, its task and its flow

function currentSession() {
  if (focus && sessions.has(focus)) return sessions.get(focus);
  return [...sessions.values()].sort((a, b) => b.lastAt - a.lastAt)[0] || null;
}

function renderSessions() {
  const sel = $('session');
  const list = [...sessions.values()].sort((a, b) => b.lastAt - a.lastAt);
  sel.innerHTML = '';
  sel.append(new Option(t('ui.latest'), ''));
  for (const s of list) sel.append(new Option([projectOf(s.id), AGENT_NAME[s.source] || s.source, s.id.slice(0, 8)].filter(Boolean).join(' · '), s.id));
  sel.value = focus || '';

  const s = currentSession();
  game.setBoard(s);
  boardView.refresh();
  $('task-title').textContent = s?.title ? `${s.title}${s.level ? `  · ${t('flow.chip', { level: t(`flow.level.${s.level}`) })}` : ''}` : (s ? t('ui.noTaskYet') : t('ui.waitingAgent'));
  const todos = s?.todos || [];
  const done = todos.filter((x) => x.status === 'completed').length;
  $('progress-bar').style.width = todos.length ? `${(100 * done) / todos.length}%` : s?.status === 'done' ? '100%' : '0';
  $('st-tools').textContent = s?.tools ?? 0;
  $('st-errors').textContent = s?.errors ?? 0;
  $('st-subs').textContent = s?.subagents?.filter((x) => x.open).length ?? 0;
  $('st-status').textContent = s ? t(`sessionStatus.${s.status}`) : '—';
  renderFlow(s);
}

// Role flow declared by the agent: Tomás · Architecture → Andrés · RED → Diego · Implement → …
function renderFlow(s) {
  const ol = $('flow');
  const flow = s?.flow || [];
  ol.hidden = !flow.length;
  ol.innerHTML = '';
  flow.slice(-12).forEach((step, i, arr) => {
    const cfg = personOf(step.role);
    const ph = phaseInfo(step.phase);
    const li = el('li', i === arr.length - 1 && s.turn ? 'now' : '', `${cfg?.name || step.role} · ${ph.label}`);
    li.style.setProperty('--c', cfg?.shirt || '#888');
    li.title = step.text || '';
    ol.append(li);
  });
  ol.scrollLeft = ol.scrollWidth;
}

function moodOf(a) {
  if (a.hidden) return t('ui.mood.away');
  if (a.dream) return t('ui.mood.dream', { dream: DREAMS[a.dream.kind].label, emoji: DREAMS[a.dream.kind].emoji });
  if (a.lunch) return t('ui.mood.lunch', { food: a.food || '🍽️' });
  if (a.state === 'alarm') return t('ui.mood.fire');
  if (a.scene && a.scene.kind !== 'consult') return t('ui.mood.talking');
  if (a.stress?.n >= 3) return t('ui.mood.stressed', { n: a.stress.n, g: a.cfg.sex });
  if (a.tired && game.sim.fatigue) return t('ui.mood.tired', { pct: Math.round(game.sim.fatigue.left * 100), g: a.cfg.sex });
  return t(`state.${a.state}`, { g: a.cfg.sex });
}

/** The context left of a session (0–1), or null when its agent does not report it. */
const ctxLeft = (session) => { const c = session && sessions.get(session)?.context; return c?.max > 0 && !c.compacted ? Math.max(0, Math.min(1, 1 - c.used / c.max)) : null; };
/** A person's session now: the turn they are on, their badge's, or their own (a newcomer's). */
const sessionOfActor = (a) => a?.session || a?.openTurn?.session || a?.tag?.session || a?.restored || null;
/** "with Claude · ▮▮▮▯ 62%": which agent a session is and how much context it has left. */
function agentLine(session, harness = null) {
  const box = el('span', 'r-agent');
  const s = session && sessions.get(session);
  // no session now: the agent they work with (a persona's), or none
  if (!s) { box.textContent = harness ? t('ui.roster.agent', { agent: AGENT_NAME[harness] || harness }) : t('ui.roster.noAgent'); return box; }
  box.append(t('ui.roster.agent', { agent: AGENT_NAME[s.source] || s.source || '?' }));
  const left = ctxLeft(session);
  if (left !== null) {
    const pct = Math.round(left * 100);
    const meter = el('span', `ctx-mini${pct <= 25 ? ' low' : pct <= 50 ? ' mid' : ''}`);
    meter.title = t('ui.roster.ctx', { pct });
    const fill = el('i'); fill.style.width = `${pct}%`;
    meter.append(fill);
    box.append(' ', meter, ` ${pct}%`);
  }
  return box;
}

/** Which agent someone works with, and how much context it has left; nothing when there is none to tell of. */
const agentOf = (session, harness = null) => ((session && sessions.has(session)) || harness ? agentLine(session, harness) : null);
/**
 * Everyone you can write to, for the contacts (contacts-ui.js): the team, whoever came up now (newcomers, a second
 * agent's character, specialists), the departments' personas, the characters that work for you and the experts.
 * How each one is written to is decided here; the conversation is the same for all of them.
 */
function everyone() {
  const here = office?.id || 'main', all = [];
  const lastSaid = (id) => { const x = talks.get(id)?.at(-1); return x ? { text: x.status === 'asking' ? t('ui.btwThinking') : x.text, ts: x.ts } : null; };
  // what you asked someone and is not over (their question first) is what they are on, wherever its agent is
  const askedOf = (id) => { const list = requests.of(id), w = list.find((x) => x.status === 'asking') || list[0]; return w ? { waits: w.status === 'asking', busy: w.status === 'working', last: { text: w.question?.text || w.progress || w.title, ts: w.updatedAt } } : {}; };
  const waits = sessionWaits();
  // the last thing they did, as they tell it (what the log told of them or, before any, what the game saw)
  const didOf = (id, a) => () => {
    const [line, ...older] = story.recent(a.ghost ? { subId: a.subId } : { role: id }, 4), seen = a.history.slice(0, 4).map((x) => x.text);
    if (line) return { ts: line.ts, kind: 'worked', text: sentence(line.verbs, 'did'), more: [...line.details.slice(-5), ...older.map((x) => sentence(x.verbs, 'did'))].filter(Boolean) };
    return seen.length ? { ts: a.history[0].ts, kind: 'seen', text: seen[0], more: seen.slice(1) } : null;
  };
  const inPerson = (id, a) => {
    const notes = waits.filter((w) => w.holder === id).map((w) => ({ ts: w.since, title: t('ui.wait.title', { agent: w.agent }), items: [{ text: w.what || t('ui.wait.nothing') }], acts: [] }));
    // what an agent asks on its screen is told and answered here, one at a time (`now`: before anything else)
    if (id === 'manager' && asking.length) notes.unshift(promptNote(asking[0]));
    all.push({
      id, look: a.cfg, name: a.cfg.name, title: (a.ghost && personOf(a.role)?.title) || a.cfg.title || '', now: busyNow(a) ? goalNow(a) || a.text || moodOf(a) : '', why: busyNow(a) ? whyLine(a, goalNow(a)) : '', busy: busyNow(a), waits: notes.length > 0, notes, last: lastSaid(id),
      did: didOf(id, a), via: 'talk', can: true, agent: () => agentOf(sessionOfActor(a)), about: { label: t('contacts.see'), run: () => { contacts.close(); select(id, { card: true }); } },
    });
  };
  for (const id of Object.keys(TEAM)) inPerson(id, game.agents[id]);
  for (const g of game.sim?.ghosts || []) if (!g.leaving && !g.gone && !g.resident) inPerson(g.id, g);
  const workerOf = (p) => plugins.list.find((x) => x.id === plugins.pluginOf(p.id))?.personas?.find((x) => x.id === p.id)?.worker;
  for (const p of plugins.personasFor(here)) {
    const g = game.sim?.resident(p.id), harness = targets.find((x) => x.id === workerOf(p))?.harness || null;
    all.push({ id: p.id, look: g?.cfg || p.look || {}, name: p.look?.name || p.title, title: p.title || p.look?.title || '', now: g?.text || '', why: g ? whyLine(g, g.text || '') : '', busy: !!sessionOfActor(g), ...askedOf(p.id), did: g ? didOf(p.id, g) : null, via: 'work', can: true, agent: () => agentOf(sessionOfActor(g), harness), about: { label: t('contacts.open'), run: () => { contacts.close(); plugins.open(plugins.pluginOf(p.id), { office: here, persona: plugins.slugOf(p.id) }); } } });
  }
  for (const c of crewUi.people(here)) { const mine = askedOf(c.id); all.push({ ...c, look: game.sim?.resident(c.id)?.cfg || c.look, ...mine, waits: c.waits || !!mine.waits, last: mine.last || c.last, via: 'work', about: { label: t('contacts.see'), run: () => { contacts.close(); crewUi.open(crewOf(c.id)); } } }); }
  // whoever another office lends you: the same conversation, with their work done there
  for (const c of peersUi.people()) all.push({ ...c, look: faceOf(c.id), ...askedOf(c.id), via: 'work', about: { label: t('contacts.see'), run: () => { contacts.close(); peersUi.open(); } } });
  for (const x of experts) {
    const look = expertPerson(x) || { name: x.skill, title: '' }, id = `expert:${x.id}`;
    all.push({ id, look, name: look.name, title: look.title || x.topic || x.skill, now: '', busy: false, waits: false, last: lastSaid(id), via: 'talk', can: true, about: { label: t('contacts.open'), run: () => { contacts.close(); phone.open(x.id); } } });
  }
  return all;
}
/** An expert is called: a project's agent that knows their skill takes it (POST /v1/experts/<id>/run). */
async function callExpert(id, text) {
  talk(id, { who: 'you', text });
  const x = experts.find((e) => `expert:${e.id}` === id), line = talk(id, { who: 'them', text: '', status: 'asking' });
  const out = await phone.call(x, text);
  Object.assign(line, { status: out.ok ? undefined : 'failed', text: out.text });
  contacts.refresh();
}
/** What you asked someone of the team before this page opened: the office keeps it. */
async function pastTalk(id) {
  const out = await fetch(`/v1/asks?office=${encodeURIComponent(office?.id || 'main')}&limit=200`).then((r) => r.json()).catch(() => null);
  const list = talks.get(id) || [], next = withPast(list, out?.asks, id, (error) => t('ui.btwFailed', { error }));
  if (next !== list) { talks.set(id, next); for (const x of next) if (x.ask && x.ask !== 'pending') asked.set(x.ask, id); if (selected === id) renderTalk(); }
  return '';
}
// what was said with each one: the same conversation in the contacts and in front of them
const conversation = createConversation({
  find: (id) => everyone().find((p) => p.id === id) || null, requests, office: () => office?.id || 'main',
  lines: (id) => talks.get(id) || [], past: pastTalk, say: (id, text, after) => (id.startsWith('expert:') ? callExpert(id, text) : say(text, id, after)), voice,
  mark: (id, body) => fetch(`/v1/asks/${encodeURIComponent(id)}/react`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) })),
  open: (id) => contacts.open(id),
  ways: () => [
    { label: t('ui.route.now', { name: who('manager').cfg.name }), run: () => { contacts.close(); select('manager'); } },
    { label: t('ui.route.board'), run: () => { contacts.close(); select(null); openBrief(); } },
  ],
});
/** Someone of the game as the contacts know them: whoever works here every day has their own id there. */
const contactOf = (id) => { const p = who(id); return p?.resident ? p.expert : id; };
const face = createFace({
  sheet: $('sheet'), talk: conversation, find: (id) => everyone().find((p) => p.id === id) || null,
  voice, card: (p) => { if (who(p.id)) select(p.id, { card: true }); else { select(null); p.about.run(); } },
  leave: () => select(null),
  aloud(id, text) { const p = who(id) || game.sim.resident(id); if (p && !(p.bubble?.until > performance.now())) p.say(text.length > 90 ? `${text.slice(0, 89).trimEnd()}…` : text, 3500); },
});
// everyone, as the chats of a phone (💬 in the dock, `w`)
const contacts = createContacts({
  people: everyone, talk: conversation, voice,
  more: () => [
    { icon: '+', label: t('contacts.make'), hint: t('contacts.makeHint'), run: () => { contacts.close(); crewUi.talk(); } },
    ...(crewUi.drafts.length ? [{ icon: '🛠', label: t('contacts.drafts'), hint: t('contacts.draftsHint', { n: crewUi.drafts.length }), run: () => { contacts.close(); crewUi.open(crewUi.drafts[0].id); } }] : []),
    ...(crewUi.list.some((c) => c.status === 'candidate') ? [{ icon: '👋', label: t('contacts.free'), hint: t('contacts.freeHint', { n: crewUi.list.filter((c) => c.status === 'candidate').length }), run: () => { contacts.close(); crewUi.open(); } }] : []),
  ],
});
$('open-contacts').onclick = () => contacts.open();

// ---------------------------------------------------------------- what to do, everything else and the first time

const drawFace = (canvas, role, P = 4) => drawSprite(canvas, who(role)?.cfg || personOf(role) || personOf('manager'), { P, bg: '#c9b48a', id: role });
// the agents of this computer that the office cannot see yet (connect-ui.js)
const connectUi = createConnect({ note: $('setup-note'), look: () => fetch('/v1/health').then((r) => r.json()).then((h) => h.unconnected) });
// the recommended tasks: 💡 and on the card of whoever is free (ideas-ui.js)
const ideas = createIdeas({
  office: () => office?.id || 'main', board: () => matchMedia(PHONE).matches,
  person: (role) => who(role)?.cfg || personOf(role) || null, face: (canvas, role) => drawFace(canvas, role, 3),
  addProject: () => settings.open('repos'),
  onGiven(role, said) {
    if (welcome.on) { welcome.given(role); return; }
    if (who(role)) { select(role); talk(role, { who: 'them', text: said, by: role }); }
  },
});
$('open-ideas').onclick = () => ideas.open();
// everything that has no button of its own in sight, explained (more-ui.js)
const more = createMore({ away: () => isAway(), actions: () => gui.state().actions, run: (id) => gui.run(id), shown: [...ACTIONS.filter((a) => a.place).map((a) => a.id), 'settings'] });
$('open-more').onclick = () => more.open();

const cardOpened = new Set(); // who wants to know that someone's card opened
/** Where something of the office is on the page: someone, the whole team or a part of the interface; null if it cannot be pointed at. */
function rectOf({ person: id, team, talking, el: selector }) {
  if (selector) { const e = document.querySelector(selector); return e && !e.hidden && e.getClientRects().length ? e.getBoundingClientRect() : null; }
  const c = $('office').getBoundingClientRect();
  const boxes = (team ? [...Object.values(game.agents), ...game.sim.ghosts.filter((g) => g.resident && !g.gone)] : [who(id)]).filter(Boolean).map((p) => {
    const feet = game.project(p.x, p.y, 0), head = game.project(p.x, p.y, PERSON.height);
    if (!feet || !head) return null;
    const h = Math.abs(feet.y - head.y) * c.height, x = c.left + feet.x * c.width;
    const w = talking ? 1.6 : 0.75; // (what they say goes over their head)
    return { left: x - h * w, right: x + h * w, top: c.top + Math.min(feet.y, head.y) * c.height - h * (talking ? 0.8 : 0.12), bottom: c.top + Math.max(feet.y, head.y) * c.height + h * 0.35 }; // (their desk and its name, too)
  }).filter(Boolean);
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map((b) => b.left)), right = Math.max(...boxes.map((b) => b.right)), top = Math.min(...boxes.map((b) => b.top)), bottom = Math.max(...boxes.map((b) => b.bottom));
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}
const welcome = createWelcome({
  root: $('screen'), rectOf, ideas, connect: connectUi, face: (canvas, role) => drawFace(canvas, role),
  manager: () => TEAM.manager,
  free: () => { const p = ['frontend', 'backend', 'qa'].map((role) => ({ role, p: who(role) })).find((x) => x.p && !busyNow(x.p)); return p ? { role: p.role, name: p.p.cfg.name } : null; },
  show: (role) => { const p = who(role); if (p) pan.show(game.project(p.x, p.y, 24)); },
  open: (role) => { toggleFeed(false); select(role, { card: true }); },
  opened: (fn) => { cardOpened.add(fn); return () => cardOpened.delete(fn); },
  play: (ev) => game.handle(ev),
  say(role, text, { quiet = false } = {}) { const p = who(role); if (!quiet) p?.say?.(text, 4000); sysLine(`${p?.cfg.name || ''}: ${text}`); },
});
let greeted = false;
/** The first time on this device: the welcome, once the office is drawn and if nobody waits for an answer. */
function greet() {
  if (greeted) return;
  greeted = true;
  setTimeout(() => { if (!settings.isOpen() && $('attention').hidden) welcome.first(); }, 1500);
}
onLanguage(() => { connectUi.refresh(); ideas.stale(); });

// ---------------------------------------------------------------- the selected character's sheet

let portraitOf = null;
/** Who is selected: one of the team, or a newcomer (a subagent: 'new:<id>'). */
const who = (id = selected) => (id ? game.person(id) : null);
const isNewcomer = (id = selected) => !!who(id)?.ghost;

/** You go to someone (null: to nobody): you talk to them, face to face (face-ui.js), or, with `card`, you read who they are. */
function select(id, { card = false } = {}) {
  if (id && !who(id)) id = null;
  const changed = id !== selected || card === !!face.who;
  selected = id;
  game.select(id);
  renderSheet(true);
  renderActions();
  renderTalk();
  // (a newcomer is here for one task: there is nobody to arrange a screen for)
  if (id) screens.dress($('sheet'), isNewcomer() ? null : id);
  if (changed) face.open(id && !card ? contactOf(id) : null);
  if (id && changed) {
    const p = who(id);
    $('say-text').placeholder = !card ? t('contacts.tell', { name: p.cfg.name }) : t(`ui.${{ manager: 'talkManagerPh' }[id] || 'talkPh'}`, { name: p.cfg.name });
    $('say-text').value = '';
    fitSay();
    // (with a finger, the keyboard comes when you touch where you write)
    if (face.who && matchMedia('(hover: hover)').matches) $('say-text').focus({ preventScroll: true });
  }
  if (id && changed) for (const fn of [...cardOpened]) fn(id);
  // on a phone, their card covers part of the office: they stay in sight
  if (changed) requestAnimationFrame(() => { const p = who(); pan.show(p ? game.project(p.x, p.y, 24) : null); });
}

/** Their card: who they are, what they are doing right now and, in a corner, what they did lately. */
function renderSheet(full) {
  const box = $('sheet');
  const a = who();
  if (!a) { box.hidden = true; if (selected) select(null); return; }
  const cfg = a.cfg;
  box.hidden = false;
  const look = `${selected}:${cfg.shirt}${cfg.hair}${cfg.skin}${cfg.pants}${cfg.long}${cfg.beard}${cfg.glasses}${cfg.sex}${game.theme}`;
  if (full || portraitOf !== look) {
    portraitOf = look;
    drawSprite($('sheet-portrait'), cfg, { P: 4, bg: a.ghost ? '#c7d6e6' : '#c9b48a', id: a.expert || a.role || a.id });
    $('sheet-name').textContent = `${cfg.icon && !a.resident ? `${cfg.icon} ` : ''}${cfg.name}`;
    $('sheet-name').style.color = cfg.shirt;
    const role = a.ghost && !a.resident ? t(a.specialist ? 'ui.visitorOf' : 'ui.newcomerOf', { role: (a.expert && cfg.title) || personOf(a.role)?.title || a.role, project: a.project || '' }).replace(/ · $/, '') : cfg.title;
    $('sheet-role').textContent = `${role}${a.badges.size ? ` · ${t('ui.subagents', { n: a.badges.size })}` : ''}`;
  }
  renderSheetSkill(a);
  // what they are working on; the tool they use right now is below, in what they did lately
  const on = ['working', 'thinking', 'red'].includes(a.state) ? goalNow(a) || a.text : '';
  $('sheet-mood').textContent = `${moodOf(a)}${on ? `: ${on}` : ''}`;
  $('sheet-mood').title = a.text || '';
  $('sheet-why').textContent = whyLine(a, on);
  narrateSheet(a);
  renderLately(a, full);
}
/** An expert who is visiting: the instructions of their skill, on their card (the block is rebuilt only for another expert). */
let sheetSkillId = '';
function renderSheetSkill(a) {
  const box = $('sheet-skill');
  const skill = (a.expert && a.cfg.skill) || '';
  box.hidden = !skill;
  if (skill === sheetSkillId) return;
  sheetSkillId = skill;
  box.replaceChildren(...(skill ? [skillButton(skill, 'act')] : []));
}
/** What they did lately, newest first: the log's story lines of them (or, before any, what the game saw). */
let latelyKey = '';
function renderLately(a, full) {
  const told = story.recent(a.ghost ? { subId: a.subId } : { role: selected }, 4);
  const items = told.length ? told.map((l) => ({ ts: l.ts, text: l.text, title: l.details.join('\n') })) : a.history.slice(0, 4).map((h) => ({ ts: h.ts, text: h.text }));
  const key = `${selected}|${items.map((x) => `${x.ts}${x.text}`).join('|')}`;
  if (!full && key === latelyKey) return;
  latelyKey = key;
  const ul = $('sheet-history');
  ul.replaceChildren();
  if (!items.length) ul.append(el('li', 'none', t('ui.nothingYet')));
  for (const x of items) {
    const li = el('li', '');
    li.append(el('time', '', hhmm(x.ts)), document.createTextNode(x.text));
    if (x.title) li.title = x.title;
    ul.append(li);
  }
}
/** What they did lately, in one sentence (server/narrator.js): asked again only when they did something new. */
let didFor = '';
function narrateSheet(a) {
  if (face.who) return; // (it is not in sight: a model is not asked for nothing)
  const key = `${office?.id || 'main'}:${selected}:${a.history[0]?.ts || 0}`;
  if (key === didFor) return;
  didFor = key;
  const p = $('sheet-did');
  if (!a.history.length) { p.hidden = true; return; }
  const q = new URLSearchParams({ role: a.ghost ? a.role : selected, name: a.cfg.name, title: a.cfg.title || '', ...(a.subId ? { sub: a.subId } : {}) });
  fetch(`/v1/offices/${encodeURIComponent(office?.id || 'main')}/narrate?${q}`).then((r) => r.json()).then((r) => {
    if (didFor !== key) return;
    // the rules only list what they did, and «What they did lately» already tells it: only a model's sentence shows
    p.hidden = !r?.text || r.source !== 'model';
    p.textContent = r?.text ? `📝 ${r.text}` : '';
    p.title = r?.source === 'model' ? t('ui.didModel') : t('ui.didRules');
  }).catch(() => { p.hidden = true; });
}
setInterval(() => {
  renderSheet();
  contacts.refresh();
  if (selected && idleWorker() !== talkIdle) renderActions();
}, 500);
$('sheet-close').onclick = () => select(null);
$('poke').onclick = () => {
  if (!selected) return;
  // a newcomer is only in this office's game: they answer here
  if (isNewcomer()) { const g = who(); g.jumpUntil = performance.now() + 700; g.say(t('sim.poke', { from: t('events.you') }), 2500); return; }
  send({ type: 'poke', role: selected });
};
// Enter sends; Shift+Enter, a new line. The box grows with what you write.
function fitSay() {
  const box = $('say-text');
  box.style.height = 'auto';
  box.style.height = `${Math.min(box.scrollHeight, 180)}px`;
}
$('say-text').oninput = fitSay;
$('say-text').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('sheet-say').requestSubmit(); }
};

// ---------------------------------------------------------------- the desk's card (hovering someone)

/** What someone is on now and what you can do with them: a small card next to the pointer. */
function deskTip(id, at) {
  const tip = $('desk-tip');
  const a = id ? who(id) : null;
  if (!a || !at || $('settings') && !$('settings').hidden) { tip.hidden = true; return; }
  const cfg = a.cfg;
  const busy = ['working', 'thinking', 'red', 'blocked', 'waiting'].includes(a.state);
  const now = busy ? `${moodOf(a)}${a.text ? `: ${a.text}` : ''}` : a.tag?.text ? `${moodOf(a)} · ${a.tag.text}` : moodOf(a);
  // someone who works here every day (a department's persona) is not a visitor
  const role = a.ghost && !a.resident ? t(a.specialist ? 'ui.visitorOf' : 'ui.newcomerOf', { role: (a.expert && cfg.title) || personOf(a.role)?.title || a.role, project: a.project || '' }).replace(/ · $/, '') : cfg.title;
  const acts = id === 'manager' && asking.length ? [t('ui.tip.answer')] : [];
  acts.push(t('ui.tip.card'), t('ui.tip.talk', { name: cfg.name }), t('ui.tip.poke'));
  if (a.badges?.size) acts.push(t('ui.subagents', { n: a.badges.size }));
  // a plugin's persona: what her plugin adds (the community manager: his networks)
  const extra = a.expert ? plugins.tip(a.expert) : [];
  // the agent doing their work now, and how much context it has left
  const doing = sessionOfActor(a) && sessions.get(sessionOfActor(a)) ? agentLine(sessionOfActor(a)) : null;
  tip.replaceChildren(...[
    el('b', '', `${cfg.icon ? `${cfg.icon} ` : ''}${cfg.name}`), el('span', 'tip-role', ` · ${role}`),
    el('div', `tip-now${busy ? ' busy' : ''}`, `${busy ? '●' : '○'} ${now}`),
    whyLine(a, now) ? el('div', 'tip-why', whyLine(a, now)) : null,
    doing,
    extra.length ? (() => { const ul = el('ul', 'tip-plugin'); ul.append(...extra.map((x) => el('li', '', x))); return ul; })() : null,
    (() => { const ul = el('ul', 'tip-acts'); ul.append(...acts.map((x) => el('li', '', x))); return ul; })()].filter(Boolean));
  tip.style.color = '';
  tip.style.setProperty('--c', cfg.shirt);
  tip.hidden = false;
  // next to the pointer, inside the screen
  const box = $('screen').getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  const x = Math.min(at.x - box.left + 16, box.width - w - 8), y = at.y - box.top + 18 + h > box.height ? at.y - box.top - h - 12 : at.y - box.top + 18;
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
}

// ---------------------------------------------------------------- tasks for the agents

function onTasks(snap) {
  tasks = snap;
  $('agents-count').textContent = tasks.agents.length ? t('ui.connected', { n: tasks.agents.length }) : '';
  renderTasks();
  renderModelsHud();
  renderAttention();
  renderWarnings();
}

/** Why an agent (claude-code, pi…) cannot take work as it is, or '' (server/health.js). */
function warningFor(harness) { return tasks?.warnings?.find((x) => x.agent === harness)?.text || ''; }
/** The same for whatever you write to this office: only when none of its agents can take it. */
function officeWarning() {
  const mine = [...new Set(targets.filter((x) => x.registered && (x.office || 'main') === (office?.id || 'main')).map((x) => x.harness))];
  if (tasks?.warnings?.some((x) => x.open)) return ''; // a session of it is open: it takes what you send
  return mine.length && mine.every(warningFor) ? warningFor(mine[0]) : '';
}
function renderWarnings() {
  const text = officeWarning();
  // in the box where you write (it stays in sight on a phone), and before the brief's own messages
  for (const at of [$('say-text'), $('b-problem')]) {
    let p = at.parentElement.querySelector(':scope > .agent-warning');
    if (!text) { p?.remove(); continue; }
    if (!p) { p = el('p', 'agent-warning'); at.before(p); }
    p.textContent = `⚠ ${text}`;
  }
}

function renderTasks() {
  const ul = $('tasks');
  ul.innerHTML = '';
  for (const task of tasks.tasks.slice(-6).reverse()) {
    const [icon] = TASK_STATUS[task.status] || ['·'];
    const li = document.createElement('li');
    li.append(el('span', `st-${task.status}`, icon), el('span', '', `${AGENT_NAME[task.agent] || task.agent}${task.mode === 'launch' ? t('ui.isNew') : ''}: ${task.text}`));
    if (['running', 'queued', 'sent'].includes(task.status)) {
      const b = el('button', '', '✕');
      b.title = t('ui.cancel');
      b.onclick = () => send({ type: 'task_cancel', id: task.id });
      li.append(b);
    } else {
      li.append(el('span', `st-${task.status}`, t(`taskStatus.${task.status}`)));
      if (task.status === 'failed') {
        const b = el('button', '', '↻');
        b.title = t('ui.resumeTask');
        b.setAttribute('aria-label', b.title);
        b.onclick = async () => {
          b.disabled = true;
          const out = await fetch(`/v1/tasks/${encodeURIComponent(task.id)}/resume`, { method: 'POST' }).then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));
          if (!out.ok) { b.disabled = false; alertTask(out.error); }
        };
        li.append(b);
      }
    }
    const sub = task.status === 'running' && task.output?.length ? task.output.at(-1) : ['failed', 'queued'].includes(task.status) || task.pane ? task.detail : '';
    if (sub) li.append(el('span', 'sub', sub));
    ul.append(li);
  }
}

// This office's herdr panes: the activities the agent opened, and who is in charge.
function renderPanes() {
  let ul = $('panes');
  if (!ul) { ul = el('ul', 'tasks'); ul.id = 'panes'; $('tasks').after(ul); }
  ul.innerHTML = '';
  for (const p of (herdr?.panes || []).filter((x) => !x.main && (x.office || 'main') === (office?.id || 'main')).slice(-6)) {
    const li = document.createElement('li');
    const who = personOf(p.role);
    const tag = el('span', '', `🪟 ${p.pane}`);
    tag.style.color = who?.shirt || '';
    li.append(tag, el('span', '', ` ${who?.name || p.role} · ${p.title}`), el('span', 'st-running', p.status || ''));
    ul.append(li);
  }
}

function alertTask(error) {
  if ($('brief').open) { $('b-problem').textContent = t('brief.failed', { error }); return; }
  sysLine(`✖ ${t('brief.failed', { error })}`, 'echo');
  toggleFeed(true);
}

// ---------------------------------------------------------------- pipelines en curso

const STAGE_ICON = { pending: '◷', running: '▶', done: '✔', failed: '✖', skipped: '⊘', cancelled: '⊘' };

function onRuns(list) {
  runs = list || [];
  renderModelsHud();
  const ul = $('runs');
  ul.innerHTML = '';
  for (const r of runs.slice(-3).reverse()) {
    const li = document.createElement('li');
    const head = el('div', 'r-head');
    head.append(el('span', 'r-name', `${r.pipeline.name} · ${r.project.name}`));
    if (r.status === 'running') {
      const b = el('button', '', t('ui.cancelRun'));
      b.onclick = () => send({ type: 'pipeline_cancel', id: r.id });
      head.append(b);
    } else head.append(el('span', `st-${r.status === 'done' ? 'done' : 'failed'}`, t(`runStatus.${r.status}`)));
    li.append(head, el('div', 'sub', t('ui.runBy', { agent: AGENT_NAME[r.agent] || r.agent, task: r.task })));
    const stages = el('div', 'r-stages');
    for (const st of r.stages) {
      const chip = el('span', `r-stage ${st.status}`, `${STAGE_ICON[st.status] || '·'} ${personOf(st.role)?.name || st.role} · ${phaseInfo(st.phase).label}${st.attempts > 1 ? ` ×${st.attempts}` : ''}`);
      chip.style.setProperty('--c', personOf(st.role)?.shirt || '#888');
      chip.title = [st.name, st.agent, st.model, st.detail].filter(Boolean).join(' · ');
      stages.append(chip);
    }
    li.append(stages);
    if (r.detail && r.status !== 'running') li.append(el('div', 'r-detail', r.detail));
    ul.append(li);
  }
}

// ---------------------------------------------------------------- "New brief" dialog

function onTargets(list) {
  targets = list || [];
  renderWarnings();
  settings.refresh?.();
}

/** «New brief»: what you need, for the department you are in; the manager decides where it goes (server: 'brief'). */
// who runs the brief: each project's own agent, or the one you pick (with its model); asked again on every open
let briefWho = () => ({ agent: '', model: '' });
function openBrief() {
  const dlg = $('brief');
  if (!dlg.open) dlg.showModal();
  $('brief-title').textContent = t('brief.for', { name: office?.name || t('offices.main') });
  $('b-problem').textContent = '';
  $('b-text').focus();
  const keep = briefWho();
  fetch('/v1/launchers').then((r) => r.json()).then((out) => {
    briefWho = fillWho($('b-agent'), $('b-model'), installedOf(out), { auto: t('who.auto'), keep });
  }).catch(() => {});
}
$('b-text').oninput = () => { $('b-problem').textContent = ''; };
$('b-text').onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('brief-form').requestSubmit(); };
$('brief-close').onclick = () => $('brief').close();
$('new-brief').onclick = () => openBrief();

// ⚙ Settings: an area of its own over the game (settings-ui.js), at #settings/<section>.
const settings = createSettings({
  getTargets: () => targets, getOffices: () => offices, getOffice: () => office, getPrefs: () => prefs, getHerdr: () => herdr,
  onSection: (what) => activity.track(what),
  onView: (id) => viewOffice(id),
  // the departments a save just brought: redrawn from the answer, not from the WebSocket's message
  onOffices: (list) => onOffices(list, list.find((o) => o.id === office?.id)),
  carried, voice, away: () => isAway(), elsewhere: where,
  plugins, addons,
});
$('open-settings').onclick = () => settings.open();
$('brief-form').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('b-text').value.trim();
  if (!text) { $('b-problem').textContent = t('brief.pWrite'); return; }
  $('brief-go').disabled = true;
  const out = await fetch('/v1/briefs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, office: office?.id || 'main', from: 'Web', ...Object.fromEntries(Object.entries(briefWho()).filter(([, v]) => v)) }) })
    .then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));
  $('brief-go').disabled = false;
  // the manager answers: which repo, if he cannot tell (or why not)
  if (!out.ok) { $('b-problem').textContent = out.error || '?'; return; }
  $('b-text').value = '';
  $('brief').close();
};

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

$('session').onchange = (e) => { focus = e.target.value || null; renderSessions(); renderContext(); };
$('standup').onclick = () => { $('work').close?.(); openDaily(); };
$('demo').onclick = () => send({ type: 'command', action: 'demo' });
$('demo-pi').onclick = () => send({ type: 'command', action: 'demo-pi' });
$('reset').onclick = () => send({ type: 'command', action: 'reset' });

/** 📋 (or p): the work: the session's task, its flow, the pipelines, the tasks and the demos. */
function openWork() {
  const dlg = $('work');
  if (!dlg.open) dlg.showModal();
  renderSessions();
}
$('work-close').onclick = () => $('work').close();

// ---------------------------------------------------------------- full screen and shortcuts

const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
/** (an iPhone gives it to no page) */
const canFullscreen = () => { const root = document.documentElement; return !!(root.requestFullscreen || root.webkitRequestFullscreen); };
function toggleFullscreen() {
  const doc = document;
  if (isFullscreen()) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
  else { const root = doc.documentElement; (root.requestFullscreen || root.webkitRequestFullscreen)?.call(root); }
}
// front or top-down: it switches right away and stays in the settings (the other viewers see it too). With
// another engine, the next of its views, only on this screen
function toggleView() {
  const views = game.views;
  game.setView(views[(views.indexOf(game.view) + 1) % views.length]);
  activity.track(`view:${game.view}`);
  showView();
  if (game.view === 'flat' || game.view === 'iso') send({ type: 'prefs', prefs: { view: { mode: game.view } } });
}
const onFs = () => gui.changed();
document.addEventListener('fullscreenchange', onFs);
document.addEventListener('webkitfullscreenchange', onFs);

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  // in the settings area the game's keys rest: only Escape, back to the office
  if (settings.isOpen()) {
    if (e.key === 'Escape') { if (typing) document.activeElement.blur(); else settings.close(); }
    return;
  }
  // the engine that draws has its own keys (walking, its phone): they go before the game's
  if (!typing && game.key(e)) { e.preventDefault(); return; }
  if (e.key === 'Escape') {
    if (typing) document.activeElement.blur();
    if (selected) select(null); else if (feed.open) toggleFeed(false);
    return;
  }
  if (typing) return;
  const k = e.key.toLowerCase();
  if (k === 'a') { e.preventDefault(); toggleFeed(); }
  else if (k === 'w') { e.preventDefault(); contacts.open(); }
  else if (k === 'd') { e.preventDefault(); openDaily(); }
  else if (k === 'p') { e.preventDefault(); openWork(); }
  else if (k === 'k') { e.preventDefault(); promptUi.open(); }
  else if (k === 't') { e.preventDefault(); openBrief(); }
  else if (k === 'm') { e.preventDefault(); mapRoom.open(); }
  else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); moveFloor(e.key === 'PageUp' ? -1 : 1); }
  else if (k === 'c') { e.preventDefault(); settings.open(); }
  else if (k === 'f') { e.preventDefault(); toggleFullscreen(); }
  else if (k === 'v') { e.preventDefault(); toggleView(); }
  else if (k === 'o') { e.preventDefault(); nextOffice(); }
  else if (k === 'l') { e.preventDefault(); servicesUi.open(); }
  else if (k === 'n') { e.preventDefault(); sourcesUi.open(); }
  else if (k === 'i') { e.preventDefault(); loopsUi.open(); }
  else if (k === 'e' && e2eUi.any) { e.preventDefault(); e2eUi.open(); }
  else if (k === 'r') { if (promptsUi.open()) e.preventDefault(); }
  // who to talk to for what: your own sheet (the PO's) has the guide
  else if (e.key === '?') { e.preventDefault(); select(selected === 'manager' ? null : 'manager'); }
});

applyI18n();
// the interface's emoji as pixel icons (public/pixel-icons.js): now and whenever something in it changes
watchPixelIcons(document.body);
watchPictures();
const hello = sysLine(t('ui.welcome'));
onLanguage(() => { hello.textContent = t('ui.welcome'); });
connect();
