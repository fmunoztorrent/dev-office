// The check of what is about to be published (.agents/skills/antes-de-subir): it finds what is only yours, never prints
// it, and looks at each commit by itself. In a repository of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { forbidden, leaksIn } from '../.agents/skills/antes-de-subir/scripts/leaks.mjs';

const SCRIPT = path.join(import.meta.dirname, '../.agents/skills/antes-de-subir/scripts/leaks.mjs');
// (in pieces: this file is published too)
const KEY = `gh${'p_'}${'a1'.repeat(18)}`, MAIL = ['alguien', 'gmail.com'].join('@');

test('reconoce una clave, tu carpeta y un correo, y no se asusta con lo normal', () => {
  const me = { home: '/home/ana', email: 'ana@empresa.test' };
  assert.deepEqual(leaksIn(`x = "${KEY}"`, me), ['una clave']);
  assert.deepEqual(leaksIn('cd /home/ana/cosas', me), ['tu carpeta personal']);
  assert.deepEqual(leaksIn(`escribe a ${MAIL}`, me), ['un correo']);
  assert.deepEqual(leaksIn('Ana@Empresa.test', me), ['un correo']);
  for (const ok of ['/home/anabel/x', '~/.dev-team-office', 'noreply@anthropic.com', 'sk-corta']) assert.deepEqual(leaksIn(ok, me), [], ok);
  for (const f of ['.env', 'a/office.db', 'office.db-wal', '.claude/x.json', 'k.pem']) assert.ok(forbidden(f), f);
  for (const f of ['public/keys-ui.js', 'docs/database.md']) assert.ok(!forbidden(f), f);
});

test('mira cada commit, lo nuevo y el texto de un PR; dice dónde, nunca el valor', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-leaks-'));
  try {
    const git = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x.test', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, stdio: 'pipe' });
    const run = (...a) => { const r = spawnSync(process.execPath, [SCRIPT, ...a], { cwd: dir, encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr }; };
    const write = (f, s) => fs.writeFileSync(path.join(dir, f), s);
    assert.equal(run().code, 1, 'si no puede mirar, no se sube');
    git('init', '-q'); write('a.txt', 'hola\n'); git('add', 'a.txt'); git('commit', '-qm', 'uno');
    assert.equal(run().code, 0);
    write('a.txt', `hola\n${KEY}\n`); git('commit', '-qam', 'dos');
    write('a.txt', 'hola\n'); git('commit', '-qam', 'la quité');
    const later = run();
    assert.equal(later.code, 1, 'quitarla después no la saca de la historia');
    assert.match(later.text, /a\.txt:2 · una clave/);
    assert.ok(!later.text.includes(KEY));
    write('pr.md', `Listo\n${MAIL}\n`);
    const pr = run('--text', 'pr.md');
    assert.deepEqual([pr.code, /pr\.md:2 · un correo/.test(pr.text), pr.text.includes(MAIL)], [1, true, false]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
