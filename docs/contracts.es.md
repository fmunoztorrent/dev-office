# Contratos

[English](contracts.md) · **Español** · [Documentación](README.es.md)

La oficina crece con piezas que hace otra gente: personajes, plugins, motores, temas, cuerpos 3D y fuentes de datos. Cada una se enchufa por un contrato, y el juego no conoce a ninguna por su nombre. Esta guía dice qué tiene que cumplir un contrato para que eso siga siendo cierto, y los pasos que se repiten cada vez.

## Los que hay

| Pieza | Su contrato | Su revisión |
|---|---|---|
| Un personaje | `character-sdk/` ([guía](characters.es.md)) | `checkCharacter` |
| Un personaje hecho sobre otro | `server/domain/layers.js` ([guía](space.es.md#uno-sobre-otro)) | `checkCharacter`, de los dos juntos |
| Lo que dice otra oficina | `server/domain/peers.js` ([guía](my-offices.es.md)) | `readRoom`, `readAsk`, `readLink` |
| Pedirle algo a cualquiera de ellos, y cómo contesta | `character-sdk/talk.js` ([guía](characters.es.md#pedirle-algo-y-cómo-contesta)) | `checkRequest` · `checkMessage` |
| Una organización | `server/domain/orgs.js` ([guía](organizations.es.md)) | `checkOrg` |
| La pantalla de un personaje, y cómo la quieres | `public/sdk/screen.js` ([guía](screens.es.md)) | `checkScreen` · `checkLayout` |
| Una app | `character-sdk/app.js` ([guía](apps.es.md)) | `checkApp` |
| Una invitación, y la puerta por la que se entra | `server/domain/guests.js` · `server/guest-door.js` ([guía](guests.es.md)) | `checkInvite` · `test/guests.test.js` |
| Dónde guarda sus cosas el dominio | `server/domain/repository.js` ([las capas](internals.es.md#las-capas)) | `checkRepository` |
| Lo que puede hacer cada uno, y ponerlos uno tras otro | `public/sdk/abilities.js` ([guía](capabilities.es.md)) | `checkCard` · `checkFlow` |
| Un plugin | `plugin-sdk/` ([guía](plugins.es.md)) | `dev-team-office plugins check` |
| Un personaje con código, antes de escribirse | `PLAN` y `needs` ([guía](characters.es.md#cuando-una-receta-no-alcanza)) | `checkPlan` · `checkNeeds` |
| Un motor o un tema | `public/sdk/` ([guía](engines.es.md)) | `dev-team-office engines check` · `themes check` |
| Un cuerpo 3D | `public/sdk/body.js` ([guía](bodies.es.md)) | `checkBody` |
| Quien dibuja, al hablar con el juego | `host` y la escena, en `public/sdk/` ([guía](rendering.es.md)) | `test/addons.test.js` · `scripts/check-renderer.mjs` |
| Lo que te aconseja, como lo contesta el modelo | `server/advice.js` ([guía](characters.es.md#quien-te-aconseja-antes-de-que-salga)) | `readAdvice` · `test/advice.test.js` |
| Lo que eliges, de una pantalla a otra | `public/carried.js`, `prefs` en `server/store.js` ([guía](settings.es.md#lo-que-va-contigo)) | `test/carried.test.js` |
| La voz que una app le trae a la página | `globalThis.officeVoice`, en `public/voice.js` ([guía](usage.es.md#hablar-en-voz-alta)) | `test/voice.test.js` |
| Un tipo de fuente de datos | `checkSource`, de `plugin-sdk/` ([guía](sources.es.md)) | la misma |

Todos tienen lo mismo: un número de versión, sus tipos (`index.d.ts`), una revisión que contesta en palabras, su guía en los dos idiomas y sus tests.

## Que aguante

Pregúntate esto de cada contrato, puerto o conector, nuevo o cambiado. Cada fila tiene un ejemplo para copiar.

| Pregunta | Qué se hace | Dónde está hecho |
|---|---|---|
| ¿Y si llega dañado? | La revisión dice qué está mal y nunca lanza un error. Se compara sólo un texto con una expresión, y una clave se busca con `Object.hasOwn` | Una línea en `CONTRACTS` ([`test/contracts.test.js`](../test/contracts.test.js)): prueba tu documento con cientos de daños |
| ¿Y si nunca contesta? | Un tiempo máximo que pone la oficina. Avisar con una señal no basta: hay que dejar de esperar | `Sources.read` ([`server/sources.js`](../server/sources.js)) |
| ¿Y si llega demasiado? | Un tope para todo lo que se acumula, y lo que pasa al llegar a él: juntar, descansar o rechazar, siempre dicho | `LIMITS` ([`server/kernel.js`](../server/kernel.js)) |
| ¿Y si la oficina se reinicia? | Lo que todavía no se atendió está en la base, no en la memoria | La cola de eventos del kernel |
| ¿Y si falla a medias? | Nada queda como hecho, se reintenta, y la falla es de esa pieza: la oficina sigue | `run` del kernel |
| ¿Y si lo cambian? | Lo que recuerda va con lo que es, nunca con su posición en una lista | La memoria de `new` |
| ¿Quién lo permite? | Un permiso por puerto, revisado cada vez que se usa. Lo que se lee es un dato, nunca una orden | `needsOf` |
| ¿Gasta? | El mismo tope vale también para las pruebas | `thinks` |
| ¿Funciona de verdad? | Un test con la oficina entera, no sólo con piezas de mentira | «todos los puertos con la oficina de verdad» ([`test/kernel.test.js`](../test/kernel.test.js)) |

## Que sea simple de usar

Una pieza que trae otra persona tiene que sentirse parte del juego. Por eso **la interfaz también es del contrato**: la pieza dice qué es y qué hace, y el juego la dibuja, siempre igual.

1. **Una pantalla, una acción.** Di cuál es en una frase. Es el único botón con color, y su texto empieza con un verbo.
2. **Decide tú lo que casi todos contestarían igual.** Se pregunta sólo lo que nadie más puede saber. Lo demás trae su valor y queda plegado.
3. **En un celular se mira y se actúa.** Botones grandes en vez de formularios. Configurar y conectar cuentas es del computador; dar permisos también, salvo los de alguien que contratas, a la vista enteros antes de tu sí.
4. **Primero lo que recibes, después cómo funciona.** El detalle va plegado, al final.
5. **Nada de palabras de programador** a la vista: ni un campo, ni un id, ni un formato.
6. **Lo que autorizas nunca se esconde** cuando estás por autorizarlo.

Lo que cada contrato pide:

| Pieza | Qué dice | Límite |
|---|---|---|
| Un personaje | `action`: su botón. `inputs`: sus preguntas; con `value` quedan plegadas | 28 letras; 3 preguntas a la vista y 6 en total (`INTERFACE`) |
| | Lo que recibes de él no se escribe: sale de sus pasos (`givesOf`), así nunca promete otra cosa | |
| Cualquier personaje, mientras trabaja | En qué va, una pregunta, lo que entrega o por qué no pudo: la misma tarjeta para todos | 1 pregunta a la vez, 2 a 4 respuestas (`TALK`) |
| Para qué trabaja alguien | Su épica o la tarea que pediste, bajo lo que hace; si nadie lo dijo, nada | 32 letras (`WHY_MAX`) |
| Un motor con su propia interfaz | Dónde va cada botón: `place` en `host.ui.state().actions` | 1 principal (`main`), 3 a la vista (`sight`) y el resto tras un solo «Más» (`more`) |
| Un plugin | `actions` en `plugin.json`: lo que se le puede pedir, en palabras | El juego las dibuja como opciones, sobre un solo botón: enviar |
| | `needs`: lo que tienes que poner tú en el computador | 3 claves, 3 programas y 5 sitios (`NEEDS`) |

## Antes de subir

1. `npm test`, y mira la pantalla que cambiaste en un celular (402 × 874) y en un computador (1280 × 800), en los dos idiomas.
2. Haz el commit con los archivos por su nombre.
3. **Prueba ese commit como quien lo clona:**

   ```bash
   node scripts/clean-check.mjs
   ```

   Corre los tests en una copia que tiene sólo lo que lleva el commit. Un archivo que olvidaste agregar falla ahí, no en el computador de otra persona. Con `--beside <carpeta>` le pone al lado una carpeta que tus tests buscan.
4. **Lee tu mensaje junto al código:** cada línea dice algo que el commit hace de verdad.

## Un contrato nuevo

1. Sus tipos y su revisión, en su propia carpeta y sin importar nada del juego.
2. Una línea en `CONTRACTS`, y las preguntas de [Que aguante](#que-aguante).
3. Cómo se ve, con datos: [Que sea simple de usar](#que-sea-simple-de-usar).
4. Su guía en los dos idiomas y una fila en la tabla de arriba.
5. Un campo nuevo es opcional y no cambia la versión. Uno que cambia de significado, o un límite más estrecho que uno ya publicado, sí.
