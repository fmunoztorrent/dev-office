#!/usr/bin/env node
// Checks the graphic add-ons against the SDK's contract (server/addon-kit.js, public/sdk/conformance.js): the given
// folders (an engine.json or a theme.json in each) or, with none, the ones that come with the office (engines/,
// themes/). The same check as `dev-team-office engines check` and `themes check`.
//
//   node scripts/check-renderer.mjs                      the office's engines and themes
//   node scripts/check-renderer.mjs ~/my-engines/voxel   a folder of yours
//
// It runs in Node, with a canvas that takes any 2D drawing call: how an engine that needs WebGL draws is checked in a
// browser instead (checkRenderer with a real canvas). Exits with 1 if one fails.

import fs from 'node:fs';
import path from 'node:path';
import { checkAddon } from '../server/addon-kit.js';

const root = path.resolve(import.meta.dirname, '..');
const inside = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => path.join(root, d, x.name));
const given = process.argv.slice(2).map((d) => path.resolve(d));
let failed = 0;
for (const dir of given.length ? given : [...inside('engines'), ...inside('themes')]) {
  const r = await checkAddon(fs.existsSync(path.join(dir, 'theme.json')) ? 'theme' : 'engine', dir);
  console.log(`${r.ok ? '✓' : '✗'} ${r.id}  (${r.passed} checks passed${r.errors.length ? `, ${r.errors.length} failed` : ''})`);
  for (const e of r.errors) console.log(`    ✗ ${e}`);
  for (const w of r.warnings) console.log(`    · ${w}`);
  if (!r.ok) failed++;
}
process.exit(failed ? 1 : 0);
