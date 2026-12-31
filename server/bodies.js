// The 3D bodies someone brings for their characters (the contract: public/sdk/body.js). Each file is checked before it is
// kept, in a folder next to the database, and its id is what it contains: the same file is the same body in any office,
// so a character shared as JSON finds it wherever it was also imported. The file itself is never sent anywhere.
//
//   <base>/bodies/<id>.glb    the file, as it came          <id>.json    what is said of it (name, author, license, weight…)

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { LIMITS, checkBody } from '../public/sdk/body.js';
import { t } from '../public/i18n.js';

const BODY_ID = /^[0-9a-f]{16}$/;
const BODIES_MAX = 60;

/** What is wrong (or heavy) in a body, in words. */
function bodyProblem({ code, ...v }, kind = 'errors') {
  const mb = (n) => (n / 1048576).toFixed(1).replace(/\.0$/, ''), size = code === 'bytes' ? mb : String;
  return t(`body.${kind}.${code}`, { ...v, is: v.is === undefined ? '' : size(v.is), most: v.most === undefined ? '' : size(v.most), light: v.light === undefined ? '' : size(v.light),
    missing: (v.missing || []).join(', '), bone: v.bone || '', of: v.of || '', name: v.name || '' });
}
/** A check, in words: { ok, errors: [text], warnings: [text], about }. */
export function bodyReport(bytes) {
  const r = checkBody(bytes);
  return { ok: r.ok, errors: r.errors.map((e) => bodyProblem(e)), warnings: r.warnings.map((e) => bodyProblem(e, 'warnings')), about: r.about };
}

export class Bodies {
  /** @param dir  their folder; null (a database in memory): none can be kept */
  constructor(dir) { this.dir = dir; }

  #about(id) {
    if (!this.dir || !BODY_ID.test(String(id))) return null;
    try { const a = JSON.parse(fs.readFileSync(path.join(this.dir, `${id}.json`), 'utf8')); return fs.existsSync(path.join(this.dir, `${id}.glb`)) ? { ...a, id } : null; } catch { return null; }
  }
  /** What is said of each one, the latest first. */
  list() {
    let files = [];
    try { files = this.dir ? fs.readdirSync(this.dir) : []; } catch { /* none yet */ }
    return files.filter((f) => f.endsWith('.json')).map((f) => this.#about(f.slice(0, -5))).filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0));
  }
  get(id) { return this.#about(id); }
  /** Its file, or null. */
  file(id) { return this.#about(id) ? path.join(this.dir, `${id}.glb`) : null; }

  /** Checks a file and keeps it. `named`: its file's name, for one that does not say its own. */
  add(bytes, named = '') {
    if (!this.dir) return { ok: false, status: 400, error: t('body.nowhere') };
    const r = bodyReport(bytes);
    if (!r.ok) return { ok: false, status: 422, error: r.errors.join(' '), errors: r.errors };
    const id = createHash('sha256').update(bytes).digest('hex').slice(0, 16), had = this.#about(id);
    if (had) return { ok: true, body: had, warnings: r.warnings, had: true };
    if (this.list().length >= BODIES_MAX) return { ok: false, status: 409, error: t('body.many', { max: BODIES_MAX }) };
    const name = r.about.name || path.basename(String(named)).replace(/\.(vrm|glb)$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || t('body.unnamed');
    // (what an engine works out by itself is not repeated here)
    const { bones, faces, front, tall, hips, ...said } = r.about, body = { ...said, name, faces: Object.keys(faces), at: Date.now() };
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const half = path.join(this.dir, `${id}.part`);
    fs.writeFileSync(half, bytes, { mode: 0o600 }); fs.renameSync(half, path.join(this.dir, `${id}.glb`));
    fs.writeFileSync(path.join(this.dir, `${id}.json`), `${JSON.stringify(body)}\n`, { mode: 0o600 });
    return { ok: true, body: { ...body, id }, warnings: r.warnings };
  }

  /** Takes it out. Whoever wore it is drawn as before. */
  remove(id) {
    if (!this.#about(id)) return false;
    for (const x of ['json', 'glb']) fs.rmSync(path.join(this.dir, `${id}.${x}`), { force: true });
    return true;
  }
}
/** The most a file may weigh, for whoever reads it from a request. */
export const BODY_BYTES = LIMITS.bytes.most;
