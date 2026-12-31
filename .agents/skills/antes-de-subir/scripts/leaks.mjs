#!/usr/bin/env node
// Is something that is only yours about to be published? (the antes-de-subir skill). It looks at what the branch adds over
// the public repository: its commits and their messages, what is modified and what is new.
//   node .agents/skills/antes-de-subir/scripts/leaks.mjs                the branch and the folder
//   node .agents/skills/antes-de-subir/scripts/leaks.mjs --text <file>  a text that no git hook sees: a PR, a release
// It says where and what kind, never the value: this output is read by agents and kept in logs. Exits with 1 if it
// finds something, or if it cannot look.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KEYS = /-----BEGIN [A-Z ]*PRIVATE KEY-----|"private_key"\s*:|\bgh[pousr]_\w{30,}|\bgithub_pat_\w{30,}|\bsk-(ant-|proj-)?[\w-]{24,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{30,}|\bxox[abprs]-[\w-]{20,}|\bya29\.[\w-]{20,}|\beyJ[\w-]{20,}\.eyJ[\w-]{20,}\.[\w-]{10,}/;
const FILES = /(^|\/)(\.env(\..*)?|client_secret[^/]*\.json|google-client\.json|account\.json|[^/]*\.(pem|key|p12|pfx|sqlite|db|db-wal|db-shm))$|^\.claude\//;
const BINARY = /\.(png|jpe?g|gif|webp|mp4|mov|webm|pdf|zip|glb|gltf|hdr|woff2?)$/i;

/** What a line has that is only yours: the kinds, never the value. */
export function leaksIn(line, { home = os.homedir(), email = '' } = {}) {
  const user = home.split(/[\\/]/).pop(), out = [];
  if (KEYS.test(line)) out.push('una clave');
  if (home.length > 1 && new RegExp(`${esc(home)}(?![\\w-])|-(Users|home)-${esc(user)}\\b`).test(line)) out.push('tu carpeta personal');
  if (/[\w.+-]+@(gmail|hotmail|outlook|icloud|yahoo)\.\w+/i.test(line) || (email && line.toLowerCase().includes(email.toLowerCase()))) out.push('un correo');
  return out;
}
/** A file that is never published, whatever it has inside. */
export const forbidden = (name) => FILES.test(name);

function main() {
  const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  const found = new Set(), look = new Set();
  let email = '';
  try { email = git('config', 'user.email').trim(); } catch { /* nobody signs here */ }
  const line = (where, l) => { for (const what of leaksIn(l, { email })) found.add(`${where} · ${what}`); };
  const all = (where, text) => text.split('\n').forEach((l, i) => line(`${where}:${i + 1}`, l));
  const name = (where, f) => { if (forbidden(f)) found.add(`${where}${f} · este archivo no se publica`); if (BINARY.test(f)) look.add(f); line(`${where}${f} (nombre)`, f); };
  const diff = (where, ...args) => {
    for (const f of git(...args, '--name-only', '--diff-filter=d', '-z').split('\0').filter(Boolean)) name(where, f);
    let file = '', n = 0;
    for (const l of git(...args, '-U0', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/').split('\n')) {
      if (l.startsWith('+++ ')) file = l.slice(6);
      else if (l.startsWith('@@')) n = Number(/\+(\d+)/.exec(l)[1]);
      else if (l.startsWith('+')) line(`${where}${file}:${n++}`, l.slice(1));
    }
  };
  if (process.argv[2] === '--text') all(process.argv[3], fs.readFileSync(process.argv[3], 'utf8'));
  else {
    // (each commit by itself: what one adds and the next one takes off is still in the history)
    for (const sha of git('rev-list', 'HEAD', '--not', '--remotes=origin').split('\n').filter(Boolean)) {
      all(`${sha.slice(0, 7)} (mensaje)`, git('log', '-1', '--format=%B', sha));
      diff(`${sha.slice(0, 7)} `, 'show', '--format=', '--first-parent', '-m', sha);
    }
    diff('', 'diff', 'HEAD');
    for (const f of git('ls-files', '-z', '-o', '--exclude-standard').split('\0').filter(Boolean)) { name('', f); if (!BINARY.test(f)) all(f, fs.readFileSync(f, 'utf8')); }
  }
  if (look.size) console.log(`Míralos tú (imágenes y binarios): ${[...look].join(', ')}`);
  for (const f of found) console.error(`  ${f}`);
  console.log(found.size ? `✗ ${found.size} hallazgo(s): no se sube nada.` : '✓ Nada tuyo a la vista. Lo que no se ha anunciado, léelo tú.');
  process.exitCode = found.size ? 1 : 0;
}
if (import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1] || '.')).href) {
  try { main(); } catch (err) { console.error(`✗ No se puede revisar: ${String(err.message).split('\n')[0]}. No se sube nada.`); process.exitCode = 1; }
}
