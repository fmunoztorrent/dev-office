// The base interface: what the page lays over the office (the dock, the bar, the banner, the cards), told as data,
// so a graphics engine can put its own in its place. It is the pixel-art one, it is always in the game and it cannot
// be uninstalled: what it has is what there is to replace, so the list of what an engine may take over is here.
//
//   OVERRIDES   the parts an engine may take over (`overrides` in its engine.json). The game hides its own while that
//               engine draws, and brings it back the moment it is turned off or fails
//   ACTIONS     every button of the game, with its key: what an engine's own interface offers (host.ui.run)
//
// What an engine never replaces: what a dialog says and does, the answers your agents wait for, the settings and the
// keyboard. It asks for them (run) and the game opens its own, dressed with the engine's stylesheet if it brings one.
// This file has no DOM until createInterface, so the office, the CLI and the tests read the same lists.

/** What an engine may take over: the parts of the base interface, and what each one covers on the page. */
export const OVERRIDES = Object.freeze({
  /** The buttons: the dock, the direct prompt, the bar at the top left and its chips. The engine offers `state().actions`. */
  controls: ['#dock', '#open-prompt', '#office-pick', '#open-settings', '#svc-chip', '#ask-chip', '#loop-chip', '#sug-chip'],
  /** How things are: the context left, the connection, the models in use, what everyone is on. */
  status: ['#ctx-bar', '#conn', '#models-hud', '#pulse'],
  /** Who waits for your answer: the engine must show `state().attention`. */
  attention: ['#attention'],
  /** The card next to the pointer, over someone. */
  hover: ['#desk-tip'],
  /** The people's portraits (their card, the settings): the instance's `portrait(canvas, cfg, options)`. */
  portraits: [],
  /** How everything the page opens looks: the engine's stylesheet (`look` in its engine.json), without pixel icons. */
  look: [],
});

/** Where a button goes when there is little room: the one that matters, the few next to it, and everything else behind «More». */
export const PLACES = Object.freeze({ main: 1, sight: 3, more: Infinity });

/**
 * Every button of the game. `id` is also the panel it opens; `icon`, an emoji (an engine without a drawing for a new
 * one can always show it); `button`, the base interface's own in sight. The ones without a button are in «More»
 * (more-ui.js), which is made from this list, so a new action has its place without touching the page
 * (test/interface.test.js: none is left out). `at: 'computer'`: it sets the office up, so it is done on the computer
 * the office runs on; from anywhere else (where.js) the button is there and says so.
 */
export const ACTIONS = Object.freeze([
  { id: 'prompt', icon: '⌨️', key: 'k', group: 'work', place: 'main', button: 'open-prompt' },
  { id: 'ideas', icon: '💡', group: 'work', place: 'sight', button: 'open-ideas' },
  { id: 'brief', icon: '✉️', key: 't', group: 'work' },
  { id: 'board', icon: '📌', group: 'work' },
  { id: 'contacts', icon: '💬', key: 'w', group: 'work', place: 'sight', button: 'open-contacts' },
  { id: 'apps', icon: '📱', group: 'work' },
  { id: 'work', icon: '📋', key: 'p', group: 'work' },
  { id: 'activity', icon: '📰', key: 'a', group: 'work', place: 'sight', button: 'open-log' },
  { id: 'daily', icon: '🗣️', key: 'd', group: 'work' },
  { id: 'retro', icon: '🎯', group: 'work' },
  { id: 'loops', icon: '🔁', key: 'i', group: 'work', chip: 'loop-chip' },
  { id: 'prompts', icon: '✋', key: 'r', group: 'work', chip: 'ask-chip' },
  { id: 'suggestions', icon: '📥', group: 'work', chip: 'sug-chip' },
  { id: 'orders', icon: '📣', group: 'company' },
  { id: 'directives', icon: '🏛️', group: 'company' },
  { id: 'archive', icon: '🗂️', group: 'company' },
  { id: 'map', icon: '🗺️', group: 'company', at: 'computer' },
  { id: 'maproom', icon: '🧭', key: 'm', group: 'company' },
  { id: 'space', icon: '🗄️', group: 'machine', at: 'computer' },
  { id: 'orgs', icon: '👥', group: 'people', at: 'computer' },
  { id: 'invite', icon: '🤝', group: 'people', at: 'computer' },
  { id: 'peers', icon: '🌐', group: 'people' },
  { id: 'departments', icon: '🏢', key: 'o', group: 'company', button: 'office-select' },
  { id: 'services', icon: '▶️', key: 'l', group: 'machine', chip: 'svc-chip' },
  { id: 'sources', icon: '🔌', key: 'n', group: 'machine', at: 'computer' },
  { id: 'e2e', icon: '🎬', key: 'e', group: 'machine' },
  { id: 'welcome', icon: '👋', group: 'screen' },
  { id: 'guide', icon: '❓', key: '?', group: 'screen' },
  { id: 'view', icon: '👁️', key: 'v', group: 'screen' },
  { id: 'fullscreen', icon: '🖥️', key: 'f', group: 'screen' },
  { id: 'settings', icon: '⚙️', key: 'c', group: 'screen', button: 'open-settings' },
]);

/** What another action already opens: the map room, when each of its tabs is there; the offices, from the selector. */
export const TWICE = Object.freeze({ maproom: ['orders', 'directives', 'archive', 'map'], departments: [] });
/** The button of everything else (the dock's last one): it is not an action, it lists them. */
export const MORE_BUTTON = 'open-more';

