// What is yours of a character you installed. A character has three layers, and each one has a single owner:
//
//   installed   what it brings (its plugin's folder): the office updates it, nobody else writes there
//   yours       this: what you want of it and your version of its skills. Only you (or its agent, for you) change it
//   in use      what its agent reads in its folder: always the other two put together (`compose`), never the place
//               where something is kept. What is changed there is taken to yours (`split`)
//
// Only rules here, on values: where it is kept is a repository (repository.js), and the folders are the host's
// (server/plugins.js). A record: { id: '<plugin>' or '<plugin>.<persona>', instructions, skills: { <name>: { from, files } },
// at, before: [ how it was, the last one first ] }. `files`: { path: text, or { b64 } for what is not text }.
// `from`: which of the installed ones yours was made from, so you are told when it has news.

import crypto from 'node:crypto';

export const OWN = { instructions: 2000, skills: 20, files: 100, bytes: 512 * 1024, before: 10 };
const NAME = /^[a-z0-9][\w-]{0,63}$/i;
const [OPEN, CLOSE] = ['<!-- yours: what the user wants -->', '<!-- /yours -->'];
const BLOCK = new RegExp(`\\n*${OPEN}\\n(?:#[^\\n]*\\n+)?([\\s\\S]*?)\\n?${CLOSE}\\n?`);

const safePath = (p) => p.length <= 300 && !p.startsWith('/') && !/[\\\0]/.test(p) && p.split('/').every((x) => x && x !== '.' && x !== '..');
const sizeOf = (v) => (typeof v === 'string' ? Buffer.byteLength(v) : v.b64.length);

/** The files of a skill, as they come: { ok, errors }. */
export function checkFiles(files) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) return { ok: false, errors: ['files: an object'] };
  const list = Object.entries(files), errors = [];
  if (typeof files['SKILL.md'] !== 'string' || !files['SKILL.md'].trim()) errors.push('files: a SKILL.md');
  if (list.length > OWN.files) errors.push(`files: ${OWN.files} at most`);
  const good = list.filter(([p, v]) => safePath(p) && (typeof v === 'string' || typeof v?.b64 === 'string'));
  if (good.length !== list.length) errors.push('files: paths inside the skill, with their text');
  if (good.reduce((n, [, v]) => n + sizeOf(v), 0) > OWN.bytes) errors.push(`files: ${OWN.bytes / 1024} KB at most`);
  return { ok: !errors.length, errors };
}

/** What is yours of a character: { ok, errors }. */
export function checkOwn(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, errors: ['own: an object'] };
  const errors = [];
  if (typeof d.instructions !== 'string' || d.instructions.length > OWN.instructions) errors.push(`instructions: a text of ${OWN.instructions} letters at most`);
  if (!d.skills || typeof d.skills !== 'object' || Array.isArray(d.skills) || Object.keys(d.skills).length > OWN.skills) errors.push(`skills: ${OWN.skills} at most, by name`);
  else for (const [name, s] of Object.entries(d.skills)) {
    if (!NAME.test(name)) errors.push('skills: a name of letters, numbers and -');
    if (typeof s?.from !== 'string') errors.push('skills: `from`, a text');
    errors.push(...checkFiles(s?.files).errors);
  }
  return { ok: !errors.length, errors };
}

const EMPTY = { instructions: '', skills: {} };
const layer = (o) => ({ instructions: o?.instructions || '', skills: o?.skills || {} });
/** A value in 12 letters. The order of its keys does not count. */
export function printOf(v) {
  const flat = (x) => (x && typeof x === 'object' ? Object.keys(x).sort().map((k) => [k, flat(x[k])]) : x);
  return crypto.createHash('sha256').update(JSON.stringify(flat(v))).digest('hex').slice(0, 12);
}
/** Which one yours is ('' when there is nothing of yours). */
export const ownRev = (own) => (printOf(layer(own)) === printOf(EMPTY) ? '' : printOf(layer(own)));

/** A new version of yours: { ok, own, changed } or { ok: false, errors }. How it was stays in `before`. */
export function changeOwn(own, id, patch, now) {
  const was = layer(own), next = { ...was, ...patch }, c = checkOwn(next);
  if (!c.ok) return c;
  if (printOf(was) === printOf(next)) return { ok: true, own, changed: false };
  const before = [{ ...was, at: own?.at || 0 }, ...(own?.before || [])].slice(0, OWN.before);
  return { ok: true, own: { id, ...next, at: now, before }, changed: true };
}
/** Yours as it was before the last change; null when there is no before. */
export function backOwn(own, now) {
  const [last, ...before] = own?.before || [];
  return last ? { id: own.id, ...layer(last), at: now, before } : null;
}

/** The files of a skill as its agent reads them: yours if you have one, or the installed one; and what you want of it, at the end. */
export function compose(installed, own, name, heading) {
  const files = { ...(own?.skills?.[name]?.files || installed) };
  if (own?.instructions) files['SKILL.md'] = `${files['SKILL.md'].trimEnd()}\n\n${OPEN}\n## ${heading}\n\n${own.instructions}\n${CLOSE}\n`;
  return files;
}
/** The way back: a skill's files without what `compose` put, and what it says there now (null: it is not there). */
export function split(files) {
  const text = String(files['SKILL.md'] ?? ''), m = text.match(BLOCK);
  return m ? { files: { ...files, 'SKILL.md': `${text.slice(0, m.index).trimEnd()}\n${text.slice(m.index + m[0].length)}` }, instructions: m[1].trim() } : { files, instructions: null };
}
