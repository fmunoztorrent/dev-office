// Every contract that reads something from outside (a file, a form, a request), with the same damaged documents. A new
// contract is one more line of CONTRACTS: [its name, a good document, its check].
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { damaged } from './fixtures/damage.mjs';
import { checkCharacter, fillInputs } from '../character-sdk/index.js';
import { answersOf, checkApp } from '../character-sdk/app.js';
import { checkMessage, checkRequest } from '../character-sdk/talk.js';
import { cardOf, checkCard, checkFlow } from '../public/sdk/abilities.js';
import { checkManifest, checkSource, checkHooks, checkServer, checkClient } from '../plugin-sdk/index.js';
import { checkEngineManifest, checkThemeManifest } from '../public/sdk/manifest.js';
import { exportCharacter, parseCharacter } from '../public/character.js';
import { cleanTool } from '../public/tool-kit.js';
import { checkInvite } from '../server/domain/guests.js';
import { readHow } from '../server/casting.js';
import { applyLayer } from '../server/domain/layers.js';
import { checkOwn } from '../server/domain/own.js';
import { readAsk, readLink, readRoom } from '../server/domain/peers.js';
import { checkOrg } from '../server/domain/orgs.js';
import { arrange, checkLayout, checkScreen, fitLayout } from '../public/sdk/screen.js';
import { itemsOf } from '../server/archive-items.js';
import { exportSettings, parseSettings } from '../server/settings-io.js';
import { Sources } from '../server/sources.js';
import { openStore } from '../server/store.js';
import { checkPlan } from '../server/workshop.js';

const ROOT = path.join(import.meta.dirname, '..');
const read = (...file) => JSON.parse(fs.readFileSync(path.join(ROOT, ...file), 'utf8'));
const each = (dir, file, check, name) => fs.readdirSync(path.join(ROOT, dir)).filter((id) => fs.existsSync(path.join(ROOT, dir, id, file))).map((id) => [`${name} ${id}`, read(dir, id, file), check]);
const store = openStore(':memory:');
const RECIPE = { id: 'sana', version: '1.0.0', name: 'Sana', look: { name: 'Ana', shirt: '#112233' }, inputs: [{ id: 'q', type: 'text', label: 'l' }],
  wakes: [{ every: 5 }, { at: '09:00', days: [1] }], does: [{ do: 'read', source: 'x' }, { do: 'keep', where: [{ field: 'a', is: 1 }] }, { do: 'notify', title: '{a}' }] };

const CARD = cardOf({ id: 'crew:lupe', name: 'Lupe', kind: 'crew', icon: '🔎', does: 'Busca', asks: 'Buscar algo', words: true, available: true, why: '' });

const ROOM = { role: 'mate', auto: false, left: 3, waits: 0, doing: [{ place: 'tienda', what: 'x', at: 1 }], characters: [{ id: 'crew:lupe', name: 'Lupe', icon: '🔎', does: 'Busca', ready: true, can: [{ id: '', label: 'Buscar' }] }] };
const reads = (read) => (d) => { const x = read(d); return { ok: !!x, errors: x ? [] : ['not that'] }; };

