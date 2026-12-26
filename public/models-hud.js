// What the models HUD (bottom left of the game) shows: only what is running now. A session counts while it is
// mid-turn (inTurn) and its events are fresh; a task or a pipeline stage counts while it is running. When
// nothing is running the list comes back empty, so the game hides the HUD instead of leaving a stale line.

export const HUD_STALE_MS = 30 * 60_000;
const MAX_LINES = 5;

/**
 * The model lines to show, as [who, model], deduplicated and capped.
 * @param sessions  [{ id, source, model, inTurn, lastAt }]  source already resolved to a display name
 * @param tasks     [{ status, agent, model }]               agent already resolved to a display name
 * @param runs      [{ status, stages: [{ status, role, model }] }]  role already resolved to a display name
 */
export function modelsInUse({ sessions = [], tasks = [], runs = [], now = Date.now(), stale = HUD_STALE_MS } = {}) {
  const lines = [], seen = new Set();
  const add = (who, model) => {
    if (!who || !model) return;
    const key = `${who}|${model}`;
    if (seen.has(key)) return;
    seen.add(key);
    lines.push([who, model]);
  };
  const live = [...sessions]
    .filter((s) => s && s.id !== 'office' && s.inTurn && s.model && now - (s.lastAt || now) <= stale)
    .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  for (const s of live) add(s.source || s.id || '?', s.model);
  for (const t of tasks) if (t && t.status === 'running' && t.model) add(t.agent || '?', t.model);
  for (const r of runs) if (r && r.status === 'running') for (const st of r.stages || []) if (st && st.status === 'running' && st.model) add(st.role || '?', st.model);
  return lines.slice(0, MAX_LINES);
}
