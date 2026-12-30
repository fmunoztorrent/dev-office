// What you choose goes with you: how you are told that somebody waits for you, when they answer you aloud, and what each
// graphics engine remembers of how you like it are kept by the office, so a choice made on one screen is there on the
// next one. While the office has not said (or does not let this screen save: whoever may only look), they are this device's.
//
//   get(key)          'alerts' | 'voice' | 'kept'
//   set(key, value)   here at once, and in the office
//   take(prefs)       the office said how they are
//   of(engine)        what an engine keeps (host.keep of the SDK): { get(name, fallback), set(name, value), on(fn) }

const KEY = 'dto.carried', OLD = 'dto.alerts';
const FIRST = { alerts: { sound: true, notify: false }, voice: 'reply', kept: {} };
/** An engine's memory with no office behind it (Node, the conformance kit): it lasts as long as it does. */
export const NO_KEEP = () => { const all = new Map(); return { get: (name, fallback = null) => all.get(name) ?? fallback, set: (name, value) => { all.set(name, value); }, on: () => () => {} }; };
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * @param store  where this device keeps it (localStorage; null: only for now)
 * @param save   (prefs) => whether the office took it (a promise)
 */
export function createCarried({ store = null, save = async () => false } = {}) {
  const read = (k) => { try { const v = JSON.parse(store?.getItem(k) || 'null'); return isObj(v) ? v : null; } catch { return null; } };
  const kept = read(KEY) || {}, now = {}, heard = new Set();
  // `apart`: what the office does not have yet
  const apart = new Set((Array.isArray(kept.apart) ? kept.apart : []).filter((k) => k in FIRST));
  for (const k of Object.keys(FIRST)) now[k] = isObj(FIRST[k]) ? { ...FIRST[k], ...(isObj(kept[k]) ? kept[k] : {}) } : typeof kept[k] === typeof FIRST[k] ? kept[k] : FIRST[k];
  const old = read(OLD); // (what a browser had chosen before the office kept it)
  if (old && !kept.alerts) { for (const k of Object.keys(FIRST.alerts)) if (typeof old[k] === 'boolean') now.alerts[k] = old[k]; if (!same(now.alerts, FIRST.alerts)) apart.add('alerts'); }
  let first = !!old;
  const write = () => { try { store?.setItem(KEY, JSON.stringify({ ...now, apart: [...apart] })); store?.removeItem(OLD); } catch { /* a private window: only for now */ } };
  const tell = (key) => { for (const fn of heard) fn(key); };
  async function push(key, value) {
    const sent = now[key], ok = await Promise.resolve(save({ [key]: value })).catch(() => false);
    if (now[key] !== sent) return; // (you changed it again meanwhile)
    if (ok) apart.delete(key); else apart.add(key);
    write();
  }
  const carried = {
    get: (key) => now[key],
    set(key, value, sent = value) { now[key] = value; write(); tell(key); return push(key, sent); },
    take(prefs) {
      for (const key of Object.keys(FIRST)) {
        if (prefs?.[key] === undefined) continue;
        // what you chose here and the office does not have goes to it; what a browser had from before, only if nobody chose there
        if (apart.has(key) && !(first && key === 'alerts' && !same(prefs[key], FIRST[key]))) { push(key, now[key]); continue; }
        apart.delete(key);
        if (!same(now[key], prefs[key])) { now[key] = prefs[key]; tell(key); }
      }
      first = false;
      write();
    },
    on(fn) { heard.add(fn); return () => heard.delete(fn); },
    of(engine) {
      return {
        get: (name, fallback = null) => now.kept[engine]?.[name] ?? fallback,
        /** A word, a number or true/false; null forgets it. */
        set(name, value) {
          if (value === undefined || same(now.kept[engine]?.[name] ?? null, value)) return;
          const { [name]: gone, ...rest } = now.kept[engine] || {};
          carried.set('kept', { ...now.kept, [engine]: value === null ? rest : { ...rest, [name]: value } }, { [engine]: { [name]: value } });
        },
        on: (fn) => carried.on((key) => { if (key === 'kept') fn(); }),
      };
    },
  };
  return carried;
}
