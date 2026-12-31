# Data sources: the switch

**English** · [Español](sources.es.md)

A **data source** is somewhere data lives: a database, a REST API, a command, an MCP server, a file; or an **antenna**, through which Claude Duet and your remote sessions reach the office. The office plugs it into its **network switch**, on the office's back wall, and from then on whoever you let use it can read it: the agents, the plugins' actions, and you. Reading it gives its data **raw**, as it comes; what is done with it is up to you and to whoever reads it. The office only plugs the cable in and carries what comes through it.

## The switch

Each source is a **cable** in one of the switch's ports, colored by its kind:

- **Plugged in**, the cable goes down into the duct and its LED is on. It **blinks** while data goes through (someone read it), and turns **red** if its last read failed.
- **Unplugged**, the cable hangs loose below its port, swaying. Nobody can read it, but it keeps its configuration.

Click the switch (or press `n`) to open it: its front shows a port per source, and **a click on a port plugs or unplugs it**. Below, a card per source: its kind, the department it is for, who it is shared with, how its last read went, the variables it needs (set or not), and its buttons: 📖 **Read** (a preview of what it gives), **Change** and **Remove**. **+ New cable** adds one.

## Kinds

| Kind | What it reads | Its fields |
|---|---|---|
| 🗄 **SQLite** | A SQLite file, opened **read-only**, with a query | `file`, `query` |
| 🌐 **REST API / URL** | A `GET` or `POST` to a URL (JSON, CSV or text) | `url`, `method`, `headers` (one per line), `body` |
| ⌨ **A command** | What a program prints: `psql`, `mysql`, any CLI. It runs **without a shell** (no pipes, no `;`) | `command`, `args` (one per line), `format` (`text`, `csv` or `json`) |
| 🧩 **An MCP server** | A tool of an MCP server (Streamable HTTP or stdio); without a tool, its list of tools | `url` or `command` + `args`, `tool`, `arguments` (JSON) |
| 📄 **A file** | A CSV, JSON or text file | `path` |
| 📡 **An antenna** | A relay on the internet that Claude Duet and remote sessions reach ([below](#the-antenna-claude-duet-and-remote-sessions)) | `url`, `key` |

**Postgres and MySQL** are commands: the form has their presets, with the connection in a variable (`psql ${DATABASE_URL} --csv -c "SELECT …"`, `mysql --defaults-extra-file=${MYSQL_DEFAULTS} --batch -e "SELECT …"`). The office brings no database driver: it uses the CLI you already have, or an MCP server for that database. A plugin can bring **kinds of its own** ([Plugins](plugins.md#writing-your-own): its `sources` hook).

**What one read gives at most:** 256 KB or 500 rows, in 15 seconds; past that it is cut (`truncated: true`) or it fails with a time-out.

## Keys never go in the database

A secret is written as **`${VARIABLE}`** (`Authorization: Bearer ${ACME_TOKEN}`, `${DATABASE_URL}`), and the office takes its value from its environment **only when it reads**. A source whose config writes a secret as it is (a header such as `Authorization`, a field named `…token` or `…password`, a password in a URL) is refused. The card says which variables a source needs and whether they are set in the office's environment. Nothing a source reads is stored: only whether its last read went well, and when.

## Who reads it

Every source is for **a department** (or all of them) and says who may read it:

- **The agents** (`share.agents`): every brief to that department carries a 🔌 line with the sources it can read, and the agent reads them with the MCP tools `list_sources` and `read_source`. It uses them as input for what its brief asks.
- **The plugins** (`share.plugins`): their actions read them with `ctx.sources.read(id, query)`, as raw input ([Plugins](plugins.md)).
- **You**, always: 📖 Read in the switch, or `GET /v1/sources/<id>/read`.

A source that is unplugged, or not shared with whoever asks, says so instead of reading.

## The antenna: Claude Duet and remote sessions

An **antenna** (📡, kind `relay`) is a cable to a small **relay on the internet**: what runs outside your machine reaches your office through it, without opening any port on your machine. The office connects to the relay from the inside (outbound), and the relay holds what arrives until the office takes it.

- **Claude Duet** (or any MCP client) connects to the relay as a **remote MCP connector**, with four tools:
  - `office_status`: what the office is doing (the office tells the relay every 30 s);
  - `office_report`: Duet tells the office what it did ("I answered the client's email"), and it shows in the log;
  - `office_request`: Duet asks the office for a piece of work. **Nothing runs by itself**: the request waits in the switch, its port blinks amber, and you **accept** it (the manager sends it where it goes, like the whiteboard's «New request») or **discard** it;
  - `office_request_status`: whether you accepted or discarded it.
- **Remote Claude Code sessions** (in the cloud) send their hooks' events to the relay, and the office shows them like any local session.
- **The people you invite** come in here to the page of the characters you picked ([inviting](guests.md)). With nobody invited, the relay has no such door.

**Set it up:**

1. Make its keys: `dev-team-office relay keys --url https://your-relay` prints three keys (one for the office, one for the connector, one for the events) and where each goes. Keep them as secrets, never in a repository.
2. Run the relay on a machine on the internet with Node ≥ 22, with its three keys in its environment: `dev-team-office relay` (`--port`, or `PORT`; 8787 by default). Put it **behind HTTPS** (your proxy or your platform). It keeps everything in memory, for a day at most: run a single instance.
3. In the office: set `DTO_RELAY_OFFICE_KEY` in its environment, and in the switch add a cable «An antenna» with the relay's URL and the key `${DTO_RELAY_OFFICE_KEY}`. Plugged in, it connects; unplugged, it lets go.
4. In Claude Duet (or claude.ai › Connectors › Add custom connector): the URL `https://your-relay/m/<connector key>`.
5. For remote Claude Code sessions: the repository enables the dev-team-office plugin, and the session's environment (the cloud environment's variables, never the repository) has `DEV_TEAM_OFFICE_URL=https://your-relay/e/<events key>`. The plugin's hook posts there, and the relay accepts only the event routes.

A wrong key gets the same answer as a path that does not exist, and the relay never logs a path (it carries a key). 📖 Read on an antenna shows what the relay holds, raw.

| Method | Path | Answers |
|---|---|---|
| `GET` | `/v1/antenna` | `{ ok, requests: [{ key, source, id, text, project, from, at }], connected: [source id] }` |
| `POST` | `/v1/antenna/requests/<key>/accept` · `/discard` | `{ ok, status: accepted \| discarded, target? }`. Accepted with nowhere to go, `400` with why, and it keeps waiting |

Live: `{ type: "antenna", requests }` when one arrives or is decided.

## The API

| Method | Path | Body | Answers |
|---|---|---|---|
| `GET` | `/v1/sources?office=<id>` | | `{ ok, sources, kinds, presets }`: the sources (of that department and the ones for all), and each kind with its `fields` |
| `POST` | `/v1/sources` | `{ id?, name, kind \| preset, config, office?, share?: { agents, plugins }, note?, plugged? }` | `201 { ok, source }`. `400` if a field is missing or a secret is written as it is |
| `GET` · `PUT` · `DELETE` | `/v1/sources/<id>` | `PUT`: what changes | `{ ok, source }` |
| `POST` | `/v1/sources/<id>/plug` · `/unplug` | | `{ ok, source }`: its cable plugged in or hanging |
| `GET` · `POST` | `/v1/sources/<id>/read` | `POST`: a query for its kind (`query`, `params`, `args`, `tool`, `arguments`, `body`) | `{ ok, type, data, rows?, truncated? }`, or `{ ok: false, error }` |

Live, whoever watches the office gets `{ type: "sources", sources }` when one changes and `{ type: "source-read", id, ok, by }` when one is read (the LED that blinks).
