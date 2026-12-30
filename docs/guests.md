# Inviting people from outside

*[Español](guests.es.md)*

You can let someone who is not in your office ask the characters you pick for things, from the browser of their phone or computer. They install nothing, create no account and do not see your office: only those characters, and what they asked for.

## Inviting someone

1. **More › Invite.** Pick **Someone from outside** (the other two are for [your offices](my-offices.md)), write who it is for and tick who they may ask. If someone can do several things, leave only the ones you lend.
2. **Copy the link** and send it to them. It is only shown then: the office keeps its fingerprint, not the key.
3. When they ask for something you see it at the top, in the banner of what waits for you: **Do it** or **Not this time**.

They see the result, the character's questions and how it is going on that same page.

| | |
|---|---|
| **What they may ask for** | What those characters can do the day you invite them. If they learn something new later, the guest does not get it until you say so |
| **Who decides** | You, request by request. **Do not ask me** takes that away for someone you trust |
| **How much** | 10 requests a day (1 to 100, with `perDay`), 3 waiting at once |
| **Until when** | Until you close it (**Close**), or a date, with `until`. **New link** makes the one before stop working |

## What they cannot learn about you

Whoever comes in writes whatever they want, so nothing depends on asking an agent to behave. What they ask is done **behind closed doors** ([`server/sealed.js`](../server/sealed.js)):

- **Whoever answers them has nothing of yours.** It starts with no tools (it opens no files, runs no commands, does not reach the internet), without your connections, notes, memory or skills, with no earlier conversation and in an empty folder that is deleted after. It only knows the job you wrote for that character and what that person asked.
- **Only whoever can work like that is lent:** a character you make that works with what they are written (correcting, writing, translating, analysing a text…). One that reads your office, your archive or a source, or that uses your connections, and the ones that are plugins, do not show up when you invite. If you change one you lent so that it uses something of yours, it stops being lent right then.
- **The door is proved, not supposed.** Before it answers anybody, the office measures the Claude Code installed with secrets of lies, and again when its version changes. And for each request, the agent has to state that it started with nothing at hand. If either proof is missing, nothing is delivered. Today only Claude Code can start like this: without it, the request fails and says so.
- **What goes out is a fixed list** ([`server/domain/outside.js`](../server/domain/outside.js)): each kind of guest gets those things and nothing else. No model decides what is told, and nothing anybody writes changes it.

The only thing of yours it could tell is **the job you wrote for that character**: put nothing private there. `node scripts/check-sealed.mjs` shows you that measure.

**Limits:** each person has up to 3 requests that are not over and 10 a day (you change it in their invitation), and what others ask for is done two at a time. When you close an invitation, whatever was asking them something is cancelled; what was already being done ends.

They work on your computer and with your credit. Your yes is for that whole request, also for what the person answers if the character asks them something.

## Reaching it from the internet

The office opens no port. The link works outside when you have an [antenna](sources.md#the-antenna-claude-duet-and-remote-sessions) connected: a relay of yours on the internet that your office connects to from the inside. Without it the link only works on this computer, and the dialog says so.

- The relay has that door (`/g/`) only while somebody is invited, and it needs `https`.
- It hands each call to the office and its answer back; it keeps none. Whoever runs the relay could see them go by: use your own.
- With the office closed, the page says so. A relay of an earlier version does not have this door: update it.

## The API

| Method | Route | What it does |
|---|---|---|
| `GET` | `/v1/invitations` | `{ invitations, asks, offers, outside }`: who you invited, what waits for your yes, what can be lent and whether the link works outside |
| `POST` | `/v1/invitations` | `{ role?: 'me' \| 'mate' \| 'guest', name, grants: [{ character, can: [id] }], place?: { org \| new, projects?, title?, above? }, auto?, perDay?, until? }` → `{ invitation, link, outside }` |
| `PATCH` · `DELETE` | `/v1/invitations/<id>` | Changes a part of it, or deletes it with its requests |
| `POST` | `/v1/invitations/<id>/link` · `/close` | Another link, or closing it |
| `POST` | `/v1/invitations/asks/<id>/accept` · `/decline` | Your answer to a request |

Live, `{ type: "guests" }` arrives: something changed, and whoever may see it asks for it.

## The door, for another way in

`guestDoor(guests)` ([`server/guest-door.js`](../server/guest-door.js)) takes `{ method, path, token, body }` and answers `{ status, type, body }`. It knows nothing of HTTP or of relays: today's two ways in, this computer and the relay, are adapters of a few lines, and an app's would be another one.

| What it is asked | |
|---|---|
| `GET /` | The page, the same for everyone |
| `GET /v1/me` | Their name, whom they may ask for what, how many requests they have left and their own |
| `POST /v1/asks` | `{ character, can, text, ref? }`. With the same `ref`, it is the same request |
| `GET /v1/asks/<id>` | One of theirs |
| `POST /v1/asks/<id>/answer` · `/cancel` | `{ text }` or `{ skip: true }`; or they no longer need it |
| `GET /v1/asks/<id>/files/<n>` | A file of their result: pictures, documents, audio or video |

The key goes in `Authorization: Bearer`, never in an address. A wrong one, a closed one, one that ran out and a path that does not exist answer the same.

The rules are in [`server/domain/guests.js`](../server/domain/guests.js). For the character it is a request like any other: `by.kind` is `guest`, and only the office writes it ([how a character is talked to](characters.md#asking-them-something-and-how-they-answer)).
