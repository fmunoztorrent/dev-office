// The plugins' tool kit (public/tool-kit.js): what an expert plugin works with (the designer's images, the community
// manager's posts, the researcher's transcription) is a preset, none, or yours by CLI, REST or MCP; keys only as
// environment variables. And what the plugin host does with it in a department's folder (server/plugins.js):
// tools/<plugin>.md, the MCP server and Claude Code's permissions; and a persona's quick actions (a brief).
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanTool, toolOf, toolConnector, toolAllows, howTo } from '../public/tool-kit.js';
import { PRESETS as IMAGE, HOWTO as IMAGE_HOWTO } from '../plugins/graphic-design/client/tool.js';
import { PRESETS as PUBLISH, HOWTO as PUBLISH_HOWTO, BUFFER_MCP } from '../plugins/social-media/client/tool.js';
import { PRESETS as TRANSCRIBE } from '../plugins/youtube/client/tool.js';
import { startServer } from '../server/server.js';

const dirs = [];
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-kit-'))); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('una herramienta es un preset del plugin, ninguna, o la tuya por CLI, REST o MCP; las claves sólo como variables de entorno', () => {
  for (const presets of [IMAGE, PUBLISH, TRANSCRIBE]) {
    for (const id of Object.keys(presets)) {
      const r = cleanTool(id, presets);
      assert.ok(r.ok, `${id}: ${JSON.stringify(r.error)}`);
      assert.equal(r.tool.preset, id);
    }
  }
  assert.deepEqual([cleanTool(null, IMAGE), cleanTool('off', IMAGE), cleanTool('', IMAGE)].map((r) => r.tool), [null, null, null]);
  assert.equal(cleanTool('midjourney', IMAGE).error.key, 'preset', 'un preset que no existe');
  assert.equal(cleanTool('buffer', IMAGE).ok, false, 'el preset de otro plugin no');
  // a preset with something changed keeps its preset under
  const comfy = cleanTool({ preset: 'comfyui', url: 'http://10.0.0.5:8188/prompt' }, IMAGE).tool;
  assert.deepEqual([comfy.via, comfy.url, comfy.preset, !!comfy.result], ['http', 'http://10.0.0.5:8188/prompt', 'comfyui', true]);
  // yours, any of the three ways
  const higgs = cleanTool({ via: 'http', name: 'Higgsfield', url: 'https://api.example.com/v1/generate', headers: { Authorization: 'Bearer ${HIGGSFIELD_KEY}' }, body: '{"prompt":"{prompt}"}' });
  assert.ok(higgs.ok, JSON.stringify(higgs.error));
  assert.equal(higgs.tool.name, 'higgsfield');
  assert.equal(cleanTool({ via: 'cli', command: 'python3 gen.py "{prompt}" {out}' }).tool.name, 'cli');
  assert.deepEqual(cleanTool({ via: 'mcp', name: 'social', command: 'npx', args: 'my-social-mcp --stdio' }).tool.args, ['my-social-mcp', '--stdio']);
  // what is refused, with the reason's key (the plugin says it in words: toolkit.err.<key>)
  assert.equal(cleanTool({ via: 'http', url: 'https://x.dev', headers: { 'x-api-key': 'sk-123456' } }).error.key, 'secret');
  assert.equal(cleanTool({ via: 'http', url: 'ftp://x' }).ok, false);
  assert.equal(cleanTool({ via: 'cli', command: ' ' }).ok, false);
  assert.equal(cleanTool({ via: 'mcp' }).ok, false);
  assert.equal(cleanTool({ via: 'grpc' }).error.key, 'via');
  // a bad one kept by hand is none, not an error
  assert.equal(toolOf({ via: 'grpc' }, IMAGE), null);
});

