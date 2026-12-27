// What an event says about its character: the state they end up in, and their role's icon in a line of text. The office,
// the browser and the terminal read it from here.

export const ROLE_ICON = { manager: '📋', frontend: '🖥️', backend: '⚙️', qa: '🧪', devops: '🛠️', security: '🛡️' };

/** Announcements: they are logged but do not change any role's state. */
const ANNOUNCEMENTS = new Set(['dispatch', 'clarify', 'standup', 'retro', 'narrate', 'pane_open', 'pane_close', 'pane_state', 'service_up', 'service_down', 'autocompact', 'loop', 'e2e']);

/**
 * What state a character ends up in after one of its events. A failed tool is not "blocked": the agent reads the error
 * and goes on, so it keeps working. `null` for announcements, which do not change the state (nor set it to idle).
 */
export function roleStatus(ev) {
  if (ANNOUNCEMENTS.has(ev.kind)) return null;
  if (ev.phase === 'red') return 'red';
  if (ev.kind === 'waiting' || ev.kind === 'done') return ev.kind;
  return ['turn_end', 'session_end', 'resumed'].includes(ev.kind) ? 'idle' : 'working';
}
