# Usage guide

**English** · [Español](usage.es.md)

This guide covers day-to-day work with the office. If you have not installed it yet, start with [installation.md](installation.md).

## The idea

**The game is the frontend and the agent is the backend.** Coding agents (Pi, Claude Code, OpenCode, Codex) do the work and tell the office what they do, through their hooks, plugins or extension. The office draws it: each character of the team is a kind of work (the manager, who orchestrates, and backend, frontend and QA, who come when there is work of theirs), and it shows when that work is done, whether one agent does the whole task with its context or a subagent takes a part. It also sends them tasks and pipelines. It never runs work on its own.

## Three ways to watch

| Where | What you see | How |
|---|---|---|
| **The monitor** (terminal, inside herdr) | How many agents, subagents, panes and tasks there are; each agent with its task and what it is doing, its subagents below, who on the team is working and the log | `dev-team-office` inside herdr, or `dev-team-office monitor` in any terminal |
| **The game in the browser** | The pixel-art office, full screen, in the **front view** (the usual one) or the **isometric top-down** one | `http://127.0.0.1:4317` (`o` from the monitor or the log) |
| **The game in the terminal** | The same office, in colored half blocks | `g` from the monitor or the log; outside herdr, also `dev-team-office game` |

Outside herdr, `dev-team-office` shows the **log**: one line for each thing that happens. `g` opens the game right there and `o` opens it in the browser.

**Terminal requirements:** at least 60×18 (it looks good from 120×36). It looks best with *truecolor*: iTerm2, Ghostty, WezTerm, Kitty, VS Code's terminal and Claude's have it. Others use 256 colors; force it with `--color truecolor|256`.

### The monitor

```
▣ DEV TEAM OFFICE 0.6.0  🏢 Main office  http://127.0.0.1:4317  herdr w1:p1  12:04:31
  ● 2 active agent(s)   🤖 1 subagent(s) running   👥 3 of the team working   🪟 3 pane(s)   📨 1 task(s) running
─ AGENTS ────────────────────────────────────────────────────────────────
 ● Pi · shop            running     Add discount() to the cart       ▸ Andrés: $ npm test      12s
   └ 🧪 Andrés     ex-qa          🔴 RED: discount tests            ▸ $ npm test              8s
 ✋ Claude · api        waiting     Fix the login                    ▸ Marco: needs your permission
  TEAM  Andrés in red · Diego working · Marco waiting
─ LOG ───────────────────────────────────────────────────────────────────
  12:04:22  Andrés     🤖 RED: discount tests
  12:04:25  Andrés     ✖ Failed: $ npm test · …
  o browser · g game · ←→ office · q close the office
```

Keys: `o` opens the game in the browser, `g` opens it in the terminal (`q` goes back to the monitor), `←`/`→` switch office and `q` quits. If the monitor started the office, `q` also closes it.

When an agent leaves a service running in the background (a dev server, a watcher…), a **SERVICES** section lists them, numbered: `1`–`9` open that service's log in a herdr pane below its agent's (`tail -F`), and `l` the newest one running.

