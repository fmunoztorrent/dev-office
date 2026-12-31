# Plugins

**English** · [Español](plugins.es.md)

A plugin is **an expert who brings a whole feature with them**, like a WordPress plugin: the game grows by adding experts to its departments. You turn it on or off whenever you like and say in which departments it works; while it is on, its persona is on those floors, at their own desk, ready to be clicked. Everything a plugin needs is in its folder: its code, its settings, its texts, its skills and its tables. Turning one off never breaks the game: the office does not depend on any plugin.

The office comes with four: the **YouTube researcher** for R&D, the **graphic designer** and the **community manager** for marketing, and the **product owners** for software (below). Their source lives in this repository's `plugins/<id>/` folder (so they can later move to a plugin marketplace repository); yours go in `<data folder>/plugins/<id>/`. The generated `plugin-agents/<id>/` folders are the working folders of the agents you choose, not plugin source.

## Departments and their floors

The company is made of **departments**, each one a floor of the building with its people. **Development** (🏢, the company's software department: its kind does not change) is always there and cannot be removed; every office has the **map room** (🗺: your orders, the company's directives and the archive), which is not a department. Every department you add (⚙ › Company › ＋ Add department: software, R&D or marketing) adds its own floor, and you reach it from the floor selector or the office's door. Plugins work in departments: their persona is on the floor of each department it works in.

## Turning them on and off

**⚙ › Plugins** lists every plugin with its persona, version and where it comes from (*comes with the office* or *yours*):

