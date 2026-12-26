// The models HUD (public/models-hud.js): what it shows while work is running, and that it goes away when
// nothing is running (no stale session, no active-profile fallback keeping it on screen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelsInUse, HUD_STALE_MS } from '../public/models-hud.js';

test('el contador de modelos: sólo lo que está en marcha; terminado el turno, se va', () => {
  const now = 10_000_000;
  const active = { id: 'pi-1', source: 'Pi', model: 'opencode-go/claude-haiku-5-5', inTurn: true, lastAt: now - 1000 };
  const done = { id: 'claude-1', source: 'Claude Code', model: 'sonnet', inTurn: false, lastAt: now - 1000 };
  const stale = { id: 'pi-2', source: 'Pi', model: 'viejo', inTurn: true, lastAt: now - HUD_STALE_MS - 1 };
  const office = { id: 'office', source: 'Oficina', model: 'no', inTurn: true, lastAt: now };
  assert.deepEqual(modelsInUse({ sessions: [office, done, stale, active], now }), [['Pi', 'opencode-go/claude-haiku-5-5']]);
  // a turn that ends leaves nothing: the HUD hides
  assert.deepEqual(modelsInUse({ sessions: [{ ...active, inTurn: false }], now }), []);
  // running tasks and pipeline stages count while they run
  assert.deepEqual(modelsInUse({
    tasks: [{ status: 'running', agent: 'Claude Code', model: 'opus' }, { status: 'done', agent: 'Claude Code', model: 'sonnet' }],
    runs: [{ status: 'running', stages: [{ status: 'running', role: 'Diego', model: 'openai/gpt-x' }, { status: 'done', role: 'Marta', model: 'no' }] }],
    now,
  }), [['Claude Code', 'opus'], ['Diego', 'openai/gpt-x']]);
  // same person and model once; at most five lines
  const many = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, source: `A${i}`, model: i === 1 ? 'm0' : `m${i}`, inTurn: true, lastAt: now - i }));
  many[0].source = 'A1'; many[0].model = 'm0';
  const lines = modelsInUse({ sessions: many, now });
  assert.equal(lines.length, 5);
  assert.equal(lines.filter(([who, model]) => who === 'A1' && model === 'm0').length, 1);
});
