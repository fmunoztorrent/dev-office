// What a plugin is made of on disk, for the host (server/plugins.js) to know when a character changed while the office
// is open: a fingerprint of its folder, a copy of it to load its code again from, and the installed copy of a skill
// with what the office wrote there (so what somebody changed in it since is told apart, and taken to your version).

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** What the office wrote in an installed skill's folder: { who: whose it is, from: what it was made of, as: the folder it left }. */
export const NOTE = '.office.json';
// what does not change a character: what tools leave around (and, in a plugin's folder, its tests)
const SKIP = new Set([NOTE, 'node_modules', '.git', '.DS_Store']);

function* filesIn(dir, base = '') {
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const d of list.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (SKIP.has(d.name) || (!base && d.name === 'test' && list.some((x) => x.name === 'plugin.json'))) continue;
    const rel = base ? `${base}/${d.name}` : d.name;
    if (d.isDirectory()) yield* filesIn(path.join(dir, d.name), rel);
    else if (d.isFile()) yield rel;
  }
}

/** A folder's content in 12 letters ('' when there is nothing). A file touched without changing it changes nothing. */
export function digest(dir) {
  const h = crypto.createHash('sha256');
  let any = false;
  for (const rel of filesIn(dir)) {
    try { h.update(`${rel}\0`).update(fs.readFileSync(path.join(dir, rel))).update('\0'); any = true; } catch { /* it went away meanwhile */ }
  }
  return any ? h.digest('hex').slice(0, 12) : '';
}

/** Whether a folder may have changed: its files' sizes and times (cheap: it is looked at every couple of seconds). */
export function glance(dir) {
  const out = [];
  for (const rel of filesIn(dir)) { try { const s = fs.statSync(path.join(dir, rel)); out.push(`${rel}:${s.size}:${s.mtimeMs}`); } catch { /* it went away meanwhile */ } }
  return out.join('|');
}

/**
 * A copy of a plugin's folder to load its code from: Node keeps every module it has read, also the ones a module
 * imports, so the only way to read it all again is another address.
 */
export function codeCopy(dir) {
  const to = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-plugin-'));
  fs.cpSync(dir, to, { recursive: true, filter: (src) => src === dir || !SKIP.has(path.basename(src)) });
  if (!fs.existsSync(path.join(to, 'package.json'))) fs.writeFileSync(path.join(to, 'package.json'), '{ "type": "module" }\n');
  return to;
}
export const dropCopy = (dir) => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); };

/** The files of a skill as values (server/domain/own.js): { path: text, or { b64 } }. Links are not followed. */
export function readFiles(dir) {
  const out = {};
  for (const rel of filesIn(dir)) {
    const raw = fs.readFileSync(path.join(dir, rel)), text = raw.toString('utf8');
    out[rel] = Buffer.from(text, 'utf8').equals(raw) ? text.replace(/\r\n/g, '\n') : { b64: raw.toString('base64') };
  }
  return out;
}
/** …and back to a folder, which has only them afterwards. */
export function writeFiles(dir, files) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [rel, v] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), typeof v === 'string' ? v : Buffer.from(v.b64, 'base64'));
  }
}

/** What the office wrote there, or null (a copy of before, or none). */
export function noteOf(dir) { try { const n = JSON.parse(fs.readFileSync(path.join(dir, NOTE), 'utf8')); return n?.as ? n : null; } catch { return null; } }
export const writeNote = (dir, who, from) => fs.writeFileSync(path.join(dir, NOTE), `${JSON.stringify({ about: 'Written by Dev Team Office: how it left this skill. What you change here is taken to your version of the character.', who, from, as: digest(dir) })}\n`);
/** Somebody changed an installed skill since the office wrote it. */
export const changedSince = (dir) => { const n = noteOf(dir); return !!n && n.as !== digest(dir); };
