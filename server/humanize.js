// What a command or a tool does, said the way a person would ("Running the tests", "Committing:
// “fix the cart”"), for the speech bubbles and the log. The office never shows a raw command line to
// say what someone is doing; the command itself travels apart (ev.command) for whoever needs it.

import { t } from '../public/i18n.js';

const base = (p) => String(p || '').replace(/\/+$/, '').split('/').pop() || String(p || '');
const unquote = (s) => String(s ?? '').replace(/^(['"])([\s\S]*)\1$/, '$2');
const short = (s, n = 40) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const flag = (w) => /^-/.test(w);
const firstArg = (args) => args.find((w) => !flag(w));
const lastArg = (args) => [...args].reverse().find((w) => !flag(w));

// ---------------------------------------------------------------- what it looks for, and where
// A command is said with its object: «searching for “total” in src», «reading cart.js», never with
// the name of the program that does it (the command travels apart, in ev.command).

/** A word that names a file (src/cart.js, cart.js): not a ref (HEAD~1), not a bare word (main). */
const FILEISH = /\.[A-Za-z0-9]{1,6}$|\//;
const fileIn = (args) => {
  const f = args.filter((w) => !flag(w) && FILEISH.test(w) && !/^\d/.test(w) && !/\*/.test(w));
  return f.length ? short(base(f.at(-1)), 30) : '';
};
const dirOf = (p) => {
  const s = String(p || '').replace(/\/+$/, '');
  if (!s || /^\.{1,2}$/.test(s)) return '';
  const name = s.split('/').pop();
  if (/\*/.test(name)) return s.includes('/') ? short(s.slice(0, s.lastIndexOf('/')).split('/').pop(), 30) : ''; // src/*.js is in src
  return short(name, 30);
};

/**
 * A pattern said out loud: the word itself when it is one («total»), and from a regular expression
 * the words that survive it («renderTalk\|function talk» → renderTalk, function).
 */
function wordsOf(pattern) {
  const p = String(pattern ?? '').trim();
  if (!p) return [];
  if (/^[\p{L}\p{N}_.-]+$/u.test(p) && p.length <= 24) return [p];
  // the words of an expression, without what is only syntax: ^[a-z]+$ has no word in it
  const found = (p.match(/[\p{L}_][\p{L}\p{N}_.-]{2,}/gu) || [])
    .filter((w) => (w.match(/[\p{L}\p{N}]/gu) || []).length >= 3 && !/^.\W.$/.test(w));
  return [...new Set(found)].slice(0, 2);
}
const quoted = (words) => words.map((w) => `«${w}»`).join(t('act.or'));

// find's and fd's flags whose next word is a value (-name x, -type f, -e js): not what it looks for.
const FIND_VALUED = new Set(['-e', '--extension', '-E', '--exclude', '-t', '--type', '-d', '--max-depth', '--min-depth', '-name', '-iname', '-path', '-ipath', '-type', '-maxdepth', '-mindepth', '-newer', '-mtime', '-size', '-perm', '-exec', '-user', '-group']);

// grep's flags whose next word is their value (a pattern, a folder, a type): never the target.
const VALUED = new Set([
  '-e', '-f', '-g', '-t', '-A', '-B', '-C', '-m', '-d', '-j', '-E', '-G', '-P', '-T',
  '--regexp', '--file', '--glob', '--type', '--type-not', '--context', '--after-context', '--before-context',
  '--max-count', '--include', '--exclude', '--exclude-dir', '--depth', '--ignore-file', '--engine', '--color', '--colour',
]);

/** What a grep looks for and where: the pattern (its words) and the folder or file it reads. */
function searchOf(args) {
  let pattern = '';
  const paths = [];
  for (let i = 0; i < args.length; i++) {
    const w = args[i];
    if (w === '-e' || w === '--regexp') { pattern ||= args[++i] || ''; continue; }
    if (/^--[\w-]+=/.test(w)) continue; // --include=*.js brings its own value
    if (VALUED.has(w)) { i++; continue; }
    if (flag(w)) continue;
    if (!pattern) pattern = w; else paths.push(w);
  }
  return { words: wordsOf(pattern), where: dirOf(paths.at(-1)) };
}

/** A search, said with what it looks for and where (no pattern to say: it is the code itself). */
function searchSaid({ words, where }) {
  if (!words.length) return where ? t('act.searchCodeIn', { where }) : t('act.searchCode');
  const one = words.length === 1;
  const key = one ? (where ? 'act.searchIn' : 'act.search') : where ? 'act.searchAnyIn' : 'act.searchAny';
  return t(key, one ? { pattern: words[0], where } : { patterns: quoted(words), where });
}

/** What a find looks for (a name or a glob) and where: fd cart src, find . -name "*.test.js". */
function findOf(prog, args) {
  const ni = args.findIndex((w) => /^-(i?name|i?path)$/.test(w));
  const nameAt = ni >= 0 ? ni + 1 : -1; // the word after -name is the name, not the folder
  let wanted = nameAt >= 0 ? unquote(args[nameAt] || '') : '';
  // find's folders come first and its expressions after (-type f): past the first flag, a word is a value
  const stop = prog === 'find' ? args.findIndex((w) => flag(w)) : -1;
  const rest = (stop < 0 ? args : args.slice(0, stop)).filter((w, i) => !flag(w) && i !== nameAt && !/^\.{1,2}\/?$/.test(w) && !(i > 0 && FIND_VALUED.has(args[i - 1])));
  if (!wanted && prog !== 'find') wanted = rest.shift() || ''; // fd cart, locate cart: the name comes first
  return { name: wanted ? short(base(wanted), 24) : '', where: dirOf(rest.at(-1)) };
}

function findSaid(prog, args) {
  const { name, where } = findOf(prog, args);
  if (!name) return where ? t('act.findIn', { where }) : t('act.find');
  return where ? t('act.findFilesIn', { name: `«${name}»`, where }) : t('act.findFiles', { name: `«${name}»` });
}

/** The files a command reads (cat, head, sed -n…): one by name, several by the first one and how many. */
function readSaid(args) {
  const files = args.filter((w) => !flag(w) && !/^\d+(,\d+)?p$/.test(w) && !/^[+-]?\d+$/.test(w));
  if (!files.length) return t('act.readSome');
  const first = short(base(files[0]), 30);
  return files.length === 1 ? t('act.read', { file: first }) : t('act.readMany', { file: first, n: files.length - 1 });
}

/** A shell line split into simple commands (by && || ; | and newlines), quotes respected. */
export function segments(line) {
  const out = [];
  let cur = '';
  let q = null;
  const s = String(line ?? '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === q) q = null; else if (c === '\\' && q === '"') cur += s[++i] ?? ''; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '\\') { cur += c + (s[++i] ?? ''); continue; }
    const two = s.slice(i, i + 2);
    if (two === '&&' || two === '||') { out.push(cur); cur = ''; i++; continue; }
    if (c === ';' || c === '\n' || (c === '|' && s[i + 1] !== '|')) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** The words of a simple command, quotes respected. */
function tokens(seg) {
  const out = [];
  let cur = '';
  let q = null;
  let any = false;
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (q) { if (c === q) q = null; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; any = true; continue; }
    if (/\s/.test(c)) { if (cur || any) out.push(cur); cur = ''; any = false; continue; }
    cur += c;
  }
  if (cur || any) out.push(cur);
  return out;
}

const WRAPPERS = new Set(['sudo', 'nohup', 'time', 'exec', 'command', 'caffeinate', 'stdbuf', 'nice', 'env', 'builtin', 'noglob']);
const NOISE = new Set(['cd', 'pushd', 'popd', 'export', 'set', 'source', '.', 'true', 'false', ':', 'unset', 'local']);

/** The program and its arguments: without VAR=value, wrappers (sudo, nohup…) or redirections. */
function command(seg) {
  const w = tokens(seg.replace(/\s*&\s*$/, ''));
  const out = [];
  for (let i = 0; i < w.length; i++) {
    const x = w[i];
    if (/^\d*(>>?|<)&?\d*$/.test(x) || x === '&>' || x === '&>>') { if (!/&\d$/.test(x)) i++; continue; } // > file, 2>&1
    if (/^\d*(>>?|<)\S+/.test(x) || /^&>>?\S+/.test(x)) continue;
    out.push(x);
  }
  while (out.length && (/^\w+=/.test(out[0]) || WRAPPERS.has(out[0]) || (out[0] === 'timeout' && /^\d/.test(out[1] || '')))) {
    if (out[0] === 'timeout') out.shift();
    out.shift();
  }
  return { prog: base(out[0] || ''), args: out.slice(1), raw: out };
}

const TEST_RUNNERS = new Set(['vitest', 'jest', 'mocha', 'pytest', 'py.test', 'tox', 'rspec', 'phpunit', 'ava', 'tap', 'karma', 'playwright', 'cypress']);
const PKG_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const RUNTIMES = new Set(['node', 'python', 'python3', 'ruby', 'tsx', 'ts-node', 'deno', 'bash', 'sh', 'zsh', 'perl', 'php']);
const AGENT_CLIS = { claude: 'Claude Code', pi: 'Pi', opencode: 'OpenCode', codex: 'Codex', gemini: 'Gemini', agy: 'Antigravity' };
const LINTERS = new Set(['eslint', 'biome', 'ruff', 'flake8', 'pylint', 'rubocop', 'golangci-lint', 'shellcheck']);
const FORMATTERS = new Set(['prettier', 'black', 'gofmt', 'rustfmt']);
const SEARCHERS = new Set(['grep', 'rg', 'ag', 'ack', 'egrep']);
const CONTAINER_CLIS = new Set(['docker', 'podman', 'docker-compose', 'kubectl', 'helm']);
const INFRA_CLIS = new Set(['terraform', 'pulumi', 'ansible', 'aws', 'gcloud', 'az', 'fly', 'flyctl', 'vercel', 'netlify', 'wrangler', 'heroku']);
const DB_CLIS = new Set(['psql', 'mysql', 'sqlite3', 'redis-cli', 'mongo', 'mongosh', 'prisma']);
// What a container CLI is asked to do, said in words (anything else: working with containers).
const CONTAINERS = {
  build: 'act.image', up: 'act.containersUp', start: 'act.containersUp', down: 'act.containersDown', stop: 'act.containersDown',
  ps: 'act.containersPs', logs: 'act.logs', exec: 'act.containerShell',
};

const testsOf = (args) => {
  const target = args.find((w) => !flag(w) && /test|spec|\.(js|ts|mjs|py|rb|go)$/.test(w) && !/^(test|run)$/.test(w));
  return target ? t('act.testsOf', { target: base(target) }) : t('act.tests');
};

/** A script of package.json (npm run <name>), by what it usually does. */
function script(name, args) {
  if (/^test/.test(name)) return testsOf(args);
  if (/^(dev|start|serve|preview|watch)(:|$)/.test(name)) return t('act.dev');
  if (/^build/.test(name)) return t('act.build');
  if (/^(lint|check)/.test(name)) return t('act.lint');
  if (/^(format|fmt|prettier)/.test(name)) return t('act.format');
  if (/^(typecheck|types|tsc)/.test(name)) return t('act.typecheck');
  return t('act.script', { name: short(name, 24) });
}

function git(args) {
  const a = [...args];
  while (a.length && /^-[Cc]$/.test(a[0])) a.splice(0, 2);
  const [sub, ...rest] = a;
  switch (sub) {
    case 'status': return t('act.gitStatus');
    case 'diff': { const f = fileIn(rest); return f ? t('act.gitDiffFile', { file: f }) : t('act.gitDiff'); }
    case 'log': case 'shortlog': case 'reflog': { const f = fileIn(rest); return f ? t('act.gitLogFile', { file: f }) : t('act.gitLog'); }
    case 'show': case 'blame': return t('act.gitShow');
    case 'add': {
      const files = rest.filter((w) => !flag(w) && FILEISH.test(w) && !/^\d/.test(w));
      if (files.length > 1) return t('act.gitAddMany', { n: files.length });
      const f = fileIn(rest);
      return f ? t('act.gitAddFile', { file: f }) : t('act.gitAdd');
    }
    case 'commit': {
      const i = rest.findIndex((w) => w === '-m' || w === '--message' || /^-[a-z]*m$/.test(w));
      const msg = i >= 0 ? rest[i + 1] : (rest.find((w) => /^--message=/.test(w)) || '').replace(/^--message=/, '');
      return msg ? t('act.gitCommit', { msg: short(unquote(msg).split('\n')[0], 50) }) : t('act.gitCommitPlain');
    }
    case 'push': {
      const ref = rest.filter((w) => !flag(w) && !/^(origin|upstream)$/.test(w)).at(-1);
      return ref ? t('act.gitPushBranch', { branch: short(ref, 30) }) : t('act.gitPush');
    }
    case 'pull': case 'fetch': return t('act.gitPull');
    case 'checkout': case 'switch': { const ref = lastArg(rest); return ref ? t('act.gitCheckout', { ref: short(ref, 30) }) : t('act.gitBranch'); }
    case 'branch': return t('act.gitBranch');
    case 'stash': return t('act.gitStash');
    case 'merge': return t('act.gitMerge');
    case 'rebase': case 'cherry-pick': return t('act.gitRebase');
    case 'reset': case 'restore': case 'revert': return t('act.gitRestore');
    case 'tag': return t('act.gitTag');
    case 'clone': { const url = firstArg(rest); return t('act.gitClone', { repo: short(base(url || '').replace(/\.git$/, ''), 30) }); }
    case 'init': return t('act.gitInit');
    case 'worktree': return t('act.gitWorktree');
    default: return t('act.gitOther');
  }
}

/** One simple command, said in words. */
function say({ prog, args }) {
  if (!prog) return null;
  const sub = args[0];
  if (prog === 'git') return git(args);
  if (prog === 'gh') return t({ pr: 'act.ghPr', run: 'act.ghRun', issue: 'act.ghIssue', release: 'act.ghRelease' }[sub] || 'act.gh');
  if (['npx', 'bunx'].includes(prog) || (prog === 'pnpm' && sub === 'dlx')) return say(command(args.filter((_, i) => !(prog === 'pnpm' && i === 0)).filter((w) => !/^-/.test(w) || w === '--test').join(' ')));
  if (PKG_MANAGERS.has(prog)) {
    if (!sub || ['install', 'i', 'ci', 'add'].includes(sub)) {
      const pkgs = args.slice(1).filter((w) => !flag(w)).map((p) => p.replace(/@[^@/]*$/, '') || p);
      return pkgs.length ? t('act.installPkgs', { pkgs: short(pkgs.slice(0, 2).join(', ') + (pkgs.length > 2 ? '…' : ''), 40) }) : t('act.install');
    }
    if (['uninstall', 'remove', 'rm'].includes(sub)) return t('act.uninstall');
    if (sub === 'test' || sub === 't') return testsOf(args.slice(1));
    if (sub === 'run' || sub === 'run-script') return args[1] ? script(args[1], args.slice(2)) : t('act.script', { name: '?' });
    if (sub === 'publish') return t('act.publish');
    if (sub === 'audit') return t('act.audit');
    if (sub === 'exec' || sub === 'x') return say(command(args.slice(1).join(' ')));
    return prog === 'npm' ? t('act.pkgs') : script(sub, args.slice(1)); // yarn dev, pnpm build
  }
  if (TEST_RUNNERS.has(prog)) return testsOf(args);
  if (prog === 'go' || prog === 'cargo' || prog === 'deno' || prog === 'dotnet' || prog === 'mvn' || prog === 'gradle' || prog === 'mix') {
    if (sub === 'test') return testsOf(args.slice(1));
    if (['build', 'compile', 'package'].includes(sub)) return t('act.build');
    if (['get', 'add', 'install', 'mod'].includes(sub)) return t('act.install');
    if (sub === 'run') return t('act.run', { file: short(base(firstArg(args.slice(1)) || prog), 30) });
    if (['fmt', 'format'].includes(sub)) return t('act.format');
    if (['vet', 'clippy', 'lint', 'check'].includes(sub)) return t('act.lint');
  }
  if (prog === 'node' && args.includes('--test')) return testsOf(args.filter((w) => w !== '--test'));
  if (prog === 'tsc') return t('act.typecheck');
  if (LINTERS.has(prog)) return t('act.lint');
  if (FORMATTERS.has(prog)) return t('act.format');
  if (['vite', 'next', 'nuxt', 'astro', 'webpack', 'parcel', 'esbuild', 'rollup', 'tsup'].includes(prog)) return sub === 'build' || prog === 'esbuild' || prog === 'rollup' || prog === 'tsup' ? t('act.build') : t('act.dev');
  if (['ls', 'tree', 'exa', 'eza', 'dir'].includes(prog)) { const d = firstArg(args); return d && d !== '.' ? t('act.listIn', { dir: short(base(d), 30) }) : t('act.list'); }
  if (['find', 'fd', 'locate'].includes(prog)) return findSaid(prog, args);
  if (['cat', 'head', 'tail', 'less', 'more', 'bat', 'nl', 'view'].includes(prog) || (prog === 'sed' && args.includes('-n'))) return readSaid(args);
  if (SEARCHERS.has(prog)) return searchSaid(searchOf(args));
  if (prog === 'sed' || prog === 'awk' || prog === 'perl') return t('act.editText');
  if (prog === 'mkdir') return t('act.mkdir', { dir: short(base(lastArg(args) || ''), 30) });
  if (['rm', 'rmdir', 'trash', 'unlink'].includes(prog)) return t('act.remove', { file: short(base(lastArg(args) || ''), 30) });
  if (prog === 'mv' || prog === 'cp') {
    const files = args.filter((w) => !flag(w));
    const file = short(base(files[0] || ''), 30);
    const to = files.length > 1 ? short(base(files.at(-1)), 24) : ''; // mv a b: b is where it goes
    if (prog === 'mv') return to ? t('act.moveTo', { file, to }) : t('act.move', { file });
    return to ? t('act.copyTo', { file, to }) : t('act.copy', { file });
  }
  if (prog === 'rsync' || prog === 'scp') return t('act.copy', { file: short(base(firstArg(args) || ''), 30) });
  if (prog === 'touch') return t('act.touch', { file: short(base(lastArg(args) || ''), 30) });
  if (prog === 'ln') return t('act.link');
  if (prog === 'chmod' || prog === 'chown') return t('act.chmod', { file: short(base(lastArg(args) || ''), 30) });
  if (['curl', 'wget', 'http', 'https', 'xh'].includes(prog)) {
    const url = args.find((w) => /^https?:\/\//.test(w));
    try { return t('act.fetch', { host: new URL(url).host }); } catch { return t('act.web'); }
  }
  if (RUNTIMES.has(prog)) {
    if (args.some((w) => /^(pytest|unittest|nose2?)$/.test(w))) return testsOf(args.filter((w) => !/^(pytest|unittest|nose2?)$/.test(w)));
    if (args.some((w) => ['-e', '-c', '--eval', '-p', '--print'].includes(w))) return t('act.snippet');
    const f = firstArg(args.filter((w) => w !== 'run'));
    return f ? t('act.run', { file: short(base(f), 30) }) : t('act.snippet');
  }
  if (/\.(sh|py|js|mjs|ts|rb)$/.test(prog) || prog.startsWith('./')) return t('act.run', { file: short(prog, 30) });
  if (CONTAINER_CLIS.has(prog)) {
    const action = sub === 'compose' || prog === 'docker-compose' ? args[1] : sub;
    return t(CONTAINERS[action] || (prog === 'kubectl' || prog === 'helm' ? 'act.cluster' : 'act.containers'));
  }
  if (INFRA_CLIS.has(prog)) return t({ plan: 'act.infraPlan', apply: 'act.infraApply' }[sub] || 'act.infra');
  if (DB_CLIS.has(prog)) return t('act.db');
  if (['make', 'just', 'task', 'rake'].includes(prog)) { const target = firstArg(args); return target ? t('act.make', { target: short(target, 24) }) : t('act.build'); }
  if (['brew', 'apt', 'apt-get', 'dnf', 'yum', 'pacman', 'pip', 'pip3', 'pipx', 'gem', 'uv', 'poetry', 'composer'].includes(prog)) return t('act.install');
  if (['kill', 'pkill', 'killall'].includes(prog)) return t('act.kill');
  if (['ps', 'pgrep', 'lsof', 'top', 'htop'].includes(prog)) return t('act.ps');
  if (prog === 'sleep' || prog === 'wait') return t('act.sleep');
  if (prog === 'echo' || prog === 'printf') return t('act.echo');
  if (['which', 'type', 'whereis', 'printenv', 'uname', 'whoami', 'hostname', 'date', 'pwd'].includes(prog)) return t('act.env');
  if (['wc', 'sort', 'uniq', 'jq', 'yq', 'cut', 'tr', 'xargs', 'diff', 'cmp', 'md5', 'shasum'].includes(prog)) {
    const f = fileIn(args);
    return f ? t('act.processFile', { file: f }) : t('act.process');
  }
  if (prog === 'open' || prog === 'xdg-open') return t('act.open', { file: short(base(firstArg(args) || ''), 30) });
  if (['tar', 'zip', 'unzip', 'gzip', 'gunzip'].includes(prog)) return t('act.archive');
  if (['du', 'df'].includes(prog)) return t('act.disk');
  if (['ssh', 'mosh'].includes(prog)) return t('act.remote');
  if (prog === 'herdr' || prog === 'tmux') return t('act.panes');
  if (prog === 'dev-team-office') return t('act.office');
  if (AGENT_CLIS[prog]) return t('act.agent', { agent: AGENT_CLIS[prog] });
  // a tool of its own, one the office does not know by name: what it is doing, and to what
  const f = fileIn(args);
  return f ? t('act.otherOn', { file: f }) : t('act.other');
}

/** A whole shell line, in words: its first command that does something (cd, export… do not count). */
export function humanizeCommand(line) {
  const segs = segments(line);
  const background = /(^|[^&])&\s*$/.test(String(line ?? '').trim());
  const main = segs.map(command).find((c) => c.prog && !NOISE.has(c.prog));
  if (!main) {
    const cd = segs.map(command).find((c) => c.prog === 'cd');
    return cd ? t('act.cd', { dir: short(base(firstArg(cd.args) || '~'), 30) }) : t('act.shell');
  }
  const text = say(main) || t('act.shell');
  return background ? t('act.background', { what: text }) : text;
}

/**
 * One of your own tools (server/mine.js), as the agent calls it through the office's MCP
 * (mcp__dev-team-office__my_deploy, dev-team-office_my_deploy, run_my_tool { name }): its name, or null.
 */
export function myToolOf(tool, input = {}) {
  const tl = String(tool || '').toLowerCase();
  if (/(^|_)list_my_tools$/.test(tl)) return null;
  if (/(^|_)run_my_tool$/.test(tl)) return input?.name ? String(input.name).toLowerCase().replace(/^my_/, '').replace(/_/g, '-') : null;
  if (!/^my_|dev-team-office/.test(tl)) return null;
  const m = tl.match(/(?:^|_)my_([a-z0-9_]+)$/);
  return m ? m[1].replace(/_/g, '-') : null;
}

// ---------------------------------------------------------------- the badge
// What someone is doing, as small as it gets: an icon and a word or two, over their head (✏️ cart.js,
// 🧪 tests, 💾 commit). The bubble and the log say it in full; the badge is to see it at a glance.

const BADGE_MAX = 12;
// A browser the agent drives through an MCP (to look at the page it builds): said as that, not by its tool's name.
const BROWSER = /^mcp__(claude[-_]?browser|claude[-_]in[-_]chrome|playwright|puppeteer|chrome[-_]devtools|browser)/i;
const tag = (icon, word) => `${icon} ${short(word, BADGE_MAX)}`.trim();

/** One simple command, as a badge. */
function commandBadge({ prog, args }) {
  const sub = args[0];
  if (prog === 'git') {
    const a = args.filter((w) => !flag(w));
    return { commit: tag('💾', 'commit'), push: tag('🚀', 'push'), pull: tag('⬇️', 'pull'), fetch: tag('⬇️', 'fetch'), merge: tag('🔀', 'merge'), rebase: tag('🔀', 'rebase'), diff: tag('🌿', 'diff'), log: tag('🌿', 'log'), status: tag('🌿', 'status') }[a[0]] || tag('🌿', t('badge.repo'));
  }
  if (prog === 'gh') return tag('🐙', { pr: 'PR', run: 'CI', issue: 'issues', release: 'release' }[sub] || t('badge.github'));
  if (['npx', 'bunx'].includes(prog) || (prog === 'pnpm' && sub === 'dlx')) return commandBadge(command(args.filter((_, i) => !(prog === 'pnpm' && i === 0)).filter((w) => !flag(w) || w === '--test').join(' ')));
  const isTest = (RUNTIMES.has(prog) && args.some((w) => /^(pytest|unittest|nose2?)$/.test(w))) || TEST_RUNNERS.has(prog) || (prog === 'node' && args.includes('--test')) || ((PKG_MANAGERS.has(prog) || ['go', 'cargo', 'deno', 'dotnet', 'mvn', 'gradle', 'mix'].includes(prog)) && (/^t(est)?$/.test(sub || '') || (sub === 'run' && /^test/.test(args[1] || ''))));
  if (isTest) return tag('🧪', 'tests');
  if (PKG_MANAGERS.has(prog) || ['brew', 'apt', 'apt-get', 'pip', 'pip3', 'pipx', 'uv', 'poetry', 'gem', 'composer'].includes(prog)) {
    if (!sub || ['install', 'i', 'ci', 'add', 'uninstall', 'remove', 'rm'].includes(sub) || !PKG_MANAGERS.has(prog)) return tag('📦', 'deps');
    const name = sub === 'run' || sub === 'run-script' ? args[1] || '' : sub;
    if (/^(dev|start|serve|preview|watch)/.test(name)) return tag('▶️', name);
    if (/^build/.test(name)) return tag('🔨', 'build');
    if (/^(lint|check|format|fmt|typecheck|types)/.test(name)) return tag('🧹', name);
    return tag('▶️', name || prog);
  }
  if (prog === 'tsc') return tag('🧹', t('badge.types'));
  if (['build', 'compile', 'package'].includes(sub) || ['webpack', 'esbuild', 'rollup', 'tsup', 'make'].includes(prog)) return tag('🔨', prog === 'make' && sub ? sub : 'build');
  if (['eslint', 'biome', 'ruff', 'flake8', 'pylint', 'rubocop', 'golangci-lint', 'shellcheck'].includes(prog)) return tag('🧹', t('badge.lint'));
  if (['prettier', 'black', 'gofmt', 'rustfmt'].includes(prog)) return tag('🧹', t('badge.format'));
  if (SEARCHERS.has(prog)) { const { words } = searchOf(args); return tag('🔍', words[0] || t('badge.search')); }
  if (['find', 'fd', 'locate'].includes(prog)) { const { name } = findOf(prog, args); return tag('🔍', name || t('badge.files')); }
  if (['cat', 'head', 'tail', 'less', 'bat', 'nl'].includes(prog) || (prog === 'sed' && args.includes('-n'))) { const f = lastArg(args.filter((w) => !/^\d+(,\d+)?p$/.test(w))); return tag('📖', f ? base(f) : t('badge.files')); }
  if (['ls', 'tree', 'exa', 'eza'].includes(prog)) { const d = firstArg(args); return tag('📖', d && d !== '.' ? base(d) : t('badge.files')); }
  if (['curl', 'wget', 'http', 'xh'].includes(prog)) { const url = args.find((w) => /^https?:\/\//.test(w)); try { return tag('🌐', new URL(url).host); } catch { return tag('🌐', 'web'); } }
  if (CONTAINER_CLIS.has(prog)) return tag('🐳', t('badge.containers'));
  if (INFRA_CLIS.has(prog)) return tag('🏗', t('badge.infra'));
  if (DB_CLIS.has(prog)) return tag('🗄', t('badge.db'));
  if (['vite', 'next', 'nuxt', 'astro'].includes(prog)) return tag('▶️', 'dev');
  if (RUNTIMES.has(prog)) { const f = firstArg(args.filter((w) => w !== 'run')); return tag('▶️', f ? base(f) : t('badge.code')); }
  if (['rm', 'mv', 'cp', 'mkdir', 'touch', 'chmod'].includes(prog)) return tag('🗂', t(`badge.${prog}`));
  if (['ssh', 'scp', 'rsync'].includes(prog)) return tag('🛰', t('badge.remote'));
  return tag('⌨️', t('badge.tool'));
}

/** The badge of a tool with its input: ✏️ cart.js, 🔍 "total", 🧪 tests… (null: nothing to say). */
export function badgeFor(tool, input = {}) {
  const tl = String(tool || '').toLowerCase();
  const file = input.file_path || input.filePath || input.path || input.notebook_path || '';
  const mine = myToolOf(tool, input);
  if (mine) return tag('🧰', mine);
  if (/^(bash|shell|exec|exec_command|local_shell|unified_exec|run_command|terminal)$/.test(tl)) {
    const main = segments(input.command || input.cmd || '').map(command).find((c) => c.prog && !NOISE.has(c.prog));
    return main ? commandBadge(main) : tag('⌨️', 'shell');
  }
  if (/^(read|view|notebookread|read_file|cat)$/.test(tl)) return tag('📖', base(file) || t('badge.read'));
  if (/^(edit|multiedit|write|notebookedit|apply_patch|patch|create|str_replace_editor|write_file|edit_file)$/.test(tl)) return tag('✏️', base(file) || t('badge.edit'));
  if (/^(grep|glob|search|find|ls|list|list_dir|codebase_search)$/.test(tl)) return tag('🔍', input.pattern || input.query || base(file) || t('badge.search'));
  if (/^(websearch|web_search)$/.test(tl)) return tag('🌐', input.query || 'web');
  if (/^(webfetch|web_fetch|fetch)$/.test(tl)) { try { return tag('🌐', new URL(input.url).host); } catch { return tag('🌐', 'web'); } }
  if (/^(todowrite|todo|update_plan|taskcreate|taskupdate)$/.test(tl)) return tag('📋', t('badge.plan'));
  if (/^(askuserquestion|question|ask_user_choice|ask_user_question|ask_user)$/.test(tl)) return t('badge.ask');
  if (/^(task|agent|subagent|subagent_run|subagent_continue)$/.test(tl)) return tag('👥', input.subagent_type || input.agent || t('badge.team'));
  if (BROWSER.test(tl)) return tag('🌐', t('badge.browser'));
  if (/^mcp__/.test(tl)) { const [, server, ...rest] = String(tool).split('__'); return tag('🔌', server === 'dev-team-office' ? rest.join(' ') : server); }
  return tl ? tag('🛠', t('badge.tool')) : null;
}

/** A tool with no description of its own (an MCP's, an extension's): its name, in words. */
export function humanizeTool(tool) {
  const name = String(tool || '');
  if (BROWSER.test(name)) return t('act.browser');
  if (/^mcp__/.test(name)) {
    const [, server, ...rest] = name.split('__');
    return t('act.mcp', { server: server.replace(/[-_]+/g, ' '), what: rest.join(' ').replace(/[-_]+/g, ' ') });
  }
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim().toLowerCase();
  return words ? t('act.toolUse', { tool: words }) : t('events.working');
}

/**
 * A provider's error as a person reads it: «402: {"type":"invalid_request_error","message":"Insufficient
 * balance…"}» (what Pi and OpenCode pass on) becomes «402 · Insufficient balance…». Text that is not a
 * code with a JSON body stays as it is.
 */
export function providerError(text) {
  const s = String(text ?? '').trim();
  const m = s.match(/^(?:(?:error|http)\s*)?(\d{3})?\s*[:·-]?\s*(\{[\s\S]*\})\s*$/i);
  if (!m) return s;
  let body;
  try { body = JSON.parse(m[2]); } catch { return s; }
  const msg = [body?.error?.message, body?.message, typeof body?.error === 'string' ? body.error : null, body?.detail]
    .find((x) => typeof x === 'string' && x.trim());
  if (!msg) return s;
  return m[1] ? `${m[1]} · ${msg.trim()}` : msg.trim();
}

// What a CLI prints that is not why it failed: warnings (its own, Node's, an extension's), Node's
// hints and deprecation notes. An agent with extensions installed may print several before the error.
const CLI_NOISE = /^\s*(?:\(node:\d+\)\s*)?(?:\[?warn(?:ing)?\]?\b|\w*warning\b|deprecat|\(use `?node --trace|npm warn|debugger )/i;
const FAILURE = /\b(?:error|failed|failure|denied|refused|expired|invalid|unauthori[sz]ed|forbidden|not found|insufficient|quota|rate.?limit|timed? ?out)\b|^\s*\d{3}\s*[:·]/i;

// The CLI has no session, or it ran out (Claude Code, Codex, OpenCode…): not a provider's key, which has its own words.
const SIGNED_OUT = /oauth (?:session|token)[^.]*\b(?:expired|revoked|invalid)|please run [`'"]?\/login|\bnot logged in\b|\b(?:run|use) [`'"]?(?:claude|codex|opencode)(?: auth)? login\b/i;

/**
 * Why an agent's CLI failed, from what it printed (stderr, or its last lines): the warnings go,
 * the line that says what went wrong stays, and a provider's error reads like one ("401 · This API
 * key has expired…"). A session that ran out says where it is fixed: on the office's computer, once.
 * '' when it only printed noise.
 */
export function agentFailure(text) {
  const lines = String(text ?? '').replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, '').replace(/\r/g, '')
    .split('\n').map((l) => l.trim()).filter((l) => l && !CLI_NOISE.test(l));
  if (!lines.length) return '';
  const line = lines.findLast((l) => FAILURE.test(l)) || lines.at(-1);
  if (SIGNED_OUT.test(line)) return t('err.agentSignedOut');
  return providerError(line);
}

// What stops an agent and is not the work's fault, in the words of the CLIs and of their providers.
const NO_CREDIT = /insufficient[ _](?:balance|credit|quota|funds)|credit balance|out of (?:credits?|tokens)|quota (?:exceeded|reached)|exceeded your (?:current )?quota|usage limit|limit reached|rate[ _-]?limit|billing|payment required|\b(?:402|429)\b/i;
const TOO_LONG = /timed?[ -]?out|timeout|ETIMEDOUT|deadline exceeded/i;
const NO_LOGIN = /\b401\b|unauthori[sz]ed|authentication[ _](?:failed|error)|invalid (?:api[ _-]?key|authentication)|api key (?:has )?(?:expired|is invalid)/i;

/** Why a task failed: `restart` (the office closed), `signin`, `credit`, `timeout`, `missing` (no CLI),
 * `stopped` (someone ended its process) or `agent` (the work itself). */
export const CAUSES = ['restart', 'signin', 'credit', 'timeout', 'missing', 'stopped', 'agent'];
/** The causes that are of the machine or the account, not of the work: never a lesson for the agent. */
export const ENVIRONMENT = new Set(['restart', 'signin', 'credit', 'timeout', 'missing', 'stopped']);

/** The cause of a failure, from the line that tells it (agentFailure's, or an error of the office's own). */
export function failureCause(text) {
  const s = String(text ?? '');
  if (/\bENOENT\b/.test(s)) return 'missing';
  if (SIGNED_OUT.test(s) || s.includes(t('err.agentSignedOut')) || NO_LOGIN.test(s)) return 'signin';
  if (NO_CREDIT.test(s)) return 'credit';
  if (TOO_LONG.test(s)) return 'timeout';
  return 'agent';
}
