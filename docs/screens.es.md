# La pantalla de cada personaje, a tu manera

*[English](screens.md)*

Lo que se abre al tocar a un personaje está hecho de bloques: lo último que hizo, sus acciones, lo que te entrega. **✏️**, arriba en esa pantalla, te deja ordenarlos, en el computador:

- **A mano:** mueve cada bloque con ↑ y ↓, y elige si está a la vista, plegado o escondido. Si el personaje tiene varias acciones, puedes decir cuál va primero, ya elegida.
- **Con tus palabras:** «pon sus trabajos arriba y pliega las acciones». El modelo de la oficina lo propone y lo ves en la lista; nada se guarda hasta que aprietas **Guardar**. Es lo único que usa un modelo, y sólo cuando aprietas **Proponer**.

En el celular la pantalla está como la dejaste; se ordena en el computador.

- **Es tuya.** Se guarda aparte de lo que trae el personaje, en la base de tu oficina: ninguna actualización la toca. Si una trae un bloque nuevo, aparece donde lo puso quien lo hizo.
- **Se puede deshacer.** *Deshacer lo último* vuelve hasta 10 veces atrás, y *Como venía* vuelve al original.
- **Lo que te espera nunca se esconde.** Las preguntas, los permisos y lo que está en marcha se pueden mover, no plegar ni esconder.
- **Cada personaje tiene la suya,** también dos personajes del mismo plugin.

Alguien nuevo que entra por una tarea no tiene una pantalla propia que ordenar, y tampoco un plugin que dibuja la suya y no dice sus bloques (hoy, las product owners).

## En tu plugin

Un plugin sin diálogo propio no necesita nada: el juego dibuja su pantalla y ya se puede ordenar. Uno que dibuja la suya hace tres cosas:

1. **Dice sus bloques** en `plugin.json`, hasta 12:

   ```json
   "screen": { "blocks": [
     { "id": "inbox", "label": { "en": "What came in", "es": "Lo que llegó" } },
     { "id": "approve", "label": { "en": "To approve", "es": "Por aprobar" }, "keep": true },
     { "id": "history", "label": { "en": "Before", "es": "Antes" }, "folded": true }
   ] }
   ```

2. **Marca cada uno** donde lo dibuja: `data-block="inbox"`. Los bloques cambian de lugar con los otros que tienen el mismo padre; lo que no está marcado no se mueve.
3. **Llama a `ctx.screen?.dress(root, slug)`** después de dibujar. El juego los ordena y agrega el botón en el encabezado (`.brief-head`).

| Campo | Qué dice |
|---|---|
| `id`, `label` | Cuál es (no cambia nunca entre versiones) y cómo se llama, hasta 40 letras |
| `keep` | Aquí algo espera al usuario, o se permite algo: sólo se puede mover |
| `folded` | Viene plegado |
| `folds: false` | No tiene sentido plegado: una pestaña, como las de la investigadora de YouTube |

`ctx.screen?.blocks(slug)` da los bloques en el orden del usuario con su `state` (`shown`, `folded` o `hidden`), o `null` si no cambió nada. Sofía lo usa para abrir en la pestaña que pusiste primero.

## El contrato

Está en [`public/sdk/screen.js`](../public/sdk/screen.js), con sus tipos en `screen.d.ts`: `checkScreen` revisa lo que declara un personaje, `checkLayout` lo que es tuyo, y `arrange` los junta. Lo tuyo sólo nombra bloques: `{ order, hidden, folded, main }`. No lleva contenido, así que no puede cambiar lo que hace un personaje ni darle un permiso. Un bloque que ya no está se ignora, y una pantalla nunca queda vacía.

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/v1/screens` | Las que cambiaste |
| `GET` | `/v1/screens/<personaje>` | Una: `{ blocks: [{ id, label, state, keep? }], mains, main, yours, undo }` |
| `PUT` | `/v1/screens/<personaje>` | `{ order, hidden, folded, main }`, `{ undo: true }` u `{ original: true }` |
| `POST` | `/v1/screens/<personaje>/propose` | `{ text }`: cómo quedaría. No guarda nada |

`<personaje>` es el id de `GET /v1/characters`. En vivo llega `{ type: "screens" }` cuando cambia una. Las reglas están en [`server/domain/layouts.js`](../server/domain/layouts.js), sobre un [repositorio](internals.es.md#las-capas): dónde se guardan puede cambiar sin tocarlas.
