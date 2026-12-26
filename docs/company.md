# The company

**English** · [Español](company.es.md)

One running office is a **company**. This guide covers how it is organized and how its pieces relate: areas, departments, repositories, the relations between them and the infrastructure they run on. You edit all of it in the [settings](settings.md) (⚙ › **Company**, **Repositories**, **Infrastructure**) and see it together in ⚙ › **Map**.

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
| **Area** | A group of departments (Technology, Operations…). Its instructions go on top of every brief of its departments. There is always a **General** one | ⚙ › Company |
| **Department** | A product or initiative (Loyalty, Payments): drawn as a **floor of the building with its people** (the characters work for the department), with its instructions, autonomy and time zone | ⚙ › Company |
| **Repository** | A folder on your disk plus the agent (CLI) that serves it, and its kind (frontend, BFF, backend…). It belongs to **one** department, which you always choose | ⚙ › Repositories |
| **Relation** | What a repository uses of another: the BFF *calls* the core, a worker *consumes* what another publishes. You say it, or the explorer finds it in the code | ⚙ › Map, or the repository's window |
| **Infrastructure** | What the code runs on or talks to and is not a repository: queues, topics, databases, caches, buckets, other teams' services, third-party APIs, schedulers | ⚙ › Map |

A repository belongs to one department, but another department may use it (a shared core): on the map it shows up in both, marked ⇄.

## Areas and departments

