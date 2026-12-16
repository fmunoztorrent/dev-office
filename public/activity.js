// What you use of the office, for its activity log (server/activity.js): a settings section, a dialog, a floor, the
// view. Only the feature's name (settings:plugins, dialog:brief, floor:exec…), never what you typed. Batched and
// sent every few seconds (POST /v1/activity), and when the page goes away; the office decides whether it keeps it
// (⚙ › General › Activity).

/** The names the office accepts (the same rule as UI_WHAT in server/activity.js). */
const OK = /^(settings|dialog|floor|plugin|key|view|panel|action):[\w.:+-]{1,80}$/;

/**
 * @param url    where to send them
 * @param every  ms between sends
 * @param root   the document whose dialogs are watched (null: none)
 */
export function createActivity({ url = '/v1/activity', every = 15_000, root = globalThis.document, fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  let queue = [];
  const last = new Map(); // the same thing twice in a row within a second is one use (a redraw)

  function track(what) {
    const w = String(what || '');
    if (!OK.test(w)) return false;
    const now = Date.now();
    if (now - (last.get(w) || 0) < 1000) return false;
    last.set(w, now);
    queue.push(w);
    if (queue.length >= 50) flush();
    return true;
  }

  function flush({ beacon = false } = {}) {
    if (!queue.length) return;
    const list = queue.slice(0, 50);
    queue = queue.slice(50);
    const body = JSON.stringify({ list });
    if (beacon && globalThis.navigator?.sendBeacon) { navigator.sendBeacon(url, new Blob([body], { type: 'application/json' })); return; }
    fetchFn?.(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => { /* the log is best effort */ });
  }

  // every dialog that opens counts by its id (they all are <dialog id="…">, made now or later)
  if (root?.documentElement && typeof MutationObserver === 'function') {
    new MutationObserver((changes) => {
      for (const c of changes) if (c.target.tagName === 'DIALOG' && c.target.open && c.target.id) track(`dialog:${c.target.id}`);
    }).observe(root.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });
  }
  const timer = setInterval(flush, every);
  timer.unref?.();
  globalThis.addEventListener?.('pagehide', () => flush({ beacon: true }));

  return { track, flush, pending: () => [...queue], stop: () => clearInterval(timer) };
}
