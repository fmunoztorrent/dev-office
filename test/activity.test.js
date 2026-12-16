// The activity log (server/activity.js, store.addActivity): what you use of the office, what the agents work on
// and how it ends, and what the office asks its models; counted per day, never a prompt's text. Its report by the
// API, the MCP and its setting. Nothing goes out to the network.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { ActivityLog, reportText } from '../server/activity.js';

const DAY = 86400_000;

test('cuenta por día: los turnos con su duración y sus fallas, quién trabajó y con qué; lo que usaste y lo que no', () => {
  const store = openStore(':memory:');
  let now = Date.parse('2026-12-10T12:00:00Z');
  const log = new ActivityLog({ store, now: () => now });
  try {
    // a turn in Desarrollo: the backend with bash and the office's MCP, a subagent; it ends well after 30 min
    log.onEvent('main', { kind: 'task', session: 's1', ts: now });
    log.onEvent('main', { kind: 'tool_start', session: 's1', role: 'backend', tool: 'Bash' });
    log.onEvent('main', { kind: 'tool_start', session: 's1', role: 'backend', tool: 'mcp__dev_team_office__save_knowledge' });
    log.onEvent('main', { kind: 'tool_start', session: 's1', role: 'qa', tool: 'Bash', subId: 'a1' });
    log.onEvent('main', { kind: 'turn_end', session: 's1', ts: now + 30 * 60_000 });
    // another one ends badly; a plugin's persona worked in it
    log.onEvent('main', { kind: 'task', session: 's2', ts: now });
    log.onEvent('main', { kind: 'tool_start', session: 's2', role: 'sme', expert: { id: 'plugin:youtube' }, tool: 'mcp__dev_team_office__youtube_videos' });
    log.onEvent('main', { kind: 'turn_end', session: 's2', ts: now + 6 * 60_000, error: 'boom' });
    // a turn still pending is not over; an end without its start counts nothing
    log.onEvent('main', { kind: 'turn_end', session: 'nadie', ts: now });
    // what you used: a section twice, a dialog; something that is not a feature is not counted
    assert.equal(log.ui('settings:plugins'), true);
    log.ui('settings:plugins');
    log.ui('dialog:brief', 'main');
    assert.equal(log.ui('borra todo; DROP TABLE'), false);
    assert.equal(log.ui('settings:' + 'x'.repeat(200)), false);
    // the office's own model
    log.model({ what: 'intelligence', units: 1200 });

    const r = log.report({ days: 7 });
    assert.deepEqual([r.work.turns, r.work.fails, r.work.hours], [2, 1, 0.6]);
    assert.deepEqual(r.work.byOffice.map((o) => [o.office, o.name, o.turns, o.fails]), [['main', 'Desarrollo', 2, 1]]);
    assert.deepEqual(r.work.roles, [{ what: 'backend', n: 2 }, { what: 'qa', n: 1 }]);
    assert.deepEqual(r.work.experts, [{ what: 'plugin:youtube', n: 1 }]);
    assert.deepEqual(r.work.tools.map((x) => [x.what, x.n]), [['bash', 2], ['mcp__dev_team_office', 2]], 'una herramienta MCP cuenta por su servidor');
    assert.equal(r.work.subagents, 1);
    assert.deepEqual(r.ui, [{ what: 'settings:plugins', n: 2 }, { what: 'dialog:brief', n: 1 }]);
    assert.ok(r.unused.includes('settings:general') && !r.unused.includes('settings:plugins'), 'lo que nunca usaste');
    assert.deepEqual(r.model, [{ what: 'intelligence', n: 1, tokens: 1200 }]);
    assert.match(reportText(r), /Work: 2 turn\(s\)/);
    // never the text of a prompt or a command
    assert.ok(!JSON.stringify(store.listActivity()).includes('boom'));

    // days apart: one row a day; the report covers its days; old days are forgotten past `keep`
    now += 3 * DAY;
    log.ui('settings:plugins');
    assert.equal(store.listActivity({ kind: 'ui' }).length, 3);
    assert.deepEqual(log.report({ days: 1 }).ui, [{ what: 'settings:plugins', n: 1 }]);
    assert.equal(store.pruneActivity(2, now), 10, 'lo de hace 3 días se va (sus 10 filas)');
    assert.deepEqual(store.listActivity().map((x) => x.what), ['settings:plugins']);
  } finally { store.close(); }
});

test('apagada no guarda nada; su ajuste se valida', () => {
  const store = openStore(':memory:');
  try {
    assert.deepEqual(store.getPrefs().activity, { record: true, keep: 90 }, 'encendida por defecto');
    assert.equal(store.setPrefs({ activity: { keep: 3 } }).ok, false, 'menos de 7 días no');
    assert.equal(store.setPrefs({ activity: { record: 'sí' } }).ok, false);
    assert.ok(store.setPrefs({ activity: { record: false } }).ok);
    const log = new ActivityLog({ store });
    assert.equal(log.ui('settings:general'), false);
    log.onEvent('main', { kind: 'task', session: 's' });
    log.onEvent('main', { kind: 'turn_end', session: 's' });
    assert.deepEqual(store.listActivity(), []);
    assert.equal(log.report().record, false);
    // the legacy settings of before (tools, spend) are dropped, not refused
    assert.ok(store.setPrefs({ tools: { image: 'openai' }, spend: { ask: true } }).ok);
    assert.equal(store.getPrefs().tools, undefined);
  } finally { store.close(); }
});

test('por la API y el MCP: el navegador cuenta lo que usas, y el informe se lee', async () => {
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, plugins: { dirs: [] } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    let r = await call('POST', '/v1/activity', { list: ['settings:general', 'dialog:brief', 'no vale'] });
    assert.deepEqual([r.status, r.body.n], [200, 2]);
    // an agent's turn, through the office's events
    await call('POST', '/v1/events', { session: 'x1', kind: 'task', text: 'algo', cwd: '/tmp' });
    await call('POST', '/v1/events', { session: 'x1', kind: 'tool_start', tool: 'Bash', input: { command: 'npm test' }, cwd: '/tmp' });
    await call('POST', '/v1/events', { session: 'x1', kind: 'turn_end', cwd: '/tmp' });
    r = await call('GET', '/v1/activity?days=7');
    assert.equal(r.status, 200);
    assert.equal(r.body.work.turns, 1);
    assert.ok(r.body.ui.some((x) => x.what === 'dialog:brief'));
    assert.match(r.body.text, /Activity since/);
    const { createMcp } = await import('../server/mcp.js');
    const mcp = createMcp({ base: s.url, socket: null, cwd: '/tmp', openStore: () => s.store, env: {} });
    const names = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.map((x) => x.name);
    assert.ok(names.includes('get_activity') && !names.includes('report_spend'));
  } finally { await s.close(); }
});
