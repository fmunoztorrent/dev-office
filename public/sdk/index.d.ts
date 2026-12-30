// The renderer SDK's interfaces (public/sdk/index.js): what the game hands a renderer (the host and, every
// frame, the scene) and what a renderer gives back (its drawing, what is at a point, where the world lands
// on its canvas). The scene and the world are the contract's version 2 (SCENE_VERSION); a field is added
// without changing it, one that changes meaning bumps it. test/sdk.test.js checks these fields against
// what buildScene really produces, so this file never drifts from the game.

import type { Card, Step } from './abilities';

// ---------------------------------------------------------------- the world (it does not move)

/** A rectangle of floor, in world units (x left → right, y back wall → front). */
export interface Room { id: 'office' | 'archive' | 'cafe'; x0: number; x1: number; y0: number; y1: number }

/** A door: in a wall along y (`x`, from y0 to y1), along x (`y`, from x0 to x1) or on the back wall (`wall: 'back'`). */
export interface Door { id: string; between: [string, string]; x?: number; y?: number; x0?: number; x1?: number; y0?: number; y1?: number; wall?: 'back' }

/** The back wall's glass: the city, the sky and the weather behind it. */
export interface WindowPane { id: string; wall: 'back'; x0: number; x1: number; top: number; bottom: number }

/** What clicking a prop does (see actionOf). */
export type PropAction = 'select' | 'board' | 'services' | 'lift' | 'rug' | 'archive' | 'sources';

/** A piece of furniture: the middle of its footprint on the floor (x, y), its footprint (w × d) and its height (h). */
export interface Prop {
  id: string;
  kind: 'desk' | 'hotdesk' | 'whiteboard' | 'clock' | 'alarm' | 'sign' | 'tv' | 'sofa' | 'rack' | 'extinguisher' | 'table' | 'rug'
    | 'plant' | 'counter' | 'fridge' | 'espresso' | 'planter' | 'door' | 'room' | 'shelf' | 'cabinet' | 'switch';
  x: number; y: number; w: number; d: number; h: number;
  /** What clicking it does; none: it is only furniture. */
  action?: PropAction;
  /** A desk's character (its role). */
  owner?: string;
  /** What is on a desk (`prop` of the character's card). */
  prop?: string | null;
  /** A hot desk's number. */
  index?: number;
  /** The switch's ports (one cable per data source: scene.sources). */
  ports?: number;
  /** On a wall (the clock, the sign), from height `top` in the front view's pixels; on the ceiling (the alarm). */
  wall?: 'back'; top?: number; ceiling?: boolean;
  /** The whiteboard's writable part: in the front view's pixels (`face`) and in the world (`surface`: the plane y, heights z0..z1). */
  face?: { x: number; y: number; w: number; h: number };
  surface?: { x0: number; x1: number; y: number; z0: number; z1: number };
  /** The TV's screen; the sofa's and the café table's seats; a table's shape. */
  screen?: { w: number; h: number };
  seats?: Array<{ x: number; y: number; row?: string }>;
  shape?: 'oval' | 'round';
  mirror?: boolean;
}

export interface World {
  /** `perMeter` world units make a meter; the walls' and a person's height. */
  units: { perMeter: number; wallHeight: number; personHeight: number };
  /** The floor plane: from the office's wing (x0 < 0) to the café (x1), from the back wall (y0) to the front (y1). */
  bounds: { x0: number; x1: number; y0: number; y1: number };
  rooms: Room[];
  doors: Door[];
  windows: WindowPane[];
  props: Prop[];
  /** Where people go: the whiteboard, the coffee, the meeting table, next to the sofa, the office's door. */
  spots: Record<'board' | 'coffee' | 'table' | 'sofa' | 'entrance', { x: number; y: number }>;
}

// ---------------------------------------------------------------- the scene (one frame)

export type Pose = 'stand' | 'walk' | 'sit' | 'perch' | 'back' | 'hidden';
export type ActorState = 'idle' | 'working' | 'thinking' | 'talking' | 'blocked' | 'waiting' | 'done' | 'coffee' | 'red' | 'alarm' | string;