**⚙ › Company** has everything about the company's shape in one place: its standards and capacity, and its **areas**, each with its **departments**. From a department's card you add a repository to it (it opens the repository's window with the department already chosen), go to its floor, edit its people (⚙ › Company › Characters), open it on the map, or send it a brief.

Each department has:

- **its repositories** (each with its agent) and, through them, its infrastructure;
- **its people**: its characters (their own names, titles, personalities, styles and colors) — the team of the department;
- **its instructions**: how to work there (conventions, what is never done, who to ask). They go on top of every brief, pipeline, directive and question to its repositories, like a ChatGPT or Claude project's;
- **its autonomy**: guided (the manager reviews each brief and the agent asks you when in doubt), balanced (it reviews, then the agent works to the end) or autonomous (no review); otherwise the company's (⚙ › Company);
- **its time zone** (optional: otherwise the company's), and with it its time, its lunch, its day and night, its season and **its weather**;
- **its activity**: each agent event goes to its department — the one the agent itself states, its session's, its herdr pane's, or the one of the registered repository whose path contains its folder; otherwise, the main one.

**The company has its standards** (the CTO's): what every repository follows (conventions, security, how to document). They go first, then the area's, the department's and the repository's instructions. A brief starts like this (the office takes this header out of the whiteboard's title):

```
📁 Work only inside ~/loyalty-core: …
📋 The company’s standards (the CTO’s):
│ Conventional commits. Every endpoint documented in OpenAPI.
📋 Instructions of the area «Technology»:
│ Every change with its test.
📋 Instructions of the department «Loyalty»:
│ Points never go below zero.
🧩 Artifact loyalty-core (backend / core) of the department Loyalty · used by loyalty-bff
📋 Instructions of the repository «loyalty-core»:
│ pnpm, not npm. Run pnpm test before finishing.

Add a points expiry endpoint
```

The interfaces show **one department's floor at a time**: the one you pick in the selector at the **top left** (web and terminal; also with `o`). The terminal log shows the activity of all of them. The CLI still calls departments `departments` (`dev-team-office departments add`), and the API `offices`.

**Before this version** a company had departments and "systems" (products grouping repositories). When the office opens a database from before, it turns each system into a department of its own (in an area named after its department when the department had several), its parts into relations between repositories, and nothing is lost.

## Departments that are not software: R&D and marketing

A department has a **kind** (⚙ › Company › its form, *Kind*): **software** (the usual one: code repositories and the team of always), **R&D** or **marketing and social media**. The last two have no repository: when you create one (or change its kind), it comes with everything it needs to work, and nothing that is already there is stepped on:

- **its working folder** (next to the office's database, in `departments/<id>/`) with **its agent** registered there (Claude Code unless you pick another in *Its agent*);
- **its instructions** (they go on top of each of its briefs) and **its workers' titles** (in R&D: researcher, technical writer, source reviewer; in marketing: content strategist, copywriter, brand reviewer);
- **its skills**, saved in the archive for that department and installed in its folder, and **its tools** (marketing: see below);
- **its experts**: the characters behind those skills (⚙ › Company › Characters › Experts). They come in by the office's door when the agent uses their skill, and the 📞 phone calls them with their quick buttons.

**R&D writes papers** that improve the company. A paper answers a question with evidence (the archive, the map, the repositories it may read and the web, citing each source) and **proposes instructions**: for the company's standards, for a department or for a department. It is saved in the archive (kind *paper*), where every agent finds it from then on. In the archive, open the paper and, under **Proposals**, tick the ones you want and press **✔ Incorporate**: they are added to those instructions (a text already there is not added twice, and the ones incorporated stay marked). Ask for a paper from the archive (✨ *Ask an agent*, kind *paper*: it goes to R&D's agent), from its researcher on the 📞 phone, or with a directive ("a paper on how we measure the releases"). In the archive's **🕳 Gaps** tab, **🔬 R&D paper on these gaps** asks for one on everything the agents searched and did not find. It comes with the `paper` skill and its researcher, Elena.

**Marketing writes and publishes on your social networks** and has a **graphic designer**. Both are **expert plugins** that work in marketing while they are on (⚙ › Plugins), each one with everything it needs inside: its persona, its skill, its quick actions and **the tool it works with, which you pick on its own settings page** (⚙ › Plugins › *Configure*):

- **📣 Community manager** (Tomás, `plugins/social-media`): one copy per network, published with his **publishing tool** (Buffer, or yours). By default a post goes to each channel's queue; right away only when the brief says so; as a draft when it does not ask to publish.
- **🎨 Graphic designer** (Valentina, `plugins/graphic-design`): she writes the art brief and hands it to her **image tool** (Antigravity · Nano Banana, Higgsfield, ComfyUI, OpenAI Images, Gemini, or yours); the image is saved in `assets/images/` of the department's folder.
- If a tool is not configured, or fails, they say so and stop: they never fake an image or publish some other way.

Turn one off and it leaves: its skill and its `tools/<plugin>.md` go away from the department's folder, and the game goes on without it. [How a plugin is made](plugins.md)

### An expert's tool: a command, a REST API or an MCP server

Each expert plugin's tool (the designer's images, the community manager's posts, the YouTube researcher's transcription) is reached in one of the industry's three standard ways, so any service fits:

| How | What you give | Examples |
|---|---|---|
| **A command (CLI)** | The command, with the plugin's placeholders (`{prompt}`, `{out}`, `{ratio}` for images; `{text}`, `{image}`, `{channels}`, `{when}` for posts) | Antigravity with Nano Banana (`agy -p …`), your own script |
| **A REST call** | Method, URL, headers, body and where the result is. A key goes as `${VARIABLE}`, an environment variable of the agent: one written as is is refused | ComfyUI on your machine, OpenAI Images, Gemini, Higgsfield, Replicate, fal… |
| **An MCP server** | Its URL (or its command and arguments) and its tools | Buffer (`https://mcp.buffer.com/mcp`), any other |

Each plugin brings its **presets**, and *My own…* is any other, written with its API's docs. Its settings page shows what the agent will read. A paid one (each preset says so, and yours are paid unless you say otherwise) never asks for confirmation again: the request that asks for the work is your go-ahead, and the agent uses it only for what the brief asks and tells you what it costs in its result.

The office **never runs them**. The plugin writes in the folder of each department it works in:

- **`tools/<plugin>.md`**: how to call its tool (the command, the `curl` or the MCP server), the file its skill reads. It is rewritten on each change while it keeps the plugin's mark; one of yours, without it, stays.
- **The MCP server** of a tool that is one, in the folder's MCP config (Buffer: you sign in once with your account from the agent, Claude Code: `/mcp` → buffer, with no key in any file).
- **With Claude Code**, the permissions the tool needs in `.claude/settings.json` (its command; `curl` and `base64` for a REST one; its MCP server), since nobody approves a prompt in a session the office starts. The ones already there stay.

**Your orders in the map room send them their work without naming them**: an order that speaks of social networks, a post, a campaign, LinkedIn, Instagram… goes to marketing; one that asks for a paper, a study or the state of the art, to R&D (in the impact map: *it is its job*). Words that are also code ("a POST endpoint", "publish the package", "investigate the bug") do not count.

### The YouTube researcher (a plugin)

R&D's YouTube researcher, Sofía, is a **plugin**: your playlists, their transcripts into the archive, and the articles her department writes from them. She works in R&D (or the departments you pick) while the plugin is on. [More](plugins.md#the-youtube-researcher)

From the CLI: `dev-team-office departments add "Marketing" --kind marketing [--harness claude-code]`; through MCP, `create_office` with `kind`.

## Repositories: each one with its agent (its harness engineering)

A **repository** is a full path plus the agent (CLI) that serves it (Claude Code, OpenCode or Pi), its kind (detected from its folder, or the one you say) and **the department it belongs to, which you always choose** (it never lands in one by itself). It is registered in **⚙ › Repositories** — one light row each, grouped by area and department; its details open in its own window — or with `dev-team-office agents add`, and saved in the office's SQLite database. What that path brings belongs to the agent: its orchestrator, its subagents, its commands, its pipelines. The office **detects** it and, when sending it a prompt, starts **that** pipeline:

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

**Which character plays each subagent:** the one from its `role:` (in its file's frontmatter, or `role = "…"` in Codex's TOML); if it does not declare one, the one from its name (`qa`, `architect`, `sdd-apply`…) and, failing that, the one its description suggests ("Runs the e2e tests" → QA). Department ones win over global ones (`~/.claude/agents`, `~/.pi/agent/agents`…), and every session working in that folder learns it by itself, even if its agent does not say. `join` (or `detect_project`) shows the team and which ones do not match any role.

When the orchestrator delegates, the character that moves is that subagent's:

- **Errementari:** spec → manager, architect → backend, qa → QA, backend → backend, pipeline → manager.
- **gentle-pi:** `subagent_run`, with sdd-* and review-*.

## Relations between repositories

What a repository uses of another (the BFF **calls** the core's API, a worker **consumes** what another publishes, a front **uses** a library, a job **reads** another's data) is a **relation**. You say it on the map (🔗 Relate, then click the other box), in the repository's window (*What it uses of other repositories*) or with `POST /v1/relations`. A relation inside a department cannot close a circle.

**🔍 Explore relations** (on the map, and in the review when a repository has none) reads the registered repositories' folders and infers them **without a model** — code, not tokens:

- a repository that calls `localhost:<port>` (or a service name of a `docker-compose`) of another that listens there;
- an environment variable named after another repository (`LOYALTY_CORE_URL`);
- a dependency on another repository's package (`"@acme/core"`);
- `depends_on` in a `docker-compose`;
- one that publishes to a queue or topic another consumes.

What it finds is drawn **dashed**, with its evidence (`src/index.js:1 const CORE = process.env.LOYALTY_CORE_URL…`): confirm it (✓) and it becomes yours, or remove it. One you said is never replaced by one found.

**A brief to a department** (🧩 in the whiteboard's list, ✉ Brief on its card, or choosing it in the map room) **goes in order**: first what others use (core → BFF → web). Each repository goes when the ones it uses are done, carries **their handoff** (what they left with the MCP tool `handoff`, or the end of their answer) and may read their folders without changing them. If one of them fails, the ones that use it do not go.

**The impact of a directive follows the relations:** changing the core brings in the BFF and the front that use it, and naming the department brings in all its repositories. And **the kind decides who does the code no rule claims:** a frontend repo's `src/lib/money.ts` is the frontend's, an infrastructure repo's, DevOps's.

## Infrastructure

Queues, topics, databases, caches, storage buckets, other teams' services, third-party APIs, schedulers and repositories the office does not have. The office knows them in two ways:

- **Detected** from each repository's folder: its dependencies (`pg`, `kafkajs`, `stripe`…), its `docker-compose` services and the resources its Terraform names (`aws_sqs_queue "refunds"`). A technology on its own (PostgreSQL, Kafka) is the repository's **stack**; a resource with a name is offered to be declared.
- **Declared** in ⚙ › Map (or by an agent, with the MCP tool `declare_resource`): its kind, its name, what it runs on (SQS, PostgreSQL, Stripe…), where it lives (an account, a cluster, a URL), notes, whether it exists or is still **to be created**, and **who uses it and how**: each repository with its verb (uses, publishes, consumes, reads, writes, calls, schedules, owns).

**What it is for, where and how.** A detected technology says how each repository uses it, read from its code: **what for** (sessions, a job queue, pub/sub, rate limiting, a cache, tables…), **where** it is configured (`src/server.js:2 new Redis(process.env.REDIS_URL)`) and **with which library** (`package.json: ioredis`), each with its file and line. Click it in ⚙ › Map, or its box on the map (`GET /v1/resources/explain?repo=&tech=`).

On each resource's card you link or unlink a repository in place; **Edit** opens the whole form. An order that names a resource reaches the repositories that use it (see [sizing an order](work.md#sizing-an-order-its-tree-its-graph-and-what-is-not-on-the-map)).

## The architecture map

⚙ › **Map** draws all of the above as one diagram you walk level by level:

<img src="../.github/assets/architecture.png" alt="The architecture map of a company: its areas and projects, arrows for what uses what, the infrastructure at the bottom, and the panel of the selected repository" width="860">

| Level | What it shows |
|---|---|
| **The company** | A lane per area with its departments, and which department uses which (through their repositories) |
| **An area** | Its departments with their repositories, and what they use of other areas |
| **A department** | Its repositories with their turn (the order a change goes in), the ones of other departments they use (⇄), and their infrastructure |
| **A repository** | Its **internal architecture**: its modules (a monorepo's workspaces, its source packages or folders, or the files of a flat library) and which import or use which; its relations with other repositories, what a change reaches and its infrastructure stay in the panel |

- **Solid arrows** are relations you said (labeled with how: *calls*, *uses*, *consumes*, *reads*); **dashed teal** ones were found by the explorer (their stroke moves to show the flow), and **dashed blue** ones go to the infrastructure (*publishes*, *reads*…). Each arrow carries its label in a pill when the picture is small, when it is selected or when you hover it. Boxes have a color for their kind (area violet, department amber, repository blue, infrastructure teal, a repository's modules cyan), and hovering one lights its edges and neighbors without changing your selection.
- **Inside a repository** (double-click its box, or open it from **Go to…**): the map draws its own modules and the arrows between them — which imports or uses which — read from the folder with no model and no tokens. It knows monorepo workspaces, the source packages or folders of a project (and, for a flat library, its files), TypeScript path aliases, workspace package imports, Python and Go imports, and Swift types used across modules; modules are grouped in lanes by sub-project (for example `firebase/functions` and `ios`). An `sdk` folder inside a module is a module of its own, kind **SDK** (so `public/sdk`, the renderer SDK, and `plugin-sdk`, the plugin SDK, show separately from the code that uses them). Each module has the color of what it is for (entry, UI, API, service, domain, data, infrastructure, tooling, SDK). **Click a module** to see what it imports and what imports it; the repository's panel lists its modules and still carries its cross-repository relations, reach and infrastructure.
- **Click a box** that is a level of its own (a department or a repository) to **open its diagram in a modal immediately**: a project, or a repository and its internal modules. Inside the modal you can walk its boxes the same way, and **⤢ Full screen** expands it to the whole window (Escape leaves full screen first, then closes the modal). **Shift+click** (or Shift+Enter) picks a box instead, to see what it uses, who uses it, **what a change of it reaches** (near and far), its infrastructure, its department and its area; everything else fades. Clicking a module or a resource shows its details. The breadcrumbs and **Go to…** take you anywhere, and the review's findings also open their box with a click.
- **Repositories are labeled by what they are:** a plugin persona's working folder shows her trade (Investigadora de YouTube, Community manager, Diseñadora gráfica, Product owner) with the agent as its subtitle; a generic name is replaced by the folder's name when it says more. The diagram, **Go to…**, the panel and the modal's title use that label.
- **🔗 Relate** (on a repository's panel) and a click on the other box says what it uses; **🔍 Explore relations** infers them from the code; on a found one, **✓** confirms it.
- On a resource's panel, **how each repository uses it**: what for, where and with which library, from its code.
- From the panel, **Edit** opens that thing's form (an area, a department, a repository, a resource) and ✉ **Brief** sends work to a repository or a department.

Under the diagram, the **review** lists what deserves a look, the serious ones first:

| Finding | Why it matters |
|---|---|
| A queue or topic that something publishes to and nothing consumes (or the other way round) | Messages pile up, or a consumer waits forever |
| A declared resource nobody is linked to | The map cannot tell who an order about it reaches |
| A repository whose folder is gone | Its briefs cannot run |
| A department whose repositories use each other in a circle | Its brief has no order to go in |
| A department with several repositories and no relation between them | Nothing says how a change goes: 🔍 explore them |
| A relation found in the code and not confirmed | It may be right or not: confirm it or remove it |
| A repository used by other departments, a resource still to be created, one found in a repository and not declared, a department without repositories | Notes, to keep the map honest |

Agents read the same map with the MCP tool [`get_architecture`](mcp.md), you in a terminal with `dev-team-office architecture` (an outline in your language; `--json`, the whole graph), and other programs with [`GET /v1/architecture`](api.md#the-architecture).

**It starts by itself:** when the office starts, and every 12 hours after that, the **HLA architecture monitor** (a loop of the office, under 🔁 Loops) explores every registered repository's folder and saves the relations its code says as found; it also runs on demand from the map's 🔍 Explore relations. That keeps the high-level map of all added repositories up to date without using an agent or tokens.
