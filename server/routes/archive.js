// The archive: the company's knowledge (notes, decisions, docs, minutes), its skills and its connectors; its search as a
// RAG, its standard way in, and the knowledge loop's proposals with the work log they come from.
import { refuse, reply, result } from '../router.js';
import { search as ragSearch } from '../rag.js';
import { fromFile, fromUrl } from '../ingest.js';
import { addItems, archiveSchema, itemsOf } from '../archive-items.js';
import { t } from '../../public/i18n.js';

export function archiveRoutes(route, { store, archive, embedder, indexer, plugins, curation, floor, bus, prefs, officesChanged }) {
  const saved = (out) => result(out, out.created ? 201 : 200);

  route('GET', '/v1/knowledge', ({ q }) => {
    const query = q('q'), entries = archive.list({ kind: q('kind'), q: query, office: q('office'), limit: q('limit') });
    if (query && q('from') === 'agent') floor('archive', 'search', { text: query });
    return { entries, counts: archive.counts() };
  });
  route('POST', '/v1/knowledge', async ({ body }) => saved(archive.save(await body(), { source: t('events.you') })));
  // the chunks that answer a search, with an id to cite them (lexical and, with an embedding provider, semantic).
  // A search that finds nothing is recorded as a gap.
  route('GET', '/v1/knowledge/search', async ({ q }) => {
    const query = q('q') || '';
    const out = await ragSearch(store, query, { office: q('office') || null, project: q('project') || null, k: Math.min(20, Number(q('k')) || 5), embedder, source: q('source') || null, gap: q('from') === 'agent' });
    if (query && q('from') === 'agent') floor('archive', 'search', { text: query });
    return reply(200, { ok: true, ...out });
  });
  // a document into the archive: { url } or { name, text | base64 }, plus kind, title, office, project, tags, validUntil
  route('POST', '/v1/knowledge/import', async ({ body }) => {
    const b = await body(), from = b.from || t('events.you');
    // a URL a plugin takes (a YouTube video's or playlist's: its transcripts, one document per video)
    const taken = b.url ? await plugins.importUrl(String(b.url), { ...b, from }) : null;
    if (taken) return result(taken, 201);
    const doc = b.url ? await fromUrl(String(b.url)) : fromFile({ name: b.name, text: b.text, base64: b.base64 });
    if (!doc.ok) return result(doc);
    return result(archive.save({ kind: b.kind || 'doc', title: b.title || doc.title, body: doc.text, origin: doc.origin, office: b.office || null, project: b.project || null, tags: b.tags, validUntil: b.validUntil ?? null }, { source: from }), 201);
  });
  // what the agents searched and did not find: to fill it in
  route('GET', '/v1/knowledge/gaps', ({ q }) => ({ gaps: store.listGaps({ office: q('office') || null }) }));
  route('POST', '/v1/knowledge/gaps/:id(\\d+)/resolve', ({ params }) => result(store.resolveGap(params.id)));
  route('POST', '/v1/knowledge/generate', async ({ body }) => result(archive.generate(await body())));
  // a paper's proposals, into the instructions (the company's standards, a department's, a project's)
  route('POST', '/v1/knowledge/:id/incorporate', async ({ params, body }) => {
    const out = store.incorporatePaper(params.id, { only: (await body()).only ?? null });
    if (out.ok) {
      const added = out.results.filter((r) => r.ok && r.action === 'added');
      if (added.some((r) => r.target === 'office')) officesChanged();
      if (added.some((r) => r.target === 'company')) bus.emit('prefs', prefs());
      floor('archive', 'incorporated', { text: out.entry.title, n: added.length });
      archive.emit('change');
    }
    return result(out);
  });
  route('POST', '/v1/knowledge/:id/install', async ({ params, body }) => { const b = await body(); return result(archive.install(params.id, b.targets ?? b.projects)); });
  // (with its index: the chunks it was cut into, and how many have their embedding)
  route('GET', '/v1/knowledge/:id', ({ params, q }) => {
    const agent = q('from') === 'agent', e = archive.get(params.id, { touch: agent });
    if (!e) return refuse(404, t('err.unknownKnowledge'));
    if (agent) floor('archive', 'read', { text: e.title, entryKind: e.kind });
    return { entry: e, chunks: store.chunksOf(e.id) };
  });
  route('PUT PATCH', '/v1/knowledge/:id', async ({ params, body }) => result(archive.save({ ...(await body()), id: params.id })));
  route('DELETE', '/v1/knowledge/:id', ({ params }) => result(archive.remove(params.id)));

  // the standard way in (server/archive-items.js): its item's JSON Schema, and items of any kind, one or many (JSON or
  // NDJSON), with their content as text, a file or a URL; the same origin again updates its entry
  route('GET', '/v1/archive/schema', () => archiveSchema());
  route('POST', '/v1/archive/items', async ({ req, body, text }) => {
    const got = itemsOf(/ndjson|jsonl/i.test(String(req.headers['content-type'] || '')) ? await text() : await body());
    if (got.error) return { ok: false, error: got.error };
    const from = typeof req.headers['x-source'] === 'string' ? req.headers['x-source'].slice(0, 60) : t('events.you');
    const out = await addItems(got.items, { save: (x) => archive.save(x), store, source: from, importUrl: (url, opts) => plugins.importUrl(url, opts) });
    return reply(out.failed === out.results.length ? 400 : out.created ? 201 : 200, out);
  });
  // how the archive is indexed (chunks, embeddings), and indexing it again
  route('GET', '/v1/archive/index', () => ({ ...store.indexStatus(embedder.model), embeddings: embedder.enabled, running: indexer.status.running, error: indexer.status.lastError }));
  route('POST', '/v1/archive/reindex', () => { const chunks = store.indexAll(); indexer.kick(); return { chunks }; });

  // the knowledge loop's proposals (server/curation.js): you approve or discard each one
  route('GET', '/v1/suggestions', ({ q }) => ({ suggestions: curation.list({ office: q('office') || null, status: q('status') || null }) }));
  route('POST', '/v1/suggestions/:id/approve', ({ params }) => result(curation.approve(params.id)));
  route('POST', '/v1/suggestions/:id/discard', ({ params }) => result(curation.discard(params.id)));
  route('DELETE', '/v1/suggestions/:id', ({ params }) => result(store.deleteSuggestion(params.id)));
  // the work log (server/conclusions.js): the conclusions of the finished work
  route('GET', '/v1/work-log', ({ q }) => ({ work: store.listWorkLog({ office: q('office') || null, since: q('since') ? Number(q('since')) : null }) }));
  route('DELETE', '/v1/work-log/:id', ({ params }) => result(store.deleteWorkLog(params.id)));
}
