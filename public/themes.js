// The game's graphic themes (prefs.theme): how its people look and who they are. A theme is an add-on, in its own
// folder (themes/<id>: theme.json and, for its drawing, client/index.js), installed and turned on like an engine;
// `pixel`, the usual team in pixel art, is the game's own (its cast is in sim.js) and the fallback. Shared by the
// browser, the terminal and the server, which all name the cast: this is the registry of the ones there are.
//
// A theme's cast (theme.json, plain data): { team, visitors, expert } — a look per role, over the usual one —,
// `newcomers` (names) and `everyone`: what it forces on any look, also on a customized one. Each theme keeps its
// own customizations (⚙ › Company › Characters edits the cast of the one in use). Its drawing (its art) is
// registered apart, only where there is a canvas: registerThemeArt in public/sdk/index.js.

export const PIXEL = 'pixel';
const THEMES = new Map([[PIXEL, Object.freeze({ id: PIXEL, cast: Object.freeze({}) })]]);

/** Registers a theme ({ id, cast, … }: its theme.json). The same one again changes nothing. `pixel` cannot be replaced. */
export function registerTheme(theme) {
  if (!theme?.id || theme.id === PIXEL) return THEMES.get(PIXEL);
  const cast = theme.cast || {};
  const had = THEMES.get(theme.id);
  if (had && JSON.stringify(had.cast) === JSON.stringify(cast)) return had;
  const def = Object.freeze({ id: theme.id, cast: structuredClone(cast) });
  THEMES.set(def.id, def);
  return def;
}
export const unregisterTheme = (id) => id !== PIXEL && THEMES.delete(id);
/** A registered theme, or null. */
export const getTheme = (id) => THEMES.get(id) || null;
export const listThemes = () => [...THEMES.keys()];
