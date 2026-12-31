// Inside herdr, the office opens with an agent in a pane beside it.
import path from 'node:path';
import { claudeCompactEnv } from './compact.js';
import { HERDR_KIND } from './herdr.js';
import { insideDir as inside } from './paths.js';
import { AGENT_LABEL } from './tasks.js';
import { detectHarness, HARNESSES, which } from '../integrations/common/devteam.mjs';
import { t } from '../public/i18n.js';

/**
 * When the office opens inside herdr: the agent, in a new pane. Which one? The one in the settings
 * (⚙ › Terminal); on automatic, the registered agent of the folder where the office was opened, or
 * the CLI that folder has configured (or the first one installed).
 */
export async function openStartAgent({ herdr, store, company, prefs, view, env: envOf }, { cwd = process.cwd(), agent: wanted } = {}) {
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
  const env = { ...envOf(where), ...(a.harness === 'claude-code' ? claudeCompactEnv(prefs()) : {}) };
  try {
    const out = await herdr.launchAgent({ harness: a.harness, cwd: a.path, bin: a.bin, args: a.args || [], env, direction: prefs().herdr.direction, office: where, officeName: company.info(where)?.name || '', role: 'manager', title: label, label });
    const p = herdr.tracked.get(out.pane);
    if (p) p.main = true;
    return { ok: true, pane: out.pane, agent: who };
  } catch (err) {
    return { ok: false, error: t('err.herdrFailed', { error: err.message }) };
  }
}
