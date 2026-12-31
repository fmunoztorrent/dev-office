// What a file from outside can bring instead of what its contract says: the same document, with one thing wrong each time.
// A check that reads it answers what is wrong; it never throws. test/contracts.test.js puts every contract through it.

/** Values nobody expects. From JSON: `toString` and `constructor` are their own keys, and such an object is no text. */
export const ODD = JSON.parse('[null, true, -1, 1e99, "", " ", "toString", "constructor", "__proto__", "$q", [], [null], [[]], {}, {"toString":1}, {"constructor":1}, {"__proto__":{"x":1}}, {"length":-1}]');

const places = (v, at = []) => (v && typeof v === 'object' ? [at, ...Object.entries(v).flatMap(([k, x]) => places(x, [...at, k]))] : [at]);

/** Each version of `good` with one place changed for something odd, taken out, or with a key too many: { doc, what }. */
export function* damaged(good) {
  for (const v of ODD) yield { doc: structuredClone(v), what: `todo = ${JSON.stringify(v)}` };
  for (const at of places(good).filter((x) => x.length)) {
    const where = at.join('.'), key = at.at(-1);
    const change = (fn) => { const doc = structuredClone(good); fn(at.slice(0, -1).reduce((o, k) => o[k], doc)); return doc; };
    for (const v of ODD) yield { doc: change((o) => { o[key] = structuredClone(v); }), what: `${where} = ${JSON.stringify(v)}` };
    yield { doc: change((o) => { if (Array.isArray(o)) o.splice(key, 1); else delete o[key]; }), what: `sin ${where}` };
  }
}
