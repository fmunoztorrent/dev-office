// The game's shell (public/index.html): where the buttons live, the settings' way back and the modal
// close buttons (one X at the top right of every dialog). Read from the HTML: no browser needed.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { promptTargets, composePrompt, PROMPT_MAX } from '../public/prompt-ui.js';
import { repoMeta } from '../public/architecture-ui.js';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const between = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); return a < 0 || b < 0 || b < a ? '' : html.slice(a, b); };
const tag = (id) => { const i = html.indexOf(`id="${id}"`); if (i < 0) return ''; const a = html.lastIndexOf('<', i); const b = html.indexOf('</button>', i); return html.slice(a, b + 9); };

test('el encabezado del juego: la vista, pantalla completa y ajustes van junto al selector de oficina; el prompt va solo fuera del dock', () => {
  const top = between('<div class="hud hud-tl">', '<span id="conn"');
  for (const id of ['view-mode', 'fullscreen', 'open-settings']) assert.match(top, new RegExp(`id="${id}"`), `${id} en la barra superior`);
  const dock = between('<div class="hud dock" id="dock"', '<!-- the prompt goes alone');
  for (const id of ['view-mode', 'fullscreen', 'open-settings', 'open-prompt']) assert.doesNotMatch(dock, new RegExp(`id="${id}"`), `${id} no va en el dock`);
  for (const id of ['open-log', 'open-work', 'open-loops-dock', 'open-daily']) assert.match(dock, new RegExp(`id="${id}"`), `${id} sigue en el dock`);
  assert.match(tag('open-prompt'), /prompt-float/, 'el prompt va flotante y aparte');
  assert.ok(html.includes('id="models-hud"'), 'el contador de modelos');
});

test('los ajustes tienen su botón para volver a la oficina, aparte del paso anterior', () => {
  assert.match(tag('settings-office'), /Volver a la oficina|Back to the office/);
  assert.match(html, /id="settings-close"[\s\S]*?data-i18n="settings.backStep"/);
});

test('las modales: botón X arriba a la derecha en todas, y ningún «Cerrar» abajo que haga lo mismo', () => {
  for (const id of ['services', 'sources', 'agent-ask', 'directives', 'order', 'impact-graph', 'loops', 'suggestions', 'archive', 'work', 'clarify', 'phone', 'prompt', 'ask', 'daily', 'inbox', 'brief']) {
    const dlg = between(`<dialog id="${id}"`, '</dialog>');
    assert.ok(dlg, `la modal ${id} está`);
    const head = between(`<dialog id="${id}"`, '</header>');
    assert.match(head, /class="brief-x"/, `${id}: su X arriba a la derecha`);
  }
  for (const gone of ['dv-done', 'or-cancel', 'brief-cancel']) assert.ok(!html.includes(`id="${gone}"`), `sin botón de cerrar abajo (${gone})`);
});

test('el prompt directo con un input (un artículo): va primero y entero si cabe; si no, con su id del archivo; nunca pasa del tope', () => {
  const input = { kind: 'article', id: 42, title: 'Prompts que funcionan', label: 'el artículo', icon: '📰', body: '# Prompts\n\nUsa ejemplos cortos.' };
  const head = '📥 Input: el artículo «Prompts que funcionan» (id en el archivo 42)';
  const more = '… (el resto está en el archivo: get_knowledge 42)';
  assert.equal(composePrompt('  Resúmelo en 3 puntos.  ', null), 'Resúmelo en 3 puntos.', 'sin input, tal cual');
  const short = composePrompt('Resúmelo en 3 puntos.', input, { head, more });
  assert.equal(short, `${head}\n│ # Prompts\n│ \n│ Usa ejemplos cortos.\n\nResúmelo en 3 puntos.`);
  // a long article is clipped (a whole-line budget) and says where the rest is; the prompt stays whole
  const long = { ...input, body: Array.from({ length: 400 }, (_, i) => `Línea ${i} ${'x'.repeat(40)}`).join('\n') };
  const asked = 'Lo importante: sus tres reglas.';
  const cut = composePrompt(asked, long, { head, more });
  assert.ok(cut.length <= PROMPT_MAX, `${cut.length} <= ${PROMPT_MAX}`);
  assert.ok(cut.startsWith(`${head}\n│ Línea 0 `));
  assert.ok(cut.endsWith(`${more}\n\n${asked}`), 'dice dónde está el resto y conserva el prompt');
  const kept = cut.split('\n').filter((l) => l.startsWith('│ Línea '));
  assert.ok(kept.length > 2 && kept.length < 400, `${kept.length} líneas entran`);
  assert.ok(kept.every((l) => l.endsWith('x'.repeat(40))), 'corta por líneas, no a mitad de una');
  // what you wrote alone does not fit: no se envía
  assert.equal(composePrompt('x'.repeat(PROMPT_MAX + 1), null), null);
  assert.equal(composePrompt('x'.repeat(PROMPT_MAX + 1), input, { head, more }), null);
});

