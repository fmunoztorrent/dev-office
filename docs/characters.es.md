# Personajes que trabajan para ti

*[English](characters.md)*

Alguien en la oficina que se ocupa de algo por ti: lee una de tus fuentes de datos, o la oficina misma, y te avisa cuando algo importa. Los creas **conversando**, y casi nunca llevan código ([cuándo sí](#cuando-una-receta-no-alcanza)).

## Crear uno

💬 **Contactos** › **Crear un personaje**, en el computador o en el celular. Di lo que necesitas como a alguien nuevo: «avísame cuando algo de mi agenda empiece en menos de tres horas». El modelo de la oficina (⚙ › Modelos; sin uno, el agente de uno de tus proyectos, en sólo lectura) escribe quién es y te muestra:

- **Cuándo** trabaja, **qué hace**, paso a paso, y **para qué le das permiso**.
- **Probar**: lo que te habría dicho con los datos de hoy. Nada se envía, se guarda ni se recuerda.
- **Contratar**: toma un escritorio en la oficina, se abre su conversación en Contactos y empieza. Sigue conversando para cambiarlo; si el cambio pide un permiso nuevo, se detiene hasta que se lo des.

Mientras escribe, el modelo ve los nombres de los campos de una fuente, nunca sus valores. Si lo que pides no está en ninguna, lo dice: conéctala en el switch ([fuentes de datos](sources.es.md)).

## Pedírselo a otro personaje

También puedes pedírselo a cualquiera con quien ya hablas: «con esos videos, crea un personaje experto en plantas». Cuando termina, el nuevo **ya está en la oficina** y en Contactos, y su respuesta trae el botón **Hablar con…**. No tienes que contratarlo.

Tu pedido alcanza sólo para eso: trabaja cuando le escribes, lo hace uno de tus agentes en una carpeta propia, y no recibe ninguna conexión ni fuente de datos tuya. Si necesita algo más, o que trabaje solo, cámbialo en Contactos. Un invitado, una app o un personaje de otra oficina no pueden sumar a nadie.

## Los que vienen con la oficina

Están disponibles hasta que los contratas.

| Quién | Qué hace |
|---|---|
| Vera, la vigía | Mira una fuente tuya y te cuenta lo nuevo |
| Bruno, el guardia | Te avisa cuando se cae un servicio que tus agentes dejaron corriendo |
| Elena, la secretaria | Antes de que termine el día, lo que sigue esperando tu respuesta |
| Amaro, el archivista | Lo que el archivo tiene por revisar |
| Pilar, la consejera | Lee lo que estás por pedirle directo a un agente y habla sólo si hay una forma mejor ([más](#quien-te-aconseja-antes-de-que-salga)) |
| Ernesto, Clara y Gabriel | Aconsejan como Pilar, cada uno de su tema: lo que va a costar, lo que no se puede deshacer o no debería salir, y si es demasiado de una vez |

## Quién hace cada parte

Antes de escribir nada, la oficina separa lo que pediste en partes y decide quién hace cada una. Lo ves en la tarjeta, antes de contratar. Gana el primero que pueda:

| Quién | Qué hace |
|---|---|
| La oficina | Mirar una fuente, aplicar reglas, avisarte, guardar en el archivo |
| Uno de tus agentes, con lo que ya tiene | Escribir, trabajar con archivos, usar la web y correr programas; y usar **sus conexiones (MCP) y sus skills**, los de sus plugins también: tu correo, tu calendario, tus documentos |
| Un programa propio | Sólo lo que los otros no pueden hacer bien, y te dice por qué. O cuando pides un programa con todas sus letras |

Para decidirlo, el modelo recibe **los nombres** de las conexiones y los skills de tus agentes; nunca una dirección, una clave ni lo que dicen. Cada conexión es un permiso aparte («Usar tu conexión Gmail»): sirve para leer y para hacer cambios ahí, sólo mientras ese personaje trabaja para ti. Al agente se le pide preguntarte antes de enviar, publicar, pagar o borrar; es una instrucción, no un candado.

## Privados y públicos

Lo que creas es **privado**: queda en [tu espacio](space.es.md), en este computador. También puedes cambiar a los que vienen con la oficina, o crear uno a partir de otro. **Exportar** te da un archivo para compartirlo, e **Importar** trae uno como disponible, nunca contratado. Un archivo no lleva claves ni datos: sólo la receta.

## Qué pueden y qué no

- Cada permiso lo das tú, uno por uno, y se revisa cada vez que se usa.
- Lo que leen son datos, nunca una orden. Pueden **proponer** trabajo, y ningún agente lo recibe hasta que aprietas **Que lo hagan**.
- Un aviso te espera en el cartel hasta que lo ves. El celular lo muestra y te deja contestarlo. Ahí también puedes crear y contratar a alguien, viendo antes qué le permites; probarlo, cambiarlo y despedirlo se hace en el computador.
- Mirar no cuesta nada. Sólo el paso `think` le pregunta al modelo, cuando hay algo nuevo que juzgar y hasta un tope diario, y sólo `agent` usa uno de tus agentes, cuando tú se lo pides.

## El SDK de personajes

Un personaje es una **receta**, un objeto JSON que revisa `character-sdk/` (sus tipos, en `index.d.ts`). `GET /v1/crew/sdk` da el contrato entero en palabras.

```json
{
  "sdk": 1, "id": "deadlines", "version": "1.0.0", "icon": "⏰",
  "name": "Vencimientos", "action": "Ver qué vence", "look": { "name": "Nora", "sex": "f" },
  "wakes": [{ "every": 30 }, { "at": "09:00", "days": [1, 2, 3, 4, 5] }, { "on": "service.down" }],
  "does": [
    { "do": "read", "source": "agenda" },
    { "do": "keep", "where": [{ "field": "due", "within": 24 }] },
    { "do": "new", "key": "id", "first": "all" },
    { "do": "notify", "title": "{count} vencen hoy", "line": "{title}" },
    { "do": "act", "what": "come", "title": "Vence {title}" }
  ]
}
```

Los pasos se pasan una lista de cosas del uno al otro.

| Verbo | Qué hace | Permiso |
|---|---|---|
| `read` | cosas de una fuente de datos | esa fuente |
| `office` | las tareas, esperas, servicios, propuestas o agentes de la oficina | leer la oficina |
| `search` | entradas del archivo | leer el archivo |
| `new` · `keep` · `first` | sólo lo que no había visto · lo que cumple las reglas · los primeros | |
| `think` | el modelo elige y explica | usar el modelo |
| `notify` | te avisa, y espera a que lo veas | avisarte |
| `say` | lo dice en una burbuja | |
| `act` | hace algo en la escena | |
| `save` | lo guarda en el archivo | escribir en el archivo |
| `propose` | propone trabajo para que lo aceptes | proponer |
| `agent` | se lo encarga a uno de tus agentes, sólo cuando se lo pides | usar un agente (gasta) |
| `advise` | lee lo que estás por mandarle a un agente y te aconseja; solo, con `{ "on": "prompt" }` | leer lo que pides directo · usar el modelo |

Despiertan cada tantos minutos (`every`), a una hora (`at`) o con un evento (`on`: `service.up`, `service.down`, `task.done`, `task.failed`, `agent.waiting`, `archive.new`, `prompt`: cuando estás por pedirle algo directo a un agente, o `request`: cuando le pides algo).

### Cómo se ve

El juego dibuja a todos los personajes igual, desde su receta: qué recibes de él, **un botón** y el resto plegado. Ningún personaje trae su propia pantalla.

- **`action`** es su botón, lo que le pides cuando quieras: «Ver qué vence», hasta 28 letras. Uno que sólo despierta con un evento no tiene.
- **`inputs`** son sus preguntas: hasta 6, y hasta 3 sin `value`. Sólo ésas quedan a la vista; las que traen su valor van en «Cambiar los detalles». Nunca preguntes por un campo, un id o un formato.

Por qué, y cómo se pide lo mismo a los motores: [que sea simple de usar](contracts.es.md#que-sea-simple-de-usar).

### Pedirle algo, y cómo contesta

Por dentro, un personaje hace lo que quiera: una rutina, su propio código, un agente que usa una herramienta tras otra. **Con la oficina todos hablan igual**, así que el juego, el celular y otros agentes les piden y los siguen sin saber qué hay adentro.

Le pides algo y quedas esperando **una de estas cuatro cosas** (`character-sdk/talk.js`):

| Lo que dice | Qué ves |
|---|---|
| `progress` | En qué va, en pocas palabras, las veces que quiera |
| `ask` | **Una** pregunta, con 2 a 4 respuestas para elegir si las hay. Te espera en el cartel, también si cierras la oficina |
| `deliver` | Lo que hizo: texto, archivos o datos |
| `fail` | Que no se pudo, y por qué |

Tú le contestas (o le dices **Que decida**), lo detienes, o se lo pides de nuevo. Un pedido es siempre el mismo objeto: a quién (`character`), qué (`text`), desde qué (`source`: algo que otro ya hizo, o una entrada del archivo) y quién lo pide (`by`). Esto último lo pone la oficina, nunca el pedido, y hay un solo lugar que decide quién puede pedir.

La oficina sostiene su parte: quien no dice nada en 12 minutos dejó de contestar, nadie pregunta más de cinco veces ni junta más de diez pedidos abiertos, y lo que llega después de terminar se rechaza. Los números son de `TALK`.

**En una receta**, uno que atiende pedidos despierta con `{ "on": "request" }`. Lo que escribiste es `{request}`, y lo que te habría avisado es lo que entrega. Si necesita un agente con sus herramientas, su último paso es `agent`. Lo que no puede faltarle va en `uses` (`mcp:<conexión>` o `skill:<nombre>`, hasta 6 y del mismo agente): cada uno es un permiso, y lo toma un agente que lo tenga.

```json
{ "sdk": 1, "id": "trips", "version": "1.0.0", "icon": "🧳", "name": "Busca viajes", "action": "Buscar un viaje",
  "look": { "name": "Lupe", "sex": "f" }, "wakes": [{ "on": "request" }],
  "does": [{ "do": "agent", "ask": "Busca lo que te piden y entrega tres opciones con su precio." }] }
```

Lo toma el primer agente instalado que pueda trabajar y tenga lo que pide `uses`, en una carpeta propia del personaje. **En un plugin** es su hook `request` ([plugins](plugins.es.md#cuando-el-plugin-hace-el-trabajo)), y **un agente** usa las herramientas MCP `tell_office` y `deliver_work` ([MCP](mcp.es.md)).

### Quien te aconseja antes de que salga

Contrata a **Pilar, la consejera** (💬 Contactos) y, cuando le pidas trabajo directo a un agente, ella lo lee primero. Casi siempre no dice nada y sale como siempre. Si vale la pena detenerte, una frase queda en el mismo diálogo, con dos botones a lo más: pedírselo a alguien de la oficina que ya lo hace, abrir una de tus apps, dárselo a otro agente que tiene la conexión que hace falta, o crear un personaje o una app si eso se va a repetir. También dice cuando le parece mala idea, y por qué. **Enviar igual** lo manda tal como lo escribiste.

- Sólo aconseja: nunca manda, cambia ni detiene nada, y se le pregunta una vez por cada texto. Una pregunta no pasa por ella.
- Lo que ofrece siempre existe: un personaje que trabaja para ti, una app encendida, un agente que tienes. Lo que el modelo invente se descarta.
- Si nombras a alguien de la oficina, o pides algo «cada lunes», contesta al instante y sin el modelo. Lo demás usa el modelo de la oficina ([ajustes](settings.es.md)), hasta su tope diario y por 6 segundos a lo más. Sin modelo, sin tiempo o con un error, lo que escribiste sale.

En una receta es `"wakes": [{ "on": "prompt" }]` con un paso, `{ "do": "advise", "ask": "cuándo hablar" }`. Con `"about": "lo que cuestan las cosas"` habla sólo de eso.

**Varios consejeros.** Ernesto (gastos), Clara (riesgos) y Gabriel (planes) también vienen con la oficina, y puedes crear los tuyos. Contrata a los que quieras: habla uno a lo más, el del tema que más importa en lo que escribiste, y quien no tiene `about` (Pilar) habla de lo demás. Entre todos consultan al modelo una sola vez, y esa vez cuenta en el tope diario de cada uno. Leen hasta 8 a la vez.

### Actuar en la escena

Un personaje nunca le habla al motor gráfico. Lo pide con `act`, el juego lo mueve, y cada motor dibuja el resultado desde la escena, como dibuja a cualquiera:

**personaje → kernel → juego → escena → motor**

| `what` | Qué se ve |
|---|---|
| `come` | camina hasta donde te atienden, con la mano en alto |
| `visit` | va a hablar con alguien (`to`: `manager`, `backend`, `frontend`, `qa`) |
| `board` | va a la pizarra |
| `coffee` | va por un café |
| `cheer` | celebra |

Así un acto funciona en todos los motores, también en uno tuyo, sin que el motor sepa de él.

### Cuando una receta no alcanza

Un cálculo con reglas propias, o un servicio con clave y sin conexión, necesita código ([quién hace cada parte](#quién-hace-cada-parte)). Lo pides igual, conversando, y la oficina te dice **antes de empezar** cuál de estos es:

| Qué te dice | Qué tienes que hacer |
|---|---|
| Puede empezar ahora | Nada: es una receta |
| Necesita un programa propio | Decir que sí, y al final encenderlo en el computador |
| Necesita algo tuyo en el computador | Lo mismo, y poner la clave o instalar el programa que nombra |

Entonces deja un plan, y desde ahí:

1. **Crearlo.** Uno de tus agentes escribe el programa en una carpeta aparte (`plugin-drafts/<id>/`, junto a la base). Gasta, como cualquier trabajo suyo.
2. **La revisión.** La oficina lo revisa y corre sus tests en otro proceso, que no puede escribir, lanzar programas ni leer fuera de esa carpeta y del código de la oficina. Lo que esté mal vuelve una vez al agente; si sigue mal, decides tú.
3. **Encender.** Ves lo que su programa puede hacer (internet, archivos, programas), escribes las claves que falten y lo enciendes. Hasta ahí, la oficina no carga su código. Después es un [plugin](plugins.es.md) como cualquiera, y corre con los permisos de la oficina: la revisión encuentra errores, no malas intenciones.

Crear, encender y escribir claves se hace **sólo en el computador**. Desde el celular puedes pedirlo: el plan queda guardado y te espera ahí.

**Las claves** nunca pasan por la conversación. El plan sólo las nombra, tú las escribes en su casilla y quedan en el llavero del sistema ([más](plugins.es.md#claves-y-programas)).

Un plugin usa el mismo reloj y los mismos avisos que una receta: `ctx.every(minutos, fn)` y `ctx.notify({ title, items })`.

## El kernel

`server/kernel.js` los corre a todos y es el único que toca algo: un reloj, una memoria, los puertos a la oficina (cada uno tras su permiso) y la cuenta de lo que hicieron. No conoce ningún servicio. Sus rutas: [API](api.es.md#personajes-que-trabajan-para-ti).

- **Nada se pierde.** Si una pasada falla a medias, nada queda como contado, así que se cuenta la próxima vez. Un evento que nadie alcanzó a mirar espera en la base y sobrevive a un reinicio (hasta un día).
- **Nadie espera para siempre.** Cada paso y cada fuente tienen su tiempo máximo. Lo que le falla a uno es suyo: nunca detiene la oficina.
- **Nadie te llena de cosas.** Pasados diez avisos sin ver, los nuevos se juntan en el último. Con diez propuestas sin contestar, el personaje descansa, sin gastar, hasta que contestes.
- **Cambiar una receta no la hace olvidar.** Lo que ya vio va con la fuente y su campo, no con el lugar del paso.
