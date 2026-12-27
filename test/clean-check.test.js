import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'clean-check.mjs');

test('clean-check: lo que olvidaste agregar al commit falla en la copia, aunque aquí funcione; y la copia se borra', (t) => {
  const box = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-clean-')), repo = path.join(box, 'app'), tmp = path.join(box, 'tmp'), near = path.join(box, 'near');
  t.after(() => fs.rmSync(box, { recursive: true, force: true }));
  for (const d of [repo, tmp, near]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(near, 'keep.txt'), 'x');
  const git = (...a) => { const r = spawnSync('git', ['-C', repo, '-c', 'user.name=x', '-c', 'user.email=x@x.test', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  const check = (...a) => spawnSync(process.execPath, [SCRIPT, repo, ...a, '--', process.execPath, 'main.mjs'], { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp } });
  git('init', '-q');
  fs.writeFileSync(path.join(repo, 'main.mjs'), "import './part.mjs';");
  fs.writeFileSync(path.join(repo, 'part.mjs'), '');
  git('add', 'main.mjs'); git('commit', '-qm', 'uno');
  const bad = check();
  assert.notEqual(bad.status, 0);
  assert.match(bad.stdout, /1 file\(s\) are not in the commit: part\.mjs/);
  assert.match(bad.stderr, /part\.mjs/);
  git('add', 'part.mjs'); git('commit', '-qm', 'dos');
  const ok = check('--beside', near);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^✓ app [0-9a-f]{7}/m);
  assert.deepEqual(fs.readdirSync(tmp), [], 'no deja nada');
  assert.ok(fs.existsSync(path.join(near, 'keep.txt')), 'la carpeta de al lado sigue entera');
  assert.equal(check('--beside', path.join(box, 'nope')).status, 2);
});
