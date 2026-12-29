# Inviting people from outside

*[Español](guests.es.md)*

You can let someone who is not in your office ask the characters you pick for things, from the browser of their phone or computer. They install nothing, create no account and do not see your office: only those characters, and what they asked for.

## Inviting someone

1. **More › Invite.** Write who it is for and tick who they may ask. If someone can do several things, leave only the ones you lend.
2. **Copy the link** and send it to them. It is only shown then: the office keeps its fingerprint, not the key.
3. When they ask for something you see it at the top, in the banner of what waits for you: **Do it** or **Not this time**.

They see the result, the character's questions and how it is going on that same page.

| | |
|---|---|
| **What they may ask for** | What those characters can do the day you invite them. If they learn something new later, the guest does not get it until you say so |
| **Who decides** | You, request by request. **Do not ask me** takes that away for someone you trust |
| **How much** | 10 requests a day (1 to 100, with `perDay`), 3 waiting at once |
| **Until when** | Until you close it (**Close**), or a date, with `until`. **New link** makes the one before stop working |

**What abilities you give them:** the ones of the characters you make. [A recipe](characters.md) or [a plugin](plugins.md) with its `actions` is in the list by itself; there is nothing else to program to lend it.

**They work on your computer, with your agents and your credit.** What a guest writes comes from outside: pick characters that do one definite thing, and not one that has at hand something you would not show that person. The agent is told that whoever asks is from outside, but a warning is not a cage. Your yes is for that whole request, also for what the person answers if the character asks them something.

## Reaching it from the internet

The office opens no port. The link works outside when you have an [antenna](sources.md#the-antenna-claude-duet-and-remote-sessions) connected: a relay of yours on the internet that your office connects to from the inside. Without it the link only works on this computer, and the dialog says so.

- The relay has that door (`/g/`) only while somebody is invited, and it needs `https`.
- It hands each call to the office and its answer back; it keeps none. Whoever runs the relay could see them go by: use your own.
- With the office closed, the page says so. A relay of an earlier version does not have this door: update it.

## The API

| Method | Route | What it does |
|---|---|---|
| `GET` | `/v1/invitations` | `{ invitations, asks, offers, outside }`: who you invited, what waits for your yes, what can be lent and whether the link works outside |
| `POST` | `/v1/invitations` | `{ name, grants: [{ character, can: [id] }], auto?, perDay?, until? }` → `{ invitation, link, outside }` |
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
| `POST /v1/asks` | `{ character, can, text }` |
| `POST /v1/asks/<id>/answer` · `/cancel` | `{ text }` or `{ skip: true }`; or they no longer need it |
| `GET /v1/asks/<id>/files/<n>` | An image of their result |

The key goes in `Authorization: Bearer`, never in an address. A wrong one, a closed one, one that ran out and a path that does not exist answer the same.

The rules are in [`server/domain/guests.js`](../server/domain/guests.js). For the character it is a request like any other: `by.kind` is `guest`, and only the office writes it ([how a character is talked to](characters.md#asking-them-something-and-how-they-answer)).