/** A person, as a renderer needs them. */
export interface Actor {
  id: string;
  /** team: a character of the team; newcomer: a subagent; visitor: a visiting specialist (DevOps, security); expert: an SME. */
  /** `extra`: someone of the building on a break (office life when it is quiet), never anyone's work. */
  kind: 'team' | 'newcomer' | 'visitor' | 'expert' | 'extra';
  role: string;
  pose: Pose;
  /** Their card: name, title and look (colors #rrggbb), what is on their desk and their chair. */
  cfg: {
    name?: string; title?: string; sex?: 'f' | 'm'; shirt?: string; pants?: string; hair?: string; skin?: string;
    long: boolean; beard: boolean; glasses: boolean;
    /** The 3D body they wear, for an engine that can draw one: `await host.kit.openBody(body)` (body.d.ts). Any other draws them from the rest. */
    body: string | null;
    prop: string | null; icon?: string | null; seat: { x: number; y: number } | null;
  };
  /** Where their feet are (seated: their chair), in world units. */
  x: number; y: number;
  /** -1 looking left, 1 right; whether they walk sideways. */
  face: number; sideways: boolean;
  walking: boolean; walkT: number; seated: boolean; perch: boolean; back: boolean; hidden: boolean;
  /** This frame's step while walking. */
  gait: { frame: number; reach: number; lift: number; bob: number; swing: number } | null;
  state: ActorState;
  text: string;
  /** The last time they did real work (scene.t's clock). */
  taskAt: number;
  jumpUntil: number; shakeUntil: number; handUp: boolean;
  /** true: a card; 'ext': the extinguisher. */
  carry: boolean | 'ext';
  food: string | null;
  /** Their seat at the café's long table, at lunch. */
  cafeSeat: { x: number; y: number; row?: string } | null;
  /** What they say, what their agent is doing and that badge if it is current (🎓 pci-dss, ✏️ cart.js). */
  bubble: { text: string; until: number; [k: string]: unknown } | null;
  tag: { text: string; until: number } | null;
  badge: string | null;
  /** What that work is for: its epic or the task you asked for, up to 32 characters ('' when nobody said, or they are free). */
  why: string;
  /** What they are doing with you, wherever you talked to them: thinking about it (their bubble is then '…'), waiting for your answer, or ''. */
  chat?: '' | 'thinking' | 'asking';
  dream: { kind: string; start: number; until: number; [k: string]: unknown } | null;
  /** How many subagents they have assigned. */
  subagents: number;
  ghost: boolean; specialist: boolean; expert: string | null;
  /** How visible (0–1). */
  fade: number;
  /** They were updated: they dissolve until `at` and are back, as they are now, at `until` (`fade` already goes with it). */
  respawn: { start: number; at: number; until: number } | null;
  leaving: boolean; gone: boolean;
  /** Their hot desk (-1: the meeting table). */
  desk: number;
  project: string; session: string | null;
}

/** What is at a point of the canvas: a person of the scene or a prop of the world. */
export type Target = { person: string } | { prop: string };

/** What the game does with a target (actionOf). */
export type Action =
  | { type: 'select'; person: string }
  | { type: 'board' } | { type: 'services' } | { type: 'lift' } | { type: 'rug' } | { type: 'archive' } | { type: 'sources' };

export interface Scene {
  /** The contract's version (SCENE_VERSION). */
  v: number;
  /** The simulation's clock (ms): the time base of every `until`. */
  t: number;
  /** The floor being watched: 'office' is this scene; 'exec' is drawn by the game's own canvas. */
  floor: 'office';
  world: World;
  /** The office's date and time, in its time zone (Date-like). */
  date: Date;
  zone: string | null;
  weather: { kind: string; temp?: number; [k: string]: unknown } | null;
  /** The light the sky gives: `night` 0 (day) .. 1 (night). */
  light: { night: number; [k: string]: unknown };
  season: 'winter' | 'spring' | 'summer' | 'autumn';
  /** The team, by role (po, analyst, manager, tl, qa, backend, frontend, designer). */
  team: Record<string, Actor>;
  /** Whoever came: newcomers, visiting specialists and experts. */
  visitors: Actor[];
  /** Who is on duty and in which phase (▶ RED over their head). */
  turn: { role: string | null; phase: string | null };
  board: { title: string; todos: Array<{ id?: string; content: string; status: string }>; status?: string; source?: string };
  banner: { text: string; tone?: string; until?: number } | null;
  fire: { phase: string; [k: string]: unknown } | null;
  /** Where the extinguisher is: on its stand ('floor') or in someone's hands ('carried'). */
  extinguisher: 'floor' | 'carried';
  /** How hot the rack runs (0–1.3). */
  heat: number;
  /** When the office's door last opened (someone came in or left). */
  entrance: { doorAt: number };
  particles: Array<{ x: number; y: number; kind: string; color?: string; vx?: number; vy?: number; life?: number; [k: string]: unknown }>;
  lunch: boolean;
  /** The latest thing that happened, in words (the TV's ticker). */
  news: string;
  /** The services the agents left running (the rack's lights). */
  services: Array<{ id: string; status: string; name: string }>;
  /** The switch's cables (the data sources): plugged or hanging, whether its last read went well and until when its LED blinks. */
  sources: Array<{ id: string; name: string; kind: string; plugged: boolean; ok: boolean; blinkUntil: number; waiting: number }>;
  /** The viewer's: who is selected, who is under the pointer (or whose desk) and what is (if clicking it does something). */
  selected: string | null;
  hover: string | null;
  hovered: Target | null;
  /** What the page covers of the canvas with its own interface (the waiting banner, the HUD, the dock, the card…), as fractions of it: keep labels out of there (layoutLabels' `avoid`). */
  covered: Array<{ x: number; y: number; w: number; h: number }>;
}

