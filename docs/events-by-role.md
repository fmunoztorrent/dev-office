# Events by role for the agent on duty

**English** · [Español](events-by-role.es.md)

An agent like Pi works alone, but it follows a team flow: it thinks as an architect, writes a failing test as QA, implements as backend, goes back to QA to see it green, reviews the code… This gives that flow **explicit events**, so the office shows who holds the turn and which phase they are in.

## Two event sources

| Source | What it reports | How |
|---|---|---|
| The integration (for example, the extension `integrations/pi/dev-team-office.ts`) | The mechanical part: prompt, each tool (start/end, error), compaction, the agent's end | Automatically, with the agent's hooks (`before_agent_start`, `tool_call`, `tool_result`, `agent_end`…) |
| The `skills/dev-team-office` skill | The semantic part: which **role** holds the turn and which **phase** it is in | The model runs `office-event.mjs` when it changes role or phase |

Both share the session through `DEV_TEAM_OFFICE_SESSION`: the extension sets it and the commands Pi launches inherit it. So when the skill declares `backend implement`, the edits the extension reports afterwards are attributed to Diego (backend), without inferring it from the file name.

## The `phase` event contract

```jsonc
// POST /v1/events/pi   or   WS { "type": "event", "source": "pi", "payload": … }
{
  "session": "pi-1234",
  "kind": "phase",
  "role": "qa",            // manager | backend | frontend | qa | devops | security (+ aliases: tester, sre, appsec…; retired: po/analyst → manager, tl → backend, designer → frontend)
  "phase": "red",          // see the catalog; English aliases are accepted (implement, approve, architecture…)
  "text": "2 tests fail: orders.cancel.test.ts",
  "from": "backend"        // optional; by default, the role that held the turn
}
```

The same skill's complementary events:

| Event | Use |
|---|---|
| `{ kind: "phase_end", text }` | Closes the turn: tools go back to being attributed by heuristic |
| `{ kind: "task", text }` | The user's request (dropped if the extension already sent it in the last 30 s) |
| `{ kind: "todos", todos: [...] }` | The kanban board |
| `{ kind: "waiting", text }` | It needs the user: the manager raises his hand and a banner shows up |
| `{ kind: "done", text }` | The end; the duplicate is dropped if the extension already sent it in the last 15 s |

What the server does with a phase:

- `session.turn` and `session.phase` become the event's role and phase.
- The following `tool_start`/`tool_end` events without an explicit `role` are attributed to `session.turn` and carry `phase`.
- `session.flow` accumulates the steps (40 at most); the side panel shows them as a timeline.
- In the `red` phase, a failed `tool_end` **does not count as an error**, because that is what TDD expects.
- The calls to `office-event.mjs` the extension reports are ignored so they do not show up as backend work.

## Phase catalog

**The user gives the orders** and decides what gets done; the manager orchestrates. Stories, criteria, priorities and acceptance are the manager's; design is frontend's; reviews are backend's. A `po`, `analyst`, `tl` or `designer` an agent still sends is drawn as the manager, the manager, backend and frontend.

The phase is sent with its English alias or its canonical id (the office stores the canonical one).

