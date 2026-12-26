// The activity monitor: what the terminal shows inside herdr, instead of the game. At the top, how
// many agents, subagents, panes and tasks are running; in the middle, each agent (each session) with
// its task and what it is doing, and its subagents below; then the services the agents left running
// in the background (1-9 or l: their logs in a herdr pane); at the end, the log. When an agent asks
// you something on its screen (a permission, a choice), it shows up on top and `r` answers it from
// here (server/prompts.js). The game is still at hand: in the browser (o) or in this terminal (g).
//
// It works with the office in the same process (localFeed) or watching one that is already running (remoteFeed).

import { defaultLook, phaseInfo } from '../public/sim.js';
import { t, timeOf, setLanguage } from '../public/i18n.js';
import { AGENT_NAME } from '../public/targets.js';
import { fit, strWidth } from './screen.js';
import { activityLine } from './console.js';
import { roleStatus } from '../server/office.js';
import { ROLE_ICON } from '../server/subpanes.js';

const ESC = '\x1b[';
const ENTER = `${ESC}?1049h${ESC}?25l`;
const LEAVE = `${ESC}0m${ESC}?25h${ESC}?1049l`;
const LOG_MAX = 400;
const RECENT_MS = 30 * 60_000; // a finished session is still shown for half an hour
const SUB_RECENT_MS = 60_000;  // a finished subagent, for a minute
const STATUS_ICON = { active: '●', waiting: '✋', done: '✔', ended: '○' };
const TONE = { err: '#ef476f', ok: '#06d6a0', warn: '#ffd166', info: '#8ecae6', accent: '#ffd166', dim: null };

/** How long ago: 12s, 3m, 2h. */
export function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
}

const project = (cwd) => String(cwd || '').split(/[\\/]/).filter(Boolean).pop() || '';

