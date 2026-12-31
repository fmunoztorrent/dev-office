# How it is built

**English** · [Español](internals.es.md)

A map of the code for contributors: the pieces, how an event travels through them, and where each thing lives. The rules for working on it are in [CONTRIBUTING](../CONTRIBUTING.md) and [the conventions](conventions.md); the agents working on this repository have theirs in [AGENTS.md](../AGENTS.md).

## The pieces

```mermaid
flowchart LR
  subgraph agents["Your agents"]
    cc["Claude Code · Codex<br/>hooks"]
    oc["OpenCode<br/>plugin"]
    pi["Pi<br/>extension"]
    any["any agent<br/>MCP over stdio"]
  end
  subgraph office["dev-team-office: one Node process"]
    api["HTTP + WebSocket API<br/>server/server.js"]
    state["Offices, sessions, tasks<br/>office.js · company.js · tasks.js"]
    db[("SQLite<br/>store.js")]
  end
  subgraph clients["What you see"]
    web["The game in the browser<br/>public/"]
    tui["The terminal: log, game, monitor<br/>tui/"]
  end
  cc -- events --> api
  oc -- events --> api
  pi -- events --> api
  any -- tools --> api
  api <--> state
  state <--> db
  api -- WebSocket --> web
  api -- WebSocket --> tui
  api -- "briefs, pipelines" --> oc
  api -- "briefs, pipelines" --> pi
```

