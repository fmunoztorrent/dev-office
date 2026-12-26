# The office

**English** · [Español](the-office.es.md)

Who is who in the office, what each character stands for in your agent's work, and the life the office has on its own. To learn how to watch it (the browser, the terminal, the monitor), see the [usage guide](usage.md).

<img src="../.github/assets/office-iso.jpg" alt="The office in the isometric view: the team at their desks, a newcomer for a subagent by the office's door, and the whiteboard with the agent's tasks" width="860">

## The team

**The team is not fixed.** Marco, the manager, is the only one always there: he orchestrates. Diego, Lucía and Andrés come in by the office's door when there is work of theirs, sit at their desk while it lasts and leave a few minutes after it ends (an empty office means nobody is working). The team has no product owner, analyst, designer or tech lead: **you** give the orders, the manager hands them out, and their work goes to whoever does it (design to frontend; reviews, git and searches to backend). Each of your products can have its own PO ([a plugin](plugins.md#product-owners)), but she only passes what you write to that product's agent. An agent or a team file that still says `po`, `analyst`, `tl` or `designer` is understood: `po` and `analyst` → manager, `tl` → backend, `designer` → frontend.

| Character | Role | What of the agent they stand for |
|---|---|---|
| Marco | Manager (the orchestrator) | **The only one always in the office.** Your requests and side questions, the todo board (`TodoWrite`/`TaskCreate`), exploration and docs (`WebSearch`/`WebFetch`, `Explore`), hands out the work, brings you the agent's questions and asks for your OK, compaction |
| Andrés | QA | Test files, `npm test`/`jest`/`pytest`/`playwright`…; if a test fails, he takes the bug 🐞 to the last dev who touched code |
| Diego | Backend | Editing server code, migrations, shell commands, git, lint, code searches, plans (`Plan`) and reviews |
| Lucía | Frontend | `.tsx/.vue/.css/...`, `components/`, `pages/`, dev servers, design (`.svg/.png`, `design/`, tokens, the Figma MCP) |

And two **visiting specialists**, without a desk of their own: when the work is theirs they come in by the office's door, sit at a hot desk while it lasts and leave when the agent's turn ends (a subagent of their role is them too; a second one at the same time is a newcomer of that role). They are people, not extras: always the same one, drawn solid, and customizable in ⚙ › Company › Characters like the rest.

