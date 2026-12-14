# The company

**English** · [Español](company.es.md)

One running office is a **company**. This guide covers how it is organized and how its pieces relate: areas, projects, repositories, the relations between them and the infrastructure they run on. You edit all of it in the [settings](settings.md) (⚙ › **Company**, **Repositories**, **Infrastructure**) and see it together in ⚙ › **Map**.

## How it fits together

```mermaid
flowchart TB
  company["🏢 Company<br/>standards · capacity"]
  area["🏛 Area<br/>Technology, Operations… · instructions"]
  project["🧩 Project<br/>Loyalty, Payments… · a floor with its people"]
  repo["📦 Repository<br/>folder · agent · kind · instructions"]
  infra["🗄 Infrastructure<br/>queues · databases · caches · third-party APIs…"]
  company --> area
  area --> project
  project -- "its work" --> repo
  repo -- "calls, uses, consumes, reads" --> repo
  repo -- "publishes, reads, calls…" --> infra
```

| Piece | What it is | Where you edit it |
|---|---|---|
| **Company** | The whole instance. Its standards (the CTO's) go on top of every brief | ⚙ › Company |
| **Area** | A group of projects (Technology, Operations…). Its instructions go on top of every brief of its projects. There is always a **General** one | ⚙ › Company |
| **Project** | A product or initiative (Loyalty, Payments): drawn as a **floor of the building with its people** (the characters work for the project), with its instructions, autonomy and time zone | ⚙ › Company |
| **Repository** | A folder on your disk plus the agent (CLI) that serves it, and its kind (frontend, BFF, backend…). It belongs to **one** project, which you always choose | ⚙ › Repositories |
| **Relation** | What a repository uses of another: the BFF *calls* the core, a worker *consumes* what another publishes. You say it, or the explorer finds it in the code | ⚙ › Map, or the repository's window |
| **Infrastructure** | What the code runs on or talks to and is not a repository: queues, topics, databases, caches, buckets, other teams' services, third-party APIs, schedulers | ⚙ › Infrastructure |

A repository belongs to one project, but another project may use it (a shared core): on the map it shows up in both, marked ⇄.

## Areas and projects

**⚙ › Company** has everything about the company's shape in one place: its standards and capacity, and its **areas**, each with its **projects**. From a project's card you add a repository to it (it opens the repository's window with the project already chosen), go to its floor, edit its people (⚙ › Characters), open it on the map, or send it a brief.

Each project has:

- **its repositories** (each with its agent) and, through them, its infrastructure;
- **its people**: its characters (their own names, titles, personalities, styles and colors) — the team of the project;
- **its instructions**: how to work there (conventions, what is never done, who to ask). They go on top of every brief, pipeline, directive and question to its repositories, like a ChatGPT or Claude project's;
- **its autonomy**: guided (the manager reviews each brief and the agent asks you when in doubt), balanced (it reviews, then the agent works to the end) or autonomous (no review); otherwise the company's (⚙ › Autonomy);
- **its time zone** (optional: otherwise the company's), and with it its time, its lunch, its day and night, its season and **its weather**;
- **its activity**: each agent event goes to its project — the one the agent itself states, its session's, its herdr pane's, or the one of the registered repository whose path contains its folder; otherwise, the main one.

**The company has its standards** (the CTO's): what every repository follows (conventions, security, how to document). They go first, then the area's, the project's and the repository's instructions. A brief starts like this (the office takes this header out of the whiteboard's title):

```
📁 Work only inside ~/loyalty-core: …
📋 The company’s standards (the CTO’s):
│ Conventional commits. Every endpoint documented in OpenAPI.
📋 Instructions of the area «Technology»:
│ Every change with its test.
📋 Instructions of the project «Loyalty»:
│ Points never go below zero.
🧩 Artifact loyalty-core (backend / core) of the project Loyalty · used by loyalty-bff
📋 Instructions of the repository «loyalty-core»:
│ pnpm, not npm. Run pnpm test before finishing.

Add a points expiry endpoint
```

The interfaces show **one project's floor at a time**: the one you pick in the selector at the **top left** (web and terminal; also with `o`). The terminal log shows the activity of all of them. The CLI still calls projects `departments` (`dev-team-office departments add`), and the API `offices`.

**Before this version** a company had departments and "systems" (products grouping repositories). When the office opens a database from before, it turns each system into a project of its own (in an area named after its department when the department had several), its parts into relations between repositories, and nothing is lost.

## Departments that are not software: R&D and marketing

A project has a **kind** (⚙ › Company › its form, *Kind*): **software** (the usual one: code repositories and the team of always), **R&D** or **marketing and social media**. The last two have no repository: when you create one (or change its kind), it comes with everything it needs to work, and nothing that is already there is stepped on:

- **its working folder** (next to the office's database, in `departments/<id>/`) with **its agent** registered there (Claude Code unless you pick another in *Its agent*);
- **its instructions** (they go on top of each of its briefs) and **its workers' titles** (in R&D: researcher, technical writer, source reviewer; in marketing: content strategist, copywriter, brand reviewer);
- **its skills**, saved in the archive for that department and installed in its folder, and **its tools** (marketing: see below);
- **its experts**: the characters behind those skills (⚙ › Characters › Experts). They come up the elevator when the agent uses their skill, and the 📞 phone calls them with their quick buttons.

**R&D writes papers** that improve the company. A paper answers a question with evidence (the archive, the map, the repositories it may read and the web, citing each source) and **proposes instructions**: for the company's standards, for a department or for a project. It is saved in the archive (kind *paper*), where every agent finds it from then on. On the archive floor, open the paper and, under **Proposals**, tick the ones you want and press **✔ Incorporate**: they are added to those instructions (a text already there is not added twice, and the ones incorporated stay marked). Ask for a paper from the archive (✨ *Ask an agent*, kind *paper*: it goes to R&D's agent), from its researcher on the 📞 phone, or with a directive ("a paper on how we measure the releases"). In the archive's **🕳 Gaps** tab, **🔬 R&D paper on these gaps** asks for one on everything the agents searched and did not find. It comes with the `paper` skill and its researcher, Elena.

**Marketing writes and publishes on your social networks** and has a **graphic designer**. Its skills say *what* to do; **what it does it with is yours to pick** (⚙ › Tools):

- **`social-media`** (Tomás, the community manager): one copy per network, published with the company's **publishing tool**. By default a post goes to each channel's queue; right away only when the brief says so; as a draft when it does not ask to publish.
- **`graphic-design`** (Valentina, the graphic designer): she writes the art brief and hands it to the company's **image tool**; the image is saved in `assets/images/` of the department's folder.
- If a tool is not configured, or fails, they say so and stop: they never fake an image or publish some other way.

### The tools: a command, a REST API or an MCP server

Each tool (**🎨 Images** and **📣 Publish** for marketing, **🎙 Transcribe** for R&D) is reached in one of the industry's three standard ways, so any service fits:

| How | What you give | Examples |
|---|---|---|
| **A command (CLI)** | The command, with `{prompt}`, `{out}`, `{ratio}` (images) or `{text}`, `{image}`, `{channels}`, `{when}` (publishing) | Antigravity with Nano Banana (`agy -p …`), your own script |
| **A REST call** | Method, URL, headers, body and where the result is. A key goes as `${VARIABLE}`, an environment variable of the agent: one written as is is refused | ComfyUI on your machine, OpenAI Images, Gemini, Higgsfield, Replicate, fal… |
| **An MCP server** | Its URL (or its command and arguments) and its tools | Buffer (`https://mcp.buffer.com/mcp`), any other |

**Presets** fill one in: **Antigravity · Nano Banana** (CLI), **ComfyUI** (REST, at `127.0.0.1:8188`, with your workflow exported in API format as `workflow.json` in the folder), **OpenAI Images** and **Gemini · Nano Banana** (REST) and **Buffer** (MCP); for transcribing, **Whisper on this machine** (`yt-dlp` + `whisper`, free) and **OpenAI** (`yt-dlp` + its API, paid), with `{url}`, `{id}` and `{lang}` and the text in `transcripts/{id}.txt`, which R&D saves in the archive. Any other (Higgsfield, Replicate…) is *My own…*, written with its API's docs. Pick them in **⚙ › Tools** (it shows what the agent will read), with `dev-team-office config tools.image <preset|off|JSON>`, `tools.publish` and `tools.transcribe`, or with `PUT /v1/settings` (`prefs.tools`).

The office **never runs them**. It writes in the folder of each department that uses them:

- **`TOOLS.md`**: how to call each tool (the command, the `curl` or the MCP server), the file the skills read. It is rewritten on each change while it keeps the office's mark; one of yours, without it, stays.
- **The MCP server** of a tool that is one, in the folder's MCP config (Buffer: you sign in once with your account from the agent, Claude Code: `/mcp` → buffer, with no key in any file).
- **With Claude Code**, the permissions the tool needs in `.claude/settings.json` (its command; `curl` and `base64` for a REST one; its MCP server), since nobody approves a prompt in a session the office starts. The ones already there stay.

**The executive floor sends them their work without naming them**: an order that speaks of social networks, a post, a campaign, LinkedIn, Instagram… goes to marketing; one that asks for a paper, a study or the state of the art, to R&D (in the impact map: *it is its job*). Words that are also code ("a POST endpoint", "publish the package", "investigate the bug") do not count.

### YouTube: transcripts into the archive, and the articles R&D writes from them

**A YouTube playlist (or video) goes into the archive as its transcripts:** one document per video (kind *doc*) with its URL as origin and the tags `youtube`, `transcript` and `playlist-<id>`, indexed like any other document, so every agent finds what was said in it. The text comes from the video's own captions (the manual ones first, then the automatic ones; in the brief's language, Spanish or English), with its minute every paragraph (`[12:30]`), and costs nothing. Load them on the archive floor (**🎬 YouTube**: your playlists, or a URL; each video with its duration, whether it has captions and whether it is already in the archive), with `dev-team-office youtube import <url>` (or `archive import <url>`), with `POST /v1/knowledge/import` and the MCP tool `import_youtube`.

- **Your YouTube account** (⚙ › YouTube) shows your playlists, also the private ones. It is Google's sign-in with an OAuth app of yours: in Google Cloud Console enable *YouTube Data API v3*, create an OAuth client ID of type *Desktop app*, download its JSON and give its path in ⚙ › YouTube (or `dev-team-office config youtube.clientFile <file>`, or `DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE`; also `DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID` and `_SECRET`). The secret stays in that file; the office only reads (`youtube.readonly`) and keeps your access in `youtube.json` next to the database (`0600`), never in it. Without signing in, a public playlist is read with an API key (`DEV_TEAM_OFFICE_YOUTUBE_KEY`), and a single video always works.
- **A video without captions** is listed with its minutes: R&D transcribes it with the company's **🎙 transcription tool** (⚙ › Tools, below), never the office.

**R&D writes articles** (kind *article*) from the archive's sources: an article for readers outside the company, organised by theme and not video by video, citing each claim with a link to the minute of its video, with a closing **Sources** section, in the language of the request. It carries its **lead** (excerpt), a **cover image prompt** (for marketing's graphic designer) and its **key conclusions**: lessons the company could reuse, which, like a paper's proposals, you tick and **✔ Incorporate** into the instructions. Ask for one on the archive floor (**📰 Ask R&D for an article** under a playlist's videos, with your direction), from the researcher's 📞 phone (**Article from a playlist…**), with a directive ("an article about the playlist …") or `dev-team-office archive article <playlist URL> "<direction>"`. Its brief lists the transcripts already in the archive; R&D loads the missing ones itself.

*Why an article is not a paper:* a paper answers a question of the company and proposes changes to its instructions; an article is for people outside, marketing may publish it, and it has its lead and cover. What they share (proposals that can be incorporated) works the same in both.

### Spend: what the paid tools cost, and asking before spending

Some tools cost money (OpenAI's transcription and images, Gemini; each preset says whether it is paid and how much). **While ⚙ › Spend › Ask me before spending is on** (`spend.ask`, on by default), the agents tell you what a paid tool will cost (which videos, how many minutes, the price) and wait for your go-ahead: `TOOLS.md` says so for each paid tool. Untick it and they use them when the work needs it. Either way, each use is reported (the MCP tool `report_spend`, `POST /v1/spend`) and **⚙ › Spend** adds it up by kind, tool and department, with the latest uses; the office's own calls to a model's API (⚙ › Intelligence and the narrator) go there too, in tokens. `dev-team-office spend [--days 30]` shows the same.

From the CLI: `dev-team-office departments add "Marketing" --kind marketing [--harness claude-code]`; through MCP, `create_office` with `kind`.

## Repositories: each one with its agent (its harness engineering)

A **repository** is a full path plus the agent (CLI) that serves it (Claude Code, OpenCode or Pi), its kind (detected from its folder, or the one you say) and **the project it belongs to, which you always choose** (it never lands in one by itself). It is registered in **⚙ › Repositories** — one light row each, grouped by area and project; its details open in its own window — or with `dev-team-office agents add`, and saved in the office's SQLite database. What that path brings belongs to the agent: its orchestrator, its subagents, its commands, its pipelines. The office **detects** it and, when sending it a prompt, starts **that** pipeline:

| What the path brings | Pipelines it offers | How it starts |
|---|---|---|
| [Errementari](https://github.com/fmunoztorrent/errementari) (`.errementari.json`) | `/task` (classifies by itself), feature, bugfix, chore, debug | `/task <prompt>` (`/task bug: …`, `/task chore: …`): the `pipeline` agent runs it through spec → architect → qa → backend/frontend → qa → close |
| Claude Code commands (`.claude/commands/*.md`) | `/<command>` | `claude -p "/<command> <prompt>"` |
| OpenCode commands (`opencode.json`, `.opencode/command/`) | `/<command>` | `opencode run --command <command> "<prompt>"` |
| Pi prompts (`.pi/prompts`, `~/.pi/agent/prompts`, e.g. gentle-pi's) | `/<prompt>` | `pi -p "/<prompt> <prompt>"` |
| Dev Team Office pipelines (`.devteam/pipelines`) | `Pipeline · <name>` | An open session runs them, inside itself ([docs/pipelines.md](pipelines.md)) |
| Any path | Direct prompt | The prompt as is, for the harness's default agent |

**Where the prompt goes:**

- **A session open in that path.**
  - Pi and OpenCode get it instantly: Pi expands the `/command` and OpenCode runs it with `session.command`.
  - Claude Code gets it in its `Stop` hook, with the command expanded.
- **A new session.** Inside herdr, the agent opens in a new pane and gets the prompt there. Outside herdr, the office opens the agent's CLI in its path, without a shell and with the prompt as a single argument. The agent's hooks and plugins report everything to the office.

**Which character plays each subagent:** the one from its `role:` (in its file's frontmatter, or `role = "…"` in Codex's TOML); if it does not declare one, the one from its name (`qa`, `architect`, `sdd-apply`…) and, failing that, the one its description suggests ("Runs the e2e tests" → QA). Project ones win over global ones (`~/.claude/agents`, `~/.pi/agent/agents`…), and every session working in that folder learns it by itself, even if its agent does not say. `join` (or `detect_project`) shows the team and which ones do not match any role.

When the orchestrator delegates, the character that moves is that subagent's:

- **Errementari:** spec → manager, architect → backend, qa → QA, backend → backend, pipeline → manager.
- **gentle-pi:** `subagent_run`, with sdd-* and review-*.

## Relations between repositories

What a repository uses of another (the BFF **calls** the core's API, a worker **consumes** what another publishes, a front **uses** a library, a job **reads** another's data) is a **relation**. You say it on the map (🔗 Relate, then click the other box), in the repository's window (*What it uses of other repositories*) or with `POST /v1/relations`. A relation inside a project cannot close a circle.

**🔍 Explore relations** (on the map, and in the review when a repository has none) reads the registered repositories' folders and infers them **without a model** — code, not tokens:

- a repository that calls `localhost:<port>` (or a service name of a `docker-compose`) of another that listens there;
- an environment variable named after another repository (`LOYALTY_CORE_URL`);
- a dependency on another repository's package (`"@acme/core"`);
- `depends_on` in a `docker-compose`;
- one that publishes to a queue or topic another consumes.

What it finds is drawn **dashed**, with its evidence (`src/index.js:1 const CORE = process.env.LOYALTY_CORE_URL…`): confirm it (✓) and it becomes yours, or remove it. One you said is never replaced by one found.

**A brief to a project** (🧩 in the whiteboard's list, ✉ Brief on its card, or choosing it on the executive floor) **goes in order**: first what others use (core → BFF → web). Each repository goes when the ones it uses are done, carries **their handoff** (what they left with the MCP tool `handoff`, or the end of their answer) and may read their folders without changing them. If one of them fails, the ones that use it do not go.

**The impact of a directive follows the relations:** changing the core brings in the BFF and the front that use it, and naming the project brings in all its repositories. And **the kind decides who does the code no rule claims:** a frontend repo's `src/lib/money.ts` is the frontend's, an infrastructure repo's, DevOps's.

## Infrastructure

Queues, topics, databases, caches, storage buckets, other teams' services, third-party APIs, schedulers and repositories the office does not have. The office knows them in two ways:

- **Detected** from each repository's folder: its dependencies (`pg`, `kafkajs`, `stripe`…), its `docker-compose` services and the resources its Terraform names (`aws_sqs_queue "refunds"`). A technology on its own (PostgreSQL, Kafka) is the repository's **stack**; a resource with a name is offered to be declared.
- **Declared** in ⚙ › Infrastructure (or by an agent, with the MCP tool `declare_resource`): its kind, its name, what it runs on (SQS, PostgreSQL, Stripe…), where it lives (an account, a cluster, a URL), notes, whether it exists or is still **to be created**, and **who uses it and how**: each repository with its verb (uses, publishes, consumes, reads, writes, calls, schedules, owns).

**What it is for, where and how.** A detected technology says how each repository uses it, read from its code: **what for** (sessions, a job queue, pub/sub, rate limiting, a cache, tables…), **where** it is configured (`src/server.js:2 new Redis(process.env.REDIS_URL)`) and **with which library** (`package.json: ioredis`), each with its file and line. Click it in ⚙ › Infrastructure, or its box on the map (`GET /v1/resources/explain?repo=&tech=`).

On each resource's card you link or unlink a repository in place; **Edit** opens the whole form. An order that names a resource reaches the repositories that use it (see [sizing an order](work.md#sizing-an-order-its-tree-its-graph-and-what-is-not-on-the-map)).

## The architecture map

⚙ › **Map** draws all of the above as one diagram you walk level by level:

<img src="../.github/assets/architecture.png" alt="The architecture map of a company: its areas and projects, arrows for what uses what, the infrastructure at the bottom, and the panel of the selected repository" width="860">

| Level | What it shows |
|---|---|
| **The company** | A lane per area with its projects, and which project uses which (through their repositories) |
| **An area** | Its projects with their repositories, and what they use of other areas |
| **A project** | Its repositories with their turn (the order a change goes in), the ones of other projects they use (⇄), and their infrastructure |
| **A repository** | The repositories it uses and the ones that use it, with how, and its infrastructure (and its stack, if you ask) |

- **Solid arrows** are relations you said (labeled with how: *calls*, *uses*, *consumes*, *reads*); **dashed** ones were found by the explorer, or go to the infrastructure (*publishes*, *reads*…).
- **Click a box** to see what it uses, who uses it, **what a change of it reaches** (near and far), its infrastructure, its project and its area; everything else fades. **Double-click** it (or ⤢ Open) to go one level down; the breadcrumbs and **Go to…** take you anywhere.
- **🔗 Relate** (on a repository's panel) and a click on the other box says what it uses; **🔍 Explore relations** infers them from the code; on a found one, **✓** confirms it.
- On a resource's panel, **how each repository uses it**: what for, where and with which library, from its code.
- From the panel, **Edit** opens that thing's form (an area, a project, a repository, a resource) and ✉ **Brief** sends work to a repository or a project.

Under the diagram, the **review** lists what deserves a look, the serious ones first:

| Finding | Why it matters |
|---|---|
| A queue or topic that something publishes to and nothing consumes (or the other way round) | Messages pile up, or a consumer waits forever |
| A declared resource nobody is linked to | The map cannot tell who an order about it reaches |
| A repository whose folder is gone | Its briefs cannot run |
| A project whose repositories use each other in a circle | Its brief has no order to go in |
| A project with several repositories and no relation between them | Nothing says how a change goes: 🔍 explore them |
| A relation found in the code and not confirmed | It may be right or not: confirm it or remove it |
| A repository used by other projects, a resource still to be created, one found in a repository and not declared, a project without repositories | Notes, to keep the map honest |

Agents read the same map with the MCP tool [`get_architecture`](mcp.md), you in a terminal with `dev-team-office architecture` (an outline in your language; `--json`, the whole graph), and other programs with [`GET /v1/architecture`](api.md#the-architecture).
