// The kit: what the game lends to whatever draws it (host.kit). An add-on (engines/<id>, themes/<id>) never
// imports the game's modules, so it works the same from the office's folder, from yours or from a marketplace;
// what it may use of the game is here, next to the SDK's own helpers (public/sdk/index.js puts both together).
//
//   the map     where things are, for a 2D engine that draws them its own way (a 3D one has enough with host.world)
//   the people  how they walk, what their screens show, their icons and phases
//   the sky     what is seen through the glass, by hour, season and weather
//   the bodies  the 3D ones people bring, checked and ready to draw: openBody(cfg.body) (./body.js, docs/bodies.md)
//   the ways    walking without going through anything, and the way from one place to another (./ways.js)
//   the pace    how sharp to draw so it keeps moving: createPace() (./pace.js)
//   the texts   t(key), in the game's language; the interface's pixel-art icons
//
// A name can be added without changing SDK_VERSION; taking one away, or changing what it means, bumps it.

export {
  W, H, LEFT, WORLD_W, SPOT, PLANTS, CAFE, CAFE_SEATS, ARCHIVE_ROOM, PARTITION, RACK, EXTINGUISHER, SWITCH, ENTRANCE,
  BOARD, EASEL, CLOCK, GLASS, TV, SOFA, ALARM, SIGN, HOT_DESKS, onBoard,
  TEAM, STATUS_ICON, PHASE_COLOR, phaseInfo, DREAMS, DREAM_PALETTE, gait, screenLines, screenMode, tvChannel,
} from '../sim.js';
export { outdoor, lightning, colorHex, weatherIcon } from '../sky.js';
export { t } from '../i18n.js';
export { groundOf, fits, stepOn, wayTo, along } from './ways.js';
export { createPace } from './pace.js';
import { readBody } from './body.js';
export { readBody };
/** The 3D body of a character (their `cfg.body`), read and checked: null if this office does not have it. Whoever asks keeps it. */
export async function openBody(id) {
  try {
    const r = /^[0-9a-f]{16}$/.test(String(id)) ? await fetch(`/bodies/${id}.glb`) : null, body = r?.ok ? readBody(await r.arrayBuffer()) : null;
    return body?.ok ? body : null;
  } catch { return null; }
}
export { drawIcon, iconOf, leadingIcon } from '../pixel-icons.js';
