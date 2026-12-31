# Integration API

**English** · [Español](api.es.md)

Any process (an agent's hooks, plugins, scripts, another app) can send events to the office and read its state.

| Transport | Address | What for |
|---|---|---|
| HTTP/JSON | `http://127.0.0.1:4317/v1/…` | Send events from any language or from `curl` |
| WebSocket | `ws://127.0.0.1:4317/v1/ws` | Receive the live state and send events or commands over the same channel |
| Unix socket | `~/.dev-team-office/office.sock` | The same HTTP and WebSocket API, without a TCP port and accessible only to your user |

The port is changed with `--port` or `$DEV_TEAM_OFFICE_PORT`; the socket, with `--socket` or `$DEV_TEAM_OFFICE_SOCKET`.

## Why HTTP + WebSocket and not gRPC

- **The event producers are shell hooks and JS plugins.** A Claude Code hook is a command: with HTTP a `curl` is enough, while gRPC needs a client generated from a `.proto` or a separate tool like `grpcurl`.
- **The streaming needed is one-way and small:** the server pushes events to the viewers. WebSocket covers it, works in the browser (the web view uses it) and exists in every language.
- **It is local.** There is no service-to-service network that would justify HTTP/2, protobuf or generated contracts. The JSON schema below is the contract, versioned with the `/v1` prefix.
- **The Unix socket is the idiomatic local IPC on macOS:** file permissions (`0600`), no port clashes, and `curl --unix-socket` supports it.

## Endpoints

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/health` | | `{ ok, name, version, pid, uptime, url, socket, lang, herdr, mode, root, unconnected }` (`mode`: `terminal` or `background`; `root`: the install folder; `unconnected`: the agents installed here that are not connected, `[{ id, label, fix }]`) |
| `GET` | `/v1/state?office=<id>` | | An office's state (by default, the one being watched): `{ sessions, roles, log, tasks, pipelines, targets, appearance, weather, office, offices, prefs, herdr, asks }` |
| `POST` | `/v1/events/<source>` | An event or an array of events | `{ ok, accepted, ids }` |
| `POST` | `/v1/events?source=<source>` | Same as above | Same |
| `POST` | `/v1/messages` | A WebSocket protocol message (`chat`, `poke`, `command`, `event`) | `{ ok, … }` |
| `POST` | `/v1/commands` | `{ action: "demo" \| "demo-pi" \| "stop-demo" \| "reset", speed?, office? }` | `{ ok }` |
| `GET` | `/v1/ws` | Upgrade to WebSocket | See below |

`<source>` says how to read the body:

- **`claude-code`:** the native JSON Claude Code hooks receive on stdin. It can be sent as is.
- **`codex`:** the native JSON of Codex hooks (the same fields as Claude Code); its tools are translated (`shell` → `Bash`, `apply_patch` → `Edit`, `update_plan` → the whiteboard).
- **Any other name** (`pi`, `opencode`, `my-agent`…): the generic format, and the name shows as the source in the log.

The old paths (`POST /event/<source>`, `GET /api/state`, `/ws`) still work.

An event can say which **office** it goes to (`office`, or `devteam_office` in a Claude Code hook's JSON) and which **herdr pane** it runs in (`pane` or `herdr_pane`). Otherwise it goes to its session's office, to the office of the registered agent whose path contains its `cwd`, or to the main one. An event **without a session** but with a `cwd` (the skill or the MCP of an agent that does not know its id) lands in that folder's most recent session.

## btw: side questions

| Method | Path | Body | Response |
|---|---|---|---|
| `POST` | `/v1/ask` | `{ text, office?, from?, role?, session?, wait? }` (`role`: the character asked, answered from the project and task it is working on; `session`: the one that answers) | `202 { ok, ask }` right away; with `wait: true`, `200 { ok, ask }` when the answer arrives |
| `GET` | `/v1/asks?office=<id>&limit=20` | | `{ ok, asks }`: the latest ones, with `{ id, office, agent, question, answer, status, error, from, forked, role, createdAt }` |
| `POST` | `/v1/asks/<id>/react` | `{ mark: "up" \| "down" \| null, why? }` | `{ ok, ask }`: what you think of an answer, as in a request |

The question is answered by the office's agent on duty (the most recent session, forked and read-only; or the office's registered agent). `status`: `asking` → `answered` | `failed`. In the office they arrive as `btw` events with `phase` `ask`, `answer` or `failed`, and to that office's viewers as `{ type: "ask", ask }`.

A `role` that is asked about what it is doing (anyone but the `manager`) and is not working on anything right now, without a `session`: `400 { ok: false, code: "idle", error }`, where `error` says who to go to instead. No agent runs and nothing is logged.

## Projects and areas (the company)

A project is an **office** in the API (`/v1/offices`): a floor of the building with its people, its instructions and autonomy, in an **area**.

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/areas` | | `{ ok, areas: [{ id, name, instructions, custom, projects: [office ids] }] }` (`general` first: always there) |
| `POST` | `/v1/areas` | `{ name, instructions? }` | `201 { ok, area }` (`400` if one has that name) |
| `PUT` · `DELETE` | `/v1/areas/<id>` | `{ name?, instructions? }` · | `{ ok, area }` · `{ ok }`: its projects go to `general`, which cannot be deleted |
| `GET` · `POST` | `/v1/offices/<id>/retro` | `POST { learnings, task? }` (one per line) | The retro (the meeting table's rug): `GET` answers `{ ok, task: { id, text, status, agent }, suggestions }` (the learnings the office suggests from what the project's last task said, without a model); `POST` saves the ones you keep to the archive (a note tagged `retro`), `{ ok, saved, entry? }`, and the team gathers at the table (`{ kind: "retro", lines }`). With none, nothing is saved |
| `GET` | `/v1/offices/<id>/narrate?role=<role>&sub=<subagent>&name=&title=` | | What that character did lately in one sentence (the narrator): `{ ok, text, source: model \| rules \| none }`. With `prefs.narrator` on, a fast model writes it from the facts of the log (cached by what it saw); otherwise, by rules. When a turn ends, with the model on, up to three who worked in it say it over them (`{ kind: "narrate", role, text }`) |


| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/offices` | | `{ ok, offices, view }`: each with `{ id, name, custom, area, kind, timezone, ownTimezone, location, instructions, autonomy, place, country, city, agents, sessions }`; `view`, the one being watched |
| `POST` | `/v1/offices` | `{ name, area?, kind?, harness?, path?, timezone?, location?, instructions?, autonomy? }` (`autonomy`: `guided` \| `balanced` \| `autonomous`; empty or `null`: the company's. `kind`: `dev` (the default) \| `research` \| `marketing`; the last two come with their kit: their agent (`harness`, `claude-code` by default) registered in `path` or in `departments/<id>/` next to the database, their instructions, skills, connectors and experts) | `201 { ok, office, setup? }` (`setup`: `{ ok, agent, installed: [{ name, kind, ok, action \| reason }], experts }`); the map room takes note of it (`{ type: "floor", event: { floor: "exec", kind: "department" } }`) |
| `GET` | `/v1/offices/<id>` | | `{ ok, office }` |
| `PUT` | `/v1/offices/<id>` | `{ name?, area?, kind?, timezone?, location?, instructions?, autonomy? }` (`null`: the company's / the zone's; `""` removes the instructions) | `{ ok, office, setup? }` (another `kind`: its kit, without stepping on what is there) |
| `DELETE` | `/v1/offices/<id>` | | `{ ok }`; its agents move to the main one (`main`, which cannot be deleted) |
| `POST` | `/v1/offices/<id>/standup` | | The daily standup now, to be told the latest: what happened **since the office's previous daily** (the first one, the last 24 hours; never more than a week). `{ ok, office, name, date, since, from, lines: [{ role, text }], people: { role: "Diego (Backend)" }, waiting, open, empty, entry, text }`: `from` is since when in words (`"desde las 14:05"`; `null` the first time), each line tells what that character did and what they are on now (`Ahora: …`), and `text` is the whole of it in Markdown. The office's log gets a `standup` event (`{ kind: "standup", role: "manager", text, lines, waiting, open }`, the game gathers the team at the table) and, if something happened, its minutes go to the archive (`entry`: kind `minute`, tag `daily`). It also happens by itself once a day, from 9:30 in the office's time zone. Over WebSocket: `{ type: "standup", all? }` |
| `POST` | `/v1/standup` | | The company's daily: every department's at once, `{ ok, reports: [ … as above ], text }` |

Each office is a **project**. Its area's `instructions`, its own (how to work there) and each project folder's go on top of every brief, pipeline, directive and question to its projects, under the 📁 scope line, as `📋 …` lines with the text in `│ …` lines (the office takes that header out of the whiteboard's title):

| Method | Path | Body | Response |
|---|---|---|---|
| `PUT` | `/v1/projects/instructions` | `{ path, instructions }` (an existing absolute folder; `""` removes them) | `{ ok, path, instructions }`. Also `instructions` in `POST`/`PUT /v1/agents` (they belong to the folder: every agent in it shares them) |

`timezone` is an IANA zone (`Europe/Madrid`); it gives the office's time and country. `location` is its own city: a name (`Valparaíso`), coordinates (`-33.45,-70.65`) or both, as the city picker saves it (`Concepción, Región del Biobío (-36.8270, -73.0498)`). `place` is the city it uses, `{ name, lat, lon }`: its own, the company's (`prefs.city`) if it inherits the time zone, or the time zone's. Changes are broadcast as `{ type: "offices", offices }`.

| Method | Path | Answers |
|---|---|---|
| `GET` | `/v1/places?q=<text>&timezone=<zone>` (or `&office=<id>`) | `{ ok, country, places, offline? }`: the cities of that zone's country starting with `q` (Open-Meteo's geocoder), each with `{ name, region, country, lat, lon, label, location }`; `location` is what to save. With `DEV_TEAM_OFFICE_WEATHER=off` or without a connection, `offline: true` and no places |

## The shared floors: directives and the archive

The map room's orders, directives and archive serve every office (they do not depend on the office being watched).

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/directives?limit=` | | `{ ok, directives, overview }`: each directive `{ id, title, text, status, source, done, total, parts: [{ target, name, harness, office, kind: task \| run, ref, status, detail }], createdAt, updatedAt }`; `overview`, each office `{ id, name, agents, working, waiting, tasks, title, lastAt, errors, context, waitMin, health }`: `errors` in the last hour (a red test in TDD is no error), `context` the share its agents have left (the lowest, 0–1; `null` if none reports it), `waitMin` how long it has been waiting for you, `autonomy` (its level or `company`), `flow` its last 7 days `{ briefs, done, failed, leadMin }` (the median minutes from sent to done), `health` `ok` \| `warn` (waiting, 3+ errors or under 25 % context) \| `bad` (waiting 15+ min, 10+ errors or under 10 % context) |
| `GET` | `/v1/map` | | The company's map: `{ ok, departments: [{ id, name, projects: [{ id, name, path, harness, components: [{ name, path, declared, id?, description? }] }] }] }`. A project's components are detected from its folder (its workspaces in `package.json` or `pnpm-workspace.yaml`; otherwise `apps/*`, `packages/*`, `services/*`, `libs/*`…) plus the ones declared |
| `POST` · `DELETE` | `/v1/components` · `/v1/components/<id>` | `{ project: agent id \| path, name, path?, description? }` | Declares a component of a project (`path`: its folder inside it; the same name updates it) · removes a declared one |
| `POST` | `/v1/orders` | `{ text }` | The CEO's order (the map room's 🏛 Orders tab): only words; the planning routes it by its impact (and the model's analysis in ⚙ › Models, if there is one). `201 { ok, directive, ignored: [what is not on the map], insight }`; `422 { noArea }` when it touches nothing (nothing is sent) |
| `POST` | `/v1/directives/plan` | `{ text, offices?, targets?, systems?, think? }` | The impact before it goes: `{ ok, map: { departments: [{ id, name, impacted, why, projects: [{ id, name, kind, infra, impacted, why: named \| chosen \| part \| department \| resource \| model \| …, how?, level?, components: [{ name, path, impacted }] }] }], systems, resources: [{ key, name, kind, tech, location, state, source, techOnly?, impacted: named \| model \| null, projects: [{ id, name, how }] }], unknown: [{ phrase, name, key, kind: component \| queue \| topic \| …, question, source? }], links?, insight?, targets, matched }, text }`. By the order's words: the departments, projects, components and infrastructure it names, plus the ones chosen; `unknown` is what it seems to name that is not on the map ("el servicio de notificaciones", `billing-api`, "the refunds queue"). With `think: true` it also asks the model chosen in ⚙ › Models (it waits for it): `insight: { ok, model, ms, error? }`, and on the map each project's `how` and `level`, the projects it added (`why: "model"`), its questions (`source: "model"`) and `links` between projects and resources; that analysis is kept 30 min, and the directive of the same text goes with it. The executive floor shows it (`kind: "impact"`, or `"think"`) |
| `POST` | `/v1/directives` | `{ text, title?, offices?: [id \| name \| "all"], targets?: [agent id \| path], answers?, exact?, ask?, from? }` | `201 { ok, directive, created }`: it goes to the projects its impact finds (with `exact`, only to the `targets` and the ones an answer named). If the order names something not on the map without an answer, `409 { ok: false, needsAnswers, map, text, error }` (`ask: false` skips it). `answers: [{ key \| name, action, project?, path?, where?, harness?, office?, kind?, how?, department? }]`. A component: `exists` maps it as a component of that project (and folder), `create` maps it too and its part says to create it, `repo` is a repository of its own at `where` (a folder: registered as a project with `harness` in `office`, in `registered`; a URL: noted as a `repo` resource), `newRepo` creates the folder `where` empty and registers it (its brief says to set it up), `resource` is infrastructure (`kind`, `where`, used by `project` as `how`), `department` creates the department (`created`). Infrastructure: `exists` (where it lives, and who uses it and how) or `create` (`project` creates it: planned, owned by it). Every answer is checked before any is applied. Each part carries `components`, `fresh` (the new ones) and `resources` (the infrastructure it touches), and its brief says them, with what it must create and the model's analysis; a part that could not be sent shows as `failed` with why |
| `POST` | `/v1/impact/answers` | `{ text, targets?, systems?, answers, target }` | The answers for a single brief (the brief dialog's 🗺): they go on the map as for a directive, and `{ ok, lines, created, registered, others }` returns the lines its brief carries (`lines`, for `target`: an agent id or `system:<id>`) and the other projects the order also touches (`others`) |
| `GET` | `/v1/directives/<id>` | | `{ ok, directive }` |
| `POST` | `/v1/directives/<id>/cancel` | | `{ ok, directive }`: cancels what is still running |
| `GET` | `/v1/knowledge?q=&kind=&office=&limit=&from=agent` | | `{ ok, entries, counts }`: without their body (an `excerpt` instead); with `q`, the best matches. `from=agent` tells the archive (the manager says it by its glass) an agent is searching |
| `POST` | `/v1/knowledge` | `{ kind, title, body?, name?, tags?, office?, source?, config?: { command, args } \| { url }, proposals? }` (`proposals`, a paper's: `[{ target: "company" \| a department's id or name \| a project's folder, text }]`, kept as `config.proposals: [{ target: company \| office \| project, ref, text, applied }]`) | `201 { ok, entry, created }` (a skill or connector with an existing `name`: `200`, updated) |
| `GET` · `PUT` · `DELETE` | `/v1/knowledge/<id>` (`?from=agent`: counts as a read) | `PUT`: the fields to change | `{ ok, entry }` · `{ ok }` |
| `POST` | `/v1/knowledge/<id>/install` | `{ targets: [agent id] }` | `{ ok, results: [{ target, name, harness, ok, action: created \| updated \| same, reason?: exists \| manual \| invalid \| harness \| unknown, file, rel }] }` |
| `POST` | `/v1/knowledge/generate` | `{ kind: skill \| connector \| note \| doc \| paper \| article, text, target, gaps?, playlist?, sources? }` (a paper or an article without `target` goes to R&D's agent; an article's sources are a `playlist` (its transcripts in the archive) and/or `sources` (entry ids); `gaps: true`, a paper on the archive's open gaps, listed in its brief) | Like a brief: `{ ok, task \| run }` (the agent saves the result with `save_knowledge`) |
| `POST` | `/v1/knowledge/<id>/incorporate` | `{ only?: [index] }` | A paper's or an article's proposals (all, or the ones in `only`) into the instructions: the company's standards, a department's, a project's; a text already there is not added twice. `{ ok, entry, results: [{ index, target, ref, ok, action: added \| there \| full \| gone }] }`, and the floor event `{ floor: "archive", kind: "incorporated", text, n }` |
| `GET` | `/v1/knowledge/search?q=&office=&project=&k=&source=&from=agent` | | **The RAG:** `{ ok, results: [{ id: "<entry>§<n>", entryId, kind, title, heading, label, text, scope: project \| department \| company, origin, score }], terms: [{ term, definition, synonyms }], semantic }`. Lexical (FTS5) and, with an embedding provider, semantic, fused. `from=agent` records a question it does not answer as a gap |
| `POST` | `/v1/knowledge/import` | `{ url }` (a URL a plugin takes, such as a YouTube video or playlist while the YouTube researcher is on: its transcripts) or `{ name, text \| base64 }`, plus `kind?` (doc), `title?`, `office?`, `project?`, `tags?`, `validUntil?` | `201 { ok, entry }`: its readable text (Markdown, text, CSV, JSON, HTML; PDF and Word with `pdftotext`/`pandoc`), indexed. `400 { code: format \| convert \| empty \| tooBig \| url \| fetch }` |
| `GET` | `/v1/knowledge/gaps?office=` | | `{ ok, gaps: [{ id, query, office, project, source, count, firstAt, lastAt }] }`: what the agents searched and did not find |
| `POST` | `/v1/knowledge/gaps/<id>/resolve` | | `{ ok }` |
| `GET` | `/v1/archive/schema` | | `{ ok, item, kinds: [{ kind, description }], send }`: **the archive's standard item** as JSON Schema (draft 2020-12), for any program to validate against |
| `POST` | `/v1/archive/items` | `{ items: [item] }`, a list, one item, or NDJSON (`content-type: application/x-ndjson`, one item per line); up to 200. Header `x-source`: who sends it | **The archive's standard way in, for every kind.** An item is `{ kind (doc by default), title, body \| file: { name, text \| base64 } \| fetch: URL, origin?, tags?, office?, project?, source?, validUntil?, name?, command?, args?, url?, proposals?, excerpt?, imagePrompt? }`. A `fetch` URL a plugin takes (a YouTube playlist) brings its entries. **The same kind and `origin` again** (a URL or your own id, `crm:ticket/123`) updates that entry, or leaves it when nothing changed; a skill or connector is one per name. Each item answers on its own: `{ ok, created, updated, same, failed, results: [{ index, ok, action: created \| updated \| same, id, kind, title } \| { index, ok: false, error }] }` (`201` if any was created, `400` if all failed). The MCP: `add_to_archive` |
| `GET` · `POST` | `/v1/archive/index` · `/v1/archive/reindex` | | `{ chunks, embedded, model, embeddings, running, error }` · `{ ok, chunks }` |

`kind` is `note`, `decision`, `doc`, `minute` (a directive's minutes), `skill`, `connector`, `paper` (R&D's, with its proposals), `article` (R&D's, for readers outside: `config.excerpt`, `config.imagePrompt` and its key conclusions as `config.proposals`) or `prompt` (a prompt sent to an agent, saved automatically: `config.prompt`, `config.result`, `config.agent`, `config.model`, `config.session`, `config.status`, `config.mode`, `config.taskId`, `config.cwd`; its body is the prompt and result as Markdown). An entry may carry its `origin` (the URL it came from). Over WebSocket every viewer gets `{ type: "directives", directives }`, `{ type: "overview", overview }`, `{ type: "archive", archive: { counts, recent } }` and what happens in the map room, `{ type: "floor", event: { floor: exec \| archive, kind, text, … } }` (`exec`: the orders; `archive`: the archive. A new directive's, `kind: "directive"`, carries its `id` and the `ids` of the offices that took it); the client may send `{ type: "directive", text, offices?, targets? }` and `{ type: "directive_cancel", id }`.

## Data sources

The switch's cables (`server/sources.js`): `GET`/`POST /v1/sources`, `GET`/`PUT`/`DELETE /v1/sources/<id>`, `POST /v1/sources/<id>/plug` and `/unplug`, and `GET`/`POST /v1/sources/<id>/read` (its data raw). Keys only as `${VARIABLE}`. The antenna's requests: `GET /v1/antenna` and `POST /v1/antenna/requests/<key>/accept` or `/discard` ([the antenna](sources.md#the-antenna-claude-duet-and-remote-sessions)). [More](sources.md#the-api)

## Characters that work for you

The characters made of data (`server/kernel.js`). [More](characters.md)

| Route | What it does |
|---|---|
| `GET /v1/crew` | `{ ok, crew, alerts }`: who there is, with their steps in words, and what they have to tell you |
| `GET /v1/crew/sdk` | The contract, in words |
| `POST /v1/crew` | A recipe to keep, as available |
| `POST /v1/crew/cast` `{ messages: [{ who: "you" \| "model", text }], recipe?, plan?, turn? }` | One turn of the conversation: `{ ok, say, recipe, missing, about }`, or `{ ok, say, plan, way, lacks }` when it takes code (`way`: `turnOn` or `computer`, with what is missing) With `turn` (8 to 64 letters, numbers, `-` or `_`), the same body said again within half an hour gets the same answer without asking the model twice; `POST /v1/apps/make` takes it too. |
| `POST /v1/crew/try` `{ recipe \| id, inputs?, office? }` | What they would do; nothing is sent, saved or remembered |
| `POST /v1/crew/<id>/hire` `{ needs, inputs?, office? }` | `409` with the current `needs` if they are not the ones you allow |
| `POST /v1/crew/<id>/rest` · `/work` · `/run` | Pause them, back to work, or once now |
| `GET` · `DELETE /v1/crew/<id>` | One of them · let them go |
| `PUT /v1/crew/<id>/body` `{ body }` | The 3D body they wear (an id of `GET /v1/bodies`), or `null` |
| `GET /v1/drafts` | The characters with code being made: `{ drafts: [{ id, status, name, look, does, missing, keys, programs, sites, uses, error, details }] }` (`status`: `planned`, `building`, `checking`, `ready` or `failed`) |
| `POST /v1/drafts/<id>/build` · `/on` · `DELETE /v1/drafts/<id>` | Have an agent write it (or fix it) · turn it on, or `409` with what is missing (`missing`) · discard it |
| `PUT` · `DELETE /v1/keys/<plugin>/<key>` `{ value }` | Keep or remove a key that plugin asks for: `{ ok, place }`. No route gives it back |
| `POST /v1/alerts/<id>/done` · `/accept` | Seen · accept the work they propose |

Viewers get `{ type: "crew" }`, `{ type: "alerts" }` and `{ type: "crew-act", id, what, to, text }` (what they say or do on the scene).

## Plugins

The persona plugins (`server/plugins.js`): which there are, on or off, where they work, and each one's own routes. [More](plugins.md)

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/v1/plugins` | | `{ ok, plugins: [{ id, version, icon, name, description, builtin, enabled, running, error, departments, chosen, kinds, persona, client, skills, tables, state }] }` |
| `PUT` | `/v1/plugins/<id>` | `{ enabled?, departments?: [office] \| null, persona?: { name… } \| null, agent?: id \| null }` | `{ ok, plugin }`: `departments: null` is automatic (the departments of its kinds); `agent` is who does its work (`null`: the department's agent, never a code repository by itself); viewers get `{ type: "plugins" }` |
| `DELETE` | `/v1/plugins/<id>/data` | | `{ ok, dropped }`: its tables and its folder (`409` while it is on) |
| `GET` | `/v1/plugins/tools` | | `{ ok, tools: [{ plugin, name, title, description, inputSchema }] }`: the MCP tools of the plugins that are on |
| `POST` | `/v1/plugins/tools/<name>` | `{ args }` | `{ ok, plugin, text, data }` |
| `POST` | `/v1/plugins/<id>/brief` | `{ action?, text?, office?, source?: { work \| knowledge }, count? }` | `201 { ok, work, task }`: a work for the agent that does its work (one of its quick actions, `persona.actions`, plus your words, and the source it goes on from); `office` picks one of its departments (the first if none). `409` when it is off or has no agent |
| `GET` | `/v1/works?plugin=&parent=&limit=` | | `{ ok, works }`: what the personas made, with their text, files (`url`) and what came out of each one. [More](plugins.md#one-plugins-work-is-the-next-ones-input) |
| `GET` · `POST` | `/v1/plugins/<id>/personas` | `{ name, agent, slug?, look?, departments? }` | A plugin's personas, and another one (`201`). `PUT` · `DELETE` `/v1/plugins/<id>/personas/<slug>`. [More](plugins.md#one-plugin-several-personas) |
| `GET` | `/v1/works/next?kind=` | | `{ ok, next }`: the plugin actions that take that kind of work |
| `POST` | `/v1/works` | `{ character, text?, action?, source?, count?, office?, after? }` | `201 { ok, work, task }`: asks any character for something (`plugin:<id>[:<persona>]` or `crew:<id>`). `text` is enough. `after`: the id of an earlier request to that same character it goes on from. Also `{ plugin, action, … }`, like the brief above. [More](characters.md#asking-them-something-and-how-they-answer) |
| `GET` · `DELETE` | `/v1/works/<id>` | | `{ ok, work }` · `{ ok }` |
| `POST` | `/v1/works/<id>/tell` | `{ say: progress \| ask \| deliver \| fail, text, options? }` | `{ ok, work }`: what the character tells the office (MCP `tell_office`); `409` when it is over |
| `POST` | `/v1/works/<id>/answer` | `{ text }` or `{ skip: true }` | `{ ok, work }`: your answer to their question (or let them decide) |
| `POST` | `/v1/works/<id>/cancel` · `/v1/works/<id>/seen` | | `{ ok, work }`: you do not want it any more · you saw how it ended |
| `POST` | `/v1/works/<id>/react` | `{ mark: "up" \| "down" \| null, why? }` | `{ ok, work }`: what you think of what they delivered (`null` takes it back). They are reminded of the last ones the next time |
| `POST` | `/v1/works/<id>/deliver` | `{ title?, text, files?, data?, next?, character? }` | `{ ok, work }`: what the agent delivered (MCP `deliver_work`); files inside its folder; `next`, up to 3 things you may want to ask them after |
| `GET` | `/v1/works/<id>/files/<n>` | | One of its images |
| any | `/v1/plugins/<id>/api/…` | | The plugin's own routes (`409` when it is off). The YouTube researcher's: [Plugins](plugins.md#her-routes) |
| `GET` | `/plugins/<id>/client/…` · `locales/…` · `assets/…` | | Its browser part (never its server code) |

## Engines and themes

What draws the office and how its people look (`server/addons.js`). The themes answer the same under `/v1/themes`. [More](engines.md)

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/v1/engines` | | `{ ok, engines: [{ id, version, icon, name, description, author, license, homepage, preview, base, builtin, installed, active, error, client, views, context, sdk, overrides, look, from }] }` (a theme: its `cast` instead of `views`, `context`, `sdk`, `overrides` and `look`) |
| `PUT` | `/v1/engines/<id>` | `{ active?, installed? }` | `{ ok, engine }`: `active: true` turns it on (and the other off), `false` goes back to the base; `installed: false` uninstalls it. `404` there is none, `409` the base cannot be uninstalled, or it cannot be turned on |
| `POST` | `/v1/engines/scan` | | `{ ok, engines, themes }`: looks at the folders again |
| `GET` | `/engines/<id>/client/…` · `assets/…` | | Its files, for the browser (only installed ones) |

Where more of them come from: your sources (`server/marketplaces.js`). [More](engines.md#your-sources-a-private-marketplace)

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/v1/marketplaces` | | `{ ok, marketplaces: [{ id, kind, source, name, description, items: [{ type, id, version, state }] }] }`. `state`: `new`, `installed`, `update` (it brings another version) or `taken` (that id is already another's) |
| `POST` | `/v1/marketplaces` | `{ source }` | Adds one: `owner/repo`, a git URL or a folder. `400` if it makes no sense or carries a password |
| `POST` | `/v1/marketplaces/<id>/update` | | Reads it again (a repository is cloned again) |
| `POST` | `/v1/marketplaces/<id>/install` | `{ type: "engine" \| "theme", id }` | Installs or updates one of its add-ons |
| `DELETE` | `/v1/marketplaces/<id>` | | Removes it; what is installed stays |

When one changes, the server broadcasts `{ type: "addons", engines, themes }` by WebSocket; both lists also come in the first message.

## Activity

The activity log (`server/activity.js`, ⚙ › General › Activity): what you use of the office, what the agents work on and how it ends, and the office's model calls, counted per day. Never the text of a prompt or a command.

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/v1/activity?days=30` | | `{ ok, since, days, record, work: { turns, hours, fails, byOffice, roles, experts, tools, subagents }, ui: [{ what, n }], unused: [what], model: [{ what, n, tokens }], text }` |
| `POST` | `/v1/activity` | `{ what }` or `{ list: [what] }` (up to 50), `office?` | `{ ok, n }`: what you used (`settings:<section>`, `plugin:<id>`, `dialog:<id>`, `floor:<id>`, `view:<mode>`…); anything else is not counted. Nothing is kept while `activity.record` is off |

## Background services

The services an agent leaves running (a dev server, a watcher, a queue…). The office lists them and shows what they print; it never starts or stops them.

| Method | Path | Answers |
|---|---|---|
| `GET` | `/v1/services?office=<id>` | `{ ok, services }`: each `{ id, name, command, cwd, log, agent, session, role, status: "running" \| "ended", pids, startedAt, endedAt }`, the running ones first |
| `GET` | `/v1/services/<id>/log?from=<byte>` | `{ ok, text, offset, size, status, reset?, missing? }`: without `from`, the end of its log (64 KB); with it, what came after that byte (pass the last `offset`). `reset`: the file shrank and it starts over. Terminal colors are removed |
| `POST` | `/v1/services/<id>/terminal` | `{ ok, pane }`: inside herdr, a pane below its agent's that follows the log (`tail -n 200 -F`). Outside herdr, `409` |

- **Where they come from:**
  - a Claude Code `Bash` with `run_in_background` (its `backgroundTaskId`; Claude writes the output to `/tmp/claude-<uid>/…/tasks/<id>.output`);
  - any agent's command sent to the background with its output in a file (`npm run dev > dev.log 2>&1 &`, `nohup … > out.log &`), in a `tool_end` with `input.command`;
  - an integration that reports it as is: `{ kind: "service_start", id, command, cwd, log }` and `{ kind: "service_stop", id }`.
- **Is it still running?** Whoever holds its log open is the service (`lsof`); when nobody does, it ended. `KillShell`/`TaskStop` end it too. Without `lsof` it counts as running until the agent stops it or (Claude Code's) its session ends. An ended one stays on the list for 30 minutes.
- **Live:** the list reaches whoever watches that office as `{ type: "services", services, office }`, and it is in the snapshot (`state.services`). The log tells it with `service_up` and `service_down` events (`{ role, service, text }`).

## What the agents ask you (inside herdr)

When an agent asks you something on its screen (a permission, a question with options), the office reads it from the agent's herdr pane, and your answer is pressed there: the same keys you would press.

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/prompts?office=<id>` | | `{ ok, prompts }`: each `{ id, rev, pane, agent, project, office, question, summary, options: [{ label, detail }], cursor, since }`, the oldest first. `cursor` is the option marked on the screen; `summary`, the question in one line |
| `POST` | `/v1/prompts/<id>/answer` | `{ rev, option }` or `{ rev, cancel: true }` | `{ ok, pane, keys, answer }`. `option` counts from 0; `cancel` presses Esc. Before pressing anything the office reads the screen again: if the question is no longer there or `rev` is not the one on it, `409` and nothing is pressed. Outside herdr, `409` |

**Claude Code**'s come through its `PermissionRequest` hook, without herdr (`pane: null`, with its `session`): `rev` is required, `cancel` is a no, and `more: true` says the same question needs another answer. The hook waits on `POST /v1/hooks/claude-code/permission` (`{ decision }`, `{ again }` or `{ stop }`).

- **How it is read:** every round (2.5 s) the office reads the bottom of each agent's pane (`herdr pane read`). A question is a cursor (`→`, `❯`, `›`) on one of several options, with the agent's "↑↓ … enter" hint or numbered options. A list while you type (autocomplete) is not one.
- **Live:** `{ type: "prompts", prompts, office }` to whoever watches that office, and in the snapshot (`state.prompts`). A new question also reaches the log as a `waiting` event ("Pi is asking you: …"), unless the agent's own (Claude Code's permission hook) has just arrived.

## herdr: panes

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/panes` | | `{ ok, available, pane, workspace, panes }`: the panes the office follows (`{ pane, office, role, title, agent, kind, status, main? }`) |
| `POST` | `/v1/panes` | `{ pane, parent?, role?, title?, command?, agent?, office?, cwd? }` | `{ ok, office, role }`. An agent announces a pane it opened for an activity (`dev-team-office pane` does it); the office assigns it to a team member until it closes |
| `POST` | `/v1/herdr/launch` | `{ cwd?, agent? }` | `{ ok, pane, agent }`: opens the agent in a new pane (what the office does at start) |

Panes reach the office as `pane_open`, `pane_close` and `pane_state` events (`{ pane, role, text, state? }`), and their state reaches the interfaces as `{ type: "herdr", herdr }`.

**One pane per subagent.** Each `subagent_start` opens a pane (`kind: "sub"`) below the pane of the agent that launched it (the `pane` of its events) or, if unknown, below the office's; the ones running at the same time go side by side. The pane runs `dev-team-office follow --session <s> --sub <subId> --office <o>`, which shows the events with that `subId`. The pane closes by itself when the subagent finished and has not reported for a few seconds. It is turned off with the `herdr.subagents` setting.

## Agents (the maintainer) and prompts

An agent is a full path + the CLI that serves it (`claude-code`, `opencode`, `pi`, `codex` or `antigravity`; the office launches Antigravity's `agy` in the background (`agy -p`), never in a herdr pane yet; its hooks, which `setup` installs, show its steps live like any agent's). It is saved in the office's SQLite database (`~/.dev-team-office/office.db`). What its path brings (Errementari, commands, prompts, `.devteam/`) is detected on each query: these are its `entries`, the entries through which a prompt starts its harness's pipeline.

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/agents` | | `{ agents }`: the registered ones and the open sessions that are not registered (`registered: false`) |
| `POST` | `/v1/agents/detect` | `{ path }` | `{ exists, name, harnesses, kinds, entries }`: what is in that path, without saving anything |
| `POST` | `/v1/agents` | `{ path, harness, name?, bin?, args? }` | `201 { ok, agent }` |
| `GET` | `/v1/agents/<id>` | | `{ agent, prompts }`: with its history |
| `PUT` | `/v1/agents/<id>` | whatever changes: `{ path?, harness?, name?, bin?, args? }` | `{ ok, agent }` |
| `DELETE` | `/v1/agents/<id>` | | `{ ok }` (its folder is not touched) |
| `POST` | `/v1/agents/<id>/prompt` | `{ text, entry?, session? }` | `{ ok, task }` or `{ ok, run }` |
| `GET` | `/v1/agents/<id>/mcp` | | The MCP servers that agent already has, read from its own configuration (its folder's, yours and, for Claude Code, your Claude account's connectors): `{ ok, agent, harness, servers: [{ name, from: "project" \| "user" \| "account", label?, disabled? }] }`. Names only: never a URL, a command or a key |
| `POST` | `/v1/agents/<id>/team` | `{ team? }` (the pack; `example` by default) | Installs in its folder (in the harness's format) the pack's agents whose roles no subagent of its harness covers, and the sessions open there learn it: `{ ok, installed: true, team, dir, files, agents, whole, fresh, agent }`. With everything covered: `{ ok, installed: false, reason: "has-team", have }`. Used by `join` and Pi's `/office` |
| `POST` | `/v1/briefs` | `{ text, office?, from?, agent?, model? }` | The whiteboard's **New request**: only the text (and, if you pick them, the installed agent that runs it and its model: `409` if it is not installed, `400` for a model it does not take; without them, each project's own agent), for a department (`main` by default); the manager decides where it goes: the repository it names, the department's only one or the one at work, otherwise the ones its words reach (one: a brief, with the department's review; several: a directive, `{ ok, directive }`). When it cannot tell: `400 { error }` naming the repositories. Also `{ type: "brief", text, office }` over WebSocket |
| `POST` | `/v1/run` | `{ target, entry?, text, session?, profile? }` | Same, for any agent in `/v1/agents` (also an unregistered session: `session:<id>`). `profile`: a model profile's id, or `none` (the agent's own model); without it, `prefs.models.active` |
| `GET` | `/v1/launchers` | | `{ ok, launchers }`: the agent CLIs this machine can run — `[{ id, name, bin, path, available, models: [{ id, source }], modelsExact }]` (`source`: `cli`, `profile:<id>` or `alias`; `modelsExact`: the list is the CLI's own (OpenCode `models`, Pi `--list-models`: only what works on this machine) and a model outside it is refused; Claude Code and Codex have no listing, so what comes is only a suggestion (profiles, aliases) and their CLI decides) |
| `POST` | `/v1/instructions` | `{ text, agent, model?, project?, cwd?, title? }` | Relays an instruction to the agent you pick (`claude-code`, `opencode`, `pi`, `codex`, `antigravity`), with the model you pick, in a **new session** (no registered project needed; `project` is an id or path whose folder and department are used, `cwd` a folder, otherwise the office's). `{ ok, task, agent, model, office }`; `409 { ok: false, available }` if that agent is not installed here, `400` for an unknown agent, an invalid model or one the CLI does not list. Follow it in `GET /v1/tasks`. With **`mode: "answer"`** (plus `timeout?`, seconds, 120 by default and 900 at most) the call waits and returns the agent's answer as text instead: `{ ok, answer, agent, model, ms }`. The instruction goes as it is (the office adds no folder scope, development flow or project context), the agent is read-only and works in a neutral folder (or `cwd`), and the game does not count it as work; it is the agent's CLI as a text generator. `502` if the agent fails or ends without an answer (with its reason), `504` on timeout, `413` over 100,000 characters. Both modes save the prompt in the archive as kind `prompt` (`config`: `prompt`, `result`, `agent`, `model`, `session`, `status`, `mode`, `taskId`, `cwd`); `title` is the entry's title (the first line of `text` when omitted) |
| `POST` | `/v1/prompt` | `{ text, agent?, model?, project?, cwd?, fresh?, title? }` | A prompt straight to an agent, **as you wrote it** (no scope or flow added): to `agent` (the first one installed if you leave it out), in a project's folder or `cwd` (otherwise the office's). Unless `fresh`, it **continues that agent's context there**: its session open in that folder (`continued: "live"`, the task goes to it), or its last session there if it moved in the last 12 hours and is not mid-turn (`continued: "resumed"`, launched with `--resume`/`--session <id>`: Claude Code, OpenCode and Pi); otherwise a new one (`continued: null`). `{ ok, task, agent, office, continued, session? }`. It is saved in the archive as a `prompt` entry with the prompt, agent, model, the session id that took it and its result when it finishes (`title`: its title; the first line of `text` when omitted) |
| `GET` | `/v1/prompts/history?agent=<id>&limit=` | | `{ ok, prompts }`: the history of what you sent (the newest first, 50 by default, up to 200), of every agent or of one |
| `POST` | `/v1/triage` | `{ text, attached? }` | Classifies a direct prompt as `ask` (a question to answer in the thread) or `do` (work for an agent): `{ ok, intent: "ask" \| "do", confidence, source: "rules" \| "model" }`. Clear wording is answered by the rules without calling the model; an ambiguous prompt asks the intelligence model (`prefs.intelligence`) for `{ intent, confidence }` and falls back to the rules if it is off, fails, exceeds its 5 s timeout or answers below 0.6 confidence. `400` empty, `413` over 4,000 characters; the model only classifies and never runs work |
| `POST` | `/v1/advise` | `{ text, agent?, office? }` | What [whoever advises you](characters.md#who-advises-you-before-it-goes) says of a prompt before it goes: `{ ok, who, say, ways: [{ kind, id, label, text? }] }`. `say` is `""` when there is nothing worth stopping for. It sends nothing |

Each agent in `/v1/agents` carries:

```jsonc
{
  "id": "errementari-claude-code", "name": "Errementari", "path": "/Users/me/Workspace/Errementari", "harness": "claude-code",
  "registered": true, "exists": true, "available": true,          // available: its CLI is on the PATH
  "kinds": ["Errementari 2.1.0"],                                  // which harness engineering was detected
  "entries": [                                                     // where its pipeline starts
    { "id": "prompt", "label": "Prompt directo" },
    { "id": "errementari:bugfix", "label": "Errementari · bugfix", "command": "task", "prefix": "bug: ",
      "stages": [{ "role": "manager", "phase": "analiza", "name": "Triage + SPDD Analysis + Canvas", "agent": "spec" }, …] },
    { "id": "devteam:feature-tdd", "label": "Pipeline · Feature with TDD", "needsSession": true, "stages": [...] }
  ],
  "sessions": [{ "session": "pi-1234", "agent": "pi", "live": true, "label": "Pi · open session" }],
  "roles": { "spec": "manager", "architect": "backend", "qa": "qa", "pipeline": "manager" }
}
```

`session` in a prompt: the id of a session open in that path, `null` to force a new session, or omitted (the open one if there is one; otherwise a new one). A `devteam:*` entry needs an open session. Over WebSocket: `{ "type": "run", target, entry, text, session?, ref? }`.

`bin` and `args` (the executable and its arguments for new sessions) are only defined on the registered agent: `POST /v1/tasks` does not accept them.

## `.devteam/` pipelines

The office is the frontend: `.devteam/` pipelines are run by the agent's session, inside itself.

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/projects` | | `{ projects }`: by directory, with their pipelines and the sessions (`hosts`) that can run each one |
| `POST` | `/v1/agents/announce` | `{ agent, session, cwd, project }` | `{ ok }`. Used by the Claude Code hook; Pi and OpenCode announce when they register over WebSocket |
| `GET` | `/v1/pipelines` | | `{ runs, projects }`: the state of each run and its stages |
| `POST` | `/v1/pipelines` | `{ pipeline, task, session?, agent? }` | `{ ok, run }` |
| `POST` | `/v1/pipelines/<id>/cancel` | | `{ ok }` |
| `POST` | `/v1/pipelines/<id>/update` | `{ status, detail?, stages? }` (sent by the agent) | `{ ok }` |

Format and protocol with the agents: [pipelines.md](pipelines.md).

## ⚙ Settings

| Method | Path | Body |
|---|---|---|
| `GET` | `/v1/settings?office=<id>` | Answers `{ office: { id, file, appearance, prefs }, offices, systemZone, herdr }` (`file`: the SQLite database; `appearance`: that office's) |
| `PUT` | `/v1/settings` | `{ prefs?: { … }, appearance?: { role: { name?, title?, sex?, personality?, style?, shirt?, pants?, hair?, skin?, long?, beard?, glasses? } \| null }, office? }` |
| `GET` | `/v1/characters?office=<id>` | Who is who (all the company, or one department): `{ ok, characters: [{ id, name, title, kind: "team" \| "visitor" \| "persona" \| "crew" \| "expert", does, when, … }], others }`; a persona also has `plugin`, `persona`, `agent`, `available`, `why` and `actions` `cards`: the same ones in one shape, with what each one can do ([capabilities](capabilities.md)) |
| `GET` | `/v1/characters/<role>?office=<id>` | Answers the character as JSON, to share it: `{ kind: "dev-team-office/character", version: 1, role, name, sex, personality, style, shirt, … }` |
| `PUT` | `/v1/characters/<role>?office=<id>` | That JSON: it becomes that office's `<role>` (unknown or invalid keys are ignored; `400` if it is not a character) |
| `GET` | `/v1/bodies` | The 3D bodies of this office: `{ ok, bodies: [{ id, name, author, license, use, share, kind, weight, faces, at }] }`. [More](bodies.md) |
| `POST` | `/v1/bodies?name=<file>` | The file's bytes, as they are. Checks it and keeps it: `{ ok, body, warnings, bodies }`; `422` with `errors` if it does not meet the contract |
| `DELETE` | `/v1/bodies/<id>` | Takes it out; whoever wore it is drawn as before |
| `GET` | `/bodies/<id>.glb` | The file, for the engine that draws it |
| `GET` | `/v1/settings/export?skills=0` | Your settings as a JSON file (`attachment`): `{ kind: "dev-team-office/settings", version: 2, app, exportedAt, prefs, areas: [{ id, name, instructions }], departments: [{ id, name, area, timezone, location, instructions, autonomy, characters }], projects: [{ name, path, harness, bin?, args?, department, kind?, instructions }], relations: [{ from, to, how, note? }], instructions: [{ path, instructions }], mine: { skills, tools }, skills: [{ name, from, description, files: { "SKILL.md": "…", … } }], experts, resources }`. `skills` are your skills with their text files (your agents' personal folders and the project skills your experts use; `?skills=0`: none). Not the history (the log, briefs, directives, dailies, questions), the archive, nor the floor or office being watched (`prefs.view` keeps only `mode`). No secret is stored, so none travels |
| `POST` | `/v1/settings/import?skills=global\|repos\|none&repos=<id or folder>,…` | That JSON. It merges: what it brings replaces what is here and the rest stays. Each piece is checked on its own: `{ ok, applied: { prefs, areas, departments, characters, projects, relations, skills, installed, tools, experts, resources }, installed: [{ name, label, action, dir }], skipped: [{ what, error }] }`. Its skills go to your personal folders (`global`, the default), to the registered repositories in `repos` (`.claude/skills` for Claude Code, `.agents/skills` for the rest) or nowhere (`none`: the private ones stay in ⚙ › Mine, off); a different skill already there is never overwritten (`skipped`). `400` if it is not a settings file or comes from a newer version |
| `POST` | `/v1/reset` | `{ parts: ["prefs", "look", "company", "activity", "archive"] }` (any of them): back to the first day, in one transaction. `company` leaves the main office empty and never touches the repositories' folders; your private skills and tools stay. `{ ok, reset }`, or `400` with nothing chosen |
`prefs` (the general settings, all optional when changing them):

| Key | Values |
|---|---|
| `lang` | `en` (default) or `es` |
| `timezone` | the company's IANA zone, or `null` (the system's) |
| `city` | the company's city (as `location` above), or `null` (the time zone's). Changing `timezone` without `city` clears it |
| `models` | the model profiles: `{ active, profiles: { <id>: { label, harnesses, roles: { default, manager, qa… } } } }`. `active` is the one a brief uses (`null`: each agent's own model). `{ models: { active } }` only picks one. A new session starts with the profile's `default`; a pipeline's stages without a model take their role's |
| `weather` | `true` / `false` (real or simulated weather) |
| `view` | `{ office: <id>, mode: "flat" \| "iso" }`: the office being watched and how it looks in the browser (front, the default, or isometric top-down) |
| `engine` | the graphics engine that draws the office: `"canvas"` (the default, the base) or an installed one (yours, or your sources'). [More](engines.md) |
| `theme` | `"pixel"` (the default, the base) or an installed one (`"anime"`, yours): how the people look and who they are. [More](engines.md). Each theme keeps its own characters: `appearance` (in `GET\|PUT /v1/settings`, `/v1/characters/<role>`, the settings file) is always the theme in use's; changing the theme sends every office's `{ type: "appearance" }` |
| `herdr` | `{ launch: bool, subagents: bool, direction: "right" \| "down", startAgent: "auto" \| "none" \| <agent id> }` (`subagents`: one pane per subagent) |
| `log` | `{ life: bool }` (the office's life in the log) |
| `archive` | `{ push: bool, embeddings: "off" \| "ollama" \| "openai", model, url }`: what the archive knows goes on top of every brief and question; the embedding provider for the semantic search (its key in `$DEV_TEAM_OFFICE_EMBED_KEY`) |
| `autonomy` | `{ clarify: bool, autonomous: bool }`: the manager reviews each brief first; every brief asks the agent to work on its own to the end (both on by default). A department with its own `autonomy` (`guided` \| `balanced` \| `autonomous`) overrides it |
| `standards` | The company's standards (the CTO's), up to 4000 characters: on top of every brief, before the department's and the project's instructions |
| `capacity` | How many open briefs a department takes at once from a directive (1–20, 3 by default); the rest of its parts wait their turn (`status: "waiting"`) |
| `compact` | `{ auto: bool, at: number, unit: "tokens" \| "pct" }`: past this much an agent's context is compacted on its own (on, 400 000 tokens by default; `pct`: a share of the model's window, 10–99; tokens: 10k–10M). Changing `unit` without `at` takes that unit's default (80 % or 400k). See [Auto-compaction](#auto-compaction) |
| `intelligence` · `narrator` | `{ provider: off \| agent \| anthropic \| openai \| ollama, harness, model, url, timeout }`: the model the office judges with, and the fast one that tells in a sentence what each one did (`claude-haiku-5-5` by default with `anthropic`). See [Infrastructure and the office's model](#infrastructure-and-the-offices-model) |

- **Validation:** everything is validated before writing. On an error, the response is `400 { error }` (in the game's language) and nothing is touched.
- **Live:** when the settings change the server broadcasts `{ type: "prefs", prefs }`; the appearance, `{ type: "appearance", appearance, office }` to whoever watches that office; the agents or sessions, `{ type: "targets", targets }`.

## Auto-compaction

When an agent's context goes past `prefs.compact` (400k tokens by default), the office asks the agent to compact it. It never touches the conversation itself:

- **Pi and OpenCode connected to the office** (their extension registers with `can: [..., "compact"]`): they get `{ "type": "compact", "session", "used", "at" }` and compact when they are free (Pi: `ctx.compact()`; OpenCode: `client.session.summarize`), never in the middle of an answer or a pipeline.
- **Any other agent in a herdr pane** (Claude Code, Codex…): when its turn ends, `/compact` is typed in its prompt.
- **Otherwise** (Claude Code in a terminal of its own): the log says so, once, for you to type `/compact`.
- **The Claude Code sessions the office opens** get the limit as their own (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, or `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` with `pct`): they compact by themselves.
- **Your own Claude Code sessions and their subagents:** the office keeps the same variable in `~/.claude/settings.json` (`env`, marked `DEV_TEAM_OFFICE_COMPACT`), so Claude Code compacts them (a subagent with the same rule as its conversation). Never over one you set yourself.

Each request leaves an `autocompact` event in the log (`via`: `agent`, `pane`, `manual`, or `failed` when the agent could not and says why). It is asked again after 10 minutes if the context is still past the limit; a compaction (`compact`) resets it. Until its next answer, the context bar shows the session as just compacted (`context.compacted`).

## Relations, and a brief to a project

A project's repositories, and what each one uses of another (`relations`). `GET /v1/systems` still answers each project with its repositories as a "system" (its `parts`, their kinds, what each uses and the `order`).

| Method | Path | Body |
|---|---|---|
| `GET` | `/v1/relations` | `{ ok, relations: [{ id, from, to, how, note, source: you \| found, evidence }], hows }` (`from`, `to`: repository ids; `how`: `calls`, `uses`, `consumes` or `reads`) |
| `POST` | `/v1/relations` | `{ from, to, how?, note? }`: says it (an existing one is updated; one found becomes yours). `400` if it closes a circle inside a project |
| `DELETE` | `/v1/relations/<id>` | Removes it |
| `POST` | `/v1/relations/explore` | Reads the registered repositories' folders and infers their relations without a model (ports and URLs it calls, env vars named after another repo, package dependencies, `docker-compose` `depends_on`, queues one publishes and another consumes): `{ ok, found, added: [relation], skipped }`; the new ones have `source: "found"` and their `evidence` (`file:line text`). One you said is never replaced |
| `GET` | `/v1/resources/explain?repo=<id>&tech=<name>` | How a repository uses a technology (Redis, PostgreSQL, Kafka…), from its code: `{ ok, how: [{ evidence }], where: [{ evidence }], purpose: [sessions \| queue \| pubsub \| rateLimit \| cache \| tables \| …], details }` |
| `GET` | `/v1/systems` | Each project with repositories, as a system: `{ systems: [{ id, name, office, officeName, instructions, order: [names], parts: [{ name, project, path, kind, uses, owner, shared }] }], kinds }` |
| `POST` | `/v1/systems/<id>/brief` | `{ text, title?, from? }`: a directive to the project's repositories, in order (see below) |
| `POST` | `/v1/handoff` | `{ cwd, text }`: a repository's handoff for the ones that use it (the MCP tool `handoff`): it goes to the running directive part working in that folder. `404` if there is none |

- **Kinds:** `frontend`, `mobile`, `bff`, `backend`, `worker`, `library`, `data`, `infra`, `other`. Detected from the folder (Next, Vue, React… a frontend; react-native or Expo, mobile; Express, Go, Java… a backend, a `bff` if its name says so; a queue consumer, a worker; Terraform or Helm, infra; dbt or Airflow, data; a package with no server nor screen, a library), or the one you set on the repository (`kind` in `POST`/`PUT /v1/agents`).
- **Order:** each repository goes after the ones it uses (`after`, `status: "waiting"`), carries their handoff and the folders it may read; if one fails or is cancelled, the ones that use it are cancelled.
- **Impact:** a directive that changes a repository reaches the ones that use it (`why: "uses"`, `via`); naming the project brings in all its repositories.
- **The character:** code no rule claims (by its path or its command) is done by the kind's character: frontend and mobile, the frontend; infra, DevOps; the rest, the backend.
- `POST /v1/systems` (a file or client from before) still works: it becomes a project with relations. `PUT`/`DELETE /v1/systems/<id>` answer `410`: edit the project and its relations.

## Loops: a project worked step by step

A loop works one registered project through its steps, one after the other, and moves on only when a step meets its success criteria (server/loops.js). It looks at its project every `interval` minutes (5 by default).

| Method | Path | Body |
|---|---|---|
| `GET` | `/v1/loops` | `{ loops: [{ id, name, system?, agent, project, path, office, interval, tries, status, activity, activitySince, detail, lastTick, nextTick, current, prompt?, criteria, steps: [{ id, text, criteria, status, tries, detail, sentAt, endedAt, ref, results: { <criterion id>: { met, note, by, at } \| null } }], arch? }] }` |
| `POST` | `/v1/loops/draft` | `{ prompt, project? }`: an agent (or the model in ⚙ › Models; the project's CLI if there is none) turns the prompt into `{ name, interval, tries, criteria, steps }`; returns `{ ok, draft, model }` without creating anything (`400` when the agent did not answer a usable loop) |
| `POST` | `/v1/loops` | `{ name, project (a registered project's id, folder or name), interval? (minutes, 1–1440), tries? (1–50), prompt?, criteria?: [text \| { text, check? }], steps: [text \| { text, criteria? }], paused? }`: creates it; its first look is now. `201` |
| `GET` · `PUT` · `DELETE` | `/v1/loops/<id>` | It · change it (the same fields; the steps that already went keep how they went, matched by `id`) · delete it |
| `POST` | `/v1/loops/<id>/criteria` | `{ criteria: [text \| { text, check? }], step? }`: adds criteria to the loop (every step) or to one step (its number or id), while it runs |
| `POST` | `/v1/loops/<id>/steps` | `{ steps: [text \| { text, criteria? }] }`: adds steps at the end (a finished loop goes on) |
| `POST` | `/v1/loops/<id>/mark` | `{ step?, criterion (its number in the brief or its id), met: true \| false \| null, note? }`: your mark (it stays over the agent's; `null` forgets it) |
| `POST` | `/v1/loops/<id>/pause` · `resume` · `skip` · `tick` | Pause · go on (a step that waits for you gets its tries back) · skip the step that is going · look now |
| `POST` | `/v1/loops/report` | `{ cwd \| loop, step?, results: [{ criterion, met, note? }] }`: the agent's report (the MCP tool `loop_report`): the loop by its id or name, or the one running in that folder; the step by its number, or the one going. Returns `{ loop, step, met, total, missing }` |

- **Statuses:** a loop is `running`, `paused`, `blocked` (a step used its tries, or could not be sent: it waits for you) or `done`; its project's `activity` is `idle`, `working` (the step's brief is open, or a session in its folder is mid-turn) or `waiting` (the agent asks you something). A step is `pending`, `working`, `done`, `blocked` or `skipped`.
- **Each look** (every `interval`, or `tick`): working or waiting, it only waits. Idle: a `pending` step goes; a `working` one is checked: every criterion `met` → `done`, and the next one goes right away; one not met → it goes again (`🔁 … · try n of m`, with ❌ what is missing); none reported → it goes again asking to check and report them. A step without criteria is done when its brief ended well.
- **The brief** starts with `🔁 Loop “name” · step n of m`, then the step, its criteria numbered (the loop's first, then the step's; `— check it with \`cmd\`` when one has a command) and how to report them. It goes through the registry like any prompt (an open session of the project, or a new one).
- **Results:** `by: "agent"` (MCP), `"output"` (the `✅ n` / `❌ n — why` lines at the end of a background session's answer) or `"you"`. Each new round forgets the agent's, keeps yours.
- **Events:** `kind: "loop"` (`phase`: `created`, `start`, `retry`, `verify`, `report`, `passed`, `skipped`, `blocked`, `failed`, `done`), from the manager; over WebSocket, `{ type: "loops", loops }`. A finished loop's minutes go to the archive (`kind: "minute"`, tag `loop`).
- **The architecture monitor:** `sys-architecture` is a loop of the office (`system: "architecture"`, no project or agent) that runs when the office starts and every 12 hours: it explores every registered repository and saves the found relations, reporting what it saw in `arch` (`repos`, `found`, `added`, `relations`). It can be paused, resumed, ticked and given another interval; it cannot be deleted.

## E2E tests, watched

What a Playwright run is doing (server/e2e.js), told by the office's reporter (integrations/playwright/reporter.cjs, installed as `~/.dev-team-office/lib/playwright-reporter.cjs`; every agent's session gets it in `$PW_TEST_REPORTER`). The office runs nothing: it shows.

| Method | Path | Body |
|---|---|---|
| `POST` | `/v1/e2e` | `{ run, cwd, events: [{ type: "begin", total, version, projects: [{ name, outputDir, trace, video }] } \| { type: "test", test, title, file, line, project, retry } \| { type: "step", test, title, category ("pw:api", "expect", "test.step"), depth, at, duration, error } \| { type: "testEnd", test, status, duration, error, attachments: [{ name, contentType, path }] } \| { type: "end", status, duration }] }`: what the reporter tells, in batches and in order |
| `GET` | `/v1/e2e` | `{ runs: [{ id, project, office, cwd, status, startedAt, endedAt, total, counts: { passed, failed, skipped, running }, trace, video, current: { test, title, step } \| null, last: { test, title, frame \| video } \| null }] }`, the newest first |
| `GET` · `DELETE` | `/v1/e2e/<run>` | The run with its tests: `tests: [{ idx, title, file, line, project, retry, status, duration, error, steps, actions: [{ title, subtitle, category, depth, start, end, error, point: { x, y } \| null }], start, end, frames: [{ t, w, h, url }], video, shots }]` · forget it (and its files) |
| `GET` | `/v1/e2e/<run>/<test>/frame/<i>` · `video` · `shot/<i>` | A frame of its movie (JPEG), its video (WebM), a screenshot (PNG) |

- **The movie** comes from each test's trace (`trace.zip`): its screencast frames (at most 240 per test, thinned evenly), and its actions from the runner's steps (`test.trace`; without it, the browser's calls), each with where it clicked or typed (`point`, in the page's pixels, the same as the frames' `w`×`h`). Times are the trace's clock (ms).
- **Only inside the run's folder:** an attachment outside `cwd` is not read. The trace, the video (up to 80 MB) and up to 5 screenshots are copied when the test ends (the next run clears them), next to the database (`e2e-runs/`); the last 6 runs stay, in memory until the office restarts.
- A run that stops telling for 10 minutes without its `end` is `interrupted`.
- **Events:** `kind: "e2e"` (`phase`: `start`, `fail`, `end`, with `ok`), QA's; over WebSocket, `{ type: "e2e", runs }`, and the state (`/v1/state`) carries `e2e`.
- **`dev-team-office e2e -- <command>`** runs the command with the reporter and the office's URL, adding `--trace=on` to Playwright's own command (`npx playwright test`, `pnpm exec playwright test`, `node …/playwright/cli.js test`) when it says nothing about the trace.

## Experts: who knows a skill

The subject matter experts (server/experts.js): a character associated by hand with a skill. When an agent uses that skill, its event is the expert's (`role: "sme"`, `expert: { id, name, title, skill, shirt }`, badge `🎓 <skill>`) and the game brings them in by the office's door until the turn ends.

| Method | Path | Body |
|---|---|---|
| `GET` | `/v1/experts` | `{ experts: [{ id, skill, topic, look, actions }], skills: [{ name, where }] }` (`skills`: the ones the company knows, to pick from: the archive's, yours and the registered projects') |
| `POST` | `/v1/experts` | `{ skill, topic?, look: { name, title?, sex?, personality?, style?, shirt?, pants?, hair?, skin?, long?, beard?, glasses? }, actions?: [{ label, prompt }] }`: creates it (or updates the expert of that skill). A skill has one expert |
| `PUT` · `DELETE` | `/v1/experts/<id>` | Changes it (its `look` is replaced whole) · deletes it (also by its skill) |
| `GET` | `/v1/experts/suggest?skill=<name>` | `{ actions: [{ label, prompt }] }`: the quick actions a skill offers, read from its `SKILL.md` action table (or its `##` recipes) |
| `GET` | `/v1/skills/<name>` | `{ skill: { name, where, file, body, truncated } }`: the instructions of a skill (its `SKILL.md`: your personal folders, your Claude Code plugins, the registered projects, then what only lives in the office), cut at 64 KB. `file` is `null` when it is not a file. `404` if there is none |
| `POST` | `/v1/experts/<id>/run` | `{ prompt, agent? }`: sends it as a task to the project agent that knows the expert's skill (through the manager's review, like the whiteboard). A personal skill (yours, or a plugin's) is read by every agent, so when no project has it the task goes to `agent` (an id or folder) or, by default, to the first project of the main office, prefixed with “use the skill …”. The answer carries the `agent` that got it |

Each expert keeps a list of quick actions (`actions`: `[{ label, prompt }]`, at most 12): buttons of immediate action, one per recipe the skill offers. In ⚙ › Plugins each action has a ▶ that dispatches its prompt to the agent of the project that knows the skill; the ones the skill itself declares can be suggested from its `SKILL.md` (⤳ Suggest). The actions are part of the expert and travel in the settings file.

- **Which skill a tool uses:** Claude Code's `Skill` (`{ skill }`, without its plugin: `plugin:name` → `name`), OpenCode's `skill` (`{ name }`), or a path with `…/skills/<name>/…` (reading the skill's `SKILL.md`, as Pi and Codex do; also in a command).
- Over WebSocket, `{ type: "experts", experts }`; the state (`/v1/state`) carries `experts`. They travel in your settings file (`experts`).

## The architecture

The whole map as one graph (server/architecture.js): what the settings' ⚙ › Map draws, the MCP tool `get_architecture` tells an agent and `dev-team-office architecture --json` prints.

| Method | Path | Answer |
|---|---|---|
| `GET` | `/v1/architecture` | `{ ok, nodes, edges, findings, stats }` |

- **`nodes`:** `{ id, type, name, key }` and, by type: an area (`area:<id>`: `projects`); a project (`project:<office>`: `area`, `order` (the order a change goes in), `repos`); a repository (`repo:<agent>`: `project`, `path`, `harness`, `kind`, `exists`, `shared` (used by other projects), `moduleCount`, `internalEdges`); a module inside a repository (`module:<agent>:<path>`: `repo`, `path`, `group` (its sub-project, `""` at the root), `kind: entry | ui | api | service | domain | data | infra | tool | sdk | module`, `files`, `src`; only when the repository has two or more modules); a resource (`res:<id>`: `kind`, `tech`, `location`, `state`, `source: declared | detected`, `techOnly` (a repository's stack), `users: [{ id, name, how }]`).
- **`edges`:** `{ from, to, kind: uses, how, note, source: you | found, relation }` (a repository uses another), `{ from, to, kind: imports, repo, via: import | reference, count }` (a module uses another inside the same repository, read from its code), or `{ from, to, kind: link, how }` (a repository and its infrastructure).
- **`findings`:** the review, the warnings first: `{ level: warn | info, code, node, vars }`. Codes: `noConsumer`, `noPublisher`, `resourceUnused`, `repoMissing`, `projectOrder` (warnings); `noRelations`, `relationFound`, `sharedRepo`, `resourcePlanned`, `resourceDetected`, `emptyProject` (notes).
- **`stats`:** `{ areas, projects, repos, relations, resources, stack }`.
- **A repository's modules** are detected from its folder on each request (server/internals.js; cached for a minute and invalidated when the architecture monitor or 🔍 explore runs): workspaces, source folders (or the files of a flat library), imports, tsconfig/jsconfig path aliases and Swift type references. An `sdk` folder nested in a module (`public/sdk`) is its own `sdk` module. Opening the repository in ⚙ › Map (`archView` scope `repo`) draws them; the other levels ignore them.

## Infrastructure and the office's model

The infrastructure on the map (server/resources.js): queues, topics, databases, caches, storage, other teams' services, third-party APIs, schedulers and repositories the office does not have. Each repo's stack is detected from its folder (`GET /v1/map` → each project's `infra: [{ kind, tech, name?, source }]`, and `resources` with the declared and detected ones together).

| Method | Path | Body |
|---|---|---|
| `GET` | `/v1/resources` | `{ ok, resources: [{ id, kind, name, tech, location, state: exists \| planned, notes, links: [{ project, how }] }], kinds }` |
| `POST` | `/v1/resources` | `{ kind, name, tech?, location?, state?, notes?, links?: [{ project: agent id \| folder, how }], addLinks? }`: puts it on the map (the same kind and name updates it; `addLinks` adds to its links). `how`: `uses`, `publishes`, `consumes`, `reads`, `writes`, `calls`, `schedules` or `owns` |
| `PUT` · `DELETE` | `/v1/resources/<id>` | Changes it (what is not said stays) · removes it |
| `GET` | `/v1/intelligence` | `{ ok, enabled, model, config: { provider, harness, model, url, timeout }, problem, problemText }`: the model the office leans on (`prefs.intelligence`; `problem`: `key`, `model`, or why its agent cannot be asked; `problemText`, the same in words, which ⚙ › Models shows) |
| `POST` | `/v1/intelligence/test` | Asks it something tiny: `{ ok, ms, model }`, or `502 { ok: false, error }`; `400` without one |
| `GET` · `POST` | `/v1/narrator` · `/v1/narrator/test` | The same, for the narrator (`prefs.narrator`) |

- **`prefs.intelligence`:** `{ provider: off | agent | anthropic | openai | ollama, harness, model, url, timeout }` (`timeout` in seconds, 10–600). `agent` runs one of your agents' CLIs read-only in the system's temporary folder (`claude -p --permission-mode plan`, `codex exec --sandbox read-only`, `opencode run --agent plan`, `pi -p --tools read,…`), with `--model` if you give one. `anthropic` calls the Messages API (`anthropic-version: 2026-10-21`, structured output with the analysis' JSON schema; its key in `DEV_TEAM_OFFICE_MODEL_KEY` or `ANTHROPIC_API_KEY`). `openai`: `POST <url>/chat/completions` (its key in `DEV_TEAM_OFFICE_MODEL_KEY` or `OPENAI_API_KEY`). `ollama`: `POST <url>/api/chat`. Keys are never stored. It also classifies ambiguous direct prompts (`POST /v1/triage`) and proposes knowledge (`prefs.curation.useModel`).
- **`prefs.alerts`** `{ sound, notify }`, **`prefs.voice`** `reply | always | off` and **`prefs.kept`** `{ <engine>: { <name>: a word, a number or true/false } }`: what goes with you from one screen to the next. In `kept`, `null` forgets a name, and one engine keeps up to 2,000 characters.
- The resources travel in your settings file (`resources`); a link to a folder that is not on the other machine is left out.

## Yours: private skills and your own tools

What is yours, not the company's (⚙ › Mine). It does not go to the archive, the briefs or any repo, and it travels in your settings file.

| Method | Path | Body |
|---|---|---|
| `GET` | `/v1/mine` | `{ skills, tools, dirs }` (`dirs`: where your skills are installed: `~/.claude/skills` if Claude Code is on this machine, `~/.agents/skills` if Pi, OpenCode or Codex are) |
| `POST` | `/v1/mine` | `{ kind: "skill" \| "tool", name, title, body, enabled?, config? }`: creates it, or updates the one of that kind and name. `201` (created) or `200`, with `installed: [{ dir, ok, action \| reason }]` for a skill |
| `PUT` | `/v1/mine/<id>` | The same, to change that one (renaming a skill takes the old one out of your folders) |
| `DELETE` | `/v1/mine/<id>` | Deletes it (a skill also leaves your folders) |
| `GET` | `/v1/mine/tools` | Your tools that are on, whole (with their scripts): what the MCP server offers |

- **A skill** (`name`: lowercase with dashes; `title`: what it does and when to use it; `body`: its instructions in Markdown) is written as `<dir>/<name>/SKILL.md` in each of `dirs`, with the office's mark. Off (`enabled: false`) or deleted, it is taken out. A skill of yours there without the mark is never stepped on (`reason: "exists"`).
- **A tool** (`body`: its script) has `config: { run: "sh" | "bash" | "node" | "python3", params: [{ name, description?, required? }], timeout: 1–600 (seconds, 60 by default), role? }`. Your agents see it as the MCP tool `my_<name>` ([mcp.md](mcp.md)) and run it in the folder they work in: the parameters arrive in order (`$1`, `$2`… in sh/bash, `process.argv.slice(1)` in node, `sys.argv[1:]` in python3) and as `TOOL_<NAME>` variables. In the game it is used by the `role` you chose (otherwise, by what it does), said as "Using your tool “deploy”", with its badge 🧰.
- Agents cannot create or change them (no MCP tool saves one): what runs in every session of yours is only yours to define.

## The weather outside

| Method | Path | Answers |
|---|---|---|
| `GET` | `/v1/weather` | `{ ok, enabled, weather }` |

`weather` is `null` until Open-Meteo's first answer, or if it is off (`DEV_TEAM_OFFICE_WEATHER=off`). Otherwise it is `{ kind, code, clouds, precip, wind, temp, sunrise, sunset, lat, lon, place, source }`:
- `kind`: `clear`, `partly`, `cloudy`, `fog`, `drizzle`, `rain`, `snow` or `storm`.
- `clouds` and `precip`: from 0 to 1.
- `sunrise` and `sunset`: epoch ms.

`GET /v1/weather?office=<id>` gives that office's. It also arrives in the snapshot (`state.weather`) and, when it changes, in `{ type: "weather", weather, office }`. The place is the office's `place`: its `location`, the company's `prefs.city` or, without either, `DEV_TEAM_OFFICE_LOCATION` or the time zone's city.

## The manager's review of a brief (autonomy)

A brief from you (`run` over WebSocket, `POST /v1/run`, `POST /v1/agents/<id>/prompt`) is reviewed first when `prefs.autonomy.clarify` is on (the default): the answer is `{ ok, clarify: { id, status: "reviewing", … } }` and the brief goes to work when the project's agent says it is ready, or after you answer the manager's questions.

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/clarifications?office=<id>` | | `{ ok, clarifications }`: each `{ id, office, target, name, text, status: reviewing \| asking \| sent \| failed \| cancelled, questions, answers, createdAt }` |
| `POST` | `/v1/clarifications/<id>/answer` | `{ answers: [..] }` or `{ skip: true }` (the team decides) | what sending the brief returns, with `clarify` |
| `POST` | `/v1/clarifications/<id>/cancel` | | `{ ok }` |

Over WebSocket: `{ type: "clarify_answer", id, answers?, skip? }` and `{ type: "clarify_cancel", id }`; changes arrive as `{ type: "clarify", clarify }` (and `clarifications` in the snapshot). The office's log gets `clarify` events (`phase`: review, ask, sent, failed, cancelled; the manager's role). `prefs.autonomy.autonomous` (default on) adds the autonomous-mode line to every brief.

**Waiting for you:** a session that waits for your input (a `waiting` event, or a `tool_start` of the agent's question tool) has `status: "waiting"` and `waiting: { text, since, question, role }` until its next event.

## Tasks for the agents

The office also works the other way around: you can send the agent a task.

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/tasks` | | `{ tasks, agents, launchers, defaultCwd, warnings }` (`warnings`: `[{ agent, text }]`, the agents that cannot work as they are; `launchers[].available`: there is a connected agent that can launch) |
| `POST` | `/v1/tasks` | `{ text, agent, session?, mode?: "session" \| "launch", cwd? }` | `{ ok, task }` or `{ ok: false, error }` |
| `GET` | `/v1/tasks/<id>` | | `{ ok, task }`: one task with the output it kept (`output`) and its `result`; `404` if the office does not know it |
| `POST` | `/v1/tasks/<id>/cancel` | | `{ ok }`; also leaves one that was cut short |
| `POST` | `/v1/tasks/<id>/resume` | | `{ ok, task }`: starts a failed task again, with its same id (`cause`: `restart`, `signin`, `credit`, `timeout`, `missing`, `stopped` or `agent`) |
| `POST` | `/v1/tasks/<id>/reply` | `{ text }` or `{ dismiss: true }` | `{ ok, task }`: answers a finished task (one that ended asking you something carries its `question`), and its agent goes on in the new `task`; `dismiss` leaves the question |
| `GET` | `/v1/working` | | `{ ok, tasks }`: what closing the office now would cut |
| `POST` | `/v1/hooks/claude-code` | The hook's JSON | What the office has for that session: `{ task?: { id, text }, pipeline?: { id, pipeline, task }, cancel?: [id] }`. What to do with it is decided by the hook ([`hook.mjs`](../integrations/claude-code/hook.mjs)) |

`agent` is `pi`, `opencode` or `claude-code`. How the task arrives in each case:

| `mode` | Pi / OpenCode | Claude Code |
|---|---|---|
| `session` (default) | Immediately to the connected session. Pi receives it with `pi.sendUserMessage` (as a follow-up if busy) and OpenCode with `client.session.prompt` | Queued. When Claude ends its turn, the `Stop` hook answers `{"decision":"block","reason":"<task>"}` and Claude carries on with it. If the session is free, the hook that waits in the background wakes it with the task |
| `launch` | Inside herdr, the agent in a new (interactive) pane with the task as its prompt. Outside, the office opens `opencode run "<task>"` / `pi -p "<task>"` in `cwd` | Inside herdr, in a new pane. Outside, the office opens `claude -p "<task>" --permission-mode acceptEdits` in `cwd` |

A task's states: `queued` → `sent` → `running` → `done`, `failed` or `cancelled`. A task sent to a session ends with that session's `turn_end`: `done`, or `failed` with the reason in `detail` when the turn ended in an error (the provider refused the model's answer: no balance, a bad key). Pi and OpenCode report that `error` on their `turn_end`; Pi does it once it stops retrying. The task is passed as a single argument, without a shell, so its text is never interpreted as a command.

### Protocol for agents (plugins and extensions)

An agent that wants to receive tasks opens `ws://127.0.0.1:4317/v1/ws` and registers:

```jsonc
→ { "type": "register", "agent": "pi", "session": "pi-1234", "cwd": "/path", "pid": 1234,
    "can": ["task", "pipeline", "compact"], "project": { "dir", "name", "pipelines": [...] } }
   // can be repeated when it changes session
← { "type": "task", "id": "t3", "text": "Add pagination", "session": "pi-1234" }
→ { "type": "task_update", "id": "t3", "status": "accepted" }
   // also done | failed (with error)
← { "type": "task", "id": "t4", "text": "/task bug: …", "command": "task", "args": "bug: …" }
   // a harness command: Pi expands it, OpenCode runs it with session.command
← { "type": "pipeline", "id": "p1", "session": "pi-1234", "pipeline": "feature-tdd", "task": "…" }
→ { "type": "pipeline_update", "id": "p1", "status": "running", "stages": [...] }
← { "type": "pipeline_cancel", "id": "p1" }
← { "type": "compact", "session": "pi-1234", "used": 412000, "at": 400000 }
   // only to those that can: compact the context when free (see Auto-compaction)
```

A registered connection does not receive the office's event broadcast, only its tasks. From a viewer, `{ "type": "task", text, agent, session?, mode?, cwd?, ref? }` creates a task; with `ref`, the server answers with an `ack`.

## Generic event format

```jsonc
{
  "session": "session-id",            // groups the events of one task
  "kind": "tool_start",
  "tool": "Edit",                     // tool_start / tool_end
  "input": { "file_path": "src/App.tsx" },  // decides the character: file_path | filePath | path | command
  "text": "free text",
  "ok": true,                         // tool_end: false if it failed
  "error": "402 Insufficient balance",  // turn_end: the turn ended in an error, and why (the task it was doing fails)
  "role": "frontend",                 // optional: forces the character
  "phase": "red",                     // kind: phase
  "from": "manager",                     // kind: phase, optional
  "todos": [{ "content": "…", "status": "pending|in_progress|completed" }],
  "toolUseId": "…", "agentId": "…", "agentType": "Explore",
  "child": "4321",                    // optional: reported by a subagent with its own process (see below)
  "output": "ℹ pass 3\nℹ fail 1",     // optional, tool_end: what it returned (for a subagent: its pane shows it)
  "pane": "w1:p2",                    // optional: the herdr pane the agent runs in
  "cwd": "/path/to/the/project"
}
```

Everything a subagent does leaves the office with its `subId`: what a subagent with its own process reports
(`child`) and, in Claude Code, the tools that carry an `agent_id` (the ones running inside a subagent).
Its `tool_end` events carry `output` (the end of its commands' output, or of what failed); `subagent_start`
carries the beginning of its `task` and `subagent_end` the beginning of its report (`output`).

**Subagents with their own process** (Pi's: gentle-pi, pi-subagents; and OpenCode's child sessions): each
subagent is another process or session of the agent, with the same integration. It reports to the parent's
session with `child` (its pid or session id). The office links it to the subagent that launched it (by the task
it received, or the oldest open one) and its work is done by that subagent's character. Its `session_start`,
`task`, `turn_end`, `session_end`, `todos` and `done` are its own: they do not change the parent's session. A
`phase` of its own changes the subagent's phase, not the session's turn.

| `kind` | What it represents | In the office |
|---|---|---|
| `session_start` / `session_end` | Opens or closes an agent session | The manager says hello or goodbye |
| `task` | The user's request | The manager reads it at the whiteboard and hands it out |
| `thinking` | The model is thinking | The role on duty thinks 💭 |
| `tool_start` / `tool_end` | A tool starts or ends | The matching role works; if it fails, the bug shows up |
| `subagent_start` / `subagent_end` | A delegated subtask | The manager brings the card; then "✔ Done" |
| `todos` | The agent's task list | The whiteboard's kanban |
| `phase` / `phase_end` | A role takes or releases the turn (see [events-by-role.md](events-by-role.md)) | ▶PHASE label and card handover |
| `dispatch` | A task sent from the office (emitted by the server) | The manager reads it at the whiteboard and hands it out |
| `waiting` | The agent waits for the user | Orange banner; the manager goes to the whiteboard and raises his hand |
| `error` | A general error | The character gets stuck |
| `turn_end` | The agent ends its turn; with `error`, its turn ended in an error (the provider refused the model's answer) | The role on duty says so and goes back to rest. The task sent to that session is `done`, or `failed` with that `error` |
| `compact` | Context compaction | The manager tidies up notes; the context bar shows it as just compacted until the next answer |
| `autocompact` | The office asked the agent to compact (emitted by the server): `via` `agent` \| `pane` \| `manual` \| `failed` | A line in the log |
| `done` | End of the task | Celebration at the table |
| `context` | How full the agent's context is: `context: { used, max }` (tokens). Any event can also carry `context` | The context bar, at the bottom center. It is not logged |
| `resumed` | What a waiting session waited for was answered (emitted by the server when a question on an agent's herdr screen goes) | The session stops waiting for you: the banner goes and the manager lowers his hand. It is not logged |

The office adds a `badge` to each `tool_start`, `thinking` and `subagent_start`: what is being done, as small as it gets (`✏️ cart.js`, `🧪 tests`, `💾 commit`, `🔍 total`, `👥 ex-qa`, `🧰 deploy`). The game draws it over the character until that session's turn ends.

Roles: `manager`, `backend`, `frontend`, `qa`, and the visiting specialists `devops` and `security` (no desk: they come in by the office's door while their work lasts). Backend, frontend and QA come in by the office's door too when there is work of theirs, and leave a while after it ends; the manager is always there. Aliases like `architect`, `arquitecto`, `tester`, `ux`, `sre` or `appsec` are accepted too, and so are the retired roles: `po` and `analyst` are the manager, `tl` is backend, `designer` is frontend.

## WebSocket protocol

On connection, the server sends:

```jsonc
{ "type": "hello", "name": "dev-team-office", "version": "0.6.0", "lang": "en", … }
{ "type": "snapshot", "state": { "sessions": [...], "roles": {...}, "log": [...], "office": {...}, "offices": [...], "prefs": {...}, … } }
```

Each viewer watches **one office** (on connection, the one saved in the settings, or the one in `/v1/ws?office=<id>` without changing the saved one) and receives only that office's data. Then, for each event:

```jsonc
{ "type": "event", "event": { "id", "ts", "kind", "role", "text", "session", "source", "ok", "phase"?, "from"? }, "session": { …summary… }, "office": "main" }
```

After a `reset` a new `snapshot` arrives.

The client can send:

```jsonc
{ "type": "event", "source": "my-agent", "payload": { …event… }, "id": 1 }
{ "type": "chat", "text": "Great job!", "role": "qa", "from": "Fabián" }
{ "type": "poke", "role": "backend" }
{ "type": "command", "action": "demo" | "demo-pi" | "stop-demo" | "reset" }
{ "type": "view", "office": "payments" }           // watch another office: its snapshot arrives (and it is saved)
{ "type": "prefs", "prefs": { "lang": "es" } }     // change general settings
{ "type": "ask", "text": "who is on the tests?", "role": "qa", "id": 2 }  // btw (role, session: optional, as in POST /v1/ask): the ack carries { ask } and the answer arrives as { type: "ask", ask }
{ "type": "order", "text": "add an expiry endpoint to loyalty-core", "id": 3 }  // an order to the manager: right away, to the repository it names (or the project's only one), without the manager's review; the ack carries { target, said } (also POST /v1/messages)
{ "type": "client", "app": "web" }                  // the web page says it reloads itself when `hello` brings another version
```

A browser connection (one that sends an `Origin`) that does not send `client` within 3 s was loaded from an older office: the server sends it `{ "type": "error", "error": "…reload this page…" }`.

Chat, greetings and commands go to the office the viewer is watching.

If the message carries an `id`, the server answers `{ "type": "ack", "id", "ok", "accepted"? }`. That way a client can confirm its event got in.

## Recommended tasks

What there is to do for whoever is free (`server/ideas/`): work that was cut, what the office's own check-up finds, everyday tasks for the repository, and what each plugin offers (its `ideas(office)` hook). No model is asked, except by `more`.

| Method | Path | Body | Response |
|---|---|---|---|
| `GET` | `/v1/ideas?office=<id>&role=<role>` | | `{ ok, office, projects, agents, ideas: [{ id, title, why, role, … }] }`, the most useful first. `projects` and `agents`: how many repositories the department has and how many agent CLIs are installed (with none of either, there is nobody to give it to) |
| `POST` | `/v1/ideas/assign` | `{ id, office?, role? }` | Gives it: it starts right away as a task of the repository's agent. `404` if it is no longer on the list |
| `POST` | `/v1/ideas/dismiss` | `{ id, office? }` | It is not wanted: it is not proposed again |
| `POST` | `/v1/ideas/more` | `{ office? }` | Asks the repository's agent, read-only, for more ideas (it spends that agent's tokens, so only when you ask) |

## The knowledge loop

What the office proposes from the finished work ([curation](curation.md)); nothing is saved until you approve it.

| Method | Path | Response |
|---|---|---|
| `GET` | `/v1/suggestions?office=&status=pending \| approved \| discarded` | `{ ok, suggestions }` |
| `POST` | `/v1/suggestions/<id>/approve` · `/v1/suggestions/<id>/discard` | Saves it (to the archive, or to the instructions it is for) · leaves it, for good |
| `DELETE` | `/v1/suggestions/<id>` | Takes it off the list |
| `GET` | `/v1/work-log?office=&since=<ms>` | `{ ok, work }`: the conclusions of the finished work |
| `DELETE` | `/v1/work-log/<id>` | Forgets one |

## Every route

Straight from the code: each feature is one file in [`server/routes`](../server/routes/index.js). A new route appears here with `node scripts/routes.mjs --write`, and a test says when this is out of date.

<!-- routes: node scripts/routes.mjs --write -->
| Feature | Routes |
|---|---|
| [`system.js`](../server/routes/system.js) | `GET /v1/health`<br>`GET /v1/state`<br>`GET /api/state`<br>`GET /v1/working`<br>`POST /v1/messages`<br>`POST /v1/commands`<br>`GET POST /v1/panes`<br>`POST /v1/herdr/launch` |
| [`events.js`](../server/routes/events.js) | `POST /v1/events`<br>`POST /event`<br>`POST /v1/hooks/claude-code`<br>`POST /v1/hooks/claude-code/permission`<br>`POST /v1/hooks/claude-code/wait`<br>`POST /v1/agents/announce`<br>`GET /v1/projects`<br>`POST /v1/events/<source>`<br>`POST /event/<source>` |
| [`settings.js`](../server/routes/settings.js) | `GET PUT /v1/settings`<br>`GET /v1/settings/export`<br>`POST /v1/settings/import`<br>`POST /v1/reset`<br>`GET /v1/weather`<br>`GET /v1/places` |
| [`offices.js`](../server/routes/offices.js) | `GET POST /v1/offices`<br>`POST /v1/standup`<br>`GET /v1/characters`<br>`PUT /v1/projects/instructions`<br>`GET POST /v1/areas`<br>`GET PUT PATCH DELETE /v1/offices/<id>`<br>`POST /v1/offices/<id>/standup`<br>`GET /v1/offices/<id>/narrate`<br>`GET POST /v1/offices/<id>/retro`<br>`GET PUT /v1/characters/<role>`<br>`PUT DELETE /v1/areas/<id>` |
| [`agents.js`](../server/routes/agents.js) | `GET POST /v1/agents`<br>`POST /v1/agents/detect`<br>`GET /v1/launchers`<br>`POST /v1/instructions`<br>`POST /v1/prompt`<br>`POST /v1/briefs`<br>`POST /v1/run`<br>`GET /v1/clarifications`<br>`GET /v1/prompts/history`<br>`GET /v1/agents/<id>/mcp`<br>`POST /v1/agents/<id>/team`<br>`GET PUT PATCH DELETE /v1/agents/<id>`<br>`POST /v1/agents/<id>/prompt`<br>`POST /v1/clarifications/<id>/answer`<br>`POST /v1/clarifications/<id>/cancel` |
| [`tasks.js`](../server/routes/tasks.js) | `GET POST /v1/tasks`<br>`GET POST /v1/pipelines`<br>`POST /v1/ask`<br>`GET /v1/asks`<br>`GET /v1/tasks/<id>`<br>`POST /v1/tasks/<id>/cancel`<br>`POST /v1/tasks/<id>/resume`<br>`POST /v1/tasks/<id>/reply`<br>`POST /v1/pipelines/<id>/cancel`<br>`POST /v1/pipelines/<id>/update`<br>`POST /v1/asks/<id>/react` |
| [`waiting.js`](../server/routes/waiting.js) | `GET /v1/prompts`<br>`GET /v1/services`<br>`POST /v1/prompts/<id>/answer`<br>`GET /v1/services/<id>/log`<br>`POST /v1/services/<id>/terminal` |
| [`ideas.js`](../server/routes/ideas.js) | `GET /v1/ideas`<br>`POST /v1/ideas/assign`<br>`POST /v1/ideas/dismiss`<br>`POST /v1/ideas/more` |
| [`directives.js`](../server/routes/directives.js) | `GET POST /v1/directives`<br>`POST /v1/directives/plan`<br>`POST /v1/impact/answers`<br>`POST /v1/orders`<br>`POST /v1/handoff`<br>`GET /v1/directives/<id>`<br>`POST /v1/directives/<id>/cancel`<br>`POST /v1/systems/<id>/brief` |
| [`map.js`](../server/routes/map.js) | `GET /v1/map`<br>`GET /v1/architecture`<br>`GET POST /v1/resources`<br>`GET /v1/resources/explain`<br>`POST /v1/components`<br>`GET POST /v1/relations`<br>`POST /v1/relations/explore`<br>`GET POST /v1/systems`<br>`POST /v1/systems/suggest`<br>`PUT DELETE /v1/resources/<id>`<br>`DELETE /v1/components/<id>`<br>`DELETE /v1/relations/<id>`<br>`PUT DELETE /v1/systems/<id>` |
| [`archive.js`](../server/routes/archive.js) | `GET POST /v1/knowledge`<br>`GET /v1/knowledge/search`<br>`POST /v1/knowledge/import`<br>`GET /v1/knowledge/gaps`<br>`POST /v1/knowledge/generate`<br>`GET /v1/archive/schema`<br>`POST /v1/archive/items`<br>`GET /v1/archive/index`<br>`POST /v1/archive/reindex`<br>`GET /v1/suggestions`<br>`GET /v1/work-log`<br>`POST /v1/knowledge/gaps/<id>/resolve`<br>`POST /v1/knowledge/<id>/incorporate`<br>`POST /v1/knowledge/<id>/install`<br>`GET PUT PATCH DELETE /v1/knowledge/<id>`<br>`POST /v1/suggestions/<id>/approve`<br>`POST /v1/suggestions/<id>/discard`<br>`DELETE /v1/suggestions/<id>`<br>`DELETE /v1/work-log/<id>` |
| [`experts.js`](../server/routes/experts.js) | `GET POST /v1/experts`<br>`GET /v1/experts/suggest`<br>`GET POST /v1/mine`<br>`GET /v1/mine/tools`<br>`PUT DELETE /v1/experts/<id>`<br>`POST /v1/experts/<id>/run`<br>`GET /v1/skills/<name>`<br>`PUT DELETE /v1/mine/<id>` |
| [`loops.js`](../server/routes/loops.js) | `GET POST /v1/loops`<br>`POST /v1/loops/draft`<br>`POST /v1/loops/report`<br>`GET PUT DELETE /v1/loops/<id>`<br>`POST /v1/loops/<id>/pause`<br>`POST /v1/loops/<id>/resume`<br>`POST /v1/loops/<id>/skip`<br>`POST /v1/loops/<id>/tick`<br>`POST /v1/loops/<id>/criteria`<br>`POST /v1/loops/<id>/steps`<br>`POST /v1/loops/<id>/mark` |
| [`plugins.js`](../server/routes/plugins.js) | `GET /v1/plugins`<br>`GET /v1/plugins/tools`<br>`GET POST /v1/works`<br>`GET /v1/works/next`<br>`PUT /v1/plugins/<id>`<br>`DELETE /v1/plugins/<id>/data`<br>`POST /v1/plugins/tools/<name>`<br>`GET POST /v1/plugins/<id>/personas`<br>`PUT DELETE /v1/plugins/<id>/personas/<slug>`<br>`GET PUT /v1/plugins/<id>/personas/<slug>/mine`<br>`POST /v1/plugins/<id>/brief`<br>`GET POST PUT PATCH DELETE /v1/plugins/<id>/api`<br>`GET POST PUT PATCH DELETE /v1/plugins/<id>/api/<rest>`<br>`GET /plugins/<id>/<file>`<br>`GET PATCH DELETE /v1/works/<id>`<br>`POST /v1/works/<id>/tell`<br>`POST /v1/works/<id>/deliver`<br>`POST /v1/works/<id>/answer`<br>`POST /v1/works/<id>/cancel`<br>`POST /v1/works/<id>/react`<br>`POST /v1/works/<id>/seen`<br>`GET /v1/works/<id>/files/<n>` |
| [`crew.js`](../server/routes/crew.js) | `GET POST /v1/crew`<br>`GET /v1/crew/sdk`<br>`POST /v1/crew/cast`<br>`POST /v1/crew/try`<br>`GET POST /v1/bodies`<br>`GET DELETE /v1/crew/<id>`<br>`POST /v1/crew/<id>/hire`<br>`POST /v1/crew/<id>/rest`<br>`POST /v1/crew/<id>/work`<br>`POST /v1/crew/<id>/undo`<br>`POST /v1/crew/<id>/original`<br>`POST /v1/crew/<id>/run`<br>`PUT /v1/crew/<id>/body`<br>`POST /v1/alerts/<id>/done`<br>`POST /v1/alerts/<id>/accept`<br>`DELETE /v1/bodies/<id>`<br>`GET /bodies/<id>.glb` |
| [`workshop.js`](../server/routes/workshop.js) | `GET /v1/drafts`<br>`POST /v1/drafts/<id>/build`<br>`POST /v1/drafts/<id>/on`<br>`DELETE /v1/drafts/<id>`<br>`PUT DELETE /v1/keys/<plugin>/<key>` |
| [`sources.js`](../server/routes/sources.js) | `GET POST /v1/sources`<br>`GET /v1/antenna`<br>`GET PUT DELETE /v1/sources/<id>`<br>`POST /v1/sources/<id>/plug`<br>`POST /v1/sources/<id>/unplug`<br>`GET POST /v1/sources/<id>/read`<br>`POST /v1/antenna/requests/<id>/accept`<br>`POST /v1/antenna/requests/<id>/discard` |
| [`models.js`](../server/routes/models.js) | `GET /v1/intelligence`<br>`POST /v1/intelligence/test`<br>`GET /v1/narrator`<br>`POST /v1/narrator/test`<br>`POST /v1/advise`<br>`POST /v1/triage` |
| [`activity.js`](../server/routes/activity.js) | `GET POST /v1/activity` |
| [`e2e.js`](../server/routes/e2e.js) | `GET POST /v1/e2e`<br>`GET DELETE /v1/e2e/<id>`<br>`GET /v1/e2e/<id>/<test>/frame\|video\|shot`<br>`GET /v1/e2e/<id>/<test>/frame\|video\|shot/<n>` |
| [`addons.js`](../server/routes/addons.js) | `GET /v1/engines`<br>`POST /v1/engines/scan`<br>`GET /v1/themes`<br>`POST /v1/themes/scan`<br>`GET POST /v1/marketplaces`<br>`PUT /v1/engines/<id>`<br>`GET /engines/<id>/<file>`<br>`PUT /v1/themes/<id>`<br>`GET /themes/<id>/<file>`<br>`DELETE /v1/marketplaces/<id>`<br>`POST /v1/marketplaces/<id>/update`<br>`POST /v1/marketplaces/<id>/install` |
| [`orgs.js`](../server/routes/orgs.js) | `GET POST /v1/organizations`<br>`GET PATCH DELETE /v1/organizations/<id>`<br>`POST /v1/organizations/<id>/members`<br>`PATCH DELETE /v1/organizations/<id>/members/<character>` |
| [`guests.js`](../server/routes/guests.js) | `GET POST /v1/invitations`<br>`PATCH DELETE /v1/invitations/<id>`<br>`POST /v1/invitations/<id>/link`<br>`POST /v1/invitations/<id>/close`<br>`POST /v1/invitations/asks/<id>/accept\|decline`<br>`GET POST /g/<path>` |
| [`peers.js`](../server/routes/peers.js) | `GET POST /v1/peers`<br>`PATCH DELETE /v1/peers/<id>` |
| [`apps.js`](../server/routes/apps.js) | `GET POST /v1/apps`<br>`GET /v1/apps/sdk`<br>`POST /v1/apps/make`<br>`GET DELETE /v1/apps/<id>`<br>`POST /v1/apps/<id>/on`<br>`POST /v1/apps/<id>/off`<br>`POST /v1/apps/<id>/run`<br>`GET DELETE /v1/app-runs/<id>`<br>`POST /v1/app-runs/<id>/accept`<br>`POST /v1/app-runs/<id>/cancel`<br>`POST /v1/app-runs/<id>/again`<br>`POST /v1/app-runs/<id>/seen` |
| [`screens.js`](../server/routes/screens.js) | `GET /v1/screens`<br>`GET PUT /v1/screens/<character>`<br>`POST /v1/screens/<character>/propose` |
| [`space.js`](../server/routes/space.js) | `GET /v1/space` |

**WebSocket messages (`type`):** `event`, `register`, `task_update`, `pipeline_update`, `task`, `task_cancel`, `order`, `brief`, `run`, `clarify_answer`, `clarify_cancel`, `directive`, `directive_cancel`, `pipeline_start`, `pipeline_cancel`, `standup`, `ask`, `chat`, `poke`, `command`, `view`, `prefs`, `client`.
<!-- /routes -->

## Examples

```bash
# HTTP
curl -s localhost:4317/v1/events/my-agent -H 'content-type: application/json' \
  -d '{"session":"s1","kind":"phase","role":"qa","phase":"red","text":"2 tests fail"}'

# Unix socket
curl -s --unix-socket ~/.dev-team-office/office.sock http://localhost/v1/state

# From the CLI itself
dev-team-office send tool_start --tool Edit --file src/components/Nav.tsx --source my-agent
dev-team-office send chat --text "Go team!"
```

```python
# Python, standard library only
import json, urllib.request
req = urllib.request.Request("http://127.0.0.1:4317/v1/events/my-agent",
    data=json.dumps({"session": "py", "kind": "task", "text": "Migrate to Postgres"}).encode(),
    headers={"content-type": "application/json"})
print(urllib.request.urlopen(req).read())
```

```js
// Node: listen to everything that happens in the office
const ws = new WebSocket('ws://127.0.0.1:4317/v1/ws');
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.type === 'event') console.log(m.event.role, m.event.kind, m.event.text);
});
```

## Security

- **Localhost only.** By default it listens on `127.0.0.1`. `--host 0.0.0.0` exposes it on the network, has no built-in authentication and is your responsibility: put it behind your own authenticated proxy or tunnel.
- **Browsers.** Requests and WebSocket connections with an `Origin` from another site, and `Host` headers that are not local (DNS rebinding), are rejected. So an open web page cannot read what your agent does or inject events. Non-browser clients (curl, hooks, plugins) send no `Origin` and are not affected.
- **Unix socket.** Created with `0600` permissions inside `~/.dev-team-office/` (`0700`).
- **Plugins and tools are code.** Plugins, MCP servers, agents and your own tools run with your user's permissions. Only install and configure what you trust.
- **Terminal.** The terminal interface strips control characters from event texts, so an event cannot inject escape sequences.
- **Size.** A body can weigh at most 16 MB, because Claude Code's `PostToolUse` includes the tool's full output.
