# What each character can do

**English** · [Español](capabilities.es.md) · [Documentation](README.md)

Each character says what they can do on a **card**, and the card is the same for everyone: someone of the team, a plugin's persona or a character made of data. With it, a program (an engine, an app, another agent) can put them to work one after another without knowing any of them by name.

The contract is in [`public/sdk/abilities.js`](../public/sdk/abilities.js), with its types in `abilities.d.ts`.

## The card

```json
{
  "v": 1, "id": "plugin:social-media", "name": "Tomás", "icon": "📣", "kind": "persona",
  "does": "Prepares the posts of your networks",
  "agent": { "name": "marketing", "harness": "claude-code" },
  "ready": true, "reason": "",
  "can": [{ "id": "draft", "label": "Write a post", "takes": ["article", "image"], "makes": "post", "words": false, "max": 1, "door": "work" }]
}
```

| Field | What it says |
|---|---|
| `id` | Who is asked |
| `does` | What they do, in one line |
| `agent` | Which agent's hands do it. `null`: the one of the project it goes to |
| `ready`, `reason` | Whether they can be asked now and, if not, why |
| `can` | What they can do. Empty: nobody asks them directly (the team is asked through the manager) |

And each thing they can do:

| Field | What it says |
|---|---|
| `id`, `label` | How it is asked and what to write on its button. An empty `id`: your words are enough |
| `takes` | The kinds of result it can start from. `["*"]`: any. `[]`: none |
| `makes` | The kind of result it leaves for the next one. `null`: nothing to go on from |
| `words` | Whether you have to write something |
| `max` | How many it can make at once |
| `door` | `work`: followed as a work. `brief`: the manager gives it out and it is followed on the board |

**Nobody writes their card.** It comes from what the character already declares: the `actions` of its [`plugin.json`](plugins.md) or its [recipe](characters.md). For them to do something more, add it there and it shows up everywhere.

## One after another

Two steps fit when what the first one leaves (`makes`) is something the second one takes (`takes`). Check the whole chain before starting:

```js
checkFlow([
  { character: 'plugin:social-media', can: 'draft', text: "Friday's launch" },
  { character: 'plugin:graphic-design', can: 'post' },
], cards); // → { ok, errors }: each error says which step and what to change
```

It is 8 steps at most. `nextOf(cards, 'post')` says who can go on from a post.

## From an engine: `host.cast`

| Function | What it does |
|---|---|
| `list()` | The cards. Empty until the office answers: draw again when `on` tells you |
| `next(kind)` | Who can go on from a result of that kind |
| `check(steps)` | Whether a chain fits, before starting |
| `ask({ character, can, text, count, from })` | Asks for it, for real. With `from`, it starts from a finished job |
| `jobs()` | What was asked and how it goes: `working`, `asking`, `done`, `failed` or `cancelled` |
| `open(id)` | Opens the game's dialog of that job: their question or their result |
| `on(fn)` | Tells when something changes. Returns how to stop listening |

An app of chains, whole:

```js
const { cast } = host;
let steps = [], at = 0, job = null;

async function start(list) {            // when «Start» is pressed
  const { ok, errors } = cast.check(list);
  if (!ok) return show(errors[0]);
  steps = list; at = 0; job = null;
  await next();
}
async function next() {
  const out = await cast.ask({ ...steps[at], from: job });
  if (!out.ok) return show(out.error);
  job = out.id; at++;
}
cast.on(() => {
  const j = cast.jobs().find((x) => x.id === job);
  if (j?.status === 'asking') show('They have a question', () => cast.open(j.id));
  if (j?.status === 'done' && at < steps.length) next();
});
```

What the game takes care of, so no engine can get it wrong:

- **Nothing starts by itself.** The first request needs you to have just pressed something: it puts a real agent to work, and it spends.
- **A chain has an end:** 8 steps.
- **Their questions and permissions are answered in the game** (`open`), never in the app.
- **The chain lives on the screen.** If it is closed, the step in progress ends all the same and stays in the office, but the next one does not start by itself.

## From another program

| To | Ask |
|---|---|
| Get the cards | `GET /v1/characters` → `cards` |
| Ask for something | `POST /v1/works` with `{ character, action, text, count }` |
| Go on from a result | The same, with `source: { "work": "w-…" }` |
| See how it goes | `GET /v1/works/<id>` |

An agent uses `list_characters`, `ask_character` (with `from`) and `follow_request` ([MCP](mcp.md)).

## What each one works for

Besides what they do, each person says **what it is for**: the epic their work is part of (an order of the company, a routine, the request it came from) or, without one, the task you asked for. It is 32 letters at most and goes under their badge: `✏️ cart.js` and, below, `→ Card payments`.

- It comes from what the office already knows, without a model ([`public/why.js`](../public/why.js)). If you said the reason («… so that it looks right on phones»), that is it.
- If nobody said it, nothing shows up. It is never made up.
- An engine gets it in the scene, in each actor's `why` field ([rendering](rendering.md#an-actor)).
