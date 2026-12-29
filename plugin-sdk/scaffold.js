// A new plugin's folder, ready to grow: what `dev-team-office plugins new <id>` writes in your plugins folder
// (<data>/plugins/<id>). It keeps the contract (index.d.ts) from the first line: plugin.json, a server part with a
// route, an MCP tool and a data source driver, a browser part with its settings page, its texts, its skill and a
// test that runs with the SDK's test kit, without an office.

import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN_ID, SDK_VERSION } from './index.js';

const title = (id) => id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** The files of a new plugin: { 'plugin.json': '…', 'server/index.js': '…', … }. */
export function scaffoldFiles(id, { name = title(id) } = {}) {
  const manifest = {
    id, sdk: SDK_VERSION, version: '0.1.0', icon: '🧩',
    name: { en: name, es: name },
    description: { en: `${name}: what it does, in one line.`, es: `${name}: qué hace, en una línea.` },
    persona: { skill: id, look: { name, sex: 'f', style: 'concise', shirt: '#7c5cff', hair: '#3a2a1a', glasses: false } },
    departments: { kinds: ['dev'] },
    actions: [{ id: 'hello', makes: 'note', label: { en: 'Say hello', es: 'Saludar' }, prompt: { en: `Use the ${id} skill: say hello about `, es: `Usa la skill ${id}: saluda sobre ` } }],
  };
  return {
    'plugin.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'server/index.js': `// ${name}: the server part of the plugin (plugin-sdk/index.d.ts, ServerPart). It uses only ctx.

/** @type {import('SDK_TYPES').ServerPart} */
export default {
  setup(ctx) {
    return {
      // GET /v1/plugins/${id}/api/hello
      async route({ method, path }) {
        if (method === 'GET' && path === '/hello') return { json: { ok: true, text: ctx.t('hello', { name: ctx.persona()?.look.name || '${name}' }) } };
        return null;
      },
      // an MCP tool every agent sees as ${id.replace(/-/g, '_')}_hello
      tools: [{
        name: '${id.replace(/-/g, '_')}_hello', title: 'Say hello', description: 'Says hello (an example tool).',
        inputSchema: { type: 'object', properties: { to: { type: 'string' } } },
        run: ({ to = 'you' }) => ({ text: \`hello, \${to}\` }),
      }],
      snapshot: () => ({ hellos: ctx.state.get('hellos', 0) }),
    };
  },
};
`,
    'client/index.js': `// ${name}: the browser part of the plugin (plugin-sdk/index.d.ts, ClientPart). It uses only ctx.

/** @type {import('SDK_TYPES').ClientPart} */
export default {
  activate(ctx) {
    return {
      // its page in ⚙ › Plugins
      settings(el) {
        el.innerHTML = '';
        const p = document.createElement('p');
        p.textContent = ctx.t('about');
        el.append(p);
      },
      tip: () => [ctx.t('tip')],
    };
  },
};
`,
    'locales/en.js': `// ${name}: its texts in English (plugins.${id}.…).\nexport default { hello: 'Hello from {name}!', about: '${name} is ready: edit its folder and restart the office.', tip: 'An example plugin' };\n`,
    'locales/es.js': `// ${name}: sus textos en español (plugins.${id}.…).\nexport default { hello: '¡Hola de {name}!', about: '${name} está lista: edita su carpeta y reinicia la oficina.', tip: 'Un plugin de ejemplo' };\n`,
    [`skills/${id}/SKILL.md`]: `---\nname: ${id}\ndescription: ${name}: what its agent does with it (an example skill of a Dev Team Office plugin).\n---\n\n# ${name}\n\nWhat to do when a brief asks for this persona's work. Read \`tools/${id}.md\` in this folder if it is there.\n`,
    'test/plugin.test.js': `// ${name}: its own tests, with the SDK's test kit (no office needed). Run: node --test test/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupWith, request } from 'SDK_TESTING';
import { checkPlugin } from 'SDK';
import server from '../server/index.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));

test('keeps the contract', async () => {
  const r = await checkPlugin(new URL('..', import.meta.url).pathname);
  assert.deepEqual(r.errors, []);
});

test('says hello', async () => {
  const { live } = await setupWith(server, manifest, { texts: { 'plugins.${id}.hello': 'hi {name}' } });
  const out = await live.route(request('GET', '/hello'));
  assert.equal(out.json.text, 'hi ${name}');
  assert.equal(live.tools[0].run({ to: 'Ana' }).text, 'hello, Ana');
});
`,
  };
}

/** What the server part says until somebody writes it (the office does not take it for finished). */
export const UNWRITTEN = 'NOT WRITTEN YET';

/** The files of a character with code planned by talking (server/workshop.js): its own code does the work, with one button. */
export function plannedFiles(plan) {
  const { id, name, description, action, icon, look, needs } = plan;
  const manifest = {
    id, sdk: SDK_VERSION, version: '0.1.0', icon, name, description, persona: { look }, departments: { kinds: ['dev'] },
    actions: [{ id: 'do', own: true, makes: 'report', label: action }], ...(needs ? { needs } : {}),
  };
  return {
    'plugin.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'server/index.js': `// The server part of a Dev Team Office plugin (plugin-sdk/index.d.ts, ServerPart). It uses only ctx.

/** @type {import('SDK_TYPES').ServerPart} */
export default {
  setup(ctx) {
    return {
      // what the user asks: tell how it goes with office.progress('…') and end with an outcome
      async request(req, office) {
        throw new Error('${UNWRITTEN}');
      },
    };
  },
};
`,
    'locales/en.js': 'export default {};\n',
    'locales/es.js': 'export default {};\n',
    'test/plugin.test.js': `// Its own tests, with the SDK's test kit: no office and no network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupWith, askWith } from 'SDK_TESTING';
import server from '../server/index.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));

test('does what it is asked', async () => {
  const { live } = await setupWith(server, manifest);
  const { out } = await askWith(live, { text: 'hello' });
  assert.equal(out.say, 'deliver');
});
`,
  };
}

/**
 * Writes a new plugin in `root/<id>` (never over a folder that exists). `sdk`: where the SDK is, so its modules
 * import it by a path that works from there.
 * @returns {{ ok: boolean, dir?: string, files?: string[], error?: string }}
 */
export function scaffold(root, id, { name, files = scaffoldFiles(id, { name }), sdk = path.dirname(new URL(import.meta.url).pathname) } = {}) {
  if (!PLUGIN_ID.test(String(id || ''))) return { ok: false, error: `"${id}": a-z, 0-9 and -, starting with a letter` };
  const dir = path.join(root, id);
  if (fs.existsSync(dir)) return { ok: false, error: `${dir} already exists` };
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(dir, rel);
    const from = path.dirname(file);
    const rel2 = (p) => { const r = path.relative(from, p).split(path.sep).join('/'); return r.startsWith('.') ? r : `./${r}`; };
    fs.mkdirSync(from, { recursive: true });
    fs.writeFileSync(file, text.replaceAll("'SDK_TESTING'", `'${rel2(path.join(sdk, 'testing.js'))}'`).replaceAll("'SDK'", `'${rel2(path.join(sdk, 'index.js'))}'`).replaceAll("'SDK_TYPES'", `'${rel2(path.join(sdk, 'index.d.ts'))}'`));
  }
  return { ok: true, dir, files: Object.keys(files) };
}