const CONTRACTS = [
  ['lo que otra oficina dice de sí', ROOM, reads(readRoom)],
  ['un pedido, como lo cuenta otra oficina', { id: 'q-1', status: 'asking', progress: 'x', question: { text: '¿Cuál?', options: ['a', 'b'] }, result: '', error: '', files: [{ n: 0, name: 'a.png', get: true }] }, reads(readAsk)],
  ['un personaje', RECIPE, (d) => { fillInputs(d ?? {}, { q: 'z' }); return checkCharacter(d); }],
  ...each('plugins', 'plugin.json', checkManifest, 'el plugin'),
  ...each('engines', 'engine.json', checkEngineManifest, 'el motor'),
  ...each('themes', 'theme.json', checkThemeManifest, 'el tema'),
  ['un personaje con código, antes de escribirse', { id: 'fac', icon: '🧾', name: 'a', description: 'b', action: 'c', look: { name: 'Nora', shirt: '#112233' }, does: ['d'], spec: 'e',
    needs: { keys: [{ id: 'k', label: { en: 'K', es: 'K' }, help: 'h', url: 'https://x.test/k', optional: true }], programs: [{ id: 'ffmpeg' }], sites: ['x.test'] } }, checkPlan],
  ['lo que da un plugin', { route: 1, tools: [] }, checkHooks],
  ['la parte de la oficina de un plugin', { default: { setup: 1 } }, checkServer],
  ['la parte del navegador de un plugin', { default: { activate: 1 } }, checkClient],
  ['un tipo de fuente de datos', { kind: 'x1', label: { en: 'a', es: 'b' }, fields: [{ key: 'a', label: { en: 'a' } }] }, checkSource],
  ['una fuente de datos', { name: 'X', kind: 'http', office: 'main', note: 'n', config: { url: 'https://x.test', headers: { a: '${A}' } }, share: { agents: true } }, (d) => new Sources({ store: openStore(':memory:'), env: {} }).create(d)],
  ...['cli', 'http', 'mcp'].map((via) => [`una herramienta (${via})`, { via, name: 'x', preset: 'p', command: 'x --y', url: 'https://x.test', method: 'POST', headers: { a: 'b' }, args: ['a'], server: 's', notes: 'z', cost: 'c' }, (d) => cleanTool(d, { p: { via, command: 'y' } })]),
  ['un personaje compartido', exportCharacter('qa', { name: 'Ana', sex: 'f', shirt: '#112233', personality: 'calm' }), (d) => parseCharacter(JSON.stringify(d))],
  ['lo que se le pide a un personaje', { character: 'crew:lupe', action: 'x', text: 'y', source: { work: 'w-1' }, count: 2, office: 'main' }, checkRequest],
  ...[{ say: 'progress', text: 'x' }, { say: 'ask', text: '¿x?', options: ['a', 'b'] }, { say: 'deliver', title: 't', text: 'x', files: ['a.png'], data: { a: 1 } }, { say: 'fail', text: 'x' }].map((m) => [`lo que un personaje le dice a la oficina (${m.say})`, m, checkMessage]),
  ['lo que puede hacer un personaje', CARD, checkCard],
  ['varios personajes, uno tras otro', [{ character: 'crew:lupe', can: '', text: 'x', count: 1 }, { character: 'crew:lupe', can: '', text: 'y' }], (d) => checkFlow(d, [CARD])],
  ['lo que entra al archivo', { items: [{ kind: 'note', title: 'x', body: 'y', tags: ['a'], origin: 'o', config: { a: 1 } }] }, itemsOf],
  ['una organización', { v: 1, id: 'o-1', name: 'x', members: [{ character: 'manager', title: 'Dirección', reportsTo: null, owner: { kind: 'you', id: 'you' } }, { character: 'crew:lupe', title: '', reportsTo: 'manager', owner: { kind: 'you', id: 'you' } }], at: 1 }, checkOrg],
  ['lo que ve alguien de tu trabajo', { role: 'mate', name: 'Jefe', grants: [], auto: false, perDay: 5, until: null }, checkInvite],
  ['una invitación', { name: 'Rosa', grants: [{ character: 'crew:lupe', can: [''] }], auto: false, perDay: 5, until: 1 }, checkInvite],
  ['una app', { sdk: 1, id: 'app', version: '1.0.0', icon: '📱', name: { es: 'a' }, action: 'b', asks: [{ id: 'q', type: 'choice', label: 'l', options: ['a', 'b'], value: 'a' }, { id: 'n', type: 'number', label: 'm' }],
    does: [{ do: 'read', source: 's', query: { a: '{q}' } }, { do: 'keep', where: [{ field: 'x', over: '{n}' }] }, { do: 'check', text: '¿{last}?' }, { do: 'ask', to: 'crew:lupe', text: 'z', when: { field: 'q', is: 'a' } }], gives: { as: 'table', fields: [{ id: 't', label: 'T', type: 'link' }], like: 'x' } },
    (d) => { const out = checkApp(d); if (out.ok) answersOf(d, { n: '3', q: 7 }); return out; }],
  ['lo que cambiaste sobre otro personaje', { icon: '🧪', look: { name: 'Eva' }, does: [{ do: 'say', title: 'x' }], thinks: null }, (d) => checkCharacter(applyLayer(RECIPE, d, 'sana'))],
  ['quién hace cada parte de lo que pediste', [{ what: 'a', by: 'code', why: 'b' }, { what: 'c', by: 'agent' }], (d) => { readHow(d); return { ok: true }; }],
  ['lo tuyo de un personaje instalado', { id: 'x', instructions: 'Breve.', skills: { a: { from: 'f', files: { 'SKILL.md': '# A', 'img/a.png': { b64: 'AA==' } } } }, at: 1, before: [] }, checkOwn],
  ['la pantalla de un personaje', { blocks: [{ id: 'a', label: { en: 'A', es: 'A' }, keep: true }, { id: 'b', label: 'B', folded: true, folds: true }] }, (d) => { const c = checkScreen(d); if (c.ok) arrange(d.blocks, {}); return c; }],
  ['cómo quieres la pantalla de un personaje', { order: ['b', 'a'], hidden: ['a'], folded: ['b'], main: 'ir' }, (d) => { const b = [{ id: 'a' }, { id: 'b' }]; arrange(b, d); fitLayout(b, d, ['ir']); return checkLayout(d); }],
  ['los ajustes', exportSettings(store), (d) => parseSettings(JSON.stringify(d))],
];

for (const [name, good, check] of CONTRACTS) {
  test(`${name}: dañado, se rechaza con palabras y nunca se cae`, () => {
    let n = 0;
    for (const { doc, what } of damaged(good)) {
      let out;
      try { out = check(doc); } catch (err) { assert.fail(`${what}: ${err.message}`); }
      n++;
      if (out?.ok === false) assert.ok(out.errors?.length ? out.errors.every((e) => typeof e === 'string' && e) : out.error, `${what}: dice qué está mal`);
    }
    assert.ok(n > 18, 'se probó de verdad');
  });
}
