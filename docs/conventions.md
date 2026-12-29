# Conventions

**English** · [Español](conventions.es.md)

These are Dev Team Office's code rules. Contributors follow them, and so do the agents that work on the repository ([AGENTS.md](../AGENTS.md)).

## Principles

1. **The game is the frontend; the agent is the backend.** The office draws what the agents report and sends them tasks, but it never runs work on its own. Pipelines, gates and model switches run on the agent's side ([`integrations/`](../integrations)).
2. **An integration never breaks its agent.** If the office is off, the hook, plugin or extension does nothing:
   - everything has a time limit and no errors reach the agent;
   - hooks always exit with code 0.
3. **Zero runtime dependencies.** Only Node ≥ 22.13: `node:sqlite` for the database, our own WebSocket ([`server/ws.js`](../server/ws.js)) and Node's global `WebSocket` as the client. `ws` is a dev dependency only, to test the server against another client.
4. **Local stays private.** The server listens on `127.0.0.1` and on a `0600` Unix socket; routes that change anything reject foreign websites. The only outbound request is the weather (Open-Meteo), and it can be turned off.
5. **The same simulation everywhere.** [`public/sim.js`](../public/sim.js) is the office's logic. It is used by the browser ([`public/game.js`](../public/game.js), with the front and top-down views) and by the terminal ([`tui/`](../tui)). The clock, the time of day and the randomness can be injected. The full game is the browser's: the terminal is a limited view on purpose, so what breaks gets fixed, but it gets no graphics or screens of its own.

## Language and style

- **Code comments are in English.** Identifiers are in English or Spanish, like the surrounding code.
- **Documentation is in both languages.** Each document in English (`README.md`, `CONTRIBUTING.md`, `docs/<name>.md`) has its Spanish version next to it (`README.es.md`, `CONTRIBUTING.es.md`, `docs/<name>.es.md`); a change to one goes into the other too. `AGENTS.md` and `CLAUDE.md` are in Spanish.
- **Every file starts with a comment** that says what it is and how it fits. Non-trivial functions carry a short JSDoc (`/** … */`) with what the signature does not show.
- **ES modules** (`"type": "module"`) and `import` from `node:*` for Node built-ins.
- **Small functions and readable names.** No just-in-case abstractions: a function used in one place lives next to that place.
- **UI texts are not in the code:** they live in [`public/locales/en.js`](../public/locales/en.js) and [`es.js`](../public/locales/es.js) and are read with `t('key', { variables })`.
  - Both languages have the same keys and the same `{variables}`; a test checks it.
  - English is the default language.
- **API and MCP responses are in English** when they are for machines or other agents. Messages for people use `t()`.

## Layout

| Folder | What goes there |
|---|---|
| `bin/` | The executable (`dev-team-office`) and `setup`/`install` |
| `server/` | The office: offices, events, roles, tasks, pipelines, herdr, MCP, the database; what it answers, in `server/routes/` (a file per feature) and `server/messages.js` |
| `public/` | The browser game, and what it shares with the terminal (`sim.js`, `sky.js`, `clock.js`, `i18n.js`) |
| `plugins/`, `characters/` | The personas that bring a whole feature, and the characters made of data that come with the office |
| `plugin-sdk/`, `character-sdk/` | Their contracts: types, checks and test kit. The renderers' one is `public/sdk/` |
| `engines/`, `themes/` | The graphics engines and the themes of the office's people, a self-contained folder each ([Engines and themes](engines.md)) |
| `tui/` | The terminal: the game, the log, the monitor, the settings and the subagent viewer |
| `integrations/` | What runs on each agent's side (Claude Code and Codex hooks, OpenCode plugin, Pi extension) and its shared library |
| `skills/` | The skills, for any harness |
| `teams/` | The team packs |
| `docs/` | The documentation |
| `test/` | The tests (`node --test`) and their fixtures |

