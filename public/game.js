// The game in the browser: the host that runs the office (the simulation, sim.js, each frame) and draws it
// with an engine through the renderer SDK (public/sdk/index.js): every frame it builds the scene
// (scene.js: what is on screen, as plain data), hands it to the engine, and asks the engine what is
// under the pointer (a target) to turn it into an action. The engines are add-ons, each in its folder
// (engines/<id>, public/addons.js loads the one that is on); the only one the game knows is the base one,
// engines/canvas, which draws when there is no other.

import { createSim } from './sim.js';
import { buildScene } from './scene.js';
import { registerRenderer, getRenderer, createRenderer, createHost, pickWith, actionOf, propOf, boxOnScreen } from './sdk/index.js';
import { NO_UI } from './interface.js';
import { NO_CAST } from './cast.js';
import { NO_KEEP } from './carried.js';
import canvasEngine from '../engines/canvas/client/index.js';
export { TEAM, personOf, PHASES, phaseInfo } from './sim.js';

/** The base engine: the fallback, always there (the same id and views as its engine.json). */
export const BASE_ENGINE = 'canvas';
registerRenderer({ id: BASE_ENGINE, label: 'Pixel art', views: ['flat', 'iso'], builtIn: true, create: canvasEngine.create });

// ---------------------------------------------------------------- the game (the host)

/** Sizes a canvas the host made for a renderer: its size on the page times the screen's pixel ratio. */
const fitCanvas = (c, { width, height, pixelRatio }) => {
  const w = Math.max(1, Math.round(width * pixelRatio)), h = Math.max(1, Math.round(height * pixelRatio));
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
};

/**
 * The game: the office's simulation, run every frame and drawn by a renderer of the SDK (the canvas's own,
 * or the one asked for: `renderer`), plus the clicks on what the renderer says is under the pointer.
 * @param now       () => Date: the instant (daylight, clock, lunch). The real one by default.
 * @param zone      the office's time zone (null: the system's); changed with sim.setZone
 * @param view      'flat' (the front view, the default) or 'iso' (the isometric top-down one)
 * @param renderer  a registered renderer's id (public/sdk/index.js) to draw the office with; null: the canvas's own
 * @param ui        what an engine with its own interface shows and does (public/interface.js): { state, on, run, opened, close, frame }
 * @param cast      the characters, for an engine that puts them to work (public/cast.js)
 * @param keep      (engine) => what that engine remembers of how you like it (public/carried.js): { get, set, on }
 * @param onRendererError  (id, error) => another renderer failed (starting or drawing): the canvas's own draws again
 */
