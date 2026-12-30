# Invitar a personas de afuera

*[English](guests.md)*

Puedes dejar que alguien que no está en tu oficina les pida cosas a los personajes que tú elijas, desde el navegador de su celular o de su computador. No instala nada, no crea una cuenta y no ve tu oficina: sólo a esos personajes, y lo que esa persona pidió.

## Invitar a alguien

1. **Más › Invitar.** Elige **Alguien de afuera** (las otras dos son para [tus oficinas](my-offices.es.md)), escribe para quién es y marca a quién le puede pedir. Si alguien sabe hacer varias cosas, deja sólo las que prestas.
2. **Copia el enlace** y mándaselo. Se muestra sólo en ese momento: la oficina guarda su huella, no la clave.
3. Cuando pida algo, lo ves arriba, en el cartel de lo que te espera: **Que lo haga** o **Esta vez no**.

El resultado, las preguntas del personaje y cómo va los ve en su misma página.

| | |
|---|---|
| **Qué puede pedir** | Lo que esos personajes saben hacer el día que lo invitas. Si después aprenden algo nuevo, no lo recibe hasta que tú lo digas |
| **Quién decide** | Tú, pedido por pedido. **No preguntarme** lo quita para una persona de confianza |
| **Cuánto** | 10 pedidos al día (de 1 a 100, con `perDay`), 3 esperando a la vez |
| **Hasta cuándo** | Hasta que la cierres (**Cerrar**), o una fecha, con `until`. **Enlace nuevo** deja sin efecto el anterior |

## Qué no puede saber de ti

Quien entra escribe lo que quiera, así que nada depende de pedirle a un agente que se porte bien. Lo que pide se hace **a puerta cerrada** ([`server/sealed.js`](../server/sealed.js)):

- **Quien le responde no tiene nada tuyo.** Parte sin herramientas (no abre archivos, no corre comandos, no llega a internet), sin tus conexiones, notas, memoria ni skills, sin ninguna conversación anterior y en una carpeta vacía que después se borra. Sólo conoce el trabajo que le escribiste a ese personaje y lo que esa persona pidió.
- **Sólo se presta quien puede trabajar así:** un personaje que hagas tú y que trabaje con lo que le escriben (corregir, redactar, traducir, analizar un texto…). Uno que lee tu oficina, tu archivo o una fuente, o que usa tus conexiones, y los que son plugins, no aparecen al invitar. Si cambias uno prestado para que use algo tuyo, deja de estar prestado en ese momento.
- **La puerta se prueba, no se supone.** Antes de contestarle a nadie, la oficina mide el Claude Code instalado con secretos de mentira, y otra vez cuando cambia de versión. Y en cada pedido, el agente tiene que declarar que partió sin nada a mano. Si falta cualquiera de las dos pruebas, no se entrega nada. Hoy sólo Claude Code sabe partir así: sin él, el pedido falla y lo dice.
- **Lo que sale es una lista fija** ([`server/domain/outside.js`](../server/domain/outside.js)): cada tipo de invitado recibe esos datos y ninguno más. Ningún modelo decide qué se cuenta, y lo que alguien escriba no lo cambia.

Lo único tuyo que puede llegar a contar es **el trabajo que le escribiste a ese personaje**: no pongas ahí nada privado. Con `node scripts/check-sealed.mjs` ves esa medición tú.

**Topes:** cada persona tiene hasta 3 pedidos sin terminar y 10 al día (se cambia en su invitación), y lo que piden otros se hace de a dos a la vez. Al cerrar una invitación, lo que le estaba preguntando algo se cancela; lo que ya se estaba haciendo termina.

Trabajan en tu computador y con tu saldo. Tu sí vale para ese pedido entero, también para lo que la persona conteste si el personaje le pregunta algo.

## Para que llegue desde internet

La oficina no abre ningún puerto. El enlace sirve afuera cuando tienes conectada una [antena](sources.es.md#la-antena-claude-duet-y-las-sesiones-remotas): un relevo tuyo en internet al que tu oficina se conecta desde adentro. Sin ella, el enlace sólo funciona en este computador, y el diálogo lo dice.

- El relevo tiene esa puerta (`/g/`) sólo mientras haya alguien invitado, y necesita `https`.
- Pasa cada llamada a la oficina y devuelve su respuesta; no guarda ninguna. Quien administra el relevo podría verlas pasar: usa el tuyo.
- Con la oficina apagada, la página lo dice. Un relevo de una versión anterior no tiene esta puerta: actualízalo.

## La API

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/v1/invitations` | `{ invitations, asks, offers, outside }`: a quién invitaste, lo que espera tu sí, lo que se puede prestar y si el enlace sirve afuera |
| `POST` | `/v1/invitations` | `{ role?: 'me' \| 'mate' \| 'guest', name, grants: [{ character, can: [id] }], place?: { org \| new, projects?, title?, above? }, auto?, perDay?, until? }` → `{ invitation, link, outside }` |
| `PATCH` · `DELETE` | `/v1/invitations/<id>` | Cambia una parte, o la borra con sus pedidos |
| `POST` | `/v1/invitations/<id>/link` · `/close` | Otro enlace, o cerrarla |
| `POST` | `/v1/invitations/asks/<id>/accept` · `/decline` | Tu respuesta a un pedido |

En vivo llega `{ type: "guests" }`: algo cambió, y quien pueda verlo lo pide.

## La puerta, para otra forma de entrar

`guestDoor(guests)` ([`server/guest-door.js`](../server/guest-door.js)) recibe `{ method, path, token, body }` y contesta `{ status, type, body }`. No sabe de HTTP ni de relevos: los dos caminos de hoy, este computador y el relevo, son adaptadores de unas pocas líneas, y el de una app sería otro.

| Lo que pide | |
|---|---|
| `GET /` | La página, igual para todos |
| `GET /v1/me` | Su nombre, a quién le puede pedir qué, cuántos pedidos le quedan y los suyos |
| `POST /v1/asks` | `{ character, can, text, ref? }`. Con el mismo `ref`, es el mismo pedido |
| `GET /v1/asks/<id>` | Uno de los suyos |
| `POST /v1/asks/<id>/answer` · `/cancel` | `{ text }` o `{ skip: true }`; o ya no lo necesita |
| `GET /v1/asks/<id>/files/<n>` | Un archivo de su resultado: imágenes, documentos, audio o video |

La clave va en `Authorization: Bearer`, nunca en una dirección. Una mala, una cerrada, una vencida y una ruta que no existe contestan lo mismo.

Las reglas están en [`server/domain/guests.js`](../server/domain/guests.js). Para el personaje es un pedido como cualquiera: `by.kind` es `guest`, y sólo lo escribe la oficina ([cómo se habla con un personaje](characters.es.md#pedirle-algo-y-cómo-contesta)).
