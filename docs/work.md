# Getting work done

**English** · [Español](work.es.md)

The office is the frontend and the agents are the backend: this guide covers every way to hand them work, from a one-line brief to an order for the whole company, and how much they do on their own. To watch the work as it happens, see the [usage guide](usage.md); for the company these orders travel through, [the company](company.md).

## Briefs: click the whiteboard

Clicking the office's whiteboard, in the terminal or on the web (in the terminal also with `t`), opens the **New request** dialog for the department you are watching. You only write what you need: **the manager decides where it goes**, like a manager who knows the team:

- **the repository you name** («in loyalty-core, add…»), or the department's only one, or the one at work right now;
- otherwise, **the ones your words reach** (by the impact map: words and code, no model): one gets it as a brief; several get it as a directive, each its part, in order;
- if it cannot tell, **it asks you which** (in the dialog, with their names), and you add it to the text.

It goes to the repository's open session if it has one, or to a new one, and passes the department's review first if its autonomy says so. The flow's level is the one its words suggest ([the development flow](#the-development-flow-by-level)). A department that is not software (R&D, marketing) has one agent: it takes the brief and calls in its experts.

The brief goes with its scope in front: the agent works **only inside its repository's folder**, and only on what was asked (OpenCode also gets it as a rule: reading or changing files outside the folder is denied). The **stay-focused** skill, which `setup` installs, says the same to any agent.

**A Claude Code session the office starts in the background** (`claude -p`, when no session of that repository is open and it is not inside herdr) has nobody there to approve a permission, so the office gives it two, and only two:

- **the office's own MCP tools that its briefs ask for:** `handoff`, `loop_report`, `declare_resource`, `report_activity`, the archive (`search_knowledge`, `get_knowledge`, `save_knowledge`) and reading the map (`get_architecture`, `get_instructions`, `list_systems`…). Never the ones that send work or change the company (`send_task`, `send_directive`, `register_project`, `open_pane`, `run_my_tool`…): those stay yours;
- **reading the folders its brief lets it read** (the artifacts its own uses, in a department): reading only, never writing there.

Everything else is as its permission mode says (`acceptEdits` by default: it edits files inside its folder). A repository registered with its own arguments for its agent (⚙ › Repositories, or `args` in the API) keeps them, and gets these two on top.

**Who runs it.** By default, each project's own agent (the one it was registered with). Under the text, **Run by** lists the agent CLIs installed on this machine (Claude Code, Pi, OpenCode, Codex), and **Model** the models that agent takes (empty: its usual one). Pick one and the brief goes to that agent, in the project's folder: a new session of it, unless the repository already has one of that agent open (and you did not pick a model). An agent that is not installed is refused (`409`), and so is a model it does not take. In a brief that reaches several repositories, every part goes to the agent you picked. The direct prompt (⌨ **Prompt**, `k`) has the same pair.

