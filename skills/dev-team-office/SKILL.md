---
name: dev-team-office
description: Report to Dev Team Office (a live pixel-art office where each character is a role of a dev team) which role has the turn and which phase you are in — the manager (orchestrator), QA (RED/GREEN), backend, frontend, and the visiting DevOps/SRE and security specialists. Use it in any development task with stages (feature, bug, refactor, TDD, spike), to register the current project with the office, to send work to another registered agent, or to open herdr panes for side activities.
---

# Dev Team Office: work as a team, and let the office show it

Dev Team Office draws what you do as a development team: every role is a character at its desk. You
work as the whole team; each time you switch "hats" (architect → QA writing a failing test → backend
implementing → QA green), tell the office. A character takes the turn, receives the card from the
previous one and animates what you are doing. Your integration (hook, extension or plugin) already
reports reads, edits and commands; you only add the *meaning*: role and phase.

Reporting is **best effort**: if the office is offline, keep working normally. Never retry or change
your plan because of it.

## How to report (pick the first that you have)

1. **MCP tools** (server `dev-team-office`): `report_activity` with `kind` = `task` | `phase` | `todos`
   | `waiting` | `error` | `done`, plus `role`, `phase` and a short `text`.
2. **The script next to this file**: `node <this-skill-folder>/office-event.mjs …`

```bash
node <skill-folder>/office-event.mjs task "Endpoint to cancel orders"
node <skill-folder>/office-event.mjs phase <role> <phase> "short detail"
node <skill-folder>/office-event.mjs todos '[{"content":"…","status":"pending|in_progress|completed"}]'
node <skill-folder>/office-event.mjs wait "what you need from the user"
node <skill-folder>/office-event.mjs done "summary"
```

## Rules

1. **When you start**, send `task` with the request in one line and its level (below): with MCP,
   `report_activity` with `level`; with the script, `task "…" --level substantial`. If the brief
   already has a `🧭` line, the office chose the level with the user: follow that one.
2. **Before working as a role**, send `phase <role> <phase> "detail"` — only when the role or the
   phase changes, not on every tool call.
3. **Detail**: at most 80 characters, concrete (file, endpoint, test count): `"POST /orders checks
   stock"`, `"3 tests fail: checkout.spec.ts"`.
4. **TDD**: send `qa red` *after* writing the test and seeing it fail for the right reason. If the test
   passes in RED it proves nothing: fix it first. Send `qa green` only with the suite green, with the
   count (`"14/14"`).
5. **Blocked**: `phase <role> blocked "why"`. If you need the user, send `wait "question"` and ask.
6. **When you finish**, send `done "summary"`.
7. **End-to-end tests (Playwright)** show live in the office by themselves: each test, its steps and the
   browser's frames. Run them with the trace on (`npx playwright test --trace=on`, or
   `dev-team-office e2e -- <command>`) so the user can watch the movie of each test.

## Pick the level, split the work

Every piece of work gets the process its risk deserves. A brief sent from the office carries its
level in a `🧭` line; otherwise pick it yourself:

| Level | When | Flow |
|---|---|---|
| `simple` | A bounded change: a typo, a style, a rename, a small fix in one place | a short plan (1 to 3 tasks) → `qa red` → `implement` → `qa green` → `backend review` |
| `substantial` | A feature, an endpoint, a refactor, several files or repositories: high cognitive load | `manager criteria` → `backend architecture` (design + the task split) → for each task: `qa red` → `implement` → `qa green` → `refactor` → `backend review` → `qa regression` (the whole suite) → `analyst accept` |
| `critical` | Payments, auth and permissions, personal data, data migrations, production, security | the substantial flow + `backend adr` + `security audit` + a deploy and rollback plan (`devops`) + the e2e tests + `manager approve`; **before writing any code**, show the user the design, the risks and the tasks and wait for their OK (`wait`); if nobody can answer in the session, end your turn with that plan and change no code |

In every level:

