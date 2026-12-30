// A conversation that makes something (a character in crew-ui.js, an app in apps-ui.js) does not get lost: if nobody answers,
// the same is asked again until the office does (it does it once: server/once.js), and what is not finished is kept in
// this browser, to go on where it was even if the page was closed.

const DAY = 24 * 3600_000;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const place = (name) => `dto.talk.${name}`;

/** What says that two requests are the same one. */
export const newTurn = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Asks until somebody answers, and gives the answer: { ok, … }. One that says `away` is nobody's.
 * @param ask     () => the answer
 * @param onAway  () => nobody answered: it is being asked again
 * @param going   () => whether it still matters
 */
export async function untilAnswered(ask, { onAway = () => {}, going = () => true, tries = 12, rest = wait } = {}) {
  for (let i = 1; ; i++) {
    const out = await ask();
    if (!out.away || i >= tries || !going()) return out;
    onAway();
    await rest(Math.min(5000, 500 * 2 ** i));
    if (!going()) return out;
  }
}

/** The unfinished one of a kind: { save(talk), load(), forget() }. */
export function unfinished(name, { store = globalThis.localStorage, now = Date.now } = {}) {
  const forget = () => { try { store.removeItem(place(name)); } catch { /* a browser that keeps nothing */ } };
  return {
    forget,
    save(talk) { try { store.setItem(place(name), JSON.stringify({ at: now(), talk })); } catch { /* the same */ } },
    load() {
      try {
        const got = JSON.parse(store.getItem(place(name)));
        if (got && now() - got.at < DAY && Array.isArray(got.talk?.messages) && got.talk.messages.length) return got.talk;
      } catch { /* damaged: as if there were none */ }
      forget();
      return null;
    },
  };
}