test('lo que lee el agente (tools/<plugin>.md): cómo llamarla, o que no hay y se detiene; y si cuesta, no vuelve a pedir confirmación', () => {
  assert.match(howTo(null, IMAGE_HOWTO), /Not configured\. Say so and stop/);
  const cli = howTo(toolOf('antigravity', IMAGE), IMAGE_HOWTO);
  assert.match(cli, /```bash\nagy /);
  assert.match(cli, /`\{out\}`/);
  const http = howTo(toolOf('openai', IMAGE), IMAGE_HOWTO);
  assert.match(http, /curl -sS -X POST 'https:\/\/api\.openai\.com\/v1\/images\/generations'/);
  assert.match(http, /\$\{OPENAI_API_KEY\}/, 'la clave queda como variable');
  assert.match(http, /never write a key's value/);
  assert.match(http, /costs money[\s\S]*request that asks for this work is the user's go-ahead/, 'una pagada no vuelve a pedir confirmación');
  assert.doesNotMatch(http, /ask the user|wait for their go-ahead|do not use it/, 'no espera confirmación humana');
  assert.doesNotMatch(http, /report_spend/, 'ya no hay gastos que reportar');
  const higgs = howTo(toolOf('higgsfield-claude', IMAGE), IMAGE_HOWTO);
  assert.match(higgs, /read the balance with its balance tool[\s\S]*data: \{ credits:/, 'después de la imagen lee el saldo para actualizar los créditos');
  const mcp = howTo(toolOf('buffer', PUBLISH), PUBLISH_HOWTO);
  assert.match(mcp, /MCP server, already in this folder's MCP config as `buffer`/);
  assert.deepEqual(toolConnector(toolOf('buffer', PUBLISH)), { kind: 'connector', name: 'buffer', config: { url: BUFFER_MCP } });
  assert.equal(toolConnector(toolOf('antigravity', IMAGE)), null);
  assert.equal(toolAllows(toolOf('antigravity', IMAGE))[0], 'Bash(agy:*)');
  assert.ok(toolAllows(toolOf('buffer', PUBLISH)).includes('mcp__buffer'));
  assert.ok(toolAllows(toolOf('gemini', IMAGE)).includes('Bash(curl:*)'));
  // an MCP server that answers with a link (Higgsfield) may download it; one that does not (Buffer), not
  assert.ok(toolAllows({ via: 'mcp', name: 'higgsfield', url: 'https://mcp.higgsfield.ai/mcp', download: true }).includes('Bash(curl:*)'));
  assert.ok(!toolAllows(toolOf('buffer', PUBLISH)).includes('Bash(curl:*)'));
  assert.deepEqual(toolAllows(null), []);
});

test('las acciones de una persona: un encargo a su departamento, sólo si el plugin está encendido y la acción existe', async () => {
  const s = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false } });
  const call = (method, p, body) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const dir = tmp();
  const runs = [];
  s.registry.run = (x) => { runs.push(x); return { ok: true, task: { id: 't1' } }; }; // nothing is launched
  try {
    // no marketing department yet: nowhere to send it
    let r = await call('POST', '/v1/plugins/graphic-design/brief', { action: 'image', text: 'un gato' });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    await call('POST', '/v1/offices', { name: 'Marketing', kind: 'marketing', path: dir, bin: path.join(dir, 'no-claude') });
    const persona = s.plugins.persona('graphic-design');
    assert.deepEqual(persona.actions.map((a) => a.id), ['image', 'post', 'variations']);
    assert.equal(persona.actions[0].label, 'Generar imagen', 'en el idioma de la oficina');
    r = await call('POST', '/v1/plugins/graphic-design/brief', { action: 'nada', text: 'x' });
    assert.equal(r.status, 400);
    r = await call('POST', '/v1/plugins/graphic-design/brief', { action: 'image', text: 'un gato en la luna' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(runs.length, 1);
    assert.match(runs[0].text, /graphic-design[\s\S]*un gato en la luna/);
    assert.match(runs[0].title, /Valentina|Diseñ/);
    assert.equal(s.store.getAgent(runs[0].target)?.office, 'marketing');
    // off: no brief
    await call('PUT', '/v1/plugins/graphic-design', { enabled: false });
    assert.equal((await call('POST', '/v1/plugins/graphic-design/brief', { action: 'image', text: 'x' })).status, 409);
    assert.equal(runs.length, 1);
  } finally { await s.close(); }
});
