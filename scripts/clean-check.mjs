#!/usr/bin/env node
// Tries the last commit as whoever clones it gets it: in a copy of its own, with only what the commit has. What works on
// your computer thanks to a file you forgot to add fails here, before anyone else sees it.
//   node scripts/clean-check.mjs [folder] [--beside <folder>]... [-- <command>]      (the command: npm test)
// --beside: a folder its tests look for next to it. Exits with the command's code.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2), cut = argv.indexOf('--');
const own = cut < 0 ? argv : argv.slice(0, cut), command = cut < 0 ? ['npm', 'test'] : argv.slice(cut + 1);
const beside = [], rest = [];
while (own.length) { const a = own.shift(); if (a === '--beside') beside.push(own.shift()); else rest.push(a); }
const from = path.resolve(rest[0] || '.');
// (inside a git hook, git's own variables would point at the first repository)
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const quit = (why) => { console.error(`✗ ${why}`); process.exit(2); };
const git = (...a) => { const r = spawnSync('git', a, { encoding: 'utf8', env }); if (r.status !== 0) throw new Error((r.stderr || r.error?.message || '').trim()); return r.stdout.trim(); };

let root, sha;
try { root = git('-C', from, 'rev-parse', '--show-toplevel'); sha = git('-C', root, 'rev-parse', 'HEAD'); } catch (err) { quit(err.message); }
if (beside.some((b) => !b || !fs.existsSync(b))) quit('--beside: there is no such folder');
const left = git('-C', root, 'status', '--porcelain', '-uall').split('\n').filter(Boolean);
if (left.length) console.log(`! ${left.length} file(s) are not in the commit: ${left.slice(0, 5).map((l) => l.slice(3)).join(', ')}${left.length > 5 ? '…' : ''}`);

const box = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-check-')), copy = path.join(box, path.basename(root));
let code = 1;
try {
  git('clone', '-q', '--no-checkout', '--no-hardlinks', root, copy);
  git('-C', copy, 'checkout', '-q', '--detach', sha);
  for (const b of beside) fs.symlinkSync(fs.realpathSync(b), path.join(box, path.basename(path.resolve(b))));
  const modules = path.join(root, 'node_modules');
  if (fs.existsSync(modules)) fs.cpSync(modules, path.join(copy, 'node_modules'), { recursive: true, verbatimSymlinks: true });
  const r = spawnSync(command[0], command.slice(1), { cwd: copy, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  code = r.status ?? 1;
  const said = `${r.stdout || ''}${r.stderr || ''}${r.error?.message || ''}`.trimEnd().split('\n');
  const sums = said.filter((l) => /^ℹ (tests|pass|fail|skipped) /.test(l)).map((l) => l.slice(2));
  if (code) console.error(said.slice(Math.max(0, said.findIndex((l) => l.includes('failing tests')))).slice(0, 80).join('\n'));
  console.log(`${code ? '✗' : '✓'} ${path.basename(root)} ${sha.slice(0, 7)}: ${command.join(' ')}${sums.length ? ` (${sums.join(', ')})` : ''}`);
} catch (err) {
  console.error(`✗ ${err.message}`);
} finally {
  // (links are removed, never followed)
  fs.rmSync(box, { recursive: true, force: true });
}
process.exit(code);
