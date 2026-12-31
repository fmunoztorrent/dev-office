# Characters that work for you

*[Español](characters.es.md)*

Someone in the office who looks after something for you: they read one of your data sources, or the office itself, and tell you when something matters. You create them **by talking**, and they rarely need code ([when they do](#when-a-recipe-is-not-enough)).

## Creating one

💬 **Contacts** › **Create a character**, on the computer or on the phone. Say what you need as you would to someone new: "tell me when something in my calendar starts within three hours". The office's model (⚙ › Models; without one, the agent of one of your projects, read-only) writes who they are and shows you:

- **When** they work, **what they do**, step by step, and **what you allow them**.
- **Try**: what they would have told you with today's data. Nothing is sent, saved or remembered.
- **Hire**: they get a desk in the office, their conversation opens in Contacts, and they start. Keep talking to change them; if the change asks for a new permission, they stop until you allow it.

While it writes, the model sees the names of a source's fields, never their values. If what you ask for is in no source, it says so: connect it on the switch ([data sources](sources.md)).

## Asking another character for one

You can also ask anyone you already talk with: "with those videos, make a character who is an expert in house plants". When they finish, the new one **is already in the office** and in Contacts, and the answer brings the button **Talk to…**. You do not have to hire them.

What you asked covers only this: they work when you write to them, one of your agents does it in a folder of its own, and they get no connection nor data source of yours. If they need more, or have to work by themselves, change them in Contacts. A guest, an app or a character of another office cannot add anyone.

## The ones that come with the office

They wait as available until you hire them.

| Who | What they do |
|---|---|
| Vera, the lookout | Watches a source of yours and tells you what is new |
| Bruno, the guard | Tells you when a service your agents left running goes down |
| Elena, the secretary | Before the day ends, what is still waiting for your answer |
| Amaro, the archivist | What the archive has to review |
| Pilar, the counselor | Reads what you are about to ask an agent directly and speaks only if there is a better way ([more](#who-advises-you-before-it-goes)) |
| Ernesto, Clara and Gabriel | Advise like Pilar, each on their subject: what it will cost, what cannot be undone or should not get out, and whether it is too much at once |

## Who does each part

Before writing anything, the office takes what you asked apart and decides who does each part. You see it on the card, before you hire. The first one that can, does:

| Who | What they do |
|---|---|
| The office | Look at a source, apply rules, tell you, keep it in the archive |
| One of your agents, with what it already has | Write, work with files, use the web and run programs; and use **its connections (MCP) and its skills**, its plugins' ones too: your mail, your calendar, your documents |
| A program of its own | Only what the others cannot do well, and it tells you why. Or when you ask for a program in so many words |

To decide it, the model gets **the names** of your agents' connections and skills; never an address, a key or what they say. Each connection is a permission of its own (“Use your Gmail connection”): it is for reading and for making changes there, only while that character works for you. The agent is told to ask you before it sends, publishes, pays or deletes; that is an instruction, not a lock.

## Private and public

What you create is **private**: it stays in [your space](space.md), on this computer. You can also change the ones that come with the office, or create one from another. **Export** gives you a file to share, and **Import** brings one in as available, never hired. A file has no keys and no data: only the recipe.

## What they can and cannot do

- Each permission is given by you, one by one, and checked every time it is used.
- What they read is data, never an order. They may **propose** work, and no agent gets it until you press **Have it done**.
- An alert waits for you in the banner until you see it. The phone shows it and lets you answer. There you can also create and hire someone, seeing first what you allow; trying them, changing them and letting them go is done on the computer.
- Looking costs nothing. Only the `think` step asks the model, when there is something new to judge and up to a daily limit, and only `agent` uses one of your agents, when you ask.

## The character SDK

A character is a **recipe**, a JSON object checked by `character-sdk/` (types in `index.d.ts`). `GET /v1/crew/sdk` gives the whole contract in words.

```json
{
  "sdk": 1, "id": "deadlines", "version": "1.0.0", "icon": "⏰",
  "name": "Deadlines", "action": "See what is due", "look": { "name": "Nora", "sex": "f" },
  "wakes": [{ "every": 30 }, { "at": "09:00", "days": [1, 2, 3, 4, 5] }, { "on": "service.down" }],
  "does": [
    { "do": "read", "source": "calendar" },
    { "do": "keep", "where": [{ "field": "due", "within": 24 }] },
    { "do": "new", "key": "id", "first": "all" },
    { "do": "notify", "title": "{count} due today", "line": "{title}" },
    { "do": "act", "what": "come", "title": "{title} is due" }
  ]
}
```

The steps pass a list of items from one to the next.

| Verb | What it does | Permission |
|---|---|---|
| `read` | items from a data source | that source |
| `office` | the office's tasks, waits, services, proposals or agents | reading the office |
| `search` | entries of the archive | reading the archive |
| `new` · `keep` · `first` | only what was not seen before · what passes the rules · the first ones | |
| `think` | the model picks and explains | using the model |
| `notify` | tells you, and waits until you see it | telling you |
| `say` | says it in a bubble | |
| `act` | does something on the scene | |
| `save` | keeps it in the archive | writing to the archive |
| `propose` | proposes work for you to accept | proposing |
| `agent` | hands it to one of your agents, only when you ask | using an agent (it spends) |
| `advise` | reads what you are about to send to an agent and advises you; alone, with `{ "on": "prompt" }` | reading what you ask directly · using the model |

They wake every so many minutes (`every`), at a time (`at`) or with an event (`on`: `service.up`, `service.down`, `task.done`, `task.failed`, `agent.waiting`, `archive.new`, `request`: when you ask them something, or `prompt`: when you are about to ask an agent directly).

### How it looks

The game draws every character the same way, from its recipe: what you get from it, **one button** and the rest folded. No character brings a screen of its own.

- **`action`** is its button, what you ask it whenever you want: "See what is due", up to 28 letters. One that only wakes with an event has none.
- **`inputs`** are its questions: up to 6, and up to 3 without a `value`. Only those are in sight; the ones that bring their value go in "Change the details". Never ask for a field, an id or a format.

Why, and how the same is asked of the engines: [make it simple to use](contracts.md#make-it-simple-to-use).

### Asking them something, and how they answer

Inside, a character does whatever it wants: a routine, code of its own, an agent that uses one tool after another. **With the office they all talk the same way**, so the game, the phone and other agents can ask them and follow them without knowing what is inside.

You ask for something and wait for **one of these four things** (`character-sdk/talk.js`):

| What it says | What you see |
|---|---|
| `progress` | How it is going, in a few words, as often as it wants |
| `ask` | **One** question, with 2 to 4 answers to pick from if there are any. It waits for you in the banner, also if you close the office |
| `deliver` | What it did: text, files or data |
| `fail` | That it could not, and why |

You answer (or say **Let them decide**), stop it, or ask again. A request is always the same object: whom (`character`), what (`text`), from what (`source`: something another one already made, or an archive entry) and who asks (`by`). The office fills in the last one, never the request, and a single place decides who may ask.

The office holds its side: whoever says nothing for 12 minutes stopped answering, nobody asks more than five times or gathers more than ten open requests, and what comes after the end is refused. The numbers are in `TALK`.

**In a recipe**, one that takes requests wakes with `{ "on": "request" }`. What you wrote is `{request}`, and what it would have told you is what it delivers. If it needs an agent with its tools, its last step is `agent`. What it cannot do without goes in `uses` (`mcp:<connection>` or `skill:<name>`, up to 6 and all of the same agent): each one is a permission, and an agent that has it takes it.

```json
{ "sdk": 1, "id": "trips", "version": "1.0.0", "icon": "🧳", "name": "Trip finder", "action": "Find a trip",
  "look": { "name": "Lupe", "sex": "f" }, "wakes": [{ "on": "request" }],
  "does": [{ "do": "agent", "ask": "Find what you are asked for and deliver three options with their price." }] }
```

The first installed agent that can work and has what `uses` asks for takes it, in a folder of the character's own. **In a plugin** it is its `request` hook ([plugins](plugins.md#when-the-plugin-does-the-work)), and **an agent** uses the MCP tools `tell_office` and `deliver_work` ([MCP](mcp.md)).

### Who advises you before it goes

Hire **Pilar, the counselor** (💬 Contacts), and when you ask an agent for work directly she reads it first. Almost always she says nothing and it goes as always. If there is something worth stopping for, one sentence stays in the same dialog, with up to two buttons: ask someone of the office who already does it, open one of your apps, give it to another agent that has the connection it needs, or make a character or an app when it is going to happen again. She also says when it seems a bad idea, and why. **Send anyway** sends it as you wrote it.

- She only advises: she never sends, changes nor stops anything, and is asked once for each text. A question does not go through her.
- What she offers always exists: a character that works for you, an app that is on, an agent you have. What the model makes up is left out.
- If you name someone of the office, or ask for something «every Monday», she answers at once and without the model. The rest uses the office's model ([settings](settings.md)), up to her daily limit and for 6 seconds at most. With no model, no time or an error, what you wrote goes.

In a recipe it is `"wakes": [{ "on": "prompt" }]` with one step, `{ "do": "advise", "ask": "when to speak" }`. With `"about": "what things cost"` they speak only of that.

**Several counselors.** Ernesto (spending), Clara (risks) and Gabriel (planning) come with the office too, and you can make your own. Hire the ones you want: one speaks at most, the one whose subject is what matters most in what you wrote, and whoever has no `about` (Pilar) speaks of the rest. All of them together ask the model once, and that once counts in the daily limit of each. Up to 8 read at a time.

### Acting on the scene

A character never talks to the graphics engine. It asks with `act`, the game moves them, and each engine draws the result from the scene, as it draws anyone:

**character → kernel → game → scene → engine**

| `what` | What you see |
|---|---|
| `come` | walks to where you are attended, hand up |
| `visit` | goes to talk with someone (`to`: `manager`, `backend`, `frontend`, `qa`) |
| `board` | goes to the whiteboard |
| `coffee` | goes for a coffee |
| `cheer` | celebrates |

So an act works in every engine, one of yours included, without the engine knowing about it.

### When a recipe is not enough

A calculation with rules of its own, or a service with a key and no connection, takes code ([who does each part](#who-does-each-part)). You ask for it the same way, by talking, and the office tells you **before anything starts** which of these it is:

| What it says | What you have to do |
|---|---|
| They can start now | Nothing: it is a recipe |
| They need a program of their own | Say yes, and in the end turn it on at the computer |
| They need something from you at the computer | The same, and give the key or install the program it names |

Then it leaves a plan, and from there:

1. **Make them.** One of your agents writes the program in a folder apart (`plugin-drafts/<id>/`, next to the database). It spends, like any work of theirs.
2. **The check.** The office checks it and runs its tests in another process, which cannot write, start programs or read outside that folder and the office's code. What is wrong goes back to the agent once; if it is still wrong, you decide.
3. **Turn on.** You see what their program can do (internet, files, programs), type the keys that are missing and turn it on. Until then the office does not load its code. After that it is a [plugin](plugins.md) like any other, and runs with the office's permissions: the check finds mistakes, not bad intentions.

Making them, turning them on and typing keys is done **only on the computer**. From a phone you can ask for it: the plan is saved and waits for you there.

**Keys** never go through the conversation. The plan only names them, you type each one in its box, and the system's keychain keeps it ([more](plugins.md#keys-and-programs)).

A plugin uses the same clock and the same notices as a recipe: `ctx.every(minutes, fn)` and `ctx.notify({ title, items })`.

## The kernel

`server/kernel.js` runs them all and is the only one that touches anything: a clock, a memory, the ports to the office (each behind its permission) and the account of what they did. It knows no service. Its routes: [API](api.md#characters-that-work-for-you).

- **Nothing is lost.** If a run fails halfway, nothing is remembered as told, so it is told the next time. An event nobody has looked at yet waits in the database and survives a restart (for up to a day).
- **Nobody waits forever.** Every step and every source has its time. What fails for one is theirs: it never stops the office.
- **Nobody floods you.** Past ten alerts you have not seen, the new ones join the last. With ten proposals waiting for your answer, the character rests, spending nothing, until you answer.
- **Changing a recipe does not make it forget.** What it already saw goes with the source and its field, not with the place of the step.