When an agent asks you something, a **WAITING FOR YOU** section shows it on top: `r` lists its options, `1`–`9` answer, `x` cancels the question and `esc` goes back (see [When an agent asks you something](#when-an-agent-asks-you-something)).

"Of the team working" counts real work: announcements (a task handed out, a pane opening or closing) do not move it.

### The game's views (browser)

- **Front:** the usual one and the default view. The glass wall and the city are at the back and the floor faces you.
- **Top-down (isometric):** the same office seen from above and at an angle:
  - the floor as a rhombus, the window wall and a side wall;
  - furniture as volumes;
  - people standing, each one in front of or behind what it should be;
  - the office is the top floor of a glass tower, in muted colors so the office stands out (at night, with some windows lit), and behind the tower is the same landscape seen through the windows: sky, sun or moon, weather and city.

To switch views: the ◇ button (top right), the `v` key or **⚙ › General › View**. The choice is saved in the settings and every window follows it. The terminal game always uses the front view.

In both views (and in the terminal game):

- **The bubbles say what each one is doing in words** ("Running the tests", "Reading cart.js"), never the command line. The `follow` viewer of a subagent shows the command too, dimmed, under the words.
- **Each subagent is a newcomer:** a translucent extra of its role (another name, the same shirt) who comes in by the office's glass door, gets a desk of their own in the front row or in the office's wing (it appears with them and goes with them; when every one is taken, at the meeting table), does the subagent's work and leaves when it ends. Their desk's plate says who they are and which project they came for.
- **The visiting specialists, Rafa (DevOps/SRE) and Inés (security),** have no desk either: when the agent's work is theirs (a deploy, a container, a CI workflow; an audit, a scanner, a key) they come in by the office's door the same way, solid and always the same person, and leave when the turn ends.
- **The whiteboard with tickets** expands when clicked: the tasks as post-its in three columns. In the terminal, `t` or Enter there opens a new request.
- **The context bar** (browser, small, next to the weather): how much context the focused session's agent has left, or the latest one that reports it, with the tokens used and a notch where it compacts by itself (⚙ › Models, 400k by default: the office asks the agent to compact when its turn ends).
- **A badge over each character** says what their agent is doing, as small as it gets (`✏️ cart.js`, `🧪 tests`, `💾 commit`); it goes when the turn ends.
- **The buttons (the dock):** four, at the bottom center, each with its name: **News** (what is going on, told as a story), **Contacts** (everyone there is, to write to them), **Ideas** ([recommended tasks](#not-sure-what-to-ask-for)) and **More**, with everything else the office can do, each with a line saying what it is for; what only a programmer needs comes last, under *For developers*. **Ask** floats just above them. The selector of offices and the settings (⚙) are at the top left, and a chip shows up beside them only when there is something behind it: the programs left running, the routines, a question for you, a proposal.
- **The models in use** (bottom left, in the game's pixel font): only while work is running: each session mid-turn's model as its agent reports it, and the running tasks' and pipeline stages'. It goes away by itself when everything finishes (no stale session or active-profile line staying on screen).
- **The status of each character is the agent's real one:** while its turn is open (a long command, a long think) it shows *working*, never *free*; a failing command is not *blocked* (that is for waiting on you, errors the agent reports and a blocked phase).
- **On a phone, each dialog is a screen, as in an app:** a list opens what you pick over it, and ← (or Esc) comes back; the whiteboard has a tab for each column, and the contacts open each conversation over the list.
- **Contacts (💬, `w`):** everyone in the company, as the chats of a phone: the team, whoever came up now (newcomers, specialists, a second agent's character), the departments' personas, the characters that work for you and the experts. Who waits for your answer comes first, then whoever you talked to last. Pick someone and write: they get to work, tell you how it goes, ask you what they need with its answers ready to press, and deliver there. The top of the conversation says what they are on, **the agent doing it and how much context it has left** (the same meter shows when you hover them in the office), and a button opens their card. On the computer the list starts with **Create a character** ([more](characters.md)).
- **A prompt straight to an agent (⌨, or `k`):** what you write goes as it is to the agent you pick (any installed here; it remembers the last one), in a registered project's folder or **the office's own folder** (*🏢 La oficina — mejorar el juego*, the first choice: it works on this game's code, so you can ask for improvements straight from the office). Plugin personas' own folders (where their agents live) are not listed as destinations, and the office folder is not repeated. **The office decides whether it continues a context:** that agent's session open there (its extension takes it), or its last session there if it moved in the last 12 hours and is not mid-turn (Claude Code, OpenCode and Pi resume it by its id); otherwise a new session. The dialog says which before you send, and **Start a new session** skips it. The office only knows the sessions it saw since it started. Opened from the dock it has no article list; a plugin can hand it an input (the YouTube researcher's article, **Use as input for a prompt**): it shows attached (it cannot be removed) and its long title is clipped on one line, and its text (or, when it does not fit, its archive id) goes with your prompt. **The office reads whether you ask something or ask for work**, with an input attached or straight from the dock: first from the words, without a model (a question: a question mark, an interrogative, "explain…", "summarize…", "give me a table…"), and if the words are ambiguous it asks the intelligence model in ⚙ › Models (a lightweight one is best, such as Haiku, DeepSeek flash or Luna; `POST /v1/triage`), which only classifies (`ask` or `do`, with its confidence) and never runs anything; if the model is off, fails or is unsure, the words' criterion stands. A question goes to that agent and model, read-only and not counted as work, and **its answer shows in the game, in a thread modal** (with the article attached when there is one). There you can keep asking: each new input goes with the input when there is one and what was already asked and answered, and the thread keeps the conversation until you close it. When in doubt, a prompt with an input attached is a question, while one straight from the dock is work and goes to the agent at once. The box is multi-line: **Enter** starts a new line and **Cmd+Enter / Ctrl+Enter** sends. A request to do something (create, fix, publish, add to the archive…) leaves the thread and goes to work as a task right away: the dialog closes and the office takes the requirement (the manager and the team pick it up). **Every prompt you send is saved in the archive as a `prompt` entry** (with its agent, model, the session id that took it when there is one, and its result: the answer or the finished task's output); a new result updates the same entry. In the archive, **⌨ Use as input for a prompt** attaches any saved entry (a summary, a prompt result, a note or a document) to another prompt and session.
- **The status card (⏱):** every 5 minutes a card appears for 30 seconds, with a countdown, listing what every agent connected to the office is working on (and the ones waiting for you). A click on ✕ closes it early.
- **The sky has life:** birds in a V by day, a plane now and then (its contrail; at night, its lights), a hot-air balloon on calm days, bats at dusk, shooting stars and a satellite on clear nights. Nothing flies in the rain.

### Around the office (browser)

The same office can be seen in the browser at `http://127.0.0.1:4317`, **full screen**: everything goes inside the game.

- **⚙** (top left, or `c`): settings. **⛶** (or `f`): the browser's full screen. **🏢** (top left, or `o`): which office to watch, if the company has more than one.
- **News** (in the dock, or `a`): the **activity**, a log you read over the office, told like a story: what the agents do in plain words, one line per person and stretch of work that grows as they go (“Diego reads 3 files, searches the code and runs the tests”), never a command or a tool’s name (hover a line for the detail; the terminal has it all) and, with *office life* checked (it is saved), the chit-chat, dreams, lunch and fires. Closed, a counter tells you what is new.
- **Under way** (in *More*, or `p`): the **work**: the session you follow, its task, its progress and its flow by role, the pipelines and tasks sent (with ✕ to cancel them), the demos and a new request.
- **Click a character, or a newcomer (a subagent):** **their sheet** opens on the right: who they are and what they are doing, *What they did lately* (told like the activity), and **what you can do with them**, one click each: the questions that make sense for them (the manager, how the team is doing, what is blocked and how the project is built; someone working, what they are doing and how much is left), the whiteboard, the daily or the architecture. Below, the box to write anything else (Enter sends, Shift+Enter is a new line); the conversation appears as soon as there is one. What they are doing, how much is left, how the team is going and whether anything is blocked are answered by the office itself, from what it already knows (the title of the requirement they are working on, what they do now, the activity, the session's plan, who waits for you): no agent runs, no tokens. Any other question is answered by their agent — a newcomer's, by their own subagent's session — and they say it in the office too (see [btw](#btw-a-side-question)). Someone who is not working has nothing to tell you: their sheet only shows what they did last. 👋 greets them.
- **Click the whiteboard** (or `t`): a new request. `esc` closes the sheet or the activity.
- **Background services:** when an agent leaves a service running (a dev server with Claude Code's `run_in_background`, `npm run dev > dev.log 2>&1 &`…), a unit of the server rack lights up in cyan and the **▶** chip shows up in the HUD. **Click the rack** or the chip (or `l`): the list of services and a terminal with what the chosen one prints, live. Inside herdr, **⧉ Open in herdr** follows its log in a pane of its own (`tail -F`). The office only watches them: the agent starts and stops them.

## The first time

The first time you open the office in a browser, the manager shows you around in a minute: who is here, how to see what each one is doing, how to give them something, where the news are and which button asks for anything else. You learn it by doing it, with a **practice task** that spends nothing and changes nothing. **Skip** closes it at any point, and it comes back from **More › Tour**.

If there are agents on this computer that do not tell the office what they do, a line at the top says so, and **See how** gives you the one line to paste in the terminal to connect them.

## Not sure what to ask for

**Ideas** (💡, in the dock) recommends tasks for whoever is free, each one with why it is worth it, and the same ones are on the card of anyone with nothing to do. **Assign** starts it right away; **Not interested** takes it off the list. Nothing starts until you assign it. They come from:

- work that was cut halfway (a restart, for one) and can go on where it was;
- a check-up of your projects' folders: keys that could be published, no automated tests, pages that are not ready for a phone, pictures without a description, no guide, notes left for later;
- things that are always good to have done: trying it as a customer would, finding confusing words, explaining the project in plain words… These only look and tell you;
- the plugins' personas.

Making the list uses no model and spends nothing. **Find more ideas** does: an agent reads your projects and proposes new ones, so it asks you first.

## Asking the team for something

| From | How |
|---|---|
| The game | Click the whiteboard (with tickets it first expands them as post-its: **✚ New request** there), or `t`. You write only what you need, for the department you are watching: the manager decides where it goes (the repository you name, the ones your words reach, or asks you which) |
| The terminal | `dev-team-office task "Add pagination" --agent pi`, or `dev-team-office prompt <id> "…" --pipeline <entry>` |
| Your agent | Directly in its session: the office sees it all the same |
| Another agent (MCP) | The `send_task` tool |
| The map room | **Your order**, as the CEO: click the map room (top right) or press `m`, tab 🏛 Orders, and write only what the company must do; the planning sees which areas it touches and routes it (`send_directive` over MCP). Tab 📜 Directives shows the company's directives (its standards), to read. See [The map room](work.md#the-map-room-orders-directives-and-the-archive) |
| A product's PO | Each product (a folder and its agent) has its own product owner at her desk in Development: click her and ask (she answers, without a task) or hand over work (it goes straight to that product's agent, without the manager's review). Martina, the head of product, lists them and adds new ones ([Plugins](plugins.md#product-owners)) |

Each brief goes with its scope in front (a line starting with 📁): the agent works only inside its project's folder and only on what was asked. That line is not part of the request: the whiteboard's title is only what you wrote. OpenCode also gets a real rule (files outside the folder are denied).

**Model profiles** (⚙ › Models): a profile says which model each role uses. Anthropic's (Sonnet; Opus for the architect, Haiku for QA) and OpenCode's (its free models) come ready, and **✚ New profile** adds yours. By default each agent uses its own model; the profile chosen in the brief (or the default one in ⚙ › Models) is used when a **new session** opens (the agent starts with the profile's model) and by a pipeline's stages that set no model (each one, its role's). An open session keeps its model.

The task arrives like this:

- **To an open session:** Pi and OpenCode get it instantly. Claude Code gets it right away if it is free, or when its turn ends.
- **Without an open session:**
  - Inside herdr, the agent opens in a new pane with the prompt.
  - Outside herdr, it runs in the background.

In a pane, the office **confirms that the agent started its turn** (it asks herdr). If it does not start, it waits for the agent to be free and retries once. If the freshly opened pane is already busy (`agent_pane_busy`, you are using it), the office leaves that pane alone —it does not close it, it stops following it— and opens another one, a few times at most (three attempts in all). Only when that fails too is the task marked **failed** with the reason —`the agent did not start its turn in pane w3:p9 (herdr: agent_prompt_stalled | agent_pane_busy)`— instead of staying "in progress" forever.

## herdr: one pane per agent and per subagent

Inside herdr:

- your agent opens in a pane next to the monitor (⚙ › Terminal › "Agent on open");
- each **subagent** it launches opens in **its own pane**, below the agent. There you see:
  - who it is (its character) and its task;
  - each tool it uses and its commands' output;
  - the phase (🔴 RED / 🟢 GREEN) and, at the end, its report.

  The ones running at the same time sit side by side. Each pane closes by itself a few seconds after its subagent finishes.
- the agent may open more panes for its activities: `dev-team-office pane --role qa -- npm test -- --watch`.

The subagent is still run by its harness; the pane only **shows** it, with `dev-team-office follow`. Turn it off in ⚙ › Terminal › "Each subagent in its pane", or with `dev-team-office config herdr.subagents off`.

## When an agent asks you something

An agent may stop to ask you: a permission ("Allow?"), a choice between options, a question. You answer from the office: **Claude Code**, wherever it runs (any terminal or the desktop app); the others, inside herdr:

- **In the game (browser):** the **✋** chip at the top left ("Pi is asking you") opens the question, with a button per option. Also `r`, or a click on the manager while he waits with his hand up. `1`–`9` choose, and "Cancel the question" presses Esc.
- **In the monitor:** the **WAITING FOR YOU** section. `r` lists the options, `1`–`9` answer, `x` cancels and `esc` goes back.

Your answer is pressed in the agent's pane, as if you were there: the arrows to the option, and Enter. If the question changed or was already answered in the pane, nothing is pressed and the office shows what the screen says now. The office reads the questions from the screen (Claude Code's permissions, Pi's and OpenCode's questions, an extension's "Allow?"), so it works with any agent. Outside herdr it cannot see the other agents' screens: you answer in their terminal.

**Claude Code does not need herdr.** When it asks for a permission, asks you a question or finishes a plan, its dialog shows on the computer and in the office too, and whatever you answer first counts. You see exactly what it will run or change; you can say yes this time, yes for this session (it never writes a rule for good) or no. The office never decides for you: without an answer, the dialog stays where it was. A task the office runs in the background waits for you for hours (11 and a half), so you can answer from your phone when you see it; without an answer it goes on without that permission. The `PermissionRequest` hook brings it: run `dev-team-office setup --only claude-code` once. Writing an answer of your own is done on the computer.

**A task in the background that ends with a question** («Shall I publish it?») calls you too: **Answer** shows what it said and a box to write in, and its agent goes on from there. Claude Code continues that same session; the others start one that is told what you had asked and what they answered. **No need** leaves it. Answering gives no permission the agent did not have.

What the office cannot answer for you (a login the agent asks for, a question outside herdr) shows in the banner with **See what it needs**: it opens the sheet of whoever brings it (the manager, hand up), which says what the agent waits for, in which project, and that you answer it in its terminal; instead of their usual suggestions (how the team is doing, a daily), which have nothing to do with it. Once you answer, it goes away by itself.

## Adding projects and teams

- **`join`** adds a project in a single step: it starts the office, registers the repo root with its agent and tells you which character plays each subagent. It is available as an MCP prompt (`/mcp__dev-team-office__join`), as an MCP tool (`join_office`), in Pi (`/office`) and in the terminal (`dev-team-office join`).
  - It gives the agent the office team **as skills** (`team-plan`, `team-backend`, `team-frontend`, `team-qa`, `team-devops`, `team-security`) for the roles its own subagents do not cover, in the folder its agent reads: `.claude/skills`, `.opencode/skills`, `.pi/skills` or `.agents/skills`. The agent keeps the whole task in its context and each character shows when its kind of work is done; no subagents by role. Details in [installation.md](installation.md#if-your-agent-brings-no-team-the-team-as-skills).
  - `--team <pack>` picks another pack and `--no-team` adds none.
- **⚙ › Repositories** (or `dev-team-office agents add <path> --agent <cli>`) is the maintainer: full path, CLI and office.
- **One office, several projects:** register one agent per project folder (`api-payments` with Claude Code, `bff-web` with Pi…). The brief groups them by project, each one works only inside its folder, the sessions list says which project each one is, and when more than one is active each line of the log is tagged with its project.
- **Offices:** a company can have several (teams or domains), each one with its time zone, its city (its weather) and its characters. Create them in ⚙ › Company or with `dev-team-office offices add "Payments" --timezone Europe/Madrid`.
- **Team packs:** `dev-team-office team skills --agent <pi|claude|opencode|codex> --project .` leaves the team's skills (what `join` does); `team remove` takes away the role subagents the office left before; `team install example` installs the team as subagents, one per role, if you want them.

## Talking to someone

In Contacts it is a chat; in the office you are in front of a person, as in a role-playing game. It is the same conversation: what you ask in one place goes on in the other.

- **In Contacts, the last thing said is at the bottom,** and the chat opens there. Scroll up for what is older: it comes as you go up, and what arrives meanwhile does not move you. What you asked the team is still there after you reload the page.
- **What they gave you, you can judge.** In Contacts, 👍 and 👎 under it; in person you answer «I liked it, thanks» or «Not what I wanted…». If you say what was wrong, they do it again, and either way they are reminded of it the next time.
- **How to go on** comes as buttons: what they suggest for that very thing («Make it shorter»), or what usually helps. You can always write something else.
- **In front of someone, everything happens there:** the whole answer, what you have said before, and what an agent of yours needs from you (the manager tells you). Nothing of the talk opens the phone, a dialog or Contacts.

### Talking aloud

Press 🎤 beside the box, talk, and what you said goes when you stop. Touch the box while you talk and your words stay there for you to change them. They answer you aloud when you talked to them; in ⚙ › General you choose that, always or never. 🔊 under a message says it once.

It is free: it uses the voices of your device and the ears of your browser. **What you say is written on your device when the browser can.** If it needs its own service on the internet (in Chrome, Google's), the game tells you and asks first. A browser that cannot hear shows no 🎤.

## Who to talk to

Each one in the office is there for something, and their sheet says so (the manager's, or `?`, has the whole guide):

| You want… | Go to | How |
|---|---|---|
| To know how the team is doing, what is blocked, or something about the project: how it is built, which repositories a change touches, where each thing is | **the manager** | a question on his sheet (with `?`); he answers from the repositories |
| To get something **done right now** | **the manager** | an order on his sheet (no `?`): it goes to work at once, to the repository you name |
| Someone to **watch something and tell you** | **a character you create** | 💬 Contacts › Create a character: say what you need ([more](characters.md)) |
| A **whole piece of work**, with its analysis, development and tests | **the whiteboard** | a brief (`t`, or click the whiteboard) |

The others (frontend, backend, QA, the visitors and the newcomers) are asked about **what they are doing**. While they are not working on anything there is nothing to ask: their sheet only shows what they did last, and a question to them (from the log or the API) gets who to go to instead, without running any agent.

## btw: a side question

From the game you can ask the **agent on duty** of the office you are watching something about the domain, the team or what they are doing, without interrupting its work: click a character and write your question on their sheet (on the manager's, you talk to the whole team), or press `b` in the terminal game. Also `dev-team-office btw "who is on the tests?"`.

**Talk to a character directly:** click them and write on their sheet, like a chat. A question (ending in `?`) goes to the agent of the **project and task that character is working on**, and they answer you about it (someone who is not working on anything tells you [who to talk to](#who-to-talk-to) instead), in their bubble and on their sheet, which keeps the conversation; anything else is **an order**: an agent gets to work right away, even if that character is free. It goes to the repository you name or the department's only one; with several, you pick one right there. With a session chosen in 📋 Work, that one answers. In the terminal game: pick them (`tab`) and `m` or `b`.

It is Claude Code's `/btw` brought to every harness: the session that worked most recently in that office answers (or the one of the character asked), **forked and not saved** (`claude --resume … --fork-session`, `opencode run --session … --fork`), read-only; if it cannot fork (Pi, Codex) or there is no session, it answers with that session's project, task, plan and latest steps (or the office's registered agent, with a summary of what is going on). Whoever holds the turn stays thinking and answers out loud; the full answer shows on their sheet (or, if it is not open, in a card at the top), in the activity, and is saved.

## The full CLI

| Command | What for |
|---|---|
| `dev-team-office` | Starts the office. Inside herdr it opens the monitor (`--no-monitor`: the log); outside, the log |
| `dev-team-office monitor` | The activity monitor (of the running office, or it starts one) |
| `dev-team-office game` | Outside herdr it goes straight into the terminal game; inside herdr it opens the monitor (the game, with `g`) |
| `dev-team-office serve` | Only the API and the log, no keys (in the background) |
| `dev-team-office start` · `stop` · `restart` | Starts the office in the background (its log in `~/.dev-team-office/office.log`), stops the running one (in the background or in a terminal), or restarts it with the installed code. With work in progress, `stop` and `restart` wait for it; `--force` does not |
| `dev-team-office watch` | Another terminal watching the same office's game |
| `dev-team-office status` | Is it running? Version, port and socket |
| `dev-team-office join [path] [--agent <cli>] [--office <office>] [--team <pack>\|--no-team] [--open]` | Adds a project to the game and completes its team with the office's (see above) |
| `dev-team-office agents` · `agents add` · `agents set` · `agents rm` | The repositories: each with its agent, its department and its instructions |
| `dev-team-office offices` · `offices add` · `offices set` · `offices rm` | The departments (also `departments`); `--kind research \| marketing` gives one its kit ([R&D and marketing](company.md#departments-that-are-not-software-rd-and-marketing)) |
| `dev-team-office plugins [list \| on <id> \| off <id> \| departments <id> <department>…\|auto \| purge <id> \| tools \| run <tool> key=value…]` | The persona plugins: on or off, the departments each works in, its data, and its MCP tools (the YouTube researcher's `youtube_videos`: `plugins run youtube_videos playlist=<URL>`) ([more](plugins.md)) |
| `dev-team-office engines [list \| on <id> \| off \| install <folder\|id> \| uninstall <id> \| new <id> \| check]` | The graphics engines that draw the office; `themes`, the same for how its people look ([Engines and themes](engines.md)) |
| `dev-team-office marketplace [list \| add <owner/repo\|URL\|folder> \| update [source] \| remove <source>]` | Your sources of engines and themes: repositories (private ones too) or folders ([Your sources](engines.md#your-sources-a-private-marketplace)) |
| `dev-team-office archive import <file or URL>` · `archive article <playlist URL> ["<direction>"]` | A document into the archive (a YouTube URL, with the YouTube researcher on: its transcripts) · asks R&D for an article from a playlist's transcripts |
| `dev-team-office activity [--days 30] [--json]` | The activity log: the work by department, role, tool and expert, where it fails, what you used and what you never touched (⚙ › General › Activity) |
| `dev-team-office architecture [--json]` | The company's architecture as an outline (also `map`): departments, repositories, projects, infrastructure and the review. The same one agents read with `get_architecture` |
| `dev-team-office task` · `tasks` · `prompt` | Send work and see how it is going |
| `dev-team-office pane … -- <command>` | Inside herdr: an activity in another pane |
| `dev-team-office follow --session <s> --sub <id>` | What a subagent is doing, live (the office opens it by itself in its pane) |
| `dev-team-office btw "…"` | A side question |
| `dev-team-office daily [--office <id>] [--all]` | The daily now: what each one did since the last one, and what they are on (also `standup`) |
| `dev-team-office e2e -- <command>` | Runs your end-to-end tests (Playwright) with the office watching: its screen shows each test and its steps live, and the movie of each one (with Playwright's own command, the trace goes on by itself) |
| `dev-team-office send <kind> …` | Sends an event by hand (for testing) |
| `dev-team-office demo [--pi]` | A sample session |
| `dev-team-office config [key] [value]` | Every general setting, one value each ([the keys](settings.md#from-the-command-line)) |
| `dev-team-office settings export [--out <file>]` · `settings import <file>` | Your settings as a JSON file, to keep them or take them to another machine |
| `dev-team-office character export <role>` · `character import <file>` | A character as a JSON file, to share it |
| `dev-team-office team …` | The team packs |
| `dev-team-office setup` · `doctor` · `update` · `uninstall` | The installation |
| `dev-team-office mcp` | The MCP server (stdio; registered by `setup`) |

## Keys

| Where | Keys |
|---|---|
| Monitor | `o` browser · `g` game · `←→` office · `r` answer the agent's question · `1`–`9`/`l` a service's logs · `q` quit |
| Log | `g` game · `o` browser · `h` help · `q` close |
| Game (terminal) | `t` brief · click the whiteboard: its tasks (with tickets) or a brief · `c` settings · `o` office · `a` activity · `tab`/arrows pick · `m` message · `b` btw · `s` greet · `x` cancel · `l` services (or click the rack) · `d`/`p` demos · `r` restart · `q` back |
| Game (browser) | `t` brief · `m` the map room (orders, directives, archive, map, the company's daily) · `c` settings · `o` next department · `PgUp`/`PgDn` department up or down · `a` activity · `w` contacts (everyone, to write to them) · `p` what is under way (the session, the tasks, the pipelines) · `k` a prompt straight to an agent · `d` the daily now (what is new since the last one) · `f` full screen · `v` front or top-down view · `l` services (or click the rack) · `n` data sources (or click the switch) · `i` loops (the 🔁 button or chip) · `e` the e2e tests (or click their screen) · `r` answer the agent's question (or the ✋ chip) · `?` who to talk to (your sheet) · `esc` close |
