// What a client can say to the office over the WebSocket (and POST /v1/messages), by type: a new message is one more
// entry here. Each one gets the message and { conn, here }: the connection that sends it (null over HTTP or from the
// local interface) and the office it is about. It returns { ok, … }.
import { insideDir } from './paths.js';
import { namedRepos, orderTarget } from './people.js';
import { t } from '../public/i18n.js';

export function officeMessages({ store, company, hub, registry, clarify, directives, pipelines, asks, standup, publicAsk, publicTask, askTarget, briefToDepartment, bindPaneSessions, officesChanged, command, setPrefs, fullState }) {
  const you = () => t('events.you');
  const said = (msg, { here }) => ({ ok: true, accepted: company.ingest('generic', { kind: msg.type, session: msg.session || 'office', office: here, text: msg.text, from: msg.from, role: msg.role }).length });
  const demoOr = (ok, action) => (ok === 'busy' ? { ok: false, error: t('err.demoRunning') } : ok ? { ok: true } : { ok: false, error: t('err.unknownCommand', { action }) });

  return {
    // ---- the agents
    event(msg, { conn }) {
      const payload = msg.payload ?? {}, events = company.ingest(String(msg.source || msg.payload?.source || conn?.agent || 'generic'), payload);
      bindPaneSessions(events, payload);
      return { ok: true, accepted: events.length, ids: events.map((e) => e.id) };
    },
    // an agent (Pi extension, OpenCode plugin…) registers to receive tasks
    register(msg, { conn }) {
      if (!conn) return { ok: false, error: t('err.registerWs') };
      conn.agent = String(msg.agent || 'agente');
      return hub.register(conn, msg);
    },
    task_update: (msg, { conn }) => (conn ? hub.update(conn.id, msg) : { ok: false, error: t('err.updateWs') }),
    // the agent reports how the pipeline it is running is going
    pipeline_update: (msg) => pipelines.update(msg.id, msg),

    // ---- what you ask for
    task: (msg, { here }) => hub.submit({ office: here, ...publicTask(msg) }),
    task_cancel: (msg) => hub.cancel(msg.id),
    // an order to the manager: right away, to the repository it names (or the project's only one), without the analyst's
    // review (server/people.js)
    order(msg, { here }) {
      const text = String(msg.text || '').trim(), from = msg.from || you();
      if (!text) return { ok: false, error: t('err.promptEmpty') };
      // the repository you picked, when the order did not say which (`repos` below)
      const picked = msg.target ? registry.targets().find((x) => x.registered && x.id === msg.target) : null;
      if (msg.target && !picked) return { ok: false, error: t('err.unknownAgent') };
      const send = (target, more = {}) => {
        const out = registry.run({ target: target.id, text, from, clarified: true, ...more });
        return { ...out, target: target.name, ...(out.ok ? { said: t('people.onIt', { name: target.name }) } : {}) };
      };
      // the session whoever you told it to is working in, if you have it open: it goes on there. A repository the order
      // names comes first, and so does the one you picked
      const at = msg.session || company.get(here)?.roles?.[msg.role]?.session;
      const open = !picked && at ? registry.targets().find((x) => x.sessions?.some((s) => s.live && s.session === at)) : null;
      const named = open ? namedRepos(store, text, { office: here }) : [];
      if (open && (!named.length || named.some((a) => insideDir(open.path, a.path)))) return send(open, { session: at });
      const to = picked ? { target: picked } : orderTarget(store, registry, text, here);
      return to.error ? { ok: false, error: to.error, repos: to.repos } : send(to.target);
    },
    // «New brief»: only what you need, for the department you are in; the manager decides where it goes
    brief: (msg, { here }) => briefToDepartment(msg, here),
    run(msg) {
      // a brief to a system (🧩 in the whiteboard's list): a directive to its artifacts, in order
      if (!String(msg.target || '').startsWith('system:')) return clarify.review(msg);
      const out = directives.create({ text: msg.text, systems: [String(msg.target).slice(7)], exact: true, ask: false, from: msg.from });
      return out.ok ? { ok: true, directive: out.directive } : out;
    },
    // your answers to the analyst's questions about a brief (or skip: the team decides)
    clarify_answer: (msg) => clarify.answer(msg.id, { answers: Array.isArray(msg.answers) ? msg.answers : [], skip: !!msg.skip }),
    clarify_cancel: (msg) => clarify.cancel(msg.id),
    // one order for several offices or projects, and cancelling it
    directive(msg) {
      const out = directives.create({ text: msg.text, title: msg.title, offices: msg.offices, targets: msg.targets, systems: msg.systems, answers: msg.answers, ask: msg.ask !== false, exact: !!msg.exact, from: msg.from });
      if (out.created?.length) officesChanged();
      return out;
    },
    directive_cancel: (msg) => directives.cancel(msg.id),
    pipeline_start: (msg) => pipelines.start(msg),
    pipeline_cancel: (msg) => pipelines.cancel(msg.id),
    standup: (msg, { here }) => (msg.all ? standup.runAll({ from: you() }) : standup.run(here, { from: you() })),
    // btw: a side question to the office's agent on duty (it answers without being interrupted)
    ask(msg, { here }) {
      const out = asks.ask({ text: msg.text, office: here, from: msg.from, ...askTarget(msg) });
      return out.ok ? { ok: true, ask: publicAsk(out.ask) } : out;
    },
    chat: said,
    poke: said,

    // ---- what you are watching
    command: (msg, { here }) => demoOr(command(msg.action, { ...msg, office: here }), msg.action),
    // the viewer chooses which office to watch (and it is saved)
    view(msg, { conn }) {
      if (!company.has(msg.office)) return { ok: false, error: t('err.unknownOffice', { office: msg.office }) };
      if (conn) conn.view = msg.office;
      setPrefs({ view: { office: msg.office } });
      return { ok: true, state: conn ? undefined : fullState(msg.office) };
    },
    prefs: (msg) => setPrefs(msg.prefs || {}),
    // a browser page says it is from 0.8.2 or newer: it reloads itself when the version changes
    client(msg, { conn }) { if (conn) conn.client = String(msg.app || 'web'); return { ok: true }; },
  };
}

/** Their names alone, to document them and to say who may send each one. */
export const MESSAGES = Object.keys(officeMessages({}));
