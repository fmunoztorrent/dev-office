// All that may be told to whoever comes in from outside (server/domain/guests.js), by what they are. It is a list, and what is
// not in it does not go out, whatever the rest of the office answers: something new is told to nobody until it is written here.
// No model decides any of it, nor any word of whoever asks: the same person with the same place gets the same, always.
//
//   guest  their own requests, and whom they may ask
//   mate   and your work, as their place in your organization lets them see it (domain/orgs.js, `sightOf`)
//   me     yourself: and what waits for you, and why something failed

const text = (v) => (typeof v === 'string' ? v : undefined), number = (v) => (Number.isFinite(v) ? v : undefined), yes = (v) => (typeof v === 'boolean' ? v : undefined);
const only = (shape) => (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(shape).map(([k, read]) => [k, read(v[k])]).filter(([, x]) => x !== undefined)) : undefined);
const all = (read) => (v) => (Array.isArray(v) ? v.map(read).filter((x) => x !== undefined) : undefined);
const or = (read) => (v) => (v === null ? null : read(v));

const ASK = {
  id: text, name: text, icon: text, label: text, text, at: number, status: text, progress: text, result: text,
  question: or(only({ text, options: or(all(text)) })), files: all(only({ n: number, name: text, image: yes, get: yes })),
};
const ROOM = { role: text, name: text, auto: yes, left: number, characters: all(only({ id: text, name: text, icon: text, does: text, ready: yes, can: all(only({ id: text, label: text })) })) };
const WORK = all(only({ place: text, what: text, at: number, now: yes }));

const asks = { guest: only(ASK), mate: only(ASK), me: only({ ...ASK, error: text }) };
const rooms = {
  guest: only({ ...ROOM, asks: all(asks.guest) }),
  mate: only({ ...ROOM, asks: all(asks.mate), doing: WORK }),
  me: only({ ...ROOM, asks: all(asks.me), doing: WORK, waits: number }),
};
const of = (set, role) => (Object.hasOwn(set, role) ? set[role] : set.guest); // (what is not known is told the least)

export const roomFor = (role, room) => of(rooms, role)(room);
export const askFor = (role, ask) => of(asks, role)(ask);
