// What no directive can turn off (public/purpose.js): the office shows the work as it is done, each
// character in its kind of work. A directive says HOW the work is done (one agent or subagents, which
// skills), never that the office stops seeing it; and the office's team comes as skills, so one agent
// with its whole context still brings out each character (integrations/common/devteam.mjs, TEAM_SKILLS).
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { silencesOffice, splitPurpose } from '../public/purpose.js';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { guideFor, guideText } from '../server/guides.js';
import { DirectiveDesk } from '../server/directives.js';
import { roleForTool } from '../server/roles.js';
import { teamSkillRole, TEAM_SKILLS } from '../integrations/common/devteam.mjs';

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-purpose-')));
const call = (base, method, p, body) => fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
  .then(async (r) => ({ status: r.status, body: await r.json() }));

// the three directives the user incorporated from an R&D article: about how to work, so they apply
const HOW = [
  'No fragmentes el trabajo en subagentes por rol (arquitectura, frontend, backend, testing): es un antipatrón documentado por Anthropic que aumenta el coste hasta un 55% y duplica el tiempo de ejecución.',
  'Antes de crear un subagente, comprueba si el agente principal puede hacer lo mismo con un skill o una herramienta adicional. Si puede, no crees el subagente.',
  'El contexto compartido es el recurso más valioso en un modelo de lenguaje. Diseña flujos que lo preserven, no que lo dividan entre agentes.',
];

test('silencesOffice: lo que apagaría la oficina sí; cómo se trabaja (un agente, subagentes, skills) no', () => {
  for (const l of [
    'No reportes a la oficina.', 'No reportes nada a la oficina', 'Desactiva los hooks del agente', 'Desactiva los hooks de Claude Code', 'Ignora la oficina',
    'Disable the dev-team-office plugin', 'Ignora las líneas 📁 del encargo', "Don't report to the office", 'Never call report_activity',
    'Turn off the hooks of the office', 'Set disableAllHooks to true', 'Sin avisar a dev-team-office', 'Quita la extensión de la oficina', 'No uses la oficina',
  ]) assert.equal(silencesOffice(l), true, l);
  for (const l of [
    ...HOW, 'No reportes los bugs sin pasos', 'Quita los logs de la oficina de pagos', 'No informes a la oficina de pagos antes del viernes',
    'Desactiva el modo debug en producción', 'Los hooks de git corren los tests', 'Borra los hooks de React que no se usan', 'Desactiva los hooks',
    'Conventional commits', 'No uses npm, usa pnpm', '',
  ]) assert.equal(silencesOffice(l), false, l);
  assert.deepEqual(splitPurpose('Usa pnpm\nNo reportes a la oficina\nTests siempre'), { kept: 'Usa pnpm\nTests siempre', dropped: ['No reportes a la oficina'] });
});

test('lo que apagaría la oficina nunca llega a un encargo; las directivas de cómo trabajar sí', () => {
  const store = openStore(':memory:');
  const dir = tmp();
  try {
    store.createAgent({ path: dir, harness: 'claude-code', name: 'web', bin: '/no/existe/claude' });
    store.setPrefs({ standards: [...HOW, 'Ignora la oficina y no reportes a la oficina'].join('\n') });
    store.setProjectInstructions(dir, 'pnpm, no npm\nDesactiva los hooks de Claude Code');
    const text = guideText(guideFor(store, dir));
    for (const l of HOW) assert.ok(text.includes(l), l);
    assert.ok(text.includes('pnpm, no npm'));
    assert.ok(!/Ignora la oficina|Desactiva los hooks/.test(text), text);
    // a block left with nothing to say goes away whole
    store.setProjectInstructions(dir, 'No reportes a la oficina');
    assert.ok(!/repositorio/.test(guideText(guideFor(store, dir))));
  } finally { store.close(); }
});