// ---------------------------------------------------------------- a renderer

/** What a renderer is created with. */
export interface Host {
  /** The SDK's version. */
  sdk: number;
  /** Its own canvas (ask it for '2d', 'webgl2'…), laid over the game's. */
  canvas: HTMLCanvasElement;
  /** The canvas's size on the page (CSS pixels) and the screen's pixel ratio. */
  width: number; height: number; pixelRatio: number;
  /** The view to start in: one of the renderer's `views`. */
  view: string;
  /** The id of the theme that is on ('pixel', 'anime'…): how the people look (their cfg; kit.themeArt(id) may draw them). */
  theme: string;
  world: World;
  /** What the game lends: the SDK's helpers and public/sdk/kit.js. An engine imports nothing of the game. */
  kit: Readonly<Record<string, any>>;
  /** The game's interface, for an engine that brings its own (`overrides`). */
  ui: HostUI;
  cast: HostCast;
  /** What this engine remembers of how you like it. The office keeps it, so it is the same on every screen you open it on. */
  keep: HostKeep;
  [extra: string]: unknown;
}

/** The parts of the game's interface an engine may take over (public/interface.js, OVERRIDES). */
export type Override = 'controls' | 'status' | 'attention' | 'hover' | 'portraits' | 'look';

/** A button of the game: what it is called, what it is for, and how it is now. */
export interface UIAction {
  /** 'prompt', 'brief', 'board', 'work', 'activity', 'daily'…: what run(id) does. New ones may come: show `icon` for one you do not know. */
  id: string;
  /** Its short name and what it does, in the game's language. */
  label: string; hint: string;
  /** An emoji, and its key ('' without one). */
  icon: string; key: string;
  group: 'work' | 'people' | 'company' | 'machine' | 'screen';
  /** 'computer': it sets the office up, so it is done on the office's own computer. From somewhere else (`UIState.away`), run(id) says so instead of opening it. */
  at: 'computer' | '';
  /** Where it goes when there is little room (a phone): 'main' (one: the button that matters), 'sight' (three at most, next to it) or 'more' (behind one «More», with its hint). */
  place: 'main' | 'sight' | 'more';
  /** How many are waiting there (0: none). */
  count: number;
  /** Nothing behind it now (nobody asks you anything): do not offer it. */
  hidden: boolean;
  /** It is on, or open. */
  on: boolean;
}

/** What the game's interface shows, as data. */
export interface UIState {
  lang: string;
  /** This page is not on the office's computer (a phone, another machine). */
  away: boolean;
  actions: UIAction[];
  /** The company's departments, and the one you watch. */
  offices: Array<{ id: string; name: string }>; office: string | null;
  /** The office's time, like '14:05'. */
  time: string;
  /** The page hears the office. */
  connected: boolean;
  /** How much context the agent has left (0..1), or null when none says. */
  context: { agent: string; left: number; used: number; max: number; compacted: boolean } | null;
  /** The models in use: who, and which. */
  models: Array<{ who: string; model: string }>;
  /** Who waits for your answer, the oldest first; run('answer', key) takes you to it. `person`: who of the scene it is, when it is told in the conversation with them: next to them, use run('person', id). */
  attention: Array<{ key: string; who: string; what: string; since: number; label: string; person: string | null }>;
}