And **subject matter experts** (SME), the ones you make: in ⚙ › Plugins, each one is **associated with a skill by hand** (`pci-dss`, `kafka`…), with their name, what they know about and their look. When an agent uses that skill (Claude Code's `Skill` tool, OpenCode's `skill`, or reading the skill's files, as Pi and Codex do), its expert comes in by the office's door like a visiting specialist, sits at a hot desk with the skill in their badge (🎓 pci-dss) and leaves when the turn ends. Their card (the 📞 phone, or their sheet while they visit) and their editor in ⚙ › Plugins (**View instructions**) open a modal with the skill's **instructions (SKILL.md)**: what it tells the agent. The experts are the whole company's and travel in your settings file.

| Character | Role | What of the agent brings them up |
|---|---|---|
| Rafa | DevOps/SRE | CI/CD (`.github/workflows/`, `.gitlab-ci.yml`, `gh run`), containers (`Dockerfile`, `compose.yaml`, `docker`), clusters and IaC (`k8s/`, `helm`, `terraform`, `*.tf`), clouds and deploys (`aws`, `gcloud`, `vercel`, `npm publish`, `deploy`), the Sentry/Datadog/cloud MCPs |
| Inés | Security | Scanners (`npm audit`, `snyk`, `trivy`, `semgrep`, `gitleaks`, `pip-audit`…), `SECURITY.md`, `security/`, keys and certificates (`.pem`, `.key`), `dependabot.yml`, secret scanning; subagents that review security (OWASP, vulnerabilities, threat models) |

## What you see

- A **kanban whiteboard** on an easel, with the agent's todos (to do / in progress / done) and a progress bar. On top there is a **red-dot digital clock** with the office's time (its time zone).
- **A new requirement:** the manager reads it at the whiteboard, calls in whoever fits depending on what it is about (screens, colors and logos → frontend; endpoints → backend; bugs → QA; if unclear, backend) and hands it to them.
- **A subagent (`Task`/`Agent`):** if that role's own character is **free**, they take it: Marco brings them the card and they do the subagent's work. Only when they are **already busy** (with another subagent, or their session's turn) does a **newcomer** of that role come in — the extras come up when the work needs them, not just because — translucent like a ghost, with a name of their own and their role's shirt, by the office's **glass door**: they walk in and a **desk of their own** appears for them in the front row or in the office's wing, with their name and project (there are sixteen; more newcomers than that sit at the meeting table). When the subagent ends they say goodbye, walk back to the elevator and their desk goes with them.
- **Tool use:** the character types, their **screen lights up with code being written line by line** (it stays on, still, while they think or step away with a task going on; the newcomers' laptops too), glyphs pop out, and their bubble says **what they are doing in words**, never the command line. And always **with its object**: a search says what it looks for and where (`Searching for “total” in src`), a read says which file (`Reading cart.js`), a move says where it goes (`Moving build to dist`), and so on with every command (bringing the containers up, checking what would change in the infrastructure, working with the cluster, pushing which branch). No program's name takes the place of what is being done, neither in the bubble nor in the badge: a command the office cannot say in words says what it is being used on, not what it is called. The server rack blinks when backend is working.
- **Coffee breaks about the work:** in the middle of a task they often go to the café and tell someone what they are stuck on ("I'm editing api.js and I can't see how to handle the errors"), or think out loud if nobody comes, and walk back **thinking** how to solve it, until it clicks at the desk. Real work calls them back at any moment.
- **They walk:** their feet step (a stride, the other foot in the air, the toes pointing the way) and their arms swing.
- **The chit-chat follows the work:** while there is a task they talk about who is doing what, how the board is going, who got stuck or that they are waiting for your OK.
- **The whiteboard, expanded:** with tickets on it, clicking it grows it over the office and shows the tasks as **post-its** in three columns (to do, doing, done). Without tickets, the click opens a new brief.
- **The context, as a health bar** ♥: at the top left, how much context the focused session's agent has left, or the latest one that reports it (Claude Code, Pi and OpenCode do, after each answer). It empties as the context fills up, turning orange, then red; next to the % it says the tokens used (`312k`: a 1M window barely moves the %), and a light-blue notch marks where it compacts by itself. Hovering it shows the agent and the tokens. Until an agent reports it, it is there, grey.
- **Auto-compaction:** past your limit (⚙ › Models: **400k tokens by default**, or a share of the window), the office asks the agent to compact its context when its turn ends. Pi and OpenCode do it themselves; inside herdr, `/compact` is typed in the agent's pane; the Claude Code sessions the office opens get the limit as their own (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`); otherwise the log tells you to type `/compact`. While it compacts, the bar turns striped light blue 🗜.
- **A badge over each character**, as small as it gets, with what their agent is doing right now: `✏️ cart.js`, `🧪 tests`, `💾 commit`, `🔍 total`, `🌐 docs.python.org`, `👥 ex-qa`, `🧰 deploy`, `🐳 containers`, `🏗 infra`. It goes when that session's turn ends (in the browser's two views and in the terminal game).
- **Hovering someone, or their desk** (even when they are away from it): a card says **what they are on right now** and **what you can do**: click for their card, talk to them or ask for something, 👉 get their attention, answer what they ask you.
- **How they talk:** a line stays over someone's head for as long as it takes to read it (a short one briefly, a long one longer). A new line never covers one that has not been read yet: it waits a moment, and only the latest one waiting is said; an error or a warning does not wait. In a conversation they speak one at a time: the next one answers when the previous line has been read, and the one who spoke lets their bubble go. The bubbles and the badges over people's heads never cover each other: when the place right over a head is taken, a bubble moves up or to the side, glides there, and a dotted pixel leader points at who is speaking.
- **Their card** says, under their state, **what they did lately in one sentence** (📝): concrete, from the real log ("Fixed the rounding in pagos.js; a test still fails"). With a narrator model in ⚙ › Models (a fast one: Claude Haiku, a DeepSeek flash…) the model writes it, and when a turn ends whoever worked in it says it in their bubble; without one, the office says it by rules.
- **Talking to them:** with `?` it is a question and their agent answers it, as that person:
  - **the manager** takes **orders**: what you tell him without `?` goes to work right away, to the repository you name (or the project's only one), without the brief's review; with `?`, he answers about the team, the plan, what is blocked, and the repositories you name (what each one is, what it uses, who uses it, and in which one each thing is);
  - **whoever is working** answers about what they are doing.
- **The meeting table's rug:** click it to call a **🗣 daily** or a **🔁 retro**. The retro shows the project's last task with the learnings the office suggests from what it said; the ones you keep go to the archive (so the next briefs bring them) and the team gathers at the table to tell them.
- **An error:** the character shakes with red sparks; with doubts, they soon go to consult the manager.
- **A pending permission:** the manager goes to the whiteboard to ask for your OK, raises his hand and an orange banner shows up. If the agent asks you something (`AskUserQuestion`), he brings you the question.
- **`Stop`:** confetti, and the whole team celebrates at the meeting table.
- **No activity:** every now and then someone goes for coffee or sits down to watch TV.

**On a phone** the office is not shrunk to the screen: it fills it at a size where you can touch people, upright or on its side, and you move over it with a finger in any direction (tap someone for their card, as always). Picking someone from the staff list brings them into sight; the buttons stay in place.

## Office life

On top of that, each character has **a life of their own**: needs that grow over time (talking, coffee, consulting, imagining) and a personality that decides what they do when nobody asks them for anything:

- **Marco chats** with whoever is around about what is going on in the office (the current task, who fought with an error, who saw everything green, the last fire).
- **Dreams:** Andrés (QA) has **nightmares about skulls 💀**; Diego and Lucía dream of **pizza 🍕**. They show up in a glowing pixel-art thought cloud.
- **Diego, Lucía and Andrés**, while working, sometimes get up to **consult Marco**. Nobody asks you in the game: when the agent has a question for you, it really asks.
- **Marco** makes rounds to ask how things are going.
- **They live in the office:** Diego, Lucía and Andrés are at their desks even when no agent is running, living their life. When two agents do the same role's work at once (two sessions with backend work), the role's character takes the first and **another one of that role comes in by the office's door** for the second; they leave when that session's turn ends.
- **At 13:00 the team goes to lunch** in the **café**, by the office's time: they go in through the gap in the planters, stop at the counter and sit at the long table (the manager at the back, facing us; the technical team in front, from behind), without crossing the table, and chat until they go back, by 14:00 at the latest. Whoever has a subagent working has lunch at their desk 🥪, and if the agent needs someone who is having lunch, they leave the plate and go back to their spot.
- **The office takes the whole floor:** on its left, a **wing with more desks** (where the newcomers sit when the front row is full), and in its back wall the **glass door** (with its ENTRANCE sign) everyone comes in and leaves by: it swings open when someone arrives or goes. Clicking it opens the panel of the departments, to go to another one.
- **🗺 The map room**, at the top right, behind its glass: bookcases full of binders, two filing cabinets and a reading table with its lamp. Nobody walks in. **Click it (or `m`) to open it:** your orders, the company's directives, the archive, the map and the company's daily, as tabs ([The map room](work.md#the-map-room-orders-directives-and-the-archive)). Below it, past a strip of office floor, the **café**. When something comes into the archive (an entry saved, a skill installed, a paper incorporated, a plugin's transcripts), Marco walks to its glass with a card and says it.
- **🔌 The network switch**, on the wall between the glass and the archive: each **data source** is a cable in one of its ports. A plugged one goes down into the duct with its LED on (blinking while data goes through, red if its last read failed); an unplugged one hangs loose below its port, swaying. Click it (or `n`) to plug, unplug and add sources ([Data sources](sources.md)).
- **Sometimes the server catches fire 🔥:** the alarm goes off, Marco screams, Diego (or whoever is around) grabs the extinguisher, the technical team puts it out, restarts the servers and Marco schedules the postmortem.
- **The café**, below the archive (where the dining room was): a low glass wall with its neon separates them, and against it the counter with the espresso machine (steaming when someone orders), a display case with cakes and the drinks fridge. In the middle, a ceramic floor, a rug and the long table with its tablecloth, where they have lunch, under two pendant lamps that light it at night. You come in from the office through the gaps in the planters.
- **The back wall is glass.** Behind it you see the city at the real time: the sun crosses the sky and sets behind the hills, the sky turns reddish at sunset, at night the buildings' windows, the street lamps and the car lights come on, and the moon rises with the day's phase. **The sky has life:** birds in a V, a plane now and then (its contrail by day, its lights at night), a hot-air balloon on calm days, bats at dusk, shooting stars and a satellite on clear nights; nothing flies in the rain.
- **The date matters:** the season (by hemisphere) changes the park, with flowers in spring, deep green in summer, red leaves falling in autumn and bare trees in winter. The snow on the hills and the times of sunrise and sunset change too.
- **The weather is the real one** (from each office's city), from [Open-Meteo](https://open-meteo.com) (free, no API key): clouds, fog, drizzle, rain with drops sliding down the glass, snow, and storms with lightning that lights up the office. When it is cold, the glass fogs up. When the weather changes someone comments on it, rain makes people want coffee and TV, and sometimes thunder scares someone. Offline, the office makes up a weather by season. The weather also shows on the TV. In the top-down view the glass wall shows only the **sky** (sun, moon, stars, clouds, birds, rain): from up there you already see the city.
- **The living room** has a TV on a tripod and a sofa. When they have nothing to do, the technical people sometimes sit down to watch it, from behind (more often when it rains). The TV shows the weather, the team news ("LIVE: the team is working on…"), football if someone is watching, and **breaking news** if the server catches fire.
- **The building's people:** when the office is quiet or nearly empty (fewer than four people), people of other areas of the building (accounting, sales, HR…) come in by the office's door on a break, up to three at a time: they watch TV, have a coffee at the counter and chat with each other (or with Marco, if he is free). They are extras for the office's life, drawn solid, with their area as their title: they never sit at a desk, never do an agent's work and a click goes through them. When the team comes with work they leave by the office's door, and each one goes back after a few minutes anyway.
- **At night** the office lights stay on: the color barely cools down, and the neon, the monitors, the lamps and the dreams glow faintly.

"Sometimes" means there is a random factor: the need fills up over time and then a roll has to be won for it to happen.

## What the harness does, in the office

Office life is not only chance: each signal from the agent and its harness's subagents pushes the matching character's need or reaction, and chance only decides the exact moment.

| Agent signal | What happens in the office |
|---|---|
| The backend, frontend, QA… subagent is invoked (`Task`/`Agent`, a pipeline stage) | Marco brings them the folder and that character sits down to type for as long as it lasts |
| The role's tools (`Edit`, `Bash`…) | They type, their monitor shows code; backend builds and scripts heat up the rack |
| Failing tests or gates (outside RED) | Andrés has **nightmares 💀**; whoever failed is left with doubts and soon goes to consult Marco |
| TDD RED | Failing is expected: no nightmare |
| Green tests, GREEN phase | Andrés breathes easy (the nightmare goes away) and the rack cools down |
| Repeated errors (especially backend's) | The rack overheats, smokes and **catches fire** ("so many errors overheated the server") |
| Lots of typing in a row | They get hungry: they dream of **pizza 🍕**; and tired: they go for coffee |
| A subagent finishes | They reward themselves: with a dreamed pizza or a coffee |
| The agent awaits your OK | Those not working take the chance: coffee, a chat and TV |
| Task finished (`Stop`) | A celebration at the meeting table, and the devs dream of the party pizza |
| Three errors in a row from the same role | That character gets **stressed 😰** (it says so, sweats, and their card says "stressed (3 errors in a row)"); the next success calms them down |
| The agent's context drops below 25 % | Marco says it ("I'm running out of context (12% left)…") and he and whoever is working **get tired 🥱**: they yawn and want coffee. When it is compacted, they are good as new |

All of this also shows in the activity terminal, with its cause: `* Andrés has a nightmare about a skull 💀 (the tests failed)`.

The simulation is the same in the terminal and in the browser ([`public/sim.js`](../public/sim.js)), with an injectable clock, time of day and randomness to test it in simulated time ([`test/sim.test.js`](../test/sim.test.js)).

## Styles: pixel art or anime

⚙ › General › **Style** changes how the office's people look. **Pixel art** is the usual team. **Anime** is another cast: a team of adult women drawn in the style of Japanese anime, with vector strokes instead of pixels (big eyes, long legs), each one with her own name, hair style and outfit (short skirts, crop tops, bare shoulders, thigh-highs), the visiting specialists, the experts, and the newcomers too. There are no men in it: a look customized as a man is drawn and named as a woman there. Each style keeps its own customizations in ⚙ › Company › Characters. The terminal keeps drawing in pixel art, with the style's cast. A style is a **theme**, an add-on you can install and uninstall; pixel art is the base one and is always there. What draws the whole office is one too: see [Engines and themes](engines.md).

## The weather outside

The office asks Open-Meteo for the weather every 15 minutes, for each office (the ones in the same city share it). The place is the office's **city**. A time zone covers a whole region (in Chile, Concepción and Punta Arenas use Santiago's), so pick the city in ⚙ › General › City: type and it suggests the cities of the time zone's country, and the one you pick is saved with its coordinates. Each project can have its own (⚙ › Company); the ones that inherit the company's time zone also inherit its city. Without a city, the time zone's is used (its coordinates are in the zone table). `dev-team-office config city Concepción` does the same from the terminal, and `DEV_TEAM_OFFICE_LOCATION` (a name or `-33.45,-70.65`) sets it for every office without one. The city also decides the sun, the moon and the simulated weather. Only that is sent: what you type to search for the city, and the coordinates to ask for the weather. If it is turned off in ⚙ › General (or with `DEV_TEAM_OFFICE_WEATHER=off`) nothing is queried and the weather is simulated by season. The interfaces get the weather in the snapshot (`state.weather`) and, when it changes, in a `{ type: 'weather', weather, office }` message.

## The scene: the layer between the game and what draws it

The game and its drawing are separate: the simulation (`public/sim.js`) decides who is where and what happens, and each frame becomes a **scene** (`public/scene.js`): plain data — the people with their look, pose, position, bubble and badge; the world that does not move (rooms, doors, the glass wall, the furniture, in world units with their height); the light, the weather and the season; the whiteboard, the fire, the door, the switch. The canvas (front and top-down views) and the terminal draw **only from the scene**, and any other graphics engine plugs in through the **renderer SDK** (`public/sdk/`): it registers itself, draws the same scene and says what is under the pointer, and the game's clicks keep working, without touching the game. Engines are installed and turned on like the plugins ([Engines and themes](engines.md)): the office brings a plain plan (`plan`) and a 3D one in WebGL (`blocks`), and falls back to its own pixel art when none is on. The SDK is in [docs/rendering.md](rendering.md).
