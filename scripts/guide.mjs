#!/usr/bin/env node
// What to read and what to run before and after touching some files, so nobody has to know the whole project:
//   node scripts/guide.mjs <file…>   those files
//   node scripts/guide.mjs           what you changed (git)
//   node scripts/guide.mjs --run     … and runs its tests, with the ones that look at the whole project
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Each part of the project: its files, its note (.agents/notes) and what is easily forgotten there. The first that fits is it. */
export const AREAS = [
  { files: /^public\/locales\//, say: 'La misma clave en es.js y en.js, con las mismas {variables}.' },
  { files: /^(docs\/|README|CONTRIBUTING)/, say: 'El mismo cambio en los dos idiomas: <nombre>.md y <nombre>.es.md.' },
  { files: /^(server\/(migrations|store|paths)\.js)/, note: 'datos', say: 'Una migración nueva va al final de MIGRATIONS; nunca se cambia una que ya existe.' },
  { files: /^(plugins\/|characters\/|character-sdk\/|plugin-sdk\/|server\/(plugins|works|kernel|casting|workshop|preflight|keys|hands|experts|cast|connections)\.js|public\/(plugins|works-ui|crew-ui|drafts-ui|keys-ui|request-ui|contacts-ui|cast|tool-.*)\.js|public\/sdk\/abilities)/, note: 'personajes', say: 'El núcleo no nombra a un plugin ni a un personaje. En un test, el agente es de mentira.' },
  { files: /^(engines\/|themes\/|public\/(scene|game|addons|themes|iso|pixel-icons|starting|pan|frame|sky|sprite)\.js|public\/sdk\/)/, note: 'dibujo', say: 'Un motor sólo usa la escena y su host. Algo nuevo va primero en public/sdk/index.d.ts y docs/rendering.' },
  { files: /^(public\/(sim|character|story|sheet|goal|why|status)\.js|server\/(roles|humanize|team|office|narrator|standup)\.js|teams\/)/, note: 'gente', say: 'La simulación decide qué pasa; cómo se ve es de los motores.' },
  { files: /^server\/(tasks|clarify|directives|loops|antenna|components|resources|intelligence|guides|reach|triage|pipeline|purpose|compact|questions|permissions)\.js|^server\/ideas\/|^public\/(flow|purpose|loops-ui|impact.*|maproom|floors-ui|ideas-ui)\.js/, note: 'encargos', say: 'Nada parte sin que el usuario lo pida. En un test, el agente tiene un bin que no existe.' },
  { files: /^(server\/(company|departments|systems|architecture|explore|settings-io)\.js|public\/architecture)/, note: 'empresa' },
  { files: /^(integrations\/|bin\/|skills\/|tui\/|server\/(mcp|mine|herdr|subpanes|adapters|launchers|health|skill-bundle)\.js)/, note: 'agentes', say: 'Nunca con el HOME de verdad: un test usa uno temporal.' },
  { files: /^public\//, note: 'pantalla', say: 'Míralo a 402 × 874 y a 1280 × 800. Textos en los dos idiomas.' },
  { files: /^server\/(routes\/|messages\.js)/, say: 'Después: node scripts/routes.mjs --write.' },
  { files: /^server\/server\.js/, say: 'Aquí sólo se juntan piezas: lo que contesta va en server/routes/, y lo que hace, en su módulo.' },
];
/** The ones that look at the whole project and take a second. */
export const ALWAYS = ['test/structure.test.js', 'test/docs.test.js', 'test/i18n.test.js', 'test/dev-skills.test.js', 'test/agents-guide.test.js'];

export const areaOf = (file) => AREAS.find((a) => a.files.test(file)) || null;

/** The tests that name a file: they import it or read it. */
export function testsOf(file, root = ROOT) {
  const own = /^plugins\/([^/]+)\//.exec(file);
  const dirs = ['test', ...(own ? [`plugins/${own[1]}/test`] : [])].filter((d) => fs.existsSync(path.join(root, d)));
  const all = dirs.flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.test.js')).map((f) => `${d}/${f}`));
  if (all.includes(file)) return [file];
  return all.filter((t) => (own && t.startsWith(`plugins/${own[1]}/`)) || fs.readFileSync(path.join(root, t), 'utf8').includes(`/${file}`));
}

/** What git says you changed, new files too. */
export function changed(root = ROOT) {
  const out = execFileSync('git', ['status', '--porcelain', '-uall', '--no-renames', '-z'], { cwd: root, encoding: 'utf8' });
  return out.split('\0').filter(Boolean).map((l) => l.slice(3));
}

export function guide(files, root = ROOT) {
  const notes = new Map(), says = new Set(), tests = new Set();
  for (const f of files) {
    const a = areaOf(f);
    if (a?.note) notes.set(a.note, [...(notes.get(a.note) || []), f]);
    if (a?.say) says.add(a.say);
    for (const t of testsOf(f, root)) tests.add(t);
  }
  return { notes: [...notes].map(([note, of]) => ({ file: `.agents/notes/${note}.md`, of })), says: [...says], tests: [...new Set([...ALWAYS, ...tests])].filter((t) => fs.existsSync(path.join(root, t))) };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), run = args.includes('--run');
  const given = args.filter((a) => !a.startsWith('--')).map((f) => path.relative(ROOT, path.resolve(f)).split(path.sep).join('/'));
  const files = given.length ? given : changed();
  if (!files.length) { console.log('No has cambiado nada. Dame los archivos que vas a tocar: node scripts/guide.mjs public/sim.js'); process.exit(0); }
  const g = guide(files), missing = given.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  if (missing.length) console.log(`No existe todavía: ${missing.join(', ')}. Si no lo vas a crear, revisa el nombre.\n`);
  if (g.notes.length) console.log(`Lee antes:\n${g.notes.map((n) => `  ${n.file}   (${n.of.slice(0, 4).join(', ')}${n.of.length > 4 ? '…' : ''})`).join('\n')}\n`);
  if (g.says.length) console.log(`Recuerda:\n${g.says.map((s) => `  - ${s}`).join('\n')}\n`);
  console.log(`Sus tests (${g.tests.length}):\n  node --import ./test/fixtures/isolate.mjs --test ${g.tests.join(' ')}`);
  if (run) process.exit(spawnSync(process.execPath, ['--import', './test/fixtures/isolate.mjs', '--test', ...g.tests], { cwd: ROOT, stdio: 'inherit' }).status ?? 1);
}