/** A place on the canvas for what the game opens: a screen of the engine's world. At least 240 × 240. */
export interface UIFrame {
  /** Its size, in the pixels its text is written in. */
  width: number; height: number;
  /** Its corners: one radius, or up to four (from the top left, clockwise). */
  radius?: number | number[];
  /** Where it lies: a CSS transform from the canvas's top left corner (translate, scale, matrix3d…). */
  transform?: string;
}

/** The memory of an engine: words, numbers and true/false, under short names (all of it up to 2 KB). Nothing personal: it is how you like to see it. */
export interface HostKeep {
  get<T extends string | number | boolean>(name: string, fallback?: T): T | null;
  /** null forgets it. */
  set(name: string, value: string | number | boolean | null): void;
  /** Tells you when it changes, also from another screen or when the office says it for the first time; returns how to stop. */
  on(fn: () => void): () => void;
}

/** Something asked to a character, as it goes. */
export interface Job {
  id: string; character: string; title: string;
  status: 'working' | 'asking' | 'done' | 'failed' | 'cancelled';
  /** The kind of result it leaves (Ability.makes). */
  makes: string | null;
  progress: string;
  /** The job it went on from. */
  from: string | null;
}

/** The characters: what each one can do and putting them to work, without knowing any of them (docs/capabilities.md). */
export interface HostCast {
  /** Everyone's card. Empty until the office answers: draw it again on `on`. */
  list(): Card[];
  refresh(): Promise<Card[]>;
  /** Who can go on from a result of a kind. */
  next(kind: string): Array<{ character: string; can: Ability }>;
  /** Whether some steps can follow one another, before anything starts. */
  check(steps: Step[]): { ok: boolean; errors: string[] };
  /** Asks one of them, for real: an agent works and spends. Without `from`, only right after a press; with it, from a job that is done. */
  ask(request: Step & { from?: string | null }): Promise<{ ok: true; id: string | null; door: 'work' | 'brief' } | { ok: false; error: string }>;
  /** What was asked and how it goes, since the page opened. */
  jobs(): Job[];
  /** The game's own dialog of a job: their question, their result. false: there is no such job. */
  open(id: string): boolean;
  on(fn: () => void): () => void;
}

export interface HostUI {
  /** A layer over the canvas for its HTML (null without a page). It lets the pointer through: what is pressed says `pointer-events: auto`. The game removes it. */
  root: HTMLElement | null;
  state(): UIState;
  /** Tells you when something of the state changes; returns how to stop (disposing the renderer stops it too). */
  on(fn: () => void): () => void;
  /** Does what a button of the game does ('answer', 'office' and 'person' too, with a key or an id). false: there is no such thing now. */
  run(id: string, arg?: string): boolean;
  /** What is open over the office now, the last one on top: the dialogs' ids, 'sheet' (someone's card), 'feed' (the activity), 'settings'. */
  opened(): string[];
  /** Closes what is on top (with `all`, everything). true: there was something. */
  close(all?: boolean): boolean;
  /** Everything the game opens goes in this place of the engine's, with its layout for a phone; null, back to the page. false: it is not one. */
  frame(place: UIFrame | null): boolean;
  /** What the game opens, described: to dress it as something of the engine's world (public/dialogs.js). */
  dialogs: {
    /** The ones that are open, the last one on top. */
    open(): Dialog[];
    /** fn is told of the ones already open, of each one that opens, changes or closes. Returns how to stop (disposing the renderer stops it too). */
    on(fn: (what: 'open' | 'change' | 'close', dialog: Dialog) => void): () => void;
    /** Selectors: where the interface has its own words, and what in it is somebody's (never drawn over). */
    words: { where: string; raw: string };
  };
}

/**
 * A dialog as it is now. An engine may add elements of its own (each says `data-engine`) and attributes; it never moves
 * or removes what is there. In its stylesheet the parts are `[data-part="head"]`, `title`, `close`, `body` and `foot`.
 */
