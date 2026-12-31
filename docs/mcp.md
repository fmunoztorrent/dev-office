# The MCP server

**English** · [Español](mcp.es.md)

`dev-team-office mcp` is an [MCP](https://modelcontextprotocol.io) server over stdio (JSON-RPC 2.0, one
message per line; protocol versions 2024-11-05 to 2025-11-25). It gives any agent with MCP the tools to
work with the office without knowing its API: register projects, see what each one brings, report which
phase it is in and send work to another agent.

`dev-team-office setup` registers it by itself in Claude Code, Codex, OpenCode, Pi, Gemini CLI and Cursor.
This page explains what it does and how to register it by hand in another client.

## Tools

| Tool | Arguments | What it does |
|---|---|---|
| `join_office` | `path?`, `office?`, `name?`, `harness?`, `open?`, `team?` | **Everything in one step** to add a project to the game: starts the office if it is not running, registers the repo root (the folder with `.git` that contains `path`) with the calling agent, teaches its session which subagent is which character, and returns the URL and the team (`team`: each subagent with its `role`, its character and how it was inferred: `declared`, `name` or `description`). The roles of the `team` pack (`example` by default; `none`: none) that no subagent of the agent covers (neither in the project nor in its user folder) get their **skill** in the project, in the folder its agent reads, and are reported in `given` (`{ as: 'skills', team, dir, files, skills, whole, fresh }`; `whole`: it had none; `fresh`: the skills folder did not exist). The role subagents the office installed before do not count, and are listed in `legacy` (never removed). Idempotent |
| `office_status` | — | Is it running? URL, version, offices, registered projects and open sessions |
| `office_start` | `open?` | Starts it in the background if it is not running (`dev-team-office serve`, log in `~/.dev-team-office/office.log`) and returns the URL; with `open`, opens the browser |
| `detect_project` | `path?` | What a folder brings: harnesses, entries (pipelines, commands, prompts) and each subagent's role (`roles`, `roleIssues`) |
| `register_project` | `path?`, `harness?`, `name?`, `office?`, `instructions?` | Registers the folder with the CLI that serves it. `harness` defaults to the client's (by its `clientInfo.name`); `office` is looked up by id or name and created if it does not exist. Idempotent |
| `list_projects` | `office?` | The registered projects |
| `update_project` | `id`, `name?`, `path?`, `harness?`, `office?`, `instructions?` | Changes a project; `instructions` (how to work with it) go on top of every brief, pipeline and question to its folder |
| `remove_project` | `id` | Removes it from the registry (its files are not touched) |
| `list_offices` | — | The departments (offices: teams or domains), with their instructions |
| `create_office` | `name`, `kind?`, `timezone?`, `location?`, `instructions?` | A new department, with its IANA zone (time, daylight and weather) and how to work there. `kind`: `dev` (the default), `research` (R&D: papers) or `marketing` (social media and images, with the tools of ⚙ › Plugins); the last two come with their folder, agent, skills, connectors and experts |
| `update_office` | `id`, `name?`, `timezone?`, `location?`, `instructions?`, `autonomy?` | The departments maintainer: changes a department (`autonomy`: `guided`, `balanced`, `autonomous`, or empty for the company's) |
| `get_instructions` | `path?` | How to work with a project folder: its department's instructions and its own (the same that go on top of every brief to it) |
| `report_activity` | `kind`, `text?`, `role?`, `phase?`, `from?`, `todos?`, `level?`, `roles?`, `cwd?` | With `task`, `level` (`simple` · `substantial` · `critical`) is the [development flow's level](work.md#the-development-flow-by-level). `task` · `phase` · `phase_end` · `todos` · `waiting` · `error` · `turn_end` · `done` · `chat` · `agent_roles`. It does not fail without an office: it returns `delivered: false` |
| `send_task` | `project` (id or path), `text`, `entry?`, `newSession?` | Sends a prompt to a registered project's agent, through an entry of its harness |
| `list_characters` | `office?` | **Who is who:** every character, what they do and when they show up (the team, the visiting specialists, the plugins' personas and the experts); for a persona, also what you can ask for, what it can start from and whether an agent does the work |
| `send_brief` | `text`, `office?`, `agent?`, `model?` | **The whiteboard's New request:** the manager decides which project it goes to (the first one it names, the only one or, naming none, the ones its words reach: several are a directive) and may ask first. For several projects by name, `send_directive`. It puts a real agent to work |
| `ask_character` | `character` (id or name), `text?`, `action?`, `from?`, `count?`, `office?` | Asks any character for something, with your words in `text`: also the ones you created (`crew:…`). A plugin's persona has actions too (`image` from Valentina, `draft` from Tomás…). To chain, `from` is a finished work (`w-…`) or an archive entry (`k…`). Their tools can spend your credits, and Tomás's can publish on your networks |
| `follow_request` | `id?`, `office?` | How what you sent is going: a brief under review (`c…`), a task (`t…`), a directive (`d…`) or a work (`w-…`), with its questions or its result. Without `id`, what waits for your answer, what is in progress and what ended last. Works are kept; the rest is gone when the office restarts |
| `answer_questions` | `id` (`c…` or `w-…`), `answers` \| `skip` | Your answers to the manager's questions, or to a character's about their work, in order (or `skip`: the team decides). The brief goes to work |
| `cancel_request` | `id` | Stops a brief under review, a task, a directive or a work in progress. What the agent already changed stays, and a task an open session already took cannot be stopped from here |
| `list_agents` | | The agent CLIs installed on this machine (Claude Code, OpenCode, Pi, Codex) and the models each offers |
| `relay_instruction` | `text`, `agent`, `model?`, `project?`, `cwd?`, `title?`, `mode?`, `timeout?` | Relays an instruction to the agent and model you pick (`POST /v1/instructions`); the agent must be installed here. `mode: "work"` (default): it works on it in a new session. `mode: "answer"`: you wait and get its answer as text (read-only, no project context) |
| `open_pane` | `command?` \| `agent?` + `prompt?`, `role?`, `title?`, `direction?` | Inside herdr: opens a pane with an activity and tells the office |
| `map_impact` | `text`, `offices?`, `projects?`, `systems?`, `think?` | Before a directive: the departments, projects, components and infrastructure (queues, topics, databases, third-party APIs, schedulers…) an order touches (by what it names, plus the ones you pick), and what it names that is not on the map. With `think`, the model chosen in the office (⚙ › Models) adds how each repo is touched and what the words missed (it waits for it). Read-only |
| `declare_resource` | `kind`, `name`, `tech?`, `location?`, `how?`, `notes?` | Puts on the company's map the infrastructure the agent's project uses or created (a queue, a topic, a database, a cache, storage, another team's service, a third-party API, a scheduler, a repository the office does not have): where it lives and how this folder's project uses it (`how`: uses, publishes, consumes, reads, writes, calls, schedules, owns). A brief that asks to create infrastructure (🆕) asks for it once it exists |
| `send_directive` | `text`, `title?`, `offices?` (ids or names, or `["all"]`), `systems?` (their artifacts, in order: see list_systems), `projects?` (ids or paths), `answers?` | **The map room's orders:** one order for several offices or projects. It goes to the projects its impact map finds (and the ones picked). If it names something that is not on the map ("the notifications service"), it is not sent: the tool lists the questions, the agent asks the user and calls it again with `answers: [{ name, action, project?, path?, where?, harness?, office?, kind?, how?, department? }]` (a component: `exists`, `create`, `repo` — a repository of its own at `where`, a folder or a URL —, `newRepo` — created empty at `where` —, `resource`, `department` or `ignore`; infrastructure: `exists` — where it lives, and who uses it — , `create` — by `project` — or `ignore`). Each project's agent gets a brief with its part (it starts with 🏛) and the components it touches (and the new ones to create); the office follows each part and, when all end, archives the minutes. A department that does not exist yet is an error that says how to create it (`create_office`) |
| `list_directives` | — | The latest directives, how each project is doing, and what each office is doing right now |
| `daily` | `office?`, `all?` | The daily on demand, to tell the user the latest: what each character did since the previous daily, what they are on now, what waits for the user and what is still open (in the office's language). It gathers the team at the table and saves the minutes; `all`: every department |
| `search_knowledge` | `query?`, `kind?`, `limit?` | **The archive (its knowledge base):** with a question, the passages that answer it (from the agent's project, its department and the company), each with an id like `[k12§3]` to cite, plus the glossary terms involved; a question with no answer is recorded as a gap. Without a question (or with `kind`), the entries. Works with the office off too (words only) |
| `get_knowledge` | `id` (or a citation like `k12§3`) or `name` | An entry whole |
| `get_knowledge` | `id` \| `name` + `kind?` | An entry whole (a skill or connector also by its name). It counts as a read |
| `list_sources` | — | **The switch's [data sources](sources.md)** the user plugged in and shares with agents: their ids, names and kinds |
| `read_source` | `id`, `query?` | Reads one: its data raw (JSON, rows, CSV or text; 256 KB / 500 rows at most). An unplugged one, or one not shared with agents, says so |
| `save_knowledge` | `kind`, `title`, `body?`, `name?`, `tags?`, `office?`, `command?` + `args?` \| `url?`, `proposals?`, `excerpt?`, `imagePrompt?`, `origin?`, `id?` | Saves a note, decision, doc, skill (`name`, `title`: what it does and when to use it, `body`: its instructions), connector (`name`, `command`/`args` or `url`; no secrets) paper (R&D: `proposals: [{ target: "company" \| a department \| a project folder, text }]`, which the user incorporates into the instructions) or article (R&D, for readers outside: `excerpt`, `imagePrompt` and its key conclusions as `proposals`). A doc that came from a URL (a video's transcript) carries it as `origin`. The same `name` (or `id`) updates it. Works with the office off too |
| `add_to_archive` | `items: [item]` (up to 200) | **The archive's standard way in**: items of any kind, with their content as `body`, a `file` or a URL to `fetch`; the same kind and `origin` again updates its entry instead of duplicating it. Each item answers on its own. The same shape as `POST /v1/archive/items` (its JSON Schema: `GET /v1/archive/schema`) |
| `youtube_search` | `topic`, `all_youtube?` | *(the YouTube researcher plugin, while it is on)* Videos about a topic in the user's playlists, the closest first: title, channel, duration, when, URL and whether its transcript is already in the archive. With `all_youtube`, in all of YouTube: only if the user asked for it |
| `youtube_videos` | `playlist?` | *(the YouTube researcher plugin, while it is on)* Without `playlist`, the user's YouTube playlists (needs their sign-in, ⚙ › Plugins › YouTube); with one (URL or id), its videos: id, title, duration, whether it has captions and whether its transcript is already in the archive, and the playlist's tag |
| `import_youtube` | `url` \| `videos`, `lang?`, `office?`, `refresh?` | *(the YouTube researcher plugin)* A playlist's or a video's transcripts into the archive, from their captions (free): one doc each, with its URL and the tags `youtube`, `transcript`, `playlist-<id>`. The videos without captions come back with their minutes: transcribe them with `TOOLS.md` › Transcribe |
| `get_activity` | `days?` | The activity log: the work by department (turns, hours, how many ended badly), which roles, experts and plugins worked and with which tools, what the user used of the office and never touched, and the office's model calls. Never a prompt or a command |
| `list_teams` · `install_team` | `team`, `harness`, `project?` | The team packs: `join_office` gives their skills; `install_team` installs them as subagents, one per role, for Pi, Claude Code, OpenCode or Codex |
| `list_systems` | — | **The systems:** each product and its artifacts (repo or component, kind, what it uses, shared or not), the order a change goes in and its team |
| `get_architecture` | — | **The company's architecture:** each department with its repositories and their components, each repository's internal modules and what imports what, each project with what uses what and the order a change goes in, the infrastructure with who publishes, consumes, reads or calls it, and a review of what deserves a look (a queue nobody consumes, a repository in no project…). Read it before a change that crosses repositories. Also with the office off |
| `tell_office` | `work`, `say`, `text`, `options?` | While you do a work (`work: "w-…"`), how you talk with the office: `progress`, `ask` (one question, and you end your turn: the answer comes to you) or `fail`. [More](characters.md#asking-them-something-and-how-they-answer) |
| `deliver_work` | `work`, `text`, `title?`, `files?`, `data?`, `next?`, `character?` | When your brief carries `work: "w-…"`, it is a plugin persona's work (a post, images, an article…): deliver it with this, its text as Markdown, its files (absolute paths inside your folder: the images) and its data (the channels you read, what you published). The next persona gets it as her input. [More](plugins.md#one-plugins-work-is-the-next-ones-input) `next`: up to 3 things the user may want to ask after it, as buttons |
| `get_work` | `work` | A work whole (its text, files and data): the source your brief cut short. Read-only |
| `handoff` | `text` | When your brief is part of a system and other artifacts use yours (its header says "used by …"): what they need to know (what changed in what you expose: endpoints, shapes, types, events, how to try it). Their briefs carry it; they go after yours |
| `loop_report` | `results: [{ criterion, met, note? }]`, `loop?`, `step?` | When your brief starts with 🔁 it is a step of a **project loop**: check each numbered criterion for real (run its command if it has one) and report all of them. The loop moves to its next step only when every one is met; otherwise the step comes back with what is missing |
| `list_loops` | — | **The project loops:** each one's steps and criteria, which step is going, how each criterion is (✅ ❌ ❔) and whether its project is working or idle |
| `my_<name>` | the tool's parameters | **The user's own tools** (⚙ › Mine, [api.md](api.md#yours-private-skills-and-your-own-tools)): each one that is on is a tool of its own, with its description and parameters. It runs in the agent's folder and answers its output and exit code (an error if it is not 0 or it ran out of time). Works with the office off too (it reads the database) |
| `list_my_tools` · `run_my_tool` | — · `name`, `args?` | The user's tools, and running one by name: also one added after the session started (the tool list is read when the agent connects) |

Results are text: a line to read and, below it, the JSON with the data.

**Which session?** `report_activity` does not need the session id: the event carries the folder (`cwd`) and
the office joins it with that folder's most recent session (the one its hook reports). If the environment
has `DEV_TEAM_OFFICE_SESSION` or `CLAUDE_CODE_SESSION_ID`, that one is used. `DEV_TEAM_OFFICE_OFFICE` sets the
office.

**With the office off**, `register_project`, `create_office` and friends write to the SQLite database
(`~/.dev-team-office/office.db`); when the office opens, they are there.

## Prompts

| Prompt | Arguments | What it does |
|---|---|---|
| `join` | `office?` | Asks the agent to call `join_office` and show you the URL, the project and the team. In Claude Code it is the `/mcp__dev-team-office__join` command; in other clients, whichever shows their prompts |

The same from the terminal: `dev-team-office join [path] [--agent <cli>] [--office <office>] [--team <pack>|--no-team] [--open]`. In Pi, `/office`.

## Registering it by hand

`setup` uses a stable launcher that remembers which Node to use: `~/.dev-team-office/bin/dev-team-office`.
With it, in any client the server is `<launcher> mcp`.

**Claude Code**

```bash
claude mcp add --scope user dev-team-office -- ~/.dev-team-office/bin/dev-team-office mcp
```

**Codex** (`~/.codex/config.toml`)

```toml
[mcp_servers.dev-team-office]
command = "/Users/your-user/.dev-team-office/bin/dev-team-office"
args = ["mcp"]
startup_timeout_sec = 20
```

**OpenCode** (`~/.config/opencode/opencode.json`)

```json
{ "mcp": { "dev-team-office": { "type": "local", "command": ["/Users/your-user/.dev-team-office/bin/dev-team-office", "mcp"], "enabled": true } } }
```

**Pi** (`~/.pi/agent/mcp.json`: Pi 1.x's own MCP and pi-mcp-adapter read the same file), **Antigravity** (`~/.gemini/config/mcp_config.json`), **Gemini CLI** (`~/.gemini/settings.json`), **Cursor** (`~/.cursor/mcp.json`), **Claude Desktop** and others with `mcpServers`:

```json
{ "mcpServers": { "dev-team-office": { "command": "/Users/your-user/.dev-team-office/bin/dev-team-office", "args": ["mcp"] } } }
```

As a **Claude Code plugin** nothing is needed: the plugin brings the server (`node ${CLAUDE_PLUGIN_ROOT}/bin/dev-team-office.js mcp`).

## Environment variables

| Variable | What for |
|---|---|
| `DEV_TEAM_OFFICE_URL` | The office (`http://127.0.0.1:4317` by default) |
| `DEV_TEAM_OFFICE_SOCKET` | Its Unix socket (`~/.dev-team-office/office.sock` by default; tried first) |
| `DEV_TEAM_OFFICE_DB` | The database, when the office is off |
| `DEV_TEAM_OFFICE_OFFICE` | The office the reports go to |
| `DEV_TEAM_OFFICE_PORT` | The port `office_start` starts it on |
