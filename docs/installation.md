# Installing and starting on a new machine

**English** · [Español](installation.es.md)

This guide is for a machine that does not have Dev Team Office yet. At the end you have the office running, your agents connected and your project in the game.

## 1. What you need

| What | What for | Required? |
|---|---|---|
| **Node.js ≥ 22.13** (macOS or Linux) | The office, its SQLite database (`node:sqlite`) and its WebSocket. It has no other dependencies | Yes |
| A coding agent: **Pi**, **Claude Code**, **OpenCode** or **Codex** (also Gemini CLI or Cursor, MCP only) | It does the work. The office draws it and sends it tasks | Yes, at least one |
| **[herdr](https://herdr.dev)** | Each agent and each subagent in its own pane, with the activity monitor next to them | No, but it is the recommended way |
| A *truecolor* terminal (iTerm2, Ghostty, WezTerm, Kitty, VS Code) | The terminal game looks better | No |

To check Node:

```bash
node -v
```

**Pi** with **gentle-pi** needs Pi ≥ 1.2. Earlier versions do not load gentle-pi 4.x.

### Your agent's login

The office uses no model: your agent does the work, with its own login. Without it the office still shows the agent's sessions, but the agent cannot do anything.

| Agent | How to log in |
|---|---|
| Claude Code | Open `claude` and run `/login` |
| Pi | Open `pi`, run `/login` (or set your provider's API key), and pick a model with `/model` |
| OpenCode | Its free models work as installed; `opencode auth login` adds your own providers |
| Codex | `codex login` |

## 2. Install

The recommended way is the one-line installer:

```bash
curl -fsSL https://raw.githubusercontent.com/fmunoztorrent/dev-office/main/install.sh | sh
```

When it finishes you have:

- **the latest version** (the highest version tag, or `main` if it already carries a newer version) of the office in `~/.dev-team-office/app`. Its first line says which one (`Downloading fmunoztorrent/dev-office@v0.9.0…`), so everyone installing gets the same version;
- **the** `dev-team-office` **command** in `~/.local/bin`;
- **your agents connected**, because the installer runs `dev-team-office setup` (see step 3).

**The only question.** If `~/.local/bin` is not on your `PATH` (a new Mac does not have it), the installer offers to add it to your shell's profile. Press Enter to accept, then **open a new terminal**: that one finds `dev-team-office`. In the terminal you installed from, `~/.local/bin/dev-team-office` works right away.

| Your shell | The profile it uses |
|---|---|
| zsh (macOS's default) | `~/.zshrc` |
| bash on macOS · on Linux | `~/.bash_profile` · `~/.bashrc` |
| fish | `~/.config/fish/conf.d/dev-team-office.fish` |
| any other | `~/.profile` |

It is one marked line, and `dev-team-office uninstall` takes it out.

If something fails along the way, the installer says `the install did not finish` and exits with an error. It never ends as if it had worked. The same command can always be run again.

Other ways:

| How | Command |
|---|---|
| With npm | `npm install -g github:fmunoztorrent/dev-office && dev-team-office setup` |
| From source (to contribute) | `git clone https://github.com/fmunoztorrent/dev-office && cd dev-office && node bin/dev-team-office.js setup` |
| Try it without installing | `npx github:fmunoztorrent/dev-office` |
| Claude Code plugin | `/plugin marketplace add fmunoztorrent/dev-office` and `/plugin install dev-team-office@dev-office` |

The installer accepts these variables:

- `DEV_TEAM_OFFICE_BIN_DIR`: where the command goes.
- `DEV_TEAM_OFFICE_REF`: which tag or branch to install. The default is the latest version (the highest version tag, or `main` when its version is newer: a release whose tag is not there yet); `main` is the newest code: `curl -fsSL … | DEV_TEAM_OFFICE_REF=main sh`.
- `DEV_TEAM_OFFICE_NO_SETUP=1`: only install, without connecting the agents.
- `DEV_TEAM_OFFICE_MODIFY_PATH=1`: add `~/.local/bin` to your shell's profile without asking; `0` never touches it.
- `DEV_TEAM_OFFICE_SOURCE`: a local folder or `.tar.gz` to install instead of downloading (to try a checkout).
- `DEV_TEAM_OFFICE_REPO`: the GitHub `owner/repo` to download from (a fork).

## 3. Connect the agents (`setup`)

```bash
dev-team-office setup --dry-run   # what it would do, touching nothing
dev-team-office setup             # does it
```

`setup` looks for each agent by its command or its config folder and gives each one its pieces:

- **Claude Code:** the hooks, the MCP server and the skills.
- **Codex:** the hooks, the MCP and the skills. The first time, trust the new hooks with `/hooks`.
- **OpenCode:** the plugin, the MCP and the skills.
- **Pi:** the extension, the MCP (`~/.pi/agent/mcp.json`) and the skills.
- **Gemini CLI and Cursor:** the MCP.

Before touching a config file, `setup` backs it up as `<file>.dev-team-office.bak` and adds its entries next to yours. It can be run again safely. With `--only pi,claude` it connects only those.

To check that everything is right:

```bash
dev-team-office doctor
```

`doctor` checks Node, the launcher, the office and each agent, and says what to fix.

## 4. First start

Pick the flow that suits you. They all use the same office, at `http://127.0.0.1:4317`.

### A. With herdr (recommended)

1. Open herdr in your project:

   ```bash
   cd ~/path/to/your/project && herdr
   ```

2. In the pane, start the office:

   ```bash
   dev-team-office
   ```

   Inside herdr the terminal **does not open the game**: it shows the **activity monitor**. There you see how many agents and subagents are running, what each one is doing, who on the team is working and the log. Your agent (the folder's) opens in a pane on the right.

3. Ask your agent for something in its pane, or from the game in the browser (`o` in the monitor, then `t` or click the whiteboard). Each subagent it launches opens in **its own pane**, below the agent, and closes by itself when it finishes.

If the office is already running somewhere else, `dev-team-office monitor` opens the monitor connected to it.

### B. Without herdr

```bash
dev-team-office
```

The terminal shows the log. `g` opens the game in the same terminal and `o` opens it in the browser.

### C. With Pi, without starting anything by hand

Open `pi` in your project. The extension does the rest: it starts the office in the background if it is not running, registers the project and tells you the URL. Inside Pi:

- `/office` repeats all that and shows you which character plays each subagent;
- `/office open` opens the game in the browser.

### D. With the Claude Code plugin

Ask Claude to join the office, or use the command the MCP server brings:

```text
/mcp__dev-team-office__join
```

## 5. Adding a project to the game

Any folder works, with any agent: a repository that already brings its subagents (in `.claude/agents/`, `.pi/agents/`, `.opencode/agents/` or `.codex/agents/`) or a brand-new one that brings none. To add it:

1. Go into the folder and open herdr (`herdr`).
2. Open your agent (`pi`, `claude`, `opencode`…).
3. Add it to the game with a single command, depending on your agent:

| From | Command |
|---|---|
| Claude Code (or any MCP client that shows prompts as commands) | `/mcp__dev-team-office__join` (optionally with the office, `office: Payments`) |
| Any agent with MCP | Ask it: "join the office" (it uses the `join_office` tool) |
| Pi | `/office` |
| The terminal | `dev-team-office join` (or `dev-team-office join --agent pi --office Payments`) |

In a single step, this:

- starts the office if it is not running;
- registers the repository root with your agent (if it was already registered, it does not duplicate it);
- if your agent **lacks roles** (or brings no subagents), completes its team with **the office's**, in the project (see below);
- detects the folder's subagents and tells you which character plays each one.

Each subagent's character comes, in this order, from:

1. its declared `role:` (`role: qa` in the frontmatter, or `role = "qa"` in Codex's TOML);
2. its name (`qa`, `architect`, `sdd-apply`…);
3. its description ("Runs the e2e tests" → QA).

The ones that match nothing are listed so you can add a `role:`. From then on, every session working in that folder already knows which subagent is which character, even if its agent does not say.

### If your agent brings no team: the team as skills

Each character is **a kind of work**, not a separate agent: planning, backend, frontend, QA, DevOps, security. The office shows whoever would be doing what the agent is doing now (its files, its commands, its tools), so **one agent that keeps the whole task in its own context** already brings out each character in turn. That is how agents are used today: one context shared by the whole task, skills for specialised know-how, and subagents only where they pay (a wide read-only search, research in parallel, an independent verification with a fresh context). Splitting a task into subagents by role costs context and tokens, and the office does not ask for it.

So `join` gives your agent the office team **as skills**, in the project. It looks at which roles your agent's own subagents cover (in the project and in your user folder: `~/.claude/agents`, `~/.pi/agent/agents`…); those are respected. The missing roles get their skill; if it brings none, it gets all six:

| Skill | Character | What it is for |
|---|---|---|
| `team-plan` | Marco (Manager) | Planning before implementing: units of work, each with its verification |
| `team-backend` | Diego (Backend) | Backend work with TDD |
| `team-frontend` | Lucía (Frontend) | UI work with TDD, every state and accessibility |
| `team-qa` | Andrés (QA) | Verifying finished work; with a fresh-context subagent when it pays |
| `team-devops` | Rafa (DevOps/SRE, visiting) | CI/CD, containers, infrastructure and deploys; never applies to shared environments without your OK |
| `team-security` | Inés (Security, visiting) | Security review with severity and evidence; read-only |

When the agent loads one (Claude Code's and OpenCode's skill tool, or reading its `SKILL.md` in Pi and Codex), its character is the one working, in the main session. The two visiting specialists only go to a project whose team is the office's; Rafa and Inés still come to the office when the agent's work is theirs.

| Agent | Where | Does it need a restart? |
|---|---|---|
| Claude Code | `.claude/skills/<name>/SKILL.md` | Yes, if the `.claude/skills` folder did not exist (`claude --continue` keeps the conversation) |
| OpenCode | `.opencode/skills/<name>/SKILL.md` | Yes |
| Pi | `.pi/skills/<name>/SKILL.md` | `/reload` |
| Codex | `.agents/skills/<name>/SKILL.md` | Open a new session |

They are your files: change them, commit them or delete them. `join` never overwrites an existing skill and, with every role covered, installs nothing. For another pack: `dev-team-office join --team <pack>`; for none: `--no-team`. By hand, for any agent:

```bash
dev-team-office team skills --agent claude --project .
```

**Before this version, `join` installed one subagent per role** (`ex-architect`, `ex-backend`…). They no longer count as covering a role, and `join` tells you if they are still there; it never deletes them. To take away the ones you did not change:

```bash
dev-team-office team remove --agent claude --project .
```

If you do want the team as subagents, one per role, `dev-team-office team install example --agent claude --project .` still installs them.

## 6. Check that it works

```bash
dev-team-office status      # is it running? version, port and socket
dev-team-office demo --pi   # a sample session: the team moves
```

In the browser, `http://127.0.0.1:4317` shows the office. Two useful shortcuts:

- **⚙ › General** picks the language, the time zone, the **city** (for the weather, the sun and the moon: a time zone covers many cities) and **⚙ › General**, the **view**: the usual **front** view or the **top-down (isometric)** one. It also switches with the ◇ button or `v`.
- **⚙ › Repositories** shows what got registered.

If an agent installed on your machine is not connected (its integration or its hooks are missing), the office says so when it starts and at the top of the game, with the command that connects it (`dev-team-office setup --only <agent>`); its work does not show until then.

## 7. Where everything lives

| What | Where |
|---|---|
| The database (offices, agents, settings, history) | `~/.dev-team-office/office.db` (or `DEV_TEAM_OFFICE_DB`) |
| The Unix socket (your user only) | `~/.dev-team-office/office.sock` |
| The log of an office started by an agent | `~/.dev-team-office/office.log` |
| The stable launcher used by the hooks and the MCP | `~/.dev-team-office/bin/dev-team-office` |
| The library the integrations use | `~/.dev-team-office/lib/` |

## Update and uninstall

```bash
dev-team-office update                 # or the same curl as above
dev-team-office uninstall              # removes what setup added (and the PATH line) and restores your files
dev-team-office uninstall --purge      # also deletes ~/.dev-team-office (your database included)
```

`update` never downgrades: it says when you are already on the latest version, and it only installs an older one if you set `DEV_TEAM_OFFICE_REF`.

An office that keeps running keeps the code it started with, so after installing `update` (and the `curl`) restarts it: one in the background (started by Pi, the MCP or `dev-team-office start`) comes back by itself with the new version, and the open game in the browser reloads; one open in a terminal is closed, to be opened again there with `dev-team-office`. Opening a newer `dev-team-office` also replaces an older office that is still running. Until it restarts, no command changes its data: one that needs the new version's says so and asks you to restart it. By hand:

```bash
dev-team-office start      # the office in the background
dev-team-office stop       # stops it (in the background or in a terminal)
dev-team-office restart    # stops it and starts it again with the installed code
```

In a git clone (the command runs your checkout), `update` does `git pull --ff-only` (never a merge or a rebase of your work), runs `setup` so your agents get the new hooks, extension and skills, and restarts the office if the code changed. With local changes or on another branch it says so and leaves it to you.

Either way `update` ends with `setup`, so the office's skills are this version's: each one replaced whole, the ones it no longer ships removed, and never a folder that is not the office's. With the Claude Code plugin, it also updates the plugin from its marketplace (restart Claude Code to use it); without Claude Code's CLI it tells you the two commands.

## Troubleshooting

| Symptom | What to do |
|---|---|
| `dev-team-office: command not found` | Open a new terminal: the installer added `~/.local/bin` to your shell's profile. If you said no, add `export PATH="$HOME/.local/bin:$PATH"` to it, or use `~/.local/bin/dev-team-office` |
| `the install did not finish` | The lines above it say what failed (no Node ≥ 22.13, no network…). Fix it and run the same command again |
| The agent connects but does nothing | It has no login or no model: see [Your agent's login](#your-agents-login) |
| Port 4317 is taken | `dev-team-office --port 4318`, or `DEV_TEAM_OFFICE_PORT=4318` |
| Pi shows nothing | `dev-team-office doctor`; check that the extension is in `~/.pi/agent/extensions/` and that Pi is ≥ 1.2 if you use gentle-pi |
| Codex does not report | Trust the new hooks with `/hooks` |
| Claude Code (in the terminal, or in the Claude desktop app's Code tab) does not show up | `dev-team-office doctor`; if it says Claude Code is missing, `dev-team-office setup --only claude-code`. The desktop app reads the same `~/.claude/settings.json`: once connected, its sessions show up too |
| Subagents show up as the wrong character | Add `role: <role>` to their file (`manager`, `backend`, `frontend`, `qa`, `devops`, `security`) and run `join` again |
| Inside herdr no pane opens per subagent | ⚙ › Terminal › "Each subagent in its pane", or `dev-team-office config herdr.subagents on` |
