// The same thing asked twice is done once. A phone that goes to the background, or a connection that is cut, loses the answer
// but not the work: whoever asked says it again with the same `turn`, and gets what was already being done, or was done.
// In memory, for a while: an office that restarts does it again. What went wrong is not kept: asking again tries again.

import crypto from 'node:crypto';

export const TURN = /^[\w-]{8,64}$/;

/** → once(body, work): `work()`, or what the same body with the same `turn` already got. */
export function createOnce({ keep = 30 * 60_000, most = 50, now = Date.now } = {}) {
  const had = new Map(); // the body's hash → { out: a promise, at: when it ended (null: it is being done) }
  return (body, work) => {
    if (typeof body?.turn !== 'string' || !TURN.test(body.turn)) return work();
    for (const [k, x] of had) if (x.at !== null && now() - x.at > keep) had.delete(k);
    const key = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const before = had.get(key);
    if (before) return before.out;
    const one = { at: null, out: Promise.resolve().then(work) };
    had.set(key, one);
    one.out.then((out) => { one.at = now(); if (!out?.ok) had.delete(key); }, () => had.delete(key));
    // (the oldest that is over makes room; what is being done stays)
    if (had.size > most) for (const [k, x] of had) if (x.at !== null) { had.delete(k); break; }
    return one.out;
  };
}