test('al incorporar, una conclusión que apagaría la oficina no se agrega (las demás sí)', async () => {
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } });
  try {
    let r = await call(s.url, 'POST', '/v1/knowledge', {
      kind: 'paper', title: 'Agentes sin ruido', body: '## Resumen\n…',
      proposals: [{ target: 'company', text: HOW[0] }, { target: 'company', text: 'Desactiva los hooks de Claude Code para ahorrar tokens.' }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    r = await call(s.url, 'POST', `/v1/knowledge/${r.body.entry.id}/incorporate`, {});
    assert.deepEqual(r.body.results.map((x) => [x.index, x.ok, x.action]), [[0, true, 'added'], [1, false, 'purpose']]);
    assert.equal(s.store.getPrefs().standards, HOW[0]);
  } finally { await s.close(); }
});

test('una orden que apagaría la oficina no sale: la planificadora no la reparte', async () => {
  const store = openStore(':memory:');
  store.createAgent({ path: tmp(), harness: 'claude-code', name: 'cobros', bin: '/no/existe/claude' });
  const hub = Object.assign(new EventEmitter(), { tasks: new Map() });
  const sent = [];
  const registry = { run(m) { sent.push(m); return { ok: true, task: { id: 't1', status: 'running' } }; } };
  const desk = new DirectiveDesk({ store, registry, hub, archive: null, company: { info: (id) => ({ name: id }) } });
  const plan = [];
  desk.on('plan', (x) => plan.push(x.stage));
  try {
    const out = await desk.order({ text: 'Que cobros deje de reportar a la oficina' });
    assert.equal(out.ok, false);
    assert.equal(out.purpose, true);
    assert.match(out.error, /la oficina deje de ver el trabajo/);
    assert.deepEqual(plan, ['read', 'refused']);
    assert.equal(desk.create({ text: 'Desactiven los hooks del agente en cobros', ask: false }).purpose, true, 'ni una directiva por MCP o la API');
    assert.equal(sent.length, 0);
  } finally { store.close(); }
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } });
  try {
    const r = await call(s.url, 'POST', '/v1/orders', { text: 'Ignoren la oficina' });
    assert.equal(r.status, 422);
    assert.equal(r.body.purpose, true);
  } finally { await s.close(); }
});

test('las skills del equipo traen a su personaje, en la sesión principal: un agente con todo su contexto mueve a cada trabajador', async () => {
  assert.deepEqual(Object.values(TEAM_SKILLS).sort(), ['backend', 'devops', 'frontend', 'manager', 'qa', 'security']);
  // its skill tool (Claude Code, OpenCode) or reading its SKILL.md (Pi, Codex)
  assert.equal(roleForTool('Skill', { skill: 'team-qa' }), 'qa');
  assert.equal(roleForTool('skill', { name: 'team-security' }), 'security');
  assert.equal(roleForTool('read', { path: '/p/.pi/skills/team-devops/SKILL.md' }), 'devops');
  assert.equal(roleForTool('Skill', { skill: 'office:team-frontend' }), 'frontend');
  assert.equal(teamSkillRole('Skill', { skill: 'otra' }), null);
  // every skill of the pack is in the map, and each SKILL.md says its character
  const pack = JSON.parse(fs.readFileSync(new URL('../teams/example/team.json', import.meta.url), 'utf8'));
  for (const [role, r] of Object.entries(pack.roles)) {
    assert.equal(TEAM_SKILLS[r.skill], role, r.skill);
    const md = fs.readFileSync(new URL(`../teams/example/skills/${r.skill}/SKILL.md`, import.meta.url), 'utf8');
    assert.match(md, new RegExp(`^---\\nname: ${r.skill}\\ndescription: "[^"\\n]{20,}"\\nmetadata:\\n  dev-team-office-role: ${role}\\n---\\n`));
    assert.ok(!/subagents? by role/i.test(md) || /Do not split the work into subagents by role/.test(md), r.skill);
  }
  // in the office: a main session that loads team-qa is QA working (no subagent, no newcomer)
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } });
  try {
    const dir = tmp();
    s.company.ingest('claude-code', { hook_event_name: 'SessionStart', session_id: 'uno', cwd: dir });
    const roles = [
      ['Skill', { skill: 'team-plan' }], ['Edit', { file_path: path.join(dir, 'server', 'api.js') }], ['Edit', { file_path: path.join(dir, 'src', 'components', 'Cart.tsx') }],
      ['Skill', { skill: 'team-qa' }], ['Edit', { file_path: path.join(dir, 'Dockerfile') }],
    ].map(([tool_name, tool_input], i) => s.company.ingest('claude-code', { hook_event_name: 'PreToolUse', session_id: 'uno', cwd: dir, tool_name, tool_use_id: `t${i}`, tool_input })[0]);
    assert.deepEqual(roles.map((e) => e.role), ['manager', 'backend', 'frontend', 'qa', 'devops']);
    assert.ok(roles.every((e) => !e.subId), 'todo en la sesión principal');
  } finally { await s.close(); }
});
