// Finding videos about a topic among the ones of your playlists: only rules, on titles (nothing is asked to anybody,
// so it costs nothing). Titles are often in another language than the topic, and most words that matter are cousins in
// Spanish and English («animaciones» → "animated", «agentes» → "agents"), so two words are the same when they start
// alike. What is found by meaning alone is for her agent (the skill, action Search).

const LITTLE = new Set('a al and con como de del el en for from how in la las lo los mi mis my o of on or para por que sin sobre the to tu tus un una unas uno unos video videos with y youtube about'.split(' '));
const SAME = { ai: 'ia' }; // the one short word everybody writes both ways
const CLOSE = 6; // letters two words share at the start to be cousins (with 5, "context" is "content")
export const FOUND = 24; // how many of your videos a search gives

const plain = (x) => String(x ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Its words, in the singular, and with the ending «-ción» written as in English. */
const wordsOf = (x) => plain(x).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => (Object.hasOwn(SAME, w) ? SAME[w] : w.replace(/(..)s$/, '$1').replace(/cione?$/, 'tion')));

/** How alike two words are: 1 the same (its plural too), 0.9 cousins, 0 nothing to do. */
function alike(a, b) {
  if (a === b) return 1;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length > 2 && long === `${short}e`) return 1;
  return (short.length >= CLOSE && short.slice(0, CLOSE) === long.slice(0, CLOSE)) || (short.length === CLOSE - 1 && long.startsWith(short)) ? 0.9 : 0;
}

/**
 * The videos about a topic, the closest first. A word that few titles have says more than one that half of them have
 * («IA» in a playlist about AI), and what only shares that one is left out when there is something better.
 */
export function rankVideos(videos, topic, max = FOUND) {
  const all = [...new Set(wordsOf(topic))], asked = all.filter((w) => !LITTLE.has(w));
  const words = asked.length ? asked : all;
  const rows = videos.map((v, i) => {
    const title = wordsOf(v.title), channel = wordsOf(v.channel), text = plain(v.title);
    // (a script without spaces between words has no words to compare: its letters, as they come)
    const hits = words.map((w) => Math.max(/[^a-z0-9]/.test(w) && text.includes(w) ? 1 : 0, ...title.map((t) => alike(w, t)), channel.includes(w) ? 0.5 : 0));
    return { v, i, hits };
  });
  const worth = words.map((_, n) => Math.log(1 + rows.length / Math.max(1, rows.filter((r) => r.hits[n]).length)) ** 2);
  for (const r of rows) r.score = r.hits.reduce((s, h, n) => s + h * worth[n], 0);
  const best = Math.max(0, ...rows.map((r) => r.score));
  return rows.filter((r) => r.score > 0 && r.score >= best / 5).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, max).map((r) => r.v);
}
