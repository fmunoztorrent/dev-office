// The archive's article kind (R&D): its excerpt, its cover prompt and its conclusions, incorporated like a paper's.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.js';


test('el artículo (I+D): un tipo del archivo con su bajada, su portada y sus conclusiones, que se incorporan como las de un paper', () => {
  const store = openStore(':memory:');
  try {
    const out = store.createKnowledge({ kind: 'article', title: 'Cómo escribir prompts', body: '# Cómo…\n\n## Sources\n- [Video](https://youtu.be/aaaaaaaaaaa)', excerpt: '  Lo que   aprendimos  ', imagePrompt: 'A desk at dawn', proposals: [{ target: 'company', text: 'Di qué dejar fuera en cada instrucción' }] });
    assert.ok(out.ok, out.error);
    assert.deepEqual([out.entry.config.excerpt, out.entry.config.imagePrompt, out.entry.config.proposals.length], ['Lo que aprendimos', 'A desk at dawn', 1]);
    const inc = store.incorporatePaper(out.entry.id);
    assert.ok(inc.ok, inc.error);
    assert.match(store.getPrefs().standards, /Di qué dejar fuera/);
    // updating the body keeps what it had
    assert.equal(store.updateKnowledge(out.entry.id, { body: 'otro' }).entry.config.excerpt, 'Lo que aprendimos');
    assert.deepEqual(store.knowledgeCounts().article, 1);
  } finally { store.close(); }
});
