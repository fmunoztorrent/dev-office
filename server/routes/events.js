// What the agents tell: their events, Claude Code's hooks (one records, two wait for you) and what each one announces.
import { reply, result } from '../router.js';

export function eventRoutes(route, { company, hub, reach, permissions, pipelines, registry, forClaude, bindPaneSessions }) {
  const events = async ({ params, q, body }) => {
    const payload = await body();
    const source = params.source || q('source') || (!Array.isArray(payload) && payload.source) || 'generic';
    const got = company.ingest(source, payload);
    bindPaneSessions(got, payload);
    return { accepted: got.length, ids: got.map((e) => e.id) };
  };
  for (const at of ['/v1/events', '/event']) { route('POST', at, events); route('POST', `${at}/:source(.*)`, events); }

  // Claude Code's hook (integrations/claude-code/hook.mjs): records the event and returns what the office has for that
  // session. What to do with it is decided by the hook, on the agent's side.
  //   { task?: { id, text }, pipeline?: { id, pipeline, task }, cancel?: [id] }
  route('POST', '/v1/hooks/claude-code', async ({ body }) => {
    const payload = await body(), stop = payload.hook_event_name === 'Stop', session = payload.session_id;
    // `devteam_stage`: that Stop closes a pipeline stage, not the work
    if (stop && !payload.devteam_stage) hub.answered(session, payload.last_assistant_message);
    if (!(payload.devteam_stage && stop)) company.ingest('claude-code', payload);
    const wasOpen = reach.has(session);
    reach.onEvent(payload);
    permissions.onEvent(payload);
    if (session && payload.herdr_pane) hub.paneSession(String(payload.herdr_pane), session);
    const out = {};
    if (stop && session) {
      const run = pipelines.takeForClaude(session), task = run ? null : forClaude(session);
      if (run) out.pipeline = run;
      else if (task) out.task = task;
    }
    if (out.task || out.pipeline || payload.devteam_stage) reach.took(session);
    if (session && reach.has(session) !== wasOpen) registry.changed();
    const cancel = session ? pipelines.cancelsFor(session) : [];
    if (cancel.length) out.cancel = cancel;
    return reply(200, out);
  });
  // what a session asks you waits here for your answer: { decision }, { again } or { stop } (server/permissions.js)
  route('POST', '/v1/hooks/claude-code/permission', async ({ body, res }) => reply(200, await permissions.wait(await body(), (lost) => res.on('close', () => { if (!res.writableEnded) lost(); }))));
  // a free session waits here for what you send it: { task }, { again } or { stop } (server/reach.js)
  route('POST', '/v1/hooks/claude-code/wait', async ({ body, res }) => {
    const b = await body();
    if (!b.session_id) return { ok: false };
    const wasOpen = reach.has(b.session_id);
    const out = reach.wait(String(b.session_id), String(b.cwd || ''), (forget) => res.on('close', forget));
    if (!wasOpen) registry.changed();
    return reply(200, await out);
  });

  // what the agents announce: the projects and pipelines each session can run
  route('POST', '/v1/agents/announce', async ({ body }) => result(pipelines.announce(await body())));
  route('GET', '/v1/projects', ({ q }) => ({ projects: pipelines.projects(q('office')) }));
}
