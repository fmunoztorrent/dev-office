// The AGENT's part (integrations/common/devteam.mjs): project, pipelines and their execution
// inside the session. The office does not take part.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as lib from '../integrations/common/devteam.mjs';
import { errementariProject } from './fixtures/harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE = path.join(here, '..', 'examples', 'tienda');
const FAKE_CLAUDE = path.join(here, 'fixtures', 'fake-claude.mjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dto-lib-'));

test('frontmatter de agentes (Pi, Claude, OpenCode)', () => {
  const a = lib.parseAgentFile('---\nname: tester\ndescription: "Escribe tests"\nmodel: anthropic/claude-haiku-5-5\ntools:\n  - read\n  - bash\n---\nEres QA.\n', 'tester.md');
  assert.deepEqual([a.name, a.description, a.model, a.tools, a.prompt], ['tester', 'Escribe tests', 'anthropic/claude-haiku-5-5', ['read', 'bash'], 'Eres QA.']);
  assert.equal(lib.parseAgentFile('sin frontmatter', '/x/revisor.md').name, 'revisor');
});

test('rol declarado en el frontmatter: el harness manda sobre las tablas heredadas', () => {
  // the agent file may declare its role; without a declared role it stays undefined
  const conRol = lib.parseAgentFile('---\nname: custom-reviewer\nrole: qa\n---\nRevisa.\n', 'custom-reviewer.md');
  const sinRol = lib.parseAgentFile('---\nname: custom-reviewer\n---\nRevisa.\n', 'custom-reviewer.md');
  assert.equal(conRol.role, 'qa');
  assert.equal(sinRol.role, undefined);

  // the declared role wins over the legacy table
  assert.equal(lib.roleOfAgent('custom-reviewer', 'qa'), 'qa');
  assert.equal(lib.roleOfAgent('architect', 'qa'), 'qa'); // not the table's
  // a retired role declared (designer, tl…) is the role that does its work now
  assert.equal(lib.roleOfAgent('architect', 'designer'), 'frontend');
  // without a declared role the legacy table is still used (optional second parameter)
  assert.equal(lib.roleOfAgent('architect'), 'backend');
  assert.equal(lib.roleOfAgent('custom-reviewer'), null);
  // a declared role that cannot be normalized returns null: it is not replaced by the table
  assert.equal(lib.roleOfAgent('architect', 'not-a-role'), null);
  assert.equal(lib.roleOfAgent('power-sync', 'not-a-role'), null);
  assert.equal(lib.roleOfAgent('custom-reviewer', 'not-a-role'), null);
});

test('los roles que ya no están (PO, analista, TL, diseñadora): su trabajo es del manager, el backend o el frontend', () => {
  assert.deepEqual(lib.ROLE_IDS, ['manager', 'qa', 'backend', 'frontend']);
  assert.deepEqual(lib.RETIRED, { po: 'manager', analyst: 'manager', tl: 'backend', designer: 'frontend' });
  assert.equal(lib.roleOfAgent('story-writer', 'po'), 'manager');
  assert.equal(lib.roleOfAgent('product-owner'), 'manager');
  assert.equal(lib.roleOfAgent('sdd-proposal'), 'manager');
  assert.equal(lib.roleFromText('Escribe las historias de usuario y prioriza el backlog'), 'manager');
  assert.equal(lib.agentRole('tech-lead'), 'backend');
  assert.equal(lib.agentRole('ux'), 'frontend');
  assert.ok(!lib.AGENT_ROLE_IDS.includes('po') && !lib.AGENT_ROLE_IDS.includes('tl'));
  const { stages, issues } = lib.resolvePipeline('p', { stages: [{ id: 'criterios', role: 'po' }, { id: 'diseno', role: 'tl' }] }, { roles: { tl: { agent: 'architect' } } });
  assert.deepEqual(issues, ['diseno: no encuentro el agente "architect"'], 'sólo falta su archivo: el rol se entendió');
  assert.deepEqual([stages[0].role, stages[0].phase], ['manager', 'planifica'], 'con la fase del manager');
  assert.deepEqual([stages[1].role, stages[1].agent], ['backend', 'architect'], 'un team.json de antes sigue sirviendo');
});