/** The monitor's state: fed with the office's snapshot and events. */
export function createMonitor() {
  const m = {
    office: null, offices: [], sessions: new Map(), roles: {}, tasks: [], herdr: null, appearance: {},
    log: [], last: new Map(), subLast: new Map(), connection: { ok: false, key: 'conn.connecting' }, flash: null,
    services: [], // the ones left running in the background (server/services.js)
    prompts: [],  // what the agents ask you on their screens (server/prompts.js)
    answering: null, // the question being answered from here (r): its id
    directives: [],  // the executive floor's latest directives (server/directives.js)
    archive: null,   // the archive's counts (server/archive.js)
  };
  const person = (role) => ({ ...defaultLook(role), ...(m.appearance?.[role] || {}) });

  function remember(ev) {
    if (!ev?.session || ev.session === 'office') return;
    const doing = ['tool_start', 'tool_end', 'phase', 'thinking', 'waiting', 'error', 'task', 'subagent_start', 'subagent_end', 'done', 'turn_end'].includes(ev.kind);
    if (!doing) return;
    const what = { kind: ev.kind, role: ev.role, text: ev.kind === 'thinking' ? t('follow.thinking') : ev.text, phase: ev.phase, ok: ev.ok, ts: ev.ts || Date.now() };
    if (ev.subId && !['subagent_start', 'subagent_end'].includes(ev.kind)) m.subLast.set(`${ev.session}\n${ev.subId}`, what);
    else m.last.set(ev.session, what);
  }
  function addLog(ev) {
    const a = activityLine(ev);
    if (!a) return;
    // an expert (or a plugin's persona) says it as herself, not as the office
    const p = ev.expert && ev.role === 'sme' ? { name: ev.expert.name, shirt: ev.expert.shirt } : ev.role ? person(ev.role) : null;
    m.log.push({ ts: ev.ts || Date.now(), who: a.speaker ?? (p?.name || t('events.office')), shirt: a.speaker ? null : p?.shirt, text: a.text, tone: a.tone });
    if (m.log.length > LOG_MAX) m.log.splice(0, m.log.length - LOG_MAX);
  }

  return {
    model: m,
    person,
    snapshot(st) {
      m.office = st.office || m.office;
      m.offices = st.offices || m.offices;
      m.appearance = st.appearance || {};
      m.roles = Object.fromEntries(Object.entries(st.roles || {}).map(([k, r]) => [k, { ...r }]));
      m.sessions = new Map((st.sessions || []).filter((s) => s && s.id !== 'office').map((s) => [s.id, s]));
      m.tasks = st.tasks || [];
      m.herdr = st.herdr || m.herdr;
      if (st.directives) m.directives = st.directives;
      if (st.archive) m.archive = st.archive;
      m.log = []; m.last.clear(); m.subLast.clear();
      for (const ev of st.log || []) { remember(ev); addLog(ev); }
    },
    event(ev, session) {
      if (session?.id && session.id !== 'office') m.sessions.set(session.id, session);
      // as in the office: announcements (dispatch, panes) and side questions do not change
      // any role's state (roleStatus returns null for them).
      if (ev.role && m.roles[ev.role] && !['chat', 'poke', 'btw'].includes(ev.kind)) {
        const status = roleStatus(ev);
        if (status) m.roles[ev.role] = { ...m.roles[ev.role], status, text: ev.text, ts: ev.ts, session: ev.session };
      }
      if (ev.kind === 'session_end') for (const r of Object.values(m.roles)) if (r.session === ev.session && r.status !== 'done') r.status = 'idle';
      remember(ev);
      addLog(ev);
    },
    tasks(snap) { m.tasks = snap?.tasks || []; },
    floors({ directives, archive } = {}) { if (directives) m.directives = directives; if (archive) m.archive = archive; },
    /** What happens on the shared floors, told in the log (a remote office: a local one tells it through its own log). */
    floorEvent(ev = {}) {
      const text = ev.kind === 'department' ? t('exec.log.department', { name: ev.text })
        : ev.kind === 'directive' ? t('exec.log.created', { title: ev.text, n: ev.total || 0, offices: (ev.offices || []).join(', ') })
        : ev.kind === 'directive_end' ? t('exec.log.ended', { title: ev.text, status: t(`directiveStatus.${ev.status}`), done: ev.done ?? 0, total: ev.total ?? 0 })
          : ev.kind === 'saved' && ev.entryKind !== 'minute' ? t(ev.created ? 'archive.log.saved' : 'archive.log.updated', { kind: t(`knowledgeKind.${ev.entryKind}`), title: ev.text, who: ev.source || t('events.you') })
            : ev.kind === 'installed' && ev.count ? t('floors.archive.react.installed', { name: ev.text, n: ev.count }) : null;
      if (text) this.log({ ts: ev.ts, text });
    },
    herdr(st) { m.herdr = st; },
    services(list) { m.services = Array.isArray(list) ? list : []; },
    prompts(list) {
      m.prompts = Array.isArray(list) ? list : [];
      if (m.answering && !m.prompts.some((p) => p.id === m.answering)) m.answering = null;
    },
    log(entry) { m.log.push({ ts: entry.ts || Date.now(), who: '', text: entry.text, tone: 'dim' }); if (m.log.length > LOG_MAX) m.log.shift(); },
    /** The sessions shown: the ones still going (or that finished recently), the most recent on top. */
    visible(now = Date.now()) {
      const rank = { waiting: 0, active: 1, done: 2, ended: 3 };
      return [...m.sessions.values()]
        .filter((s) => ['active', 'waiting'].includes(s.status) || now - (s.lastAt || 0) < RECENT_MS)
        .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (b.lastAt || 0) - (a.lastAt || 0));
    },
    counts(now = Date.now()) {
      const live = [...m.sessions.values()].filter((s) => ['active', 'waiting'].includes(s.status));
      return {
        agents: live.length,
        waiting: live.filter((s) => s.status === 'waiting').length,
        subagents: [...m.sessions.values()].reduce((n, s) => n + (s.subagents || []).filter((x) => x.open).length, 0),
        panes: (m.herdr?.panes || []).length,
        tasks: m.tasks.filter((x) => ['running', 'sent', 'queued'].includes(x.status)).length,
        working: Object.values(m.roles).filter((r) => r.status && r.status !== 'idle' && r.status !== 'done' && now - (r.ts || 0) < 10 * 60_000).length,
        services: m.services.filter((s) => s.status === 'running').length,
        directives: m.directives.filter((d) => d.status === 'running').length,
        knowledge: Object.values(m.archive?.counts || {}).reduce((x, y) => x + y, 0),
      };
    },
  };
}

/**
 * Draws the monitor: returns exactly `rows` lines (with colors if `color`).
 * @param info { version, url, local }  what is shown in the header
 */