export interface Dialog {
  id: string;
  el: HTMLElement;
  /** The action it belongs to (`state().actions`), and its group; '' when it is of none. */
  app: string;
  group: string;
  /** Who of the team receives you, and what it is for in a line. */
  who: string | null;
  about: string;
  title: string;
  /** In a stylesheet, `[data-part="…"]`: these, and what there can be several of (`action`, with its `data-tone` main, quiet or danger; `tabs`; `choices`). */
  parts: Record<'head' | 'title' | 'close' | 'body' | 'foot', HTMLElement | null>;
  forms: DialogForm[];
  /** As its own ✕. */
  close(): void;
}

/** Fields that can be asked a few at a time. */
export interface DialogForm {
  el: HTMLElement;
  /** Its buttons, the one that sends it and the one that leaves without sending. */
  foot: HTMLElement;
  send: HTMLElement;
  leave: HTMLElement | null;
  /** Each part is a question by itself · its other buttons are always there · it is drawn again while you fill it in. */
  each: boolean;
  keep: boolean;
  stays: boolean;
  /** What is in it, in order, without what tells how it went; `lead`: it talks about the next one (a label, a title). */
  parts: { el: HTMLElement; lead: boolean }[];
}

/** A renderer at work. Only draw is required. */
export interface RendererInstance {
  /** Draws a frame: the scene of that frame, and nothing else (it only reads it). */
  draw(scene: Scene): void;
  /** The canvas changed size (CSS pixels and pixel ratio). Without it, the host sizes the canvas to width × ratio. */
  resize?(width: number, height: number, pixelRatio: number): void;
  /** What is at a point of the canvas (fractions 0..1 of its width and height). Without it, the SDK works it out from project or toWorld. */
  pick?(fx: number, fy: number): Target | null;
  /** Where a point of the world (x, y on the floor, z up) lands on the canvas, in fractions; null if it is not in sight. */
  project?(x: number, y: number, z?: number): { x: number; y: number } | null;
  /** The point of the floor under a point of the canvas (fractions); null if the floor is not there. */
  toWorld?(fx: number, fy: number): { x: number; y: number } | null;
  /** Changes the view (one of the spec's `views`; the game's `v` key). */
  setView?(view: string): void;
  /** Changes the theme (its id). */
  setTheme?(theme: string): void;
  /** A click on the canvas, before the game's own (fractions of it). true: it was for the engine, and the game does nothing. */
  press?(fx: number, fy: number): boolean;
  /** A key, before the game's own (never while you write, nor with a dialog or the settings open). true: it was for the engine. */
  key?(event: KeyboardEvent): boolean;
  /** Draws someone's portrait on a 2D canvas (with 'portraits' in `overrides`): their cfg; id, whose; bg, its background. */
  portrait?(canvas: HTMLCanvasElement, cfg: Actor['cfg'], options: { id: string; bg: string; width: number; height: number }): void;
  /** It is no longer used: free what it holds. */
  dispose?(): void;
}

/** A renderer: what registerRenderer gets. */
export interface RendererSpec {
  /** Lowercase letters, digits and dashes: the game draws with it when it is on (prefs.engine), or with ?renderer=<id>. */
  id: string;
  label?: string;
  /** The SDK it was written for (1). */
  sdk?: number;
  /** The views it has (the first is its default); the game's are 'flat' and 'iso'. */
  views?: string[];
  /** It draws well on a canvas of any shape: on a phone, upright or on its side, the game gives it the whole screen instead of its 16:10. */
  fluid?: boolean;
  /** The parts of the game's interface it brings its own of: the game hides its own while this renderer draws. */
  overrides?: Override[];
  create(host: Host): RendererInstance;
}

export interface Renderer extends Required<Pick<RendererSpec, 'id' | 'label' | 'sdk' | 'views' | 'overrides' | 'create'>> { builtIn: boolean }

// ---------------------------------------------------------------- the SDK's functions

export const SDK_VERSION: number;
export const SCENE_VERSION: number;
export const WORLD: Readonly<World>;
export const OVERRIDES: Readonly<Record<Override, string[]>>;
export const INSTANCE_METHODS: ReadonlyArray<keyof RendererInstance>;
export const PERSON: Readonly<{ height: number; reach: number }>;
export const INTERACTIVE: ReadonlyArray<Prop>;

