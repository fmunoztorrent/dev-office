// Languages: English by default, Spanish available from the start; the language is saved in the
// database and shared by the server, the terminal and the web. (This file does NOT import ./es.js: it tests English.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import WebSocket from 'ws';
import en from '../public/locales/en.js';
import es from '../public/locales/es.js';
import { t, ta, listOf, setLanguage, getLanguage, LANGUAGES } from '../public/i18n.js';
import { createSim, TEAM, personOf, applyAppearance, phaseInfo } from '../public/sim.js';
import { describe } from '../server/roles.js';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { SETTINGS_GROUPS, SETTINGS_SECTIONS } from '../public/settings-sections.js';

const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
const get = (o, k) => k.split('.').reduce((x, y) => x?.[y], o);
const vars = (s) => (typeof s === 'string' ? [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',') : '');

test('los dos idiomas tienen las mismas claves y las mismas {variables}', () => {
  assert.deepEqual(Object.keys(LANGUAGES), ['en', 'es']);
  const a = flat(en), b = flat(es);
  assert.deepEqual(a.filter((k) => !b.includes(k)), [], 'faltan en español');
  assert.deepEqual(b.filter((k) => !a.includes(k)), [], 'faltan en inglés');
  for (const k of a) assert.equal(vars(get(en, k)), vars(get(es, k)), k);
  for (const k of a) if (Array.isArray(get(en, k))) assert.ok(get(en, k).length && get(es, k).length, k);
});

/** Repeated keys in an object literal (the later one silently wins): their paths. */
function repeatedKeys(src) {
  const out = [];
  const stack = [{ keys: new Set(), name: '' }];
  let i = 0, expectKey = true, last = '';
  const key = (k) => {
    const top = stack.at(-1);
    last = k;
    if (!top?.keys) return;
    if (top.keys.has(k)) out.push([...stack.slice(1).map((s) => s.name), k].join('.'));
    top.keys.add(k);
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      const str = src.slice(i + 1, j);
      i = j + 1;
      if (expectKey && /^\s*:/.test(src.slice(i, i + 4))) key(str);
      expectKey = false;
      continue;
    }
    if (c === '{') { stack.push({ keys: new Set(), name: last }); expectKey = true; i++; continue; }
    if (c === '[') { stack.push({ keys: null, name: last }); expectKey = false; i++; continue; }
    if (c === '}' || c === ']') { stack.pop(); expectKey = false; i++; continue; }
    if (c === ',') { expectKey = !!stack.at(-1)?.keys; i++; continue; }
    if (expectKey && /[A-Za-z_$]/.test(c)) {
      const word = /^[\w$]+/.exec(src.slice(i, i + 80))[0];
      i += word.length;
      if (/^\s*:/.test(src.slice(i, i + 4))) key(word);
      expectKey = false;
      continue;
    }
    if (!/\s/.test(c)) expectKey = false;
    i++;
  }
  return out;
}

test('los textos de cada plugin (plugins/<id>/locales): las mismas claves y {variables} en los dos idiomas, sin repetidas', async () => {
  const root = new URL('../plugins/', import.meta.url);
  const ids = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && fs.existsSync(new URL(`${d.name}/locales/en.js`, root))).map((d) => d.name);
  assert.ok(ids.includes('youtube'));
  for (const id of ids) {
    const [pe, ps] = await Promise.all(['en', 'es'].map((l) => import(new URL(`${id}/locales/${l}.js`, root)).then((m) => m.default)));
    const a = flat(pe), b = flat(ps);
    assert.deepEqual(a.filter((k) => !b.includes(k)), [], `${id}: faltan en español`);
    assert.deepEqual(b.filter((k) => !a.includes(k)), [], `${id}: faltan en inglés`);
    for (const k of a) assert.equal(vars(get(pe, k)), vars(get(ps, k)), `${id}: ${k}`);
    for (const l of ['en', 'es']) assert.deepEqual(repeatedKeys(fs.readFileSync(new URL(`${id}/locales/${l}.js`, root), 'utf8')), [], `${id}/${l}`);
  }
});

