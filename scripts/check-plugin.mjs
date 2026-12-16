#!/usr/bin/env node
// Checks plugins against the plugin SDK's contract (plugin-sdk/index.js, checkPlugin): the given folders, or, with
// none, the ones that come with the office (plugins/). The same check as `dev-team-office plugins check`.
//
//   node scripts/check-plugin.mjs                       the office's plugins
//   node scripts/check-plugin.mjs ~/my-plugins/acme     a folder of yours
//
// Exits with 1 if one fails.

import fs from 'node:fs';
import path from 'node:path';
import { checkPlugin } from '../plugin-sdk/index.js';

const root = path.resolve(import.meta.dirname, '..');
const given = process.argv.slice(2).map((d) => path.resolve(d));
const builtin = path.join(root, 'plugins');
const dirs = given.length ? given : fs.readdirSync(builtin, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(builtin, d.name));
let bad = 0;
for (const dir of dirs) {
  const r = await checkPlugin(dir);
  if (!r.ok) bad++;
  console.log(`${r.ok ? '✔' : '✖'} ${path.basename(dir)}`);
  for (const e of r.errors) console.log(`    ✖ ${e}`);
  for (const w of r.warnings) console.log(`    · ${w}`);
}
process.exit(bad ? 1 : 0);