1. **An agent does something** (a tool call, a subagent, the end of a turn). Its integration (`integrations/`) sends the event to the office through the Unix socket or over HTTP, with a time limit and never an error back to the agent.
2. **The server makes sense of it:** `server/adapters.js` turns each agent's payload into one generic event; `server/company.js` decides which department it belongs to, `server/roles.js` which character does it and `server/humanize.js` how to say it in words; `server/office.js` updates that office's state.
3. **Every client gets it** over WebSocket. The browser and the terminal share the simulation (`public/sim.js`), which turns events into characters walking, typing and talking. What is drawn each frame is a plain **scene** (`public/scene.js`) that any renderer can draw ([rendering.md](rendering.md)).
4. **Work goes the other way:** a brief, a directive or a loop step becomes a task (`server/tasks.js`) that reaches an open session (over WebSocket for Pi and OpenCode, through its hooks for Claude Code: `server/reach.js`) or a new one (a herdr pane, or the agent's CLI in the background).

Everything is kept in one SQLite file (`node:sqlite`), and there are **no runtime dependencies**: the WebSocket server is the office's own and the client is Node's global `WebSocket`.

## The layers

Each folder may use only what this table says, so a part can change, or be taken out, without dragging the others along:

| Layer | What it is | What it may use |
|---|---|---|
| `server/` | The office: its state, its rules and its API | `public/` (what the office and the browser share: the texts, the cast, the contracts), `integrations/common`, the two SDKs |
| `server/domain/` | Rules with no machine: the organizations and the guests. What they need reaches them (a repository, the cards, whoever carries the requests), so where things are kept or how people come in changes without touching them | Only its own, the contracts and the texts |
| `public/` | The game in the browser | Only its own, and the base engine (`engines/canvas`), which is the fallback of all the others |
| `tui/` | The terminal: one more client. What it knows of the office reaches it through its feeds | `public/`, `server/lifecycle.js` |
| `bin/`, `scripts/` | The commands, and the project's tools | The office, the terminal and the SDKs |
| `integrations/` | What runs next to an agent | Nothing: it has to work with the office off |
| `plugin-sdk/`, `character-sdk/` | The contracts of what others write | Nothing |
| `engines/<id>`, `themes/<id>`, `plugins/<id>` | The add-ons | Nothing outside their own folder: what they need is lent to them (`host.kit`, `host.ui`, `ctx`) |

Four habits keep it that way:

- **Whoever needs something says it, and somebody lends it.** A feature's routes, the WebSocket messages and a source of ideas are functions that name what they use (`export function loopRoutes(route, { loops, store, askModel })`). Only `server/server.js` knows every piece: it makes them and lends them. If one is missing, the error says which feature needs what.
- **The core never names an add-on.** No `if (engine === …)` and no plugin's id: if one of them needs something, it becomes a port of the contract, for all of them.
- **A list, instead of one more `if`.** The routes, the messages, the buttons, the engines and the sources of ideas are tables. What shows them (the docs' table, «More», another app) reads the table, so a new line is enough.
- **What a client asks for has to exist.** Every `/v1/…` address written in the code is checked against the route table.

`test/structure.test.js` reads every `import` and fails if a layer uses what it should not, if two modules go around in a circle, if nobody uses a module, if an address does not exist, if the route table of [api.md](api.md) is out of date, or if a module is missing from the [code map](#code-map).

## Growing it

What to write for each thing, where it plugs in, and nothing else to touch:

| To add… | Write | Plug it in |
|---|---|---|
| Something the office answers (a feature) | `server/routes/<feature>.js`: its routes, with what it needs by name | A line in `FEATURES` (`server/routes/index.js`), and lend it what is new in `server/server.js`. Then `node scripts/routes.mjs --write` puts it in the docs' table |
| Something a client can say over the WebSocket | An entry of `officeMessages` (`server/messages.js`) | It is in by itself (the same `routes.mjs`, for the docs) |
| Tasks to recommend | `server/ideas/<source>.js`: a function that gives ideas, without a model and without changing anything | `.use('<id>', …)` of the ideas' desk, in `server/server.js`. A plugin has its `ideas` hook |
| A button | A line of `ACTIONS` (`public/interface.js`) and its texts, `interface.actions.<id>` | What it does, in `actions` of `public/main.js`. «More» and the engines with an interface of their own show it by themselves |
| A dialog | `public/<name>-ui.js`, with `sheetDialog` and `h` (`public/dom.js`) | Where it opens from |
| A block in the screen of a character | `data-block="<id>"` where it is drawn ([the screen of each character](screens.md)) | `SCREENS` (`public/sdk/screen.js`) and its name in `screens.blocks`; in a plugin, `screen` in its `plugin.json` |
| A table or a column | One more step at the end of `MIGRATIONS` (`server/migrations.js`) | Its functions in `server/store.js` |
| A rule of the office with its own data | `server/domain/<name>.js`: a class that takes a repository (`all · get · save · remove`) and what it needs | `store.records('<kind>')`, with no new table, and lend it in `server/server.js` |
| Another way in for a guest | An adapter that hands each call to `guestDoor` ([the door](guests.md#the-door-for-another-way-in)) | Where those calls arrive |
| A character with a whole feature | `dev-team-office plugins new <id>` ([plugins](plugins.md#writing-your-own)) | It is turned on in ⚙ › Plugins |
| A character that watches something for you | A recipe, by talking or by hand ([characters](characters.md)) | It is hired in the office |
| Something you open that is not someone | An app's recipe, by talking or in `apps/` ([apps](apps.md)) | It is turned on in 📱 Apps |
| Another way to draw the office, or its people | `dev-team-office engines new` · `themes new` ([engines](engines.md)) | It is turned on in ⚙ › Plugins |
| Another kind of data source | A driver, `{ kind, fields, check, read }` ([sources](sources.md)) | `DRIVERS` (`server/sources.js`), or a plugin's `sources` hook |
| Another agent | An adapter and an integration ([connect a harness](connect-a-harness.md)) | `server/adapters.js`, `integrations/` and `bin/setup.js` |

If what you want is in none of these rows, it probably needs a new port. Write it first in the contract (its types, its check, its document) and use it afterwards. [Contracts](contracts.md) has the steps.

## Code first, tokens last

The office decides with code whatever code can decide, and leaves a model only the wording, never the facts. That keeps it cheap, fast and the same every time:

| What | How, without a model |
|---|---|
| Which character does each tool, file or command | Rules (`server/roles.js`), and the repository's kind (`detectKind`, from its folder) |
| What each one is doing, in words | `server/humanize.js` (“Running the tests”, never the command) |
| How repositories relate | `server/explore.js` reads their folders: ports and URLs, env vars, packages, `docker-compose`, queues — with the file and line that says so |
| What a technology is for in a repository | `explainInfra`: its library, where it is configured, and what for (sessions, a queue, rate limiting…) |
| Who an order reaches | The impact map (`server/components.js`): what it names, what uses that, what is not on the map |
| Which repository you are talking about, and where an order to the manager goes | `server/people.js`: names and projects in the text |
| What someone did lately | `server/narrator.js` turns the log into facts; a fast model (optional) only writes the sentence |
| The retro's learnings | `server/retro.js` picks them from what the task said |
| The daily | `server/standup.js`, from the real log |

A model is asked only where judgment helps (an order's impact in `server/intelligence.js`, the manager's review, a side question, the narrator's sentence), it is always optional, and what it says is checked against the same facts.

## Code map

```
The command line and the installation
  bin/dev-team-office.js   the executable: open (the log + the game; inside herdr, the monitor), monitor, game, serve, start,
                           stop, restart, watch, status, join, follow, pane, demo, send, task(s), prompt, agents, offices,
                           character, config, settings, architecture, daily, btw, e2e, team, mcp, setup, doctor, update, uninstall
  bin/setup.js             connects each agent (hooks, MCP, skills, launcher), doctor and uninstall
  bin/install.js           copies each integration's files
  bin/skills.js            the office's own skills, installed in each agent's folder with a version mark
  server/team.js           the team packs: their skills (what `join` gives), or their subagents in each harness's format
  install.sh               the one-line installer (curl … | sh)
  scripts/check-sealed.mjs  measures, with the Claude Code installed, that nothing of yours reaches whoever works for others
  scripts/                 the project's tools: a demo and a sample event (demo.js, send.js), the zone table (gen-zones.mjs), the
                           docs' route table (routes.mjs), what to read and which tests to run for some files (guide.mjs), the checks of plugins and engines (check-plugin.mjs,
                           check-renderer.mjs), a commit as whoever clones it gets it
                           (clean-check.mjs), the isolated real flow (dev-session.sh) and a new user's install
                           (install-check.mjs)

The server: one Node process
  server/index.js          `npm start`: the office without the terminal interface
  server/server.js         makes the pieces, lends each one what it needs and opens the doors (TCP and a Unix socket)
  server/router.js · http.js  the route table and what a handler returns; who may come in, and reading what a request brings
  server/once.js           the same request said twice (its `turn`) is done once: an answer that got lost can be asked for again
  server/routes/           what the office answers, a file per feature; index.js lists them (FEATURES)
  server/messages.js       what a client can say over the WebSocket, by type
  server/ws.js             a dependency-free WebSocket (RFC 6455)
  server/lifecycle.js      from the outside: is one running (which version), stop it, start it in the background
  server/store.js          the SQLite database: departments, repositories, settings (prefs), appearance, history,
                           directives, the archive, projects, loops, experts, infrastructure
  server/migrations.js     the database's shape, step by step (MIGRATIONS), and the check that nothing is missing
  server/paths.js          folders compared by their real path (/tmp is /private/tmp on macOS)
  server/settings-io.js · skill-bundle.js  your settings as a JSON file, with your skills: export and import
  server/overview.js       how each office is doing, at a glance
  server/start-agent.js    inside herdr, the agent that opens beside the office
  server/activity.js       what is used and worked on, counted by day (`dev-team-office activity`)
  server/demo.js           the sample sessions (`dev-team-office demo`)

Events in: from an agent to a character
  server/adapters.js       each agent's payload → one generic event
  server/envelope.js       what a person said inside a prompt that a program wrapped
  server/company.js        the departments, and which one each event goes to (by office, session, pane or folder)
  server/office.js         one office's state: sessions, todos, subagents (subId), turns, the whiteboard, the log
  server/roles.js          which character does each tool, file or command
  server/humanize.js       what they do, said in words, and the badge over their head
  server/experts.js        the subject matter experts: which skill an agent's tool uses
  server/cast.js           who is who: what each character does, when they show up and what they can be asked
  server/domain/orgs.js    the organizations: who is in them and who reports to whom
  server/domain/layers.js  a character made over another one: only what you changed, over what it brings
  server/capabilities.js · space.js  what your agents can already do (connections and skills, by name), and all you made, in one list
  server/domain/layouts.js how you want the screen of each character: order, folded, hidden, and going back
  server/screen-maker.js   the blocks each character's screen has, and a layout proposed from your words
  server/domain/apps.js    the apps: which there are, what you allow them and running them, step by step
  server/domain/guests.js  the people from outside: whom they may ask for what, their limits and your yes
  server/sealed.js         behind closed doors: how what somebody else asks for is done, with nothing of yours at hand
  server/sealed-probe.js   measures, with secrets of lies, that the Claude Code installed really works behind closed doors
  server/domain/worklog.js what you worked on in your organizations' projects, the last days
  server/domain/outside.js who is told what: the fixed list of what may go out to whoever comes in from outside
  server/domain/peers.js   the other offices you go in to: whom they lend you and each request, there and back
  server/links.js · orders.js · peer-line.js  puts together who comes in and where you go in; an order to the manager followed from outside; the way to another office
  server/domain/repository.js  where the domain keeps its things: the port, one in memory and its exam
  server/guest-door.js     a guest's door: a call goes in, an answer comes out, whichever way it came
  server/compact.js        auto-compaction: past your limit, the agent is asked to compact (its way)
  server/services.js       the services an agent leaves running (a dev server, a watcher): alive or not, and their logs
  server/prompts.js        what an agent asks you on its screen (inside herdr), and the keys that answer it
  server/permissions.js · questions.js  what Claude Code asks you without herdr; the question a background task ends with
  server/e2e.js            the e2e tests, watched: the Playwright reporter's events, each test's trace as frames
  server/zip.js            a small ZIP reader (a Playwright trace)
  server/weather.js · weathers.js  the weather outside (Open-Meteo), for the glass wall; one per city, shared
  server/antenna.js        the relay on the internet: remote sessions' events come in, requests wait for your answer

Work out: from you to an agent
  server/ideas/            what to do next, recommended for whoever is free: the desk (index.js) and its sources
                           (unfinished.js, checkup.js, everyday.js, found.js)
  server/tasks.js          the briefs: queue, delivery to an open session, or a new one (herdr pane, or the CLI)
  server/reach.js · health.js  the Claude Code sessions that are open and how work gets to them; whether an agent can work at all
  server/launchers.js      the agents and models this machine can run, and an instruction to one of them
  server/triage.js · people.js  is it a question or work; which repository or department a text is for
  server/registry.js       the agents (registered + open sessions), what their harness brings, where a prompt goes
  server/pipeline.js       pipelines: the relay between the whiteboard and the session that runs them
  server/clarify.js        the manager's review of a brief before it becomes work, and your answers
  server/guides.js         the company's standards and each department's and repository's instructions, over every brief
  server/asks.js           btw: side questions to the agent on duty
  server/directives.js     the map room's orders: one order for several departments, its impact first, its parts in order
  server/loops.js          a project's loop: steps with success criteria, sent one after the other
  server/standup.js        the daily: each character's report from the real log, and its minutes
  server/narrator.js · retro.js  what someone did, in one sentence; the last task's learnings
  server/herdr.js          herdr: the agents and their activities in panes, through its CLI
  server/subpanes.js       herdr: one pane per subagent (`dev-team-office follow`)
  server/mcp.js            the MCP server (stdio): the tools agents call, and the `join` prompt
  server/mine.js           yours: private skills in your personal folders, and your own tools (`my_<name>`)

The company's map
  server/components.js     departments → repositories → components, and an order's impact on them
  server/systems.js        the projects: their artifacts, what each one uses and the order a change goes in
  server/resources.js      the infrastructure: what each repository's files say it uses, and what an order names
  server/explore.js · internals.js  what the folders say without a model: how repositories relate; one repository's modules
  server/architecture.js   everything as one graph, its review, and its outline for an agent or the CLI
  server/intelligence.js   the model the office leans on (one of your agents, the Claude API, OpenAI-compatible, Ollama)

The archive
  server/archive.js        notes, decisions, documents, skills and connectors; installing skills and connectors in a project
  server/rag.js            the archive as a RAG: search by words (FTS5) and by meaning, the glossary and the gaps
  server/chunks.js         a document cut into passages
  server/ingest.js         a document's readable text (Markdown, HTML…; PDF and Word with pdftotext or pandoc, when the machine has them)
  server/archive-items.js  the archive's standard way in: one item shape for everything it keeps
  server/prompt-ledger.js · conclusions.js  each prompt and its result; one conclusion per finished task
  server/curation.js       the knowledge loop: what is worth keeping of the finished work, proposed for your yes

The people who bring something, and their data
  server/plugins.js · works.js  the persona plugins, and their work passing from one to the next
  server/connections.js    the MCP connections an agent already has (only their names)
  server/departments.js    the departments that are not software: research and marketing
  server/kernel.js · casting.js  what runs the characters made of data, and making one by talking
  server/advice.js                whoever advises you before a prompt goes to an agent
  server/app-maker.js      making an app by talking, the ones that come with the office (apps/) and the model that writes for one
  server/workshop.js · preflight.js  a character with code, from the plan until it is turned on, and what the computer lacks
  server/plugin-files.js       what a plugin is made of on disk: whether it changed, and what somebody changed in a skill
  server/domain/own.js         what is yours of a character you installed: its layers, how they are put together and undone
  server/keys.js           the plugins' keys, in the system's keychain
  server/hands.js           the agent that does the work of one of them when you ask
  server/newcomer.js        somebody new, because you asked a character for one: hired as their work is delivered
  server/bodies.js         the 3D bodies someone brings for their characters
  server/sources.js        the data sources (the network switch): databases, APIs, commands, MCP servers, files

The browser (public/)
  public/main.js           the page: the connection, the HUD, the dialogs and the keys
  public/dom.js · net.js · pages.js · picture.js  making elements and dialogs; a network error in words; a dialog in pages on a
                           phone; a picture over the office
  public/style.css · guide.css  the look; and the one of what helps you find your way (the dock, «More», the ideas, the tour)
  public/sim.js            the simulation (characters, routes, reactions, office life); shared with the terminal
  public/scene.js          what is on screen each frame, as plain data: the layer between the game and its renderers
  public/sdk/              the renderer SDK: the interfaces with any graphics engine (index.js, index.d.ts) and its
                           conformance kit; kit.js, what the game lends to an add-on (ways.js, walking; pace.js, how sharp to draw); manifest.js, the check of its manifest
  public/game.js · pan.js · tour.js  the game's host: the simulation, the loop, the pointer and the engine that draws; moving over the
                           office on a phone; following an order to the office that took it
  public/first.js               the first thing that runs: the letters, and if the game does not come, trying again and saying so
  public/starting.js            the screen, covered until the engine that is on has drawn
  public/addons.js · themes.js  loads the engine and the theme that are on (or the base ones), and the themes there are
  public/dialogs.js        what the game opens, described for an engine (host.ui.dialogs): what it is, its parts and its forms
  public/interface.js · frame.js  the base interface as data: which parts an engine may replace (OVERRIDES) and every button (ACTIONS);
                           and where what opens goes when an engine has a place for it
  public/more-ui.js · ideas-ui.js · connect-ui.js  everything that is not in sight, explained; the recommended tasks; connecting
                           the agents of this computer
  public/welcome.js · coach.js  the first-time tour, and the cards that point at each thing
  public/pixel-icons.js    the interface's icons, in pixel art
  public/sprite.js · bodies-ui.js  a character's portrait (sheet and settings), and choosing their 3D body
  public/status.js · goal.js · story.js  someone's state, what they are after and what went on, said as a person would
  public/why.js            what their work is for: its epic or what you asked for, in 32 letters
  public/cast.js           the characters, lent to an engine (host.cast): what each one can do, asking them and how it goes
  public/sheet.js · answers.js  what someone's card offers, and what the office answers by itself
  public/sky.js · clock.js · zones.js  what is seen through the glass, the office's time, each zone's country and city
  public/maproom.js · floors-ui.js  the map room: its tabs, and its dialogs (orders, directives, the archive)
  public/who.js            who runs it: the installed agents and their models, as a pair of selectors (brief and prompt)
  public/prompt-ui.js · ask-ui.js · ask.js  the direct prompt, and the thread where a question is answered
  public/targets.js · board-ui.js  who a brief can go to, and the whiteboard's post-its
  public/flow.js · purpose.js  how much process a piece of work gets; what no directive can turn off
  public/impact.js · impact-ui.js  an order's impact as pictures (tree and graph) and the questions about what is not on the map
  public/architecture.js · architecture-ui.js  the architecture as a picture (each level, its layout) and ⚙ › Map
  public/settings-ui.js · settings-sections.js  ⚙ Settings: an area of its own (#settings/<section>) and its sections
  public/loops-ui.js · e2e-ui.js · services-ui.js · prompts-ui.js  the loops, the e2e screen, the services and the agents' questions
  public/pulse-ui.js · models-hud.js  the card of what everyone is on, and the models running now
  public/curation-ui.js    the knowledge loop's proposals
  public/request-ui.js     what you asked a character, while it goes on: the same card for all of them
  public/plugins.js · works-ui.js · phone-ui.js · skill-ui.js  the plugins' browser part, their works, calling an expert, a skill's text
  public/contacts-ui.js              everyone as the chats of a phone: who there is comes from main.js
  public/conversation.js             what you and someone have said: one conversation, wherever you talk to them
  public/voice.js                    talking aloud: your voice as text, and theirs
  public/carried.js                  what you choose goes with you, from one screen to the next
  public/where.js                    from another place: what is done on the office's computer, and where
  public/face-ui.js                  face to face: standing in front of someone, what they say now and how they receive you
  public/drafts-ui.js · keys-ui.js  a character with code while it is made, and what to fill in on the computer
  public/crew-ui.js · sources-ui.js  the characters that work for you, and the network switch
  public/apps-ui.js        the apps: their questions, their button, how they go and the result in its format
  public/talks.js          making something by talking does not get lost: it is asked again until the office answers, and what is not finished is kept
  public/orgs-ui.js · guests-ui.js  the organizations, and whom you invite
  public/peers-ui.js       your other offices: connecting one, what they are on and whom you can ask
  public/space-ui.js       your space: what you made or changed, and where it is kept
  public/screen-ui.js      puts each character's blocks as you want them, and the dialog to arrange them
  public/guest/guest.js    the page of someone you invited, apart from the game
  public/tool-kit.js · tool-picker.js  the tool of a plugin: checking it, telling its agent, choosing it
  public/activity.js       what you use of the office, for its activity log
  public/character.js · models.js · compact.js  a character as JSON, the model profiles, the compaction limit
  public/markdown.js       a small, safe Markdown renderer (the archive)
  public/i18n.js · locales/  the languages, and every text of the interface (en.js, es.js)

The graphic add-ons (engines/, themes/; server/addons.js, server/addon-kit.js, server/marketplaces.js)
  engines/canvas/          the base engine: the office in pixel art, front and isometric views (index.js, iso.js)
  themes/anime/            the anime cast (theme.json) and its drawing, with vector strokes

The terminal (tui/)
  tui/app.js · view.js · screen.js  the terminal game: its loop and keys, the scene drawn in half blocks, the framebuffer
  tui/feeds.js             where it gets its events: the server in the same process, or another office (`watch`)
  tui/console.js           the log of the terminal where the office starts
  tui/monitor.js           the activity monitor (inside herdr)
  tui/follow.js            a subagent's pane inside herdr
  tui/settings.js          ⚙ Settings in the terminal (the everyday ones)

What runs next to the agent
  integrations/common/     the agent-side library: project, subagents, pipelines, gates, the e2e reporter's path
  integrations/claude-code/  Claude Code's hook (and the plugin's hooks)
  integrations/codex/      Codex's hook
  integrations/opencode/   OpenCode's plugin
  integrations/pi/         Pi's extension (also its subagents)
  integrations/playwright/ the office's Playwright reporter
  skills/                  the office's skills (any harness): working with the office, declaring roles, staying focused
  .claude-plugin/          the Claude Code plugin and its marketplace
  teams/                   installable team packs (a skill per role, and the same as subagents)
  examples/tienda/         a sample project with a team, pipelines and agents

docs/                      the guides (index in docs/README.md), each in English and Spanish
test/                      node --test, with fakes for the agents and herdr (test/fixtures)
```

To change who does what, edit the rules in [`server/roles.js`](../server/roles.js).
