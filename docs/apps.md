# Apps

**English** · [Español](apps.es.md) · [Documentation](README.md)

An app is something you open on your phone that is **not a character**: you answer a few questions, press one button and get a result in the format you want. Behind it, one or several of your characters may work one after another.

| | A character | An app |
|---|---|---|
| Is in the office | Yes, with a desk | No |
| Starts by itself | It can (the time, something new) | Never: you press its button |
| Has code | It can ([plugins](plugins.md)) | No. What needs code is done by a character it asks |

## Using one

More › **Apps** 📱. Two come with the office: *What waits for me* and *Ask the team*.

1. **Allow it.** The first time, it says what it does and what it needs. Turning it on allows that and nothing else.
2. **Answer and press its button.** You can close it: it goes on by itself.
3. **It tells you** when it needs your yes, when a character has a question, and when the result is ready.

If a step fails, what was done is kept and you go on from there. A request that was being sent when the office closed is not sent twice: the app stops and says so.

## Creating one

Apps › **Create an app**, and say it: what you will give it, who works and how you want the result.

> I give it a topic, Lupe looks into it, Tomás writes the post, and you show it to me before keeping it.

The office shows what it does and what you would allow, before turning it on. If nobody can do a part, it says which character to create first. Change it later by talking (on the computer). One that came with the office is never overwritten: your changes go on top, and *Leave it as it came* takes them off.

## The recipe

An app is JSON, checked by `checkApp` (`character-sdk/app.js`). `GET /v1/apps/sdk` gives the whole reference.

```json
{
  "sdk": 1, "id": "topic-to-post", "version": "1.0.0", "icon": "✍️",
  "name": "From topic to post", "action": "Write it",
  "asks": [{ "id": "topic", "type": "text", "label": "About what?" }],
  "does": [
    { "do": "ask", "to": "crew:lupe", "text": "Look into {topic}" },
    { "do": "check", "text": "Shall I go on with this?" },
    { "do": "write", "ask": "A short post with this:\n{last}" }
  ],
  "gives": { "as": "text", "like": "three paragraphs, no hashtags" }
}
```

- **`asks`**: `text`, `long`, `number`, `date` or `choice`. Up to three required; the rest have a `value` or are `optional`, and stay folded.
- **`does`**: the steps, in order. `{topic}` is an answer and `{last}` what the step before left. `when` skips a step.
- **`gives`**: `text`, `list` or `table`. With `fields`, each value is checked by its type; a link that is not `https` is left out. If the result cannot be put in the format, you get it as it was delivered, and the app says so.

| Step | What it does | What you allow |
|---|---|---|
| `ask` | Asks a character for work | That character |
| `write` | The office's model writes | The model |
| `read` · `office` · `search` | A source, the state of the office, the archive | Each one |
| `keep` · `first` | Filters and trims a list | Nothing |
| `check` | Shows it to you and waits | Nothing |
| `save` | Keeps it in the archive | Saving |
| `team` | Work for the team, **after you read it** | Giving work |

## From another program

```bash
curl -X POST http://127.0.0.1:4317/v1/apps/topic-to-post/run -H 'content-type: application/json' -d '{"answers":{"topic":"cats"}}'
curl http://127.0.0.1:4317/v1/app-runs/<id>     # its status, its steps and, at the end, its result
```

Those who are looking get `{ type: "apps" }` and `{ type: "app-run", run }`.

## Limits

- The steps go one after another, never at the same time.
- An app does not start by itself, and [people from outside](guests.md) cannot use it.
- 60 apps, 12 steps, 3 runs going at once in each app.
- The rules are in `server/domain/apps.js`, over ports: where it is stored and who does the work can be changed without touching them.