export function createGame(canvas, { onSelect, onBoardClick, onRackClick, onRugClick, onArchiveClick, onSwitchClick, onHover, onDoorClick, onRendererError, ui = NO_UI, cast = NO_CAST, keep = NO_KEEP, now: clockNow = () => new Date(), zone = null, view = 'flat', renderer = null } = {}) {
  // the whole team lives in the office even without work (their life goes on); a second agent's work brings another one
  const sim = createSim({ wall: () => clockNow().getTime(), zone, present: true, linger: Infinity });
  const { agents } = sim;
  let scene = null;
  let selected = null;    // who is selected (their card is open)
  let hover = null;       // who is under the pointer (or whose desk)
  let hovered = null;     // what is under the pointer, if clicking it does something (a target of the SDK)
  let services = [];      // the ones left running in the background: a light each on the rack
  let sources = [];       // the data sources (server/sources.js): a cable each on the switch
  let chat = {};          // what they are doing with you: person id → 'thinking' | 'asking'
  let why = {};           // what each one's work is for (why.js): person id → a few words
  let covered = [];       // what the page covers with its own interface: fractions of the canvas (scene.covered)
  let mode = view === 'iso' ? 'iso' : 'flat';
  let theme = 'pixel';
  let last = performance.now();

  /** The canvas's size on the page and the screen's pixel ratio (what a renderer is told). */
  const size = () => {
    const r = canvas.getBoundingClientRect();
    // (bigger than the screen, on a phone: pan.js. A phone's three pixels per pixel would be drawing nine times over what is not even seen)
    const ratio = globalThis.devicePixelRatio || 1, wide = r.width > (globalThis.innerWidth || Infinity) + 1;
    return { width: r.width || canvas.width, height: r.height || canvas.height, pixelRatio: wide ? Math.min(ratio, 1.5) : ratio };
  };
  // the canvas's own renderer: the office when no other draws it
  const own = createRenderer(getRenderer('canvas'), createHost(canvas, { ...size(), view: mode, theme }));
  // another renderer of the SDK, on a canvas of its own laid over this one (it can ask it for WebGL)
  let other = null; // { id, spec, canvas, instance, view }
  function useRenderer(id) {
    if (other) {
      try { other.instance.dispose?.(); } catch { /* it is going away anyway */ }
      other.leave();
      other = null;
    }
    if (!id || id === 'canvas') return true;
    const spec = getRenderer(id);
    if (!spec || typeof document === 'undefined') return false;
    const layer = document.createElement('canvas');
    layer.className = 'renderer-layer';
    layer.dataset.renderer = spec.id;
    // and a layer for its HTML, over what it draws; what it asked to be told, it is told no more once it goes
    const root = document.createElement('div'), told = new Set();
    root.className = 'renderer-ui';
    canvas.after(layer, root);
    const leave = () => { for (const off of told) off(); ui.frame?.(null); layer.remove(); root.remove(); };
    const heard = (on) => (fn) => { const off = on(fn); told.add(off); return () => { off(); told.delete(off); }; };
    const own = { root, state: ui.state, run: ui.run, opened: ui.opened, close: ui.close, frame: ui.frame, on: heard(ui.on), dialogs: { ...ui.dialogs, on: heard(ui.dialogs.on) } };
    const people = { ...cast, on: heard(cast.on) }, mine = keep(spec.id);
    const s = size();
    fitCanvas(layer, s);
    try {
      const start = spec.views.includes(mode) ? mode : spec.views[0];
      other = { id: spec.id, spec, canvas: layer, view: start, leave, instance: createRenderer(spec, createHost(layer, { ...s, view: start, theme, ui: own, cast: people, keep: { ...mine, on: heard(mine.on) } })) };
    } catch (e) {
      console.error(`renderer ${spec.id}:`, e);
      leave();
      onRendererError?.(spec.id, e);
      return false;
    }
    return true;
  }
  /** The renderer drawing what is on screen now: another one draws only the office. */
  const drawing = () => (other ? other.instance : own);

  function resizeAll() {
    const s = size();
    own.resize(s.width, s.height, s.pixelRatio);
    if (other) { if (other.instance.resize) other.instance.resize(s.width, s.height, s.pixelRatio); else fitCanvas(other.canvas, s); }
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(resizeAll).observe(canvas);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    sim.step(dt, now);
    scene = buildScene(sim, { now, selected, hover, hovered, services, sources, covered, why, chat });
    try {
      drawing().draw(scene);
    } catch (e) {
      // a renderer that fails is dropped: the canvas's own draws again
      if (drawing() === own) throw e;
      const failed = other.id;
      console.error(`renderer ${failed} failed; back to the canvas:`, e);
      useRenderer(null);
      onRendererError?.(failed, e);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  useRenderer(renderer);

  // ---------------------------------------------------------------- the pointer

  /** The pointer, as fractions of the canvas (what a renderer is asked about). */
  const fractions = (e) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  // what the page does with each action (the SDK's actionOf): one without a handler is not offered
  const HANDLED = { select: true, board: !!onBoardClick, services: !!onRackClick, lift: !!onDoorClick, rug: !!onRugClick, archive: !!onArchiveClick, sources: !!onSwitchClick };
  /** What is under the pointer in the office, and what clicking it does (null: nothing). */
  function aim(e) {
    const target = pickWith(drawing(), scene, ...fractions(e));
    const action = actionOf(target);
    return action && HANDLED[action.type] ? { target, action } : { target: null, action: null };
  }
  canvas.addEventListener('mousemove', (e) => {
    const was = hover;
    const { target, action } = aim(e);
    hovered = target;
    hover = action?.type === 'select' ? action.person : null;
    canvas.classList.toggle('hot', !!action);
    // who is under the pointer (or whose desk), and where: the page shows what they do and what you can do
    if (was !== hover || hover) onHover?.(hover, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('mouseleave', () => { hover = null; hovered = null; onHover?.(null); });
  canvas.addEventListener('click', (e) => {
    // what the engine does with it (its own dynamics) goes first
    if (other?.instance.press?.(...fractions(e)) === true) return;
    const { action } = aim(e);
    if (action?.type === 'lift') return onDoorClick();
    if (action?.type === 'board') return onBoardClick();
    if (action?.type === 'services') return onRackClick();
    if (action?.type === 'rug') return onRugClick({ x: e.clientX, y: e.clientY });
    if (action?.type === 'archive') return onArchiveClick();
    if (action?.type === 'sources') return onSwitchClick();
    selected = action?.person || null;
    onSelect?.(selected);
  });

  /** A character of the team, or a newcomer ('new:<subId>') while they are in the office. */
  const person = (id) => agents[id] || sim.ghosts.find((g) => g.id === id && !g.gone) || null;

  return {
    handle: sim.handle,
    agents,
    sim,
    setBoard: sim.setBoard,
    select(id) { selected = id; },
    person,
    reset: sim.reset,
    restore: sim.restore,
    /** The renderer drawing the office: 'canvas' (this canvas's own) or a registered one (public/sdk/index.js). */
    get renderer() { return other?.id || 'canvas'; },
    /** Draws the office with a registered renderer (null or 'canvas': this canvas's own). false if there is no such renderer. */
    setRenderer: (id) => useRenderer(id),
    /** What the page covers of the canvas with its own interface ([{ x, y, w, h }], fractions of it): labels keep out. */
    setCovered(rects) { covered = Array.isArray(rects) ? rects : []; },
    /** The last frame's scene (public/scene.js): what is on screen, as data. */
    get scene() { return scene; },
    /** The office's view: 'flat' (the front one, the default) or 'iso' (the isometric top-down one), or one of another renderer's. */
    get view() { return other ? other.view : mode; },
    /** The views of the renderer drawing the office (the `v` key goes through them). */
    get views() { return other ? [...other.spec.views] : ['flat', 'iso']; },
    /** The renderer drawing the office fills a screen of any shape (the SDK's `fluid`): the page gives it a phone's whole screen. */
    get fluid() { return !!other?.spec.fluid; },
    /** A key, for the engine that draws: true if it used it (the game does nothing with it then). */
    key(e) { return other?.instance.key?.(e) === true; },
    /** Someone's portrait, drawn by the engine if it draws them (`portraits`): false, and the game's own is drawn. */
    portrait(target, cfg, options) {
      if (!other?.spec.overrides.includes('portraits')) return false;
      other.instance.portrait(target, cfg, options);
      return true;
    },
    setView(v) {
      if (other?.spec.views.includes(v)) { other.view = v; other.instance.setView?.(v); return; }
      if (!['flat', 'iso'].includes(v)) return;
      mode = v;
      own.setView(mode);
    },
    /** The graphic theme: the people's drawing. */
    setTheme(id) {
      theme = id || 'pixel';
      own.setTheme(theme);
      other?.instance.setTheme?.(theme);
    },
    get theme() { return theme; },
    /** What each one's work is for, in a few words (public/why.js): { [person id]: text }. */
    setWhy(map) { why = map || {}; },
    /** Who is thinking about what you told them, or waits for you to answer (conversation.js): { [person id]: 'thinking' | 'asking' }. */
    setChat(map) { chat = map || {}; },
    /** The services left running in the background (server/services.js): the rack shows them. */
    setServices(list) { services = Array.isArray(list) ? list : []; },
    /**
     * The data sources (server/sources.js): a cable each on the switch. `read`: one was just read (its id
     * and whether it went well): its LED blinks for a moment.
     */
    setSources(list) {
      const before = new Map(sources.map((x) => [x.id, x]));
      sources = (Array.isArray(list) ? list : []).map((x) => ({ ...x, ok: x.last ? x.last.ok !== false : true, blinkUntil: before.get(x.id)?.blinkUntil || 0 }));
    },
    sourceRead(id, ok = true) {
      const x = sources.find((s) => s.id === id);
      if (x) Object.assign(x, { ok, blinkUntil: performance.now() + 2500 });
    },
    /** Where a point of the world lands on the canvas, as fractions of it (null: the renderer cannot say). */
    project(x, y, z = 0) { return drawing().project?.(x, y, z) || null; },
    /** Where the whiteboard is on the canvas, as fractions of it ({ x, y, w, h }), whatever draws it; null if it cannot say. */
    boardBox() {
      const r = drawing(), s = propOf('whiteboard').surface;
      return r.project ? boxOnScreen(r.project, { x0: s.x0, x1: s.x1, y0: s.y, y1: s.y, z0: s.z0, z1: s.z1 }) : null;
    },
  };
}