Which of them may use which is in [the layers](internals.md#the-layers), and where each new thing plugs in, in [Growing it](internals.md#growing-it); `test/structure.test.js` checks it. Three of the most common, step by step:

- **A tool or a file that another character should handle:** the rules in [`server/roles.js`](../server/roles.js) and `TEXT_RULES` in [`integrations/common/devteam.mjs`](../integrations/common/devteam.mjs).
- **A new agent:**
  1. its adapter in [`server/adapters.js`](../server/adapters.js) (or the generic format);
  2. its integration in `integrations/`;
  3. its step in [`bin/setup.js`](../bin/setup.js);
  4. its guide in [`connect-a-harness.md`](connect-a-harness.md).
- **A setting:**
  1. the default and the validation in [`server/store.js`](../server/store.js);
  2. the UI in [`public/settings-ui.js`](../public/settings-ui.js) and [`tui/settings.js`](../tui/settings.js);
  3. the key in `dev-team-office config`;
  4. the texts in both languages.

## The interface's two voices

- **The game looks like a game.** What is over the office (the HUD, the dock, the activity, a character's card, the tips) and every dialog it opens use the game's skin: pixel panels and paper in a wooden frame, the pixel font on titles, labels, chips and buttons, ink outlines and hard shadows, no rounded corners. Long text (a description, what someone says, an archive entry) stays in the interface's font.
- **The settings look like a tool:** the area `#settings` and the dialogs it opens (`.brief.settings`) keep the interface's look (hairlines, soft corners, the interface's font).
- In `public/style.css` both share the layout (`.brief-head`, `.brief-body`, `.brief-foot`, `.b-field`, `.btn`); the game's skin is the block scoped to `:where(body:not(.in-settings)) .brief:not(.settings)` and the game's chrome block (its tokens are `--g-*`). Something new over the game goes in the game's voice; something new in the settings, in the tool's.
- **Icons are pixel art.** An emoji the interface uses as an icon (a button's, a title's, a chip's, a badge's, a status over someone's head) has its 12 × 12 drawing in [`public/pixel-icons.js`](../public/pixel-icons.js): the page shows it as crisp SVG, the canvas draws it pixel by pixel. A new one needs its drawing (`ICONS`) and its emoji (`EMOJI`); `test/pixel-icons.test.js` fails otherwise. What people and agents write or say (a chat, a bubble, the log, the archive) keeps its emoji (`KEEP`).
- The drawing itself goes through the renderer SDK ([`rendering.md`](rendering.md)).

## Words anyone understands

Whoever opens the office may not program. What they read says what happens and what they can do, without the project's jargon:

- **A button says what it does** («Assign», «See how»), with its name next to its icon. If it has no button of its own, «More» explains it in a line.
- **No word of the inside in sight:** not loop, brief, backlog, commit, endpoint or the name of a file. They are routines, tasks, saved changes… What only a programmer needs goes last, under its own title («For developers»).
- **A screen has one main thing to do.** What cannot be done now is not shown, or says in a sentence what is missing and where to get it.
- **An empty screen proposes the next step,** and whoever has nothing to do gets recommended tasks (`server/ideas/`).
- **Whatever spends money or changes something says so before,** and nothing starts until someone asks for it.
- **On a phone you look and you ask.** What is set up on the computer is not asked for there.
- **One and many are written well:** in a text, `{n} task(s)` becomes «1 task» or «3 tasks» by the number said before it (`public/i18n.js`); nobody ever reads the «(s)».

## Events and roles

- Everything that enters the office is translated into the **generic format** ([`api.md`](api.md#generic-event-format)).
- **Six roles:** `manager` (the orchestrator, always in the office), `backend`, `frontend` and `qa` (they come in by the office's door when there is work of theirs and leave a while after it: `WORKERS`, `LINGER_MS`, `arrive()`/`comeAndGo()` in `public/sim.js`), and the visiting specialists `devops` and `security` (`VISITOR_ROLES`), who have no desk: in the game they are `sim.ghosts` with `specialist: true`, called by their work (`specialist()` in `public/sim.js`); `personOf(role)` gives anyone's look. The retired roles are mapped by `RETIRED` (`integrations/common/devteam.mjs`): `po` and `analyst` → manager, `tl` → backend, `designer` → frontend.
- A subagent declares its own with `role:` in its file. If it does not, it is inferred from its name and then from its description ([`connect-a-harness.md`](connect-a-harness.md)).
- A declared role that does not exist is **not** silently replaced: it is left out and reported.
- **Everything a subagent does carries its `subId`.**
  - Subagents that are their own process (Pi) report to the parent's session with `child`; so do OpenCode's child sessions.
  - In Claude Code, a subagent's tools carry its `agent_id`.

## The database's migrations

- `MIGRATIONS` in [`server/migrations.js`](../server/migrations.js) is positional: `PRAGMA user_version` says how many have run, and migration *i* takes the database from version *i* to *i + 1*. A new one always goes at the end, and never changes one that has shipped.
- Two branches that each add a migration number it the same: whoever merges second moves theirs after the other's. Write it so it can run over a database that already has it (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`).
- When it opens, the office compares the database with what its migrations make of an empty one (`schemaGaps`): if a table or a column is missing, it refuses to open it with a clear error instead of failing on its first use.
- **Who brings the database up to date:** the office, when it starts (and only after checking that its port is free). A command or an agent's MCP server does it only when nobody else has it open: an open office keeps the code it started with, and its data must not change under it. If someone is using it, `openStore` refuses, changes nothing and tells you to restart the office. To know just the language, `savedLanguage()`: it reads and nothing else.

## Tests

```bash
npm test
```

- **`node --test`** and nothing else, always with an empty home folder: `npm test`, or `node --import ./test/fixtures/isolate.mjs --test <file>` for one. Each file is `test/<topic>.test.js`, and test names are Spanish sentences that say what is expected.
- Tests that check texts import [`test/es.js`](../test/es.js) first, which sets Spanish.
- **The real installation is never touched:**
  - The database is `:memory:`, or a file in a temporary directory (`DEV_TEAM_OFFICE_DB`, a temporary `HOME`).
  - The server starts with `port: 0`, `socket: null` (or a temporary one) and `weather: false`.
  - herdr uses a fake CLI (`new Herdr({ run })`); agents, the fixtures in `test/fixtures/` (`fake-agent.mjs`, `fake-claude.mjs`…).
- **Real-world tests** (with real Pi, Claude Code or herdr):
  - only in an isolated `HOME` under `/tmp`, on a port other than 4317 and with a named herdr session (`herdr --session <name>`);
  - never in the default herdr session or the user's real configuration;
  - when done, everything is deleted, unlinking symlinks first.
- A change visible in the game is checked in the browser with the demo office (an isolated database and a fake agent), not only with tests.
- **A change a user would see is tried as a user** before it is done: `scripts/dev-session.sh` installs the checkout in an isolated `HOME`, with a real agent and its own herdr session, opened in a real terminal ([CONTRIBUTING.md](../CONTRIBUTING.md#how-to-test-a-change)).

## Commits and changes

- Messages carry a conventional prefix, in English or Spanish: `feat(office): …`, `fix(herdr): …`, `docs: …`, `test: …`, `chore: …`.
- Every behavior change comes with its test, and its documentation if users see it: both READMEs, `docs/` (both languages) or the CLI help text (`cli.help` in both languages).
- Each release updates [`CHANGELOG.md`](../CHANGELOG.md) and the version in `package.json`, `server/server.js` and `.claude-plugin/plugin.json` (`test/release.test.js` checks they match).
- **The guidelines live in the repository,** never in someone's profile or in an agent's memory: for people, in `docs/`, in both languages; for agents, in [`AGENTS.md`](../AGENTS.md) and, when they are steps, in a skill of [`.agents/skills/`](../.agents/skills).
- `.claude/` is local to each person and is not committed.