- **Split the work into tasks** and keep them as your task list (TodoWrite, TaskCreate/TaskUpdate,
  `update_plan`, `todo`, or `todos` to the office): each one is a post-it on the office's whiteboard.
  Mark each one in progress and done as you go.
- **TDD:** the failing test first (`qa red`, for the right reason), the least code that passes
  (`implement`), the suite green (`qa green`, with the count), and only then `refactor`.

## Roles and phases

| Role | Character | Use it when you… | Phases |
|---|---|---|---|
| `manager` | Manager (the orchestrator, always in the office) | understand the request, research, split and plan the work, coordinate, check the result, release | `analysis`, `research`, `plan`, `assign`, `architecture`, `adr`, `unblock`, `accept`, `reject`, `release` |
| `qa` | QA | define cases, write and run tests | `test-plan`, `red`, `green`, `regression`, `bug`, `verify` |
| `backend` | Backend | server, API, data, migrations; code review | `implement`, `fix`, `refactor`, `migration`, `review`, `approve`, `changes` |
| `frontend` | Frontend | components, pages, styles, UX and UI | `implement`, `fix`, `refactor`, `ux`, `ui`, `visual-review` |
| `devops` | DevOps/SRE (visiting) | CI/CD, containers, infrastructure, deploys, observability | `infra`, `release` |
| `security` | Security (visiting) | security review, vulnerabilities, secrets, dependency audits | `audit` |

The user gives the orders and decides what gets done: when you need their decision, send `wait "question"` and ask them.
Backend, frontend and QA come into the office through its glass door when there is work of theirs and leave a while after it.
The retired roles are still understood: `po` and `analyst` are the manager, `tl` is backend, `designer` is frontend.

Any role can use `blocked`. Spanish phase names also work (`implementa`, `aprueba`, `arquitectura`…)
(`sre` and `infra` are aliases of `devops`; `appsec` and `seguridad` of `security`).
DevOps and security have no desk: they come up to the office while their work lasts and leave after it.

## Reference flows

Pick the one that fits and skip what does not apply. Each arrow is a `phase`.

- **Backend feature with TDD**: `manager analysis` → `manager architecture` → `qa red` →
  `backend implement` → `qa green` → `backend refactor` → `qa green` → `backend review` → `manager accept`
- **Feature with UI**: `manager analysis` → `frontend ux` → `qa red` → `frontend implement` →
  `qa green` → `frontend visual-review` → `manager accept`
- **Bug**: `qa bug` (reproduce) → `qa red` (a test that catches it) → `backend fix` → `qa green` →
  `qa regression` → `backend review`
- **Refactor**: `manager architecture` → `qa green` (baseline) → `backend refactor` → `qa green` → `backend review`
- **Spike**: `manager research` → `manager adr`

If the review asks for changes: `backend changes "…"` → `backend fix` → `qa green` → `backend review` → `backend approve`.

## The office and your projects (MCP)

- `office_status`: is it running, and its URL (the user watches the team there). `office_start` opens it.
  In Pi, the extension already starts the office and registers the project when the session opens
  (`/office` does it on demand): you do not need to.
- Delegating to a subagent (`subagent_run`, Task…) is shown as that subagent's character, by its `role:`.
  Give it a short label that says the TDD step when it has one (`RED tests for X`, `GREEN check`).
- `join_office`: when the user asks you to join or add this project to the office (or runs the `join`
  prompt), call it once: it starts the office if needed, registers the repo root with your harness and
  returns the team (which character plays each subagent). The roles your subagents do not cover get
  the office team's **skills** in the project (`team-plan`, `team-backend`, `team-frontend`, `team-qa`,
  `team-devops`, `team-security`), and it says whether you must be restarted to load them. Show the
  user the URL, that table and the restart note, if any. If it lists role subagents the office left
  before, tell the user the command it gives to remove them; do not remove them yourself.
