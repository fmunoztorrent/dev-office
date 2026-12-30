# Mis oficinas

*[English](my-offices.md)*

Puedes tener una oficina en tu computador, otra en el de tu trabajo y las que hagan falta, y dirigirlas desde una. También puedes entrar a la de un compañero, o a la de alguien que te presta un personaje.

## Conectar dos

1. **En la oficina a la que quieres entrar,** abre **Más › Invitar**, di quién va a entrar y copia el enlace.
2. **En la tuya,** abre **Más › Mis oficinas**, pega el enlace y ponle un nombre.

Su gente aparece en tus **Contactos**, con el nombre de su oficina. Les escribes igual que a los tuyos: te preguntan, te cuentan cómo van y te entregan el resultado. El trabajo se hace allá, con los agentes y el saldo de allá.

## Quién puede qué

Lo decide siempre la oficina que invita, y puede cerrarlo cuando quiera:

| Quién entra | A quién le pide | Qué ve | Tu sí |
|---|---|---|---|
| **Yo, desde otra oficina mía** | A todos, y al jefe para dejarle órdenes al equipo | En qué está cada proyecto y cuántas cosas esperan respuesta | No hace falta (se cambia con **Preguntarme antes**) |
| **Alguien de mi trabajo** (tu jefe, un compañero) | A quienes elijas, si eliges a alguien | Lo que le toca por [su puesto en la organización](organizations.es.md#las-personas-y-qué-ve-cada-una): por encima de ti, en qué trabajas; al lado, qué proyectos se mueven. Sólo en los proyectos de la organización | Pedido por pedido |
| **Alguien de afuera** | A quienes elijas | Sólo lo que pidió | Pedido por pedido |

Quien no tiene la oficina abre el mismo enlace en su navegador y pide desde ahí ([invitados](guests.es.md)).

**Tus compañeros se unen a la oficina de tu empleo** con una invitación cada uno. Si quieres pedirles cosas a los suyos, que te inviten a la suya: cada quien decide lo que presta.

## Lo que se cuida
- **Tu mundo personal no se junta con los otros.** A quien entra le muestras cosas sueltas, nunca tu oficina. Lo que pide se hace [a puerta cerrada](guests.es.md#qué-no-puede-saber-de-ti): quien le responde no tiene tus archivos, tus conexiones ni tu memoria, así que no hay forma de sacárselo con un mensaje.
- **Un proyecto personal dentro de otro del trabajo** no se muestra si está registrado en la oficina como proyecto aparte.
- **Para que tu jefe sólo mire,** no elijas a ningún personaje al invitarlo.

- **El enlace de «Yo» eres tú.** Quien lo tenga hace trabajar a tus agentes. No lo compartas; si se te escapa, **Cerrar** o **Enlace nuevo**.
- **Revisa las reglas de tu empleo.** Lo que pides y lo que te entregan sale de ese computador y queda en el tuyo.
- **Sólo viaja lo que escribes.** Nada de lo que hizo otro personaje ni de tu archivo va a otra oficina, y ninguno de tus personajes les pide cosas por su cuenta.
- **Lo que te prestan no lo puedes prestar.** No aparece al invitar a otros.
- **Un corte no pierde ni repite un pedido.** Si la otra oficina se apaga, la tuya lo sigue intentando un día; si cierras la tuya, lo retoma al abrir.
- **Archivos:** llegan imágenes, documentos, planillas, audio y video de hasta 5 MB. Uno que se ejecuta nunca viaja; se dice que quedó allá.

La clave de cada oficina queda en el llavero de tu computador. Por ahora, los permisos que pide un agente en otra oficina se contestan allá: aquí ves cuántos hay.

## Para que llegue por internet

La oficina que invita necesita una [antena](sources.es.md#la-antena-claude-duet-y-las-sesiones-remotas) con `https`; la que entra, nada. Sin antena, el enlace sólo sirve en ese mismo computador. Quien administra el relevo podría ver pasar la clave y lo que se pide: usa uno tuyo o de tu empresa.

## La API

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/v1/peers` | `{ offices }`: cada una con `role`, `problem` (`null`, `off`, `closed`), `characters`, `doing` y `waits`. Nunca su clave |
| `POST` | `/v1/peers` | `{ link, name }`: conecta una |
| `PATCH` · `DELETE` | `/v1/peers/<id>` | Otro nombre u otro enlace, o desconectarla |

A su gente se le pide con `POST /v1/works` y `character: "peer:<oficina>.<quién>"`. En vivo llega `{ type: "peers" }` cuando algo cambia.

Las reglas están en [`server/domain/peers.js`](../server/domain/peers.js). La vía ([`server/peer-line.js`](../server/peer-line.js)) es una función que recibe una llamada y da su respuesta: otra forma de llegar es otra función.
