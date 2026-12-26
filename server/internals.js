// The internal architecture of a repository, read from its folder without a model: its modules (the
// workspaces of a monorepo, its source packages or folders, or the files of a flat library) and which
// of them import or use which. It is what the map draws when you open a repository (server/architecture.js
// puts it on the graph; public/architecture.js scopes it).
//
// Only reads text files inside the folder, skipping dependencies, builds, tests and anything big. The
// same folders give the same answer and it costs no tokens.

import fs from 'node:fs';
import path from 'node:path';

const CACHE_MS = 60_000;
const FILES_MAX = 3000;
const SIZE_MAX = 200 * 1024;

const SKIP_DIRS = new Set([
  'node_modules', 'dist', 'build', 'out', '.next', '.nuxt', 'coverage', 'vendor', 'target', '.venv', 'venv',
  '__pycache__', '.turbo', '.cache', 'tmp', '.idea', '.vscode', '__tests__', '__mocks__', 'fixtures',
  'test', 'tests', 'spec', 'specs', 'e2e', 'cypress',
]);
// top-level folders that are not part of the architecture (unless the repository only has them)
const TOOLING = new Set([
  'test', 'tests', '__tests__', 'spec', 'specs', 'e2e', 'cypress', 'fixtures', 'docs', 'doc', 'examples',
  'example', 'samples', 'scripts', 'tools', 'skills', 'teams', 'prototype', 'odd', 'migrations',
]);
const MANIFESTS = ['package.json', 'go.mod', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'composer.json', 'Gemfile'];
const CODE = /\.(m?js|jsx|tsx?|vue|svelte|astro|py|go|java|kt|kts|swift|rb|php|cs|rs|sql)$/i;
const SRC = /\.(m?js|jsx|tsx?|vue|svelte|astro|py|go|java|kt|kts|swift|rb|php|cs|rs)$/i;
const CONFIG = /^(?:next|vite|vitest|eslint|prettier|tailwind|postcss|jest|playwright|tsup|rollup|webpack|babel|metro|expo)\.config\.[cm]?[jt]s$|\.d\.ts$|^next-env\.d\.ts$/i;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|specs?)\//i;

const cache = new Map(); // dir → { at, value }
const posix = (p) => p.split(path.sep).join('/');
const relOf = (repo, abs) => posix(path.relative(repo, abs));

/** Forgets the cached folder scans (the architecture monitor calls it before refreshing). */
export function clearInternalCache() { cache.clear(); }

const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

/** Every code file of a folder (not only source: SQL migrations count as code for the modules). */
function walk(dir) {
  const files = [];
  const visit = (d, depth) => {
    if (files.length >= FILES_MAX || depth > 9) return;
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (files.length >= FILES_MAX) return;
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) visit(p, depth + 1);
        continue;
      }
      if (!e.isFile() || !CODE.test(e.name)) continue;
      try { if (fs.statSync(p).size <= SIZE_MAX) files.push({ abs: p, name: e.name, ext: path.extname(e.name).toLowerCase() }); } catch { /* unreadable */ }
    }
  };
  visit(dir, 0);
  return files;
}

/** The repository's sub-projects: every folder with a manifest or an Xcode/Swift project (the shallowest ones). */
function findRoots(repo) {
  const roots = [];
  const visit = (dir, depth) => {
    if (depth > 3) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    const marker = entries.some((e) => e.isFile() && MANIFESTS.includes(e.name))
      || entries.some((e) => e.isFile() && e.name === 'Package.swift')
      || entries.some((e) => e.isDirectory() && e.name.endsWith('.xcodeproj'));
    if (marker) { roots.push(dir); return; }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || SKIP_DIRS.has(e.name) || TOOLING.has(e.name)) continue;
      visit(path.join(dir, e.name), depth + 1);
    }
  };
  visit(repo, 0);
  return roots;
}

const pkgName = (dir) => {
  try { const p = JSON.parse(readText(path.join(dir, 'package.json')) || 'null'); return p?.name ? String(p.name) : ''; } catch { return ''; }
};

