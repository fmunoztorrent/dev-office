// The graphic add-ons in the browser (server/addons.js is the office's side): the engines that draw the office
// (engines/<id>) and the themes of its people (themes/<id>). The office says which there are and which one is on
// (prefs.engine, prefs.theme); this loads its code (/engines/<id>/client/index.js) and hands it to the game through
// the SDK (public/sdk/index.js). Only what is on is loaded, and nothing of it is needed to play: with no engine on,
// or one that does not load or fails while drawing, the base one draws (engines/canvas, always in the game); and a
// theme whose art does not load keeps its cast, drawn the engine's own way.
//
// An add-on's client/index.js exports `{ create(host) }` (an engine, also `fluid`: it fills a screen of any shape) and imports nothing of the game: an engine gets the SDK's
// host (with host.kit), a theme { theme, kit }. ?renderer=<id> draws this screen with another installed engine.

import { registerRenderer, registerThemeArt, dropThemeArt, KIT } from './sdk/index.js';
import { registerTheme, unregisterTheme, PIXEL } from './themes.js';
import { t } from './i18n.js';

const BASE = 'canvas';

/**
 * @param game      createGame's: its engine and its theme change here
 * @param only      an engine for this screen, whatever the settings say (?renderer=<id>), or null
 * @param load      (url) => a module: import() by default (the tests give theirs)
 * @param onError   (text) => what could not be loaded or failed, said where you see it
 * @param onEngine  () => another engine draws now (its views are other ones)
 * @param onArt     () => how the people are drawn changed (the portraits are drawn again)
 * @param onChange  () => the list changed (⚙ › Plugins draws it again)
 */
export function createAddons({ game, only = null, load = (url) => import(url), onError = () => {}, onEngine = () => {}, onArt = () => {}, onChange = () => {} }) {
  let engines = [], themes = [], prefs = null;
  let drawing = BASE;          // 'id@version' of the engine asked for last
  let art = null;              // 'id@version' of the theme whose art is on
  const failed = new Set();    // 'engine:id@version': not tried again until it changes or you turn it on again
  const usable = (x) => !!x && x.installed && !x.error;
  const nameOf = (list, id) => list.find((x) => x.id === id)?.name || id;

  async function applyEngine() {
    const has = (id) => id && engines.some((x) => x.id === id && usable(x));
    const id = has(only) || only === BASE ? only : has(prefs?.engine) ? prefs.engine : BASE;
    const x = engines.find((e) => e.id === id);
    const key = id === BASE ? BASE : `${id}@${x.version}`;
    if (key === drawing || failed.has(`engine:${key}`)) return;
    drawing = key;
    if (id === BASE) { game.setRenderer(null); onEngine(); return; }
    let error = null;
    try {
      const mod = (await load(`/engines/${id}/client/index.js?v=${encodeURIComponent(x.version)}`)).default;
      if (drawing !== key) return; // another one was turned on while it loaded
      registerRenderer({ id, label: x.name, sdk: x.sdk, views: x.views, fluid: mod?.fluid === true, overrides: x.overrides || [], look: x.look || null, create: mod?.create });
    } catch (e) { error = e; }
    if (drawing !== key) return;
    // the game says itself when it starts badly (onRendererError → engineFailed)
    if (error) engineFailed(id, error); else if (game.setRenderer(id)) onEngine();
  }

  /** The engine that was on did not load, did not start or failed drawing: the base one draws, and it is said once. */
  function engineFailed(id, error) {
    failed.add(`engine:${id}@${engines.find((x) => x.id === id)?.version}`);
    drawing = BASE;
    game.setRenderer(null);
    onError(t('addons.engineFailed', { name: nameOf(engines, id), error: error?.message || String(error) }));
    onEngine();
  }

  async function applyTheme() {
    const x = themes.find((y) => y.id === prefs?.theme);
    const key = usable(x) && x.client && x.id !== PIXEL ? `${x.id}@${x.version}` : null;
    if (key === art || failed.has(`theme:${key}`)) return;
    const old = art;
    art = key;
    if (old) dropThemeArt(old.split('@')[0]);
    if (!key) { onArt(); return; }
    try {
      const mod = (await load(`/themes/${x.id}/client/index.js?v=${encodeURIComponent(x.version)}`)).default;
      if (art !== key) return;
      registerThemeArt(x.id, mod.create({ theme: { id: x.id, cast: x.cast }, kit: KIT }));
      onArt();
    } catch (e) {
      failed.add(`theme:${key}`);
      if (art === key) art = null;
      onError(t('addons.themeFailed', { name: x.name, error: e.message }));
    }
  }

  const apply = () => (prefs ? Promise.all([applyEngine(), applyTheme()]) : Promise.resolve());

  return {
    /** The office's lists (its state, or a change). The themes' casts are known at once: before the settings that name one. */
    set({ engines: e = [], themes: th = [] } = {}) {
      engines = e; themes = th;
      for (const x of themes) if (usable(x)) registerTheme(x); else unregisterTheme(x.id);
      onChange();
      return apply();
    },
    /** The settings (which one is on). One you turn on again after it failed is tried again. */
    use(next) {
      for (const type of ['engine', 'theme']) if (prefs && prefs[type] !== next[type]) for (const k of failed) if (k.startsWith(`${type}:`)) failed.delete(k);
      prefs = next;
      return apply();
    },
    engineFailed,
    get engines() { return engines; },
    get themes() { return themes; },
  };
}
