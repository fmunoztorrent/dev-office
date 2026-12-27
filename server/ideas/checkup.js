// Ideas from the project's folder: what anyone would notice is missing in it, read without a model and without
// changing anything. Each check is a line of CHECKS: what it looks at, whose job it is, and its texts
// (`ideas.checkup.<id>` in the locales: title, why, text).
import fs from 'node:fs';
import path from 'node:path';
import { t } from '../../public/i18n.js';
import { filesOf } from '../explore.js';

const CODE = /\.(m?[jt]sx?|cjs|py|go|java|kt|rb|php|cs|rs|vue|svelte|astro)$/i;
const SCREEN = /\.(html|[jt]sx|vue|svelte|astro)$/i;
const TEST = /(^|\/)(tests?|__tests__|spec|e2e|cypress)\/|[._-](test|spec)\.[a-z]+$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$|Test\.(java|kt|cs)$/i;
const NOT_OURS = /(^|\/)(locales?|i18n|fixtures?|examples?|mocks?)\/|\.min\./i;

/** The first match of `re` in some files, and how many there are: { n, file } or null. */
function count(files, re) {
  let n = 0, file = '';
  for (const f of files) {
    const hits = f.text.match(re)?.length || 0;
    if (hits && !file) file = f.rel;
    n += hits;
  }
  return n ? { n, file } : null;
}

const CHECKS = [
  { id: 'secrets', role: 'backend', weight: 90, look: ({ dir }) => {
    if (!fs.existsSync(path.join(dir, '.env')) || !fs.existsSync(path.join(dir, '.git'))) return null;
    let ignored = '';
    try { ignored = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'); } catch { /* there is none: nothing is ignored */ }
    return /^\s*\/?(\*\*\/)?\.env(\*|\.\*)?\s*$/m.test(ignored) ? null : {};
  } },
  { id: 'tests', role: 'qa', weight: 80, look: ({ files, code }) => (code.length >= 5 && !files.some((f) => TEST.test(f.rel)) ? {} : null) },
  { id: 'phone', role: 'frontend', weight: 75, look: ({ files }) => {
    const pages = files.filter((f) => /(^|\/)(index|app)\.html$/i.test(f.rel) && /<head/i.test(f.text) && !NOT_OURS.test(f.rel));
    const bad = pages.find((f) => !/name=["']?viewport/i.test(f.text));
    return bad ? { file: bad.rel } : null;
  } },
  { id: 'pictures', role: 'frontend', weight: 60, look: ({ code }) => count(code.filter((f) => SCREEN.test(f.rel)), /<img\b(?![^>]*\balt\s*=)[^>]*>/gi) },
  { id: 'readme', role: 'backend', weight: 55, look: ({ dir }) => {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return null; }
    const name = names.find((n) => /^readme(\.|$)/i.test(n));
    if (!name) return {};
    try { return fs.statSync(path.join(dir, name)).size < 200 ? {} : null; } catch { return null; }
  } },
  { id: 'notes', role: 'backend', weight: 50, look: ({ code }) => count(code, /(?:\/\/|#|\*|<!--)\s*(?:TODO|FIXME)\b/g) },
];

/** @param projects  (office) => the projects registered there: [{ id, name, path }] */
export const checkupIdeas = ({ projects, texts = filesOf }) => ({ office }) => projects(office).flatMap((p) => {
  if (!fs.existsSync(p.path)) return [];
  const files = texts(p.path);
  const it = { dir: p.path, files, code: files.filter((f) => CODE.test(f.rel) || SCREEN.test(f.rel)).filter((f) => !NOT_OURS.test(f.rel) && !TEST.test(f.rel)) };
  return CHECKS.flatMap((c) => {
    const found = c.look(it);
    if (!found) return [];
    const say = (k) => t(`ideas.checkup.${c.id}.${k}`, { name: p.name, ...found });
    return [{ id: `${c.id}:${p.id}`, role: c.role, title: say('title'), why: say('why'), project: { id: p.id, name: p.name }, weight: c.weight, action: { type: 'order', text: say('text'), target: p.id } }];
  });
});
