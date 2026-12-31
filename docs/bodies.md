# 3D bodies: your own character

*[Español](bodies.es.md)*

A character of the office can wear a 3D model you made. This page is the contract: what the file must have, what the office does with it, and how a graphics engine draws it.

## Bringing one in

1. **Make it.** The easiest way is [VRoid Studio](https://vroid.com/en/studio), which is free and exports `.vrm`. Blender, Mixamo and others work too.
2. **Import it** on the computer where your office runs: ⚙ › Company › Characters › **3D body** › **Import…**. The same field is in the card of [the characters that work for you](characters.md).
3. **Save.** An engine that draws 3D bodies shows it at once; the others keep the office's drawing.

From a terminal:

```bash
dev-team-office bodies check my-character.vrm
dev-team-office bodies add my-character.vrm --role backend
```

`check` needs no office: it says whether the file can be used and, if not, everything that is missing.

## What the file must have

| | Required | |
|---|---|---|
| **Format** | One binary glTF 2.0: `.vrm` (1.0 or 0.x) or `.glb` | Everything inside. No Draco or other compression |
| **Skeleton** | The 15 bones below | In a `.vrm`, the ones it declares. In a `.glb`, by name: VRM's, Mixamo's (`mixamorig:LeftForeArm`) or the usual ones (`upperarm_l`) |
| **Mesh** | Tied to the bones (a skin with weights) | |
| **Pose** | Standing, arms out (T or A) | Its own animations are not used: the office moves it |
| **Textures** | PNG or JPEG | |
| **Faces** | Optional: blink, talk, happy, sad | In a `.vrm`, its expressions. In a `.glb`, shapes called `blink`, `mouthOpen`, `smile`, `sad` |

The bones: `hips`, `spine`, `head` and, on each side (`left…`, `right…`), `UpperArm`, `LowerArm`, `Hand`, `UpperLeg`, `LowerLeg` and `Foot`. If it has them, `chest`, `upperChest`, `neck`, shoulders, toes and eyes are known too.

Any height will do: everyone is drawn at a person's size.

### How much it can weigh

| | Light | At most |
|---|---|---|
| File | 10 MB | 20 MB |
| Triangles | 30,000 | 70,000 |
| Largest texture | 2048 px | 4096 px |
| Materials | 8 | 32 |
| Bones | 128 | 512 |

Over «light» it works, and the office tells you a phone will feel it. Over «at most» it is refused.

### What is not used

The swing of hair and clothes, its own animations, the outline and toon shading of its materials (their colors and textures are), and fingers one by one.

## Whose it is

A `.vrm` says who made it, its license and who may use it. The office shows it next to the name, and decides nothing for you: check it before you use someone else's.

**The file stays on your computer,** in `bodies/`, next to the office's database. A character exported as JSON carries only the file's fingerprint: whoever imports it sees the body if they have the same file, and the office's drawing if not. A remote viewer of your office receives it to draw it, as the rest of the game.

## For an engine

A character's `cfg.body` is an id or `null`. The engine asks the kit for it:

```js
const body = await host.kit.openBody(actor.cfg.body); // null: this office does not have it
if (body) {
  body.about.bones.leftHand;          // which node of the glTF is each bone
  body.about.front;                   // 1: it looks at +z; -1: at -z
  body.about.tall;                    // its height, in its own units
  body.about.faces.blink;             // [{ mesh, target, weight }]
  body.gltf;                          // the file's JSON
  body.read(accessor);                // { array, size, count, normalized }
  body.image(index);                  // { bytes, type }
}
```

- It is already checked: the 15 bones are there, hang from each other, and nothing points outside of the file.
- Draw the usual person until it arrives, and whenever it is `null`.
- Keep what you made of it by its id: several people can wear the same one.
- An engine that does not draw bodies does nothing: the rest of `cfg` is always there.

The contract is `public/sdk/body.js` (its types, `body.d.ts`): plain JavaScript without dependencies, so your own tools can use the same `checkBody(bytes)`. `BODY_SDK` is its version.

## What it answers

`checkBody` gives `{ ok, errors, warnings, about }`. Each problem has a `code`:

| Error | Why |
|---|---|
| `format` · `broken` | It is not a binary glTF 2.0 · damaged, or it points outside of its bytes |
| `outside` · `extension` | It needs other files · or something the office cannot open |
| `bones` (`missing`) · `twice` · `chain` | Bones are missing · two are the same · one does not hang from the one it should |
| `skin` · `standing` · `picture` | The mesh does not follow the bones · it is not upright · a texture is not PNG or JPEG |
| `bytes` · `triangles` · `texture` · `materials` · `joints` | It is over the most (`is`, `most`) |

Warnings: the same five weights over «light», `arms` (they are not out), `face` (it cannot blink) and `springs` (hair that will not swing).