test('roleOfAgent: un rol declarado gana, y uno que no se puede normalizar NO cae en la heurística', () => {
  // declared and normalizable: it wins even if the name says nothing about the role
  assert.equal(lib.roleOfAgent('power-sync', 'backend'), 'backend');
  // declared but broken (misspelled): null, without guessing from the name or the tables
  assert.equal(lib.roleOfAgent('power-sync', 'bakend'), null);
  assert.equal(lib.roleOfAgent('backend', 'bakend'), null); // a descriptive name does not rescue it either
  // without a declaration: the legacy heuristic still applies
  assert.equal(lib.roleOfAgent('architect'), 'backend');
  assert.equal(lib.roleOfAgent('power-sync'), null);
});

test('detectHarness: los roles declarados en los agentes llegan al mapa de roles', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, '.claude', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude', 'agents', 'custom-reviewer.md'), '---\nname: custom-reviewer\nrole: qa\n---\nRevisa.\n');
  fs.writeFileSync(path.join(dir, '.claude', 'agents', 'architect.md'), '---\nname: architect\nrole: designer\n---\nDiseña.\n');
  const { roles } = lib.detectHarness(dir);
  assert.deepEqual([roles['custom-reviewer'], roles.architect], ['qa', 'frontend']);
});

test('detectHarness: un rol declarado roto queda fuera del mapa y se reporta en roleIssues', () => {
  // isolates home: os.homedir() honors $HOME, so the real user's agents do not get in
  const previousHome = process.env.HOME;
  process.env.HOME = tmp();
  try {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, '.claude', 'agents'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.claude', 'agents', 'power-sync.md'), '---\nname: power-sync\nrole: bakend\n---\nSincroniza.\n');
    fs.writeFileSync(path.join(dir, '.claude', 'agents', 'signal-relay.md'), '---\nname: signal-relay\nrole: backend\n---\nRetransmite.\n');
    const { roles, roleIssues } = lib.detectHarness(dir);
    // the broken one is not guessed: neither by its name nor by the legacy tables
    assert.equal(roles['power-sync'], undefined);
    // the well-declared sibling does get in, mapped to its character
    assert.equal(roles['signal-relay'], 'backend');
    // and it is reported exactly once, mentioning the declared value
    assert.equal(roleIssues.length, 1);
    assert.match(roleIssues[0], /bakend/);
    // clean: roleIssues is always an array, even if there is nothing to report
    assert.ok(Array.isArray(lib.detectHarness(tmp()).roleIssues));
    assert.deepEqual(lib.detectHarness(tmp()).roleIssues, []);
  } finally {
    process.env.HOME = previousHome;
  }
});

test('hasDeclaredRole: sólo un valor real cuenta como rol declarado', () => {
  assert.deepEqual([undefined, null, '', '   ', 'qa'].map(lib.hasDeclaredRole), [false, false, false, false, true]);
});

test('parseAgentFile: distingue rol ausente, en blanco y con valor', () => {
  const role = (fm) => lib.parseAgentFile(`---\n${fm}\n---\nx\n`, 'power-sync.md').role;
  // without the key: there is no declaration
  assert.equal(role('name: power-sync'), undefined);
  // key present but empty: an attempt without a value stays '' (not undefined)
  assert.equal(role('name: power-sync\nrole:'), '');
  assert.equal(role('name: power-sync\nrole: ""'), '');
  // with a value: returned as is
  assert.equal(role('name: power-sync\nrole: qa'), 'qa');
});

test('detectHarness: un rol en blanco cae en la heurística y se reporta en roleIssues', () => {
  const previousHome = process.env.HOME;
  process.env.HOME = tmp();
  try {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, '.claude', 'agents'), { recursive: true });
    // the blank role does not replace the heuristic: the name resolves it, but it is reported
    fs.writeFileSync(path.join(dir, '.claude', 'agents', 'architect.md'), '---\nname: architect\nrole:\n---\nDiseña.\n');
    const { roles, roleIssues } = lib.detectHarness(dir);
    assert.equal(roles.architect, 'backend');
    assert.equal(roleIssues.length, 1);
    assert.match(roleIssues[0], /en blanco/);
  } finally {
    process.env.HOME = previousHome;
  }
});

