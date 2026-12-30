# My offices

*[Español](my-offices.es.md)*

You can have an office on your computer, another on the one at work and as many as you need, and direct them from one. You can also go in to a coworker's, or to the one of someone who lends you a character.

## Connecting two

1. **In the office you want to go in to,** open **More › Invite**, say who is coming in and copy the link.
2. **In yours,** open **More › My offices**, paste the link and give it a name.

Its people show up in your **Contacts**, with the name of their office. You write to them as you do to yours: they ask you, tell you how it is going and give you the result. The work is done there, with the agents and the credit of that office.

## Who can do what

It is always the office that invites who decides, and it can close it whenever it wants:

| Who comes in | Whom they ask | What they see | Your yes |
|---|---|---|---|
| **Me, from another office of mine** | Everyone, and the manager to leave orders for the team | What each project is on and how many things wait for an answer | Not needed (**Ask me first** changes it) |
| **Someone I work with** (your boss, a coworker) | Whoever you pick, if you pick anyone | What [their place in the organization](organizations.md#the-people-and-what-each-one-sees) lets them: above you, what you work on; next to you, which projects are moving. Only in the organization's projects | One request at a time |
| **Someone from outside** | Whoever you pick | Only what they asked for | One request at a time |

Whoever does not have the office opens the same link in their browser and asks from there ([guests](guests.md)).

**Your coworkers join the office at your job** with an invitation each. If you want to ask theirs for things, have them invite you to theirs: everyone decides what they lend.

## What is taken care of
- **Your personal world is not joined to the others.** Whoever comes in is shown separate things, never your office. What they ask is done [behind closed doors](guests.md#what-they-cannot-learn-about-you): whoever answers has none of your files, connections or memory, so there is no way to talk it out of them.
- **A personal project inside one from work** is not shown if the office has it registered as a project of its own.
- **For your boss only to look,** pick no character when you invite them.

- **The “Me” link is you.** Whoever has it puts your agents to work. Do not share it; if it gets out, **Close** or **New link**.
- **Check your employer's rules.** What you ask and what you are given leaves that computer and stays on yours.
- **Only what you write travels.** Nothing another character made, and nothing of your archive, goes to another office, and none of your characters asks there by itself.
- **What is lent to you is not yours to lend.** It does not show up when you invite others.
- **A cut neither loses nor repeats a request.** If the other office goes off, yours keeps trying for a day; if you close yours, it goes on when you open it.
- **Files:** pictures, documents, spreadsheets, audio and video of up to 5 MB arrive. One that runs never travels; you are told it stayed there.

Each office's key is kept in your computer's keychain. For now, the permissions an agent asks for in another office are answered there: here you see how many there are.

## So that it gets there over the internet

The office that invites needs an [antenna](sources.md#the-antenna-claude-duet-and-remote-sessions) with `https`; the one that goes in, nothing. Without an antenna the link only works on that same computer. Whoever runs the relay could see the key and what is asked go by: use one of your own or of your company.

## The API

| Method | Route | What it does |
|---|---|---|
| `GET` | `/v1/peers` | `{ offices }`: each one with `role`, `problem` (`null`, `off`, `closed`), `characters`, `doing` and `waits`. Never its key |
| `POST` | `/v1/peers` | `{ link, name }`: connects one |
| `PATCH` · `DELETE` | `/v1/peers/<id>` | Another name or another link, or disconnecting it |

Its people are asked with `POST /v1/works` and `character: "peer:<office>.<who>"`. `{ type: "peers" }` arrives live when something changes.

The rules are in [`server/domain/peers.js`](../server/domain/peers.js). The way there ([`server/peer-line.js`](../server/peer-line.js)) is a function that takes a call and gives its answer: another way of getting there is another function.
