# Qué puede hacer cada personaje

[English](capabilities.md) · **Español** · [Documentación](README.es.md)

Cada personaje dice qué sabe hacer en una **tarjeta**, y la tarjeta es igual para todos: alguien del equipo, la persona de un plugin o un personaje hecho de datos. Con ella, un programa (un motor, una app, otro agente) puede ponerlos a trabajar uno tras otro sin conocer a ninguno por su nombre.

El contrato está en [`public/sdk/abilities.js`](../public/sdk/abilities.js), con sus tipos en `abilities.d.ts`.

## La tarjeta

```json
{
  "v": 1, "id": "plugin:social-media", "name": "Tomás", "icon": "📣", "kind": "persona",
  "does": "Prepara los posts de tus redes",
  "agent": { "name": "marketing", "harness": "claude-code" },
  "ready": true, "reason": "",
  "can": [{ "id": "draft", "label": "Escribir un post", "takes": ["article", "image"], "makes": "post", "words": false, "max": 1, "door": "work" }]
}
```

| Campo | Qué dice |
|---|---|
| `id` | A quién se le pide |
| `does` | Qué hace, en una línea |
| `agent` | Qué agente pone las manos. `null`: el del proyecto al que vaya |
| `ready`, `reason` | Si se le puede pedir ahora y, si no, por qué |
| `can` | Lo que sabe hacer. Vacío: no se le pide directo (al equipo se le pide por el manager) |

Y cada cosa que sabe hacer:

| Campo | Qué dice |
|---|---|
| `id`, `label` | Cómo se pide y qué escribir en su botón. Un `id` vacío: basta con tus palabras |
| `takes` | Los tipos de resultado de los que puede partir. `["*"]`: cualquiera. `[]`: ninguno |
| `makes` | El tipo de resultado que deja para el siguiente. `null`: nada de qué seguir |
| `words` | Si hace falta que escribas algo |
| `max` | Cuántos puede hacer de una vez |
| `door` | `work`: se sigue como un trabajo. `brief`: el manager lo reparte y se sigue en la pizarra |

**Nadie escribe su tarjeta.** Sale de lo que el personaje ya declara: las `actions` de su [`plugin.json`](plugins.es.md) o su [receta](characters.es.md). Para que sepa hacer algo más, agrégalo ahí y aparece en todas partes.

## Uno tras otro

Dos pasos calzan cuando lo que deja el primero (`makes`) es algo que el segundo toma (`takes`). Revisa la cadena entera antes de empezar:

```js
checkFlow([
  { character: 'plugin:social-media', can: 'draft', text: 'El lanzamiento del viernes' },
  { character: 'plugin:graphic-design', can: 'post' },
], cards); // → { ok, errors }: cada error dice qué paso y qué cambiar
```

Son 8 pasos como máximo. `nextOf(cards, 'post')` dice quién puede seguir desde un post.

## Desde un motor: `host.cast`

| Función | Qué hace |
|---|---|
| `list()` | Las tarjetas. Vacío hasta que contesta la oficina: vuelve a dibujar cuando avise `on` |
| `next(tipo)` | Quién puede seguir desde un resultado de ese tipo |
| `check(pasos)` | Si una cadena calza, antes de empezar |
| `ask({ character, can, text, count, from })` | Lo pide de verdad. Con `from`, parte de un trabajo terminado |
| `jobs()` | Lo que se ha pedido y cómo va: `working`, `asking`, `done`, `failed` o `cancelled` |
| `open(id)` | Abre el diálogo del juego para ese trabajo: su pregunta o su resultado |
| `on(fn)` | Avisa cuando algo cambia. Devuelve cómo dejar de escuchar |

Una app de cadenas, completa:

```js
const { cast } = host;
let steps = [], at = 0, job = null;

async function start(list) {            // al apretar «Empezar»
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
  if (j?.status === 'asking') show('Tiene una pregunta', () => cast.open(j.id));
  if (j?.status === 'done' && at < steps.length) next();
});
```

Lo que cuida el juego, para que ningún motor pueda equivocarse:

- **Nada parte solo.** El primer pedido necesita que acabes de apretar algo: hace trabajar a un agente de verdad, y gasta.
- **Una cadena tiene fin:** 8 pasos.
- **Sus preguntas y permisos se contestan en el juego** (`open`), nunca en la app.
- **La cadena vive en la pantalla.** Si se cierra, el paso en curso termina igual y queda en la oficina, pero el siguiente no parte solo.

## Desde otro programa

| Para | Pide |
|---|---|
| Las tarjetas | `GET /v1/characters` → `cards` |
| Pedir algo | `POST /v1/works` con `{ character, action, text, count }` |
| Seguir desde un resultado | Lo mismo, con `source: { "work": "w-…" }` |
| Ver cómo va | `GET /v1/works/<id>` |

Un agente usa `list_characters`, `ask_character` (con `from`) y `follow_request` ([MCP](mcp.es.md)).

## Para qué trabaja cada uno

Además de lo que hace, cada persona dice **para qué**: la épica de la que es parte su trabajo (una orden de la empresa, una rutina, el encargo del que salió) o, sin una, la tarea que pediste. Son 32 letras como máximo y va bajo su badge: `✏️ cart.js` y, abajo, `→ Pagos con tarjeta`.

- Sale de lo que la oficina ya sabe, sin un modelo ([`public/why.js`](../public/why.js)). Si dijiste el motivo («… para que se vea bien en el celular»), es eso.
- Si nadie lo dijo, no aparece nada. Nunca se inventa.
- Un motor lo recibe en la escena, en el campo `why` de cada actor ([dibujo](rendering.es.md#un-actor)).