test('el proyecto de ejemplo: equipo, agentes de cada harness y pipelines resueltos', () => {
  const p = lib.loadProject(EXAMPLE);
  assert.equal(p.name, 'Tienda (ejemplo)');
  assert.deepEqual(p.errors, []);
  const tdd = p.pipelines.find((x) => x.id === 'feature-tdd');
  assert.deepEqual(tdd.issues, []);
  const [diseno, , , , review] = tdd.stages;
  assert.equal(diseno.agent, 'architect');
  assert.equal(diseno.model, 'anthropic/claude-opus-5-5'); // from the role in team.json
  assert.match(diseno.agentPrompt, /\S/); // the persona comes from .pi/agents/architect.md
  assert.deepEqual([review.harness, review.agent, review.native, review.model], ['claude-code', 'code-reviewer', true, 'opus']);
  // "model": false = the session's model (a profile does not change it; null would be "the profile's")
  assert.ok(p.pipelines.find((x) => x.id === 'subagentes-pi').stages.every((s) => s.model === false));
  // what is announced to the office carries no prompts or personas
  const entry = lib.catalogEntry(p);
  assert.equal(entry.pipelines.length, 3);
  assert.equal(JSON.stringify(entry).includes('agentPrompt'), false);
});

test('valida dependencias, ciclos, roles y bucles', () => {
  const { issues } = lib.resolvePipeline('x', { stages: [
    { id: 'a', role: 'tl', needs: ['c'] }, { id: 'b', role: 'mago', needs: ['a'] }, { id: 'c', role: 'qa', needs: ['b'], onFail: { goto: 'zz' } }, { id: 'd', needs: ['nada'] },
  ] });
  assert.ok(issues.some((i) => /ciclo/.test(i)));
  assert.ok(issues.some((i) => /rol desconocido "mago"/.test(i)));
  assert.ok(issues.some((i) => /onFail.goto "zz" no existe/.test(i)));
  assert.ok(issues.some((i) => /depende de "nada"/.test(i)));
  assert.ok(issues.every((i) => typeof i === 'string'));
  assert.deepEqual(lib.resolvePipeline('y', { stages: [] }).issues, ['el pipeline no tiene etapas']);
});

/** Runs a pipeline as an agent would: each stage returns outputs[id] (or "<id> ok"). */
async function drive(pipelineRaw, { outputs = {}, gates = {}, onPrompt } = {}) {
  const pipeline = lib.resolvePipeline('p', pipelineRaw);
  const events = [], statuses = [], prompts = [];
  let gateCalls = 0;
  const exec = async (cmd) => { gateCalls++; const g = gates[cmd]; return { passed: typeof g === 'function' ? g(gateCalls) : !!g, tail: `salida de ${cmd}` }; };
  const run = new lib.PipelineRun({ id: 'r1', project: { dir: os.tmpdir(), name: 'Demo' }, pipeline, task: 'Cupones', report: (e) => events.push(e), onStatus: (s) => statuses.push(s), exec });
  let step = run.start();
  while (step.action === 'prompt') {
    prompts.push({ id: step.stage.id, prompt: step.prompt });
    onPrompt?.(run, step);
    if (run.status !== 'running') break;
    step = await run.advance(outputs[step.stage.id] ?? `${step.stage.id} ok`);
  }
  return { run, step, events, statuses, prompts };
}