test('ningún idioma repite una clave (la segunda taparía a la primera sin avisar)', () => {
  assert.deepEqual(repeatedKeys("export default { a: { x: 'p: {', y: [{ k: 1 }, { k: 2 }], x: `q` }, b: 1, a: 2 }"), ['.a.x', '.a']);
  for (const lang of ['en', 'es']) assert.deepEqual(repeatedKeys(fs.readFileSync(new URL(`../public/locales/${lang}.js`, import.meta.url), 'utf8')), [], lang);
});

test('cada sección de los ajustes tiene su nombre, para qué es y las palabras del buscador, y cada grupo su nombre', () => {
  assert.equal(new Set(SETTINGS_SECTIONS).size, SETTINGS_SECTIONS.length);
  for (const dict of [en, es]) {
    for (const [group] of SETTINGS_GROUPS) assert.equal(typeof dict.settings.groups[group], 'string', group);
    for (const id of SETTINGS_SECTIONS) for (const k of ['nav', 'desc', 'words']) assert.ok(dict.settings[k][id]?.length > 2, `${k}.${id}`);
    for (const k of ['nav', 'desc', 'words']) assert.deepEqual(Object.keys(dict.settings[k]).sort(), [...SETTINGS_SECTIONS].sort(), k);
    // the review's findings (server/architecture.js) each have their sentence
    const codes = [...fs.readFileSync(new URL('../server/architecture.js', import.meta.url), 'utf8').matchAll(/finding\('(?:warn|info)', '(\w+)'/g)].map((m) => m[1]);
    assert.ok(codes.length > 5);
    for (const code of codes) assert.ok(dict.arch.findings[code], code);
    assert.deepEqual(Object.keys(dict.arch.findings).sort(), [...new Set(codes)].sort(), 'ni de más ni de menos');
  }
});

test('inglés por defecto; español al elegirlo (y uno desconocido vuelve al inglés)', () => {
  assert.equal(getLanguage(), 'en');
  assert.equal(t('conn.live'), 'live');
  assert.equal(t('err.noDir', { dir: '/x' }), 'the directory /x does not exist');
  assert.equal(t('settings.offices.reposCount', { n: 0 }), '0 repos', 'el 0 también se escribe');
  assert.equal(t('err.noDir', {}), 'the directory  does not exist', 'lo que falta queda vacío');
  assert.equal(listOf(['Ana', 'Leo', 'Sol']), 'Ana, Leo, and Sol');
  assert.equal(describe('Edit', { file_path: 'src/api.js' }), 'Editing api.js');
  assert.equal(personOf('security').title, 'Security');
  assert.equal(phaseInfo('historia').label, 'Story');
  setLanguage('es');
  try {
    assert.equal(t('conn.live'), 'en vivo');
    assert.equal(listOf(['Ana', 'Leo', 'Sol']), 'Ana, Leo y Sol');
    assert.equal(describe('Edit', { file_path: 'src/api.js' }), 'Editando api.js');
    assert.equal(personOf('security').title, 'Seguridad', 'el cargo que no se personalizó cambia de idioma');
    assert.equal(phaseInfo('historia').label, 'Historia');
    // a customized title stays as it is
    applyAppearance({ frontend: { title: 'Ilustradora' } });
    setLanguage('en');
    assert.equal(TEAM.frontend.title, 'Ilustradora');
    applyAppearance({});
    assert.equal(TEAM.frontend.title, 'Frontend');
    assert.equal(setLanguage('klingon'), 'en');
    assert.ok(ta('sim.replies').length > 3);
  } finally { setLanguage('en'); applyAppearance({}); }
});

test('la vida de la oficina habla el idioma del juego (con los nombres actuales del equipo)', () => {
  let now = 0;
  const sim = createSim({ clock: () => now, random: () => 0.5, wall: () => new Date(2026, 9, 16, 10, 0).getTime() });
  const said = new Set();
  const run = (s) => { for (let i = 0; i < s * 20; i++) { now += 50; sim.step(0.05, now); for (const a of Object.values(sim.agents)) if (a.bubble) said.add(a.bubble.text); } };
  run(1);
  sim.handle({ kind: 'pane_open', role: 'backend', pane: 'w1:p2', text: 'API' });
  run(12);
  assert.ok(said.has('Diego, pane w1:p2 is yours: API'), [...said].join(' | '));
  // a subagent is a newcomer: the card goes to them, by their name
  sim.handle({ kind: 'subagent_start', role: 'backend', subId: 's1', text: 'API' });
  run(20); // the newcomer's desk is in the front row: a longer walk for Marco
  assert.ok(said.has(`${sim.ghosts[0].cfg.name}, this one is yours: API`), [...said].join(' | '));
  applyAppearance({ backend: { name: 'Bruno' } });
  try {
    sim.handle({ kind: 'pane_open', role: 'backend', pane: 'w1:p3', text: 'DB' });
    run(30); // Marco first comes back from the newcomer's desk
    assert.ok(said.has('Bruno, pane w1:p3 is yours: DB'), [...said].join(' | '));
    sim.handle({ kind: 'waiting', text: 'Bash?' });
    run(15);
    assert.ok(said.has('We need your OK! ✋'), [...said].join(' | ')); // the manager, at the whiteboard
  } finally { applyAppearance({}); }
});

test('el idioma se guarda en la base y lo comparten todos: los errores de la API, los eventos y la web', async () => {
  delete process.env.DEV_TEAM_OFFICE_LANG;
  const store = openStore(':memory:');
  assert.equal(store.getPrefs().lang, 'en', 'inglés por defecto');
  const server = await startServer({ port: 0, socket: null, db: store, weather: false });
  const ws = new WebSocket(server.url.replace('http', 'ws') + '/v1/ws');
  const prefs = [];
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'prefs') prefs.push(m.prefs); });
  await new Promise((r) => ws.on('open', r));
  const put = (body) => fetch(`${server.url}/v1/settings`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  try {
    assert.equal((await put({ prefs: { lang: 'tlh' } })).error, 'unknown language: tlh');
    assert.equal((await put({ prefs: { lang: 'es' } })).prefs.lang, 'es');
    assert.equal(store.getPrefs().lang, 'es');
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(prefs.at(-1)?.lang, 'es', 'las interfaces abiertas se enteran');
    const r = await fetch(`${server.url}/v1/agents`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ harness: 'pi' }) }).then((x) => x.json());
    assert.equal(r.error, 'falta la ruta');
    const [ev] = server.company.ingest('claude-code', { hook_event_name: 'PreToolUse', session_id: 's', cwd: '/p', tool_name: 'Read', tool_input: { file_path: '/p/a.md' } });
    assert.equal(ev.text, 'Leyendo a.md');
    assert.equal((await fetch(`${server.url}/v1/state`).then((x) => x.json())).office.name, 'Desarrollo');
  } finally {
    ws.close();
    await server.close();
    setLanguage('en');
  }
});

test('«{n} tarea(s)» se dice en singular o en plural según el número, en los dos idiomas', () => {
  const was = getLanguage();
  try {
    for (const [lang, key, one, many] of [['es', 'monitor.tasks', /1 tarea /, /3 tareas /], ['es', 'impact.ui.count', /1 nodo · 1 relación$/, /3 nodos · 3 relaciones$/], ['en', 'monitor.tasks', /1 task /, /3 tasks /]]) {
      setLanguage(lang);
      const say = (n) => t(key, { n, e: n });
      assert.match(say(1), one); assert.match(say(3), many); assert.match(say(0), new RegExp(many.source.replace(/3/g, '0')));
    }
    setLanguage('es');
    assert.equal(t('ideas.checkup.pictures.why', { n: 1 }).includes('(s)'), false);
    // what someone wrote is never touched
    assert.match(t('retro.title', { task: 'arreglar 2 cosa(s)', office: 'x' }), /2 cosa\(s\)/);
  } finally { setLanguage(was); }
});
