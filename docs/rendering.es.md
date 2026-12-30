# Dibujo: el SDK de renderers

El juego y lo que lo dibuja están separados, y sólo se hablan a través del **SDK de renderers** (`public/sdk/`). El juego decide lo que pasa y qué hace un clic; un renderer convierte cada cuadro en píxeles (o polígonos) y dice qué hay en un punto de su canvas. Cualquier motor gráfico que cumpla el contrato puede dibujar la oficina: el pixel art del juego, un plano visto desde arriba, una escena 3D en WebGL o lo que venga.

```
             el juego (public/game.js: el anfitrión)
 eventos ──► public/sim.js ── buildScene() ──► escena ────── draw(escena) ──────►  renderer ──► píxeles / polígonos
             (quién se mueve adónde,           (datos planos)                     (cualquier motor)
              qué pasa)        ◄── acción ◄── actionOf(objetivo) ◄── objetivo ◄── pick(x, y) · project · toWorld
```

- **La simulación** (`public/sim.js`) decide lo que pasa: quién camina adónde, quién se sienta, quién habla, quién entra por la puerta de la oficina, el incendio, el almuerzo, el clima. No sabe nada de píxeles.
- **La escena** (`public/scene.js`) es lo que tiene que estar en pantalla en un cuadro, como **datos planos**: sin métodos y sin referencias a los objetos de la simulación. Se puede mandar por la red, guardar o comparar en un test.
- **El SDK** (`public/sdk/index.js`, con sus tipos en [`public/sdk/index.d.ts`](../public/sdk/index.d.ts)) es el contrato: qué es un renderer, qué recibe (un anfitrión y la escena de cada cuadro), qué contesta (qué hay bajo el puntero, dónde cae el mundo en su canvas) y el vocabulario de lo que se puede apuntar (objetivos) y de lo que hace un clic (acciones).
- **Un renderer** dibuja la escena, y sólo la escena. Nunca lee la simulación, y el juego nunca lee las tripas de un renderer.
- **El anfitrión** (`createGame` en `public/game.js`) corre la simulación en cada cuadro, arma la escena, se la entrega al renderer y convierte el puntero en acciones a través del SDK. La página (su HUD, sus diálogos, la bitácora) es la misma dibuje quien dibuje, salvo las partes que un motor diga que trae ([su interfaz](#la-interfaz-del-motor)).

## Los renderers que hay

| Id | Qué es | Cómo contesta al puntero |
|---|---|---|
| `canvas` | El pixel art del juego (`engines/canvas`), en dos vistas: frontal (`flat`) y cenital isométrica (`iso`). **El base**: siempre está, y dibuja cuando no hay otro motor encendido o el que está encendido falla | Su propio `pick` (la gente por su sprite, los escritorios, la pizarra, el rack, la alfombra, la puerta, el archivo, el switch), y además `project` y `toWorld` |

Cada uno es una carpeta que se instala, se enciende y se apaga como un plugin: [Motores y temas](engines.es.md). `public/addons.js` carga el que está encendido y lo registra. Al abrir el juego, la pantalla queda cubierta hasta que ese motor dibujó (`public/starting.js`): nadie ve otro antes. Si falla, o nada contesta en 15 segundos, se ve el base.

La terminal (`tui/view.js`) dibuja la misma escena en una pantalla de caracteres; no es un renderer de canvas, pero sigue la misma regla: sólo la escena.

## Un renderer

Un renderer es una **spec**, registrada con `registerRenderer(spec)`. Para un motor en su carpeta la arma el juego: `id`, `label`, `sdk` y `views` salen de su `engine.json`, y `create` de su `client/index.js`:

| Campo | Qué es |
|---|---|
| `id` | Minúsculas, dígitos y guiones. El juego dibuja con él cuando está encendido, o en una pantalla con `?renderer=<id>` |
| `label` | Su nombre, para la gente |
| `sdk` | El SDK para el que fue escrito (`SDK_VERSION`, hoy `1`). Uno más nuevo se rechaza con un mensaje |
| `views` | Sus vistas (la primera es la de por defecto). La tecla `v` del juego las recorre; las del canvas son `flat` e `iso` |
| `fluid` | Opcional: `true` si dibuja bien en un canvas de cualquier forma. En un celular, en vertical o acostado, el juego le da entonces toda la pantalla, en vez de una franja de 16:10. Un motor en su carpeta lo exporta junto a `create` |
| `create(host)` | Crea una **instancia** (abajo) |

`defineRenderer(spec)` revisa una spec y dice qué está mal (el id, `create`, las vistas, el SDK).

### El anfitrión

Lo que recibe `create(host)`:

| Campo | Qué es |
|---|---|
| `canvas` | Un canvas propio, puesto sobre el del juego (`.renderer-layer`, no recibe los clics). Pídele `2d`, `webgl` o `webgl2` |
| `width`, `height`, `pixelRatio` | El tamaño del canvas en la página (píxeles CSS) y la densidad de la pantalla. El anfitrión deja el canvas de `width × pixelRatio` por `height × pixelRatio` antes de `create` |
| `view` | La vista con la que parte: una de sus `views` |
| `theme` | El id del tema encendido (`pixel`, `anime`…): cómo se ve la gente ([abajo](#los-temas)) |
| `world` | `WORLD`: el mundo que no se mueve (abajo) |
| `sdk` | La versión del SDK |
| `kit` | Lo que presta el juego, para que un motor no importe nada: los ayudantes del SDK (`peopleOf`, `layoutLabels`, `pickAt`, `themeArt`…), el mapa de la oficina, cómo camina la gente, lo que muestran las pantallas y la tele, el cielo, [caminar y el ritmo](#caminar-y-dibujar-a-buen-ritmo), `t(clave)` y los íconos en pixel art (`public/sdk/kit.js`) |
| `ui` | La interfaz del juego, para un motor que trae la suya ([abajo](#la-interfaz-del-motor)) |
| `cast` | Los personajes: qué puede hacer cada uno, pedírselo y cómo va, para las apps que arme un motor ([capacidades](capabilities.es.md#desde-un-motor-hostcast)) |
| `keep` | Lo que tu motor recuerda de cómo le gusta a cada quien (una cámara, el sonido): `get(nombre, primero)`, `set(nombre, valor)` con una palabra, un número o verdadero/falso (`null` lo olvida) y `on(fn)`. Lo guarda la oficina, así que está en su próxima pantalla. Hasta 2.000 caracteres en total; úsalo en vez de `localStorage` |

### La interfaz del motor

Un motor que trae su interfaz (`overrides` en su `engine.json`: [las partes](engines.es.md#traer-su-propia-interfaz)) la arma con `host.ui`:

| Campo | Qué es |
|---|---|
| `root` | Una capa sobre el canvas para su HTML (`null` sin página). Deja pasar el puntero: lo que se aprieta dice `pointer-events: auto`. El juego la quita con el motor |
| `state()` | Cómo está todo ahora, como datos: `lang`, `actions`, `offices`, `office`, `time`, `connected`, `context`, `models` y `attention`. `away`: esta pantalla no está en el computador de la oficina; entonces cada acción con `at: 'computer'` sólo dice dónde se hace. `attention[].person`: quién de la escena es, para oírlo ahí con `run('person', id)` si estás a su lado |
| `on(fn)` | Avisa cuando algo del estado cambia. Devuelve cómo dejar de escuchar |
| `run(id, arg)` | Hace una acción, como su botón. También `'answer'` (con la `key` de quien te espera) `'office'` (ir a una) y `'person'` (lo que hace un clic en alguien). Contesta si había una |
| `opened()` | Qué hay abierto sobre la oficina, lo último arriba: los ids de los diálogos, `'sheet'` (la ficha de alguien), `'feed'` (la actividad) y `'settings'` |
| `close(all?)` | Cierra lo de más arriba, como su ✕ (con `all`, todo). Contesta si había algo |
| `frame(place)` | Todo lo que abre el juego va en un lugar del motor, con su forma de celular: `{ width, height, radius?, transform? }` en píxeles del canvas (al menos 240 × 240), donde `transform` es una de CSS desde su esquina de arriba a la izquierda. Se llama otra vez para moverlo, y con `null` vuelve a la página. El juego lo recupera cuando el motor se va |
| `dialogs` | Lo que abre el juego, descrito, para vestirlo como algo del mundo del motor ([abajo](#vestir-un-diálogo)) |

`state().actions` son **todos** los botones del juego (`ACTIONS`), cada uno con su `id`, `icon`, `key`, `group`, `place`, `label`, `hint`, `count`, `hidden` y `on`. `place` dice dónde va cuando hay poco lugar: `main` (uno, el que importa), `sight` (tres, a su lado) o `more` (el resto, tras un solo «Más» con su `hint`); [por qué](contracts.es.md#que-sea-simple-de-usar). Un botón nuevo del juego aparece ahí solo, así que un motor que recorre la lista nunca queda corto. `test/interface.test.js` revisa que no falte ninguno.

#### Vestir un diálogo

`dialogs.on(fn)` avisa con `fn('open' | 'change' | 'close', diálogo)`, y `dialogs.open()` da los que están abiertos. Cada diálogo trae:

| Campo | Qué es |
|---|---|
| `id`, `el`, `title` | Cuál es, su elemento y su título |
| `app`, `group` | La acción a la que pertenece (la de `state().actions`), para su ícono y su color. `''`: ninguna |
| `who`, `about` | Quién del equipo te recibe, y para qué es, en una línea |
| `parts` | `head`, `title`, `close`, `body` y `foot`: sus elementos, o `null` |
| `forms` | Lo que se puede preguntar de a poco: sus campos en orden (`parts`), el botón que envía (`send`) y el que sale sin enviar (`leave`) |
| `close()` | Lo cierra como su propia ✕ |

- **En su hoja de estilos**, las partes son `[data-part="head"]`, `title`, `close`, `body` y `foot`. Lo que puede haber varias veces también tiene nombre: `action` (un botón, con `data-tone`: `main`, `quiet` o `danger`), `tabs` y `choices`. Las clases de la página son del juego y pueden cambiar: quien use alguna para un detalle la revisa con un test.
- **Un motor puede agregar elementos suyos** (cada uno con `data-engine`) y atributos. Nunca mueve ni quita lo que hay, y al irse deja todo como estaba.
- **`dialogs.words`** son dos selectores: dónde están las palabras de la interfaz (`where`) y lo que escribió alguien (`raw`), que no se redibuja.

**Un diálogo nuevo, también el de un plugin,** se describe donde se crea: `data-app` y `data-who` en el `<dialog>`, `data-form` en lo que lleva los campos y `data-form-foot` en la fila de sus botones si no es el pie del diálogo ([`public/dialogs.js`](../public/dialogs.js)). Lo que alguien escribió lleva `data-raw`.

### Caminar, y dibujar a buen ritmo

Un motor donde alguien camina, o que dibuja demasiado para un celular, tiene esto en `host.kit`. Son cuentas simples en las unidades del mundo, sin nada de 2D ni de 3D ([`ways.js`](../public/sdk/ways.js), [`pace.js`](../public/sdk/pace.js); los tipos, `MovingKit`).

| Nombre | Qué hace |
|---|---|
| `groundOf(host.world)` | Por dónde se puede caminar: el piso y lo que estorba |
| `fits(punto, ground)` | Si alguien cabe ahí |
| `stepOn(desde, dx, dy, ground)` | Un paso, resbalando por los muebles y rodeando una esquina que está cerca |
| `wayTo(desde, hasta, ground, { others })` | Los puntos por donde ir, sin atravesar muebles ni personas; `null`, no hay camino |
| `along(desde, camino, distancia)` | Dónde quedas después de avanzar eso por el camino, y hacia dónde vas |
| `createPace()` | `tick(ms)` una vez por cuadro, y `quality` (de 1 a 0.6) multiplica la densidad de píxeles: baja cuando los cuadros llegan tarde, y vuelve a subir cuando hay holgura |

### Una instancia

Sólo `draw` es obligatorio:

| Método | Qué hace |
|---|---|
| `draw(scene)` | Dibuja un cuadro: la escena de ese cuadro, y nada más. **Sólo lee** la escena |
| `resize(width, height, pixelRatio)` | El canvas cambió de tamaño. Puede dejar su canvas del tamaño que quiera (el pixel art: un múltiplo del mundo, para que sus píxeles queden nítidos). Sin él, el anfitrión ajusta el canvas |
| `pick(fx, fy)` | Qué hay en ese punto del canvas (fracciones 0..1 de su ancho y su alto): un **objetivo**, o `null` |
| `project(x, y, z)` | Dónde cae en el canvas un punto del mundo (`x`, `y` en el piso, `z` hacia arriba), en fracciones; `null` si no se ve (detrás de la cámara) |
| `toWorld(fx, fy)` | El punto del piso bajo un punto del canvas: `{ x, y }`, o `null` |
| `setView(view)` | Cambia la vista (una de sus `views`) |
| `setTheme(theme)` | Cambia el tema |
| `press(fx, fy)` | Un clic en el canvas, antes que el juego. `true`: era para el motor, y el juego no hace nada |
| `key(event)` | Una tecla, antes que el juego (nunca mientras escribes, ni con un diálogo o los ajustes abiertos). `true`: era para el motor |
| `portrait(canvas, cfg, options)` | Dibuja el retrato de alguien en un canvas 2D, con `portraits` en sus `overrides`. `options`: `id`, `bg`, `width`, `height` |
| `dispose()` | Ya no se usa: libera lo que tenga |

**Ciclo de vida:** `create(host)` → `resize` cada vez que cambia la pantalla → `draw(scene)` en cada cuadro (mientras se ve la oficina: los pisos compartidos son del canvas) → `setView` / `setTheme` cuando quien mira los cambia → `dispose` cuando otro renderer toma su lugar. **Un renderer que falla al dibujar se descarta**, y el juego vuelve a su propio canvas.

## Qué hay bajo el puntero

El juego le pregunta al renderer por el puntero en **fracciones** del canvas, y recibe un **objetivo**: lo que hay ahí, en palabras del mundo.

- `{ person: id }`: una persona de la escena (un personaje del equipo, alguien nuevo, un especialista de visita, un experto);
- `{ prop: id }`: un mueble del mundo (`WORLD.props`).

`actionOf(objetivo)` lo convierte en lo que hace el juego. Los muebles lo dicen ellos mismos (`prop.action`):

| Objetivo | Acción | Qué hace el juego |
|---|---|---|
| una persona, o un escritorio (`desk:<rol>`) | `{ type: 'select', person }` | Su ficha (un escritorio es de su dueño) |
| `whiteboard` | `{ type: 'board' }` | La pizarra expandida, o un encargo nuevo |
| `rack` | `{ type: 'services' }` | Los servicios que quedaron corriendo |
| `entrance` | `{ type: 'lift' }` | El panel de los pisos del edificio |
| `archive`, `shelf:<n>`, `cabinet:<n>`, `reading-table` | `{ type: 'archive' }` | El archivo |
| `switch` | `{ type: 'sources' }` | Las fuentes de datos: los cables del switch |
| `rug`, `meeting-table` | `{ type: 'rug' }` | La daily o la retro |

Un renderer no tiene que calcular los objetivos solo. `pickWith(instancia, escena, fx, fy)` (lo que usa el juego) le pregunta de la mejor forma en que puede contestar:

1. su propio `pick`, si lo tiene;
2. si no, **por proyección** (`pickByProjection`): con su `project`, una persona cuya silueta cubre el punto (la de adelante primero), o el mueble interactivo más chico cuyo volumen lo cubre;
3. si no, **en el piso** (`pickAt`): con su `toWorld`, la persona más cercana a su alcance, o el mueble interactivo más chico cuya huella cubre el punto.

Conteste lo que conteste, el juego sólo recibe un objetivo válido o `null` (`isTarget`). Y con `project` la página puede poner sus cosas sobre el dibujo: `game.boardBox()` es dónde está la pizarra (`boxOnScreen`), así que la pizarra expandida sale desde ahí en cualquier renderer.

## Etiquetas sobre el dibujo

Lo que dice la gente y los badges sobre sus cabezas se ubican juntos, en la pantalla, para que ninguno tape a otro: `layoutLabels(items, { bounds, gap, previous, avoid })` recibe el ancla de cada etiqueta (adonde apunta su cola) y su tamaño, y devuelve dónde va. Cada una prefiere quedar centrada justo encima de su ancla; si ese lugar está ocupado sube una fila o se corre, el lugar libre más cercano primero, siempre dentro de los bordes y fuera de `avoid` (las cajas que la página pone sobre el dibujo: el cartel de espera, el HUD, el dock, la ficha); sólo si arriba y a los lados no hay lugar va debajo de su ancla, con la cola hacia arriba. Con `previous` (dónde estaba cada etiqueta en el cuadro anterior) una etiqueta conserva su lugar mientras siga libre, así que nada salta. El canvas ubica con él sus burbujas y sus badges, en las dos vistas y en los pisos compartidos, y desliza una etiqueta cuando tiene que moverse; otro renderer puede usar la misma ayuda con su propio `project`.

## Escribir un renderer

```js
// engines/mio/client/index.js (junto a su engine.json: { "id": "mio", "sdk": 1, "views": ["orbit", "top"], … })
export default {
  create(host) {
    const { peopleOf } = host.kit;                   // no importa nada del juego
    const gl = host.canvas.getContext('webgl');      // o '2d'
    // arma el mundo una vez, desde host.world (salas, puertas, ventanas, muebles)
    return {
      draw(scene) {
        // cada cuadro: la gente (peopleOf(scene)), la luz (scene.light.night), la pizarra (scene.board)…
      },
      resize(width, height, pixelRatio) { /* ajusta host.canvas y el viewport */ },
      project(x, y, z) { /* mundo → fracciones del canvas, con tu cámara */ },
      toWorld(fx, fy) { /* fracciones del canvas → el punto del piso bajo ellas */ },
      setView(view) { /* cambia la cámara */ },
      dispose() { /* libera buffers, texturas */ },
    };
  },
};
```

1. **Créalo** con `dev-team-office engines new mio`: una carpeta que ya dibuja, en tu carpeta de datos. Ese código sirve para partir.
2. **Enciéndelo** con `dev-team-office engines on mio` (o en ⚙ › Plugins). El HUD, los diálogos, la bitácora y los clics son del juego; tu motor sólo dibuja y contesta. Si falla, dibuja el base y el juego dice por qué.
3. **Revísalo** contra el contrato:

   ```bash
   dev-team-office engines check mio
   ```

   El kit de conformidad (`public/sdk/conformance.js`) lo crea en cada una de sus vistas, dibuja escenas de ejemplo (congeladas: falla si el renderer las cambia), le cambia el tamaño, el tema y la vista, le pregunta qué hay en puntos del canvas, comprueba que `project`, `toWorld` y lo que apunta estén de acuerdo (encuentra a la gente y la pizarra donde las dibuja) y lo descarta. Corre en Node con un canvas que acepta cualquier llamada 2D; uno en WebGL se revisa en un navegador con un canvas de verdad: `checkRenderer(spec, { canvas: () => document.createElement('canvas') })`.

Los tipos (`Scene`, `Actor`, `World`, `Prop`, `Host`, `RendererInstance`, `RendererSpec`, `Target`, `Action`) están en [`public/sdk/index.d.ts`](../public/sdk/index.d.ts); `test/sdk.test.js` los compara con lo que el juego produce de verdad, para que nunca se desfasen.

## La escena

`buildScene(sim, { now, floor, selected, hover, hovered, services, covered })` → un cuadro:

| Campo | Qué es |
|---|---|
| `v` | La versión del contrato (`SCENE_VERSION`, hoy `2`). Agregar un campo no la cambia; uno que cambia de significado la sube |
| `t` | El reloj de la simulación (ms): la base de tiempo de todo lo que tiene `until` (burbujas, saltos, sueños, badges) |
| `floor` | El piso que se mira: siempre `office` (las órdenes y el archivo de la empresa son la sala de mapas, una sala de la oficina) |
| `world` | El mundo que no se mueve (abajo). El mismo objeto en cada cuadro |
| `date`, `zone` | La fecha y la hora de la oficina, en su zona horaria (un objeto parecido a Date) |
| `weather`, `light`, `season` | El clima de afuera (`{ kind, temp, … }`), la luz que da (`{ night, … }`, de `daylight()`) y la estación |
| `team` | El equipo, por rol (`manager`, `frontend`, `backend`, `qa`): un **actor** cada uno (quien no está en la oficina va `hidden`) |
| `visitors` | Los que llegaron: alguien nuevo (un subagente), los especialistas de visita (DevOps, seguridad), los expertos (SME) y la gente del edificio en su descanso (`extra`). También actores |
| `turn` | `{ role, phase }`: quién está de turno y en qué fase (▶ RED sobre su cabeza) |
| `board` | La pizarra: `{ title, todos: [{ id, content, status }], status, source }` |
| `banner` | El cartel de abajo: `{ text, tone, until }` o `null` |
| `fire`, `extinguisher`, `heat` | El incendio del rack (`{ phase, … }` o `null`), dónde está el extintor (`floor` o `carried`), qué tan caliente está el rack (0–1,3) |
| `entrance` | Cuándo se abrió por última vez la puerta de la oficina (`doorAt`): alguien entró o salió |
| `particles` | Confeti, humo, espuma, gotas, emotes: `{ x, y, kind, color, vx, vy, life, … }` |
| `lunch`, `news` | Si es la hora de almuerzo; lo último que pasó, en palabras (el ticker de la tele) |
| `services` | Los servicios que los agentes dejaron corriendo (`{ id, status, name }`): las luces del rack |
| `sources` | Las fuentes de datos (`{ id, name, kind, plugged, ok, blinkUntil, waiting }`): los cables del switch, enchufados o colgando; su LED parpadea hasta `blinkUntil` (pasaron datos) y está rojo si `ok` es falso; `waiting`: los pedidos de una antena que esperan tu respuesta (una luz sobre su puerto) |
| `selected`, `hover`, `hovered` | Los de quien mira: a quién eligió (el rombo verde), quién está bajo el puntero (o de quién es el escritorio) y qué hay bajo él si un clic hace algo (un objetivo: la pizarra y el rack se iluminan) |
| `covered` | Lo que la página pone sobre el lienzo con su propia interfaz (el cartel de espera, el HUD, el dock, la ficha…): `[{ x, y, w, h }]` en fracciones del lienzo. Deja las etiquetas fuera de ahí (el `avoid` de `layoutLabels`) |

### Un actor

| Campo | Qué es |
|---|---|
| `id`, `role`, `kind` | Quién: `kind` es `team`, `newcomer`, `visitor`, `expert` o `extra` (alguien del edificio en su descanso: la vida de la oficina cuando está tranquila, nunca el trabajo de nadie) |
| `cfg` | Su ficha: `name`, `title`, `sex`, `shirt`, `pants`, `hair`, `skin` (colores `#rrggbb`), `long`, `beard`, `glasses`, `body` (el cuerpo 3D que lleva, o `null`: `await kit.openBody(body)`, [más](bodies.es.md)), `prop` (lo que tiene en su escritorio) y `seat` (su silla: `{ x, y }`) |
| `x`, `y` | Dónde están sus pies, en el piso (sentado: su silla) |
| `pose` | `stand`, `walk`, `sit`, `perch` (en una silla que no es la suya: el almuerzo), `back` (de espaldas: en el sillón) o `hidden` (fuera de la vista) |
| `face`, `sideways` | Hacia dónde mira (`-1` izquierda, `1` derecha) y si camina de lado |
| `walking`, `walkT`, `gait` | El detalle del paso: su tiempo y el paso de este cuadro (`{ frame, reach, lift, bob, swing }`, o `null`) |
| `seated`, `perch`, `back`, `hidden` | Las marcas de la pose (los renderers 2D las usan tal cual; `pose` las resume) |
| `state`, `text` | Qué está haciendo (`idle`, `working`, `thinking`, `talking`, `blocked`, `waiting`, `done`, `coffee`, `red`, `alarm`) y en palabras |
| `taskAt` | La última vez que hizo trabajo de verdad (su pantalla sigue encendida un rato) |
| `jumpUntil`, `shakeUntil`, `handUp` | Un salto, un temblor, una mano arriba (tiene una pregunta para ti) |
| `carry`, `food`, `cafeSeat` | Qué lleva (`true`: una tarjeta; `'ext'`: el extintor), qué come, dónde almuerza |
| `bubble`, `tag`, `badge` | Lo que dice (`{ text, until, … }`), lo que está haciendo su agente (`{ text, until }`) y ese badge si está vigente (`🎓 pci-dss`, `✏️ cart.js`) |
| `why` | Para qué es ese trabajo: su épica o la tarea que pediste, 32 letras como máximo (`''`: nadie lo dijo, o está libre). Va bajo el badge |
| `chat` | Qué hacen contigo, donde sea que les hablaste: `'thinking'`, piensan lo que dijiste (su globo es `…`); `'asking'`, esperan tu respuesta; o `''` |
| `dream`, `subagents` | Lo que imagina (`{ kind, start, until }`), cuántos subagentes tiene asignados |
| `ghost`, `specialist`, `expert`, `fade`, `leaving`, `gone`, `desk`, `project`, `session` | Para los que van y vienen: qué tan visibles (`fade` 0–1), si son una persona (`specialist`), qué experto (`expert`: su id), su escritorio libre (`-1`: la mesa de reuniones), el proyecto y la sesión por los que vinieron |
| `respawn` | Se actualizó y vuelve a aparecer (`{ start, at, until }`, o `null`): se desvanece hasta `at`, y de ahí a `until` está de vuelta, ya con su `cfg` nuevo. `fade` lo acompaña, así que un motor que respeta `fade` lo muestra sin hacer nada más; dibuja encima tu propio efecto si quieres |

## El mundo

`WORLD` (también `scene.world` y `host.world`) está congelado y no cambia entre cuadros:

| Campo | Qué es |
|---|---|
| `units` | `perMeter` (36 unidades del mundo son un metro), `wallHeight` y `personHeight` (≈ 63 unidades: alrededor de 1,7 m) |
| `bounds` | `{ x0, x1, y0, y1 }`: el plano del piso, desde el ala de la oficina a la izquierda (`x0 < 0`) hasta la cafetería (`x1`), desde la pared del fondo (`y0`) hasta el frente (`y1`) |
| `rooms` | `office` (con su ala), `archive` y `cafe`: rectángulos de piso |
| `doors` | La puerta de vidrio de la oficina (`entrance`, en la pared del fondo) y los huecos de las jardineras de la cafetería |
| `windows` | El vidrio de la pared del fondo: la ciudad, el cielo y el clima detrás |
| `props` | Los muebles: `{ id, kind, x, y, w, d, h, action?, … }` — el centro de su huella en el piso, su huella, su altura y, si un clic hace algo, su `action`. Un escritorio por personaje (`owner`), los escritorios libres (`index`), la pizarra (`face`: la parte donde se escribe en píxeles de la vista frontal; `surface`: lo mismo en el mundo, el plano `y` desde la altura `z0` hasta `z1`), el reloj, la alarma, el letrero, la tele, el sillón (`seats`), el rack, el extintor, la mesa de reuniones y su alfombra, la alfombra del living, las plantas, la sala del archivo, sus estanterías, sus archiveros y su mesa de lectura, el switch (`ports`), el mesón, el refrigerador y la cafetera de la cafetería, su mesa larga (`seats`), las jardineras y la puerta de la oficina |
| `spots` | Adónde va la gente: `board`, `coffee`, `table`, `sofa`, `entrance` |

**Coordenadas:** el piso es `x` (izquierda → derecha) por `y` (fondo → frente), en unidades del mundo; la altura (`z`) sube desde el piso. Un renderer en 3D las lleva a su propio espacio, por ejemplo `X = x`, `Y = z`, `Z = y`, dividiendo por `perMeter` para trabajar en metros.

## Versiones

- **`SDK_VERSION`** (hoy `1`): la forma de una spec, del anfitrión y de una instancia. Un renderer dice para cuál fue escrito (`sdk`); un método opcional se puede agregar sin cambiarla.
- **`SCENE_VERSION`** (hoy `2`: la sala del archivo, la cafetería y la puerta reemplazaron al baño, el comedor y el ascensor): los campos de la escena y del mundo. Agregar un campo no la cambia; uno que cambia de significado la sube (y con ella `docs/rendering.md` e `index.d.ts`).

## Los temas

Cómo se ve la gente es un tema (`prefs.theme`, `themes/<id>`): [Motores y temas](engines.es.md#la-gente-de-un-tema) dice qué trae su carpeta. Un tema no cambia nada de la escena salvo quiénes son sus actores (su `cfg`, de su elenco). Un motor sabe cuál está encendido por `host.theme` y `setTheme`.

Un tema también puede **dibujar a su gente**, para los motores con un contexto 2D. Su `client/index.js` exporta `{ create({ theme, kit }) }`, que devuelve su arte:

| Campo | Qué es |
|---|---|
| `height` | Cuánto miden, en unidades del mundo: sobre eso van los nombres y las burbujas |
| `person(ctx, actor, now, { x, y })` | Dibuja a un actor de la escena con los pies en `(x, y)`, bajo cualquier transformación |
| `portrait(canvas, cfg, { id, bg, width, height })` | Opcional: su retrato, para su ficha y los ajustes |

Un motor lo pide con `kit.themeArt(theme)` y dibuja a la gente a su manera cuando es `null`; el motor base lo hace en las dos vistas, y vuelve a su pixel art si el dibujo del tema falla. El tema anime (`themes/anime`) es un ejemplo. Un motor 3D viste a sus modelos con el mismo `cfg`.

## Lo que queda fuera

- El texto y el HUD (la bitácora, los diálogos, la barra de contexto) son de la página, no de un renderer.
