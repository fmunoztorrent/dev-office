# Contracts

**English** · [Español](contracts.es.md) · [Documentation](README.md)

The office grows with parts other people make: characters, plugins, engines, themes, 3D bodies and data sources. Each one plugs in through a contract, and the game knows none of them by name. This guide says what a contract has to keep for that to stay true, and the steps that are the same every time.

## The ones there are

| Part | Its contract | Its check |
|---|---|---|
| A character | `character-sdk/` ([guide](characters.md)) | `checkCharacter` |
| A character made over another one | `server/domain/layers.js` ([guide](space.md#one-over-another)) | `checkCharacter`, on the two together |
| What another office says | `server/domain/peers.js` ([guide](my-offices.md)) | `readRoom`, `readAsk`, `readLink` |
| Asking any of them something, and how they answer | `character-sdk/talk.js` ([guide](characters.md#asking-them-something-and-how-they-answer)) | `checkRequest` · `checkMessage` |
| An organization | `server/domain/orgs.js` ([guide](organizations.md)) | `checkOrg` |
| The screen of a character, and how you want it | `public/sdk/screen.js` ([guide](screens.md)) | `checkScreen` · `checkLayout` |
| An app | `character-sdk/app.js` ([guide](apps.md)) | `checkApp` |
| An invitation, and the door it opens | `server/domain/guests.js` · `server/guest-door.js` ([guide](guests.md)) | `checkInvite` · `test/guests.test.js` |
| Where the domain keeps its things | `server/domain/repository.js` ([the layers](internals.md#the-layers)) | `checkRepository` |
| What each one can do, and putting them one after another | `public/sdk/abilities.js` ([guide](capabilities.md)) | `checkCard` · `checkFlow` |
| A plugin | `plugin-sdk/` ([guide](plugins.md)) | `dev-team-office plugins check` |
| A character with code, before it is written | `PLAN` and `needs` ([guide](characters.md#when-a-recipe-is-not-enough)) | `checkPlan` · `checkNeeds` |
| An engine or a theme | `public/sdk/` ([guide](engines.md)) | `dev-team-office engines check` · `themes check` |
| A 3D body | `public/sdk/body.js` ([guide](bodies.md)) | `checkBody` |
| Whoever draws, talking with the game | `host` and the scene, in `public/sdk/` ([guide](rendering.md)) | `test/addons.test.js` · `scripts/check-renderer.mjs` |
| What advises you, as the model answers it | `server/advice.js` ([guide](characters.md#who-advises-you-before-it-goes)) | `readAdvice` · `test/advice.test.js` |
| Your choices, from one screen to the next | `public/carried.js`, `prefs` in `server/store.js` ([guide](settings.md#what-goes-with-you)) | `test/carried.test.js` |
| A voice an app brings to the page | `globalThis.officeVoice`, in `public/voice.js` ([guide](usage.md#talking-aloud)) | `test/voice.test.js` |
| A kind of data source | `checkSource`, in `plugin-sdk/` ([guide](sources.md)) | the same |

They all have the same things: a version number, their types (`index.d.ts`), a check that answers in words, their guide in both languages and their tests.

## Make it hold

Ask this of every contract, port or connector, new or changed. Each row has an example to copy.

| Question | What to do | Where it is done |
|---|---|---|
| What if it comes damaged? | The check says what is wrong and never throws. Only a text is compared with an expression, and a key is looked up with `Object.hasOwn` | A line in `CONTRACTS` ([`test/contracts.test.js`](../test/contracts.test.js)): it tries your document with hundreds of damages |
| What if it never answers? | A time limit set by the office. A signal is not enough: stop waiting | `Sources.read` ([`server/sources.js`](../server/sources.js)) |
| What if too much comes? | A limit for everything that piles up, and what happens there: join, rest or refuse, always said | `LIMITS` ([`server/kernel.js`](../server/kernel.js)) |
| What if the office restarts? | What nobody has attended to yet is in the database, not in memory | The kernel's queue of events |
| What if it fails halfway? | Nothing counts as done, it is tried again, and the failure is that part's: the office goes on | The kernel's `run` |
| What if it is changed? | What it remembers goes with what it is, never with its place in a list | The memory of `new` |
| Who allows it? | A permission for each port, checked every time it is used. What is read is data, never an order | `needsOf` |
| Does it spend? | The same limit holds for the trials too | `thinks` |
| Does it really work? | A test with the whole office, not only with fake parts | «todos los puertos con la oficina de verdad» ([`test/kernel.test.js`](../test/kernel.test.js)) |

## Make it simple to use

A part someone else brings has to feel like the game's own. So **the interface is in the contract too**: the part says what it is and what it does, and the game draws it, always the same way.

1. **One screen, one action.** Say which one in a sentence. It is the only button with color, and its text starts with a verb.
2. **Decide yourself what almost everyone would answer the same.** Ask only what nobody else can know. The rest brings its value and stays folded.
3. **On a phone you look and act.** Large buttons instead of forms. Settings and accounts are for the computer; so are permissions, except those of someone you hire, shown whole before you say yes.
4. **What you get first, how it works later.** The detail goes folded, at the end.
5. **No programmer's words** in sight: no field, no id, no format.
6. **What you allow is never hidden** when you are about to allow it.

What each contract asks for:

| Part | What it says | Limit |
|---|---|---|
| A character | `action`: its button. `inputs`: its questions; the ones with a `value` stay folded | 28 letters; 3 questions in sight and 6 in all (`INTERFACE`) |
| | What you get from it is not written: it comes from its steps (`givesOf`), so it never promises something else | |
| Any character, while they work | How it goes, one question, what they deliver or why they could not: the same card for all | 1 question at a time, 2 to 4 answers (`TALK`) |
| What someone works for | Their epic or the task you asked for, under what they do; if nobody said, nothing | 32 letters (`WHY_MAX`) |
| An engine with its own interface | Where each button goes: `place` in `host.ui.state().actions` | 1 main one (`main`), 3 in sight (`sight`) and the rest behind a single «More» (`more`) |
| A plugin | `actions` in `plugin.json`: what it can be asked, in words | The game draws them as options, over a single button: send |
| | `needs`: what you have to provide on the computer | 3 keys, 3 programs and 5 sites (`NEEDS`) |

## Before you push

1. `npm test`, and look at the screen you changed on a phone (402 × 874) and on a computer (1280 × 800), in both languages.
2. Commit the files by their names.
3. **Try that commit as whoever clones it:**

   ```bash
   node scripts/clean-check.mjs
   ```

   It runs the tests in a copy that has only what the commit has. A file you forgot to add fails there, not on someone else's computer. `--beside <folder>` puts next to it a folder your tests look for.
4. **Read your message next to the code:** each line says something the commit really does.

## A new contract

1. Its types and its check, in a folder of its own that imports nothing from the game.
2. A line in `CONTRACTS`, and the questions of [Make it hold](#make-it-hold).
3. How it looks, as data: [Make it simple to use](#make-it-simple-to-use).
4. Its guide in both languages and a row in the table above.
5. A new field is optional and does not change the version. One that changes its meaning, or a limit narrower than one already released, does.