function workspacesOf(root) {
  const out = [];
  try {
    const p = JSON.parse(readText(path.join(root, 'package.json')) || 'null');
    out.push(...[].concat(Array.isArray(p?.workspaces) ? p.workspaces : p?.workspaces?.packages || []));
  } catch { /* no package */ }
  const yaml = readText(path.join(root, 'pnpm-workspace.yaml'));
  if (yaml) {
    let inside = false;
    for (const line of yaml.split(/\r?\n/)) {
      if (/^packages\s*:/.test(line)) { inside = true; continue; }
      if (inside && /^\S/.test(line)) inside = false;
      const m = inside && line.match(/^\s*-\s*['"]?([^'"#]+?)['"]?\s*(#.*)?$/);
      if (m) out.push(m[1]);
    }
  }
  return out.map((s) => String(s).trim()).filter((s) => s && !s.startsWith('!'));
}

/** What a module is for, from its name and path (only to color and name it on the map). */
function kindOf(name, modulePath) {
  const s = `${name} ${modulePath}`.toLowerCase();
  if (/(^|[/\s._-])sdk([/\s._-]|$)/.test(s)) return 'sdk';
  if (/(^|[/\s._-])(index|main|routes|route|app|server)([/\s._-]|$)/.test(name.toLowerCase()) || /(^|\/)(main|index|app)\.[^.]+$/.test(modulePath)) {
    if (/(^|\/)(routes?|api)(\/|$)/.test(s) || /(^|[/\s._-])api([/\s._-]|$)/.test(s) && !/webhook/.test(s)) return 'api';
    return 'entry';
  }
  if (/component|view|screen|page|section|frontend|client|public|ui|layout|template|style|sections/.test(s)) return 'ui';
  if (/webhook|route|controller|handler|endpoint|api|server|http|graphql|resolver/.test(s)) return 'api';
  if (/data|model|migration|schema|repository|db|database|postgres|prisma|store|collection|firestore/.test(s)) return 'data';
  if (/service|engine|worker|job|queue|consumer|provider|integration|bedrock|whatsapp|pago|payment|credit|guard|identify/.test(s)) return 'service';
  if (/infra|deploy|docker|terraform|firebase|amplify|xcode|ios|android|config|guard/.test(s)) return 'infra';
  if (/script|tool|cli|bin/.test(s)) return 'tool';
  if (/lib|core|domain|common|shared|util|pii|hmac|cost|helper|sdk/.test(s)) return 'domain';
  return 'module';
}

/** The modules of one project root: workspaces, source folders or (if flat) its source files. */
function modulesOf(repo, root, treeFiles) {
  const pj = pkgName(root);
  const rootName = pj ? pj.replace(/^@[^/]+\//, '') : path.basename(root);
  const relRoot = relOf(repo, root);
  const group = relRoot === '.' ? '' : relRoot;
  const srcOf = (dir) => {
    const prefix = dir + path.sep;
    return treeFiles.filter((f) => f.abs.startsWith(prefix) && SRC.test(f.name) && !CONFIG.test(f.name) && !TEST_FILE.test(f.abs.slice(repo.length + 1)));
  };
  const allOf = (dir) => {
    const prefix = dir + path.sep;
    return treeFiles.filter((f) => f.abs.startsWith(prefix));
  };
  const mk = (dir, name, opts = {}) => {
    const srcFiles = srcOf(dir);
    if (!srcFiles.length && !opts.allowEmpty) return null;
    const modName = name || pkgName(dir).replace(/^@[^/]+\//, '') || path.basename(dir);
    const rel = relOf(repo, dir);
    const files = allOf(dir).length;
    const local = relOf(root, dir);
    const kind = opts.kind || kindOf(modName, local === '.' ? modName : local);
    return { id: rel || '.', name: modName, path: rel === '.' ? group || '' : rel, group, kind, files: files || srcFiles.length, src: srcFiles.length, dir, srcFiles, rootName };
  };
  // 1. workspaces (a monorepo): each package is a module
  const ws = workspacesOf(root);
  if (ws.length) {
    const found = new Map();
    mill: for (const pattern of ws) {
      const clean = pattern.replace(/\/\*\*$/, '/*').replace(/\/$/, '');
      const dirs = [];
      if (clean.endsWith('/*')) {
        const base = path.join(root, clean.slice(0, -2));
        try { for (const e of fs.readdirSync(base, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) dirs.push(path.join(base, e.name)); } catch { /* none */ }
      } else if (!clean.includes('*')) dirs.push(path.join(root, clean));
      for (const dir of dirs) {
        if (!isDir(dir) || found.has(dir)) continue;
        const m = mk(dir);
        if (m) { found.set(dir, m); }
        if (found.size >= 40) break mill;
      }
    }
    if (found.size) return [...found.values()];
  }
  // 2. descend into src (or a single wrapper folder) to find the module folders
  let base = root;
  for (let i = 0; i < 4; i++) {
    const kids = new Map();
    if (!isDir(base)) break;
    let entries = [];
    try { entries = fs.readdirSync(base, { withFileTypes: true }); } catch { break; }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
      const n = srcOf(path.join(base, e.name)).length;
      if (n) kids.set(e.name, n);
    }
    if (kids.has('src') && kids.get('src') >= 2) { base = path.join(base, 'src'); continue; }
    if (kids.size === 1) {
      const [only] = kids.keys();
      const childDirs = (() => {
        let list = [];
        try { list = fs.readdirSync(path.join(base, only), { withFileTypes: true }); } catch { return []; }
        return list.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name) && srcOf(path.join(base, only, e.name)).length);
      })();
      if (childDirs.length >= 2 || only === 'src') { base = path.join(base, only); continue; }
    }
    break;
  }
  const mods = [];
  const direct = srcOf(base).filter((f) => path.dirname(f.abs) === base);
  if (direct.length) {
    const m = mk(base, base === root ? rootName : path.basename(root), { kind: 'entry' });
    if (m) { m.src = direct.length; m.files = direct.length; m.dir = base; m.srcFiles = direct; mods.push(m); }
  }
  let kids = [];
  try { kids = fs.readdirSync(base, { withFileTypes: true }); } catch { /* none */ }
  for (const e of kids) {
    if (!e.isDirectory() || e.name.startsWith('.') || SKIP_DIRS.has(e.name) || TOOLING.has(e.name)) continue;
    const dir = path.join(base, e.name);
    const m = mk(dir, e.name);
    if (m) mods.push(m);
  }
  // 3. a repo with one or two flat folders (a plain lib/, app/): show its source files as modules
  const totalSrc = mods.reduce((s, m) => s + m.src, 0);
  if (mods.length <= 2 && mods.length > 0 && totalSrc <= 24) {
    const expanded = [];
    for (const m of mods) {
      const childSrc = fs.readdirSync(m.dir, { withFileTypes: true }).some((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name) && srcOf(path.join(m.dir, e.name)).length);
      const flat = m.srcFiles.length === m.src && !childSrc;
      // the entry folder is kept whole; a flat library folder becomes one card per file
      if (m.kind !== 'entry' && flat && m.src >= 4) {
        for (const f of m.srcFiles) {
          const rel = relOf(repo, f.abs);
          const name = f.name.replace(/\.[^.]+$/, '');
          const local = relOf(root, f.abs);
          expanded.push({ id: rel, name, path: rel, group, kind: kindOf(name, local), files: 1, src: 1, file: f.abs, srcFiles: [f], dir: path.dirname(f.abs), rootName });
        }
      } else expanded.push(m);
    }
    mods.splice(0, mods.length, ...expanded);
  }
  return mods;
}

// ---------------------------------------------------------------- what imports what

function parseJsonc(text) {
  const raw = String(text || '');
  try { return JSON.parse(raw); } catch { /* comments or trailing commas */ }
  // strip comments only outside strings (a path like "@/*" is not the start of a comment)
  const clean = raw
    .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n\r]*|\/\*[\s\S]*?\*\//g, (m, str) => (str !== undefined ? str : ''))
    .replace(/,(\s*[}\]])/g, '$1');
  try { return JSON.parse(clean); } catch { return null; }
}