/** What the state says when there is no page behind it (Node, the conformance kit). */
export const EMPTY_STATE = Object.freeze({ lang: 'en', away: false, actions: [], offices: [], office: null, time: '', connected: true, context: null, models: [], attention: [] });
/** A host.ui with nothing behind it. */
export const NO_UI = Object.freeze({ root: null, state: () => EMPTY_STATE, on: () => () => {}, run: () => false, opened: () => [], close: () => false, frame: () => false, dialogs: Object.freeze({ open: () => [], on: () => () => {}, words: Object.freeze({ where: 'dialog', raw: '[data-raw]' }) }) });

/**
 * The interface's side for the engines, and who has each part now.
 * @param actions  { [id]: { run(arg), count?, hidden?, on? } }: what each action does and how it is now
 * @param read     () => the rest of the state: { lang, offices, office, time, connected, context, models, attention }
 * @param t        (key) => a text of the game
 * @param person   (id) => what a click on someone does
 * @param panels   { [id]: { open(), close() } }: what the game opens over the office without being a dialog (someone's card, the activity, the settings)
 * @param dialogs  dialogs.js: what each one that opens is, as data
 * @param frame    frame.js: where an engine can have everything that opens
 * @param away     () => whether this page is somewhere else than the office's computer (where.js)
 * @param elsewhere (action) => says where that one is done: it was pressed from somewhere else
 */
export function createInterface({ actions, read, t, person = null, panels = {}, frame = null, dialogs = NO_UI.dialogs, away = () => false, elsewhere = () => {} }) {
  const heard = new Set();
  let queued = false, owner = null, sheet = null, dressed = Promise.resolve();
  const value = (v) => (typeof v === 'function' ? v() : v);

  const state = () => {
    const now = read();
    return {
      ...EMPTY_STATE, ...now, away: !!away(),
      // (what you answer it with stays here: an engine asks for it with run('answer', key))
      attention: (now.attention || []).map(({ key, who, what, since, label, person: its = null }) => ({ key, who, what, since, label, person: its })),
      actions: ACTIONS.filter((a) => actions[a.id]).map(({ id, icon, key = '', group, place = 'more', at = '' }) => {
        const a = actions[id];
        return { id, icon, key, group, place, at, label: t(`interface.actions.${id}.0`), hint: t(`interface.actions.${id}.1`), count: value(a.count) || 0, hidden: !!value(a.hidden), on: !!value(a.on) };
      }),
    };
  };

  const opens = () => (typeof document === 'undefined' || !document.querySelectorAll ? [] : [...document.querySelectorAll('dialog[open]')]);

  return {
    state, dialogs,
    /** What is open over the office now, the last one on top: the dialogs' ids, 'sheet' (someone's card), 'feed' (the activity), 'settings'. */
    opened: () => [...Object.keys(panels).filter((id) => panels[id].open()), ...opens().map((d) => d.id || 'dialog')],
    /** Closes what is on top, as its own ✕ would (or, with `all`, everything). true: there was something. */
    close(all = false) {
      const over = opens().reverse(), under = Object.keys(panels).filter((id) => panels[id].open()).reverse();
      if (!over.length && !under.length) return false;
      if (all) { for (const d of over) d.close(); for (const id of under) panels[id].close(); } else if (over.length) over[0].close(); else panels[under[0]].close();
      return true;
    },
    /** Everything that opens goes in a place of the engine's (a screen of its world): { width, height, radius, transform }; null, back to the page. */
    frame: (spec) => !!frame?.set(spec),
    /** An engine wants to know when something of the state changes. Returns how to stop. */
    on(fn) { heard.add(fn); return () => heard.delete(fn); },
    /** Something changed (many at once are told once). */
    changed() {
      if (queued || !heard.size) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; for (const fn of [...heard]) { try { fn(); } catch (e) { console.error('interface:', e); } } });
    },
    /** Does an action, as its button would: true if there is one. Also 'answer' (who waits for you, by key), 'office' (go to one) and 'person' (what a click on them does). */
    run(id, arg) {
      if (id === 'answer') { const x = (read().attention || []).find((i) => i.key === arg); x?.go?.(); return !!x; }
      if (id === 'person') { if (!person || !arg) return false; person(arg); return true; }
      if (id === 'office') { if (!(read().offices || []).some((o) => o.id === arg)) return false; actions.departments.go(arg); return true; }
      const a = Object.hasOwn(actions, id) ? actions[id] : null;
      if (!a || value(a.hidden)) return false;
      const its = ACTIONS.find((x) => x.id === id);
      if (its?.at === 'computer' && away()) { elsewhere({ id, label: t(`interface.actions.${id}.0`) }); return true; }
      a.run(arg);
      return true;
    },
    /** Which engine has parts of it now: { id, overrides, look (its stylesheet's address) }, or null: all of it is the game's. */
    own(screen, next) {
      const parts = next?.overrides || [];
      const look = parts.includes('look') ? next.look : null;
      if (owner !== (parts.length ? next.id : null)) frame?.set(null); // (its place went with it)
      owner = parts.length ? next.id : null;
      screen.toggleAttribute('data-own', parts.length > 0);
      if (parts.length) screen.setAttribute('data-own', parts.join(' '));
      document.documentElement.toggleAttribute('data-look', !!look);
      if (look) document.documentElement.setAttribute('data-look', next.id);
      if (sheet && sheet.getAttribute('href') !== look) { sheet.remove(); sheet = null; }
      if (look && !sheet) {
        sheet = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
        sheet.setAttribute('href', look);
        const link = sheet;
        dressed = new Promise((done) => { link.onload = link.onerror = () => done(); });
        document.head.append(sheet);
      }
      this.changed();
      return { look: !!look };
    },
    get owner() { return owner; },
    /** Its stylesheet is on (or did not come): what it draws looks like itself. */
    get dressed() { return dressed; },
  };
}
