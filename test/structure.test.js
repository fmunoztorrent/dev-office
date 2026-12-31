// La forma del proyecto: qué capa puede usar a cuál, sin círculos ni archivos sueltos; cada ruta de la oficina en su
// tabla y en la documentación, y cada dirección que piden el juego, la terminal, el MCP o los hooks, en esa tabla.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FEATURES, routeTable } from '../server/routes/index.js';
import { updated } from '../scripts/routes.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const LAYERS = ['server', 'public', 'tui', 'bin', 'integrations', 'engines', 'themes', 'plugins', 'plugin-sdk', 'character-sdk', 'scripts'];
const files = [];
const walk = (dir) => { for (const f of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const p = `${dir}/${f.name}`; if (f.isDirectory()) { if (f.name !== 'node_modules') walk(p); } else if (/\.(js|mjs|cjs)$/.test(f.name)) files.push(p); } };
for (const d of LAYERS) if (fs.existsSync(path.join(ROOT, d))) walk(d);
const source = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
const at = (f, to) => path.relative(ROOT, path.resolve(ROOT, path.dirname(f), to)).split(path.sep).join('/');
// (el andamio de un plugin lleva los import de los archivos que escribe: son texto)
const code = (f) => (f === 'plugin-sdk/scaffold.js' ? source[f].split('`')[0] : source[f]);
const statics = (f) => [...code(f).matchAll(/^(?:(?:import|export)\b[^;'"`]*?\sfrom|import)\s+['"](\.[^'"]+)['"]/gm)].map((m) => at(f, m[1]));
const lazy = (f) => [...code(f).matchAll(/\bimport\(\s*'(\.[^']+)'\s*\)/g)].map((m) => at(f, m[1]));
const top = (f) => f.split('/')[0];
const isTest = (f) => /^plugins\/[^/]+\/test\//.test(f);

// lo que cada capa puede importar además de lo suyo; las que no están aquí no importan nada de afuera
const MAY = {
  server: ['public', 'integrations', 'character-sdk', 'plugin-sdk'],
  tui: ['public', 'server/lifecycle.js'], // la terminal es otro cliente: lo de la oficina le llega por sus feeds
  // (y la pantalla de un personaje es un solo contrato: lo que revisa un plugin es lo que dibuja el juego)
  'plugin-sdk': ['character-sdk/talk.js', 'public/sdk/screen.js'], // un personaje habla igual con la oficina, sea de un plugin o hecho de datos
  bin: ['server', 'tui', 'public', 'integrations', 'plugin-sdk'],
  scripts: ['server', 'public', 'plugin-sdk', 'bin', 'integrations'],
  public: ['engines/canvas/client/index.js'], // el motor base es el respaldo: siempre está
};
const EXTRA = { 'server/index.js': ['bin/setup.js'] }; // `npm start` es una entrada, como bin/

test('cada capa importa sólo lo que le toca', () => {
  const bad = files.filter((f) => !isTest(f)).flatMap((f) => [...statics(f), ...lazy(f)].filter((to) => top(to) !== top(f) && ![...(MAY[top(f)] || []), ...(EXTRA[f] || [])].some((ok) => to === ok || to.startsWith(`${ok}/`))).map((to) => `${f} → ${to}`));
  assert.deepEqual(bad, []);
  // y un agregado o un plugin nunca sale de su carpeta
  const out = files.filter((f) => /^(engines|themes|plugins)\//.test(f) && !isTest(f)).flatMap((f) => [...statics(f), ...lazy(f)].filter((to) => !to.startsWith(f.split('/').slice(0, 2).join('/') + '/')).map((to) => `${f} → ${to}`));
  assert.deepEqual(out, []);
});

test('las reglas del dominio no conocen a quién les guarda ni a quién las llama', () => {
  // (lo que necesitan les llega: un repositorio, las tarjetas, quien lleva un pedido. Lo demás son contratos y textos)
  const domain = files.filter((f) => f.startsWith('server/domain/')), may = /^(server\/domain\/|character-sdk\/|public\/sdk\/|public\/i18n\.js$)/;
  assert.ok(domain.length >= 3);
  assert.deepEqual(domain.flatMap((f) => [...statics(f), ...lazy(f)].filter((to) => !may.test(to)).map((to) => `${f} → ${to}`)), []);
  for (const f of domain) assert.doesNotMatch(source[f], /node:(fs|sqlite|http|net|child_process)|\bfetch\(/, f);
});

test('ningún import apunta a un archivo que no existe, ni hay círculos', () => {
  assert.deepEqual(files.filter((f) => !isTest(f)).flatMap((f) => [...statics(f), ...lazy(f)].filter((to) => !fs.existsSync(path.join(ROOT, to))).map((to) => `${f} → ${to}`)), []);
  const state = {}, circles = [];
  const visit = (f, trail) => {
    if (state[f] === 2 || !source[f]) return;
    if (state[f] === 1) { circles.push([...trail.slice(trail.indexOf(f)), f].join(' → ')); return; }
    state[f] = 1; for (const to of statics(f)) visit(to, [...trail, f]); state[f] = 2;
  };
  for (const f of files) visit(f, []);
  assert.deepEqual(circles, []);
});

test('no hay módulos que nadie use', () => {
  const used = new Set(files.flatMap((f) => [...statics(f), ...lazy(f)]));
  const page = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  const loose = files.filter((f) => /^(server|public|tui)\//.test(f) && !used.has(f) && !page.includes(f.replace('public/', '')) && !files.some((g) => g !== f && source[g].includes(path.basename(f))) && f !== 'server/index.js');
  assert.deepEqual(loose, []);
});

test('el mapa del código nombra cada módulo, en los dos idiomas', () => {
  for (const doc of ['docs/internals.md', 'docs/internals.es.md']) {
    const text = fs.readFileSync(path.join(ROOT, doc), 'utf8'), map = text.slice(text.lastIndexOf('## ')); // el mapa es su última sección
    const named = new Set(map.match(/[\w-]+\.(?:js|mjs)/g));
    const missing = files.filter((f) => /^(server|public|tui|bin|scripts)\//.test(f) && !/^(server\/routes|public\/(sdk|locales))\//.test(f) && !named.has(path.basename(f)));
    assert.deepEqual(missing, [], `${doc}: di qué es cada uno`);
  }
});

test('cada función de la oficina es un archivo de server/routes, y dos no se quedan con la misma ruta', () => {
  const there = fs.readdirSync(path.join(ROOT, 'server/routes')).filter((f) => f !== 'index.js');
  assert.equal(FEATURES.length, there.length, 'una función por archivo, y todas en FEATURES');
  const table = routeTable().map((r) => `${r.method} ${r.pattern}`);
  assert.deepEqual(table.filter((r, i) => table.indexOf(r) !== i), []);
  assert.ok(source['server/server.js'].split('\n').length < 1050, 'server.js sólo junta las piezas: una ruta va en server/routes y un mensaje en server/messages.js');
});

// una dirección con sus partes variables cambiadas por algo que calce
const table = routeTable();
const known = (url) => table.some((r) => (r.re ? r.re.test(url) : r.pattern === url));
const TRY = ['tasks', '1', 'aa', 'a', 'w-aa', 'qa', 'done', 'pause', 'accept', '0123456789abcdef', 'intelligence', 'engines', 'engine', 'frame', 'claude-code', 'standup', 'cancel', '/areas'];
const reaches = (raw) => {
  const parts = raw.split(/\$\{[^}]*\}/);
  if (parts.length === 1) return known(raw);
  if (parts.length > 4) return true;
  const fill = (i, s) => (i === parts.length ? known(s.replace(/\/$/, '')) || known(s) : TRY.concat('').some((v) => fill(i + 1, s + v + parts[i])));
  return fill(1, parts[0]);
};

test('cada dirección que pide el código existe en la tabla de rutas', () => {
  const asked = files.filter((f) => /^(public|tui|bin|integrations|plugins)\//.test(f) && !isTest(f) || f === 'server/mcp.js')
    .flatMap((f) => [...source[f].matchAll(/['"`](\/v1\/(?:[^'"`?\s$]|\$\{[^}`]*\})*)/g)].map((m) => [f, m[1]]));
  assert.ok(asked.length > 150, `se leyeron ${asked.length}`);
  const missing = asked.filter(([, url]) => !url.endsWith('/') && url !== '/v1/ws' && !/^\/v1\/plugins\/[^/]+\/api/.test(url) && !reaches(url)).map(([f, url]) => `${f}: ${url}`);
  assert.deepEqual([...new Set(missing)], []);
});

test('la tabla de rutas y mensajes de docs/api está al día, en los dos idiomas', async () => {
  for (const [lang, file] of [['en', 'docs/api.md'], ['es', 'docs/api.es.md']]) {
    assert.equal(fs.readFileSync(path.join(ROOT, file), 'utf8'), await updated(lang), `${file}: corre «node scripts/routes.mjs --write»`);
  }
});