function aliasesOf(root) {
  const out = [];
  for (const file of ['tsconfig.json', 'jsconfig.json']) {
    try {
      const data = parseJsonc(readText(path.join(root, file)));
      for (const [key, values] of Object.entries(data?.compilerOptions?.paths || {})) {
        for (const v of [].concat(values || [])) out.push({ key, target: String(v).replace(/^\.[/\\]?/, ''), base: root });
      }
    } catch { /* no config */ }
  }
  return out;
}

const EXT$ = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.py', '/index.ts', '/index.tsx', '/index.js', '/__init__.py'];
function resolveFile(base, isPy = false) {
  const exts = isPy ? ['', '.py', '/__init__.py'] : EXT$;
  for (const ext of exts) { const p = base + ext; if (isFile(p)) return p; }
  return null;
}

function importsOf(text, ext) {
  const out = [];
  if (ext === '.py') {
    for (const m of text.matchAll(/^\s*(?:from\s+([.\w]+)\s+import|import\s+(\w[\w.]*))/gm)) {
      const spec = m[1] || m[2];
      if (spec && (spec.startsWith('.') || /^[a-z_][\w]*$/i.test(spec.split('.')[0]))) out.push(spec);
    }
    return out;
  }
  if (ext === '.go') {
    for (const m of text.matchAll(/import\s+(?:\(([\s\S]*?)\)|"([^"]+)")/g)) {
      const block = m[1] || `"${m[2]}"`;
      for (const s of block.matchAll(/"([^"]+)"/g)) out.push(s[1]);
    }
    return out;
  }
  const re = /(?:import\s+(?:type\s+)?(?:[\s\S]*?)\s+from\s+|import\s*\(\s*|require\s*\(\s*|export\s+(?:type\s+)?[\s\S]*?\s+from\s+)['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(text))) out.push(m[1]);
  for (const m2 of text.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) out.push(m2[1]);
  return [...new Set(out)];
}

/** The first type a Swift file declares (the names another file of the repo would use). */
function swiftDecls(text) {
  const out = [];
  for (const m of text.matchAll(/\b(?:struct|class|enum|protocol|actor|typealias)\s+([A-Z]\w*)/g)) out.push(m[1]);
  return [...new Set(out)];
}

function edgesOf(repo, roots, modules, treeFiles) {
  // the most specific module wins: a file of a child module is not of the source folder that holds it
  const mods = modules.map((m) => ({ ...m, abs: m.file || m.dir })).sort((a, b) => b.abs.length - a.abs.length);
  const byFile = (abs) => mods.find((m) => (m.file ? m.file === abs : abs === m.dir || abs.startsWith(m.dir + path.sep)));
  const counts = new Map(); // `${from}>${to}>${via}` → n
  const add = (from, to, via = 'import') => {
    if (!from || !to || from.id === to.id) return;
    const k = `${from.id}>${to.id}>${via}`;
    counts.set(k, (counts.get(k) || 0) + 1);
  };
  const fileCache = new Map();
  const textOf = (f) => { if (!fileCache.has(f.abs)) fileCache.set(f.abs, readText(f.abs)); return fileCache.get(f.abs); };
  const pkgByMod = new Map();
  for (const m of mods) { const n = pkgName(m.file ? path.dirname(m.file) : m.dir); if (n) pkgByMod.set(n, m); }
  const aliases = roots.flatMap(aliasesOf);
  // each file imports other files or workspace packages
  for (const f of treeFiles) {
    if (!SRC.test(f.name) || CONFIG.test(f.name) || TEST_FILE.test(f.abs.slice(repo.length + 1))) continue;
    const from = byFile(f.abs);
    if (!from) continue;
    const ext = path.extname(f.name).toLowerCase();
    if (ext === '.swift') continue; // references, below
    const text = textOf(f);
    if (!text) continue;
    if (ext === '.py' || ext === '.go') {
      for (const spec of importsOf(text, ext)) {
        let target = null;
        if (ext === '.go') {
          const modPath = (readText(path.join(roots.find((r) => f.abs.startsWith(r + path.sep)) || repo, 'go.mod')).match(/^module\s+(\S+)/m) || [])[1];
          if (modPath && spec.startsWith(modPath)) {
            const dir = path.join(roots.find((r) => f.abs.startsWith(r + path.sep)) || repo, spec.slice(modPath.length).replace(/^\/+/, ''));
            target = byFile(dir);
          }
        } else if (spec.startsWith('.')) {
          const up = spec.match(/^\.+/)[0].length - 1;
          const rest = spec.slice(up + 1).replace(/\./g, '/');
          let dir = path.dirname(f.abs);
          for (let i = 0; i < up; i++) dir = path.dirname(dir);
          const p = resolveFile(path.join(dir, rest), true);
          target = p ? byFile(p) : null;
        } else {
          const name = spec.split('.')[0];
          target = mods.find((m) => m.name === name) || null;
        }
        if (target) add(from, target, 'import');
      }
      continue;
    }
    for (const spec of importsOf(text, ext)) {
      let target = null;
      if (spec.startsWith('.')) {
        const base = path.resolve(path.dirname(f.abs), spec);
        const p = resolveFile(base);
        target = p ? byFile(p) : byFile(base);
      } else if (!spec.startsWith('node:') && !spec.startsWith('/')) {
        const alias = aliases.find((a) => a.key.endsWith('/*') ? spec.startsWith(a.key.slice(0, -1)) : spec === a.key);
        if (alias) {
          const wildcard = alias.key.endsWith('/*');
          const rest = wildcard ? spec.slice(alias.key.length - 1).replace(/^\//, '') : '';
          const base = path.resolve(alias.base, wildcard ? alias.target.replace(/\*$/, rest) : alias.target);
          const p = resolveFile(base);
          target = p ? byFile(p) : byFile(base);
        }
        if (!target) {
          const pkg = [...pkgByMod.keys()].find((n) => spec === n || spec.startsWith(`${n}/`));
          if (pkg) target = pkgByMod.get(pkg);
        }
      }
      if (target) add(from, target, 'import');
    }
  }
  // Swift (and similar compiled languages): a file uses a type another module declares
  const swift = treeFiles.filter((f) => f.name.endsWith('.swift') && !TEST_FILE.test(f.abs.slice(repo.length + 1)));
  if (swift.length) {
    const decl = new Map(); // symbol → Set(module.id)
    for (const f of swift) {
      const from = byFile(f.abs);
      if (!from) continue;
      for (const sym of swiftDecls(textOf(f))) { if (!decl.has(sym)) decl.set(sym, new Set()); decl.get(sym).add(from.id); }
    }
    const refs = new Map(); // `${from.id}>${sym}` → count files
    for (const f of swift) {
      const from = byFile(f.abs);
      if (!from) continue;
      const text = textOf(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [sym, owners] of decl) {
        if (owners.size !== 1) continue;
        const to = [...owners][0];
        if (to === from.id) continue;
        if (!new RegExp(`\\b${sym}\\b`).test(text)) continue;
        const k = `${from.id}>${sym}`;
        if (!refs.has(k)) refs.set(k, { from: from.id, to, n: 0 });
        refs.get(k).n++;
      }
    }
    for (const { from, to, n } of refs.values()) { for (let i = 0; i < n; i++) add(mods.find((m) => m.id === from), mods.find((m) => m.id === to), 'reference'); }
  }
  return [...counts].map(([k, n]) => { const [from, to, via] = k.split('>'); return { from, to, via: via || 'import', count: n }; }).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

/** An SDK folder nested inside a module (public/sdk) is its own module: it is a contract of its own, not part of the app around it. */
function splitSdkModules(repo, mods, treeFiles) {
  const out = [];
  for (const m of mods) {
    if (m.file || !m.dir) { out.push(m); continue; }
    const sdkDir = path.join(m.dir, 'sdk');
    if (!isDir(sdkDir)) { out.push(m); continue; }
    const prefix = sdkDir + path.sep;
    const sdkFiles = treeFiles.filter((f) => f.abs.startsWith(prefix));
    const sdkSrc = sdkFiles.filter((f) => SRC.test(f.name) && !CONFIG.test(f.name) && !TEST_FILE.test(relOf(repo, f.abs)));
    if (!sdkSrc.length) { out.push(m); continue; }
    const parentSrc = m.srcFiles.filter((f) => !f.abs.startsWith(prefix));
    const parentFiles = treeFiles.filter((f) => f.abs.startsWith(m.dir + path.sep) && !f.abs.startsWith(prefix));
    if (!parentSrc.length) { out.push(m); continue; }
    out.push({ ...m, files: parentFiles.length, src: parentSrc.length, srcFiles: parentSrc });
    const rel = relOf(repo, sdkDir);
    out.push({ id: rel, name: `${m.name}/sdk`, path: rel, group: m.group, kind: 'sdk', files: sdkFiles.length, src: sdkSrc.length, dir: sdkDir, srcFiles: sdkSrc, rootName: m.rootName });
  }
  return out;
}

/**
 * A repository's internal architecture: { roots: [{ path, label }], modules: [{ id, name, path, group,
 * kind, files, src }], edges: [{ from, to, via: 'import' | 'reference', count }] }. `id` is stable inside
 * the repository (its folder, or its file when the repo is a flat library). Empty if there is no code.
 */
export function detectInternals(dir, { now = Date.now() } = {}) {
  if (!dir) return { roots: [], modules: [], edges: [] };
  const hit = cache.get(dir);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  const treeFiles = walk(dir);
  let roots = findRoots(dir);
  if (!roots.length && treeFiles.some((f) => SRC.test(f.name))) roots = [dir];
  const modules = [];
  const rootList = [];
  for (const root of roots) {
    const relRoot = relOf(dir, root);
    rootList.push({ path: relRoot === '.' ? '' : relRoot, label: relRoot === '.' ? '' : relRoot });
    const mods = splitSdkModules(dir, modulesOf(dir, root, treeFiles), treeFiles);
    for (const m of mods) {
      const copy = { ...m };
      delete copy.inDir;
      modules.push(copy);
    }
  }
  // the same module id twice (a repository with nested roots): keep the first, they are not expected
  const unique = [];
  const seen = new Set();
  for (const m of modules) { const id = m.id || '.'; if (seen.has(id)) continue; seen.add(id); unique.push({ ...m, id }); }
  const edges = unique.length > 1 || unique.some((m) => m.src > 1) ? edgesOf(dir, roots, unique, treeFiles) : [];
  const clean = {
    roots: rootList,
    modules: unique.map(({ srcFiles, dir: _d, file: _f, rootName: _r, ...m }) => m),
    edges,
  };
  cache.set(dir, { at: now, value: clean });
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return clean;
}
