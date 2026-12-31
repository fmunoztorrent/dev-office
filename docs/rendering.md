# Rendering: the renderer SDK

The game and what draws it are separate, and they only talk through the **renderer SDK** (`public/sdk/`). The game decides what happens and what a click does; a renderer turns each frame into pixels (or polygons) and says what is at a point of its canvas. Any graphics engine that keeps the contract can draw the office: the game's own pixel art, a top-down plan, a 3D scene in WebGL, or whatever comes next.

```
             the game (public/game.js: the host)
 events ──►  public/sim.js ── buildScene() ──► scene ─────── draw(scene) ──────►  renderer ──► pixels / polygons
             (who moves where,                 (plain data)                       (any engine)
              what happens)    ◄── action ◄── actionOf(target) ◄── target ◄── pick(x, y) · project · toWorld
```

- **The simulation** (`public/sim.js`) decides what happens: who walks where, who sits, who talks, who comes in by the office's door, the fire, lunch, the weather. It knows nothing about pixels.
- **The scene** (`public/scene.js`) is what must be on screen in a frame, as **plain data**: no methods and no references to the simulation's objects. It can be sent over the network, saved or compared in a test.
- **The SDK** (`public/sdk/index.js`, with its types in [`public/sdk/index.d.ts`](../public/sdk/index.d.ts)) is the contract: what a renderer is, what it gets (a host and each frame's scene), what it answers (what is under the pointer, where the world lands on its canvas), and the vocabulary for what can be clicked (targets) and what clicking does (actions).
- **A renderer** draws the scene, and only the scene. It never reads the simulation, and the game never reads a renderer's insides.
- **The host** (`createGame` in `public/game.js`) runs the simulation every frame, builds the scene, hands it to the renderer, and turns the pointer into actions through the SDK. The page (its HUD, its dialogs, the log) stays the same whatever draws, except for the parts an engine says it brings ([its interface](#the-engines-interface)).

## The renderers there are

| Id | What it is | How it answers the pointer |
|---|---|---|
| `canvas` | The game's own pixel art (`engines/canvas`), in two views: front (`flat`) and isometric top-down (`iso`). **The base**: it is always there, and draws when no other engine is on or the one that is on fails | Its own `pick` (people by their sprite, desks, the whiteboard, the rack, the rug, the door, the archive, the switch), plus `project` and `toWorld` |

Each one is a folder you install, turn on and off like a plugin: [Engines and themes](engines.md). `public/addons.js` loads the one that is on and registers it. When the game starts, the screen stays covered until that engine has drawn (`public/starting.js`): nobody sees another one first. If it fails, or nothing answers in 15 seconds, the base one shows.

The terminal (`tui/view.js`) draws the same scene into a screen of characters; it is not a canvas renderer, but it follows the same rule: only the scene.

## A renderer

A renderer is a **spec**, registered with `registerRenderer(spec)`. For an engine in its folder the game makes it: `id`, `label`, `sdk` and `views` come from its `engine.json`, and `create` from its `client/index.js`:

| Field | What it is |
|---|---|
| `id` | Lowercase letters, digits and dashes. The game draws with it when it is on, or on one screen with `?renderer=<id>` |
| `label` | Its name, for people |
| `sdk` | The SDK it was written for (`SDK_VERSION`, now `1`). A newer one is refused with a message |
| `views` | Its views (the first is its default). The game's `v` key goes through them; the canvas's are `flat` and `iso` |
| `fluid` | Optional: `true` if it draws well on a canvas of any shape. On a phone, upright or on its side, the game then gives it the whole screen instead of a 16:10 strip. An engine in its folder exports it next to `create` |
| `create(host)` | Makes an **instance** (below) |

`defineRenderer(spec)` checks a spec and says what is wrong (the id, `create`, the views, the SDK).

### The host

What `create(host)` gets:

| Field | What it is |
|---|---|
| `canvas` | A canvas of its own, laid over the game's (`.renderer-layer`, it does not take the clicks). Ask it for `2d`, `webgl` or `webgl2` |
| `width`, `height`, `pixelRatio` | The canvas's size on the page (CSS pixels) and the screen's pixel ratio. The host sizes the canvas to `width × pixelRatio` by `height × pixelRatio` before `create` |
| `view` | The view to start in: one of its `views` |
| `theme` | The id of the theme that is on (`pixel`, `anime`…): how the people look ([below](#themes)) |
| `world` | `WORLD`: the world that does not move (below) |
| `sdk` | The SDK's version |
| `kit` | What the game lends, so an engine imports nothing: the SDK's helpers (`peopleOf`, `layoutLabels`, `pickAt`, `themeArt`…), the map of the office, how people walk, what the screens and the TV show, the sky, [walking and pace](#walking-and-drawing-at-a-good-pace), `t(key)` and the pixel-art icons (`public/sdk/kit.js`) |
| `ui` | The game's interface, for an engine that brings its own ([below](#the-engines-interface)) |
| `cast` | The characters: what each one can do, asking them for it and how it goes, for the apps an engine makes ([capabilities](capabilities.md#from-an-engine-hostcast)) |
| `keep` | What your engine remembers of how each person likes it (a camera, the sound): `get(name, first)`, `set(name, value)` with a word, a number or true/false (`null` forgets it) and `on(fn)`. The office keeps it, so it is there on their next screen. Up to 2,000 characters in all; use it instead of `localStorage` |

### The engine's interface

An engine that brings its interface (`overrides` in its `engine.json`: [the parts](engines.md#bringing-its-own-interface)) builds it with `host.ui`:

| Field | What it is |
|---|---|
| `root` | A layer over the canvas for its HTML (`null` without a page). It lets the pointer through: what is pressed says `pointer-events: auto`. The game removes it with the engine |
| `state()` | How everything is now, as data: `lang`, `actions`, `offices`, `office`, `time`, `connected`, `context`, `models` and `attention`. `away`: this screen is not at the office's computer; then each action with `at: 'computer'` only says where it is done. `attention[].person`: who of the scene it is, to be told there with `run('person', id)` if you are next to them |
| `on(fn)` | Tells when something of the state changes. Returns how to stop listening |
| `run(id, arg)` | Does an action, as its button would. Also `'answer'` (with the `key` of who waits for you) `'office'` (go to one) and `'person'` (what a click on them does). Answers whether there was one |
| `opened()` | What is open over the office now, the last one on top: the dialogs' ids, `'sheet'` (someone's card), `'feed'` (the activity) and `'settings'` |
| `close(all?)` | Closes what is on top, as its ✕ would (with `all`, everything). Answers whether there was something |
| `frame(place)` | Everything the game opens goes in a place of the engine's, with its layout for a phone: `{ width, height, radius?, transform? }` in pixels of the canvas (at least 240 × 240), `transform` being a CSS one from its top left corner. Call it again to move it, and with `null` to give it back to the page. The game takes it back when the engine leaves |
| `dialogs` | What the game opens, described, to dress it as something of the engine's world ([below](#dressing-a-dialog)) |

`state().actions` are **all** the game's buttons (`ACTIONS`), each with its `id`, `icon`, `key`, `group`, `place`, `label`, `hint`, `count`, `hidden` and `on`. `place` says where it goes when there is little room: `main` (one, the button that matters), `sight` (three, next to it) or `more` (the rest, behind a single «More» with its `hint`); [why](contracts.md#make-it-simple-to-use). A new button of the game shows up there by itself, so an engine that goes through the list never falls short. `test/interface.test.js` checks that none is missing.

#### Dressing a dialog

`dialogs.on(fn)` tells `fn('open' | 'change' | 'close', dialog)`, and `dialogs.open()` gives the ones that are open. Each dialog brings:

| Field | What it is |
|---|---|
| `id`, `el`, `title` | Which one, its element and its title |
| `app`, `group` | The action it belongs to (the one of `state().actions`), for its icon and its color. `''`: none |
| `who`, `about` | Who of the team receives you, and what it is for, in a line |
| `parts` | `head`, `title`, `close`, `body` and `foot`: their elements, or `null` |
| `forms` | What can be asked a little at a time: its fields in order (`parts`), the button that sends (`send`) and the one that leaves without sending (`leave`) |
| `close()` | Closes it as its own ✕ |

- **In its stylesheet**, the parts are `[data-part="head"]`, `title`, `close`, `body` and `foot`. What there can be several of has a name too: `action` (a button, with `data-tone`: `main`, `quiet` or `danger`), `tabs` and `choices`. The page's classes are the game's and may change: whoever uses one for a detail checks it with a test.
- **An engine may add elements of its own** (each with `data-engine`) and attributes. It never moves or removes what is there, and leaves everything as it was when it goes.
- **`dialogs.words`** are two selectors: where the interface's words are (`where`) and what somebody wrote (`raw`), which is not redrawn.

**A new dialog, a plugin's too,** is described where it is made: `data-app` and `data-who` on the `<dialog>`, `data-form` on what holds the fields and `data-form-foot` on the row of its buttons when it is not the dialog's foot ([`public/dialogs.js`](../public/dialogs.js)). What somebody wrote says `data-raw`.

### Walking, and drawing at a good pace

An engine where somebody walks, or whose drawing is too much for a phone, has this in `host.kit`. It is plain arithmetic in the world's units, with nothing of 2D or 3D in it ([`ways.js`](../public/sdk/ways.js), [`pace.js`](../public/sdk/pace.js); the types, `MovingKit`).

| Name | What it does |
|---|---|
| `groundOf(host.world)` | Where one can walk: the floor and what is in the way |
| `fits(point, ground)` | Whether somebody fits there |
| `stepOn(from, dx, dy, ground)` | A step, sliding along the furniture and going around a corner that is near |
| `wayTo(from, to, ground, { others })` | The points to go by, without crossing furniture or people; `null`, there is no way |
| `along(from, way, distance)` | Where you are after going that far along the way, and where you are heading |
| `createPace()` | `tick(ms)` once a frame, and `quality` (1 to 0.6) multiplies the pixel ratio: it goes down when the frames are late, and back up when there is room |

### An instance

Only `draw` is required:

| Method | What it does |
|---|---|
| `draw(scene)` | Draws a frame: the scene of that frame, and nothing else. It **only reads** the scene |
| `resize(width, height, pixelRatio)` | The canvas changed size. It can size its canvas as it wants (the pixel art: a multiple of the world, so its pixels stay crisp). Without it, the host sizes the canvas |
| `pick(fx, fy)` | What is at that point of the canvas (fractions 0..1 of its width and height): a **target**, or `null` |
| `project(x, y, z)` | Where a point of the world (`x`, `y` on the floor, `z` up) lands on the canvas, in fractions; `null` if it is out of sight (behind the camera) |
| `toWorld(fx, fy)` | The point of the floor under a point of the canvas: `{ x, y }`, or `null` |
| `setView(view)` | Changes the view (one of its `views`) |
| `setTheme(theme)` | Changes the theme |
| `press(fx, fy)` | A click on the canvas, before the game's own. `true`: it was for the engine, and the game does nothing |
| `key(event)` | A key, before the game's own (never while you write, nor with a dialog or the settings open). `true`: it was for the engine |
| `portrait(canvas, cfg, options)` | Draws someone's portrait on a 2D canvas, with `portraits` in its `overrides`. `options`: `id`, `bg`, `width`, `height` |
| `dispose()` | It is no longer used: free what it holds |

**Lifecycle:** `create(host)` → `resize` whenever the screen changes → `draw(scene)` every frame (while the office is on screen: the shared floors are the canvas's) → `setView` / `setTheme` when the viewer changes them → `dispose` when another renderer takes over. **A renderer that throws while drawing is dropped**, and the game goes back to its own canvas.

## What is under the pointer

The game asks the renderer about the pointer in **fractions** of the canvas, and gets a **target**: what is there, in the world's words.

- `{ person: id }`: a person of the scene (a character of the team, a newcomer, a visiting specialist, an expert);
- `{ prop: id }`: a prop of the world (`WORLD.props`).

`actionOf(target)` turns it into what the game does. The props say it themselves (`prop.action`):

| Target | Action | What the game does |
|---|---|---|
| a person, or a desk (`desk:<role>`) | `{ type: 'select', person }` | Their card (a desk is its owner's) |
| `whiteboard` | `{ type: 'board' }` | The expanded whiteboard, or a new request |
| `rack` | `{ type: 'services' }` | The services left running |
| `entrance` | `{ type: 'lift' }` | The panel of the building's floors |
| `archive`, `shelf:<n>`, `cabinet:<n>`, `reading-table` | `{ type: 'archive' }` | The archive |
| `switch` | `{ type: 'sources' }` | The data sources: the switch's cables |
| `rug`, `meeting-table` | `{ type: 'rug' }` | The daily or the retro |

A renderer does not have to work targets out by itself. `pickWith(instance, scene, fx, fy)` (what the game uses) asks it the best way it can answer:

1. its own `pick`, if it has one;
2. otherwise, **by projection** (`pickByProjection`): with its `project`, a person whose silhouette covers the point (the one in front first), or the smallest interactive prop whose volume covers it;
3. otherwise, **on the floor** (`pickAt`): with its `toWorld`, the closest person within reach, or the smallest interactive prop whose footprint covers the point.

Whatever it answers, the game only gets a valid target or `null` (`isTarget`). And with `project` the page can place its own things over the drawing: `game.boardBox()` is where the whiteboard is (`boxOnScreen`), so the expanded whiteboard grows out of it in any renderer.

## Labels over the drawing

What people say and the badges over their heads are placed together, on the screen, so that none covers another: `layoutLabels(items, { bounds, gap, previous, avoid })` takes each label's anchor (where its tail points) and size and gives back where it goes. Each one prefers to sit centered just above its anchor; if that place is taken it goes up a row or to the side, the closest free place first, always inside the bounds and out of `avoid` (the boxes the page lays over the drawing: the waiting banner, the HUD, the dock, the card); only when nothing above or beside is free does it go below its anchor, with its tail pointing up. With `previous` (each label's offset in the last frame) a label keeps its place while it stays free, so nothing jumps around. The canvas places its bubbles and badges with it, in both views, and glides a label when it has to move; another renderer can use the same helper with its own `project`.

## Writing a renderer

```js
// engines/mine/client/index.js (next to its engine.json: { "id": "mine", "sdk": 1, "views": ["orbit", "top"], … })
export default {
  create(host) {
    const { peopleOf } = host.kit;                   // it imports nothing from the game
    const gl = host.canvas.getContext('webgl');      // or '2d'
    // build the world once, from host.world (rooms, doors, windows, props)
    return {
      draw(scene) {
        // each frame: the people (peopleOf(scene)), the light (scene.light.night), the whiteboard (scene.board)…
      },
      resize(width, height, pixelRatio) { /* size host.canvas and the viewport */ },
      project(x, y, z) { /* world → canvas fractions, through your camera */ },
      toWorld(fx, fy) { /* canvas fractions → the floor point under them */ },
      setView(view) { /* switch the camera */ },
      dispose() { /* free buffers, textures */ },
    };
  },
};
```

1. **Create it** with `dev-team-office engines new mine`: a folder that already draws, in your data folder. The scaffold's code is a good place to start.
2. **Turn it on** with `dev-team-office engines on mine` (or in ⚙ › Plugins). The HUD, the dialogs, the log and the clicks are the game's; your engine only draws and answers. If it fails, the base one draws and the game says why.
3. **Check it** against the contract:

   ```bash
   dev-team-office engines check mine
   ```

   The conformance kit (`public/sdk/conformance.js`) creates it in each of its views, draws sample scenes (frozen: it fails if the renderer changes them), resizes it, changes its theme and view, asks it what is at points of the canvas, checks that `project`, `toWorld` and what it picks agree (people and the whiteboard are found where it draws them), and disposes it. It runs in Node with a canvas that takes any 2D call; a WebGL renderer is checked in a browser with a real canvas: `checkRenderer(spec, { canvas: () => document.createElement('canvas') })`.

The types (`Scene`, `Actor`, `World`, `Prop`, `Host`, `RendererInstance`, `RendererSpec`, `Target`, `Action`) are in [`public/sdk/index.d.ts`](../public/sdk/index.d.ts); `test/sdk.test.js` checks them against what the game really produces, so they never drift.

## The scene

`buildScene(sim, { now, floor, selected, hover, hovered, services, covered })` → one frame:

| Field | What it is |
|---|---|
| `v` | The contract's version (`SCENE_VERSION`, now `2`). A field is added without changing it; one that changes meaning bumps it |
| `t` | The simulation's clock (ms): the time base of everything with an `until` (bubbles, jumps, dreams, badges) |
| `floor` | The floor being watched: always `office` (the company's orders and archive are the map room, a room of the office) |
| `world` | The world that does not move (below). The same object every frame |
| `date`, `zone` | The office's date and time, in its time zone (a Date-like object) |
| `weather`, `light`, `season` | The weather outside (`{ kind, temp, … }`), the light it gives (`{ night, … }`, from `daylight()`) and the season |
| `team` | The team, by role (`manager`, `frontend`, `backend`, `qa`): one **actor** each (a worker who is away is `hidden`) |
| `visitors` | Whoever came: newcomers (a subagent), visiting specialists (DevOps, security), experts (SME) and the building's people on a break (`extra`). Actors too |
| `turn` | `{ role, phase }`: who is on duty and in which phase (▶ RED over their head) |
| `board` | The whiteboard: `{ title, todos: [{ id, content, status }], status, source }` |
| `banner` | The banner at the bottom: `{ text, tone, until }` or `null` |
| `fire`, `extinguisher`, `heat` | The server rack's fire (`{ phase, … }` or `null`), where the extinguisher is (`floor` or `carried`), how hot the rack runs (0–1.3) |
| `entrance` | When the office's door last opened (`doorAt`): someone came in or left |
| `particles` | Confetti, smoke, foam, drops, emotes: `{ x, y, kind, color, vx, vy, life, … }` |
| `lunch`, `news` | Whether it is lunchtime; the latest thing that happened, in words (the TV's ticker) |
| `services` | The services the agents left running (`{ id, status, name }`): the rack's lights |
| `sources` | The data sources (`{ id, name, kind, plugged, ok, blinkUntil, waiting }`): the switch's cables, plugged in or hanging; its LED blinks until `blinkUntil` (data went through) and is red if `ok` is false; `waiting`: an antenna's requests waiting for you (a light over its port) |
| `selected`, `hover`, `hovered` | The viewer's: who is selected (the green diamond), who is under the pointer (or whose desk), and what is under it if clicking it does something (a target: the whiteboard and the rack light up) |
| `covered` | What the page lays over the canvas with its own interface (the waiting banner, the HUD, the dock, the card…): `[{ x, y, w, h }]` as fractions of the canvas. Keep labels out of there (`layoutLabels`' `avoid`) |

### An actor

| Field | What it is |
|---|---|
| `id`, `role`, `kind` | Who: `kind` is `team`, `newcomer`, `visitor`, `expert` or `extra` (someone of the building on a break: office life when it is quiet, never anyone's work) |
| `cfg` | Their card: `name`, `title`, `sex`, `shirt`, `pants`, `hair`, `skin` (colors `#rrggbb`), `long`, `beard`, `glasses`, `body` (the 3D body they wear, or `null`: `await kit.openBody(body)`, [more](bodies.md)), `prop` (what is on their desk) and `seat` (their chair: `{ x, y }`) |
| `x`, `y` | Where their feet are, on the floor (seated: their chair) |
| `pose` | `stand`, `walk`, `sit`, `perch` (on a chair that is not theirs: lunch), `back` (from behind: on the sofa) or `hidden` (out of sight) |
| `face`, `sideways` | Which way they look (`-1` left, `1` right) and whether they walk sideways |
| `walking`, `walkT`, `gait` | The walk's details: its time and this frame's step (`{ frame, reach, lift, bob, swing }`, or `null`) |
| `seated`, `perch`, `back`, `hidden` | The pose's flags (the 2D renderers use them as they are; `pose` sums them up) |
| `state`, `text` | What they are doing (`idle`, `working`, `thinking`, `talking`, `blocked`, `waiting`, `done`, `coffee`, `red`, `alarm`) and in words |
| `taskAt` | The last time they did real work (their screen stays on a while) |
| `jumpUntil`, `shakeUntil`, `handUp` | A jump, shaking, a hand up (they have a question for you) |
| `carry`, `food`, `cafeSeat` | What they carry (`true`: a card; `'ext'`: the extinguisher), what they eat, where they have lunch |
| `bubble`, `tag`, `badge` | What they say (`{ text, until, … }`), what their agent is doing (`{ text, until }`) and that badge if it is current (`🎓 pci-dss`, `✏️ cart.js`) |
| `why` | What that work is for: its epic or the task you asked for, 32 letters at most (`''`: nobody said, or they are free). It goes under the badge |
| `chat` | What they are doing with you, wherever you talked to them: `'thinking'` about what you said (their bubble is `…`), `'asking'` (they wait for your answer) or `''` |
| `dream`, `subagents` | What they imagine (`{ kind, start, until }`), how many subagents they have assigned |
| `ghost`, `specialist`, `expert`, `fade`, `leaving`, `gone`, `desk`, `project`, `session` | For the ones who come and go: how visible (`fade` 0–1), whether they are a person (`specialist`), which expert (`expert`: their id), their hot desk (`-1`: the meeting table), the project and session they came for |
| `respawn` | They were updated and appear again (`{ start, at, until }`, or `null`): they dissolve until `at`, and from there to `until` they are back, already with their new `cfg`. `fade` goes with it, so an engine that honors `fade` shows it with nothing else; draw your own effect over it if you like |

## The world

`WORLD` (also `scene.world` and `host.world`) is frozen and does not change between frames:

| Field | What it is |
|---|---|
| `units` | `perMeter` (36 world units are a meter), `wallHeight` and `personHeight` (≈ 63 units: about 1.7 m) |
| `bounds` | `{ x0, x1, y0, y1 }`: the floor plane, from the office's wing on the left (`x0 < 0`) to the café (`x1`), from the back wall (`y0`) to the front (`y1`) |
| `rooms` | `office` (its wing included), `archive` and `cafe`: rectangles of floor |
| `doors` | The office's glass door (`entrance`, on the back wall) and the café's gaps in the planters |
| `windows` | The back wall's glass: the city, the sky and the weather behind it |
| `props` | The furniture: `{ id, kind, x, y, w, d, h, action?, … }` — the middle of its footprint on the floor, its footprint, its height and, if clicking it does something, its `action`. A desk per character (`owner`), the hot desks (`index`), the whiteboard (`face`: its writable part in the front view's pixels; `surface`: the same in the world, the plane `y` from height `z0` to `z1`), the clock, the alarm, the sign, the TV, the sofa (`seats`), the rack, the extinguisher, the meeting table and its rug, the living room's rug, the plants, the archive's room, bookcases, filing cabinets and reading table, the switch (`ports`), the café's counter, fridge and espresso machine, its long table (`seats`), the planters and the office's door |
| `spots` | Where people go: `board`, `coffee`, `table`, `sofa`, `entrance` |

**Coordinates:** the floor is `x` (left → right) by `y` (back → front), in world units; height (`z`) goes up from the floor. A 3D renderer maps them to its own space, for example `X = x`, `Y = z`, `Z = y`, dividing by `perMeter` to work in meters.

## Versions

- **`SDK_VERSION`** (now `1`): the shape of a spec, the host and an instance. A renderer says which one it was written for (`sdk`); an optional method can be added without changing it.
- **`SCENE_VERSION`** (now `2`: the archive's room, the café and the door replaced the bathroom, the dining room and the elevator): the scene's and the world's fields. A field is added without changing it; one that changes meaning bumps it (and `docs/rendering.md` and `index.d.ts` with it).

## Themes

How the people look is a theme (`prefs.theme`, `themes/<id>`): [Engines and themes](engines.md#a-themes-people) says what its folder has. A theme changes nothing in the scene but who its actors are (their `cfg`, from its cast). An engine learns which one is on by `host.theme` and `setTheme`.

A theme can also **draw its people**, for the engines with a 2D context. Its `client/index.js` exports `{ create({ theme, kit }) }`, which returns its art:

| Field | What it is |
|---|---|
| `height` | How tall they are, in world units: the name tags and the bubbles go over it |
| `person(ctx, actor, now, { x, y })` | Draws an actor of the scene with their feet at `(x, y)`, under any transform |
| `portrait(canvas, cfg, { id, bg, width, height })` | Optional: their portrait, for their sheet and the settings |

An engine asks for it with `kit.themeArt(theme)` and draws the people its own way when it is `null`; the base engine does so in both views, and goes back to its pixel art if the theme's drawing fails. The anime theme (`themes/anime`) is an example. A 3D engine dresses its models from the same `cfg`.

## What is left out

- The text and the HUD (the log, the dialogs, the context bar) are the page's, not a renderer's.