| Role | Phase (alias · id) | Meaning | In the office |
|---|---|---|---|
| `manager` | `story` · `historia` | Writes the user story | Goes to the whiteboard and presents it |
| `manager` | `criteria` · `criterios` | Defines the acceptance criteria | Whiteboard |
| `manager` | `prioritize` · `prioriza` | Proposes the backlog's order | Whiteboard |
| `manager` | `accept` · `acepta` | The increment meets the criteria | Jumps ✅ with confetti |
| `manager` | `reject` · `rechaza` | It does not meet the criteria | Shakes, orange bubble ❌ |
| `manager` | `analysis` · `analiza` | Understands the domain and the existing code | Thinks 🧐 |
| `manager` | `research` · `investiga` | Searches docs or the web | Works 🔎 |
| `manager` | `requirements` · `requisitos` | Documents the requirements | Whiteboard |
| `manager` | `plan` · `planifica` | Splits the work | Whiteboard |
| `manager` | `assign` · `asigna` | Hands out the work | Works 📨 |
| `manager` | `unblock` · `desbloquea` | Solves an impediment | Goes to the blocked one's desk and frees them |
| `manager` | `release` (`deploy`) | Ships | 🚀 the whole team celebrates at the table |
| `manager` | `architecture` · `arquitectura` | Technical design | Whiteboard 🏛️ |
| `manager` | `adr` | Records a decision | Whiteboard |
| `backend` | `review` | Reviews code | Goes to the last dev's desk 🔍 |
| `backend` | `approve` · `aprueba` | Approves the review | Jumps 👍 |
| `backend` | `changes` · `cambios` | Asks for changes | Orange bubble ✋ |
| `backend` | `refactor` | Cross-cutting refactor | Works ♻️ |
| `qa` | `test-plan` · `plan-pruebas` | Defines the test cases | Thinks 🧪 |
| `qa` | `red` | Writes a failing test (TDD) | Red label and monitor 🔴; the expected failure is not a bug |
| `qa` | `green` | The suite passes | Green checks and confetti 🟢 |
| `qa` | `regression` · `regresion` | Runs the full suite | Works |
| `qa` | `bug` | Reports a bug | Goes to the dev's desk with 🐞 |
| `qa` | `verify` · `verifica` | Manual or e2e verification | Works 🔬 |
| `backend` / `frontend` | `implement` · `implementa` | Implements | Types; code shows on the monitor |
| `backend` / `frontend` | `fix` | Fixes | Works 🔧 |
| `backend` / `frontend` | `refactor` | Refactors while green | Works ♻️ |
| `backend` | `migration` · `migracion` | Migrates data | Works; the server rack blinks |
| `frontend` | `ux` | Flows and wireframes | Works ✏️ |
| `frontend` | `ui` | Visual UI and tokens | Works 🎨 |
| `frontend` | `visual-review` · `revision-visual` | Reviews what was implemented | Goes to frontend's desk 👀 |
| `devops` | `infra` (`infrastructure`, `ci`) | CI/CD, containers, infrastructure | Rafa comes in by the office's door and works 🏗️ at a hot desk |
| `security` | `audit` · `audita` (`security-review`, `threat-model`, `hardening`) | Reviews the security | Inés comes in by the office's door and works 🛡️ at a hot desk |
| any | `blocked` · `bloqueado` | Cannot move forward | ⛔ and the manager comes over |

An unknown phase is not dropped: it shows as generic work with its name in capitals.

**Handover.** If the role changes and the new one works at their desk, whoever held the turn walks there with a card ("Diego, your turn: Implement"). If the phase takes the new role to the whiteboard or another desk, the previous one only announces it with a bubble.

## Reference flows

```
Backend TDD feature   manager criteria → manager analysis → manager architecture → qa red → backend implement
                      → qa green → backend refactor → qa green → backend review → backend approve → manager accept

Feature with UI       manager story → frontend ux → frontend ui → qa red → frontend implement → qa green
                      → frontend visual-review → backend review → manager accept

Full-stack            manager architecture → manager plan → qa red → backend implement → qa green
                      → qa red → frontend implement → qa green → qa regression → backend review → manager accept

Bug                   qa bug → qa red → backend fix → qa green → qa regression → backend review

Refactor              manager architecture → qa green (baseline) → backend refactor → qa green → backend review

Spike                 manager research → manager adr → manager prioritize

Review with changes   backend review → backend changes → backend fix → qa green → backend review → backend approve
```

To see it without Pi: `dev-team-office demo --pi`, the `p` key in the office or the **▶ TDD demo (Pi)** button in the web view.

## Installing in Pi

```bash
dev-team-office setup --only pi
```

(By hand: `cp -r skills/dev-team-office ~/.agents/skills/` and `cp integrations/pi/dev-team-office.ts ~/.pi/agent/extensions/`.) The same skill serves Codex, OpenCode and Claude Code: `setup` puts it where each one reads it.

`~/.agents/skills/` is the standard Agent Skills location Pi reads. For a single project, use `.agents/skills/` at the repo root.

Pi detects the skill by its description alone. It can also be forced with `/skill:dev-team-office`. After copying it with Pi open, use `/reload`.

## Decisions and limits

- **The model decides the role changes and the extension only observes.** Without native subagents the role on duty cannot be inferred reliably: the model declares it, since it knows which hat it is wearing.
- **One event per phase change, not per tool.** So the token cost is minimal (one short command per phase) and the extension covers the detail.
- **The script never blocks the agent.** If the office is off, it prints a notice and exits with 0. It only exits with 2 on a usage error, so the model fixes the call.
- **Without the extension, the skill works the same** (a default `pi` session), but the tools will not show in the office.
