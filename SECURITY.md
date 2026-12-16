# Security policy

**English** · [Español](SECURITY.es.md)

Dev Team Office is local-first. By default it listens only on `127.0.0.1` and on a Unix socket readable only by your user (`0600` inside a `0700` folder). Routes that change anything reject requests from other websites (Host and Origin checks), and the database file has `0600` permissions.

## How it listens

- **Loopback by default.** Keep it on `127.0.0.1` unless you know what you are doing. `--host 0.0.0.0` exposes the API and WebSocket on your network and **the office has no built-in authentication**: anyone who can reach that address can read the state, send work to your agents and change settings. If you need remote access, put it behind your own reverse proxy with authentication (or an SSH tunnel).
- **Unix socket.** The local integrations use `~/.dev-team-office/office.sock`, readable only by your user (`0600`).
- **Browser protection.** Requests and WebSocket connections with an `Origin` from another site, and foreign `Host` headers on a loopback bind (DNS rebinding), are rejected. Non-browser clients (hooks, `curl`, plugins) send no `Origin` and are allowed.
- **Local data permissions.** `office.db` is `0600`; plugin data lives in `plugin-data/` (`0700`). Check the permissions of any backups or copies you make (`~/.dev-team-office/backup-*`, exported settings files), because they can contain the same data.

## What runs with your permissions

- **Plugins are code, not declarations.** A plugin's server and browser parts run with your user's permissions (its server part in the office process, its browser part in the page). Only install plugins you trust. The plugin SDK checks the manifest and hooks, not what the plugin does.
- **Agents, tools and MCP servers.** The CLIs the office launches, your own tools (`⚙ › Mine`), plugin tools, installed connectors and MCP servers run with your user's permissions and inherit your environment. The office does not sandbox them.
- **Agent skills.** The office writes its skills and tool notes only in the folders of the agents that do the work, and never overwrites a skill that is not its own.

## Secrets

- **Keys are read from the environment, not stored in the database.** The office's own model keys use `DEV_TEAM_OFFICE_MODEL_KEY`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`; the archive's embeddings use `DEV_TEAM_OFFICE_EMBED_KEY` or `OPENAI_API_KEY`; the YouTube plugin uses `DEV_TEAM_OFFICE_YOUTUBE_KEY` (or `YOUTUBE_API_KEY`) and `DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE` / `_CLIENT_ID` / `_SECRET`.
- **Write secrets as `${VARIABLE}`.** Data sources and tool headers reject literal credentials (an `Authorization` header, a password in a URL, a field named token/key/secret…). Keep using environment variables for connector URLs, tool bodies or CLI commands too: values pasted literally into a plugin tool, connector, note or project file can end up in the database, a settings export or a project folder. Settings exports contain `${VARIABLE}` placeholders, never their values.
- **YouTube OAuth.** The OAuth client JSON stays in the file you point to; your tokens are kept in `plugin-data/youtube/youtube.json` with `0600` permissions, never in the database. Logging out revokes the token at Google and deletes the file.
- **Never commit local credentials.** The repository ignores `.env`, `.env.*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.sqlite`, `*.db`, `client_secret_*.json`, `google-client.json` and `youtube.json`. Keep `~/.dev-team-office/` and any exported settings file out of version control too.

## What leaves your machine

Nothing, except what you turn on:

| What | Where it goes | How to turn it off |
|---|---|---|
| The weather and the search of a city | [Open-Meteo](https://open-meteo.com) (free, no key) | ⚙ › General › real weather, or `DEV_TEAM_OFFICE_WEATHER=off` |
| The office's model, if you choose one (⚙ › Models) | The Claude API, an OpenAI-compatible API or your local Ollama; or one of your own agents | It is off unless you choose one |
| The archive's search by meaning, if you turn it on (⚙ › Models › Search by meaning) | Your local Ollama, or the OpenAI API | It is off unless you turn it on |
| Importing a document or an archive item from a URL | That URL | Only when you import one |
| The YouTube researcher (⚙ › Plugins › YouTube) | Google's OAuth and YouTube Data API/player; the transcription tool (or the agent's own tool) only when you accept its quote | Turn the plugin off or sign out; never accept a transcription quote |
| Data sources, the antenna/relay, plugin tools, MCP servers and agents you configure | The services and folders you configure (YouTube, Buffer, image or transcription tools, relays, etc.) | Unplug the source, turn the tool/plugin off, or remove the connector/agent |

Your agents talk to their own providers, as always; the office does not see their traffic.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private reporting instead: **Security › Report a vulnerability** on [fmunoztorrent/dev-office](https://github.com/fmunoztorrent/dev-office/security/advisories/new). You will get an answer within a few days.

Only the latest release is supported.
