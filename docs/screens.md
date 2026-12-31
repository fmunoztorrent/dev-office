# The screen of each character, your way

*[Español](screens.es.md)*

What opens when you touch a character is made of blocks: what they did lately, their actions, what they bring you. **✏️**, at the top of that screen, lets you arrange them, on the computer:

- **By hand:** move each block with ↑ and ↓, and choose whether it is in sight, folded or hidden. When a character has several actions, you can say which one comes first, already picked.
- **In your words:** «put their work at the top and fold the actions». The office's model proposes it and you see it in the list; nothing is kept until you press **Save**. It is the only part that uses a model, and only when you press **Propose**.

On a phone the screen is how you left it; it is arranged on the computer.

- **It is yours.** It is kept apart from what the character brings, in your office's database: no update touches it. If an update brings a new block, it shows up where its maker put it.
- **It can be undone.** *Undo the last change* goes back up to 10 times, and *As it came* returns to the original.
- **What waits for you is never hidden.** Questions, permissions and what is going on can be moved, not folded or hidden.
- **Each character has their own,** also two characters of the same plugin.

A newcomer who comes in for a task has no screen of their own to arrange, nor does a plugin that draws its own and does not say its blocks (today, the product owners).

## In your plugin

A plugin without a dialog of its own needs nothing: the game draws its screen and it can already be arranged. One that draws its own does three things:

1. **Says its blocks** in `plugin.json`, up to 12:

   ```json
   "screen": { "blocks": [
     { "id": "inbox", "label": { "en": "What came in", "es": "Lo que llegó" } },
     { "id": "approve", "label": { "en": "To approve", "es": "Por aprobar" }, "keep": true },
     { "id": "history", "label": { "en": "Before", "es": "Antes" }, "folded": true }
   ] }
   ```

2. **Marks each one** where it draws it: `data-block="inbox"`. Blocks change places with the others that have the same parent; what is not marked does not move.
3. **Calls `ctx.screen?.dress(root, slug)`** after drawing. The game puts them in order and adds the button in the head (`.brief-head`).

| Field | What it says |
|---|---|
| `id`, `label` | Which one it is (it never changes between versions) and what it is called, up to 40 letters |
| `keep` | Something waits for the user here, or they allow something: it can only be moved |
| `folded` | It comes folded |
| `folds: false` | It makes no sense folded: a tab, like those of the YouTube researcher |

`ctx.screen?.blocks(slug)` gives the blocks in the user's order with their `state` (`shown`, `folded` or `hidden`), or `null` when they have not changed anything. Sofía uses it to open on the tab you put first.

## The contract

It is in [`public/sdk/screen.js`](../public/sdk/screen.js), with its types in `screen.d.ts`: `checkScreen` looks at what a character declares, `checkLayout` at what is yours, and `arrange` puts them together. A layout only names blocks: `{ order, hidden, folded, main }`. It carries no content, so it can neither change what a character does nor give them a permission. A block that is gone is ignored, and a screen is never left empty.

| Method | Route | What it does |
|---|---|---|
| `GET` | `/v1/screens` | The ones you changed |
| `GET` | `/v1/screens/<character>` | One: `{ blocks: [{ id, label, state, keep? }], mains, main, yours, undo }` |
| `PUT` | `/v1/screens/<character>` | `{ order, hidden, folded, main }`, `{ undo: true }` or `{ original: true }` |
| `POST` | `/v1/screens/<character>/propose` | `{ text }`: how it would be. It keeps nothing |

`<character>` is the id in `GET /v1/characters`. Live, `{ type: "screens" }` arrives when one changes. The rules are in [`server/domain/layouts.js`](../server/domain/layouts.js), over a [repository](internals.md#the-layers): where they are kept can change without touching them.