test('PipelineRun: orden por dependencias, contexto entre etapas y fases para la oficina', async () => {
  const { step, events, prompts, statuses } = await drive({ name: 'Demo', stages: [
    { id: 'plan', name: 'Plan', role: 'manager', phase: 'arquitectura', agent: 'architect' },
    { id: 'api', name: 'API', role: 'backend', needs: ['plan'], prompt: 'Implementa {{task}} según:\n{{plan.output}}' },
    { id: 'qa', name: 'QA', role: 'qa', phase: 'verifica', needs: ['api'] },
  ] }, { outputs: { plan: 'usar tabla coupons' } });
  assert.equal(step.action, 'done');
  assert.deepEqual(prompts.map((p) => p.id), ['plan', 'api', 'qa']);
  assert.match(prompts[0].prompt, /^\[Dev Team Office · etapa 1\/3\]/);
  assert.match(prompts[1].prompt, /Implementa Cupones según:\nusar tabla coupons/);
  assert.match(prompts[2].prompt, /### API \(Backend\)\napi ok/); // the previous stage's output
  // the office sees: the task, who each subagent is, each phase with its handover and the end
  assert.deepEqual(events.filter((e) => e.kind === 'phase').map((e) => [e.role, e.phase, e.from]), [['manager', 'arquitectura', undefined], ['backend', 'implementa', 'manager'], ['qa', 'verifica', 'backend']]);
  assert.deepEqual(events.find((e) => e.kind === 'agent_roles').roles, { architect: 'manager' });
  assert.equal(events.at(-1).kind, 'done'); // the end goes last (after the board)
  assert.deepEqual(statuses.at(-1).stages.map((s) => s.status), ['done', 'done', 'done']);
  assert.equal(statuses.at(-1).status, 'done');
});

test('PipelineRun: RED debe fallar, GREEN debe pasar y si no vuelve a implementar', async () => {
  const { step, prompts, events, run } = await drive({ name: 'TDD', stages: [
    { id: 'red', role: 'qa', phase: 'red', check: { run: 'npm test', expect: 'fail' } },
    { id: 'impl', role: 'backend', needs: ['red'] },
    { id: 'green', role: 'qa', phase: 'green', needs: ['impl'], check: { run: 'npm test', expect: 'pass' }, onFail: { goto: 'impl', max: 2 } },
  ] }, { gates: { 'npm test': (n) => n >= 3 } }); // 1º (RED) falla bien, 2º (GREEN) falla, 3º pasa
  assert.equal(step.action, 'done');
  assert.deepEqual(prompts.map((p) => p.id), ['red', 'impl', 'green', 'impl', 'green']);
  assert.match(prompts[3].prompt, /El intento anterior no pasó\. Corrige esto:\n`npm test` falló:\nsalida de npm test/);
  assert.match(prompts[0].prompt, /debe FALLAR/);
  assert.deepEqual(events.filter((e) => e.kind === 'stage_end').map((e) => e.ok), [true, true, false, true, true]);
  assert.equal(run.stage('impl').attempts, 2);
  // the gate shows up as a Bash by the role on duty
  assert.ok(events.some((e) => e.kind === 'tool_start' && e.tool === 'Bash' && e.role === 'qa'));
});

test('PipelineRun: sin más reintentos falla; un RED que pasa no sirve; cancelar detiene todo', async () => {
  let r = await drive({ stages: [
    { id: 'impl', role: 'backend' },
    { id: 'green', role: 'qa', needs: ['impl'], check: { run: 't', expect: 'pass' }, onFail: { goto: 'impl', max: 1 } },
  ] }, { gates: { t: false } });
  assert.equal(r.step.action, 'failed');
  assert.match(r.step.reason, /falló/);
  assert.equal(r.statuses.at(-1).status, 'failed');

  r = await drive({ stages: [{ id: 'red', role: 'qa', check: { run: 't', expect: 'fail' } }] }, { gates: { t: true } });
  assert.match(r.step.reason, /pasó, y en esta etapa debía fallar/);

  r = await drive({ stages: [{ id: 'a', role: 'tl' }, { id: 'b', role: 'backend', needs: ['a'] }] }, { onPrompt: (run) => run.cancel() });
  assert.equal(r.run.status, 'cancelled');
  assert.deepEqual(r.run.stages.map((s) => s.status), ['cancelled', 'skipped']);
  assert.match(r.events.at(-1).text, /cancelado/);

  r = await drive({ stages: [{ id: 'a', needs: ['a'] }] });
  assert.equal(r.step.action, 'failed'); // a pipeline with errors does not start
  assert.equal(r.prompts.length, 0);
});

test('PipelineRun se guarda y se retoma (el hook de Claude vive un proceso por evento)', async () => {
  const pipeline = lib.resolvePipeline('p', { stages: [{ id: 'a', role: 'tl' }, { id: 'b', role: 'backend', needs: ['a'] }] });
  const run = new lib.PipelineRun({ id: 'r9', project: { dir: '/x', name: 'X' }, pipeline, task: 'T' });
  run.start();
  const state = JSON.parse(JSON.stringify(run.toJSON()));
  const again = lib.PipelineRun.restore(state, {});
  const step = await again.advance('A listo');
  assert.equal(step.stage.id, 'b');
  assert.match(step.prompt, /A listo/);
  assert.equal((await again.advance('B listo')).action, 'done');
});

test('transcript de Claude: última respuesta y modelo; ¿la etapa pide el mismo modelo?', () => {
  const file = path.join(tmp(), 't.jsonl');
  fs.writeFileSync(file, [
    { type: 'user', message: { content: 'hola' } },
    { type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Plan listo' }, { type: 'tool_use', id: 'x' }] } },
    { type: 'assistant', message: { model: '<synthetic>', content: [{ type: 'tool_use', id: 'y' }] } },
  ].map((x) => JSON.stringify(x)).join('\n'));
  assert.equal(lib.lastAssistantText(file), 'Plan listo');
  assert.equal(lib.lastAssistantModel(file), 'claude-opus-5-5');
  assert.equal(lib.lastAssistantText('/no/existe'), '');
  assert.ok(lib.sameModel('opus', 'claude-opus-5-5'));
  assert.ok(lib.sameModel('anthropic/claude-opus-5-5', 'claude-opus-5-5'));
  assert.ok(!lib.sameModel('sonnet', 'claude-opus-5-5'));
  assert.ok(!lib.sameModel('opus', ''));
});

test('claudeChild: etapa con otro modelo como `claude -p --model`, sin el prefijo del proveedor', async () => {
  const log = path.join(tmp(), 'claude.log');
  process.env.FAKE_CLAUDE_LOG = log;
  try {
    const res = await lib.claudeChild({ prompt: 'Revisa', model: 'anthropic/claude-sonnet-5-5', agent: 'code-reviewer', cwd: os.tmpdir(), bin: FAKE_CLAUDE, env: { DEV_TEAM_OFFICE_SESSION_ALIAS: 'c1' } });
    assert.deepEqual(res, { ok: true, output: 'hecho con claude-sonnet-5-5 como code-reviewer' });
    const call = JSON.parse(fs.readFileSync(log, 'utf8'));
    assert.deepEqual([call.model, call.agent, call.alias, call.prompt], ['claude-sonnet-5-5', 'code-reviewer', 'c1', 'Revisa']);
    assert.ok(call.args.includes('acceptEdits'));
    process.env.FAKE_CLAUDE_FAIL = '1';
    const bad = await lib.claudeChild({ prompt: 'x', model: 'opus', cwd: os.tmpdir(), bin: FAKE_CLAUDE });
    assert.equal(bad.ok, false);
    assert.match(bad.output, /algo salió mal/);
  } finally {
    delete process.env.FAKE_CLAUDE_LOG;
    delete process.env.FAKE_CLAUDE_FAIL;
  }
});

test('detectHarness: el pipeline que trae el harness del proyecto (Errementari, comandos, .devteam)', () => {
  const dir = errementariProject();
  const d = lib.detectHarness(dir);
  assert.deepEqual(d.kinds, ['Errementari 2.1.0', 'Dev Team Office']);
  assert.deepEqual(d.harnesses, ['claude-code', 'opencode']);
  const ids = d.entries.map((e) => e.id);
  for (const id of ['prompt', 'errementari:auto', 'errementari:feature', 'errementari:bugfix', 'errementari:chore', 'errementari:debug', 'claude-code:/release', 'devteam:mini']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('claude-code:/task') && !ids.includes('opencode:/task')); // /task is already Errementari's entry
  const feature = d.entries.find((e) => e.id === 'errementari:feature');
  assert.deepEqual(feature.stages.map((s) => `${s.role}:${s.phase}`), ['manager:analiza', 'backend:arquitectura', 'qa:red', 'backend:implementa', 'qa:green', 'backend:refactor', 'manager:release']);
  assert.equal(d.entries.find((e) => e.id === 'devteam:mini').needsSession, true);
  // which subagent is which character
  assert.deepEqual([d.roles.pipeline, d.roles.spec, d.roles.architect, d.roles.qa], ['manager', 'manager', 'backend', 'qa']);
  // a folder without a harness: only the direct prompt (the user's global commands are not from that folder)
  assert.deepEqual(lib.detectHarness(tmp()).entries.filter((e) => !e.label.endsWith('(global)')).map((e) => e.id), ['prompt']);
});

test('invocation y expandClaudeCommand: cómo se arranca cada entrada', () => {
  const dir = errementariProject();
  const { entries } = lib.detectHarness(dir);
  const by = (id) => entries.find((e) => e.id === id);
  assert.deepEqual(lib.invocation(by('prompt'), ' Agrega login '), { text: 'Agrega login' });
  assert.deepEqual(lib.invocation(by('errementari:bugfix'), 'el SSE no reconecta'), { text: '/task bug: el SSE no reconecta', command: 'task', args: 'bug: el SSE no reconecta' });
  assert.deepEqual(lib.invocation(by('errementari:auto'), 'Agrega login'), { text: '/task Agrega login', command: 'task', args: 'Agrega login' });
  // an already open Claude session gets the expanded command
  assert.equal(lib.expandClaudeCommand(dir, 'task', 'bug: x'), 'Classify and run the corresponding pipeline for:\n\nbug: x');
  assert.equal(lib.expandClaudeCommand(dir, 'no-existe', 'x'), null);
});

test('agentCommand: una sesión nueva sin shell y con la tarea como un solo argumento', () => {
  const evil = 'hola"; touch /tmp/pwned-dto; echo "$(whoami)';
  const node = process.execPath;
  const allows = lib.officeAllows('claude-code');
  assert.deepEqual(lib.agentCommand('claude', { text: `/task ${evil}` }, { bin: node }), { exe: node, argv: ['-p', `/task ${evil}`, '--permission-mode', 'acceptEdits', ...allows] });
  assert.deepEqual(lib.agentCommand('opencode', { text: '/task x', command: 'task', args: 'bug: x' }, { bin: node }).argv, ['run', '--command', 'task', 'bug: x']);
  assert.deepEqual(lib.agentCommand('opencode', { text: 'hola' }, { bin: node }).argv, ['run', 'hola']);
  assert.deepEqual(lib.agentCommand('pi', { text: '/architect algo' }, { bin: node, args: ['--model', 'x'] }).argv, ['-p', '--approve', '--model', 'x', '/architect algo']);
  assert.deepEqual(lib.agentCommand('claude-code', { text: 'x' }, { bin: node, args: ['--permission-mode', 'auto'] }).argv, ['-p', 'x', '--permission-mode', 'auto', ...allows]);
  assert.match(lib.agentCommand('emacs', { text: 'x' }).error, /no sé lanzar/);
  assert.match(lib.agentCommand('pi', { text: 'x' }, { bin: 'no-existe-este-comando-xyz' }).error, /no encuentro/);
});

test('una sesión de Claude que lanza la oficina puede usar las herramientas de la oficina y leer lo que su encargo le deja, sin preguntar', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-reads-')));
  try {
    const argv = lib.agentCommand('claude-code', { text: 'x', reads: [dir] }, { bin: process.execPath }).argv;
    const allowed = argv.slice(argv.indexOf('--allowedTools') + 1);
    // the tools its briefs ask for (the handoff, a loop's criteria, a resource it created, the archive)…
    for (const tool of ['handoff', 'loop_report', 'declare_resource', 'save_knowledge', 'get_architecture']) assert.ok(allowed.includes(`mcp__dev-team-office__${tool}`), tool);
    // …but never the ones that send work or change the company
    for (const tool of ['send_task', 'send_directive', 'open_pane', 'register_project', 'remove_project', 'run_my_tool']) assert.ok(!allowed.some((x) => x.endsWith(`__${tool}`)), tool);
    // reading the folders of what its artifact uses (an absolute path in Claude's rules starts with //); never writing there
    assert.ok(allowed.includes(`Read(/${dir}/**)`));
    assert.ok(!allowed.some((x) => /^(Edit|Write)\(/.test(x)));
    assert.equal(argv[1], 'x', 'the brief goes right after -p, before the list');
    // the other harnesses decide by themselves
    assert.deepEqual(lib.officeAllows('pi', [dir]), []);
    assert.deepEqual(lib.agentCommand('codex', { text: 'x', reads: [dir] }, { bin: process.execPath }).argv, ['exec', '--sandbox', 'workspace-write', 'x']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('en un pane (una terminal) los permisos de Claude van en un archivo: la línea tipeada no pasa de 1024 bytes (macOS corta lo demás)', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-settings-')));
  const reads = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-reads-')));
  try {
    const long = lib.officeAllows('claude-code', [reads]);
    assert.ok(['claude', ...long].join(' ').length > 1024, 'la forma larga no cabía en una línea tipeada');
    const args = lib.officeSettings('claude-code', [reads], dir);
    assert.equal(args[0], '--settings');
    assert.ok(['claude', ...args].join(' ').length < 300, 'la línea queda corta');
    // the same permissions, in the file
    assert.deepEqual(JSON.parse(fs.readFileSync(args[1], 'utf8')), { permissions: { allow: long.slice(1) } });
    // the same permissions reuse the same file; other ones, another
    assert.equal(lib.officeSettings('claude-code', [reads], dir)[1], args[1]);
    assert.notEqual(lib.officeSettings('claude-code', [], dir)[1], args[1]);
    assert.equal(fs.readdirSync(dir).length, 2);
    // the other harnesses: nothing
    assert.deepEqual(lib.officeSettings('pi', [reads], dir), []);
    // without a folder given, it uses a private one (not a predictable shared path)
    const own = lib.officeSettings('claude-code', [reads]);
    assert.equal(own[0], '--settings');
    const ownDir = path.dirname(own[1]);
    assert.notEqual(ownDir, path.join(os.tmpdir(), 'dev-team-office'));
    assert.equal(fs.statSync(ownDir).mode & 0o777, 0o700);
    assert.equal(fs.statSync(own[1]).mode & 0o777, 0o600);
  } finally { for (const d of [dir, reads]) fs.rmSync(d, { recursive: true, force: true }); }
});

test('perfiles de modelos: el agente arranca con el modelo del perfil y las etapas sin modelo toman el de su rol', () => {
  assert.deepEqual(lib.modelArgs('claude-code', 'anthropic/claude-opus-5-5'), ['--model', 'claude-opus-5-5']);
  assert.deepEqual(lib.modelArgs('opencode', 'opencode/big-pickle'), ['-m', 'opencode/big-pickle']);
  assert.deepEqual(lib.modelArgs('pi', 'anthropic/claude-sonnet-5-5'), ['--model', 'anthropic/claude-sonnet-5-5']);
  assert.deepEqual(lib.modelArgs('pi', null), []);
  assert.deepEqual(lib.effortArgs('claude-code', 'high'), ['--effort', 'high']);
  assert.deepEqual(lib.effortArgs('pi', 'xhigh'), ['--thinking', 'xhigh']);
  assert.deepEqual(lib.effortArgs('opencode', 'medium'), ['--variant', 'medium']);
  assert.deepEqual(lib.effortArgs('antigravity', 'max'), ['--effort', 'max']);
  assert.deepEqual(lib.effortArgs('codex', 'low'), ['-c', 'model_reasoning_effort="low"']);
  assert.deepEqual(lib.effortArgs('pi', 'nope'), []);
  assert.deepEqual(lib.effortArgs('pi', null), []);
  const cmd = lib.agentCommand('pi', { text: 'hola', model: 'x/y' }, { bin: process.execPath });
  assert.ok(cmd.argv.join(' ').includes('--model x/y'), cmd.argv.join(' '));
  assert.ok(cmd.argv.includes('--approve'), 'Pi confía en la carpeta que lanza la oficina: sin preguntar al usuario');
  assert.ok(!lib.agentCommand('pi', { text: 'hola' }, { bin: process.execPath, args: ['--no-approve'] }).argv.includes('--approve'));
  const pipeline = { stages: [{ id: 'a', role: 'qa', model: null }, { id: 'b', role: 'backend', model: null }, { id: 'c', role: 'tl', model: false }, { id: 'd', role: 'tl', model: 'mine' }].map((s) => ({ ...s, needs: [] })) };
  const run = new lib.PipelineRun({ id: 'r', project: { dir: '/p', name: 'p' }, pipeline, task: 't', models: { default: 'p/def', qa: 'p/qa' } });
  assert.deepEqual(run.stages.map((s) => s.model), ['p/qa', 'p/def', null, 'mine'], 'su rol, si no el default; el de la sesión y el propio se respetan');
});