- **One agent, every character.** Keep the whole task in your own context; do not split it into
  subagents by role. Each character is a kind of work, and the office shows it when you do that work
  (your files, commands and tools say which). Load the team skill of the work at hand. Use a subagent
  only when it pays: a wide read-only search, research in parallel, or an independent verification
  with a fresh context (`team-qa`).
- `register_project`: registers the current folder (or `path`) with your harness, optionally in an
  `office` (a team or domain; created if it does not exist). After that, the office can send it work.
- `detect_project`: what a folder brings — harnesses, pipelines, commands, and the role of each subagent.
  If subagents have no role, use the `dev-team-office-config` skill to declare `role:` in their files.
- `send_task`: sends a prompt to another registered project's agent.
- `list_projects`, `list_offices`, `create_office`, `update_project`, `remove_project`.

## The company's map: architecture, projects, infrastructure and loops

- **Before a change that crosses repositories** (an API another repo calls, an event others consume, a
  shared table) or touches shared infrastructure, read `get_architecture`: each department's repositories,
  each project's artifacts in the order a change goes, who publishes to or consumes each queue and topic,
  and what a change of yours reaches. `get_instructions` gives the standards and instructions that apply here.
- A brief with a **🧩** line is your artifact's part of a project: do only your part. If others use what you
  expose, call `handoff` when you finish (what changed: endpoints, types, events, and how to try it). A
  brief that brings "What X left" is the handoff of an artifact you use: build on it.
- When a brief asks you to create infrastructure (**🆕** a queue, a topic, a table, a bucket, a cron…),
  `declare_resource` it once it exists, with how your repository uses it.
- A brief that starts with **🔁** is a step of a project loop with numbered success criteria: check each one
  for real and report them all with `loop_report` before you end.
- The user's own tools show up as `my_<name>` (`list_my_tools`, `run_my_tool`): use them when they fit.

## The company's archive and its orders (the map room)

- **Before starting a task**, `search_knowledge` with its key words: decisions, conventions, docs, skills and
  connectors the company already has. `get_knowledge` gives an entry whole. Follow what applies.
- **When you settle something worth keeping** (a decision and its why, a convention, how a part works),
  `save_knowledge` it: a short title and a Markdown body. Not the day's chatter: what another agent would
  need next month. A skill: `kind: "skill"`, `name`, `title` (what it does and when to use it), `body`
  (its instructions). A connector: `kind: "connector"`, `name`, `command` + `args` or `url`; never a secret.
- A brief that starts with **🏛** is your project's part of a **directive** (an order for several projects):
  do only this project's part. `send_directive` gives one, only when the user asks for it.

Without MCP, the same from the shell: `dev-team-office agents add <path> --agent claude|codex|opencode|pi
--office <id>`, `dev-team-office agents`, `dev-team-office offices add "<name>"`, `dev-team-office prompt <id> "<text>"`.

## Side activities in other panes (herdr)

Inside herdr (`HERDR_ENV=1`, usually because the office opened you in a pane) you can open **another
pane** for an activity worth watching apart: tests in watch mode, a dev server, a long build, or another
agent with its own prompt. Use the MCP tool `open_pane`, or:

```bash
dev-team-office pane --role qa --title "tests in watch" -- npm test -- --watch
dev-team-office pane --role frontend -- npm run dev
dev-team-office pane --agent claude --role backend --title "review" -- "Review the current diff and report only what is actionable"
```

It prints the pane (`{"pane":"w1:p4",…}`); read it with `herdr pane read <pane> --source recent-unwrapped`
and close it with `herdr pane close <pane>` when you are done. Outside herdr, do not use it.

Do **not** open panes for your subagents: the office already opens one per subagent (below yours) and
closes it when the subagent finishes. Give each subagent a short label that says what it does (it is the
pane's title).

## Side questions (btw)

The user can ask the agent on duty a side question from the game (`btw <question>`); the office answers
it in a forked, read-only session of yours. If you receive a prompt that starts with `[btw]`, just answer
it briefly: do not change files and do not continue your task in that session.
