# Contributing

**English** · [Español](CONTRIBUTING.es.md)

Thanks for wanting to improve Dev Team Office. This guide explains how to set up the environment, how to test, and what a change is expected to bring. The code rules are in [docs/conventions.md](docs/conventions.md).

## The environment

You need **Node.js ≥ 22.13**. The project has no runtime dependencies; `npm install` only installs `ws`, which the tests use.

```bash
git clone https://github.com/fmunoztorrent/dev-office
cd dev-office
npm install
npm test
```

To run the office from source without touching your installation:

```bash
DEV_TEAM_OFFICE_DB=/tmp/dto-dev.db DEV_TEAM_OFFICE_WEATHER=off node bin/dev-team-office.js --port 4320 --no-socket
```

To see the game with activity and no real agent, combine the office with the fake agent:

```bash
PORT=4320 DEV_TEAM_OFFICE_DB=/tmp/dto-demo.db DEV_TEAM_OFFICE_WEATHER=off node server/index.js &
node test/fixtures/fake-agent.mjs --url http://127.0.0.1:4320 --delay 450
```

And open `http://127.0.0.1:4320`. `dev-team-office demo --pi --port 4320` runs the TDD demo.

## How to test a change

1. **The tests:** `npm test`. They must all pass (CI runs them on macOS and Linux, with Node 22 and 24).
2. **The game (browser):** if you touched `public/`, check it in the browser with the demo office, in both views (front and top-down, with `v`), in English and in Spanish.
3. **The terminal:** if you touched `tui/`, try it in a real terminal, small (60×18) and large.
4. **As a user, with real agents:** a change a user would see is not done until you try it the way a user would. [`scripts/dev-session.sh`](scripts/dev-session.sh) sets that up the same way every time, isolated:
   - `scripts/dev-session.sh up --agent pi` installs your checkout with `install.sh` in a temporary `HOME` under `/tmp`: your agent's login is linked in, plus a test project, its own herdr session and port 4390;
   - open the herdr it prints (`scripts/dev-session.sh herdr`) in a real terminal, run `dev-team-office` and your agent in panes, open the game at `http://127.0.0.1:4390` and ask for real work;
   - after each change, `scripts/dev-session.sh update` and restart the office; when done, `scripts/dev-session.sh down`.

   Never use your real configuration or your default herdr session.
5. **The install:** if you touched `install.sh`, `bin/setup.js` or an integration, run `node scripts/install-check.mjs`. It installs the office the way a new user would, once per agent (Claude Code, Pi, OpenCode), each in an empty `HOME` with only Node and that agent, and checks every step:
   - the installer finishes, the command is on the `PATH` (or the installer says how to add it) and `doctor` sees the agent;
   - the agent lists the MCP server, and a headless run of the agent reaches the office;
   - installing again duplicates nothing, and `uninstall` leaves the user's own settings as they were.

   Options: `--container` (a clean Linux, with podman or docker), `--source github` (the README's one-liner as published) or `--source download` (your installer, downloading from GitHub), and `--login` (your agents' logins, so the model answers). CI runs it on Linux and macOS on every push.

## What a change is expected to bring

