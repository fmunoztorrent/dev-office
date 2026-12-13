// What you can do with someone from their sheet, by who they are and what they are doing: questions
// they can answer (one click asks them) and places to go. Someone of the team who is not working has
// nothing to tell you: no actions (the sheet only shows what they did last). No DOM here.

/**
 * Who brings you, in the game, what a session waits for: the role that asked (one of the team, not
 * you), or the manager with his hand up.
 */
export const waitHolder = (role, team = {}) => (role && team[role] ? role : 'manager');

// Who you ask about the project whatever they are doing (server/asks.js, ADVISORS): the manager.
export const ADVISORS = new Set(['manager']);

/**
 * The actions of someone's sheet, in order: { ask: 'doing' } is a question (its text is ui.act.<key>),
 * { go: 'board' | 'daily' | 'architecture' } a place, { go: 'route', to, key } another character's sheet.
 * `idle`: they are not doing anything now.
 * `waiting`: they bring you what an agent waits for (then the sheet shows that, and no actions).
 */
export function sheetActions(id, { idle = false, waiting = false } = {}) {
  // they bring you what an agent waits for: their sheet shows that, not a team question or a daily
  if (!id || waiting) return [];
  // the manager, the orchestrator: the team, what is blocked, how the project is built
  if (id === 'manager') return [{ ask: 'teamHow' }, { ask: 'blocked' }, { ask: 'built' }, { go: 'daily' }, { go: 'architecture' }];
  if (idle) return [];
  return [{ ask: 'doing' }, { ask: 'left' }];
}