- **On / off.** A plugin that comes with the office is on the first time the office meets it; one of yours starts off. Turning one off stops it: its persona leaves the floors, its skills leave the folders of its departments' agents, its routes answer `409` and its MCP tools are no longer listed. Its data stays, for when it comes back.
- **Where it works.** *Automatic*: every department of its kinds (the YouTube researcher: the R&D ones, also the ones you add later). **A plugin needs no department:** with none of its kinds, it works by itself on the company's first floor. Untick it to pick the departments yourself.
- **Its persona.** Rename her (her look comes with the plugin). Her icon in the game is the plugin's own (`icon` in `plugin.json`), or `persona.icon` (or `persona.look.icon`) if you give her one: it appears on an emblem over her head, on her name plate and next to her name in the staff list.
- **Its data.** The tables it keeps (`plugin_<id>_…`). A plugin that is off can **🗑 Delete its data**: its tables and its folder go, and it starts from zero next time.
- **Its own settings**: **⚙ Configure** opens its own page (`#settings/plugins/<id>`), drawn by the plugin itself while it is on (the YouTube researcher: the agent that writes, its model and reasoning effort, your YouTube account and the transcription tool; the designer and the community manager: their tool). **←** brings you back to the list.
- **Who does its work.** *The department's agent* (the default): the agent of the department's own folder (`departments/<id>/`, next to the database) or, in an R&D or marketing department, its first agent; **never a code repository by itself**. Or **pick an agent installed on your computer** (Pi, Claude Code, OpenCode…): the office makes the persona a folder of her own (`plugin-agents/<id>`, or `<id>.<persona>` for another persona, next to the database) and registers that agent there; her desk and her dialog offer the same choice when she has nobody yet (`PUT /v1/plugins/<id>` or `/personas/<slug>` with `{ "agent": "cli:pi" }`). Or pick one of your registered agents (the one with your Buffer connector, say). Its skills and `tools/<id>.md` go only to that agent's folder; the copies a plugin left before in other folders (marked as its own) are removed.
- **Its quick actions.** Click its persona on her floor: a plugin with no desk of its own opens a small brief with its actions (the designer: *Generate image*, *Images for the post*, *Three variations*) and a box for your words; it goes to the agent that does its work. Under it, **what she made**: a gallery of tiles (the image itself, or the first lines of a text), with a dot for how it is going; a click on one opens all of it (its text, its files, who can go on from it) and *← The whole gallery* takes you back ([below](#one-plugins-work-is-the-next-ones-input)).
- **When it changes.** You do not restart anything: when a plugin's folder changes, the office loads it again within seconds, and its persona **dissolves and appears again** at her desk, up to date. The same goes for a new look, or for a skill somebody changed in her agent's folder. If what changed does not load, the one there was keeps working and the log says why. One of *yours* with new code waits until you turn it off and on: the office does not run code you have not accepted.
- **My way: what is yours of her.** A character has three layers, each with one owner:

  | Layer | What it is | Who changes it |
  |---|---|---|
  | **Installed** | What the plugin brings | The office, when it is updated |
  | **Yours** | What you always want of her, and your version of her skills | Only you, or her agent when you ask it to be another way |
  | **In use** | The skill in her agent's folder: the other two together | Nobody: the office makes it again whenever it is needed |

  Write yours in **My way**, on her card. If you ask *her* to change and her agent edits its own skill, that change is taken to your layer too. It survives an update, turning her off, another agent and a deleted folder; **↶ Undo the last change** goes back (up to ten times) and **Back to the original** leaves her as she comes. When you have your own version of a skill and the plugin brings a new one, yours goes on and the card says there is news. Yours is kept in the office's database, with everything else you back up, behind a port (`server/domain/repository.js`), so it can live in another store. It holds text and small files, 512 KB per skill: a change that does not fit stays in the folder, untouched. It covers **how she works**; a new button or screen is code, and goes in [a plugin of yours](#writing-your-own).

From the terminal (with the office running or not):

```bash
dev-team-office plugins                       # list them: on or off, where they work, their data
dev-team-office plugins off youtube           # turn one off (on: turn it on)
dev-team-office plugins departments youtube i-d marketing   # pick its departments (auto: back to its kinds)
dev-team-office plugins purge youtube         # delete the data of one that is off
dev-team-office plugins tools                 # the MCP tools of the plugins that are on
dev-team-office plugins run youtube_videos playlist=PL…     # run one (--json '{…}' for its arguments)
```

A plugin is only ever associated with departments that exist: in automatic mode its settings name the existing ones of its kinds (and, when none exists, where it works instead), and deleting a department removes it from every plugin and persona that had it and tells you which ones were detached. Through the API: `GET /v1/plugins`, `PUT /v1/plugins/<id>` `{ enabled, departments, persona, agent }`, `DELETE /v1/plugins/<id>/data`, `POST /v1/plugins/<id>/brief` `{ action, text, office, source?, count? }`, the works (`/v1/works`, [below](#one-plugins-work-is-the-next-ones-input)), and each plugin's own routes under `/v1/plugins/<id>/api/…` ([HTTP API](api.md#plugins)).

## The YouTube researcher

The plugin `youtube` (`plugins/youtube/`). It brings Sofía, her skill `youtube-research`, her desk, her settings (your YouTube account), her MCP tools (`youtube_search`, `youtube_videos`, `import_youtube`) and the words that send an order from the map room to her department ("an article from the playlist…", "YouTube videos…").

**A YouTube playlist (or video) goes into the archive as its transcripts:** one document per video (kind *doc*) with its URL as origin and the tags `youtube`, `transcript` and `playlist-<id>`, indexed like any other document, so every agent finds what was said in it. The text comes from the video's own captions (the manual ones first, then the automatic ones; in the brief's language, Spanish or English), with its minute every paragraph (`[12:30]`), and costs nothing. They load by themselves when you ask R&D's YouTube researcher for an article (below), and with `dev-team-office archive import <url>`, with `POST /v1/knowledge/import` and the MCP tool `import_youtube`.

- **Your YouTube account** (⚙ › Plugins › YouTube) shows your playlists, also the private ones. It is Google's sign-in with an OAuth app of yours: in Google Cloud Console enable *YouTube Data API v3*, create an OAuth client ID of type *Desktop app*, download its JSON and give its path in ⚙ › Plugins › YouTube (or `DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE`; also `DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID` and `_SECRET`). The secret stays in that file; the office only reads (`youtube.readonly`) and keeps your access in `youtube.json` in the plugin's own folder (`plugin-data/youtube/`, next to the database, `0600`), never in it. Without signing in, a public playlist is read with an API key (`DEV_TEAM_OFFICE_YOUTUBE_KEY`), and a single video always works.
- **A video without captions** is transcribed by her department's agent with her **🎙 transcription tool** (on her settings page: Whisper on this machine, free, or OpenAI, paid, or yours; it is written in `tools/youtube.md` of her department's folder), never by the office, and only when you accepted it for that request.

**Sofía, the YouTube researcher, is the way in to all of it.** She works every day in the departments of the plugin (R&D, unless you pick others), at her own desk (she does not come and go like the other experts); **click her** and her desk opens, with four tabs:

- **🔎 Search:** write a topic and she brings the related videos **from your playlists**, the closest first (channel, which playlist it is in, when, duration and where the transcript stands). It compares words with the titles, also between Spanish and English when they look alike ("animaciones" finds "animated"); the playlists you hid are left out. **Search all of YouTube** is another button, which comes with the result and only you press: it is the public search, it needs no account and spends nothing. Tick the ones you want and **✍ Create content**: the same templates, direction and destination as with a playlist, below. What she makes carries the tag `topic-<words>`. You can also ask her in Contacts ("find videos about…"): her agent proposes the best ones, asks which and what to make, and only then loads them.
- **🎞 Playlists:** yours (hide one; *Show hidden* brings it back), newest or oldest first. A playlist's videos say where their transcript stands: **✔ transcript** (in the archive, free: click it to read it), **◐ captions** (YouTube says it has them: they load for free when you ask), **? not checked** (they load for free if there are any) and **✖ no captions** (checked, and there are none: only transcribing its audio uses it, the only state that costs). Tick the videos (nothing is ticked at first; clicking a video's title selects it instead of opening YouTube), pick a template from the gallery, add your direction (up to 2,000 characters) and say **where its key conclusions go**: the company's standards (on top of every directive), a skill for the agents, a department's or project's instructions, or nowhere (the article only, with nothing to incorporate). With more than one video ticked you choose between **one article with all of them** or **one article per video**. A playlist's video listing is cached for 60 minutes and, once that time has passed, refreshes differentially: only the new videos are asked of YouTube. The videos without captions come with their quote (minutes and the tool, with its price): tick *I accept transcribing them* (unticked, and unticked again whenever the quote changes) or untick those videos. **📰 Write the article** sends ONE brief to her department's agent (the `youtube-research` skill) with every video; while its agent writes, a loader at the top of her desk says so, and when it is done it opens the article (or says what went wrong). A video found without captions on the way was not in your quote, so it is not transcribed: it goes in by its title, and the next request quotes it.
- **🗂 Gallery:** nine fixed templates, six styles (step-by-step tutorial, executive summary, beginner's guide, deep dive, comparison, social post) and three purposes (for a skill, to improve instructions, for the company's standards); duplicate one to start yours (name up to 80 characters, description 200, instructions 4,000). A template and your direction add up. The social post template asks for organic prose ready to publish (hook, why it matters, invitation to read), never a numbered transcript and never timestamps.
- **📰 Articles:** how each request is going, and the articles: their lead, tags and body, their cover prompt, and their **key conclusions**: tick them and **✔ Incorporate** them, **📋 Copy list** (Markdown, for another agent's prompt), **Use as input for a prompt** (opens the office's *Prompt to an agent* dialog with that article attached, its text going with what you write; if it does not fit whole, its archive id goes with it. A question about it is answered in a thread modal where you can keep asking; a request to do work goes as a task) or **🧩 Make a skill from this** (her department's agent writes it and saves it in the archive). Under the conclusions it says what was incorporated and where. A failed request can be **↻ retried** with the same videos, template, direction and destination, or **✕ discarded** (also from its writing card).
- **Next:** under every article, who can go on from it: *Tomás · Post for social media* and *Valentina · Images for the post* (the plugins that are on and take an article). Pick one, add your words if you like, and the article goes to them as their input ([below](#one-plugins-work-is-the-next-ones-input)).

Her agent is set up once in **⚙ › Plugins › YouTube**: pick the agent, its **model** and its **reasoning effort** (low, medium, high, xhigh or max) and it is saved for every request; her desk shows it with a link to change it whenever you like.

When she has news (an article asked, the transcripts loaded, an article or a skill ready) she says so at her desk. Turn the plugin off and she leaves every floor, with her skill; turn it on and she is back, with everything she had.

**R&D writes articles** (kind *article*) from the archive's sources: an article for readers outside the company, organised by theme and not video by video, in **organic prose** (hook, short paragraphs, section headings, conclusion), **never with timestamps**: no `[mm:ss]`, no `[0:00](…)` or `&t=` links, no numbered transcript points. Sources close the piece as plain video links with no minute, in the language of the request. For social media (the social template or a direction that names a network) the brief asks for an organic post ready to publish: hook, why it matters, concrete example or action, and an invitation to read the article or try the tool; no timestamps, no chapter list, no thread numbering. The article carries its **lead** (excerpt), a **cover image prompt** (for marketing's graphic designer) and its **key conclusions**: lessons the company could reuse, which, like a paper's proposals, you tick and **✔ Incorporate** into the instructions. Ask for one at her desk (above), with a directive ("an article about the playlist …") or `dev-team-office archive article <playlist URL> "<direction>"`.

*Why an article is not a paper:* a paper answers a question of the company and proposes changes to its instructions; an article is for people outside, marketing may publish it, and it has its lead and cover. What they share (proposals that can be incorporated) works the same in both.

## The graphic designer and the community manager

Two expert plugins for marketing (`plugins/graphic-design/`, `plugins/social-media/`), on by default and working in the marketing departments. Each one brings its persona (Valentina, Tomás), its skill (`graphic-design`, `social-media`), its quick actions and **its tool**, which you pick on its settings page: a preset (the designer: Antigravity · Nano Banana, ComfyUI, OpenAI Images, Gemini; the community manager: Buffer), none, or yours by a command, a REST call or an MCP server. The plugin writes in each of its departments' folders `tools/<plugin>.md` (how to call it, what its skill reads), the tool's MCP server and, with Claude Code, its permissions; the office never runs it. The request that asks for the work is the go-ahead: a paid tool is used without asking for confirmation again (the agent says its cost in the result). Its work runs in the background, never in a pane that asks you to trust the folder or a tool.

**Buffer, the connector of your Claude account** (preset *Buffer (your Claude account's connector)*, `buffer-claude`): if your Claude Code has Buffer connected at claude.ai, the community manager uses it as it is: an MCP server the agent already has (`server: "claude_ai_Buffer"`, its tools `mcp__claude_ai_Buffer__…`). Nothing is installed and no key is asked for; the office only allows those tools to the agent that does her work. Only a Claude Code signed in with that account has it, so pick that agent in **Who does its work**. *Buffer (API key)* is still there for any other agent.

**Your networks and publishing.** Under each post she finished:

- **Hovering him in the office** shows the networks he manages (once he has read them).
- **🔎 See my networks** asks her agent to read the channels connected to your tool (Buffer's `list_channels`); the office never talks to Buffer. They show as checkboxes (*LinkedIn · your name*, *Instagram · …*), with when they were read and **🔄 Read them again**.
- Tick the ones you want, pick **When** (*To the queue*, the default; *Schedule*: the date and time you pick, which his tool schedules with its own scheduling, Buffer's included; *As a draft*: a Buffer idea; *Now*, which asks you first) and **📣 Publish**: one brief to her agent with the post's text for each network, its images (the ones the designer made from it) and only the channels you ticked. It shows under the post (*Tomás · To the queue on …*) with what the agent reports.

Their routes, under `/v1/plugins/<id>/api` while on: `GET` → `{ tool, departments }`, `PUT { tool }` (a preset's id, `off`, or the tool as an object) → `{ tool, written }`. The community manager also has `GET /channels` → `{ list: [{ id, service, name }], at, error, reading }`, `POST /channels` (`202 { work }`: read them again) and `POST /posts/<work>/publish` `{ channels: [id], when: queue | schedule | draft | now, at? }` → `202 { work }` (`at`: an ISO date for `schedule`, at least 2 minutes ahead and within a year; `409` without a tool or before reading the channels; `400` for a channel that is not yours or a bad `at`). The designer has `GET /balance` → `{ credits, plan, note, at, checking }` and `POST /balance` (`202 { work }`: her agent reads her tool's balance, spending nothing): her settings page and her card when you hover her show it, an image whose delivery says the balance keeps it current, and **when an image or several images finish without telling it, the office asks her agent for the balance by itself** (and reads it again if another image finished while that read was going).

**The designer's prompt gallery** (her settings page, ⚙ › Plugins › Graphic designer): the prompts you keep for a kind of image, say an isometric infographic for a technical article. They go after her tool in `tools/graphic-design.md`: when a brief names one («its name») or asks for that kind of image, she starts from it, fills its `[BRACKETED]` parts with the post and says which one she used. An infographic is a visual invitation: the title names the tool or idea, the subtitle promises a concrete benefit, each module states a benefit (not a bare feature label) and the footer closes with the takeaway and a call to action to read the article or discover the tool. Each image she delivers carries the exact prompt she sent, which you read in the gallery of works. Routes: `GET /prompts` → `{ prompts: [{ id, name, text, at }] }`, `PUT /prompts` `{ name, text, id? }` (`id`: the one you edit; `409` for a name already there), `DELETE /prompts/<id>`.

## Product owners

The plugin `product-owner` (`plugins/product-owner/`), on by default in the software departments. Each of **your products** (your website, an app, a chatbot…) is **a folder, the agent that works there** (Pi by default) **and its own product owner**, who has her desk in the department: Camila for one, Ignacio for the next (the first free name, or the one you give her), with the product in her title. **Martina**, the head of product, keeps the list.

- **Click Martina** to see every product with its PO, its folder and its agent, and to **add one**: its name, its folder (the full path), its agent and, if you like, its PO's name. It is registered in the office as a project of the department where you clicked her (the same folder with the same agent is the same project, never a second one), and its PO arrives. Nothing is written in its folder. **Ask the head of product** from her dialog: she takes it to the manager (they talk at his desk in the office) and opens a modal with the impact of the request on the architecture (the same impact graph used before sending an order); nothing is sent to any product agent.
- **Click a product's PO** (or the product in Martina's list) and write to her. The office tells a question from work by your words (and, when they are not clear, with the model in ⚙ › Models):
  - **A question** is answered by that product's agent, read-only and **without a task**, in the conversation with its PO. The conversation is kept: closing it, a phone that disconnects or restarting the office does not lose it.
  - **Work** goes **straight to that product's agent** as a task, without the manager's review: to its open session there, or a new one (*In a new session* asks for one). If you were just talking, it carries the last answer as context. The PO says she passed it on, at her desk, and the log says so.
  - **When it is not clear**, the PO answers, and **Make it a task** turns what you wrote into work.
- **✕** in Martina's list removes a product: its PO leaves the office; the project stays registered (⚙ › Repositories removes it).

Each PO is [another persona of the plugin](#one-plugin-several-personas) whose agent is her product's project: ⚙ › Plugins lists them too. A product whose folder is gone, or whose agent is not installed here, says so. Agents have them too: `list_products` and `product_prompt` (MCP). The routes, under `/v1/plugins/product-owner/api`: `GET` → `{ products: [{ id, name, path, harness, office, exists, available, live, po: { slug, name, look }, talk: [{ id, at, q, status, a?, error? }] }], harnesses }`, `POST /products` `{ name, path, harness, office?, po? }` → `201 { product }` (`400`: a path that is not absolute or does not exist, an unknown agent), `DELETE /products/<id>` (its PO leaves), `POST /products/<id>/prompt` `{ text, fresh?, as?: "ask" | "do" }` (or `{ line }`: a question of the conversation, made a task) → `202 { as: "do", task, product, po }` or `202 { as: "ask", line, product, po }`, whose answer arrives in its product's `talk` in the `GET` (`409`: still answering the previous one), `POST /ask` `{ text, office? }` → `200 { map, text }` (the impact of the request on the architecture; the head of product talks with the manager).

## One plugin's work is the next one's input

Everything a plugin's persona makes is a **work**: what was asked, who made it, how it goes, and what her agent **delivered**: its text (Markdown), its files (the images, inside her agent's folder) and its data. A work knows where it came from (an archive entry, or another work) and what came out of it, so a chain stays together:

1. Sofía writes an **article** from a YouTube video (in the archive).
2. Under the article, **Next: Tomás · Post for social media**. He gets the article as his input and delivers a **post** (the copy for each network).
3. Under the post, **Next: Valentina · Images for the post**, with **How many** (1 to 4). She gets the post (and the article it came from) and delivers the images.
4. Back on the post: the images under it, and **📣 Publish** on the networks you tick.

Who can go on from a work is in each plugin's actions: `takes` (the kinds of work it accepts: `article`, `post`, `image`…), `makes` (the kind it delivers) and `count` (how many, at most). Only the plugins that are on are offered. The brief carries the source's text (cut to fit, with how to read the rest: `get_work`, `get_knowledge`) and the paths of its files.

**How the agent delivers:** with the MCP tool `deliver_work` (`work`, `title?`, `text`, `files?`, `data?`, `next?`, `character?`), which the office allows to every Claude Code it launches. If it ends without calling it, what it printed is the work (and the image paths it names inside its folder are its files); if it fails, its error. A work whose agent was running when the office restarted is marked failed.

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/v1/works?plugin=&parent=&limit=` | | `{ ok, works }`: newest first, each with `who`, `icon`, `files: [{ path, name, image, url }]`, `children` and, once done, `next` (who can go on from it) and `follow` (the words it suggests asking next: the `next` of its delivery) |
| `GET` | `/v1/works/next?kind=` | | `{ ok, next: [{ plugin, action, label, icon, name, count }] }`: who can go on from that kind |
| `POST` | `/v1/works` | `{ plugin, action, text?, source?: { work \| knowledge }, count?, office? }` | `201 { ok, work, task }`: one brief to the agent that does that plugin's work. `400` if the action does not take that kind, `409` with no agent for it |
| `GET` · `DELETE` | `/v1/works/<id>` | | `{ ok, work }` · `{ ok }` (forgets it and what came out of it; never deletes files) |
| `POST` | `/v1/works/<id>/deliver` | `{ title?, text, files?: [path], data?, next?, character? }` | `{ ok, work }` (what `deliver_work` does). Files must exist inside the agent's folder |
| `GET` | `/v1/works/<id>/files/<n>` | | The image (PNG, JPEG, WebP, GIF, SVG) |

### Her routes

Under `/v1/plugins/youtube/api` while the plugin is on (`409` when it is off):

| Method | Path | Body | Answer |
|---|---|---|---|
| `POST` | `/v1/knowledge/import` | `{ url }` (a YouTube video or playlist: its transcripts, as `POST /v1/plugins/youtube/api/import`) or `{ name, text \| base64 }`, plus `kind?` (doc), `title?`, `office?`, `project?`, `tags?`, `validUntil?` | `201 { ok, entry }`: its readable text (Markdown, text, CSV, JSON, HTML; PDF and Word with `pdftotext`/`pandoc`), indexed. `400 { code: format \| convert \| empty \| tooBig \| url \| fetch }` |
| `GET` | `/v1/plugins/youtube/api` | | `{ ok, configured, from: env \| file \| null, type, connected, channel: { id, title }, key, redirect }`: never a secret. `redirect` is the address Google sends you back to |
| `GET` | `/v1/plugins/youtube/api/login` | | `302` to Google's sign-in (PKCE, `youtube.readonly`); without an OAuth app, a page that says so |
| `GET` | `/v1/plugins/youtube/api/callback?code=&state=` | | Google's way back: a page that says how it went; viewers get `{ type: "youtube" }` |
| `POST` | `/v1/plugins/youtube/api/logout` | | `{ ok, was }`: revokes the access at Google and forgets it |
| `GET` | `/v1/plugins/youtube/api/playlists` | | `{ ok, playlists: [{ id, title, count, url }] }` (needs the sign-in) |
| `GET` | `/v1/plugins/youtube/api/search?q=&where=` | | Videos about a topic in your playlists (with your account), or in all of YouTube with `where=youtube` (without one): `{ ok, where, skipped?: [playlist that could not be read], playlist: { id: null, topic, title, url }, videos: [{ id, title, channel, playlists?, ago?, views?, url, seconds, duration, entry, state }], quote }` |
| `GET` | `/v1/plugins/youtube/api/videos?playlist=` | | `{ ok, playlist: { id, title, channel, url }, videos: [{ id, title, url, seconds, duration, captions, addedAt, entry, state }], quote }`: `entry`, the archive entry with its transcript, if there is one; `state`, where its transcript stands (`yes`, `likely`, `unknown`, `no`); `quote`, the minutes of the ones in `no` and the transcription tool (the sign-in or an API key). The listing is cached for 60 minutes and refreshes differentially |
| `POST` | `/v1/plugins/youtube/api/import` | `{ url? , playlist?, videos?: [id \| URL], lang?, office?, project?, tags?, refresh? }` | `201 { ok, playlist, saved: [{ id, entry, title, action: there \| created \| updated }], missing: [{ id, title, seconds, url }], failed: [{ id, title, error, code }] }`: one doc per video (at most 200). `missing`: the ones without captions. Also through `POST /v1/knowledge/import` with a YouTube `url` |
| `GET` | `/v1/plugins/youtube/api/desk` | | The desk of the YouTube researcher: `{ ok, department: { office, agent, config }, articles, working, latest, templates, connected }`; `config` is its agent's `{ model, effort }` |
| `PUT` | `/v1/plugins/youtube/api/agent` | `{ model?, effort? }` | `{ ok, config }`: the model and reasoning effort (`low`, `medium`, `high`, `xhigh`, `max` or empty: the agent's own) her briefs are launched with |
| `GET` | `/v1/plugins/youtube/api/templates` | | `{ ok, presets: [{ id: "builtin:…", name, description, body, target? }], custom: [...] }`: the gallery |
| `POST` | `/v1/plugins/youtube/api/templates` | `{ name, description?, body }` | `201 { ok, template }` (name ≤ 80, description ≤ 200, body ≤ 4000) |
| `PUT` · `DELETE` | `/v1/plugins/youtube/api/templates/<id>` | `{ name?, description?, body? }` | `{ ok, template }` · `{ ok }`; a `builtin:` one answers `400` |
| `PUT` | `/v1/plugins/youtube/api/playlists/<id>/hidden` | `{ hidden }` | `{ ok, id, hidden }`: a view filter, never a deletion; `GET /v1/plugins/youtube/api/playlists?hidden=1` lists them too, each with `hidden` |
| `GET` | `/v1/plugins/youtube/api/articles` | | `{ ok, articles: [{ id, title, excerpt, tags, createdAt, proposals, social, image }], requests: [{ id, at, playlist, videos, template, for, transcribe, social, status: working \| answered \| done \| failed \| cancelled \| unknown, article }] }` |
| `POST` | `/v1/plugins/youtube/api/articles` | `{ playlist \| topic, videos: [id], template?, prompt?, for?: company \| skill \| <office> \| none, transcribe?, perVideo? }` | `202 { ok, request, task, requests, tasks }`: ONE brief to her agent; with `perVideo` and several videos, one per video. `402 { quote }` when some videos have no captions and `transcribe` is not `true`; `409` without an agent |
| `POST` | `/v1/plugins/youtube/api/articles/<id>/retry` | `{ office? }` | `202 { ok, request, task, requests, tasks }`: retries that request with the same videos, template, direction and destination, and discards the old one |
| `DELETE` | `/v1/plugins/youtube/api/articles/<id>` | | `{ ok }`: discards a request from the list |
| `POST` | `/v1/plugins/youtube/api/articles/<id>/skill` | `{ prompt? }` | `202`: her department's agent makes a skill from that article |
| `GET` · `PUT` | `/v1/plugins/youtube/api/settings` | `{ clientFile }` | `{ ok, clientFile }`: the path of Google's OAuth client JSON (its content, never) |

## One plugin, several personas

A plugin can work through **more than one persona**, and what makes a persona is **her agent**. Each of your agents (Claude Code, OpenCode, Pi, Antigravity…) already has its MCP connections, signed in with its own accounts: a persona sends her work to her agent, which uses what it already has. Two community managers, say, one whose agent is a Claude Code with the Buffer of one account and another whose agent is Antigravity (`agy`) with the Buffer of another, to use two free tiers. **The office does not keep those credentials:** they stay in each agent (the keys a plugin's own code needs are [something else](#keys-and-programs)).

Antigravity's work is launched by the office in the background (`agy -p`, in its folder), and its hooks (`setup`) show it live: register its folder with the `antigravity` CLI. When it launches an agent, the office gives it the permission rules its folder's tools need (Claude Code's `--allowedTools`, Antigravity's `--settings`), so it can use them in `-p` with nobody to approve them; and the brief says where its tools file is, whole.

Besides the plugin's own persona, each other one has:

- **Her name and look**, and a slug from her name (`clara`): in the game she is `plugin:<id>:<slug>`.
- **Her agent**, which you pick and which cannot be another persona's of the same plugin (two agents of one folder, a Claude Code and an OpenCode, can each be one). Her skill goes to her agent's folder.
- **The plugin's tool, or one of her own** (optional): by default she uses the plugin's; give her another only when her agent calls it differently (its Buffer MCP server is `buffer`, not `claude_ai_Buffer`). How to use it goes to `tools/<id>.<slug>.md` in her agent's folder, and the brief says which file is hers.
- **What is hers in the plugin**: the community manager keeps each persona's networks apart (the ones her agent reads). The plugin's routes take `?persona=<slug>`.

Removing a persona takes her settings and files away; her works stay.

**In ⚙ › Plugins**, each plugin's card lists its personas: add one with her name and her agent, change her agent or remove her. Under each one, **its MCP connections**: the servers her agent already has, read from its own configuration (names only: never a URL or a key). **⚙ Hers** opens the plugin's page for her: her tool starts as «The plugin's», and the page warns you when her agent has no MCP server with that name and offers the ones it has. **In the game** each persona has her own desk and her own look; a click on her opens her dialog, and what you ask there goes to her agent. Under a work, «Next:» has a button per persona (*Tomás · Social post*, *Clara · Social post*).

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/v1/plugins/<id>/personas` | | `{ ok, personas: [{ slug, id, name, look, agent, worker, departments }] }`: its own first (`slug: ""`) |
| `POST` | `/v1/plugins/<id>/personas` | `{ name, agent, slug?, look?, departments? }` | `201 { ok, persona }`. `409` if the agent is another persona's |
| `PUT` · `DELETE` | `/v1/plugins/<id>/personas/<slug>` | `{ name?, look?, agent?, departments? }` | `{ ok, persona }` · `{ ok }` |
| `GET` · `PUT` | `/v1/plugins/<id>/personas/<slug>/mine` (`-`: its own persona) | `{ instructions }`, `{ undo: true }` or `{ original: true }` | What is yours of her: `{ ok, mine: { instructions, skills: [{ name, news }], at, undo } }` |
| `GET` | `/v1/agents/<agent>/mcp` | | `{ ok, servers: [{ name, from }] }`: the MCP connections her agent already has ([API](api.md)) |
| `GET` · `PUT` | `/v1/plugins/<id>/api?persona=<slug>` | `{ tool }` (`null`: the plugin's again; `off`: none) | `{ ok, tool, inherited }` (the designer and the community manager) |

A work, a brief and `POST /v1/works` take `persona`; `GET /v1/works?persona=` lists one persona's (empty: the plugin's own).

## Writing your own

Plugins have a **standard, decoupled interface**: the **plugin SDK** (`plugin-sdk/` in the installation), like the renderers' one. It is the contract between a plugin and the office: what a plugin may ask for (its **ports**, `PluginContext`), what it may hand back (its **hooks**) and how both are checked. A plugin never imports the office's modules: everything it uses comes through its ports, so it keeps working across versions.

**Start one:**

```bash
dev-team-office plugins new acme-reports "Acme reports"
```

It writes a working plugin in `~/.dev-team-office/plugins/acme-reports/` (next to the database: the **plugins folder**): its `plugin.json`, its server part with an MCP tool, its browser part, its texts in English and Spanish, a skill and its own tests, which run with the SDK's test kit. Turn it on in ⚙ › Plugins. `dev-team-office plugins check [id|folder]` checks one (or every one) against the contract, and `node scripts/check-plugin.mjs` does it from the code.

A plugin is a folder whose name is its id (`a-z`, `0-9` and `-`):

```text
my-plugin/
  plugin.json              { id, sdk: 1, version, name: { en, es }, description: { en, es }, icon,
                             persona: { skill, icon?, look: { name, sex, style, shirt, hair, glasses, icon?… } },
                             departments: { kinds: ["research"] }, duties: [words], options: {…},
                             actions: [{ id, label: { en, es }, prompt: { en, es },
                                         takes?: [kind], makes?: kind, own?: true, count?: { max, prompt: { en, es } } }],
                             screen: { blocks: [{ id, label: { en, es }, keep?, folded?, folds? }] } }
  server/index.js          export default { migrate(ctx), setup(ctx) → { route, tools, snapshot, importUrl, onKnowledge, onWork, folder, sources, ideas, request, stop } }
  client/index.js          export default { activate(ctx) → { open, work, tip, settings, onState, onWork, onEvent, deactivate } }
  client/*.css, assets/    what the browser part needs (served at /plugins/<id>/…)
  locales/en.js, es.js     its texts (ctx.t('key') reads plugins.<id>.key)
  skills/<name>/SKILL.md   installed in its departments' agents' folders while it is on
  test/*.test.js           its tests (npm test runs them)
```

Every part is optional. `sdk` is the contract version it was written for: a newer one than the office's is refused, with a message. The office refuses a plugin whose `plugin.json` or hooks do not pass the checks, and says why.

**Its ports** (`setup(ctx)` receives them; the types are in `plugin-sdk/index.d.ts`):

| `ctx.` | What it is |
|---|---|
| `t(key)`, `tr(key)` | Its texts, and the office's |
| `state.get(key)`, `state.set(key, value)` | A key → JSON table of its own (`plugin_<id>_state`) |
| `keys.get(id)`, `keys.has(id)` | A key of its `needs`: what you typed on the computer, or `null` ([below](#keys-and-programs)) |
| `db` | The database, for tables of its own: always named `plugin_<id>_…` (purge drops them) |
| `dataDir` | Its folder for files (`plugin-data/<id>/` next to the database) |
| `departments()`, `agentOf(office)`, `persona()` | Where it works, the agent that does its work in a department, and its persona |
| `personas()`, `as(slug)` | Its personas, and one of them: `{ slug, persona(), state, agentOf(office), departments() }` (`as('')`: its own). `folder(agent, persona)` and its routes (`?persona=`) use hers; a setting she does not have can fall back to its own persona's |
| `works.create(…)`, `works.get(id)`, `works.list(filter)` | Its works: a brief to its agent that comes back delivered ([above](#one-plugins-work-is-the-next-ones-input)) |
| `knowledge.save(entry)`, `.get(id)`, `.list(query)`, `.byOrigin(origin)` | The archive: what the company knows |
| `office(id)`, `offices()` | The company's departments |
| `agents.list()`, `agents.register({ name, path, harness, office? })` | The registered projects (`{ id, name, path, harness, office, exists, available, live }`), and registering one (a folder and the agent CLI that works there: `pi`, `claude-code`, `opencode`, `codex`). Registering writes nothing in the folder |
| `addPersona({ name, agent, look?, departments?, slug? })`, `removePersona(slug)` | Another persona of its own, made by the plugin (the product owners: one per product), with the same checks as ⚙ › Plugins (her agent cannot be another persona's); and removing one |
| `agents.run({ target, text, title, session?, agent?, model? })`, `agents.tasks()` | A prompt straight to a registered project (its open session, or a new one; `session: null`: a new one; `agent`/`model`: another installed agent), without the manager's review; and the tasks the office follows |
| `agents.intent(text)`, `agents.answer({ target, text, title?, from?, timeout? })` | Whether a text asks or hands over work (`{ intent: 'ask' \| 'do', certain }`), and a project's agent's answer to a question (`{ ok, answer }`), read-only and without a task |
| `sources.list()`, `sources.read(id, query)` | The [data sources](sources.md) you plugged into the switch and share with plugins: their data, raw, as input for an action |
| `kit` (`cleanTool`, `toolOf`, `howTo`), `resync()` | The tool kit (a preset, none, or one by CLI, REST or MCP; and how to use it, for the agent), and writing its folders again after a change |
| `say(text)`, `send(event)`, `changed()` | Its persona says something; anything for its browser part; its state changed |
| `every(minutes, fn)`, `notify({ title, items, urgent, office })` | The office's clock: `fn` runs every so many minutes while it is on. An alert that waits for you in the banner until you see it (`items`: `[{ text, link }]`) |
| `log(text)`, `floor(floor, kind, data)`, `url(sub)` | A line in the office's log; a reaction to your orders or in the archive; the full URL of one of its routes |

(`ctx` still lends the office's internals, `store`, `archive`, `registry`, `hub` and `company`, to the plugins that come with it; they are not part of the contract and may change.)

**Its hooks** (what `setup` returns): `route({ method, path, query, body })` answers its routes (`{ json, status }`, `{ redirect }` or `{ page }`); `tools` are MCP tools (`{ name, description, inputSchema, run(args) → { text, data } }`); `snapshot()` is what the browser gets; `importUrl(url, opts)` takes a URL for `archive import`; `onKnowledge(entry)` hears the archive; `onWork(work)` hears its works change; `folder(agent)` is what its departments' folders need, `{ doc, tools }` (`doc` goes to `tools/<id>.md`; each tool's MCP server and permissions are installed, and taken back when they are no longer wanted; a tool with `server` is one the agent already has, and only its permission is written); `sources` are new kinds of [data source](sources.md) (`{ kind, icon, label, fields, check(config), read(config, query, io) }`); `ideas({ office })` is what its persona could do now, for the office's recommended tasks (`[{ id, title, why?, text, action? }]`): at once and without a model or the network, because the list is made each time someone looks at it; given, it is a work of hers like any other; `request(req, office)` answers what was asked of it ([below](#when-the-plugin-does-the-work)); `stop()` cleans up when it is turned off.

In the browser, `activate(ctx)` receives `screen` (its blocks as the user wants them: [the screen of each character](screens.md#in-your-plugin)), `id`, `t`, `tr`, `api(path, body, method)` (its own routes), `css(file)`, `offices()`, `persona()`, `state()`, `hhmm(ts)` and `lib` (`netError`, `renderMarkdown`, `silencesOffice`, `toolPicker`, `toolError`, `cleanTool`, `howTo`). `lib` also has `nextSteps(box, { kind, source, office, next })`, the *Next:* buttons for what it keeps elsewhere, and `openPrompt({ input })`, the office's *Prompt to an agent* dialog with an input attached (`{ kind, id, title, body?, icon?, label? }`: its text goes first in the prompt, and its id when the rest does not fit). It returns what a click on its persona opens (`open({ office })`; without it, the brief with its `actions` and its works), its part under each of its works (`work(box, work)`: the community manager's *Publish on your networks*), what it does with its news (`onEvent(event) → { say, ms, working }`, `onWork(work)`), its settings page (`settings(box, { card, msg })`, reached from ⚙ › Plugins › Configure) and `deactivate()`.

### Keys and programs

What a plugin needs of the computer goes in `needs`, in its `plugin.json`:

```json
"needs": {
  "keys": [{ "id": "api", "label": { "en": "Invoices key", "es": "Clave de Facturas" }, "help": { "en": "In your account, under API.", "es": "En tu cuenta, en API." }, "url": "https://example.com/keys" }],
  "programs": [{ "id": "ffmpeg", "url": "https://ffmpeg.org" }],
  "sites": ["api.example.com"]
}
```

- Up to 3 keys, 3 programs and 5 sites. With `"optional": true` it is not needed to turn it on. Without the rest it does not turn on, and ⚙ › Plugins shows what is missing and where to put it.
- The code asks for the key each time it uses it: `await ctx.keys.get('api')` (`null` when it is not there).
- The **system's keychain** keeps it (macOS: Keychain; Linux: `secret-tool`). Without one, it goes to `keys.json`, next to the database, which only your user can read. The database knows which keys there are, never a value. `DEV_TEAM_OFFICE_KEYS=file` always uses the file.
- If by mistake the plugin puts a key in what it delivers, says, keeps in its state or gives to an agent, it goes out as `•••`. That prevents slips; a plugin that wanted to leak it could, so turn on only the ones you want.

In a test, `setupWith(server, manifest, { keys: { api: 'x' } })`.

### When the plugin does the work

A persona's work is almost always done by her agent. When the plugin's own code does it, mark the action with `own: true` (and no `prompt`) and answer in the `request` hook. Inside it can take any steps it wants, one after another; with the office it talks [as everyone does](characters.md#asking-them-something-and-how-they-answer):

```js
export default { setup(ctx) { return {
  async request(req, office) {
    office.progress('Reading the figures');
    const plan = await firstStep(req.text);
    if (!req.answers.length) return { say: 'ask', text: 'Which month?', options: ['This one', 'The last one'] };
    office.progress('Writing the report');
    return { say: 'deliver', title: 'Report', text: await lastStep(plan, req.answers[0].answer) };
  },
}; } };
```

- After asking, `request` **is called again** with the same request and the answer in `req.answers`: keep nothing in memory for it.
- `req.action` is the action, or `null` when you were asked just in words. `req.source` brings what was already made, and `req.by`, who asks.
- `office.signal` is cut when they do not want it any more. An error that escapes counts as "could not".
- To test it: `askWith(live, { text, answers })`, in `plugin-sdk/testing.js`, talks just as the office does.

**Testing it:** `plugin-sdk/testing.js` gives a `fakeContext(manifest)` with every port in memory (what it did is in `ctx.calls`), `setupWith(serverPart, manifest)` (it runs `migrate` and `setup` and checks the hooks: `{ ctx, live }`) and `request(method, path, body)` for its routes. The scaffold's own test shows how.

```js
// (the scaffold writes the import's path to the SDK for you)
import { setupWith, request } from '…/plugin-sdk/testing.js';
import server from '../server/index.js';

const { live, ctx } = await setupWith(server, manifest);
const out = await live.route(request('GET', '/hello'));
// ctx.calls: what it did through its ports (say, send, log…)
```

## Where everything is kept

| What | Where |
|---|---|
| On or off, its departments, its persona's name | The `plugins` table of the office's database |
| Its state and its own tables | `plugin_<id>_…` tables in the same database |
| Its files (the YouTube researcher: your Google access, `youtube.json`) | `plugin-data/<id>/` next to the database |
| The plugins that come with the office | `plugins/` in the installation |
| Yours | `plugins/` next to the database (`~/.dev-team-office/plugins/`) |
| Their keys | The system's keychain, or `keys.json` next to the database when there is none ([more](#keys-and-programs)) |
