// The archive's standard way in: one item shape for everything the archive keeps (notes, decisions, docs, terms,
// skills, connectors, papers, articles), described as JSON Schema (ITEM_SCHEMA), for any program inside or outside
// the office: POST /v1/archive/items (one item, a list, or NDJSON), GET /v1/archive/schema and the MCP tool
// add_to_archive. An item's content is its `body`, a `file` (text or base64, read like an import) or a `fetch` URL
// (its readable text; a URL a plugin takes, such as a YouTube playlist, goes to it). Sending the same item again
// never duplicates it: an item with an `origin` (a URL, or your program's own id: "crm:ticket/123") updates the
// entry of its kind that came from there, and a skill or connector is one per name. Each item answers on its own.

import { KNOWLEDGE_KINDS } from './store.js';
import { fromFile, fromUrl } from './ingest.js';

/** The most items one call takes. */
export const MAX_ITEMS = 200;

// what each kind is, for the schema's readers (in English, like the MCP)
const KIND_TEXT = {
  note: 'Something worth remembering',
  decision: 'A decision and its why',
  doc: 'A document: a page, a spec, a transcript',
  term: "A glossary term: title is the term, body its definition, tags its synonyms",
  minute: "A meeting's minutes",
  skill: 'An agent skill: name (lowercase, dashes) + title (what it does and when to use it) + body (its instructions); installed in projects from the archive',
  connector: "An MCP server: name + title (what it gives) + command/args (local) or url (remote) + body (how to set it up; never a secret)",
  paper: "R&D's: answers a question with evidence and proposes instructions (proposals)",
  article: "R&D's, for readers outside: excerpt, imagePrompt and its key conclusions as proposals",
  prompt: 'A prompt sent to an agent, with the agent, model, session and result (saved automatically)',
};

const PROPOSAL = {
  type: 'object',
  properties: {
    target: { type: 'string', description: '"company" (the standards), a department (id or name) or a project folder' },
    text: { type: 'string', description: 'The instruction, short and imperative' },
  },
  required: ['target', 'text'],
  additionalProperties: false,
};

/** One item, as JSON Schema (draft 2020-12): what every interface validates against. */
export const ITEM_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'dev-team-office/archive-item',
  title: 'An item for the archive',
  type: 'object',
  properties: {
    kind: { type: 'string', enum: KNOWLEDGE_KINDS, default: 'doc', description: Object.entries(KIND_TEXT).map(([k, v]) => `${k}: ${v}`).join('. ') },
    title: { type: 'string', maxLength: 200, description: "Its title (from a file or a page, theirs when it is missing)" },
    body: { type: 'string', description: 'Its content, in Markdown' },
    file: {
      type: 'object',
      description: 'Its content from a file, read like an import (Markdown, text, HTML, CSV, JSON; PDF and Office with their tools)',
      properties: { name: { type: 'string' }, text: { type: 'string' }, base64: { type: 'string' } },
      required: ['name'],
      additionalProperties: false,
    },
    fetch: { type: 'string', format: 'uri', description: 'Its content from this URL (its readable text). A URL a plugin takes (a YouTube video or playlist) brings its own entries' },
    origin: { type: 'string', maxLength: 500, description: "Where it came from: a URL or your program's own id (\"crm:ticket/123\"). Sending an item of the same kind with the same origin again updates that entry" },
    name: { type: 'string', description: 'Skill or connector: its name, lowercase with dashes (one per name)' },
    tags: { type: 'array', items: { type: 'string' }, maxItems: 12 },
    office: { type: 'string', description: "Only this department's (its id or name); default: the whole company" },
    project: { type: 'string', description: "Only this project's (an absolute folder)" },
    source: { type: 'string', maxLength: 60, description: 'Who sends it (your program\'s name); default: the caller' },
    validUntil: { type: ['integer', 'null'], description: 'Until when it holds (ms since the epoch)' },
    command: { type: 'string', description: "Connector: the local MCP server's command" },
    args: { type: 'array', items: { type: 'string' }, description: "Connector: the command's arguments" },
    url: { type: 'string', description: "Connector: a remote MCP server's URL" },
    proposals: { type: 'array', items: PROPOSAL, description: 'Paper: the instructions it proposes. Article: its key conclusions' },
    excerpt: { type: 'string', maxLength: 500, description: 'Article: its standfirst' },
    imagePrompt: { type: 'string', maxLength: 600, description: 'Article: its cover image, in one sentence in English' },
  },
  anyOf: [{ required: ['title'] }, { required: ['file'] }, { required: ['fetch'] }],
  additionalProperties: false,
};

/** What GET /v1/archive/schema answers: the item's schema, the kinds and how to send them. */
export function archiveSchema() {
  return {
    item: ITEM_SCHEMA,
    kinds: KNOWLEDGE_KINDS.map((kind) => ({ kind, description: KIND_TEXT[kind] || '' })),
    send: { method: 'POST', path: '/v1/archive/items', body: '{ items: [item] } | item | NDJSON (one item per line)', max: MAX_ITEMS },
  };
}