- **One topic per change**, with its test. Tests go in `test/<topic>.test.js` and their names are Spanish sentences that say what is expected.
- **No new runtime dependencies.** If one is really needed, explain why in the PR.
- **UI texts in both languages** (`public/locales/en.js` and `es.js`, with the same keys and the same `{variables}`).
- **Up-to-date documentation, in both languages:** each English document (`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `SUPPORT.md`, `CODE_OF_CONDUCT.md`, `docs/<name>.md`) has its Spanish version next to it (`.es.md`), with the same headings; a change to one goes into the other too. `test/docs.test.js` checks every link, anchor and image, and the pairs. The README is the front door and stays short: what a feature does in detail goes in its guide in `docs/` ([the index](docs/README.md)). Also the CLI help (`cli.help`), if users see the change.
- **Code comments in English.**
- **Integrations never break their agent:** with the office off they do nothing, always with a time limit and without writing to the agent's output.
- **The commit message** with a conventional prefix: `feat(herdr): …`, `fix(office): …`, `docs: …`.

**Before you push it,** try the commit as whoever clones it: `node scripts/clean-check.mjs`. The four steps, and what is asked of a contract, in [Contracts](docs/contracts.md#before-you-push).

**Where do I start?** `node scripts/guide.mjs <file>` says what to read and which tests cover what you are about to touch; with `--run`, it runs them (it answers in Spanish, like [AGENTS.md](AGENTS.md), which has the table of what to touch for each kind of change).

**If you work with an agent,** those steps are already there as skills in [`.agents/skills/`](.agents/skills) (in Spanish, like [AGENTS.md](AGENTS.md), which tells it when to read each one).

## Where a change goes

The project is made of layers that only use what they are allowed to, and most new things are one file and one line in a list. [How it is built](docs/internals.md#the-layers) says which layer uses which, and [Growing it](docs/internals.md#growing-it) where each kind of thing plugs in. In short:

- **Look for its row in that table first.** A route, a message, a button, a source of ideas, a plugin or an engine never needs the others to change.
- **`server/server.js` only puts the pieces together.** A route goes in `server/routes/`, a message in `server/messages.js`, and what they do in the module of its subject.
- **A client asks the office; it never reaches into it.** The browser, the terminal and the agents' integrations use its API.
- **What an add-on needs is a port of its contract,** never an exception with its name in the core.
- **After adding or changing a route,** `node scripts/routes.mjs --write` updates the table in [docs/api.md](docs/api.md), in both languages.

`test/structure.test.js` checks all of it, and says what to do when it fails.

## The most common changes

| I want… | Where |
|---|---|
| Another character to handle a tool or a file | [`server/roles.js`](server/roles.js) and `TEXT_RULES` in [`integrations/common/devteam.mjs`](integrations/common/devteam.mjs) |
| To connect another agent | [docs/connect-a-harness.md](docs/connect-a-harness.md): adapter, integration, `setup` |
| A new event | [`server/office.js`](server/office.js) (`#enrich`), the simulation ([`public/sim.js`](public/sim.js)) and [docs/api.md](docs/api.md) |
| Something new in the office (furniture, a reaction) | [`public/sim.js`](public/sim.js) for the logic and [`engines/canvas/client/index.js`](engines/canvas/client/index.js) to draw it in both views (the top-down one uses [`iso.js`](engines/canvas/client/iso.js)). The terminal is in [`tui/view.js`](tui/view.js) |
| Something the office answers | A file in [`server/routes/`](server/routes/index.js) and a line in `FEATURES`; then `node scripts/routes.mjs --write` |
| A button, or a screen of the game | `ACTIONS` in [`public/interface.js`](public/interface.js) and its texts; a dialog, with [`public/dom.js`](public/dom.js). Its words are for someone who does not program ([conventions](docs/conventions.md#words-anyone-understands)) |
| A task the office recommends | A source in [`server/ideas/`](server/ideas/index.js), or a line of `CHECKS` in [`checkup.js`](server/ideas/checkup.js) |
| A table or a column | A step at the end of `MIGRATIONS` in [`server/migrations.js`](server/migrations.js) |
| A setting | [`server/store.js`](server/store.js), [`public/settings-ui.js`](public/settings-ui.js) (a new section: its id in [`public/settings-sections.js`](public/settings-sections.js) and its `settings.nav`, `settings.desc` and `settings.words` in both locales), [`tui/settings.js`](tui/settings.js), `dev-team-office config` and [docs/settings.md](docs/settings.md) |
| A new guide | `docs/<name>.md` and `docs/<name>.es.md`, listed in [docs/README.md](docs/README.md) and its Spanish version |
| An MCP tool | [`server/mcp.js`](server/mcp.js) and [docs/mcp.md](docs/mcp.md) |
| A new team pack | `teams/<pack>/` (a `team.json` and one agent per role, in Pi's format); [`server/team.js`](server/team.js) translates it to each harness |

## Releasing

1. Update [`CHANGELOG.md`](CHANGELOG.md) with the new version.
2. Bump the version in `package.json` (and `npm install --package-lock-only`), `server/server.js` and `.claude-plugin/plugin.json`; `test/release.test.js` checks they match.
3. Merge it into `main`. Nothing else: once CI is green there, it tags the version (`v<version>`) and publishes its GitHub release with its CHANGELOG section (the `release` job in `.github/workflows/test.yml`).

Users get it with `dev-team-office update`, with no extra steps: the installer takes the highest version tag, or `main` if `main` already carries a newer version (a release whose tag is not there yet).

## Reporting a problem

Open an issue with:

- what you did and what you expected;
- what happened, with the output of `dev-team-office doctor`;
- your Node and agent versions.

If it is a game bug, a screenshot and which view you were in help. Security issues go through [SECURITY.md](SECURITY.md), not public issues.