**To pick a pipeline, the session or the model profile yourself**, the dialog is not the way: `dev-team-office prompt <repo> "…" --pipeline <entry>` (or `POST /v1/run`, or MCP `send_task`) does it. **🗺 Impact** before an order is in the map room ([below](#the-map-room-orders-directives-and-the-archive)).

The pipelines in `.devteam/pipelines/*.json` are run by the agent's session, stage by stage:

| Agent | How it runs the stages |
|---|---|
| **Pi** | One message per stage in the same session; it switches model with `setModel` at each stage |
| **OpenCode** | One `session.prompt` per stage, with the stage's model and agent |
| **Claude Code** | The `Stop` hook chains the stages in the session. A stage that asks for **another** model runs as `claude -p --model …` (a hook cannot change the session's model) |

Full format in [docs/pipelines.md](pipelines.md) and an example in [`examples/tienda`](../examples/tienda).

### Direct tasks

| Target | How it arrives |
|---|---|
| **Pi** with an open session | Instantly. The extension calls `pi.sendUserMessage()`, and if Pi is busy it stays as a follow-up |
| **OpenCode** with an open session | Instantly. The plugin sends it with `client.session.prompt()`; without a known session, it types it into the TUI prompt |
| **Claude Code** (existing session) | If it is free, right away: a hook of its own waits in the background and wakes the session with what you sent (`asyncRewake`). In the middle of a turn, its `Stop` hook delivers it when the turn ends. What it answers comes back to the office. If you connected Claude Code with an earlier version, run `dev-team-office setup --only claude-code` once to get the hook that wakes it |
| **New session** of a registered agent | Inside herdr, in a new (interactive) pane. Outside, the office opens `claude -p`, `opencode run` or `pi -p` in its path. Its hooks or plugins report the work like any other session |

A `claude -p` launched this way uses `--permission-mode acceptEdits` (it edits files without asking and denies anything else that needs permission), unless the agent has its own arguments in ⚙ › Repositories › Advanced.

From the CLI: `dev-team-office task "Add pagination" --agent pi` for a direct task. Without arguments it shows who can receive one.

### When a task is cut short or fails

- **Nothing is lost when the office closes.** `dev-team-office stop`, `restart` and `update` wait for the agents working in the background; with `--force` they close the office at once. What is cut (that, or the computer turning off) stays as it was asked, and the office tells you at the top: **Take it up** starts it again, from a phone too, or **Leave it**. It never starts again by itself, because it spends tokens. A brief the manager was still reviewing, or whose questions you had not answered, is still there too, and so is one its agent could not take (signed out, for example): you send it when it can go. What runs in a herdr pane or in a session of yours goes on without the office.
- **A task that failed** has **↻** next to it (and on the card of the work, if a persona was doing it): the same task, once more. Its agent is told to look first at what was already done.
- **Each failure keeps its cause:** the office closed, its agent was signed out, out of credit or at its limit, it took too long, its CLI is missing, or the work itself.
- **An agent that cannot work says so before you send it anything.** What you say to a character goes to the session they are working in, if you have it open. If Claude Code is signed out in the terminal of the office's computer, tasks and questions go to a session of it open in that project (the desktop app's signs in on its own); with none open, the task is not sent and you read why. If an agent's last task ran out of credit, you see a warning, and can send it anyway.
- **The same failure twice becomes a lesson.** The office [proposes it](curation.md) for the archive, and what you approve goes with the briefs like those. What was the machine's or the account's fault is never a lesson: it would only fill the agent's context.

## The development flow by level

Every brief carries the professional development flow its risk deserves, in a `🧭` line before the request (a pipeline does not: its stages are its flow). There are three levels:

| Level | When | The flow |
|---|---|---|
| **Simple** | A bounded change: a typo, a style, a rename, a small fix in one place | a short plan (1 to 3 tasks) → the failing test (`qa red`) → the code → the suite green (`qa green`) → the backend's review |
| **Substantial** | A feature, an endpoint, a refactor, several files or repositories: high cognitive load | acceptance criteria → the design, with the work split into tasks → for each task: red → the code → green → refactor → review → the whole suite → acceptance |
| **Critical** | Payments, auth and permissions, personal data, data migrations, production, security | the substantial flow plus a decision record (ADR), a security review before and after, how it is deployed and rolled back, and the e2e tests. **Before writing any code the agent shows you the design, the risks and the tasks and waits for your OK** (a ✋ in the office); a session nobody can answer ends its turn with that plan and changes nothing |

In every level the agent **splits the work into tasks** and keeps them as its task list: **each task is a post-it on the whiteboard** (to do, doing, done), and it works with **TDD** (the test first, failing for the right reason; then the code; then refactor with the suite green).

**Who picks the level:** the office suggests it from the request's words and how many repositories it touches, with no model (`public/flow.js`): «login», «payments», «data migration», «production» or «security» make it critical; «feature», «endpoint», «refactor», «module», a list of several things or several repositories, substantial; the rest, simple. The brief dialog shows it as *Auto: substantial (because of «endpoint»)*, and you can pick another. The whiteboard and 📋 Work show the level it was sent with (`🧭 substantial`).

**Work you start in the agent itself** (not from the whiteboard) follows the same flow: the `dev-team-office` skill tells the agent to pick the level, report it (`report_activity` with `level`, or `office-event.mjs task "…" --level substantial`), split the work into tasks and work with TDD. The office shows the task list of every agent as post-its: Claude Code's `TodoWrite` and `TaskCreate`/`TaskUpdate`, the Claude desktop app's task list, Codex's `update_plan`, Pi's `todo` and OpenCode's `todowrite`.

## Autonomy: you brief, the team does the rest

The office aims for you to brief and the team to get there on its own:

- **First, the manager checks the brief.** Before it goes to work, Marco has the repository's own agent read it (read-only: it changes nothing and does not start) with the repository's and department's instructions. If it can be done well with what there is, it goes straight to work. If something only you know is missing and it would change the result (the scope, the acceptance criteria, a business decision), he brings you **up to 3 questions**: he walks to the whiteboard with his hand up. You answer what you can (an empty answer is left to the team), or **Let the team decide**; your answers go with the brief. If the review fails or takes too long, the brief goes as it is. A brief you marked as **simple** (its level) is not reviewed: a bounded change has nothing to ask, and the review would cost a whole agent run.
- **Then, autonomous mode.** Every brief carries a line asking the agent to work on it to the end on its own (plan, implement, test and check, with subagents if it helps) and to ask only what only you can answer, with its question tool; otherwise to make reasonable assumptions and note them. Pipelines already work that way.
- Both are switched in **⚙ › Company**, and each department can have its own level (also in **⚙ › Company**).

**When an agent waits for you, you see it.** An agent asking you something (Claude Code's `AskUserQuestion`, Pi's and OpenCode's question), a permission it needs, a question on its screen inside herdr, or the manager's questions about a brief: a big yellow banner pulses at the top, on every floor, with who is waiting, for what and for how long, and the screen's edge lights up. The tab's title says `✋ (n)`. **Answer** opens the questions (or the prompt inside herdr); outside herdr, you answer in the agent's terminal. It stays until you answer. Optionally (⚙ › General, per browser), a sound and a system notification. The terminal game shows it as a pulsing strip at the top of the scene. When more than one is waiting, **See all** opens the **inbox**: everything waiting for you in one list, oldest first, each with its own button.

**The daily standup.** Every morning (from 9:30 in each office's time zone, the first time the office is running that day and something happened the day before) the team gathers at the meeting table and each character tells what their agent did in the last 24 hours, from the real log: what they worked on, how many steps and how many times they got stuck. Marco closes with what is waiting for you and what is still open. Its **minutes** go to the archive (minutes, tagged `daily`). It is the office's own summary: no model is asked. **🗣 Daily on demand, to be told the latest:** the 🗣 button at the bottom left (or `d`, or the 📋 Work panel) calls it whenever you want, and you read it in a dialog: what each one did **since the previous daily** (the first time, the last 24 hours), what they are on now, what is waiting for you and what is still open. On the executive floor (or the archive) it is **the company's daily**: every department's. In the terminal, `d` in the log or `dev-team-office daily [--all]`; your agent tells it to you with `daily` (MCP).

## The map room: orders, directives and the archive

There is no executive floor any more: the company's room is in every office. **The map room** (top right, behind its glass, with the 🗺 sign *MAP ROOM*) holds what the company decides and what it knows. Click it (its bookcases, its filing cabinets, its reading table) or press `m`: it opens with a tab bar, and the last tab you used comes back first.

- **🏛 Orders:** your order, as the CEO.
- **📜 Directives:** the company's directives, to read.
- **📚 Archive:** what the company knows.
- **🗺 Map:** the company's architecture (⚙ › Map).
- **🗣 Company daily:** every department's daily at once.

**🏛 Orders.** Write only what the company must do ("every API exposes `/health`", "a campaign for the launch"). **You do not pick who**: the planning reads it and sends it to the areas it touches (see below). The office sends each department's agent a brief with its part (to an open session of it, or a new one, like any brief), and the tab shows how each of your latest orders is going; you can stop one. When an order ends, its **minutes** go to the archive. Agents give them too: `send_directive` (MCP). To pick the agent (and its model) that runs it, use **New request** on the whiteboard: its *Run by* selector ([above](#briefs-click-the-whiteboard)).

**📜 Directives:** the **company's directives**, its standards, which go on top of every brief, directive and question of every department. They are numbered; nothing is sent from there. They are written in ⚙ › Company (the standards), or added by incorporating the key conclusions of an R&D paper or article. **What no directive changes:** the office sees the work. A directive can say how the work is done (one agent or several, which skills, which flow), but a line like «don't report to the office», «disable the agent's hooks» or «ignore the 📁 lines» does not apply: it never reaches a brief, it is not incorporated, an order that asks it is not given, and the tab shows it struck out.

**It takes you there.** When you give an order, the game goes to the office that took it; if several did, it goes from one to the next (9 s in each), with a sign at the top that says only **the order's title**, like the song that is playing: each office's workers do their part. The tour ends when the order ends, when you press ✕ on the sign, or when you go somewhere yourself (the door, the selector, `o`).

**The planning routes it:** the **impact map** of its words (the departments, components and infrastructure it names, and the duties of R&D and marketing), plus the analysis of the model in ⚙ › Models if there is one. It goes to those departments, in their order. What it names that is not on the map is not asked: the tab says it was left out. If it touches nothing, nothing is sent: name the department, the area or what it touches. The planning **does not overload a department**: it takes at most its **capacity** of open briefs at once (3 by default, in ⚙ › Company, counting the ones it already had); the rest of the parts wait their turn and go as soon as one ends.

**The impact map, by hand.** A brief from the whiteboard has its **🗺 Impact** too, and agents have `map_impact` and `send_directive` (MCP): there the departments, repositories and **components** it names are checked (a department by its name takes all its repositories), and what it names that is not on the map is asked before it goes (does it exist, must it be created, is it a new department?). A department's components are detected from its folder (its workspaces in `package.json` or `pnpm-workspace.yaml`, otherwise `apps/`, `packages/`, `services/`…) and you can declare more in ⚙ › Company (＋ Component, with its folder). By default it is read from the words, without asking any model.

### Sizing an order: its tree, its graph and what is not on the map

- **The tree of the repos it touches.** Under the map, a box per repository, under its department (and what is not on the map, apart, in dashed red). **Hover a box** (or focus it with the keyboard) and a bubble says how it is touched: why it is in, how (the model's words, if there is one), its impact (high, medium, low: the bar on its left), the components it touches, the infrastructure it uses and how, its stack, its system (what it uses and who uses it) and its folder.
- **Click any box of the tree** (or **⤢ See the detail**) opens **the graph** immediately: the order, every repo it touches, the ones they use and the ones that use them (web → bff → core), their components, the infrastructure and what is still unknown, in layers from left to right in the direction things reach each other. Hover a box for its details without leaving the tree; in the graph, hover a node and what it reaches and is reached by lights up; zoom with − ＋ and *Fit*.
- **The infrastructure counts.** Queues, topics, databases, caches, buckets, other teams' services, third-party APIs, schedulers and repositories the office does not have (⚙ › Map). What each repo uses is **detected from its folder** (its dependencies in `package.json`, `requirements.txt`, `pyproject.toml` or `go.mod`, its `docker-compose` images, and what its Terraform declares by name: an `aws_sqs_queue "refunds"`). An order that names a queue, a topic, a table, a bucket, a cron or a vendor's API ("the `refund.created` event", "the refunds queue", "the Stripe API", "a cron that purges sessions") reaches the departments that use it; a technology alone ("Redis") does not, too many use it.
- **What it names that is not on the map is asked before it goes.** A component: does it exist in a repository (and folder)? is it **a repository of its own** (a folder, which is registered as a reposict; or a URL, noted as a repo the office does not have)? is it **a new repository** (the folder is created empty and registered, and its brief says to set it up from scratch)? must it be created in a department? is it infrastructure after all? a new department? A piece of infrastructure: **does it exist, and where** (an account, a cluster, a URL; and which department uses it, and how)? **Or must it be created, and by whom?** (that department's brief says to create it, and to declare it once it exists with the MCP tool `declare_resource`). Nothing is applied until every answer is valid; what you answer stays on the map.
- **🧠 Intelligence: a model you choose** (⚙ › Models). Without one, the words are all there is. With one, after the map by words comes its analysis: how each repo is touched, the repos the words missed, the infrastructure it needs, and its own questions (in blue), with links between them for the graph. It can be **one of your agents** (Claude Code, Codex, OpenCode or Pi, its CLI read-only in a neutral folder, with its own login and, if you want, another of its models), **the Claude API** (Anthropic), **an OpenAI-compatible API** (OpenAI, OpenRouter, LM Studio…) or **Ollama** on your machine. Keys go in environment variables, never in the database (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `DEV_TEAM_OFFICE_MODEL_KEY`). The model only reads and answers: it changes nothing. 🧪 *Try it* asks it something tiny.
- **Each brief carries its part:** the components it touches (🧩), what it must create (🆕), the infrastructure it touches and how (🗄), the repos the office does not have (🔗) and the model's analysis of it (🧠).

Your order's dialog also shows **the company**: each department's health now, its autonomy and how its briefs flowed in the last 7 days (how many, how many without failing, and the median time from sent to done).

**📚 The archive** (the map room's tab): what the company knows, shared by every office and every agent.

- **The company's knowledge base (a RAG):** notes, decisions, documents, the **glossary** (each term with its definition and synonyms) and the directives' minutes. **📥 Load** brings in files (Markdown, text, CSV, JSON, HTML; PDF and Word with `pdftotext` or `pandoc` on the machine), dropped or picked, or a web address; each one can be for the whole company, a department or a department, and valid until a date.
  - **You read it as a document** (rendered Markdown, ⬇ .md to download it): the readable text is kept as it is.
  - **The agents get it as an index:** each entry is cut into chunks by its headings, indexed by words (accent-insensitive, offline) and, if you turn it on in ⚙ › Archive, by meaning too (embeddings from local Ollama or an OpenAI-compatible API, stored next to each chunk). *How it was indexed* shows its chunks.
  - **On demand:** `search_knowledge` (MCP) returns the passages that answer a question, from the agent's repository, its department and the company, each with an id like `[k12§3]` to cite, and the glossary terms involved.
  - **On top of every brief and question:** a "📚 From the archive" block with the glossary terms it mentions and the most relevant passages (it can be turned off).
  - **🕳 Gaps:** what the agents searched and did not find (or found only partly). Answer it (a note, a doc, a term) and they will find it next time.
- **Skills:** written once, installed in the repositories you pick, in each agent's format (`.claude/skills/` for Claude Code, `.agents/skills/` for Pi, OpenCode and Codex). A department's own skill with the same name is never overwritten.
- **Connectors:** MCP servers that bring outside information (the issue tracker, the docs, a database), with their command or their URL. Installed in each repository's MCP config (`.mcp.json`, `.pi/mcp.json`, `opencode.json`, `.codex/config.toml`) without touching the rest; each agent asks you to trust them the first time. Never write a secret in one.
- **✨ Ask an agent:** describe the skill, connector or doc you need and pick an agent: it writes it and saves it in the archive with `save_knowledge`.

When something comes into the archive, the manager walks to the map room's glass with a card and says it. The terminal monitor shows the directives running and how many entries the archive keeps; its log tells what happens with your orders and in the archive.

## Loops: a repository worked step by step, with success criteria

A **loop** works one repository through a list of steps on its own, and moves to the next step only when the current one **meets its success criteria**. Open it with the 🔁 chip in the HUD, `i`, or 🔁 Loops in the work dialog (`w`):

- **its repository** (a registered one), **its interval** (it looks every **5 minutes** by default; from 1 to 1440) and **its tries** per step (5 by default);
- **its prompt** — what you want it to do, in your own words, with an example in the field — and **✨ Generate with an agent**: an agent (or the model in ⚙ › Models) turns it into a name, steps and success criteria that you can edit before creating the loop;
- **the loop's criteria**, which every step must meet ("the tests pass"), and **each step** with what to do and its own criteria ("POST /login returns a JWT"). A criterion can carry the command that proves it (`text :: npm test`). Criteria and steps can be added while it runs.

The office also has a built-in **HLA architecture monitor** (`Arquitectura HLA`): a system loop that runs when the office starts and every 12 hours, explores every registered repository and saves the relations their code says as found (yours stay yours), so the [architecture map](company.md#the-architecture-map) stays up to date. Its interval can be changed; pause or resume it from the loops dialog like any other loop. A monitor stuck on the old 10-minute default moves to 12 hours by itself.

Every interval it **looks at its repository**: if it is **working** (the step's brief is still open, or a session in its folder is in the middle of a turn — yours too: the loop does not interrupt you) or the agent **is asking you something**, it only waits. **Idle**, it moves on: the step that did not go yet goes (to an open session of the department, or a new one); the one that went is checked against its criteria. All met: the step is done and the next one goes. One not met: the same step goes again with what is missing (❌). Not reported: the agent is asked to check them. Whether the department works or is idle shows live in the dialog, with the countdown to the next look.

The agent reports each criterion with the MCP tool **`loop_report`** (or, a session launched in the background, with one line per criterion at the end of its answer: `✅ 1`, `❌ 2 — why`). You can mark one yourself (✓ / ✗): your mark stays over what the agent says. After its tries without meeting them, the step **waits for you** (✋ in the chip): ↻ retry it, ⏭ skip it or ✎ change it. When the last step is done, the loop's minutes go to the archive. The office never runs the checks: the agent does. API in [docs/api.md](api.md#loops-a-project-worked-step-by-step).