test('el prompt a un agente del dock no trae listado de artículos; el plugin de YouTube ofrece usar un artículo como input', async () => {
  const promptDlg = between('<dialog id="prompt"', '</dialog>');
  assert.match(promptDlg, /id="dp-input"/, 'el lugar del input adjunto');
  assert.doesNotMatch(promptDlg, /artículo|article|knowledge/i, 'sin listado de artículos en el prompt del dock');
  const desk = fs.readFileSync(new URL('../plugins/youtube/client/desk.js', import.meta.url), 'utf8');
  assert.match(desk, /ctx\.lib\.openPrompt\?\.\(\{[\s\S]*?input: \{ kind: 'article'/);
  const en = (await import('../plugins/youtube/locales/en.js')).default;
  const es = (await import('../plugins/youtube/locales/es.js')).default;
  assert.equal(es.desk.ui.useAsPrompt, 'Utilizar como input para prompt');
  assert.equal(/input/i.test(en.desk.ui.useAsPrompt), true);
});

test('el input adjunto al prompt no se puede quitar y un título largo no desborda el modal', () => {
  const src = fs.readFileSync(new URL('../public/prompt-ui.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /dp-input-x|inputRemove|remove\.onclick/, 'el input adjunto no tiene botón para quitarlo');
  assert.match(src, /inputBox\.append\(label, name\)/, 'se dibuja sólo la etiqueta y el input');
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const rule = css.match(/\.prompt-dlg \.dp-input\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(rule, /min-width:\s*0/, 'la caja del input puede encogerse dentro del grid');
  assert.match(rule, /max-width:\s*100%/, 'no se sale del ancho del modal');
  assert.doesNotMatch(css, /\.prompt-dlg \.dp-input-x/, 'sin estilo para un botón de quitar');
  for (const file of ['../public/locales/es.js', '../public/locales/en.js']) {
    const loc = fs.readFileSync(new URL(file, import.meta.url).pathname, 'utf8');
    assert.doesNotMatch(loc, /\binputRemove\b/, `${file}: sin texto para quitar el input`);
  }
});

test('el prompt directo: la oficina (su código) va primero, sin repetirse, y las personas de plugins no son destinos', () => {
  const office = '/Users/me/Workspace/dev-team-office';
  const agents = [
    { id: 'office', name: 'dev-team-office', path: office, registered: true },
    { id: 'tienda', name: 'tienda', path: '/Users/me/Workspace/tienda', registered: true },
    { id: 'tienda-2', name: 'tienda otra vez', path: '/Users/me/Workspace/tienda', registered: true },
    { id: 'sofia', name: 'Sofía · pi', path: '/Users/me/.dev-team-office/plugin-agents/youtube', registered: true },
    { id: 'valentina', name: 'Valentina · claude-code', path: '/Users/me/.dev-team-office/plugin-agents/graphic-design', registered: true },
    { id: 'tomas', name: 'Tomás · claude-code', path: '/Users/me/.dev-team-office/plugin-agents/social-media', registered: true },
    { id: 'session:x', name: 'x', path: '/tmp/x', registered: false },
  ];
  assert.deepEqual(promptTargets(agents, office).map((x) => x.id), ['tienda']);
  assert.deepEqual(promptTargets(agents, '/otro').map((x) => x.id), ['office', 'tienda'], 'sin carpeta de la oficina repetida, el suyo queda');
});

test('un clic en una caja abre su diagrama en un modal: en el mapa, en la revisión y en el árbol de impacto', () => {
  const arch = fs.readFileSync(new URL('../public/architecture-ui.js', import.meta.url), 'utf8');
  assert.match(arch, /const deeper = !!sc && !sameScope\(sc, st\.scope\);/);
  assert.match(arch, /if \(deeper && !selectOnly\) return open\(\);/);
  assert.match(arch, /openDiagram\(sc, nodeOf\(n\.ref\)\)/);
  assert.match(arch, /g\.onclick = \(e\) => activate\(e\.shiftKey\);/);
  assert.match(arch, /class: 'brief settings arch-dialog'/);
  assert.match(arch, /dlg\.classList\.toggle\('is-full', next\)/);
  assert.match(arch, /A\('fullscreen'\)/);
  assert.match(arch, /A\('exitFullscreen'\)/);
  assert.match(arch, /'data-show': '1', onclick: \(e\) => \{ if \(!e\.target\.closest\('button'\)\) show\(f\); \}/);
  const impact = fs.readFileSync(new URL('../public/impact-ui.js', import.meta.url), 'utf8');
  assert.match(impact, /g\.addEventListener\('click', open\);/);
  assert.match(impact, /g\.addEventListener\('keydown', \(e\) => \{[\s\S]*?Enter[\s\S]*?open\(\);/);
});

test('la biblioteca muestra los prompts y los ofrece como input para otro prompt', () => {
  const floors = fs.readFileSync(new URL('../public/floors-ui.js', import.meta.url), 'utf8');
  assert.match(floors, /const KINDS = \[[^\]]*'prompt'/, 'el archivo tiene el tipo prompt');
  assert.match(floors, /prompt: '⌨'/, 'su icono');
  assert.match(floors, /openPrompt\?\.\(\{ input:/, 'un botón usa la entrada como input');
  assert.match(floors, /useAsPrompt/);
  const main = fs.readFileSync(new URL('../public/main.js', import.meta.url), 'utf8');
  assert.match(main, /createArchiveUi\(\{[\s\S]*?openPrompt: \(o\) => promptUi\.open\(o\)/);
  for (const loc of ['es', 'en']) {
    const file = fs.readFileSync(new URL(`../public/locales/${loc}.js`, import.meta.url), 'utf8');
    assert.match(file, /knowledgeKind: \{[^\n]*prompt:/, `${loc}: el tipo prompt`);
    assert.match(file, /useAsPrompt:/, `${loc}: la acción de usarlo como input`);
  }
});

test('la etiqueta de un repositorio dice qué es: el oficio de la persona de un plugin o la carpeta, no el nombre del agente', () => {
  const yt = repoMeta({ name: 'Sofía · pi', path: '/home/me/.dev-team-office/plugin-agents/youtube', kind: 'other' });
  assert.deepEqual([yt.label, yt.icon, yt.sub], ['Investigadora de YouTube', '🎬', 'Sofía · pi']);
  const tomas = repoMeta({ name: 'Tomás · claude-code', path: '/home/me/.dev-team-office/plugin-agents/social-media', kind: 'other' });
  assert.deepEqual([tomas.label, tomas.icon], ['Community manager', '📣']);
  const custom = repoMeta({ name: 'Ana · pi', path: '/home/me/.dev-team-office/plugin-agents/mi-equipo', kind: 'other' });
  assert.equal(custom.label, 'Mi Equipo', 'un plugin sin oficio conocido se humaniza');
  const gen = repoMeta({ name: 'api', path: '/home/me/code/widgets', kind: 'backend' });
  assert.deepEqual([gen.label, gen.sub], ['Widgets', 'backend / core']);
  const normal = repoMeta({ name: 'App de perfumes', path: '/home/me/everydayparfum', kind: 'mobile' });
  assert.deepEqual([normal.label, normal.sub], ['App de perfumes', 'app móvil']);
});