const FIELDS = new Set(Object.keys(ITEM_SCHEMA.properties));
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const sameTags = (a = [], b = []) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The items of a request: { items: [...] }, a list, one item, or NDJSON text. Returns { items } or { error }. */
export function itemsOf(raw) {
  let v = raw;
  if (typeof v === 'string') {
    const lines = v.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    try { v = lines.map((l) => JSON.parse(l)); } catch { return { error: 'Each line must be one JSON item (NDJSON)' }; }
  }
  const items = Array.isArray(v) ? v : isObj(v) && Array.isArray(v.items) ? v.items : isObj(v) ? [v] : null;
  if (!items || !items.length) return { error: 'Send { items: [item] }, an item, or NDJSON (GET /v1/archive/schema)' };
  if (items.length > MAX_ITEMS) return { error: `At most ${MAX_ITEMS} items per call` };
  return { items };
}

/**
 * Adds the items to the archive, each on its own. `save(input)` writes an entry (Archive.save, or the store when the
 * office is not running), `store` finds the entry of an origin, `importUrl(url, opts)` gives a URL to the plugin that
 * takes it (or null), `fetchUrl` reads a page (tests: a fake).
 * Returns { ok, created, updated, same, failed, results: [{ index, ok, action: created | updated | same, id, kind,
 * title, entries? } | { index, ok: false, error }] }.
 */
export async function addItems(items, { save, store, source = null, importUrl = null, fetchUrl = fromUrl } = {}) {
  const results = [];
  for (const [index, raw] of items.entries()) {
    try { results.push({ index, ...(await addOne(raw, { save, store, source, importUrl, fetchUrl })) }); } catch (err) { results.push({ index, ok: false, error: err.message }); }
  }
  const count = (a) => results.filter((r) => r.ok && r.action === a).length;
  return { ok: results.every((r) => r.ok), created: count('created'), updated: count('updated'), same: count('same'), failed: results.filter((r) => !r.ok).length, results };
}

async function addOne(raw, { save, store, source, importUrl, fetchUrl }) {
  if (!isObj(raw)) return { ok: false, error: 'An item is an object (GET /v1/archive/schema)' };
  const extra = Object.keys(raw).filter((k) => !FIELDS.has(k));
  if (extra.length) return { ok: false, error: `Unknown field(s): ${extra.join(', ')}` };
  const kind = raw.kind === undefined ? 'doc' : String(raw.kind);
  if (!KNOWLEDGE_KINDS.includes(kind)) return { ok: false, error: `kind is one of: ${KNOWLEDGE_KINDS.join(', ')}` };
  const { file, fetch: link, ...entry } = raw;
  entry.kind = kind;
  if (file !== undefined || link !== undefined) {
    if (file !== undefined && link !== undefined) return { ok: false, error: 'Give its content as body, file or fetch: only one' };
    if (entry.body !== undefined) return { ok: false, error: 'Give its content as body, file or fetch: only one' };
    // a URL a plugin takes (a YouTube video or playlist): its own entries
    if (link !== undefined && importUrl) {
      const taken = await importUrl(String(link), { kind, title: entry.title, office: entry.office, project: entry.project, tags: entry.tags, from: entry.source || source });
      if (taken) return taken.ok ? { ok: true, action: 'created', id: taken.entry?.id || null, kind: taken.entry?.kind || kind, title: taken.entry?.title || null, entries: taken.entries?.length ?? (taken.entry ? 1 : 0) } : { ok: false, error: taken.error || 'The plugin could not take it' };
    }
    const doc = file !== undefined ? (isObj(file) ? fromFile(file) : { ok: false, error: 'file is { name, text | base64 }' }) : await fetchUrl(String(link));
    if (!doc.ok) return { ok: false, error: doc.error };
    entry.body = doc.text;
    if (!String(entry.title ?? '').trim()) entry.title = doc.title;
    entry.origin ??= doc.origin || (link !== undefined ? String(link) : null);
  }
  if (!String(entry.title ?? '').trim()) return { ok: false, error: 'title is required (or a file or fetch it comes from)' };
  if (!entry.source && source) entry.source = source;
  // the same origin again: that entry, updated (or left as it is when nothing changed)
  const was = entry.origin ? store.findKnowledgeByOrigin?.(entry.origin) : null;
  if (was && was.kind === kind) {
    const title = String(entry.title).trim().replace(/\s+/g, ' ').slice(0, 200);
    const unchanged = was.title === title && (was.body ?? '') === String(entry.body ?? '') && (entry.tags === undefined || sameTags(was.tags, entry.tags));
    if (unchanged) return { ok: true, action: 'same', id: was.id, kind, title: was.title };
    entry.id = was.id;
  }
  const out = await save(entry);
  if (!out.ok) return { ok: false, error: out.error };
  return { ok: true, action: out.created ? 'created' : 'updated', id: out.entry.id, kind: out.entry.kind, title: out.entry.title };
}
