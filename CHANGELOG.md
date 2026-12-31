# Changelog

All notable changes to Dev Team Office. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/) (while it is `0.x`, a minor version may change behavior).

## [Unreleased]

### Added

- **Ask anyone for a character, and they are there.** «Make me an expert in house plants» to someone you already talk with ends with the new one in the office and in Contacts, ready to be written to ([guide](docs/characters.md#asking-another-character-for-one)). Characters also ask you less: only when it would come out wrong otherwise, or before spending, publishing or deleting something.
- **Say what you think of what they give you, and go on from it.** 👍 and 👎 under each result in Contacts, with buttons for what to ask next; in person you answer as you would to someone («I liked it, thanks», «Not what I wanted…»). They are reminded of it the next time, and what you ask next starts from what they gave you ([guide](docs/usage.md#talking-to-someone)).
- **Talk aloud, and hear them.** 🎤 beside the box in Contacts and when you are in front of someone, and a voice for each character. Free: it is your device's and your browser's, and you are asked first if the browser needs its own service for it ([guide](docs/usage.md#talking-aloud)).
- **Pilar, the counselor.** Hire her and she reads what you are about to ask an agent directly. Almost always she says nothing; when someone of your office, an app or another agent does it better, or it seems a bad idea, she says so in a sentence before it goes ([guide](docs/characters.md#who-advises-you-before-it-goes)).
- **Several counselors, each on their subject.** Ernesto (what it will cost), Clara (what cannot be undone or should not get out) and Gabriel (too much at once, or something missing). Hire the ones you want: only the one it belongs to speaks, and they ask the model once between them. Your own counselor says their subject with `about` ([guide](docs/characters.md#who-advises-you-before-it-goes)).
- **What you choose goes with you.** How you are told that somebody waits, when they answer aloud and what the engine remembers of your camera and sound are kept by the office: chosen on the phone, there on the computer. Engines have it as `host.keep` ([guide](docs/settings.md#what-goes-with-you)).
- **On the computer.** From a phone away from the office, what is only set up where it runs is in sight, together, and says where to do it.
- **People in the organization** (More › Organization): you, your boss and your coworkers have their place in the chart, and the organization says which projects are its own. Whoever is above you sees what you work on in them, now and the last 14 days; whoever is next to you, only that they are moving; of your personal projects, nobody learns ([guide](docs/organizations.md#the-people-and-what-each-one-sees)).
- **Your world stays yours when somebody comes in.** What a coworker, your boss or a guest asks for is done behind closed doors, by an agent with no tools, files, connections, notes, memory or earlier conversations of yours: there is nothing to talk out of it. The office proves it for each version of the agent and for each request, and delivers nothing without that proof; and what may go out to each kind of guest is a fixed list. Only characters that can work like that are lent, and nobody sees a project that is not of an organization ([guide](docs/guests.md#what-they-cannot-learn-about-you)). Plugins and characters that use your connections are no longer lent.
- **My offices** (More › My offices): direct your office at work from yours, or go in to a coworker's or to the one of someone who lends you a character. You paste a link and its people are in your Contacts: they ask you, tell you how it is going and give you the result, made there. **Invite** now asks who is coming in: you (everyone, and orders to the manager), someone you work with, or someone from outside ([guide](docs/my-offices.md)).
- Guests can now download the documents, audio and video they are given, not only see the pictures.
- **Your agents first, a program last.** When you ask for a character, the office decides who does each part and shows it to you: the office itself, one of your agents with the connections (MCP), skills and plugins it already has, or, only when nobody else can or you ask for it, a program of its own. Each connection is a permission you see before you hire ([guide](docs/characters.md#who-does-each-part)).
- **Your space** (More › Your space): all you made or changed from the game, and the folder where it is kept. Change the characters that come with the office without losing their updates, create one from another (also from one of yours), and undo ([guide](docs/space.md)).
- **Talking to someone in the office is talking to a person.** Touch anyone and you are face to face: they tell you the last thing they did and ask if you want to hear more, think with a «…» over their head, ask you with the answers to pick from and tell you what they made. It is the same conversation as in Contacts: what you ask in one place goes on in the other. Their card is one button away. Engines get who is thinking in the scene (`chat`).
- **Apps** (More › Apps): what you open on your phone that is not a character. Answer a few questions, press one button, and one or several characters work one after another until you get a text, a list or a table. Make one by talking; it shows you what it does and what you allow before you turn it on. Two come with the office, and another program can ask an app for its result ([guide](docs/apps.md)).
- **Ask Sofía for videos about a topic.** 🔎 Search, on the YouTube researcher's desk: write a topic, pick among the related videos of your playlists and make any of the contents she offers with them. All of YouTube is searched only when you press that button or ask for it. Also in Contacts, and for any agent with the MCP tool `youtube_search` ([guide](docs/plugins.md#the-youtube-researcher)).
- **My way: your own version of a character you installed.** Say how you always want them to work; it is kept apart from what they bring, no update touches it, and it can be undone. What you ask them to change in themselves goes there too ([guide](docs/plugins.md#turning-them-on-and-off)).
- **A character that changes is updated in the game by itself,** without restarting the office: they dissolve and appear again at their desk, up to date. Engines get it in the scene (`respawn`), and through `fade` without doing anything.
- **Invite people from outside** (More › Invite): someone without your office asks the characters you pick for things, from a link in their browser, on this computer or through your relay. Each request waits for your yes, unless you say otherwise ([guide](docs/guests.md)).
- **Each character's screen, your way.** ✏️ at the top of what opens when you touch them: move, fold or hide its blocks and choose the action that comes first, by hand or in your words. It is kept apart from the character, no update touches it and it can be undone. A plugin that draws its own screen says its blocks in `plugin.json` ([guide](docs/screens.md)).
- **Organizations** (More › Organization): put your characters together, with a title and who reports to whom. They are still yours: joining or leaving changes nothing in them ([guide](docs/organizations.md)).
- **An engine can walk around the office and keep its pace.** `host.kit` lends what any engine with somebody walking needs: the furniture in the way, a step that slides along it, the way from one place to another, and how sharp to draw so a phone keeps up. A dialog's buttons, tabs and choices have names that do not change (`data-part`, `data-tone`), so an engine dresses them without the page's classes ([guide](docs/rendering.md#walking-and-drawing-at-a-good-pace)).
- **Characters that need code of their own, made from the game.** Ask for one by talking, as always. When a recipe is not enough, the office says so before anything starts, and what it will need from you on the computer (an access key, a program to install). One of your agents writes it in a folder apart, the office checks it without letting it touch anything, and it waits for you to turn it on. From a phone you can ask for it; making it and turning it on is done on the computer. [More](docs/characters.md#when-a-recipe-is-not-enough)
- **Plugins say which keys they need, and the system's keychain keeps them.** `needs` in `plugin.json` names them; you type each one on the computer, the code asks for it with `ctx.keys.get`, and no route, conversation or agent gets it. A plugin does not turn on while something it needs is missing. [More](docs/plugins.md#keys-and-programs)
- **Everyone says what their work is for, not only what they are doing.** Under the badge over their head, and on their card, in Contacts and next to the pointer: the epic it belongs to (an order of the company, a routine, the request it came from) or the task you asked for, in 32 letters at most (`→ Card payments`). It comes from what the office knows, without a model, and when nobody said it nothing is made up. The engines get it in the scene (`actor.why`).
- **What each character can do, on a card any program can read.** The same shape for everyone: what they do, with which agent, whether they can be asked now, what each ability starts from and what it leaves for the next one. `GET /v1/characters` gives them in `cards`, and an engine has them in `host.cast`, with asking, going on from a result and following it, so an app can put several characters to work one after another. [More](docs/capabilities.md)
- **An engine gets the dialogs described, instead of having to know how the page is written.** `host.ui.dialogs` tells it which one opened, what it belongs to, who receives you, its parts and its forms; a new dialog, a plugin's too, says it with a couple of attributes where it is made. [More](docs/rendering.md#dressing-a-dialog)
- **A guide for coding agents of any size.** `AGENTS.md` is five times shorter: what to do first, a table from what you are asked to what to touch and what to run, and when to stop and ask. The details of each part are in `.agents/notes/`, and `node scripts/guide.mjs` says which one to read and which tests to run for your files.
- **Contacts: write to anyone in the office, as in a chat app.** 💬 (or `w`) lists the team, the departments' people, the characters that work for you and the experts in one place. Pick one and write: they get to work, tell you how it goes, ask you what they need and deliver in the same conversation. It takes the place of *My team*; the session and the tasks sent are now in **More › Under way** (`p`). **Create a character** is at the top of the list, on the computer and on the phone, and once hired they walk into the office and their conversation opens.
- **Recommended tasks for whoever has nothing to do.** 💡 **Ideas**, and the card of anyone who is free, propose what to do next, each with why it is worth it and an **Assign** button that starts it right away: work that was cut halfway, what a look at your projects' folders finds missing, and things that are always good to have done. Making the list uses no model; **Find more ideas** asks an agent, and tells you first. Plugins bring theirs (`ideas` hook). `GET /v1/ideas`, `server/ideas/`. See [Not sure what to ask for](docs/usage.md#not-sure-what-to-ask-for).
- **A tour the first time.** The manager shows you the office in a minute and you learn by doing, with a practice task that spends nothing. It comes back from **More › Tour**.
- **How to connect your agents, in plain words.** When there are agents on the computer that the office cannot see, a line says so and **See how** gives you what to paste, step by step.
- **Bring your own 3D character.** ⚙ › Company › Characters › **3D body**: import a `.vrm` (VRoid Studio makes them for free) or a `.glb` with a person's bones, and an engine that draws 3D bodies moves it as anyone else in the office. The contract says what the file must have (`public/sdk/body.js`, [docs/bodies.md](docs/bodies.md)): it is checked before it is kept, you read why one cannot be used and whose it is, and the file never leaves your computer by itself. Also `dev-team-office bodies check <file>`.
- **Create characters by talking.** 👥 › Characters that work for you: say what you need watched, see when they work, what they do and what you allow them, try it, and hire them. They read your data sources or the office, tell you when something matters, move around the scene in any graphics engine, and only propose work: no agent gets it until you accept. Yours are private and can be exported; four come with the office. They are data, checked by the new character SDK (`character-sdk/`) and run by the office's kernel (`server/kernel.js`); plugins get its clock and its alerts (`ctx.every`, `ctx.notify`). See `docs/characters.md`.
- **A character's card is one button and what you get from them.** How they work, their details and what you change once in a while are folded; only what nobody else can know is asked. It is in the contract (`INTERFACE` in `character-sdk/`), so every character, whoever makes it, is as simple. Engines get where each of the game's buttons goes on a small screen (`place`). [docs/contracts.md](docs/contracts.md).
- **On a phone, the office is no longer shrunk to the screen: you move over it with a finger.** It fills the whole screen at a size where people can be touched; drag up, down, left or right to reach anyone, and tap them as always. Picking someone from a list brings them into sight, and the buttons stay in their place.
- **The graphics engines are add-ons you install and turn on, like the plugins.** What draws the office now lives in its own folder (`engines/<id>`), and so does how its people look (`themes/<id>`): yours and the anime team can be turned on and off, uninstalled and installed again in ⚙ › Plugins › Graphics engines or with `dev-team-office engines` and `themes`. The pixel art is the base one: it cannot be uninstalled, and it draws when no other is on or the one that is on fails. Yours go in with `engines install <folder>`, and `engines new` and `engines check` help you write one. New too: the `engine` setting, `GET /v1/engines` and `GET /v1/themes`. See [Engines and themes](docs/engines.md).
- **A graphics engine can bring its own interface.** The pixel-art interface says which of its parts can be replaced (the buttons, the status, the banner of who waits for you, the hover card, the portraits and the look of the dialogs); an engine lists the ones it brings in `overrides`, builds them with `host.ui` (every button of the game, as data) and may take clicks and keys first. The game shows its own again the moment that engine is off or fails. See [Bringing its own interface](docs/engines.md#bringing-its-own-interface).
- **Your own sources of engines: a private marketplace.** Add a git repository (a private one too, with your git's own access) or a folder in ⚙ › Plugins › Your sources or with `dev-team-office marketplace add`, and install engines and themes from it. Nothing is installed or updated by itself, and the office keeps no password. New too: `GET /v1/marketplaces`. See [Your sources](docs/engines.md#your-sources-a-private-marketplace).
- **The MCP hands work to the office and tells you how it goes.** `send_brief` is the whiteboard's New brief, `ask_character` asks a plugin's persona for one of their actions (and chains the next one from a finished work or an archive entry), `follow_request` tells how any of them is going, `answer_questions` replies to the manager's questions and `cancel_request` stops one. `list_characters` (and `GET /v1/characters`) says who is who: what each character does, when they show up and what they can be asked for. New too: `GET /v1/tasks/<id>`.
- **Ambiguous direct prompts are triaged by a lightweight model.** When the words don't clearly say whether a direct prompt asks something or asks for work, the office asks the intelligence model (⚙ › Models; a fast one such as Haiku, DeepSeek flash or Luna) for `ask` or `do` with a confidence (`POST /v1/triage`), while clear wording stays with the rules and never calls the model. If the model is off, fails, exceeds its 5 s timeout or is unsure, the rules' default stands. The model only classifies: it never runs work or changes anything.
- **Questions straight from the dock are answered in a thread.** A direct prompt (⌨) that asks something (a question mark, an interrogative, "explain…", "summarize…", "give me…") opens the answer thread like a question about an attached article: the chosen agent answers read-only, without counting as work, and you can keep asking with the conversation so far; only a work request goes straight to the agent as a task, closing the thread so the office (the manager and the team) picks the requirement up right away. With an input attached, when in doubt it is a question; straight from the dock, when in doubt it is work.

- **A task outlives the office.** What closing it cuts short is kept and told to you at the top, to take up again (**Take it up**, from a phone too) or leave; it never starts again by itself. A failed task has **↻**, and its agent looks first at what was already done.
- **What you send reaches the Claude Code session you have open.** Free, it wakes up with it right away; in a turn, it takes it when it ends; and its answer comes back to the office. What you say to a character goes to the session they are working in, and a question or a task goes to an open session when the terminal's `claude` is signed out. Run `dev-team-office setup --only claude-code` once to get the hook that wakes it. `server/reach.js`.
- **Answer what Claude Code asks you from the office,** in any terminal and in the desktop app, without herdr: a permission (with the exact command or change), a question with options, or its plan. Its dialog stays on the computer and whatever you answer first counts. Run `dev-team-office setup --only claude-code` once to get the hook. `server/permissions.js`.
- **A task in the background that ends with a question can be answered from the office,** from a phone too: the banner shows what it asks, you write, and its agent goes on from there. New: `POST /v1/tasks/<id>/reply`. `server/questions.js`.
- **A graphics engine can say where what the game opens goes.** `host.ui.frame` puts the dialogs, someone's card, the activity and the settings in a place of the engine's (a screen of its world, at any angle), with their layout for a phone; `host.ui.opened` and `host.ui.close` tell what is open and close it, and `run('person', id)` is a click on someone. `public/frame.js`.
- **An agent that cannot work says so before you send it anything:** signed out, the task is not sent and you read why; out of credit, you see a warning.
- **Ask any character for something and follow it the same way,** whatever it does inside: a routine, a plugin's own code or an agent that uses one tool after another. You see how it is going, answer its one question (with its options, from a phone too), stop it, and get what it made or why it could not. The characters you create can take requests (`{ "on": "request" }`) and have one of your agents do the work, with its tools, when you ask (`agent`). The contract is `character-sdk/talk.js`; plugins answer with a `request` hook, agents with the MCP tool `tell_office`, and `ask_character` works with every character, just with words. A question survives closing the office. [docs/characters.md](docs/characters.md#asking-them-something-and-how-they-answer).

### Changed

- **The settings on a phone are a list, as in any phone:** you touch a section and it opens, with ← to come back. Before, it was a menu at the top.
- **In front of someone, all of the talk happens there:** the whole answer, what you had said before, and what your agents need from you. It no longer takes you to the phone or to Contacts.
- **The game speaks to people who do not program.** The buttons have their names next to their icons, there are four of them (News, My team, Ideas and **More**, which explains everything else in a line each) plus **Ask**, and routines, tasks, rules or programs are called that. The settings are there as before.
- **The office's code is made of parts that plug in.** Each feature's routes are a file (`server/routes/`), what a client says over the WebSocket is a table (`server/messages.js`), and `server/server.js` only puts the pieces together. `test/structure.test.js` keeps the layers apart, and the list of every route in [docs/api.md](docs/api.md) is made from the code. See [How it is built](docs/internals.md#the-layers).
- **On a phone, the dialogs are screens, as in an app, not one long page.** The archive, the loops, the services, the end-to-end tests and the characters open on their list; what you pick takes the whole screen and ← (or Esc) comes back. The whiteboard has a tab for each column, and the staff one for the team and one for the work. On a computer nothing changes. `public/pages.js`.
- **The dialogs are easier to press and lighter to read.** On a phone every button of a dialog fits a finger, no field makes the page zoom in and the map room's tabs are one row; messages with nothing to say take no room, and the product owners' form has air between its box and its button.
- **A product owner tells a question from work.** Ask a PO something and she answers in her own conversation, without a task on the board; hand her work and it goes to her product's agent as before. When it is not clear, she answers and **Make it a task** turns your words into work. The conversation is kept: closing it, a phone that goes away or a restart does not lose it. «I want the system to…» is now read as work, and plugins have `agents.intent` and `agents.answer`.
- **Ask someone what they are doing and they tell you their goal,** «I am fixing the site so it looks right on phones», with the step they are on and what you asked for, instead of the file they have open. It comes from the agent's plan, without a model; their card and «How is the team doing?» say it too, a question written by hand is answered right away like its button, and an agent asked anything else is told to answer in those words.
- **`stop`, `restart` and `update` wait for the agents working in the background** instead of cutting them; `--force` closes the office at once.
- **The office learns from the failures that repeat.** Each one keeps its cause; the same one twice in a project is proposed for the archive, and the ones of the machine or the account (a restart, no session, no credit) never are.
- **A long YouTube playlist is easy to use, on a phone too.** Its videos are cards you tick by touching them, a few at a time and with a search; what you can do (how many you chose, clear, ask for the article) stays at hand below the list, and how the article goes has its own step.

### Removed

- **The plan and the 3D blocks engines** (`plan`, `blocks`). Pixel art is the engine that comes with the office; if one of those two was on, the office goes back to it by itself. To write an engine, start from `dev-team-office engines new`.

### Fixed

- **A conversation in Contacts reads like any chat.** It is in the order things were said, opens at the last one, and scrolling up brings the older ones (before, only the last 12 requests). What arrives while you read further up does not move you, and what you asked the team is still there after reloading the page.
- **The game no longer stays on the loading screen forever.** It does not wait for the fonts, which come from another server; a file lost on the way is asked for again, and if it still does not come, the page says so with a button to try again.
- Nothing of what the game opens is wider than its place on a small screen: long names and addresses wrap, and a table keeps its words whole.
- **A conversation no longer blinks while someone is thinking.** Only the words that change are written again; the faces and the rest of the chat stay as they are.
- **Making a character or an app by talking is not lost if you leave.** Put the phone away, lose the connection or close the page while it thinks: the answer is there when you come back, and the conversation goes on where it was. The model is asked once.
- **When the office stops answering, the game says since when** and what to look at, instead of only «offline».
- **A character you ask for something gives you all of it.** The ones made by talking cut a translation or a letter at 300 or 500 letters, and some answered with a line about the work instead of the work.
- **Hiring someone from a phone opens their conversation.** You landed in the list of contacts, without them, until the office told it a few seconds later.
- **Coming back to a phone that was locked shows what happened meanwhile.** An open conversation, request or app stayed on «Thinking it over» although the work had ended, or had failed.
- **You can write to Tomás or Valentina from their card without picking one of their actions first.** It answered «write what you need» with the text right there; their chat did take it.
- What wakes a character («when a service goes down») is said in words on their card, not with its internal name.
- **A question reaches the Claude Code session you have open even when `claude` is not installed in the terminal** (only the desktop app). It answered that the agent was not installed.
- What you, or its agent for you, change in a character is no longer lost: the office wrote the plugin's skill over it every time a department or an agent changed.
- **The game opens with the engine you have on, and only that one.** The pixel art no longer shows for an instant before it.
- **A finger over the office no longer selects the whole screen.** What is there to be read, or written, can still be selected.
- **The team stands around the meeting table, not in it,** in the daily, the retro and when they celebrate; and whoever goes to its front walks around it.
- **A command no longer changes the data of an office that is open.** After updating the code, any command, even `--help`, brought the database up to date under an office still running the version before. Now the office does it when it starts; a command only when nobody has it open, and otherwise it changes nothing and asks you to restart it. Asking for help on a new computer no longer creates the database either, and a second office on a port that is taken leaves it as it was.
- **A damaged plugin, engine, theme, tool, source or character file is always refused in words.** One with something odd in it could stop the check halfway. Every contract goes through the same damaged documents (`test/contracts.test.js`).
- **⚙ › Company › Characters opened from its address shows what you had saved,** not the characters as they come; saving then no longer undid it.
- **A permission asked by a task in the background waits for you for hours, not 5 minutes.** If you were away from the screen the office answered with its usual «no», and the rest of that session's permissions were not even asked. The office still never decides for you.
- **A direct prompt to Pi after a task of its own goes on from it** instead of failing with «No session found»: the office asked its CLI for a session id that only the office knew.
- **The automatic notices a Claude session gets are no longer shown as work.** A session of a Claude project showed up as asking for `<wake reason=…>`; now the office shows what you wrote in it, and nothing when it is only a notice. `server/envelope.js`.
- **An answer that came while the game was disconnected is no longer lost.** A question asked from the game (a phone that went to the background, a network that dropped) stayed «thinking» forever if its answer arrived meanwhile; on reconnecting, the chat now shows it.
- **A task's id never names two tasks:** they started again at `t1` with each restart, and an old request could show the state of another one.
- **A picture opens over the office, with its ✕.** It was a link to another tab: an app that shows the office has no tabs, so the picture took the place of the game and there was no way back.
- **Opening the office sends much less:** the state no longer carries the whole text of every prompt kept in the archive.
- **On a phone, the box to write to a character is always in sight** instead of ending up under the edge of their card.
- **A task written to backend, frontend or QA on their card goes to work.** It was only noted in the log, and someone free had no box to write in; now it is an order, like the ones to the manager. When the department has several repositories and the text names none, the card lets you pick one.
- **The YouTube desk no longer says that you are not signed in when it could not ask the office.** It shows what went wrong instead.
- **An agent whose session ran out says so, and where to fix it.** A task or a question that failed because the agent's CLI was signed out showed the CLI's own words; now it says to sign in once, in a terminal of the office's computer.
- **On a phone, the selectors of a dialog no longer go past its edge** (who does a new brief, for one).
- **On a phone on its side, the office fits under the browser's bars** instead of going past the bottom of the screen; an engine that fills any shape takes all of it.
- **A request to a malformed address no longer closes the office.** `http://127.0.0.1:4317//` made the server's process end; now it answers `400`.
- **A new brief that names no project goes to the ones its words reach,** as the docs said: in a department with several projects the manager always asked which one, even when the brief's words were in the code of one or two of them.
- **A work request in the prompt's answer thread is not taken for a question after chatting.** A conversational lead-in («perfecto, ahora ejecuta el plan», «sí, realiza el plan», «please execute the plan») no longer hides the work verb: it closes the thread and goes to work as a task instead of waiting up to 120 s for a read-only answer, and questions like «perfecto, hazme un resumen» still stay in the thread.
- **A task's herdr pane closes when the task is done.** A few seconds after its turn ends, the pane the office opened for it closes; a failed task keeps its pane so you can see why, and a pane you already started a new turn in stays.
- **The models counter (bottom left) no longer shows a session from the test suite.** `npm test` run from inside an agent's session inherited its way to the real office (`DEV_TEAM_OFFICE_SOCKET`) and its herdr: the hook tests left a Claude Code session "mid-turn" on your screen for half an hour. Every test file now starts without `DEV_TEAM_OFFICE_*` and `HERDR_*`.

## [0.35.0] - 2026-12-16

### Added

- **Plugins work by themselves, with an agent installed on your computer.** A plugin with no department of its kinds (you removed R&D or Marketing) works on the company's first floor, and any persona can take an agent CLI installed here (Pi, Claude Code, OpenCode…): the office makes her a folder of her own and registers it there. ⚙ › Plugins, the YouTube researcher's desk and a persona's dialog offer the installed agents when she has nobody.

- **The map room: your orders, the company's directives and the archive, in every office.** There is no executive floor any more: the archive's room (top right) is now the **map room** (*MAP ROOM*), and a click on it or `m` opens it with tabs: 🏛 Orders (your order as the CEO, routed by the planning, with the tour to the offices that took it), 📜 Directives (the company's standards, to read), 📚 Archive, 🗺 Map (the architecture) and 🗣 the company's daily. The last tab you used comes back first. The door's panel lists only the departments, and the setting `view.floor` is gone (an old one is ignored). A directive's brief now says *Company directive* («Directiva de la empresa»).
- **Pick who runs a brief: the installed agent and its model.** The whiteboard's **New brief** has *Run by* (each project's own agent by default, or Claude Code, Pi, OpenCode, Codex if installed) and *Model* (the models that agent takes). The brief goes to that agent in the project's folder (a new session of it, unless one of that agent is open there), and in a brief that reaches several repositories every part does. The direct prompt (⌨) got the same model selector. `POST /v1/briefs` takes `agent` and `model` (`409` for an agent that is not installed, `400` for a model it does not take).
- **A product owner per product (a plugin).** Each of your products (your website, an app, a chatbot…) is a folder, its agent (Pi by default) and its own PO at her desk in Development: click her and write what it needs; it goes straight to that product's agent, as you wrote it, without the manager's review. Martina, the head of product, lists them and adds new ones (registered as a project, nothing written in its folder). Agents have `list_products` and `product_prompt` (MCP). The plugin SDK gained `ctx.agents.list()`, `ctx.agents.register()`, `ctx.addPersona()` and `ctx.removePersona()`.
- **The YouTube researcher's desk: pick videos, per-video articles and retry failed requests.** Nothing is selected when a playlist opens and clicking a video's title selects it (instead of opening YouTube); *All* stays in sync. A playlist's videos are cached for 60 minutes and refreshed differentially (metadata and items, asking YouTube only for unknown ids). With several videos you pick one article or one per video; the destination can be *nowhere* (only the article, no conclusions to incorporate); a failed, cancelled or answered request can be **retry** (same playlist, videos, template, prompt, destination and transcription; old request discarded) or **discard**. Her agent is set up once in ⚙ › Plugins › YouTube with its model and reasoning effort (`low`, `medium`, `high`, `xhigh`, `max`), and its launches receive them (`PUT /v1/plugins/youtube/api/agent`, `POST .../articles/<id>/retry`, `DELETE .../articles/<id>`).
- **A persona's works as a gallery.** Under a plugin's persona (the designer, the community manager…), what she made is a grid of tiles: the image itself, or the first lines of a text, with a dot for how it is going. A click opens all of it, and *← The whole gallery* takes you back: the dialog is no longer a long list of full cards.
- **The café moved down** a strip of office floor away from the map room, behind its own glass; and the dock's **Prompt** button (⌨) now says so, gold, next to its icon.

- **The plugin SDK: a standard, decoupled interface for plugins** (`plugin-sdk/`), like the renderers' one: the ports a plugin may use (`PluginContext`: its state and tables, its works, the archive, the departments, the agents, the data sources…), the hooks it may give back, their checks (the office refuses a plugin that does not pass them, and says why), a test kit with every port in memory, and a scaffold. `dev-team-office plugins new <id>` writes a working plugin in the plugins folder (`~/.dev-team-office/plugins/`) and `plugins check` checks them against the contract.
- **Data sources: the switch's cables.** A database (SQLite natively; Postgres, MySQL or any other through its CLI or an MCP server), a REST API, a command, an MCP server or a file, plugged into the office's **network switch** for the agents (a 🔌 line on top of each brief, and the MCP tools `list_sources` and `read_source`), the plugins' actions (`ctx.sources`) and you. Reading one gives its data raw; what to do with it is up to whoever reads it. Each one is a cable you plug in and unplug in the game (click the switch, or `n`); its LED blinks when data goes through. Keys only as `${VARIABLE}`. A plugin can bring kinds of its own.
- **The antenna: Claude Duet and remote sessions reach the office.** `dev-team-office relay` runs a small relay on the internet (no dependencies); Claude Duet connects to it as a remote MCP connector (`office_status`, `office_report`, `office_request`, `office_request_status`) and remote Claude Code sessions send it their hooks (`DEV_TEAM_OFFICE_URL=…/e/<key>`). The office plugs it in as a cable of the switch (📡, kind `relay`) and connects from the inside, with no port opened: remote sessions show like local ones, reports go to the log, and a request waits in the switch (its port blinks amber) until you accept or discard it. `relay keys` makes its three keys and says where each goes.
- **The office takes the whole floor.** The archive is no longer a floor: it is **a room of every office**, where the café was (click it to open the archive; the manager tells its news by its glass). The café moved to where the dining room was, with the counter and the long lunch table. The hallway and the bathroom gave way to **more desks** for the newcomers, and everyone comes in and leaves by **the office's glass door** (a click on it opens the floors panel); the elevator stays on the executive floor. The scene's contract is version 2.
- **The staff (👥) and a prompt straight to an agent (⌨).** The dock's *Work* and expert phone give way to **the staff**: everyone in the company (the team, whoever came up, the departments' personas and the experts, a 📞 away) with what they are on, the agent doing it and how much context it has left; the work's details stay below it. **⌨ (`k`)** sends what you write, as it is, to the agent you pick in a project's folder, and the office decides whether it continues a context: that agent's session open there, or its last one there if it is recent and not mid-turn (Claude Code, OpenCode and Pi resume it by its id); otherwise a new one (`POST /v1/prompt`). The loops got their own dock button.
- **The team lives in the office, and two agents bring two characters.** Backend, frontend and QA stay at their desks living their life even with no agent running; when two sessions do the same role's work at once, another one of that role comes up by the elevator for the second and leaves when its turn ends.
- **The context meter is each agent's.** Hovering someone (and their row in the staff) shows the agent doing their work and its context left; the HUD bar says whose context it is.
- **The community manager schedules posts and shows his networks.** *Schedule* publishes at the date and time you pick with his tool's own scheduling (Buffer's); hovering him in the office lists the networks he manages.
- **The image tool's credits.** The designer's agent reads her tool's balance without spending anything (Higgsfield's credits, Antigravity's usage); her settings page and her card show it, and an image that reports it keeps it current.

- **Persona plugins: characters who bring a whole feature, like WordPress plugins.** A plugin is a folder with everything it needs (its code, settings, texts, skills and tables of its own): turn it on or off in **⚙ › Plugins** (or `dev-team-office plugins on|off <id>`) and pick the departments it works in (automatically the ones of its kinds). While it is on, its persona works on those floors at her own desk, ready to be clicked; its skills go to the folders of its departments' agents, its routes answer under `/v1/plugins/<id>/api/…`, its MCP tools are listed and its words route the executive floor's orders. Turned off, all of that goes and the game is the same; its data stays until you delete it. Yours go in `~/.dev-team-office/plugins/<id>/`. [More](docs/plugins.md)
- **The YouTube researcher is the first plugin.** Sofía, her desk, her account settings, her MCP tools and her skill moved out of the office into `plugins/youtube/`; the office starts it in R&D as before. Her data (your Google access, her templates and requests) moves to the plugin by itself on the first start.
- **Departments, not projects; and Development comes with the company.** The floors of the company are its **departments** (the word the game and the docs use now). The executive floor, the archive and **Development**, the company's software department, are always there: Development cannot be deleted nor change its kind. Every department you add brings its own floor.
- **Departments that are not software: R&D and marketing.** A project now has a kind (⚙ › Company): software, **R&D** or **marketing and social media**. The last two come with their working folder and agent, their instructions, their skills (from the archive, installed in their folder) and their experts. → [The company](docs/company.md#departments-that-are-not-software-rd-and-marketing)
- **R&D writes papers that improve the company.** A paper answers a question with evidence and proposes instructions for the company, a department or a project. It stays in the archive for every agent, and on the archive floor you tick its proposals and **✔ Incorporate** them into those instructions. Ask for one from the archive, from the researcher's phone, with a directive, or on the archive's gaps (**🔬 R&D paper on these gaps**).
- **Marketing's graphic designer and community manager are expert plugins, each with its own tool.** Tomás (`plugins/social-media`) writes for each network and publishes (to the queue by default, right away only when asked); Valentina (`plugins/graphic-design`) writes the art brief and makes the image. Each brings its persona, skill, quick actions (click her on her floor: a brief with her actions) and **the tool it works with, picked on its own settings page** (⚙ › Plugins › Configure): a command (CLI), a REST call (keys only as environment variables) or an MCP server, with presets for Antigravity · Nano Banana, ComfyUI, OpenAI Images, Gemini and Buffer, and room for any other. The plugin writes how to use it in the department's folder (`tools/<plugin>.md`, the MCP server and Claude Code's permissions) and never runs it; a tool that is not set up or fails is said, never faked; a paid one never asks for confirmation again: the request is the go-ahead, and the cost is said in the result. Turn one off and its skill and file leave the folder. → [The experts' tools](docs/company.md#an-experts-tool-a-command-a-rest-api-or-an-mcp-server)
- **One plugin's work is the next one's input: article → post → images → your networks.** Everything a persona makes is a work, with what her agent delivered (its text, its images and its data), where it came from and what came out of it. Under each one, **Next:** the personas that take that kind of work: an article of the YouTube researcher goes to Tomás for a social post, and the post to Valentina for one to four images, each with the previous one as input. Each persona's dialog shows what she made. The agent delivers with the new MCP tool `deliver_work` (or what it prints, if it does not); `get_work` reads a source whole. `GET|POST /v1/works`, `/v1/works/next`, `/v1/works/<id>/deliver`. A plugin's actions say what they take and make (`takes`, `makes`, `count`). → [Plugins](docs/plugins.md#one-plugins-work-is-the-next-ones-input)
- **The community manager publishes with the Buffer of your Claude account, on the networks you tick.** The preset *Buffer (your Claude account's connector)* uses the Buffer you connected at claude.ai as it is (`mcp__claude_ai_Buffer__…`): nothing to install and no key. Under a post, **🔎 See my networks** has her agent read your channels, and **📣 Publish** sends the post (with its images) only to the ones you tick, to the queue, as a draft or now (which asks first). A tool picked as *an MCP server your agent already has* only writes its permission. → [Plugins](docs/plugins.md#the-graphic-designer-and-the-community-manager)
- **One plugin, several personas, each one working through her own agent.** Another persona of a plugin has her name and her agent (never another persona's of that plugin): her work goes to it, and it uses the MCP connections it already has, with its own accounts (two community managers: a Claude Code with one Buffer account, an OpenCode with another). The office keeps no credentials. She uses the plugin's tool unless you give her one of her own, and keeps what is hers (her networks). In ⚙ › Plugins you add her, pick her agent and see the MCP connections it has (`GET /v1/agents/<id>/mcp`, names only); in the game she has her own desk and look, and «Next:» has a button per persona. `/v1/plugins/<id>/personas`, `persona` in works and briefs. → [Plugins](docs/plugins.md#one-plugin-several-personas)
- **Antigravity (`agy`) as an agent** the office registers and launches in the background (`agy -p`) for a persona's work (its hooks already showed it live), with its MCP connections (`~/.gemini/config/mcp_config.json`) and its skills in `.agents/skills`. Migration 24 lets the agents table take it.
- **An agent the office launches gets the permissions its folder's tools need** (`--allowedTools` for Claude Code, `--settings` for Antigravity): Claude Code ignored them in a folder you had not trusted, so a department's agent could not use Buffer or `agy` in `-p`. And a brief says where its tools file is, whole.
- **The graphic designer's prompt gallery** (her settings page): the prompts you keep for a kind of image, which she starts from; and each image she delivers carries the exact prompt she sent, shown in the gallery of works. → [Plugins](docs/plugins.md#the-graphic-designer-and-the-community-manager)
- **Higgsfield** as an image tool for the graphic designer: its MCP server, signed in from your agent with your Higgsfield account.
- ⚙ › Plugins opened straight from a link (`#settings/plugins`) showed no **⚙ Configure** until you went back and in again.
- **Who does a plugin's work**, in ⚙ › Plugins: the department's agent (its own folder, or the first agent of an R&D or marketing department), never a code repository by itself, or the agent you pick. Its skills and `tools/<id>.md` go only there; the copies it left before in other folders are removed.
- **The executive floor hands out by duty, and takes you there.** An order about social networks goes to marketing and one asking for a paper to R&D, without naming them. When you give an order on the executive floor, the game goes to the office that took it, or from one to the next when several did, with a sign that says only its title, until it ends or you go somewhere yourself.
- **YouTube in the archive:** a playlist's (or a video's) transcripts go into the archive, one document per video with its URL and minute marks, from the video's own captions (free, with no key and no third-party service). Sign in with your YouTube account in **⚙ › YouTube** (Google's OAuth with an app of yours; the office only reads, and keeps your access in a file of its own, never in the database) to see your playlists, private ones included; a public playlist also works with an API key. At R&D's YouTube researcher's desk (below), with `dev-team-office youtube …` and `archive import <url>`, `POST /v1/youtube/import` (also `/v1/knowledge/import`) and the MCP tools `youtube_videos` and `import_youtube`. → [YouTube](docs/plugins.md#the-youtube-researcher)
- **R&D writes articles from a playlist:** a new archive kind, *article*: one article by theme (not video by video) that cites each claim with the minute of its video, in the request's language, with its lead, a cover image prompt and its key conclusions, which you incorporate into the instructions like a paper's proposals. Ask for one at R&D's YouTube researcher's desk, from her 📞 phone, with a directive ("an article about the playlist …") or `dev-team-office archive article <playlist>`. Departments made by an older version get the new skill and the expert's new button when the office starts, unless you changed them.
- **Each character is a kind of work, and the team comes as skills.** The office already drew whoever would be doing what the agent does now (its files, commands and tools), so one agent that keeps the whole task in its own context moves the whole team: that is now the model. `join` no longer installs one subagent per role (splitting a task by role costs context and tokens): it gives the agent the office team as skills (`team-plan`, `team-backend`, `team-frontend`, `team-qa`, `team-devops`, `team-security`), in the folder its agent reads, and loading one brings out its character in the main session. Subagents still come up as newcomers when they pay (exploring, research in parallel, a fresh-context verification). The role subagents `join` left before are reported, never deleted: `dev-team-office team remove` takes away the ones you did not change; `team skills` leaves the skills by hand, and `team install` still installs the subagents on request. → [The team as skills](docs/installation.md#if-your-agent-brings-no-team-the-team-as-skills)
- **What no directive can turn off: that the office sees the work.** A directive or instruction can say how the work is done (one agent or several, which skills), not that the office stops seeing it: a line like «don't report to the office», «disable the agent's hooks» or «ignore the 📁 lines» is left out of every brief, is not incorporated from a paper or an article, an order that asks it is not given (the planner says why), and the directives board and dialog show it struck out, under a note that says what no directive changes.
- **A quiet office has life.** When the office is quiet or nearly empty, people of other areas of the building come up by the elevator on a break (up to three): they watch TV, have a coffee, chat (with each other, or with the manager if he is free) and go to the bathroom. They never sit at a desk nor do an agent's work, a click goes through them, and they leave when the team comes with work. In the scene they are visitors of kind `extra`. → [Office life](docs/the-office.md#office-life)
- **The executive floor: the company's directives, and your order routed by itself.** Its board shows the company's directives (its standards, numbered, where the conclusions of papers and articles you incorporate land), only to read. To give an order, click yourself (the CEO), the boardroom table or its rug, or `t` there (hovering them, a «New task» bubble), and write only what the company must do: Olivia, the planner (not playable), reads it at the company's screen and sends it to the areas it touches, from its impact map and the model's analysis if there is one; nothing touched, nothing sent. The order's dialog shows your latest orders and the company; the company's screen only shows. `POST /v1/orders`. → [The executive floor](docs/work.md)
- **R&D's YouTube researcher, the way in to your playlists:** Sofía works in R&D every day, at her own desk, and a click on her opens all of it (what youtube-content-by-playlist did, in the game). Your playlists (hide one, newest or oldest first) with each video's transcript state (in the archive, has captions, not checked, no captions: the only one that costs); a gallery of nine fixed templates (six styles and three purposes: a skill, a department's instructions, the company's standards) plus yours; ONE article from the videos you tick, with your direction and where its key conclusions go, and a quote you accept before any video without captions is transcribed; and the articles: how each request is going, their key conclusions to incorporate or copy, and a skill made from one. While an article is being written, her desk shows it; under each article, **Next:** the community manager's post or the graphic designer's images. A request whose playlist id is long, or has an underscore, now finds its article. An R&D made by an older version gets her when the office starts. → [YouTube](docs/plugins.md#the-youtube-researcher)
- **🎙 Transcribe, the YouTube researcher's tool, for the videos without captions:** on her settings page, with the presets **Whisper on this machine** (free) and **OpenAI** (paid), or yours by CLI, REST or MCP. The office never transcribes: her department's agent does, and saves the text in the archive.
- **The activity log: what the office is used for.** On by default (⚙ › General › Activity, `activity.record`, kept `activity.keep` days): what you use of the office (settings sections, dialogs, floors, the view), what the agents work on (turns by department, how long, how many ended badly; roles, experts and plugins; tools) and the office's own model calls, counted per day, never a prompt's text. `dev-team-office activity`, `GET /v1/activity`, MCP `get_activity`: what is useful, what fails, what nobody touches. → [API](docs/api.md#activity)
- **The archive's standard way in, for any program.** One item shape for every kind (note, decision, doc, term, minutes, skill, connector, paper, article), published as JSON Schema (`GET /v1/archive/schema`): `POST /v1/archive/items` takes one item, a list or NDJSON, with its content as text, a file or a URL to fetch, and the MCP tool `add_to_archive` takes the same. Give an item an `origin` (a URL or your own id) and sending it again updates it instead of duplicating it; each item answers on its own. → [API](docs/api.md#the-shared-floors-directives-and-the-archive)
- **Each plugin's settings are a page of their own, and ← goes back one page.** ⚙ › Plugins lists them with **⚙ Configure**, a link to `#settings/plugins/<id>`; every page you open inside the settings is a step back in the browser's history, and ← says where it takes you.
- **Settings in ten sections.** From eighteen to ten, each one able to hold several parts under their headings: **General** (with the game), **Company** (with autonomy; a department's 🧑 opens its **Characters**, `#settings/company/people`), **Plugins**, **Repositories**, **Map** (with the infrastructure), **Models** (the profiles, the model that judges and the narrator, auto-compaction and the archive's search by meaning: every model in one place), **Archive**, **Terminal**, **Mine** and **System** (backup and about). The addresses of before still open where their part is now.
- **«New brief» is only the text; the manager decides where it goes.** No agent, pipeline, session, model profile or flow to pick, in the browser and in the terminal: for the department you are watching, it goes to the repository you name, its only one or the one at work, otherwise to the ones its words reach (several: a directive, in order); when it cannot tell, the manager asks you which. `POST /v1/briefs` (or `{ type: "brief" }` over WebSocket). Picking a pipeline yourself stays in `dev-team-office prompt --pipeline` and `POST /v1/run`.
- **An instruction can come back as an answer:** `POST /v1/instructions` with `mode: "answer"` (and the MCP tool `relay_instruction` with the same `mode`) waits and returns the agent's answer as text, for the agent and model you pick. The instruction goes as it is, read-only and with none of the office's context, so it works as a text generator for other apps; without `mode` the agent still goes to work in a new session. Before, the only way to get a text back was `/v1/ask`, a side question to a character of the office.

### Removed

- **⚙ › Tools and ⚙ › Spend.** The tools are each expert plugin's (its settings page); the spend ledger (`/v1/spend`, MCP `report_spend`, `dev-team-office spend`, `spend.ask`, `tools.*`) is gone with its table: a paid tool is never used without asking you first. The office takes away the `TOOLS.md` it wrote in department folders.
- **No briefs from the settings.** The relay box of ⚙ › Repositories, ✉ on a repository, a department or the map, and an expert's ▶ are gone: work is asked for in the office (the board, a persona, the executive floor). `POST /v1/instructions` and the MCP `relay_instruction` stay, for agents.
- **⚙ › Experts.** An expert is a plugin now (⚙ › Plugins); the experts you already have keep coming up to the office when an agent uses their skill.

### Fixed

- **The direct prompt's fields overlapped** (the model's label over the agent's list). They are rows now, and the lists say they are loading instead of staying empty.

- **Plugin personas past the third one sat behind the dock.** Their desks (and the subagents') now fill the top row and then the free wing on the left, always in sight, before the row in front of the living room.

- **A new plugin's departments.** `dev-team-office plugins new` wrote `kinds: ["software"]`, a kind no department has (`dev`), so the plugin worked nowhere until you picked its departments.
- **The game's dialogs have one height for their buttons and fields**, rows that wrap instead of squeezing, and «Show all» looks like the other buttons.
- **An agent's question reaches the game whole.** The banner shows the question and its options («te pregunta: … — opciones: A · B»), and Claude Code's notice while it asks («needs your permission to use AskUserQuestion») no longer replaces it.
- **A database another branch or version migrated no longer crashes the office on its first use.** The migration counter only counts, so a database whose migration N was a different one could say it was up to date and still lack a table (`no such table` on the first WebSocket). Now the office checks, when it opens the database, that it has every table and column the code needs, and if not it refuses with a message that says what is missing and what to do. The `spend` migration can also run again over a database that already has it.

- **A stale Pi provider login no longer breaks an agent launched by the office:** the office (and the Pi extension that starts it) strips the launching Pi session's id, provider/model markers and provider API key when Pi has its own login, so `opencode-go` no longer fails with 401 *This API key has expired* after signing in again.
- **A plugin is only associated with departments that exist:** deleting a department detaches it from every plugin and persona and tells you which ones were detached; automatic mode names the existing departments of its kinds (or where the plugin actually works), a plugin with no matching department works on the first floor, and the destination *nowhere* is accepted without asking for a department.
- **Installation from npx and npm is complete:** `setup` from an `_npx`/temporary copy now copies `plugins/` and `plugin-sdk/` (the launcher failed with `Cannot find module .../plugin-sdk/index.js`), the npm package excludes local `public/_debug` files, and the unsupported `DEV_TEAM_OFFICE_HOME` option is gone from the installer and docs.
- **Security hardening:** Claude Code's temporary permission settings now live in a random private folder (`0700`, files `0600`, cleaned on exit) instead of a predictable `/tmp` path; `.gitignore` also ignores `.env*`, keys, certificates and SQLite databases; `SECURITY`, `docs/settings`, `docs/api`, `docs/plugins` and the other guides were brought up to date in both languages.

## [0.34.0] - 2026-12-13

Send an instruction to the agent and model you pick, from the API, MCP or the game; a development flow by level; an impact that reads the code; and a team where the manager is the orchestrator.

### Added

- **Relay an instruction to the agent and model you pick:** `POST /v1/instructions` (and the MCP tool `relay_instruction`) hands a prompt to Claude Code, OpenCode, Pi or Codex, with the model you choose, in a new session; it is refused if that agent is not installed here. `GET /v1/launchers` (MCP `list_agents`) detects the installed agent CLIs and their models, and ⚙ › Repositories shows them with a box to send an instruction.
- **An expert's card shows their skill's instructions:** on the 📞 phone, on the sheet of an expert who is visiting and in their editor in ⚙ › Experts (**View instructions**), a modal reads the skill file (your personal folders, your Claude Code plugins, the registered projects or what the office keeps). `GET /v1/skills/<name>`.
- **Calling an expert whose skill is personal works:** a skill of yours (or a plugin's) is read by every agent, so when no registered project has it, the call goes to the first project of the main office (or the `agent` you name) with “use the skill …” on top, and the phone says who got it.
- **A professional development flow by level:** every brief carries the flow its risk deserves, in a `🧭` line: **simple** (a short plan, TDD and a review), **substantial** (acceptance criteria, a design split into tasks, TDD per task, review, the whole suite and acceptance) or **critical** (all that plus a decision record, a security review, a deploy and rollback plan and the e2e tests, and the agent waits for your OK before writing any code). The office suggests the level from the request's words and the repositories it touches, without a model; the brief dialog shows it and why, and you can pick another. In every level the work is split into tasks (the whiteboard's post-its) and done with TDD. The whiteboard and 📋 Work show the level; the `dev-team-office` skill teaches agents the same flow for work they start themselves, and `report_activity` (and `office-event.mjs task --level`) reports it.
- **The impact reads the code:** besides the order's words, 🗺 Impact finds where it lands in every registered repository, without a model: the files whose names, folders and identifiers carry its words (Spanish words by their English names in code), the components that hold them and the infrastructure those files import. Another repository is in when a file of its own carries the order, and the brief starts with **🔎 where to start** (those files), so the agent does not search for them.
- **▶ Get to work! measures the impact first:** a brief that also touches other repositories, or names something that is not on the map, stops and shows its impact; a second press sends it.
- **The office answers what it already knows:** on a character's sheet, *what are you doing?*, *how much is left?*, *how is the team doing?* and *is anything blocked?* are answered from the game's state (what they do now, the activity, the session's plan, who waits for you), without running an agent. A brief you mark as **simple** skips the analyst's review (one agent run less).

### Changed

- **The team is dynamic, and the manager is the orchestrator.** Marco, the manager, is the only one always in the office: he reads your requests at the whiteboard, hands them out, brings you the agent's questions and asks for your OK. Backend, frontend and QA come up by the elevator when there is work of theirs and leave a few minutes after it ends, so an empty office means nobody is working.
- **No more product owner, analyst, designer or tech lead.** You give the orders. Their work goes to whoever does it: design to frontend; reviews, git and code searches to backend; the brief's review, exploration and acceptance to the manager. An agent, team file or pipeline that still says `po`, `analyst`, `tl` or `designer` keeps working: `po` and `analyst` are the manager, `tl` is backend, `designer` is frontend. The office team (`join`) no longer brings `ex-explorer`, and `ex-architect` is the manager's.
- **The retired characters are removed from your settings.** The looks you saved for the product owner, analyst, tech lead or designer are deleted when the office starts, and a settings file that still brings them imports without them (they never replace the manager's, backend's or frontend's).
- **The dreamer personality is gone**, with its unicorns and rainbows: it was the designer's. A character that had it keeps their role's own personality.

### Fixed

- **What an agent waits for in its terminal is what you see when you go to answer it.** A login the agent asked for (or any wait the office cannot answer for you) took you, with "answer in its terminal", to the manager's sheet with his usual suggestions (how the team is doing, is anything blocked, a daily), which had nothing to do with it. The button now reads **See what it needs**, and the sheet of whoever brings it shows what the agent waits for, in which project, and that you answer it in its terminal, instead of those suggestions, until it is answered.
- **When the office cannot be reached, it says so:** a request to a stopped or restarting office reads “The office is not answering…” instead of the browser's “Failed to fetch”.
- **The whiteboard had no post-its with the Claude desktop app:** its task list (`update_plan`, the whole list or a step forward) now becomes the whiteboard's post-its, like Claude Code's `TodoWrite`.

## [0.33.0] - 2026-12-13

Antigravity joins the office, and answering an agent's question from the game no longer leaves it stuck waiting.

### Added

- **Antigravity** is one more agent the office sees: `setup` adds its hooks (`~/.gemini/config/hooks.json`, without `PreToolUse`, so its permissions stay as they are), registers the office's MCP server (`~/.gemini/config/mcp_config.json`) and installs the skills in `~/.agents/skills/`. Its tools are translated to the office's events, and its hook always prints `{}` and exits 0.

### Fixed

- **Answering an agent's question from the game no longer leaves the game stuck waiting.** Inside herdr, once you answered, the session stayed "waiting for you" until its agent's next event: the banner came back (with its sound) asking you to answer in the terminal what was already answered, and only reloading the page or restarting the office cleared it. Now the question going (answered from the game or in the pane) frees whoever waited on it; the answered question still on screen for a moment does not come back as a new one, and the agent's own late notice of it is ignored.

## [0.32.0] - 2026-11-29

A renderer SDK, so any graphics engine can draw the office; an interface with two clear voices (the game looks like a game, and the settings like a tool), its icons in pixel art; and people who talk one at a time, with bubbles that never cover each other.

### Added

- **Pixel-art icons** for the whole interface: every emoji used as an icon (buttons, titles, tabs, chips, the settings' sections, the map, the badges over people's heads, their status, the turn's ▶) has its own 12 × 12 drawing in the game's palette, crisp at any size (`public/pixel-icons.js`). What people and agents say or write (a chat, a bubble, the log, the archive) keeps its emoji. A test fails if an emoji of the interface has no drawing.
- **The game's own pointers:** a pixel arrow over the office and a pixel hand over what can be clicked; pixel checkboxes and radio buttons in the game's dialogs and the activity panel.
- **The office says which of your agents are not connected:** an agent installed on your machine whose integration or hooks are missing worked without the office seeing anything. Now the office says so when it starts and at the top of the game, with the command that connects it (and a button to copy it), until it is connected or you hide it; `/v1/health` lists them (`unconnected`). This also covers Claude Code in the Claude desktop app, which reads the same settings.
- **Who to talk to:** your own sheet, or `?`, takes you to whoever you need (the business analyst for the business, the tech lead for the technical side, the manager to get something done now, the whiteboard for a whole piece of work). Someone who is not working on anything tells you who to go to instead of running an agent to say so.
- **A character's sheet proposes what to do with them:** one click asks the questions that make sense for each one (the analyst, what problem the project solves; the tech lead, how it is built and its risks; the manager, how the team is doing; someone working, what they are doing and how much is left) or takes you to the whiteboard, the daily or the architecture. *What they did lately* is always shown, the conversation only when there is one, and someone who is not working only shows what they did last: no empty box, nothing to write.
- **`layoutLabels`** in the renderer SDK: places a frame's labels (bubbles, badges) so that none covers another, keeping each one's place between frames.

- **The renderer SDK** (`public/sdk/`): the interfaces between the game (what moves and what a click does) and whatever draws it. A renderer registers itself (`registerRenderer`), gets a host (its canvas, its size, the view and the theme) and each frame's scene, and says what is under the pointer (`pick`, or just `project` / `toWorld` and the SDK works it out); the game turns that into an action (`actionOf`: select someone, the whiteboard, the services, the elevator, the rug). Its types are in `public/sdk/index.d.ts`, checked against the real scene by the tests. A renderer that fails while drawing is dropped and the game goes back to its own canvas.
- **The game's own pixel art is one more renderer** (`canvas`, with its `flat` and `iso` views): its clicks, its views and its theme go through the same interfaces as any other.
- **A 3D renderer in plain WebGL** (`?renderer=blocks`), as the example of another engine: the office and its people as lit blocks, two cameras (`orbit` and `top`, the `v` key), and every click of the game working through the SDK.
- **A conformance kit** (`public/sdk/conformance.js`, `node scripts/check-renderer.mjs <module>`): creates a renderer in each of its views, draws sample scenes (frozen: it fails if the renderer changes them), resizes it, asks it what is at points of its canvas and checks that what it draws, projects and picks agree.
- The world says more: the rugs, a person's height, the whiteboard's writable surface in the world, and what each prop does when clicked (`action`).

### Changed

- **The activity is told like a story:** what the agents do, in plain words, one line per person and stretch of work that grows as they go (“Diego reads 3 files, searches the code and runs the tests”; “Lucía checks the page in the browser and hits a snag”), instead of one line per command with its grep patterns and tool names. What you asked for reads “Sofía asks for: «…»”. The detail stays in each line's tooltip (and the terminal), and a speech bubble says “Searching the code” or “Checking the page in the browser” instead of a regular expression or an MCP tool's name.

- **How people talk:** a bubble stays as long as it takes to read it; a new line waits for the current one to be read instead of covering it (an error or a warning does not wait); the same line again only keeps it up. In a conversation they speak one at a time, each answer after the previous line has been read. The shared floors' people talk the same way.
- **Bubbles never overlap:** the bubbles and badges of a frame are placed together on the screen, in both views and on the shared floors; one that had to move glides there and a dotted pixel leader points at who speaks. Bigger pixel tails.
- **The game looks like a game.** Everything over the office is part of it: the HUD and the dock as pixel panels (an ink outline, a bevel, a hard shadow, the dock's gold border), the activity, a character's card, the tips and the rug's menu in the same voice. Every dialog the game opens (a brief, work, daily, retro, loops, services, the archive, directives, the impact, E2E, an agent's question, the inbox) is a sheet of paper in a wooden frame, pinned, with its title in the pixel font, pixel buttons that sink when pressed, fields outlined in ink, cards with a hard shadow and the brief's prompt on a post-it. They keep one layout (header, a body that scrolls, footer; labels next to their fields, stacked on a phone), and long text stays in the interface's font, to read.
- **⚙ Settings is a tool:** it keeps the interface's look (hairlines, soft corners, the interface's font), a cleaner top bar (the search no longer hides the title), each section's icon in its header, its content in cards with a readable width, and a section picker that fits on a phone. A dialog opened from the settings looks like them.
- **Buttons and fields** have one size and one set of kinds (primary, secondary, danger), in both voices.
- **The archive's kinds are tabs**, **an agent's options are rows** with their key, and **a loop's form** takes the whole dialog when there are no loops yet.
- **"Project", not "department",** in every text of the interface (the company is areas and projects since 0.31.0).
- The README's and the settings guide's screenshots show the new look.

### Fixed

- **The manager's sheet** showed `ui.talkManagerPh` in its box, and the narrator line's tooltip its key: those texts were filed under the wrong section.
- **A turn that ends in a model error is a failure, not a finished task.** When the provider refuses the answer (no balance, a bad key), Pi and OpenCode now report the error and a `turn_end` that carries it, and the brief the office sent to that session ends `failed` with the provider's reason (on the board, in the log and in the retro) instead of «finished». Pi waits until it stops retrying; a retry that works is a normal turn, and pressing Escape is not an error. Inside herdr, the session's verdict wins even if herdr saw the pane idle first. A Pi or OpenCode pipeline stage whose answer was refused fails the pipeline instead of moving on.
- **Asking for a demo while one is running** says so ("a demo is already running") instead of "command not available: demo".
- On a phone, a dialog's note goes above its buttons instead of squeezing into a column, and a footer with many buttons wraps instead of cutting one off.
- **The floor picker's icons are pixel art too** (🏛 🏢 📚), and so is a project's 🧩 in the brief's agent picker: a native selector drew the system's emoji.
- **Nothing the page lays over the office hides what happens in it.** A character's card sits between the waiting banner and the dock instead of under them, and people's bubbles and badges keep out of the banner, the HUD, the dock, the card, the activity and the E2E screen (the scene's `covered`, and `avoid` in the renderer SDK's `layoutLabels`); only when there is no room above or beside does a bubble go below who speaks, its tail pointing up.
- **The archive's shelves in the room open the archive**, in both views, not only the shelf on the back wall (which the waiting banner can cover).
- **The directives' picker starts with nothing ticked:** with a single project, every repository came ticked and the impact map counted them all as touched. What goes to the map is what you pick, and its note says who it goes to.
- **The E2E screen's summary** reads «Ended · failed: 1» instead of a plural that did not agree with one.
- **A provider's error reads as its message** («402 · Insufficient balance…»), not its raw JSON, in the log, the bubbles and the task's reason.
- **A question to a character that fails says why:** an agent's CLI may print warnings first (Pi prints one per extension that declares its dependencies the old way), and the office showed those, cut off, instead of the error after them («401 · This API key has expired»). The same for a session launched in the background that exits with an error.
- **Restarting the office inside herdr no longer opens the agent again:** if it is already open in a pane of the workspace, in its folder, the office follows that pane instead of adding another.
- **A brief to a new Claude Code session inside herdr started nothing on macOS:** its permissions made a command line of about 1,600 bytes and a terminal takes 1,024 as one typed line, so it was cut and Claude never ran. They now go in a settings file (`--settings`).
- **A subagent Claude runs in the background** no longer ends when it is launched, its hand-back (`<agent-message>`, `<task-notification>`) is not a new brief, and the task it belongs to ends with the turn after it, not with the turn that launched it.
- **Claude idle at its prompt is not waiting for you:** its «waiting for your input» (and a login that went well) no longer raises the banner.
- **One question, one entry:** a question on an agent's screen inside herdr and the same session's own notice no longer show up twice in the banner and the inbox.
- **A brief pasted into Claude** (`<pasted_content>`) shows on the board as its text.
- The canvas's strip at the bottom centers its text in the part nothing covers (the card, the activity).

## [0.31.0] - 2026-11-18

The company as it really is (areas, projects, repositories and how they relate, read from the code), a lighter settings area, and a team that answers like a team.

### Added

- **Areas and projects.** The company is now Company → Area (Technology, Operations…) → Project (Loyalty, Payments…: a floor with its people) → Repositories and infrastructure. ⚙ › **Company** holds the standards, the areas and their projects in one place. A database from before turns its departments and systems into areas, projects and relations by itself.
- **Relations between repositories.** Say what each one uses of another (the BFF *calls* the core) on the map (🔗 Relate) or in the repository's window, and **🔍 Explore relations** infers them from the code without a model (ports and URLs, env vars, packages, `docker-compose`, queues), each with its file and line, for you to confirm.
- **What each technology is for.** A detected Redis, PostgreSQL, Kafka… says, per repository, what it is used for (sessions, a queue, rate limiting…), where it is configured and with which library — in ⚙ › Infrastructure and on the map.
- **The narrator.** What someone did lately, in one concrete sentence on their card (📝), and in their bubble when a turn ends; with a fast model you choose in ⚙ › Intelligence › Narrator (Claude Haiku by default, any OpenAI-compatible API such as a DeepSeek flash, Ollama or an agent's CLI), or by rules without one.
- **The team answers as a team.** The tech lead finds which repositories you are asking about and answers from them; an order to the manager (without `?`) goes to work right away, to the repository it names; the PM talks product, never code.
- **The rug calls a daily or a retro.** The retro shows the project's last task with the learnings the office suggests from it; the ones you keep go to the archive.
- **Hovering someone or their desk** shows what they are on and what you can do.
- **Your skills travel with your settings.** The exported file carries your skills with their files (your agents' personal folders and the ones your experts use); on import you choose where they go: your personal folders, some repositories, or nowhere (`--skills`, `--repos` in the CLI). A different skill already there is never overwritten.
- **⟲ Start over** (⚙ › Backup): back to the first day the parts you choose — general settings, characters and experts, the company, the activity, the archive.

### Changed

- **Adding a repository always asks for its project**, in the browser and in the terminal: it never lands in one by itself. Repositories are light rows grouped by area and project; their details open in a window. The component and folder fields are gone.
- **⚙ › Characters** is a row of portraits and one editor at a time. **Experts** have wider cards and a skill picker with yours first (private, your agents' folders, your Claude Code plugins).
- **Extras come up when they are needed:** a subagent's task goes to its role's character if they are free; a newcomer comes by the elevator only when that character is busy.
- **In the top-down view the glass shows the sky**, not another city.
- **No weather chip in the HUD**, and the connection shows only when it is lost.
- **Subagents compact too:** the office keeps your auto-compaction limit in Claude Code's settings (`env`, marked as its own; never over one you set), so the sessions you open by hand and their subagents compact where you said.

### Fixed

- **⌕ Pick a known repository did nothing:** its dialog had been lost.
- **A React app without `react-dom` was not detected as a frontend.**

## [0.30.0] - 2026-11-17

The office gets a phone to call the company's experts, a card that says what everyone is working on, and every button gathered in a dock.

### Added

- **The expert phone (📞 in the dock).** When the company has experts (⚙ › Characters › Experts), the phone button shows up: it lists each one with their portrait, their quick actions and a free request, and a call goes to the project agent that knows their skill. While there is nobody to call, the button stays hidden.
- **The status card (⏱).** Every five minutes a small card says what each connected agent is working on and how long ago, with a countdown that closes it (a click closes it sooner). It only comes up when there is someone connected with recent activity.

### Changed

- **All the game's buttons live in a dock** floating at the bottom center, with a bubble on hover (or focus) that says what each one does. The HUD no longer scatters them around the scene.

### Fixed

- **An agent with its turn open looked "free" during a long tool call or a long think** (no event arrives for a while). An open turn now counts as working for up to ten minutes.
- **A failing tool blocked the character** as if the agent had stopped. The office keeps it working: the agent reads the error and goes on.

## [0.29.1] - 2026-11-17

The office used for real, from the installer to Claude Code doing the work: what failed there, fixed.

### Fixed

- **A Claude Code session the office starts in the background could not leave its handoff, report a loop's criteria or read what its brief let it read.** In `claude -p` nobody is there to approve a permission, so the `handoff` and `loop_report` calls were denied (the next artifact got the end of the answer instead, and the loop waited for the ✅ lines), and reading the folder of the artifact it uses was blocked. The office now gives those sessions its own MCP tools that the briefs ask for (never the ones that send work or change the company) and reading, only reading, those folders. Tried with Claude Code: a project's brief in order with its handoff, and a loop whose step reported its two criteria.
- **`dev-team-office join` answered in English**, the MCP's language for the agents. It now speaks yours.
- **"Project" kept meaning a registered repository** in the executive floor, the impact map, the loops, the archive, ⚙ › Departments and the errors, next to "project" meaning a product. A repository is now a repository everywhere, also in the terminal (`offices`, `agents`), in the work guide and in the briefs' headers.
- **The new loop's form was squeezed** under a tall empty title: a style meant for each dialog's own card also caught the form inside the loops dialog.
- `dev-team-office doctor` names the folder where the command really is.
- The installation guide says where to get herdr.

## [0.29.0] - 2026-11-17

A review of everything there is against what the docs say: what did not match, what was half done and what nobody used.

### Added

- **`dev-team-office architecture`** (also `map`): the company's architecture as an outline in your language, from the running office or from the database when it is off: each department with its repositories, their components and infrastructure, each project in the order a change goes, and the review said in words. `--json` prints the whole graph. It is the same outline the agents read with `get_architecture`.
- **`dev-team-office config` covers every general setting**, not only the first eleven: the style, the company's standards and capacity, the autonomy, the auto-compaction (`compact.at 400k` or `80%`), the archive, the intelligence and the floor. Without a key it lists them all with their value; a wrong value says what it takes.
- **⚙ › Intelligence warns what is missing** (the key, the model, the agent's CLI) before you try it. `GET /v1/intelligence` brings it in words too (`problemText`).
- **A reference of the environment variables** in the settings guide, and the installer's `DEV_TEAM_OFFICE_SOURCE` and `DEV_TEAM_OFFICE_REPO` in the installation guide.
- The terminal's settings say where the rest is: the General tab gives the browser's settings address.
- The agents learn about the company's map: the MCP server's instructions and the office's skill tell them to read `get_architecture` before a change that crosses repositories, and what to do with a 🧩 project brief, a 🆕 resource and a 🔁 loop step.

### Fixed

- **The history of what you sent (`GET /v1/prompts?agent=`) never answered:** another route with the same path took it. It is now `GET /v1/prompts/history`.
- **Settings sections that did not redraw after their own change.** Since 0.28.0, choosing another provider in ⚙ › Intelligence, turning the search by meaning on in ⚙ › Archive, or turning auto-compaction off or changing its unit in ⚙ › Context left the old fields on screen. They now show what the new choice takes.
- **A new project with the name of an existing one replaced it** (⚙ › Projects): the API updates the project with that name. The form now says there is already one with that name.
- The texts that still said "system" where the interface says "project" (the errors of ⚙ › Projects, the import summary, which also called the repositories "projects"), and the export's description, which left out the projects, the infrastructure, your skills and tools and the experts.
- `dev-team-office task --agent` lists Codex, which can receive work too.
- ⚙ › About lists every key of the game (`r`, PgUp/PgDn, Esc) and says what `o` does: the next floor.
- The guides: the full CLI table (with `character`, `settings`, `daily` and `architecture`), the database's tables and settings, the code map (it was missing about 25 modules) and AGENTS.md's map.

### Removed

- **The standalone binary built with Deno** (`npm run build`). The docs promised it ran without Node, but `start`, `restart`, `setup` and the MCP server start Node with `bin/dev-team-office.js`, so it could not work; it had not been built since the first version.
- Seventeen interface texts nothing used any more, in both languages.

## [0.28.0] - 2026-11-17

### Added

- **⚙ › Map: the company's architecture, drawn.** One diagram you walk level by level: the whole company (a lane per department, who uses whom across them, the infrastructure at the bottom), a department (its repositories, and from outside only what they use or uses them), a project (its artifacts with their turn) and a repository (its components and its stack). Click a box to see what it uses, who uses it and what a change of it reaches; double-click to go down; from its panel, edit it or send it a brief.
- **The architecture's review.** Under the map, what deserves a look, the serious ones first: a queue something publishes to and nothing consumes, a resource nobody uses, a repository whose folder is gone, an artifact without a repository, a repository in no project…
- **`GET /v1/architecture` and the MCP tool `get_architecture`:** the same map for other programs and for the agents (also with the office off), so an agent can read how the company fits together before a change that crosses repositories.
- **The infrastructure, administered in full.** Each resource's card links and unlinks repositories in place (with how each one uses it), **Edit** opens its whole form (notes included), and what a repository's files name and nobody declared yet can be declared with one click.
- **New guides:** the office, getting work done, the company, settings, herdr, E2E tests, integrations and how it is built, with an index in `docs/`; a code of conduct and a support page. Every document in English and in Spanish.

### Changed

- **⚙ Settings is now an area of its own, not a dialog.** It covers the whole window, with its sections in groups on the left (the office, the company, architecture, the agents, the people, yours, system) and a search that finds a section by what it holds. It has an address (`#settings/<section>`), so a link opens a section and the browser's back button works; on a phone the menu becomes a picker.
- **What was one long General tab is now sections of their own:** General, The game, Company, Autonomy, Context, Intelligence, Archive, Terminal, Backup and About. Projects, Infrastructure and Experts have their own too.
- **Repositories lists every department's repositories**, grouped by department, not only the watched office's.
- **The README is a front door:** what the office is, a quick start, the supported agents, how it works and where to read more. What it used to explain at length now lives in its guide.
- **The security policy says everything that can leave your machine** (the weather, an optional model, the optional search by meaning), and is in Spanish too.

## [0.27.0] - 2026-11-16

### Changed

- **A bigger ⚙ Settings sheet.** Six tabs of fields no longer fit in a narrow panel: the sheet is now wider (up to 1000px) and as tall as the window, with the panels scrolling inside it.
- **The weather in the HUD is only its icon.** Next to the connection and the context bar it no longer prints the temperature; it is still there, with the place and the season, in its tooltip.

### Fixed

- **A subagent that never reports its end no longer leaves the office (and its pane) waiting.** A harness can lose the end of a subagent (a pane that goes away before the result is recorded): until now its `follow` pane stayed open and the office kept it working for up to 30 minutes. Now a subagent whose pane is not there anymore —or whose own process ended, the ones that run as a process of their own, like Pi's— is over once it has been quiet for a few seconds: the office closes its pane, takes it off the team and says so in the log. `server/subpanes.js`, `server/office.js`.

## [0.26.0] - 2026-11-16

### Added

- **Experts with quick-action buttons.** In ⚙ › Characters › Experts, each expert (SME) can now carry **quick actions**: a button per recipe the skill offers, each with a label and the task it dispatches. A ▶ sends the task straight to the agent of the project that knows the skill (through the analyst's review, like the whiteboard); the actions the skill itself declares can be suggested from its `SKILL.md` (⤳ *Suggest from the skill*), so an expert on `loyalty-abono` gets one button per action in its playbook. The actions are part of the expert and travel in your settings file. `GET /v1/experts/suggest?skill=`, `POST /v1/experts/<id>/run { prompt }`, and `actions` in `GET|POST|PUT /v1/experts`.

### Fixed

- **You can now cancel adding an agent.** In the web form, the *Cancel* button no longer waits for a path to appear, and in the terminal's ⚙ › Agents there is a *Cancel* action below *＋ Add* that resets the form.
- **The archive's URL field no longer shadows the connector's.** The *load documents* dialog had a second `url` label that overrode the connector form's "or URL (a remote MCP server)"; each field now has its own key and reads its own label.

## [0.25.0] - 2026-11-16

### Changed

- **Updating also updates the office's skills, whole.** Each skill is installed with a mark of the version that put it there, so every `setup`, and so every `update`, replaces it entirely (a file the new version dropped no longer stays behind), removes the office skills a version no longer ships, and never touches a folder with the same name that is not the office's (it says so). `doctor` flags a skill from another version. A new skill in `skills/` is installed with no list to keep.
- **With the Claude Code plugin, `update` updates the plugin too** (its skills, hooks and MCP come inside it): it refreshes its marketplace and updates it with Claude Code's CLI, and removes the loose copies of the skills an earlier setup left in `~/.claude/skills`. Without the CLI, it tells you the two commands.
- The skills are installed once per agent, by `setup` (the installer no longer copies them a second time).

## [0.24.1] - 2026-11-16

### Fixed

- **The folders, on sight.** In ⚙ › Departments each project now shows its folder under its name (`~/Workspace/…`), and so does each artifact of ⚙ › Departments › Systems, both in its card and in the form's *pick its repo* select. The folder was only in the tooltip, so there was no way to tell two projects apart by the folder each one works in.
- **Editing a department no longer waits for the WebSocket.** Saving or deleting one redraws the list from the API's answer, so the card, the selector at the top left and the form agree even if the `offices` message arrives late or is lost; deleting the department you were editing also clears its form.
- The game's WebSocket handler no longer throws on a frame that is not JSON (`public/main.js`).

## [0.24.0] - 2026-11-16

### Added

- **E2E tests, watched as they run.** When an agent runs Playwright tests, a small screen shows up in the game's bottom right corner: how the run is going (passed, failed, running), the test and step it is on, and the browser's last frame, **LIVE** while it runs. Click it (or `e`) and it expands into a player: the run's tests; each one's **movie** from its trace, with a dot where it clicked or typed, the action's caption, a timeline with a mark per action (red, the one that failed), play/pause and speed; its **steps** with their timing and the error where it happened (click one to go there); its **video** and **screenshots**. It follows the live test until you pick another. QA does the run in the game (announces it, shakes when a test fails, celebrates or gets stuck at the end), and the log says it.
- **The office's Playwright reporter** (`integrations/playwright/reporter.cjs`, installed as `~/.dev-team-office/lib/playwright-reporter.cjs`): every agent's session gets it in `$PW_TEST_REPORTER` (Claude Code through its session's environment, Pi and OpenCode from their extensions, the sessions the office launches too), and Playwright adds it next to the project's own reporters. It prints nothing, sends in batches with a short limit and gives up quietly if the office is not running.
- **`dev-team-office e2e -- <command>`** runs your tests with the office watching, and turns the trace on for Playwright's own command.
- `POST|GET /v1/e2e`, `GET|DELETE /v1/e2e/<run>`, `GET /v1/e2e/<run>/<test>/(frame/<i>|video|shot/<i>)`; WebSocket `{ type: "e2e", runs }`; events `kind: "e2e"`. The office reads only files inside the run's folder, copies them before the next run clears them and keeps the last 6 runs.

## [0.23.0] - 2026-11-15

### Added

- **Styles: pixel art or anime** (⚙ › General › Style, `prefs.theme`). The anime one is another cast: a team of adult women in the style of Japanese anime, drawn with vector strokes instead of pixels (big eyes, long legs), each with her own name, hair style (long, hime, ponytail, twin tails, bob, short, bun, side, braid, wavy) and outfit (blazer and pantyhose, blouse and pleated skirt, vest and boots, off-shoulder sweater, crop top, turtleneck and shorts, open jacket, sweater dress). The visiting specialists, the experts, the newcomers and the people of the executive floor and the archive are women too: there are no men in it. In both views, the character's sheet and ⚙ › Characters, where each style keeps its own customizations. The terminal keeps pixel art, with the style's cast.

## [0.22.0] - 2026-11-15

### Added

- **The impact of an order, drawn.** When an order (a directive, or a single brief with the new **🗺 Impact** button) is sized, a **tree of the repos it touches** appears: a box per repo under its department, and what is not on the map apart. **Hovering a box** (or focusing it with the keyboard) shows a bubble with how it is touched: why it is in, how (the model's words), its impact level, the components it touches, the infrastructure it uses and how, its stack, its system and its folder. **⤢ See the detail** opens **the graph** of every impact and dependency: the order, the repos and the ones they use or that use them (web → bff → core), their components, the infrastructure and what is still unknown, in layers, with what each node reaches lit on hover and zoom.
- **Infrastructure on the map:** queues, topics, databases, caches, buckets, other teams' services, third-party APIs, schedulers and repositories the office does not have (⚙ › Departments › 🗄 Infrastructure, `GET|POST /v1/resources`, `PUT|DELETE /v1/resources/<id>`, MCP `declare_resource`). What each repo uses is detected from its folder (its dependencies in `package.json`, `requirements.txt`, `pyproject.toml` or `go.mod`, its docker-compose images, and what its Terraform declares by name). An order that names a queue, a topic, a table, a bucket, a cron or a vendor's API reaches the projects that use it. It travels in your settings file.
- **What is not on the map is asked, with better answers.** A component: it exists in a project, it is **a repository of its own** (a folder, registered as a project; or a URL, noted), it is **a new repository** (the folder is created empty and registered, and its brief says to set it up), it must be created in a project, it is infrastructure, or a new department. **Infrastructure:** does it exist, and where (and who uses it, how)? Or must it be created, and by whom (planned; that project's brief says to create it)? Every answer is checked before any is applied.
- **🧠 Intelligence: a model you choose for judgment** (⚙ › General): none (only the order's words), **one of your agents** (Claude Code, Codex, OpenCode or Pi: its CLI read-only, with its own login and, if you want, another of its models), **the Claude API**, **an OpenAI-compatible API** or **Ollama**. After the map by words comes its analysis: how each repo is touched, the repos and infrastructure the words missed, and its own questions. Keys go in environment variables, never in the database; 🧪 tries the setting. `GET /v1/intelligence`, `POST /v1/intelligence/test`, `think` in `POST /v1/directives/plan` and in MCP `map_impact`.
- **Each brief carries its part of the impact:** what it must create (🆕), the infrastructure it touches and how (🗄), the repositories the office does not have (🔗) and the model's analysis (🧠), on top of the components it touches. `POST /v1/impact/answers` does it for a single brief.

## [0.21.0] - 2026-11-15

### Added

- **Loops: a project worked step by step, with success criteria.** 🔁 in the HUD, `i`, or 🔁 Loops in the work dialog. A loop has its project, its interval (it looks every **5 minutes** by default), its tries per step, the criteria every step must meet and each step with its own:
  - every interval it looks at its project: while it is **working** (the step's brief is open, or a session in its folder is mid-turn: yours too) or the agent asks you something, it only waits; **idle**, the step that is due goes, or the one that went is checked against its criteria;
  - **all met**, the next step goes; **one not met**, the same step goes again with what is missing; **not reported**, the agent is asked to check them. After its tries, the step waits for you (retry, skip or change it);
  - the agent reports each criterion with the new MCP tool **`loop_report`** (or `✅ n` / `❌ n — why` lines at the end of a background session's answer), and you can mark one yourself: your mark stays. The office never runs the checks;
  - criteria and steps can be added while it runs; whether the project works or is idle shows live, with the countdown to the next look; a finished loop leaves its minutes in the archive.
  - `GET|POST /v1/loops`, `GET|PUT|DELETE /v1/loops/<id>`, `POST /v1/loops/<id>/{criteria,steps,mark,pause,resume,skip,tick}`, `POST /v1/loops/report`; MCP `loop_report` and `list_loops`.
- **Subject matter experts (SME).** A new kind of character, associated by hand with a skill (⚙ › Characters › 🎓 Experts: their name, what they know about, their look; the skill picked from the ones the company knows). When an agent uses that skill (Claude Code's `Skill`, OpenCode's `skill`, or reading the skill's files), its expert comes up by the elevator, sits at a hot desk with the skill in their badge (`🎓 pci-dss`) and leaves when the turn ends. In the browser and in the terminal; the log names them. They travel in your settings file. `GET|POST /v1/experts`, `PUT|DELETE /v1/experts/<id>`.
- **The scene: a layer between the game and what draws it**, so other graphics (a 3D one, say) can be added without touching the game. Each frame the simulation becomes a scene (`public/scene.js`): plain data with the people (look, pose, position, bubble, badge), the world that does not move (rooms, doors, glass wall, furniture with their footprint and height, in world units) and the light, weather and whiteboard. The canvas (front and top-down) and the terminal now draw only from it; a renderer registers itself in `public/renderers.js`, and `?renderer=plan` opens the reference one. The contract: [docs/rendering.md](docs/rendering.md).

## [0.20.0] - 2026-11-13

### Added

- **Systems: a product and its artifacts**, the way a company organizes its code. "Payments" is its core, its BFF and its front (one repo each, or components of a monorepo): ⚙ › Departments › Systems.
  - **Each artifact** has its kind (frontend, mobile app, BFF, backend/core, worker, library, data, infrastructure), detected from its folder or the one you say, and what it uses. **↻ Propose** fills both (the BFF uses the core; the front, the BFF).
  - **Its team** is a department, or a team of its own: a new department, and its repos move to it, so each product has its floor and its people.
  - **A shared repo:** a repo keeps one owner department (its people do its work) but can be an artifact of other departments' systems.
  - **Its instructions** go on top of every brief of its artifacts, under a line that says what the artifact is (`🧩 Artifact bff (BFF) of the system Payments · uses core · used by web`).
  - The settings file carries the systems. `GET|POST /v1/systems`, `PUT|DELETE /v1/systems/<id>`, `POST /v1/systems/suggest`; MCP `list_systems`.
- **A brief that crosses repos goes in order.** A brief to a system (🧩 in the whiteboard's list, ✉ Brief on its card, `POST /v1/systems/<id>/brief`), or a directive whose projects are artifacts of one, goes first to what others use (core → bff → web):
  - each artifact goes when the ones it uses are done;
  - it carries **their handoff**: what they left with the new MCP tool `handoff`, or the end of their answer;
  - it may read their folders without changing them;
  - if one fails, the ones that use it do not go.
  - The executive floor shows who waits for whom, and 🤝 when a part left its handoff.
- **The impact follows the dependencies.** Changing the core brings in the BFF and the front that use it ("it uses core, which changes"), and naming a system brings in all its artifacts. The directive dialog lets you pick systems too.

### Changed

- **The kind of artifact decides who does the code no rule claims:** a frontend repo's `src/lib/money.ts` is the frontend's, an infrastructure repo's is DevOps's. Before, it was always the backend's.
- **Detected components carry their kind** (`GET /v1/map`), and so do projects.
- **A department is presented as a team** (the game draws it as an office); its time zone and its city are optional and default to the company's.

## [0.19.0] - 2026-11-12

### Added

- **Auto-compaction.** Past your limit (⚙ › General › The agents' context: **400k tokens by default**, or a share of the model's window; `prefs.compact`), the office asks the agent to compact its context. The agent does it, its own way, and never in the middle of an answer:
  - **Pi and OpenCode** get `{ type: "compact" }` over their connection and compact when they are free (`ctx.compact()`, `client.session.summarize`).
  - **Inside herdr**, any other agent (Claude Code, Codex…) gets `/compact` typed in its pane when its turn ends.
  - **The Claude Code sessions the office opens** get the limit as their own (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, or `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`) and compact by themselves.
  - **Otherwise** the log tells you to type `/compact`. Each request is an `autocompact` line in the log; one that could not be done says why.
- **A badge over each character** with what their agent is doing, as small as it gets: `✏️ cart.js`, `🧪 tests`, `💾 commit`, `🔍 total`, `👥 ex-qa`… (`ev.badge`). It goes when that session's turn ends; a subagent's is its newcomer's. In the browser's two views and in the terminal game.
- **⚙ › Mine: what is yours, not the company's.**
  - **Private skills:** installed in your personal folder of each agent (`~/.claude/skills`, `~/.agents/skills`), never in a repo; off or deleted, they are taken out, and a skill of yours there without the office's mark is never stepped on.
  - **Your own tools:** small programs of yours (sh, bash, node or python3) with their parameters, a time limit and who uses them in the game. Your agents see each one as the MCP tool `my_<name>` (and `list_my_tools`, `run_my_tool`) and run it in the folder they work in; the parameters arrive in order and as `TOOL_<NAME>`. In the game: "Using your tool “deploy”", by the character you chose.
  - Neither goes to the archive or the briefs; both travel in your settings file. Agents cannot create them. `GET|POST /v1/mine`, `PUT|DELETE /v1/mine/<id>`, `GET /v1/mine/tools`.
- **The sky has life:** birds in a V, a plane now and then (its contrail by day, its lights at night), a hot-air balloon on calm days, bats at dusk, shooting stars and a satellite on clear nights. Nothing flies in the rain or the fog. The same in the terminal (fewer).
- **The archive's ground has fossils:** ammonites, trilobites, fish, a fern, shells, bones and a whole dinosaur at the bottom, around the room in both views (in the front view, the ground now shows around the archive).
- **A more elegant executive floor:** walnut parquet, a Persian rug, velvet drapes, a crystal chandelier, mahogany paneling with gilded moldings and brass sconces, leather chairs, a mahogany table with orchids, bankers' lamps, a library, a globe, a marble bust and a sideboard with the coffee service. At night its lamps glow warm.

### Changed

- **The context bar** says the tokens used next to the % (with a 1M window the % barely moves), marks with a notch where it compacts by itself, and shows a session that just compacted as such until its next answer.

### Fixed

- **Pi:** the context reported when an answer ended was one message behind (Pi tells extensions about a message before saving it in the session). It now takes the answer's own usage, and Pi's count after each turn; a context of a replaced session no longer breaks it.
- **OpenCode:** a failed lookup of the model's window was remembered as "no window", and the bar never showed up again for that model; it no longer throws into OpenCode either. A compaction's summary no longer counts as the context, and a message's session is taken from the message.
- **Claude Code:** right after a compaction, the bar no longer goes back to the usage from before it.

## [0.18.1] - 2026-11-12

0.17.0 was never published by itself (its CI run failed on a test that depended on the clock), so 0.18.0 brought it too, although its release notes left it out: **two visiting specialists, DevOps/SRE (Rafa) and security (Inés)**, who come up by the elevator when the agent's work is theirs, sit at a hot desk while it lasts and leave when the turn ends. See 0.18.0 below for the whole of it.

### Fixed

- The test of how the terminal draws the visiting specialists compared two frames whose header carries the real clock: it failed when a second ticked between them.

## [0.18.0] - 2026-11-12

(It includes 0.17.0, which was never published: its CI run failed on a test that depended on the clock.)

### Added

- **The daily on demand, to be told the latest.** The 🗣 button at the bottom left (or `d`) runs it and shows it in a dialog: what each one did **since the previous daily** (the first time, the last 24 hours), what they are on now, what is waiting for you and what is still open. On the executive floor it is the company's daily, every department's (`POST /v1/standup`). Also `d` in the terminal log (it prints the whole daily), `dev-team-office daily [--office] [--all]` and the `daily` MCP tool, so your agent tells it to you.
- **Your settings as a JSON file.** ⚙ › General › ⬇ Export / ⬆ Import (also `dev-team-office settings export|import`, `GET /v1/settings/export`, `POST /v1/settings/import`). It carries what is yours: the general settings, the departments (instructions, autonomy and characters) and the registered projects with their instructions and declared components. Not the history (log, briefs, directives, dailies), the archive or where you are looking. Importing merges, checks each piece on its own and says what it skipped (a project whose folder is not on this machine).
- **A directive's impact map.** Before it goes, operations maps which departments, projects and components it touches (**🗺 See the impact**), from what it names plus what you picked. Each project's components are detected from its folder (its workspaces, or `apps/`, `packages/`, `services/`…) and can be declared in ⚙ › Departments. **What it names that is not on the map is asked first**: does it exist (in which project and folder), must it be created, is it a new department, or is it not a component? The answers stay on the map, and each brief says the components it touches and the new ones to create. `GET /v1/map`, `POST /v1/components`, `POST /v1/directives/plan`; `POST /v1/directives` answers `409` until it has its answers. For agents: `map_impact`, and `send_directive` with `answers`.
- **Two visiting specialists: DevOps/SRE (Rafa) and security (Inés).** They have no desk of their own: when the agent's work is theirs they come up by the elevator, sit at a hot desk while it lasts and leave when the turn ends (if more of their work comes while they are leaving, they come back). They are people, not extras: always the same one, drawn solid, and customizable in ⚙ › Characters.
  - **DevOps:** CI/CD (`.github/workflows/`, `.gitlab-ci.yml`, `gh run`), containers (`Dockerfile`, compose files, `docker`), clusters and infrastructure as code (`k8s/`, `helm`, `terraform`, `*.tf`), clouds and deploys (`aws`, `gcloud`, `vercel`, `npm publish`, `deploy`) and the Sentry, Datadog and cloud MCPs.
  - **Security:** scanners (`npm audit`, `snyk`, `trivy`, `semgrep`, `gitleaks`, `pip-audit`…), `SECURITY.md`, `security/`, keys and certificates, `dependabot.yml`, secret scanning, and subagents that review security (OWASP, vulnerabilities, threat models).
  - New roles `devops` and `security` (with aliases: `sre`, `infra`, `platform`; `appsec`, `secops`, `seguridad`) for agents, pipeline stages, the MCP and model profiles; their phases are `infra` and `audit`. A subagent of their role is the specialist in person; a second one at the same time is a newcomer of that role. In the daily, Marco tells what they did.
  - The office's team gets `ex-devops` (CI/CD, containers, infrastructure and deploys; it never applies to shared environments without your OK) and `ex-security` (a read-only review with severity and evidence). `join` gives them to a project whose team is the office's; one that brings its own is completed without them.

### Changed

- The daily tells what happened since the previous one (not always the last 24 hours), what each one is on now, and counts the questions to you as waiting, not as work. In the afternoon Marco no longer says good morning.
- `npm audit` is said in words ("Auditing the dependencies").
- Deploys are DevOps's now (they were the manager's), and Dockerfiles and CI workflows too (they were the Tech Lead's).

### Fixed

- In the terminal, the hot desks' chair no longer hides whoever sits there.

## [0.16.0] - 2026-11-11

### Added

- **The company's standards (the CTO's):** what every project of every department follows, at the top of ⚙ › Departments. They go on top of every brief, before the department's and the project's instructions (`prefs.standards`).
- **Autonomy per department:** guided (the analyst reviews each brief and the agent asks when in doubt), balanced (it reviews, then the agent works to the end) or autonomous (no review); otherwise the company's. ⚙ › Departments, `PUT /v1/offices/<id>` `{ autonomy }`, `update_office` (MCP).
- **Operations does not overload a department:** a directive gives each department at most its capacity of open briefs at once (3 by default, counting the ones it already had); the rest of its parts wait their turn and go as soon as one ends (`prefs.capacity`, part status `waiting`).
- **The company at a glance:** the directives dialog shows each department's health now, its autonomy and how its briefs flowed in the last 7 days (how many, how many without failing, the median time). `overview` brings `autonomy` and `flow`.

## [0.15.0] - 2026-11-11

### Added

- **The daily standup.** Every morning (from 9:30 in each office's time zone, if something happened the day before) the team gathers at the meeting table and each character tells what their agent did in the last 24 hours, from the real log: what they worked on, how many steps, how many times they got stuck. Marco closes with what is waiting for you and what is still open. The minutes go to the archive (tag `daily`). No model is asked. **🗣 Daily** in the Work panel calls it at any time; `POST /v1/offices/<id>/standup`.
- **The inbox:** when more than one thing is waiting for you, **See all** on the banner lists them all (oldest first), each with its own button.
- **Moods from real signals:** three errors in a row stress that character (😰, it shows on their card) until something works; when the agent's context drops below 25 %, Marco says so and he and whoever is working get tired (🥱, they want coffee) until it is compacted.
- **Each department's health** on the executive floor's screen: a life bar (green, yellow, red) by its errors in the last hour, its agents' context left and how long it has been waiting for you, with the reason (`⚠5/h`, `ctx 12%`). `overview` brings `errors`, `context`, `waitMin` and `health`.

## [0.14.0] - 2026-11-11

### Added

- **The archive is the company's knowledge base (a RAG).** Load documents (📥: Markdown, text, CSV, JSON, HTML; PDF and Word with `pdftotext`/`pandoc`), a web address, or write notes, decisions and **glossary terms** (definition and synonyms), for the whole company, a department or a project, and valid until a date.
  - You read it as a document (rendered Markdown, ⬇ .md); its readable text is kept as it is.
  - It is cut into chunks by its headings and indexed by words (SQLite FTS5, accent-insensitive, offline) and, optionally, by meaning: embeddings from local Ollama or an OpenAI-compatible API (⚙ › General › Archive; the key in `$DEV_TEAM_OFFICE_EMBED_KEY`), stored next to each chunk; both rankings are fused.
  - The agents get it on demand (`search_knowledge` returns the passages that answer a question, with an id like `[k12§3]` to cite, and the glossary terms) and on top of every brief and question ("📚 From the archive").
  - **🕳 Gaps:** what the agents searched and did not find (or only partly) is recorded, to answer it.
  - `/v1/knowledge/search`, `/v1/knowledge/import`, `/v1/knowledge/gaps`, `/v1/archive/index`; `get_knowledge` takes a citation id.

### Changed

- A note, decision or document can be up to 1 MB (it is indexed in chunks).
- Tags (and synonyms) separated by commas keep their spaces: "product code, reference".

## [0.13.0] - 2026-11-11

### Added

- **Autonomy: you brief, the team does the rest.** Before a brief goes to work, the analyst has the project's agent check it (read-only) with the project's and department's instructions: if something only you know is missing, she brings you up to 3 questions (at your desk, hand up); your answers go with the brief, or you let the team decide. Otherwise it goes straight to work. Every brief also asks the agent to work on its own to the end and to ask only what only you can answer. Both in ⚙ › General › Autonomy; `/v1/clarifications`.
- **A strong signal when they wait for you:** an agent's question (its question tool), a permission, a question on its screen inside herdr, or the analyst's questions show as a big pulsing yellow banner at the top (on every floor), the screen's edge lit up and `✋ (n)` in the tab's title, until you answer. Optional sound and system notification (⚙ › General). The terminal game shows a pulsing strip.

### Changed

- A session waiting for you carries what it waits for (`waiting: { text, since, question }`), and an agent asking with its question tool counts as waiting.

## [0.12.0] - 2026-11-11

### Added

- **How each character answers you:** a **style** per character (⚙ › Characters, web and terminal), like Claude's: normal, concise, explanatory, teacher or formal. Their answers (a question on their card, `btw`) follow it.
- **Characters you can share:** ⬇ Export / ⬆ Import a character as a JSON file (name, sex, personality, style and look), into any role and office. Also `dev-team-office character export|import` and `GET|PUT /v1/characters/<role>`.
- **Project instructions**, like a ChatGPT or Claude project's: each project folder has its own (⚙ › Agents, `dev-team-office agents add|set --instructions`, `update_project`/`register_project` over MCP, `PUT /v1/projects/instructions`). They go on top of every brief, pipeline, directive and question to that folder, under the 📁 scope line; the office takes that header out of the whiteboard's title.
- **The departments maintainer** (⚙ › Departments, formerly Offices): each department (an office) with its **instructions** (they go with every brief to its projects), its **projects** (a new one, or bring an existing one into it), its **people** (edit its characters), its time zone and its weather. `dev-team-office departments`, and `update_office`, `get_instructions` over MCP.
- **A directive for a department that does not exist yet:** create it right in the directive dialog (＋ New department); operations (the COO) takes note of what it still needs. Over MCP, `send_directive` to an unknown department says how to create it.

### Changed

- An answer to a question can be longer (up to 4000 characters), for the explanatory and teacher styles.

## [0.11.1] - 2026-11-11

### Fixed

- **The shared floors look like the offices in the top-down view:** the executive floor and the archive have the same footprint as an office, with the hallway (the building's elevator at its end, the water cooler, the EXIT door) and the bathroom; before, that part was empty while the tower's glass went on below it. Clicking that elevator opens the floor panel too.

## [0.11.0] - 2026-11-11

### Added

- **Chat with the newcomers too:** clicking a subagent's newcomer opens a chat with them; a question goes to their own subagent's session, and they answer it in the office (not their role's regular character).
- **The elevator takes you where you choose:** clicking it, on any floor and in both views, opens its panel with a button per floor (the executive floor, each office, the archive); before, it only went one floor up or down.

### Changed

- **A comfortable chat:** talking to a character opens a panel on the right as tall as the screen, with the conversation filling it and a box that grows as you write (Enter sends, Shift+Enter is a new line). The needs bars are gone from it; the latest actions are one click away.
- **The context is a health bar** ♥, always there on an office's floor: bigger and segmented, it empties as the agent's context fills up; grey until an agent reports it.

## [0.10.0] - 2026-11-11

### Added

- **Two more floors:** besides its offices, the company's building has an **executive floor** on top and an **archive** in the basement, shared by every office. Go up or down with the selector at the top left (now always visible), `o`, `PgUp`/`PgDn` or the elevator. Both are drawn in the front and the top-down views, with their own people.
- **Directives (the executive floor):** one order for several offices, departments or projects at once. Each project's agent gets a brief with its part, the floor follows each part (and can stop them), the company's screen shows what each office is doing, and the minutes go to the archive. `POST /v1/directives`, and `send_directive` / `list_directives` over MCP.
- **The archive:** the company's notes, decisions, docs and minutes, searchable by you and by every agent (`search_knowledge`, `get_knowledge`, `save_knowledge` over MCP, which asks agents to look there first and to save what they settle). **Skills** are installed in the projects you pick in each agent's format, and **connectors** (MCP servers to outside information) in each project's MCP config, never overwriting what is there. **✨ Ask an agent** has one write a skill, connector or doc for it. `/v1/knowledge`.
- The terminal monitor shows the directives running and the archive's size, and its log tells what happens on both floors.
- **Talk to the characters directly:** clicking one opens their sheet with a chat: you write and they answer, and the conversation stays there. A question goes to the agent of the project and task they are working on (they answer in their bubble and on the sheet); anything else is said out loud. Your own sheet (the PO's) talks to the whole team.
- **Screens with code:** while someone works, their screen (and a newcomer's laptop) shows code being typed line by line and scrolling; it stays on, still, while they think or step away with a task going on, and turns off when there is nothing.
- **Coffee breaks about the work:** in the middle of a task they often go to the café to tell someone what they are stuck on (or think out loud), and walk back thinking how to solve it until it clicks. New dialogue in English and Spanish.
- **Feet that step:** a four-frame walk cycle (stride, the other foot in the air, toes pointing the way, arms swinging) in the browser and the terminal game.
- **Sex and personality** for each character (⚙ › Characters, web and terminal). The sex changes their face (her lashes and lips, his brows), the default look when it changes, and the Spanish texts that talk about them (*Diseñadora*/*Diseñador*, *lista*/*listo*). The personality (chatty, focused, anxious, calm, dreamer) changes how often they chat, take breaks, doubt, watch TV or daydream; the defaults behave as before. An agent answering as a character is told their personality.
- **Colors with a palette:** skin, hair, shirt and pants are picked from swatches, with a free color picker for any other one; in the terminal, ◂ ▸ go through the palette (shown next to the field) and typing `#rrggbb` sets any color.

### Changed

- **`update` always finds the newest version, with no extra steps:** the installer takes the highest version tag or, if `main` already carries a newer version (a release whose tag is not there yet), `main`. Before, a release without its tag stayed invisible to `update`.
- **Releases publish themselves:** a push to `main` with a new version gets its tag and its GitHub release (with its CHANGELOG section) once CI is green.
- **The game's simulated terminal (`>_`) is gone.** Its log is now **📰 Activity** (`a`), a panel you read over the office, with the *office life* toggle and *clear*; the task, flow, pipelines, tasks, demos and the team moved to **📋 Work** (`w`); talking to the team is done on the characters' sheets. The `/commands` are gone: each has its key or button (`t`, `c`, `o`, `f`, the settings' *office life*). The terminal game, the monitor and the CLI log are unchanged.

### Fixed

- The floor selector showed the 🏢 icon twice.
- **The shared floors fit the bigger screen:** in the front view the executive floor and the archive are drawn as big as they fit, under a dark band where the HUD goes; the HUD no longer covers the executive floor's window or boards, and there is no extra carpet at the bottom.

## [0.9.0] - 2026-11-10

### Added

- **The office takes the whole floor:** it is bigger, its door (with an EXIT sign) opens to a **hallway** with the **elevator** at its end, where the newcomers (the subagents) arrive and leave. In both views and in the terminal game.
- **Desks for the newcomers:** each subagent that arrives gets a desk of its own in a new front row, with its name and project, and the desk goes with it; there are no empty "free desk" places anymore, and up to seven newcomers get a desk.
- **The bathroom is a room:** two stalls and a sink with its mirror, off the hallway. Whoever goes walks in (nobody teleports), takes a free stall, washes their hands and goes back; with both stalls taken, the queue waits in the hallway. At the mirror there is whispering 🤫, and the product team sometimes goes together just for that.
- **Ask a character directly:** a question written to a selected character (ending in `?`, or starting with `¿`) goes to the agent of the project and task that character is working on, which answers as them; with a session chosen, that one answers. Without forking (Pi, Codex), the prompt carries that session's project, task, plan, subagents and latest steps. `POST /v1/ask` and the `ask` message take `role` and `session`.

### Changed

- **The context bar is small:** a mini bar next to the connection and the weather (top left), for the focused session or the latest one that reports its context; hovering it shows the tokens.
- In the front view, the top-left HUD sits over the office's glass, so the hallway and the bathroom stay in sight.

## [0.8.2] - 2026-11-10

### Fixed

- **The game open in the browser shows the update:** a page loaded from 0.8.1 or older keeps its old code after the office restarts with a new version, so the game looked the same. Now the office tells such a page, in its terminal, to reload (⌘R or Ctrl+R), and pages from 0.8.2 on reload by themselves. Web pages say they are new with a `client` message on connection.
- Recognizing an older office by its process uses the full command line (`ps -ww`).

## [0.8.1] - 2026-11-10

### Fixed

- **`update` in a git clone updates it:** when `dev-team-office` runs a git checkout, `update` only printed "update it with git pull", so nothing changed. Now it does `git pull --ff-only`, runs `setup` with the new code (your agents' hooks, extension and skills) and restarts the office of that clone if the code changed. With local changes or on another branch it says so and does nothing.

## [0.8.0] - 2026-11-10

### Added

- **Subagents are newcomers:** each one is a translucent extra of its role (another name, the same shirt) who comes in, sits at one of the two new **hot desks** (more of them, at the meeting table), does the subagent's work and leaves when it ends. In both views and in the terminal game.
- **The whiteboard, expanded:** with tickets on it, clicking it shows the tasks as post-its in three columns (web and terminal); without tickets it opens a brief, as before.
- **The context bar:** at the bottom center, like a fighting game's health bar, how much context the focused session's agent has left. Claude Code (from its transcript), Pi (`getContextUsage`) and OpenCode (each message's tokens) report it; `{ kind: "context", context: { used, max } }` for any harness.
- **Model profiles** (⚙ › Models, also in the brief): which model each role uses. Anthropic's and OpenCode's come ready and more can be added. A new session starts with the profile's model; a pipeline's stages without one take their role's. By default each agent keeps its own model.
- **The stay-focused skill:** do exactly what was asked (or the agreed plan step), without tangents or unrequested ideas. `setup` installs it for every agent.
- **Answer your agents from the office:** inside herdr, when an agent asks you something on its screen (a permission, "Allow?", a choice), the office reads it from its pane. The **✋ chip** in the game ("Pi is asking you", also `r`, or a click on the PO) shows the question with a button per option, and the monitor lists it under **WAITING FOR YOU** (`r`, then the number). Your answer is pressed in the agent's pane, and only if the question is still the one on the screen. It works with any agent: Claude Code's permissions, Pi's and OpenCode's questions, an extension's gate. `GET /v1/prompts` and `POST /v1/prompts/<id>/answer`.
- **`dev-team-office start`, `stop` and `restart`:** the office in the background (the game at its URL, its log in `~/.dev-team-office/office.log`), stopping the running one (in the background or in a terminal), and restarting it with the installed code. `/v1/health` now says the office's `mode` (`terminal` or `background`) and its install folder (`root`).
- **One office, several projects:** the brief groups the agents by project, the sessions say which project they are, and the log tags each line with its project when more than one is active.

### Changed

- **Words, not commands:** the bubbles, the log and the monitor say what each one is doing ("Running the tests", "Committing: “…”") instead of the command line (`server/humanize.js`); `follow` still shows the command, dimmed, under the words.
- **The chit-chat follows the work:** while there is a task they talk about who is doing what, the board's progress, who got stuck and whether they are waiting for you.
- **A brief keeps the agent in its project:** it goes with a scope line (only inside its folder, only what was asked) that is not part of the board's title, and OpenCode also gets it as a rule (`external_directory: deny`).
- The agent's questions from Pi's gentle-pi (`ask_user_choice`, `ask_user_question`) come to your desk like Claude Code's.

### Fixed

- **An update is seen right away:** an office left running (started by Pi, the MCP or `serve`) kept serving the old code after `dev-team-office update`, so nothing changed. Now `update` (and the installer) restarts the running office of that install with the new version, the game open in the browser reloads by itself when the version changes, and a newer `dev-team-office` replaces an older office still running. An installer run from another folder (a test, a temporary `HOME`) never touches your office.
- **`update` no longer downgrades:** `dev-team-office update` went from 0.7.0 back to 0.6.0 because the installer resolved the latest GitHub *Release* (v0.6.0) while the v0.7.0 tag had no Release. The installer now installs the highest version tag (`main` if the tags cannot be looked up) and never replaces a newer installed copy unless `DEV_TEAM_OFFICE_REF` is set. `update` says when you are already on the latest version, and downloads retry over HTTP/1.1 when HTTP/2 fails.

## [0.7.0] - 2026-10-30

### Added

- **Background services:** a service an agent leaves running (Claude Code's `run_in_background`, or any command sent to the background with its output in a file) lights a unit of the server rack. Clicking the rack, the ▶ chip or `l` lists them with a live terminal of what each one prints; inside herdr, its log opens in a pane (`tail -F`). The monitor lists them too (`1`–`9`). `GET /v1/services`, `/v1/services/<id>/log` and `/v1/services/<id>/terminal`.
- **The office's city:** ⚙ › General › City (and each office's, in ⚙ › Offices) suggests the cities of the time zone's country and saves the one picked with its coordinates. A time zone covers many cities (in Chile, Concepción and Punta Arenas use Santiago's): the weather, the sun, the moon and the simulated weather now follow the city. Also `dev-team-office config city <city>` and `GET /v1/places`.
- **The top-down view shows the building:** the office is the top floor of a solid glass tower in muted colors (lit windows at night), and behind it is the window's landscape with its sky, sun or moon, weather and city.

- **Install checks** (`node scripts/install-check.mjs`): the office installed the way a new user would, once per agent (Claude Code, Pi, OpenCode), in an empty `HOME`: installer, command in a new terminal, `doctor`, MCP, a real run reaching the office, reinstall and uninstall. `--container` runs it in a clean Linux, and CI runs it on Linux and macOS on every push.

### Changed

- **The installer installs the latest release**, not the `main` branch, so everyone installing gets the same published version (`DEV_TEAM_OFFICE_REF=main` for the newest code).
- **The installer's only question:** if `~/.local/bin` is not on your `PATH`, it offers to add it to your shell's profile (`~/.zshrc`, `~/.bashrc`…), and it ends by saying how to open the office now and in a new terminal. `DEV_TEAM_OFFICE_MODIFY_PATH=1` or `0` answers without asking; `uninstall` takes the line out.
- **The installation docs** say what is left after installing: open a new terminal, and log in to your agent (the office uses no model).
- **The PO is you.** The user gives the orders and decides what gets done, so the Product Owner character stands for the user: it carries your requests and side questions, and the agent's questions (`AskUserQuestion`) and permission requests come to its desk (the manager walks over to ask). Its name plate says "you".
- **An agent never plays the PO:** what it reports as `po` (stories, acceptance criteria, priorities, acceptance; `sdd-proposal`, `role: po`) is drawn as the analyst. The PO no longer pitches ideas or answers the TL's scope questions on its own, and side questions are answered by the role on duty or the TL.

### Fixed

- **The one-line install on macOS:** with the usual `LANG=en_US.UTF-8`, macOS's `sh` read the "…" after `$REF` as part of the variable's name and stopped ("unbound variable") with nothing installed. Variables are now written `${VAR}`, and a test checks every shell script.
- **A failed install never looks like a success:** that stop exited with 0. Leaving `install.sh` before the end now says "the install did not finish" and exits with 1.
- **`setup` with the HOME inside the temp folder** (CI, containers) took the installed copy for a transient one and deleted it while reinstalling it over itself.

## [0.6.0] - 2026-10-22

First release meant to be installed from the internet.

### Added

- **One-line install:** `curl -fsSL https://raw.githubusercontent.com/fmunoztorrent/dev-office/main/install.sh | sh`. `dev-team-office setup` connects every agent it finds (Claude Code, Codex, OpenCode, Pi, Gemini CLI, Cursor): its live integration, the MCP server and the skills. `doctor`, `uninstall` and `update` complete the cycle.
- **MCP server** (`dev-team-office mcp`): `join_office`, `register_project`, `report_activity`, `send_task`, `open_pane`, team packs and more, plus the `join` prompt (`/mcp__dev-team-office__join` in Claude Code).
- **`join`**: adds a project to the game in one step (MCP tool, Pi's `/office`, `dev-team-office join`), registers its git root and shows which character plays each subagent.
- **The office team for any agent:** the roles an agent's subagents do not cover are filled with the office team (architect, explorer, backend, frontend, QA), written in that agent's format (`.claude/agents`, `.opencode/agents`, `.pi/agents`, `.codex/agents`). `--team <pack>` and `--no-team`.
- **Subagent roles** are inferred from the declared `role:`, then the name, then the description; project agents win over global ones, and every session learns them from its folder.
- **Activity monitor inside herdr:** how many agents, subagents, panes and tasks are running, what each agent is doing, its subagents and the log. `dev-team-office monitor` works in any terminal.
- **herdr:** the agent opens in its own pane and each subagent it launches gets its own pane (`dev-team-office follow`), which closes by itself when it finishes.
- **Isometric top-down view** in the browser, selectable next to the usual front view (◇, the `v` key or ⚙ › General).
- **Codex** support (hooks and TOML agents) and **btw** side questions to the agent on duty.
- Dependency-free WebSocket server, a Unix socket API and a Claude Code plugin (`.claude-plugin/`).
- Documentation in English and Spanish, MIT license and CI.

### Fixed

- The office started by `join` no longer dies when the agent that started it exits (OpenCode kills its MCP server's whole process tree).
- OpenCode subagents (child sessions) report to their parent session, so their work is drawn as the subagent's character instead of separate sessions.
- A prompt sent to an agent in a herdr pane is confirmed (`agent prompt --wait --until working`) and retried once; if the turn never starts, the task fails with the reason.
- Announcements (dispatch, panes) no longer count as team work in the monitor.

## [0.5.0] - 2026-10-17

### Added

- A company with several offices (teams or domains), each with its time zone, weather and characters.
- The dining room, English and Spanish, the terminal log, herdr panes for agents, team packs and declared subagent roles.
- Characters with a life of their own: chit-chat, dreams, lunch, the bathroom queue and server fires.

## [0.4.0] - 2026-10-15

### Added

- The agents maintainer in SQLite: each prompt starts its harness's own pipeline.
- The office as a frontend: agents run the pipelines in their own sessions.
- Pipelines from the whiteboard, ⚙ Settings and the characters' appearance.

[Unreleased]: https://github.com/fmunoztorrent/dev-office/compare/v0.35.0...HEAD
[0.35.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.34.0...v0.35.0
[0.34.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.33.0...v0.34.0
[0.33.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.32.0...v0.33.0
[0.32.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.31.0...v0.32.0
[0.31.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.30.0...v0.31.0
[0.30.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.29.1...v0.30.0
[0.29.1]: https://github.com/fmunoztorrent/dev-office/compare/v0.29.0...v0.29.1
[0.29.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.28.0...v0.29.0
[0.28.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.27.0...v0.28.0
[0.27.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.25.0...v0.26.0
[0.25.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.24.1...v0.25.0
[0.24.1]: https://github.com/fmunoztorrent/dev-office/compare/v0.24.0...v0.24.1
[0.24.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.18.1...v0.19.0
[0.18.1]: https://github.com/fmunoztorrent/dev-office/compare/v0.18.0...v0.18.1
[0.18.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.16.0...v0.18.0
[0.16.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.11.1...v0.12.0
[0.11.1]: https://github.com/fmunoztorrent/dev-office/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.8.2...v0.9.0
[0.8.2]: https://github.com/fmunoztorrent/dev-office/compare/v0.8.1...v0.8.2
[0.8.1]: https://github.com/fmunoztorrent/dev-office/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/fmunoztorrent/dev-office/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/fmunoztorrent/dev-office/releases/tag/v0.6.0
[0.5.0]: https://github.com/fmunoztorrent/dev-office/compare/2693433...e4576a1
[0.4.0]: https://github.com/fmunoztorrent/dev-office/compare/2693433...6ff6df0
