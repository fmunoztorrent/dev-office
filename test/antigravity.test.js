// Antigravity: its lifecycle hooks (camelCase payloads, toolCall, update_steps, invoke_subagent...)
// reach the office, and its hook always prints {} on stdout without breaking the agent.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { adapt } from '../server/adapters.js';
import { Office } from '../server/office.js';
import { startServer } from '../server/server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(here, '..', 'integrations', 'antigravity', 'hook.mjs');
const runHook = (env, input) => new Promise((resolve, reject) => {
  const child = execFile(process.execPath, [HOOK], { env }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  child.stdin.end(input);
});
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-agy-')));

test('el adaptador de Antigravity traduce sus herramientas y eventos a los de la oficina', () => {
  const b = { conversationId: 'ag-1', workspacePaths: ['/p'], cwd: '/p' };
  const [start] = adapt('antigravity', { ...b, hookEventName: 'SessionStart', modelName: 'auto' });
  assert.deepEqual([start.kind, start.session, start.cwd, start.text], ['session_start', 'ag-1', '/p', 'auto']);

  const [task] = adapt('antigravity', { ...b, hookEventName: 'PreInvocation', invocationNum: 1, lastUserInput: 'Agregar login' });
  assert.deepEqual([task.kind, task.text], ['task', 'Agregar login']);
  assert.deepEqual(adapt('antigravity', { ...b, hookEventName: 'PreInvocation', invocationNum: 2, lastUserInput: 'Agregar login' }), []);
  assert.deepEqual(adapt('antigravity', { ...b, hookEventName: 'PostInvocation' }), []);

  const [bash] = adapt('antigravity', { ...b, hookEventName: 'PreToolUse', toolCall: { id: 't1', name: 'run_command', args: { CommandLine: 'npm test' } } });
  assert.deepEqual([bash.kind, bash.tool, bash.input.command, bash.toolUseId], ['tool_start', 'Bash', 'npm test', 't1']);

  const [editStart, editEnd] = adapt('antigravity', { ...b, hookEventName: 'PostToolUse', toolCall: { id: 't2', name: 'edit_file', args: { Path: '/p/src/api.js' } } });
  assert.deepEqual([editStart.kind, editStart.tool, editStart.input.file_path], ['tool_start', 'Edit', '/p/src/api.js']);
  assert.deepEqual([editEnd.kind, editEnd.tool, editEnd.input.file_path, editEnd.ok], ['tool_end', 'Edit', '/p/src/api.js', true]);

  const [write] = adapt('antigravity', { ...b, hookEventName: 'PreToolUse', toolCall: { id: 't3', name: 'write_file', args: { Path: '/p/src/new.js' } } });
  assert.deepEqual([write.kind, write.tool, write.input.file_path], ['tool_start', 'Write', '/p/src/new.js']);

  const [readStart, readEnd] = adapt('antigravity', { ...b, hookEventName: 'PostToolUse', toolCall: { id: 't4', name: 'read_file', args: { Path: '/p/README.md' } }, error: 'ENOENT' });
  assert.equal(readStart.kind, 'tool_start');
  assert.deepEqual([readEnd.kind, readEnd.tool, readEnd.input.file_path, readEnd.ok, readEnd.text], ['tool_end', 'Read', '/p/README.md', false, 'ENOENT']);

  const [planStart, planEnd] = adapt('antigravity', { ...b, hookEventName: 'PostToolUse', toolCall: { id: 't5', name: 'update_steps', args: { steps: [{ title: 'Tests', status: 'done' }, { title: 'API', status: 'in_progress' }] } } });
  assert.deepEqual(planStart.input.todos, [{ content: 'Tests', status: 'completed' }, { content: 'API', status: 'in_progress' }]);
  assert.equal(planEnd.kind, 'tool_end');

  const [subStart, subEnd] = adapt('antigravity', { ...b, hookEventName: 'PostToolUse', toolCall: { id: 't6', name: 'invoke_subagent', args: { TypeName: 'research', Role: 'Codebase Explorer', Prompt: 'Inspect auth' } } });
  assert.deepEqual([subStart.kind, subStart.tool, subStart.input.subagent_type, subStart.input.description], ['tool_start', 'Task', 'research', 'Codebase Explorer']);
  assert.equal(subEnd.kind, 'tool_end');

  const [ask] = adapt('antigravity', { ...b, hookEventName: 'PreToolUse', toolCall: { id: 't7', name: 'ask_question', args: { questions: [{ question: '¿Seguimos?' }] } } });
  assert.deepEqual([ask.kind, ask.tool, ask.input.question], ['tool_start', 'AskUserQuestion', '¿Seguimos?']);

  const [stop] = adapt('antigravity', { ...b, hookEventName: 'Stop' });
  assert.deepEqual([stop.kind, stop.error], ['turn_end', undefined]);
  const [stopErr] = adapt('antigravity', { ...b, hookEventName: 'Stop', error: 'rate limit' });
  assert.deepEqual([stopErr.kind, stopErr.error], ['turn_end', 'rate limit']);

  // In the office via PostToolUse: update_steps goes to the board, npm test to QA, errors increment s.errors, ask_question sets waiting.
  const o = new Office();
  o.ingest('antigravity', { ...b, hookEventName: 'SessionStart', modelName: 'auto' });
  o.ingest('antigravity', { ...b, hookEventName: 'PostToolUse', toolCall: { id: 's1', name: 'update_steps', args: { steps: [{ title: 'Tests', status: 'pending' }] } } });
  assert.deepEqual(o.sessions.get('ag-1').todos.map((x) => x.content), ['Tests']);
  const [run] = o.ingest('antigravity', { ...b, hookEventName: 'PostToolUse', toolCall: { id: 's2', name: 'run_command', args: { CommandLine: 'npm test' } } });
  assert.equal(run.role, 'qa');
  o.ingest('antigravity', { ...b, hookEventName: 'PostToolUse', toolCall: { id: 's3', name: 'run_command', args: { CommandLine: 'npm test' } }, error: 'exit 1' });
  assert.equal(o.sessions.get('ag-1').errors, 1);
  assert.ok(o.sessions.get('ag-1').tools >= 2);
  o.ingest('antigravity', { ...b, hookEventName: 'PreToolUse', toolCall: { id: 's4', name: 'invoke_subagent', args: { TypeName: 'research', Role: 'Backend API', Prompt: 'Check routes' } } });
  assert.equal(o.sessions.get('ag-1').subagents.length, 1);
  o.ingest('antigravity', { ...b, hookEventName: 'PreToolUse', toolCall: { id: 's5', name: 'ask_question', args: { questions: [{ question: '¿Aprobar?' }] } } });
  assert.equal(o.sessions.get('ag-1').status, 'waiting');
});

test('el hook de Antigravity reenvía el evento a la oficina y responde {} en stdout; dentro de btw no reporta nada', async () => {
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false });
  const dir = tmp();
  const env = { ...process.env, DEV_TEAM_OFFICE_URL: server.url, DEV_TEAM_OFFICE_SOCKET: path.join(dir, 'no.sock') };
  try {
    const out = await runHook(env, JSON.stringify({ conversationId: 'ag-2', cwd: dir, hookEventName: 'PreInvocation', invocationNum: 1, lastUserInput: 'Cupones', transcriptPath: '/x', artifactDirectoryPath: '/y' }));
    assert.equal(out.trim(), '{}', 'siempre imprime {} para el contrato de Antigravity');
    const s = server.company.session('ag-2');
    assert.equal(s.source, 'antigravity');
    assert.equal(s.title, 'Cupones');
    const btwOut = await runHook({ ...env, DEV_TEAM_OFFICE_BTW: '1' }, JSON.stringify({ conversationId: 'ag-3', cwd: dir, hookEventName: 'SessionStart' }));
    assert.equal(btwOut.trim(), '{}');
    assert.equal(server.company.session('ag-3'), null);
    // Without an office: exits with 0 and still returns {}.
    const offOut = await runHook({ ...env, DEV_TEAM_OFFICE_URL: 'http://127.0.0.1:9' }, '{"conversationId":"x","hookEventName":"Stop"}');
    assert.equal(offOut.trim(), '{}');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    await server.close();
  }
});