export function defineRenderer(spec: RendererSpec): Renderer;
export function registerRenderer(spec: RendererSpec): Renderer;
export function getRenderer(id: string): Renderer | null;
export function listRenderers(): Array<{ id: string; label: string; views: string[]; builtIn: boolean }>;
export function unregisterRenderer(id: string): boolean;
export function createHost(canvas: HTMLCanvasElement, options?: Partial<Omit<Host, 'sdk' | 'canvas' | 'world' | 'kit'>>): Host;
export function createRenderer(spec: RendererSpec | Renderer, host: Host): RendererInstance;

export function peopleOf(scene: Scene): Actor[];
export function personIn(scene: Scene, id: string): Actor | null;
export function propOf(id: string): Prop | null;
export function isTarget(t: unknown, scene?: Scene | null): t is Target;
export function actionOf(target: Target | null): Action | null;
export function pickAt(scene: Scene, x: number, y: number): Target | null;
export function pickByProjection(scene: Scene, project: NonNullable<RendererInstance['project']>, fx: number, fy: number): Target | null;
export function pickWith(instance: RendererInstance, scene: Scene, fx: number, fy: number): Target | null;
export function boxOnScreen(
  project: NonNullable<RendererInstance['project']>,
  box: Pick<Prop, 'x' | 'y' | 'w' | 'd' | 'h'> & { z?: number } | { x0: number; x1: number; y0: number; y1: number; z0?: number; z1?: number },
): { x: number; y: number; w: number; h: number } | null;

/** A label to place over the drawing (a speech bubble, a badge): its anchor (where its tail points) and its size. */
export interface LabelItem { id: string; x: number; y: number; w: number; h: number; priority?: number }
/** Where a label ended up: its top-left corner, its size, its offset from the preferred place and whether it covers nothing. */
export interface LabelPlace { x: number; y: number; w: number; h: number; dx: number; dy: number; free: boolean }
export function layoutLabels(
  items: LabelItem[],
  options?: { bounds?: { x0: number; y0: number; x1: number; y1: number } | null; gap?: number; previous?: Map<string, { dx: number; dy: number }> | null; avoid?: Array<{ x: number; y: number; w: number; h: number }> },
): Map<string, LabelPlace>;

// ---------------------------------------------------------------- the themes' art (themes/<id>/client/index.js)

/** How a theme draws its people, for the engines with a 2D context. */
export interface ThemeArt {
  /** How tall they are, in world units: the name tags and the bubbles go over it. */
  height: number;
  /** Draws an actor of the scene with their feet at (x, y), under any transform. */
  person(ctx: CanvasRenderingContext2D, actor: Actor, now: number, at: { x: number; y: number }): void;
  /** Their portrait, for their sheet and the settings. */
  portrait?(canvas: HTMLCanvasElement, cfg: Actor['cfg'], opts: { id?: string; bg?: string; width: number; height: number }): void;
}
/** What the game lends to an add-on (host.kit). */
export const KIT: Readonly<Record<string, any>>;

/** A point of the floor, in the world's units. */
export interface Point { x: number; y: number }
export interface Box { x0: number; x1: number; y0: number; y1: number }
/** Where one can walk (kit.groundOf(host.world)): the floor, what is in the way and how wide whoever walks is (a radius). */
export interface Ground { floor: Box; blocks: Box[]; body: number }
/** Walking and drawing at a good pace, for an engine that wants them (public/sdk/ways.js and pace.js): all of them in host.kit. */
export interface MovingKit {
  groundOf(world: World, options?: { body?: number }): Ground;
  /** Whether somebody fits there. */
  fits(point: Point, ground: Ground): boolean;
  /** A step, sliding along what is in the way. */
  stepOn(from: Point, dx: number, dy: number, ground: Ground): Point;
  /** The points one goes by; null, there is no way. `others`: people nobody walks through. */
  wayTo(from: Point, to: Point, ground: Ground, options?: { others?: Point[] }): Point[] | null;
  /** Goes a distance along a way, taking out of it what was passed. `heading` in radians, 0 to the right; null, still. */
  along(from: Point, way: Point[], distance: number): Point & { heading: number | null };
  /** `quality` (1, every pixel) multiplies the engine's pixel ratio; `tick(ms)`, once a frame, says whether it changed. */
  createPace(options?: { qualities?: readonly number[] }): { readonly quality: number; tick(ms: number): boolean };
}
export function registerThemeArt(id: string, art: ThemeArt): ThemeArt;
export function themeArt(id: string): ThemeArt | null;
export function dropThemeArt(id: string): boolean;