export function renderMonitor(mon, { cols = 100, rows = 30, color = true, colorMode = '256', now = Date.now(), info = {} } = {}) {
  const m = mon.model;
  const paint = (hex) => {
    if (!color || !hex) return '';
    const n = parseInt(String(hex).replace('#', ''), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (colorMode === 'truecolor') return `${ESC}38;2;${r};${g};${b}m`;
    const q = (v) => Math.round((v / 255) * 5);
    return `${ESC}38;5;${16 + 36 * q(r) + 6 * q(g) + q(b)}m`;
  };
  const c = (code) => (color ? `${ESC}${code}m` : '');
  const B = c(1), D = c(2), R = c(0);
  const zone = m.office?.timezone;
  // a line made of pieces [text, style]: it is trimmed to the width without cutting a color in half
  const row = (...parts) => {
    let out = '', w = 0;
    for (const [text, style = ''] of parts) {
      if (w >= cols) break;
      const piece = fit(String(text ?? ''), cols - w);
      if (!piece) continue;
      out += `${style}${piece}${style ? R : ''}`;
      w += strWidth(piece);
    }
    return out;
  };
  const rule = (label) => row([`${label ? `─ ${label} ` : ''}${'─'.repeat(cols)}`, D]);
  const lines = [];

  // ---- header and figures ----
  const officeName = m.office?.name || t('offices.main');
  const herdr = m.herdr?.available ? `herdr ${m.herdr.pane || ''}`.trim() : t('monitor.noHerdr');
  const conn = m.connection.ok ? '' : `  ${t(m.connection.key, m.connection.vars || {})}`;
  lines.push(row(['▣ DEV TEAM OFFICE', `${B}${paint('#ffd166')}`], [` ${info.version || ''}  `, D], [`🏢 ${officeName}`, B], [`  ${info.url || ''}  `, ''], [herdr, D], [conn, paint(TONE.err)], [`  ${timeOf(now, zone, { seconds: true })}`, D]));
  const n = mon.counts(now);
  lines.push(row(
    ['  ● ', paint(n.agents ? TONE.ok : null)], [t('monitor.agents', { n: n.agents }), B],
    ...(n.waiting ? [['  ✋ ', paint(TONE.warn)], [t('monitor.waiting', { n: n.waiting }), B]] : []),
    ['   🤖 ', ''], [t('monitor.subagents', { n: n.subagents }), B],
    ['   👥 ', ''], [t('monitor.working', { n: n.working }), B],
    ['   🪟 ', ''], [t('monitor.panes', { n: n.panes }), B],
    ['   📨 ', ''], [t('monitor.tasks', { n: n.tasks }), B],
    ...(n.services ? [['   ▶ ', paint(TONE.ok)], [t('monitor.services', { n: n.services }), B]] : []),
    // the shared floors: the directives running and what the archive keeps
    ...(n.directives ? [['   🏛 ', paint('#e9c46a')], [t('monitor.directives', { n: n.directives }), B]] : []),
    ...(n.knowledge ? [['   📚 ', ''], [t('monitor.knowledge', { n: n.knowledge }), B]] : []),
  ));

  // ---- the agents and their subagents ----
  const agentRows = [];
  for (const s of mon.visible(now)) {
    const last = m.last.get(s.id);
    const ended = s.status === 'done' || s.status === 'ended';
    const icon = STATUS_ICON[s.status] || '●';
    const tone = s.status === 'waiting' ? TONE.warn : s.status === 'active' ? TONE.ok : null;
    const who = last?.role ? mon.person(last.role) : null;
    const doing = last ? `${who?.name ? `${who.name}: ` : ''}${last.phase && last.kind === 'phase' ? `${phaseInfo(last.phase).icon} ` : ''}${last.text || ''}` : '';
    const name = `${AGENT_NAME[s.source] || s.source || '?'} · ${project(s.cwd) || s.id}`;
    agentRows.push(row(
      [` ${icon} `, paint(tone)], [fit(name, 24).padEnd(25), ended ? D : B],
      [fit(t(`sessionStatus.${s.status}`) || s.status, 11).padEnd(12), ended ? D : paint(tone)],
      [fit(s.title || t('tui.noTaskYet'), Math.max(10, Math.floor(cols * 0.32))).padEnd(Math.max(10, Math.floor(cols * 0.32)) + 1), ended ? D : ''],
      [doing ? `▸ ${doing}` : '', ended ? D : paint(TONE.info)],
      [`  ${ago(now - (s.lastAt || now))}`, D],
    ));
    const subs = (s.subagents || []).filter((x) => x.open || now - (x.endedAt || 0) < SUB_RECENT_MS);
    subs.forEach((x, i) => {
      const p = mon.person(x.role);
      const sl = m.subLast.get(`${s.id}\n${x.id}`);
      const branch = i === subs.length - 1 ? '└' : '├';
      const ph = x.phase ? `${phaseInfo(x.phase).icon} ` : '';
      agentRows.push(row(
        [`   ${branch} `, D], [`${ROLE_ICON[x.role] || '🤖'} `, ''], [fit(`${p.name || x.role}`, 10).padEnd(11), x.open ? `${B}${paint(p.shirt)}` : D],
        [fit(x.agentType || '', 14).padEnd(15), D], [fit(`${ph}${x.desc || ''}`, Math.max(10, Math.floor(cols * 0.3))).padEnd(Math.max(10, Math.floor(cols * 0.3)) + 1), x.open ? '' : D],
        [x.open ? (sl?.text ? `▸ ${sl.text}` : `💭 ${t('follow.thinking')}`) : `✔ ${t('monitor.subDone')}`, x.open ? paint(sl && !sl.ok && sl.kind === 'tool_end' ? (sl.phase === 'red' ? TONE.warn : TONE.err) : TONE.info) : paint(TONE.ok)],
        [`  ${ago(now - (x.open ? x.startedAt : x.endedAt || now))}`, D],
      ));
    });
  }
  if (!agentRows.length) agentRows.push(row([`  ${t('monitor.none')}`, D]));

  // ---- the team: who is doing something ----
  const busy = Object.entries(m.roles).filter(([, r]) => r.status && r.status !== 'idle' && now - (r.ts || 0) < 10 * 60_000);
  const teamParts = busy.length
    ? busy.flatMap(([role, r], i) => [[i ? ' · ' : '  ', D], [`${mon.person(role).name || role}`, `${B}${paint(mon.person(role).shirt)}`], [` ${t(`state.${r.status}`, { g: mon.person(role).sex }) || r.status}`, paint(r.status === 'red' || r.status === 'blocked' ? TONE.err : r.status === 'waiting' ? TONE.warn : null)]])
    : [[`  ${t('monitor.teamIdle')}`, D]];

  // ---- the services left running in the background: a number each (its logs in a pane) ----
  const svcRows = m.services.slice(0, 9).map((s, i) => {
    const on = s.status === 'running';
    const p = s.role ? mon.person(s.role) : null;
    return row(
      [`  ${i + 1} `, B], [on ? '▶ ' : '■ ', paint(on ? TONE.ok : null)], [fit(s.name || s.command || '', 28).padEnd(29), on ? B : D],
      [fit([p?.name, AGENT_NAME[s.agent] || s.agent].filter(Boolean).join(' · '), 22).padEnd(23), D],
      [on ? t('monitor.svcUp', { ago: ago(now - (s.startedAt || now)) }) : t('monitor.svcDown', { ago: ago(now - (s.endedAt || now)) }), on ? paint(TONE.ok) : D],
      [`  ${project(s.cwd)}`, D],
    );
  });

  // ---- what the agents ask you on their screens: r answers from here ----
  // (in a narrow pane, next to the agent's, the question goes on its own line and without the details)
  const narrow = cols < 90;
  const askRows = [];
  for (const p of m.prompts.slice(0, 3)) {
    const who = `${AGENT_NAME[p.agent] || p.agent || '?'}${p.project ? ` · ${p.project}` : ''}`;
    if (narrow) askRows.push(row(['  ✋ ', paint(TONE.warn)], [who, B]), row(['     ', ''], [p.summary || '', paint(TONE.warn)]));
    else askRows.push(row(['  ✋ ', paint(TONE.warn)], [fit(who, 24).padEnd(25), B], [p.summary || '', paint(TONE.warn)]));
    if (m.answering === p.id) {
      // a permission is given to exactly this: its text, whole, before the options
      if (!p.pane) for (const l of String(p.question || '').split('\n').flatMap((x) => x.match(new RegExp(`.{1,${Math.max(20, cols - 8)}}`, 'gu')) || [''])) askRows.push(row(['      ', ''], [l, D]));
      p.options.forEach((o, i) => askRows.push(row([`      ${i + 1} `, B], [i === p.cursor ? '→ ' : '  ', paint(TONE.accent)], [o.label, ''], [o.detail && !narrow ? `  ${o.detail}` : '', D])));
    }
  }
  const answering = m.prompts.find((p) => p.id === m.answering);

  // ---- splitting the height ----
  const keys = answering
    ? t('monitor.answerKeys', { n: answering.options.length })
    : `${t('monitor.keys', { quit: info.local ? t('monitor.quitOffice') : t('monitor.quit') })}${m.prompts.length ? ` · ${t('monitor.keysPrompts')}` : ''}${m.services.length ? ` · ${t('monitor.keysServices')}` : ''}`;
  // what just happened goes first: in a narrow pane the keys are the ones cut off
  const footer = m.flash ? row(['  ', ''], [m.flash, paint(TONE.accent)], [`   ${keys}`, D]) : row(['  ', ''], [keys, D]);
  if (askRows.length) lines.push(rule(t('monitor.promptsTitle')), ...askRows);
  const fixed = lines.length + 1 /* regla agentes */ + 1 /* equipo */ + 1 /* log rule */ + 1 /* pie */;
  const room = Math.max(0, rows - fixed);
  const svcMax = svcRows.length ? Math.min(svcRows.length, Math.max(1, Math.floor(room * 0.25))) : 0;
  const agentsMax = Math.max(1, Math.min(agentRows.length, Math.floor((room - (svcMax ? svcMax + 1 : 0)) * 0.5)));
  lines.push(rule(t('monitor.agentsTitle')));
  const shown = agentRows.slice(0, agentsMax);
  if (agentRows.length > agentsMax) shown[agentsMax - 1] = row([`  … ${t('monitor.more', { n: agentRows.length - agentsMax + 1 })}`, D]);
  lines.push(...shown);
  if (svcMax) {
    lines.push(rule(t('monitor.servicesTitle')));
    lines.push(...svcRows.slice(0, svcMax));
  }
  lines.push(row([`  ${t('tui.team')}`, B], ...teamParts));
  lines.push(rule(t('tui.log')));
  const logRoom = Math.max(0, rows - lines.length - 1);
  const logs = m.log.slice(-logRoom).map((l) => row(
    [`  ${timeOf(l.ts, zone, { seconds: true })}  `, D],
    ...(l.who ? [[fit(l.who, 10).padEnd(11), `${B}${paint(l.shirt)}`]] : []),
    [l.text, l.tone ? (l.tone === 'dim' ? D : paint(TONE[l.tone])) : ''],
  ));
  lines.push(...logs);
  while (lines.length < rows - 1) lines.push('');
  lines.length = Math.max(0, rows - 1);
  lines.push(footer);
  return lines;
}

/**
 * The full-screen monitor. Resolves when the user leaves (q or ctrl+c).
 * @param feed      localFeed(server) or remoteFeed(url) (tui/feeds.js)
 * @param onGame    () => Promise: opens the game in this terminal (g); on leaving, the monitor comes back
 * @param onBrowser () => void: opens the game in the browser (o)
 * @param server    with the office in this process: its notices (herdr panes, weather…) go to the log
 */
export function runMonitor({ feed, stdin = process.stdin, stdout = process.stdout, colorMode = '256', onGame, onBrowser, server, info = {} }) {
  return new Promise((resolve) => {
    const mon = createMonitor();
    const tty = !!(stdin.isTTY && stdout.isTTY);
    let paused = false, dirty = true, timer = null, flashTimer = null, done = false;
    const draw = () => {
      if (paused || !tty) return;
      const lines = renderMonitor(mon, { cols: stdout.columns || 100, rows: stdout.rows || 30, colorMode, info });
      stdout.write(`${ESC}H${lines.map((l) => `${l}${ESC}0m${ESC}K`).join('\r\n')}`);
      dirty = false;
    };
    const flash = (text) => { mon.model.flash = text; dirty = true; clearTimeout(flashTimer); flashTimer = setTimeout(() => { mon.model.flash = null; dirty = true; }, 3000); };
    const onLog = (entry) => { mon.log(entry); dirty = true; };
    feed.start({
      onStatus(st) { mon.model.connection = st; dirty = true; },
      onSnapshot(st) { mon.snapshot(st); dirty = true; },
      onEvent(ev, session) { mon.event(ev, session); dirty = true; },
      onTasks(snap) { mon.tasks(snap); dirty = true; },
      onPipelines() {},
      onHerdr(st) { mon.herdr(st); dirty = true; },
      onServices(list) { mon.services(list); dirty = true; },
      onPrompts(list) { mon.prompts(list); dirty = true; },
      onFloors(data) { mon.floors(data); dirty = true; },
      onFloorEvent(ev) { mon.floorEvent(ev); dirty = true; },
      onAppearance(a) { mon.model.appearance = a || {}; dirty = true; },
      onOffices(list, current) { mon.model.offices = list || []; if (current) mon.model.office = current; dirty = true; },
      onPrefs(p) { if (p?.lang) setLanguage(p.lang); dirty = true; },
      onError(err) { flash(`✖ ${err}`); },
    });
    server?.bus.on('log', onLog);

    function onKey(data) {
      const s = String(data);
      if (s === '\x1b[C' || s === '\x1b[D') {
        const list = mon.model.offices;
        if (list.length > 1) {
          const i = list.findIndex((o) => o.id === mon.model.office?.id);
          const next = list[(i + (s === '\x1b[C' ? 1 : -1) + list.length) % list.length];
          feed.send({ type: 'view', office: next.id });
        }
        return;
      }
      // answering a question (r): its number, x cancels it, Esc goes back
      const asked = mon.model.prompts.find((p) => p.id === mon.model.answering);
      if (asked) {
        if (s === '\x03') return quit();
        if (s === '\x1b') { mon.model.answering = null; dirty = true; return; }
        if (s === 'x' || s === 'X') return answer(asked, { cancel: true });
        if (/^[1-9]$/.test(s) && Number(s) <= asked.options.length) return answer(asked, { option: Number(s) - 1 });
        return;
      }
      for (const k of s) {
        if (k === '\x03' || k === 'q' || k === 'Q') return quit();
        if (k === 'r' || k === 'R') { if (mon.model.prompts.length) { mon.model.answering = mon.model.prompts[0].id; dirty = true; } else flash(t('monitor.promptNone')); return; }
        if ((k === 'o' || k === 'O') && onBrowser) { onBrowser(); flash(t('console.opening', { url: info.url || '' })); }
        if ((k === 'g' || k === 'G') && onGame) return game();
        if (k >= '1' && k <= '9') openLogs(mon.model.services[Number(k) - 1]);
        if (k === 'l' || k === 'L') openLogs(mon.model.services.find((x) => x.status === 'running') || mon.model.services[0]);
      }
    }

    /** Your answer, pressed in the agent's herdr pane. */
    async function answer(p, choice) {
      mon.model.answering = null;
      dirty = true;
      try {
        const r = await (await fetch(`${feed.http}/v1/prompts/${encodeURIComponent(p.id)}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rev: p.rev, ...choice }) })).json();
        flash(r.ok ? (r.answer ? t('prompts.sent', { answer: r.answer }) : t('prompts.cancelledMsg')) : `✖ ${r.error}`);
      } catch (err) { flash(`✖ ${err.message}`); }
    }

    /** A service's logs, in a herdr pane below its agent's (`tail -F`). */
    async function openLogs(s) {
      if (!s) return flash(t('monitor.svcNone'));
      try {
        const r = await (await fetch(`${feed.http}/v1/services/${encodeURIComponent(s.id)}/terminal`, { method: 'POST' })).json();
        flash(r.ok ? t('monitor.svcPane', { name: s.name, pane: r.pane }) : `✖ ${r.error}`);
      } catch (err) { flash(`✖ ${err.message}`); }
    }
    const listen = () => { if (!tty) return; stdin.setRawMode(true); stdin.setEncoding('utf8'); stdin.on('data', onKey); stdin.resume(); };
    const unlisten = () => { if (!tty) return; stdin.off('data', onKey); stdin.setRawMode(false); };
    const onResize = () => { dirty = true; if (tty) stdout.write(`${ESC}2J`); };

    async function game() {
      if (paused) return;
      paused = true;
      unlisten();
      stdout.write(LEAVE);
      try { await onGame(); } finally {
        paused = false;
        if (!done) { stdout.write(`${ENTER}${ESC}2J`); listen(); dirty = true; }
      }
    }
    function quit() {
      if (done) return;
      done = true;
      clearInterval(timer);
      clearTimeout(flashTimer);
      unlisten();
      stdin.pause();
      stdout.off?.('resize', onResize);
      server?.bus.off('log', onLog);
      if (tty) stdout.write(LEAVE);
      resolve();
    }

    if (tty) stdout.write(`${ENTER}${ESC}2J`);
    stdout.on?.('resize', onResize);
    listen();
    // it redraws when something changes (at most 8 times per second) and every second (the clock, the "ago")
    let tick = 0;
    timer = setInterval(() => { tick++; if (dirty || tick % 8 === 0) draw(); }, 125);
    timer.unref?.();
    draw();
    for (const sig of ['SIGTERM', 'SIGHUP']) process.once(sig, quit);
    if (!tty) process.once('SIGINT', quit);
  });
}
