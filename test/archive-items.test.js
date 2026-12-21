// The archive's standard way in (server/archive-items.js): one item shape, as JSON Schema, for every kind; one item,
// a list or NDJSON; content as text, a file or a URL; the same origin again updates (never duplicates); each item
// answers on its own. By HTTP (/v1/archive/items, /v1/archive/schema) and by the MCP (add_to_archive). Nothing goes
// out to the network.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';
import { addItems, itemsOf, ITEM_SCHEMA, archiveSchema } from '../server/archive-items.js';

const server = () => startServer({ port: 0, socket: null, db: ':memory:', weather: false, places: false, standup: { every: 0 }, loops: { autostart: false }, plugins: { dirs: [] } });

test('el esquema: un item para todos los tipos del archivo, con su contenido como texto, archivo o URL', () => {
  const s = archiveSchema();
  assert.equal(s.item.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.deepEqual(s.kinds.map((k) => k.kind), ['note', 'decision', 'doc', 'term', 'minute', 'skill', 'connector', 'paper', 'article', 'prompt']);
  assert.ok(s.kinds.every((k) => k.description), 'cada tipo dice qué es');
  for (const f of ['kind', 'title', 'body', 'file', 'fetch', 'origin', 'tags', 'office', 'proposals']) assert.ok(ITEM_SCHEMA.properties[f], f);
  assert.equal(ITEM_SCHEMA.additionalProperties, false);
  // the shapes a request may have
  assert.equal(itemsOf({ title: 'a' }).items.length, 1);
  assert.equal(itemsOf([{ title: 'a' }, { title: 'b' }]).items.length, 2);
  assert.equal(itemsOf({ items: [{ title: 'a' }] }).items.length, 1);
  assert.equal(itemsOf('{"title":"a"}\n\n{"title":"b"}\n').items.length, 2, 'NDJSON');
  assert.ok(itemsOf('{"title":').error);
  assert.ok(itemsOf({ items: [] }).error);
  assert.ok(itemsOf(Array.from({ length: 201 }, () => ({ title: 'x' }))).error, 'a lo más 200');
});

test('cada tipo entra igual; el mismo origen otra vez actualiza o queda igual; cada item contesta por su cuenta', async () => {
  const store = openStore(':memory:');
  const save = (x) => (x.id ? store.updateKnowledge(x.id, x) : store.createKnowledge(x));
  const pages = { 'https://wiki.example.com/pagos': '<html><head><title>Pagos</title></head><body><h1>Pagos</h1><p>Cómo cobramos.</p></body></html>' };
  const fetchUrl = async (url) => (pages[url] ? { ok: true, title: 'Pagos', text: 'Cómo cobramos.', origin: url } : { ok: false, error: 'HTTP 404' });
  try {
    let out = await addItems([
      { kind: 'note', title: 'Los viernes no se despliega', origin: 'crm:nota/1' },
      { kind: 'term', title: 'SKU', body: 'Código de producto', tags: ['código de producto'] },
      { kind: 'skill', name: 'release-notes', title: 'Escribe las notas de versión', body: '# Notas\n…' },
      { kind: 'connector', name: 'sentry', title: 'Errores de producción', url: 'https://mcp.sentry.dev/mcp' },
      { kind: 'paper', title: 'Cómo medimos', body: '…', proposals: [{ target: 'company', text: 'Mide antes de optimizar' }] },
      { file: { name: 'guia.md', text: '# Guía de estilo\n\nUsa tú.' } },
      { fetch: 'https://wiki.example.com/pagos' },
      { kind: 'receta', title: 'x' },
      { title: 'x', color: 'rojo' },
      { kind: 'note' },
      { fetch: 'https://wiki.example.com/nada' },
      { title: 'x', body: 'y', file: { name: 'a.md', text: 'b' } },
    ], { save, store, source: 'mi-crm', fetchUrl });
    assert.equal(out.ok, false);
    assert.deepEqual([out.created, out.updated, out.same, out.failed], [7, 0, 0, 5]);
    assert.deepEqual(out.results.slice(0, 7).map((r) => [r.kind, r.action]), [['note', 'created'], ['term', 'created'], ['skill', 'created'], ['connector', 'created'], ['paper', 'created'], ['doc', 'created'], ['doc', 'created']]);
    assert.match(out.results[7].error, /kind/);
    assert.match(out.results[8].error, /color/);
    assert.match(out.results[9].error, /title/);
    assert.match(out.results[10].error, /404/);
    assert.match(out.results[11].error, /only one/);
    // what it kept: the file's and the page's title and origin, who sent it
    const guide = store.getKnowledge(out.results[5].id);
    assert.deepEqual([guide.title, guide.origin, guide.source], ['Guía de estilo', 'guia.md', 'mi-crm']);
    assert.equal(store.getKnowledge(out.results[6].id).origin, 'https://wiki.example.com/pagos');
    assert.equal(store.getKnowledge(out.results[3].id).config.url, 'https://mcp.sentry.dev/mcp');
    assert.equal(store.getKnowledge(out.results[4].id).config.proposals.length, 1);
    const n = store.listKnowledge({ limit: 500 }).length;

    // again: nothing is duplicated; what changed is updated, what did not stays as it is
    out = await addItems([
      { kind: 'note', title: 'Los viernes no se despliega', origin: 'crm:nota/1' },
      { kind: 'note', title: 'Los viernes no se despliega a producción', origin: 'crm:nota/1' },
      { kind: 'skill', name: 'release-notes', title: 'Escribe las notas de versión', body: '# Notas v2' },
      { fetch: 'https://wiki.example.com/pagos' },
    ], { save, store, source: 'mi-crm', fetchUrl });
    assert.deepEqual(out.results.map((r) => r.action), ['same', 'updated', 'updated', 'same']);
    assert.equal(store.listKnowledge({ limit: 500 }).length, n, 'nada duplicado');
    assert.equal(store.findKnowledgeByOrigin('crm:nota/1').title, 'Los viernes no se despliega a producción');
  } finally { store.close(); }
});

test('por HTTP (JSON y NDJSON, con quién lo manda) y por el MCP: el mismo item, la misma respuesta', async () => {
  const s = await server();
  const call = (method, p, body, headers = {}) => fetch(`${s.url}${p}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    let r = await call('GET', '/v1/archive/schema');
    assert.equal(r.status, 200);
    assert.equal(r.body.item.$id, 'dev-team-office/archive-item');
    r = await call('POST', '/v1/archive/items', { items: [{ kind: 'decision', title: 'Usamos Postgres', body: 'Por las transacciones', origin: 'adr:0007' }] }, { 'x-source': 'adr-tool' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(s.store.findKnowledgeByOrigin('adr:0007').source, 'adr-tool');
    r = await call('POST', '/v1/archive/items', '{"kind":"decision","title":"Usamos Postgres","body":"Por las transacciones","origin":"adr:0007"}\n{"kind":"note","title":"Otra"}\n', { 'content-type': 'application/x-ndjson' });
    assert.equal(r.status, 201);
    assert.deepEqual(r.body.results.map((x) => x.action), ['same', 'created']);
    r = await call('POST', '/v1/archive/items', { items: [{ kind: 'nada', title: 'x' }] });
    assert.equal(r.status, 400);
    assert.equal(r.body.failed, 1);
    assert.equal((await call('POST', '/v1/archive/items', { items: [] })).status, 400);
    // the MCP: the same shape, its tool listed with the item's schema
    const { createMcp } = await import('../server/mcp.js');
    const mcp = createMcp({ base: s.url, socket: null, cwd: '/tmp', openStore: () => s.store, env: {} });
    const tool = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.find((x) => x.name === 'add_to_archive');
    assert.ok(tool, 'add_to_archive en el MCP');
    assert.deepEqual(tool.inputSchema.properties.items.items.properties.kind.enum, ITEM_SCHEMA.properties.kind.enum);
    const got = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'add_to_archive', arguments: { items: [{ kind: 'term', title: 'Churn', body: 'Clientes que se van', origin: 'glosario:churn' }, { kind: 'note', title: 'Usamos Postgres', origin: 'adr:0007' }] } } })).result;
    assert.ok(!got.isError, got.content[0].text);
    assert.match(got.content[0].text, /2 created, 0 updated, 0 unchanged, 0 failed/, 'el mismo origen con otro tipo es otra entrada: no pisa la decisión');
    assert.equal(s.store.listKnowledge({ kind: 'decision' }).length, 1);
    assert.equal(s.store.findKnowledgeByOrigin('glosario:churn').kind, 'term');
  } finally { await s.close(); }
});
