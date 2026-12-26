# Engines and themes

**English** · [Español](engines.es.md)

What draws the office is not part of the game: it is an **add-on** you install and turn on, like the [plugins](plugins.md). There are two kinds, each one in its own folder with everything it needs:

- An **engine** draws the whole office: the rooms, the furniture and the people. Its folder is in `engines/<id>/`.
- A **theme** says who the office's people are and how they look. Its folder is in `themes/<id>/`.

One engine and one theme are on at a time: turning one on turns the other off. The game always has a **base** of each, the pixel art it has always had, which **cannot be uninstalled**. The base draws when no other is on, and also when the one that is on is uninstalled, does not load or fails while drawing.

## The ones that come with the office

| Kind | Id | What it is |
|---|---|---|
| Engine | `canvas` | **The base.** The office in pixel art, in front view and in isometric top-down view |
| Engine | `plan` | A plain plan seen from above. It is the SDK's reference: a new engine can start from it |
| Engine | `blocks` | The office in 3D blocks, with WebGL and two cameras |
| Theme | `pixel` | **The base.** The usual team |
| Theme | `anime` | A team of adult women in the style of Japanese anime. The base engine draws them this way; `plan` and `blocks` draw the same people in their own way |

## Turning them on and off

In **⚙ › Plugins › Graphics engines and styles** you pick the engine and the style in use, one of each, and every card has its **Uninstall** (or **Install**) button. ⚙ › General › The game has the same choice as two lists, with the installed ones. From the terminal:

```bash
dev-team-office engines                   # which there are, and the one that is on
dev-team-office engines on blocks
dev-team-office engines off               # the base one again
dev-team-office engines uninstall blocks
dev-team-office engines install blocks    # it came with the office: it is back
dev-team-office themes on anime           # the same commands, for the themes
```

The change is live in every open browser. `?renderer=<id>` in the game's address draws only that screen with another installed engine. The terminal game keeps drawing in its own way, with the theme's people.

## Installing yours

`install` takes a folder with its `engine.json` or its `theme.json`, checks it and copies it to your data folder (`~/.dev-team-office/engines/<id>` or `themes/<id>`):

```bash
dev-team-office engines install ~/Downloads/voxel
```

- **Installing it again** with the same id updates the copy.
- **Uninstalling** deletes the copy the office made. One that comes with the office, or a folder you put there yourself, is only set aside: its files stay, and you can install it again.
- It never replaces one that comes with the office, nor a folder of yours. A folder with symbolic links, or over 100 MB, is refused.

An add-on is code that runs in the game's page, with the same access as the game: install only the ones you trust. The office itself never runs it; it reads its manifest and serves its files to the browser.

## Your sources: a private marketplace

A **source** is a git repository or a folder of yours with engines and themes in it. It is for the ones that are not public: whoever can read the repository can add it, and nobody else sees them.

```bash
dev-team-office marketplace add owner/my-engines        # or https://…, git@…, or a folder
dev-team-office marketplace                             # your sources and what each one has
dev-team-office engines install voxel                   # looks for it in your sources
dev-team-office marketplace update                      # reads the repositories again
dev-team-office marketplace remove my-engines           # what you installed from it stays
```

They are also in **⚙ › Plugins › Your sources**, with their buttons.

- **The access is your git's own** (an SSH key, your credential helper). The office asks for no password, keeps none and refuses an address that carries one.
- **Nothing happens by itself:** an engine is installed or updated when you say so, with the same check as a folder. When the source brings another version, you see there is a new one.
- The repositories are copied to `marketplaces/`, in your data folder. A folder is read where it is.

In the source, each add-on goes in `engines/<id>/` or `themes/<id>/`; a source can also be the folder of a single one. A `marketplace.json` at the root is optional: it gives the source a name and says which ones it offers.

```json
{ "name": "My engines", "description": "The ones I do not publish yet", "engines": ["engines/voxel"], "themes": [] }
```

## The folder of an add-on

```
engines/voxel/              themes/noir/
  engine.json                 theme.json
  client/index.js             client/index.js     (optional in a theme)
  assets/                     assets/
```

The folder's name is its id. Only `client/` and `assets/` are served to the browser. It imports nothing from the game: what it needs arrives in `host.kit`, so the same folder works wherever it is installed from.

### The manifest

| Field | What it is |
|---|---|
| `id` | Lowercase letters, digits and dashes (2 to 31), the same as its folder |
| `sdk` | The version of the SDK it was written for (now `1`) |
| `version` | Like `1.0.0`. A new version makes the browser load its code again |
| `name`, `description` | A text, or one per language: `{ "en": "…", "es": "…" }` |
| `icon`, `author`, `license`, `homepage`, `preview` | Optional. `preview` is an image in `assets/` |
| `views` | Engines: its views, the first one by default (the `v` key goes through them) |
| `context` | Engines, optional: `2d`, `webgl` or `webgl2` |
| `overrides`, `look` | Engines, optional: the parts of the interface it brings, and its stylesheet (below) |
| `cast` | Themes: who its people are (below) |

### Bringing its own interface

The base interface is the pixel-art one: it is always there, it cannot be uninstalled, and **what it has is what an engine can replace**. The list lives in `public/interface.js` (`OVERRIDES`), and the engine says in `overrides` which parts it brings:

| Part | What it covers | What the engine puts |
|---|---|---|
| `controls` | The bar at the bottom, the prompt, the buttons and chips at the top | Its own, from `host.ui.state().actions` |
| `status` | The context, the connection, the models, what everyone is on | Whatever it wants to show of `host.ui.state()` |
| `attention` | The banner of who waits for you | It must show `state().attention` |
| `hover` | The card next to the pointer | Its own, or none |
| `portraits` | The portraits (the sheet, the settings) | `portrait(canvas, cfg, options)` in its instance |
| `look` | How the dialogs and the settings look, without pixel-art icons | A stylesheet: `"look": "client/look.css"` |

The game hides its own while that engine draws, and shows it again the moment it is turned off or fails. **What is never replaced:** what a dialog says and does, the answers your agents wait for, the settings and the keyboard. The engine asks for them (`host.ui.run`) and the game opens its own. The details, in [Rendering](rendering.md#the-engines-interface).

### A theme's people

`cast` is plain data, so the server and the terminal know the names too:

| Field | What it is |
|---|---|
| `team` | `manager`, `frontend`, `backend` and `qa`: the name, the colors (`shirt`, `pants`, `hair`, `skin`), `long`, `beard`, `glasses`, and whatever its own drawing reads |
| `visitors` | `devops` and `security` |
| `expert` | How an expert looks without a look of their own |
| `newcomers` | The names of the ones who come in for a while |
| `everyone` | What it forces on everybody, whatever you customize (anime: `{ "sex": "f", "beard": false }`) |

What it leaves out is taken from the usual team. Each theme keeps its own customizations (⚙ › Company › Characters). A theme without `client/index.js` is only its cast, drawn the engine's own way. With it, it also draws the people of the engines that use a 2D context: see [Rendering](rendering.md#themes).

## Writing your own

```bash
dev-team-office engines new voxel "Voxel"   # a folder that already draws, in your data folder
dev-team-office engines on voxel
dev-team-office engines check voxel         # against the contract
```

`themes new` and `themes check` do the same for a theme. What an engine receives and must answer is in [Rendering](rendering.md). After editing the code, raise its `version` or reload the page without cache.
