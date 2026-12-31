# Cómo está hecha

[English](internals.md) · **Español**

Un mapa del código para quien contribuye: las piezas, cómo viaja un evento por ellas y dónde vive cada cosa. Las reglas para trabajar en él están en [CONTRIBUTING](../CONTRIBUTING.es.md) y en [las convenciones](conventions.es.md); los agentes que trabajan en este repositorio tienen las suyas en [AGENTS.md](../AGENTS.md).

## Las piezas

```mermaid
flowchart LR
  subgraph agents["Tus agentes"]
    cc["Claude Code · Codex<br/>hooks"]
    oc["OpenCode<br/>plugin"]
    pi["Pi<br/>extensión"]
    any["cualquier agente<br/>MCP por stdio"]
  end
  subgraph office["dev-team-office: un proceso de Node"]
    api["API HTTP + WebSocket<br/>server/server.js"]
    state["Oficinas, sesiones, tareas<br/>office.js · company.js · tasks.js"]
    db[("SQLite<br/>store.js")]
  end
  subgraph clients["Lo que ves"]
    web["El juego en el navegador<br/>public/"]
    tui["La terminal: bitácora, juego, monitor<br/>tui/"]
  end
  cc -- eventos --> api
  oc -- eventos --> api
  pi -- eventos --> api
  any -- herramientas --> api
  api <--> state
  state <--> db
  api -- WebSocket --> web
  api -- WebSocket --> tui
  api -- "encargos, pipelines" --> oc
  api -- "encargos, pipelines" --> pi
```

1. **Un agente hace algo** (usa una herramienta, lanza un subagente, termina su turno). Su integración (`integrations/`) le manda el evento a la oficina por el socket Unix o por HTTP, con tope de tiempo y nunca con un error de vuelta al agente.
2. **El servidor lo entiende:** `server/adapters.js` convierte el payload de cada agente en un evento genérico; `server/company.js` decide de qué departamento es, `server/roles.js` qué personaje lo hace y `server/humanize.js` cómo decirlo en palabras; `server/office.js` actualiza el estado de esa oficina.
3. **Todos los clientes lo reciben** por WebSocket. El navegador y la terminal comparten la simulación (`public/sim.js`), que convierte los eventos en personajes que caminan, escriben y conversan. Lo que se dibuja en cada cuadro es una **escena** de datos planos (`public/scene.js`) que cualquier renderer puede dibujar ([rendering.es.md](rendering.es.md)).
4. **El trabajo va al revés:** un encargo, una directiva o el paso de un loop se convierte en una tarea (`server/tasks.js`) que llega a una sesión abierta (por WebSocket a Pi y OpenCode, por sus hooks a Claude Code: `server/reach.js`) o a una nueva (un pane de herdr, o la CLI del agente en segundo plano).

Todo se guarda en un solo archivo SQLite (`node:sqlite`) y no hay **ninguna dependencia en tiempo de ejecución**: el servidor WebSocket es propio y el cliente es el `WebSocket` global de Node.

## Las capas

Cada carpeta puede usar sólo lo que dice esta tabla. Así una parte cambia, o se quita, sin arrastrar a las demás:

| Capa | Qué es | Qué puede usar |
|---|---|---|
| `server/` | La oficina: su estado, sus reglas y su API | `public/` (lo que comparten la oficina y el navegador: los textos, el elenco, los contratos), `integrations/common`, los dos SDK |
| `server/domain/` | Reglas sin máquina: las organizaciones y los invitados. Lo que necesitan les llega (un repositorio, las tarjetas, quien lleva los pedidos), así que se cambia dónde se guarda o por dónde se entra sin tocarlas | Sólo lo suyo, los contratos y los textos |
| `public/` | El juego en el navegador | Sólo lo suyo, y el motor base (`engines/canvas`), que es el respaldo de todos los demás |
| `tui/` | La terminal: un cliente más. Lo que sabe de la oficina le llega por sus feeds | `public/`, `server/lifecycle.js` |
| `bin/`, `scripts/` | Los comandos, y las herramientas del proyecto | La oficina, la terminal y los SDK |
| `integrations/` | Lo que corre al lado de un agente | Nada: tiene que funcionar con la oficina apagada |
| `plugin-sdk/`, `character-sdk/` | Los contratos de lo que escriben otros | Nada |
| `engines/<id>`, `themes/<id>`, `plugins/<id>` | Los agregados | Nada fuera de su propia carpeta: lo que necesitan se les presta (`host.kit`, `host.ui`, `ctx`) |

Cuatro costumbres lo mantienen así:

- **Quien necesita algo lo dice, y alguien se lo presta.** Las rutas de una función, los mensajes del WebSocket y una fuente de ideas son funciones que nombran lo que usan (`export function loopRoutes(route, { loops, store, askModel })`). Sólo `server/server.js` conoce todas las piezas: las crea y las presta. Si falta una, el error dice qué función necesita qué.
- **El núcleo nunca nombra a un agregado.** Nada de `if (engine === …)` ni el id de un plugin: si uno necesita algo, eso pasa a ser un puerto del contrato, para todos.
- **Una lista, en vez de otro `if`.** Las rutas, los mensajes, los botones, los motores y las fuentes de ideas son tablas. Quien los muestra (la tabla de la documentación, «Más», otra app) lee la tabla, así que basta una línea nueva.
- **Lo que pide un cliente tiene que existir.** Cada dirección `/v1/…` escrita en el código se compara con la tabla de rutas.

`test/structure.test.js` lee cada `import` y falla si una capa usa lo que no le toca, si dos módulos se dan vueltas en círculo, si nadie usa un módulo, si una dirección no existe, si la tabla de rutas de [api.es.md](api.es.md) está atrasada, o si falta un módulo en el [mapa del código](#el-mapa-del-código).

## Cómo hacerla crecer

Qué se escribe para cada cosa y dónde se enchufa, sin tocar nada más:

| Para agregar… | Escribe | Enchúfalo |
|---|---|---|
| Algo que contesta la oficina (una función) | `server/routes/<función>.js`: sus rutas, con lo que necesita por su nombre | Una línea en `FEATURES` (`server/routes/index.js`), y préstale lo nuevo en `server/server.js`. Después, `node scripts/routes.mjs --write` la pone en la tabla de la documentación |
| Algo que un cliente puede decir por el WebSocket | Una entrada de `officeMessages` (`server/messages.js`) | Ya está (el mismo `routes.mjs`, para la documentación) |
| Tareas para recomendar | `server/ideas/<fuente>.js`: una función que da ideas, sin modelo y sin cambiar nada | `.use('<id>', …)` del escritorio de ideas, en `server/server.js`. Un plugin tiene su hook `ideas` |
| Un botón | Una línea de `ACTIONS` (`public/interface.js`) y sus textos, `interface.actions.<id>` | Lo que hace, en `actions` de `public/main.js`. «Más» y los motores con interfaz propia lo muestran solos |
| Un diálogo | `public/<nombre>-ui.js`, con `sheetDialog` y `h` (`public/dom.js`) | Desde donde se abre |
| Un bloque en la pantalla de un personaje | `data-block="<id>"` donde se dibuja ([la pantalla de cada personaje](screens.es.md)) | `SCREENS` (`public/sdk/screen.js`) y su nombre en `screens.blocks`; en un plugin, `screen` de su `plugin.json` |
| Una tabla o una columna | Un paso más al final de `MIGRATIONS` (`server/migrations.js`) | Sus funciones en `server/store.js` |
| Una regla de la oficina con sus propios datos | `server/domain/<nombre>.js`: una clase que recibe un repositorio (`all · get · save · remove`) y lo que necesita | `store.records('<tipo>')`, sin tabla nueva, y préstala en `server/server.js` |
| Otra forma de entrar para un invitado | Un adaptador que le pasa cada llamada a `guestDoor` ([la puerta](guests.es.md#la-puerta-para-otra-forma-de-entrar)) | Donde llegan esas llamadas |
| Un personaje con una funcionalidad entera | `dev-team-office plugins new <id>` ([plugins](plugins.es.md#escribir-el-tuyo)) | Se enciende en ⚙ › Plugins |
| Un personaje que te vigila algo | Una receta, conversando o a mano ([personajes](characters.es.md)) | Se contrata en la oficina |
| Algo que se abre y no es alguien | Una receta de app, conversando o en `apps/` ([apps](apps.es.md)) | Se enciende en 📱 Apps |
| Otra forma de dibujar la oficina, o a su gente | `dev-team-office engines new` · `themes new` ([motores](engines.es.md)) | Se enciende en ⚙ › Plugins |
| Otro tipo de fuente de datos | Un driver, `{ kind, fields, check, read }` ([fuentes](sources.es.md)) | `DRIVERS` (`server/sources.js`), o el hook `sources` de un plugin |
| Otro agente | Un adaptador y una integración ([conectar un harness](connect-a-harness.es.md)) | `server/adapters.js`, `integrations/` y `bin/setup.js` |

Si lo que quieres no está en ninguna de estas filas, probablemente hace falta un puerto nuevo. Escríbelo primero en el contrato (sus tipos, su revisión, su documento) y úsalo después: [Contratos](contracts.es.md) tiene los pasos.

## Primero el código, los tokens al final

La oficina decide con código todo lo que el código puede decidir, y al modelo le deja sólo la redacción, nunca los hechos. Así es barata, rápida y da lo mismo cada vez:

| Qué | Cómo, sin modelo |
|---|---|
| Qué personaje hace cada herramienta, archivo o comando | Reglas (`server/roles.js`), y el tipo del repositorio (`detectKind`, de su carpeta) |
| Qué está haciendo cada uno, en palabras | `server/humanize.js` («Corriendo los tests», nunca el comando) |
| Cómo se relacionan los repositorios | `server/explore.js` lee sus carpetas: puertos y URLs, variables de entorno, paquetes, `docker-compose`, colas, con el archivo y la línea que lo dicen |
| Para qué usa un repositorio una tecnología | `explainInfra`: su librería, dónde se configura y para qué (sesiones, una cola, limitar el tráfico…) |
| A quién llega un pedido | El mapa de impacto (`server/components.js`): lo que nombra, lo que usa eso, lo que no está en el mapa |
| De qué repositorio le hablas a alguien, y adónde va una orden al manager | `server/people.js`: nombres y proyectos en el texto |
| Lo último que hizo alguien | `server/narrator.js` convierte la bitácora en hechos; un modelo rápido (opcional) sólo redacta la frase |
| Los aprendizajes de la retro | `server/retro.js` los saca de lo que dijo la tarea |
| La daily | `server/standup.js`, de la bitácora real |

Al modelo se le pregunta sólo donde ayuda el criterio (el impacto de un pedido en `server/intelligence.js`, la revisión del manager, una pregunta al margen, la frase del narrador), siempre es opcional, y lo que dice se contrasta con los mismos hechos.

## El mapa del código

```
La línea de comandos y la instalación
  bin/dev-team-office.js   el ejecutable: open (la bitácora + el juego; dentro de herdr, el monitor), monitor, game, serve, start,
                           stop, restart, watch, status, join, follow, pane, demo, send, task(s), prompt, agents, offices,
                           character, config, settings, architecture, daily, btw, e2e, team, mcp, setup, doctor, update, uninstall
  bin/setup.js             conecta cada agente (hooks, MCP, skills, lanzador), doctor y uninstall
  bin/install.js           copia los archivos de cada integración
  bin/skills.js            las skills propias de la oficina, instaladas en la carpeta de cada agente con su marca de versión
  server/team.js           los packs de equipo: sus skills (lo que da `join`), o sus subagentes en el formato de cada harness
  install.sh               el instalador de una línea (curl … | sh)
  scripts/check-sealed.mjs  mide, con el Claude Code instalado, que a quien trabaja para otros no le llega nada tuyo
  scripts/                 las herramientas del proyecto: una demo y un evento de ejemplo (demo.js, send.js), la tabla de zonas
                           (gen-zones.mjs), la tabla de rutas de la documentación (routes.mjs), qué leer y qué tests correr para unos archivos (guide.mjs), las revisiones de plugins y
                           motores (check-plugin.mjs, check-renderer.mjs), un commit como lo recibe quien lo clona
                           (clean-check.mjs), el flujo real aislado (dev-session.sh) y la
                           instalación de un usuario nuevo (install-check.mjs)

El servidor: un proceso de Node
  server/index.js          `npm start`: la oficina sin la interfaz de la terminal
  server/server.js         crea las piezas, le presta a cada una lo que necesita y abre las puertas (TCP y un socket Unix)
  server/router.js · http.js  la tabla de rutas y lo que devuelve cada una; quién puede entrar, y leer lo que trae un pedido
  server/once.js           el mismo pedido dicho dos veces (su `turn`) se hace una: una respuesta perdida se puede volver a pedir
  server/routes/           lo que contesta la oficina, un archivo por función; index.js las lista (FEATURES)
  server/messages.js       lo que un cliente puede decir por el WebSocket, por tipo
  server/ws.js             un WebSocket sin dependencias (RFC 6455)
  server/lifecycle.js      desde fuera: si hay una corriendo (y qué versión), detenerla, iniciarla en segundo plano
  server/store.js          la base SQLite: departamentos, repositorios, ajustes (prefs), apariencia, historial,
                           directivas, el archivo, proyectos, loops, expertos, infraestructura
  server/migrations.js     la forma de la base, paso a paso (MIGRATIONS), y la revisión de que no le falte nada
  server/paths.js          carpetas comparadas por su ruta real (/tmp es /private/tmp en macOS)
  server/settings-io.js · skill-bundle.js  tus ajustes como archivo JSON, con tus skills: exportar e importar
  server/overview.js       cómo está cada oficina, de un vistazo
  server/start-agent.js    dentro de herdr, el agente que se abre al lado de la oficina
  server/activity.js       lo que se usa y en qué se trabaja, contado por día (`dev-team-office activity`)
  server/demo.js           las sesiones de ejemplo (`dev-team-office demo`)

Los eventos entran: de un agente a un personaje
  server/adapters.js       el payload de cada agente → un evento genérico
  server/envelope.js       lo que dijo una persona dentro de un prompt que envolvió un programa
  server/company.js        los departamentos, y a cuál va cada evento (por oficina, sesión, pane o carpeta)
  server/office.js         el estado de una oficina: sesiones, todos, subagentes (subId), turnos, la pizarra, la bitácora
  server/roles.js          qué personaje hace cada herramienta, archivo o comando
  server/humanize.js       lo que hacen, dicho en palabras, y el badge sobre su cabeza
  server/experts.js        los expertos: qué skill usa una herramienta del agente
  server/cast.js           quién es quién: qué hace cada personaje, cuándo aparece y qué se le puede pedir
  server/domain/orgs.js    las organizaciones: quién está y quién le responde a quién
  server/domain/layers.js  un personaje hecho sobre otro: sólo lo que cambiaste, encima de lo que trae
  server/capabilities.js · space.js  lo que tus agentes ya saben hacer (conexiones y skills, por su nombre), y todo lo que creaste, en una lista
  server/domain/layouts.js cómo quieres la pantalla de cada personaje: orden, plegado, escondido, y volver atrás
  server/screen-maker.js   los bloques que tiene la pantalla de cada personaje, y un orden propuesto desde tus palabras
  server/domain/apps.js    las apps: cuáles hay, qué les permites y hacerlas correr, paso a paso
  server/domain/guests.js  las personas de afuera: a quién le pueden pedir qué, sus topes y tu sí
  server/sealed.js         a puerta cerrada: cómo se hace lo que pide otra persona, sin nada tuyo a mano
  server/sealed-probe.js   mide, con secretos falsos, que el Claude Code instalado de verdad trabaje a puerta cerrada
  server/domain/worklog.js en qué trabajaste en los proyectos de tus organizaciones, los últimos días
  server/domain/outside.js a quién se le dice qué: la lista fija de lo que puede salir hacia quien entra de afuera
  server/domain/peers.js   las otras oficinas a las que entras: a quién te prestan y cada pedido, de ida y vuelta
  server/links.js · orders.js · peer-line.js  junta a quien entra con adonde entras; una orden al jefe seguida desde fuera; la vía hasta otra oficina
  server/domain/repository.js  dónde guarda sus cosas el dominio: el puerto, uno en memoria y su examen
  server/guest-door.js     la puerta de un invitado: una llamada entra, una respuesta sale, venga por donde venga
  server/compact.js        la autocompactación: pasado tu tope, se le pide al agente que compacte (a su manera)
  server/services.js       los servicios que un agente deja corriendo (un dev server, un watcher): si siguen vivos, y sus logs
  server/prompts.js        lo que un agente te pregunta en su pantalla (dentro de herdr), y las teclas que lo contestan
  server/permissions.js · questions.js  lo que Claude Code te pide sin herdr; la pregunta con que termina una tarea en segundo plano
  server/e2e.js            las pruebas e2e, miradas: los eventos del reporter de Playwright, la traza de cada prueba como cuadros
  server/zip.js            un lector de ZIP chico (una traza de Playwright)
  server/weather.js · weathers.js  el clima afuera (Open-Meteo), para el ventanal; uno por ciudad, compartido
  server/antenna.js        el relevo en internet: entran los eventos de sesiones remotas, y los pedidos esperan tu respuesta

El trabajo sale: de ti a un agente
  server/ideas/            qué hacer ahora, recomendado a quien está libre: el escritorio (index.js) y sus fuentes
                           (unfinished.js, checkup.js, everyday.js, found.js)
  server/tasks.js          los encargos: la cola, la entrega a una sesión abierta, o una nueva (un pane de herdr, o la CLI)
  server/reach.js · health.js  las sesiones de Claude Code abiertas y cómo les llega el trabajo; si un agente puede trabajar
  server/launchers.js      los agentes y modelos que esta máquina puede correr, y una instrucción a uno de ellos
  server/triage.js · people.js  si es una pregunta o trabajo; para qué repositorio o departamento es un texto
  server/registry.js       los agentes (registrados + sesiones abiertas), lo que trae su harness, a dónde va un prompt
  server/pipeline.js       los pipelines: el relevo entre la pizarra y la sesión que los corre
  server/clarify.js        la revisión del manager antes de que un encargo pase a trabajo, y tus respuestas
  server/guides.js         los estándares de la empresa y las indicaciones de cada departamento y repositorio, sobre cada encargo
  server/asks.js           btw: preguntas al margen al agente de turno
  server/directives.js     las órdenes de la sala de mapas: una orden para varios departamentos, primero su impacto, sus partes en orden
  server/loops.js          el loop de un proyecto: pasos con criterios de éxito, enviados uno tras otro
  server/standup.js        la daily: lo que cuenta cada personaje desde la bitácora real, y su acta
  server/narrator.js · retro.js  lo que hizo alguien, en una frase; los aprendizajes de la última tarea
  server/herdr.js          herdr: los agentes y sus actividades en panes, con su CLI
  server/subpanes.js       herdr: un pane por subagente (`dev-team-office follow`)
  server/mcp.js            el servidor MCP (stdio): las herramientas que llaman los agentes, y el prompt `join`
  server/mine.js           lo tuyo: skills privadas en tus carpetas personales, y tus herramientas (`my_<nombre>`)

El mapa de la empresa
  server/components.js     departamentos → repositorios → componentes, y el impacto de un pedido en ellos
  server/systems.js        los proyectos: sus artefactos, qué usa cada uno y el orden en que va un cambio
  server/resources.js      la infraestructura: lo que los archivos de cada repositorio dicen que usa, y lo que nombra un pedido
  server/explore.js · internals.js  lo que dicen las carpetas sin modelo: cómo se relacionan los repositorios; los módulos de uno
  server/architecture.js   todo como un grafo, su revisión, y su esquema para un agente o la CLI
  server/intelligence.js   el modelo en que se apoya la oficina (uno de tus agentes, la API de Claude, compatible con OpenAI, Ollama)

El archivo
  server/archive.js        notas, decisiones, documentos, skills y conectores; instalar skills y conectores en un proyecto
  server/rag.js            el archivo como RAG: búsqueda por palabras (FTS5) y por significado, el glosario y los vacíos
  server/chunks.js         un documento cortado en fragmentos
  server/ingest.js         el texto legible de un documento (Markdown, HTML…; PDF y Word con pdftotext o pandoc, si la máquina los tiene)
  server/archive-items.js  la entrada estándar del archivo: un item para todo lo que guarda
  server/prompt-ledger.js · conclusions.js  cada prompt y su resultado; una conclusión por tarea terminada
  server/curation.js       el loop de conocimiento: lo que vale la pena guardar del trabajo hecho, propuesto para tu sí

La gente que trae algo, y sus datos
  server/plugins.js · works.js  los plugins de personas, y su trabajo que pasa de una a la siguiente
  server/connections.js    las conexiones MCP que un agente ya tiene (sólo sus nombres)
  server/departments.js    los departamentos que no son de software: I+D y marketing
  server/kernel.js · casting.js  lo que corre a los personajes hechos de datos, y crear uno conversando
  server/advice.js                quien te aconseja antes de que un prompt salga a un agente
  server/app-maker.js      crear una app conversando, las que vienen con la oficina (apps/) y el modelo que escribe para una
  server/workshop.js · preflight.js  un personaje con código, desde el plan hasta encenderlo, y lo que falta en el computador
  server/plugin-files.js       lo que es un plugin en el disco: si cambió, y qué le cambiaron a una skill
  server/domain/own.js         lo que es tuyo de un personaje que instalaste: sus capas, cómo se unen y cómo se deshace
  server/keys.js           las claves de los plugins, en el llavero del sistema
  server/hands.js           el agente que hace el trabajo de uno de ellos cuando se lo pides
  server/newcomer.js        alguien nuevo, porque se lo pediste a un personaje: entra al entregarse su trabajo
  server/bodies.js         los cuerpos 3D que alguien trae para sus personajes
  server/sources.js        las fuentes de datos (el switch de red): bases, APIs, comandos, servidores MCP, archivos

El navegador (public/)
  public/main.js           la página: la conexión, el HUD, los diálogos y las teclas
  public/dom.js · net.js · pages.js · picture.js  crear elementos y diálogos; un error de red en palabras; un diálogo en páginas en
                           el celular; una imagen sobre la oficina
  public/style.css · guide.css  el estilo; y el de lo que ayuda a ubicarse (el dock, «Más», las ideas, el recorrido)
  public/sim.js            la simulación (personajes, rutas, reacciones, vida de la oficina); la comparte con la terminal
  public/scene.js          lo que hay en pantalla cada cuadro, como datos planos: la capa entre el juego y sus renderers
  public/sdk/              el SDK de renderers: las interfaces con cualquier motor gráfico (index.js, index.d.ts) y su
                           kit de conformidad; kit.js, lo que el juego le presta a un agregado (ways.js, caminar; pace.js, con cuánta nitidez dibujar); manifest.js, la revisión de su manifiesto
  public/game.js · pan.js · tour.js  el anfitrión del juego: la simulación, el bucle, el puntero y el motor que dibuja; moverse por la
                           oficina en el celular; seguir una orden hasta la oficina que la tomó
  public/first.js               lo primero que corre: las letras, y si el juego no llega, reintentar y decirlo
  public/starting.js            la pantalla, cubierta hasta que el motor encendido dibujó
  public/addons.js · themes.js  carga el motor y el tema encendidos (o los base), y los temas que hay
  public/dialogs.js        lo que abre el juego, descrito para un motor (host.ui.dialogs): qué es, sus partes y sus formularios
  public/interface.js · frame.js  la interfaz base como datos: qué partes puede reemplazar un motor (OVERRIDES) y todos los botones
                           (ACTIONS); y dónde va lo que se abre cuando un motor le da un lugar
  public/more-ui.js · ideas-ui.js · connect-ui.js  todo lo que no está a la vista, explicado; las tareas recomendadas; conectar
                           los agentes de este computador
  public/welcome.js · coach.js  el recorrido de la primera vez, y las tarjetas que señalan cada cosa
  public/pixel-icons.js    los íconos de la interfaz, en pixel art
  public/sprite.js · bodies-ui.js  el retrato de un personaje (ficha y ajustes), y elegir su cuerpo 3D
  public/status.js · goal.js · story.js  el estado de alguien, qué busca y qué pasó, dicho como lo diría una persona
  public/why.js            para qué es su trabajo: su épica o lo que pediste, en 32 letras
  public/cast.js           los personajes, prestados a un motor (host.cast): qué puede cada uno, pedírselo y cómo va
  public/sheet.js · answers.js  lo que ofrece la ficha de alguien, y lo que la oficina contesta sola
  public/sky.js · clock.js · zones.js  lo que se ve por el ventanal, la hora de la oficina, el país y la ciudad de cada zona
  public/maproom.js · floors-ui.js  la sala de mapas: sus pestañas, y sus diálogos (órdenes, directivas, el archivo)
  public/who.js            quién lo ejecuta: los agentes instalados y sus modelos, como un par de selectores (encargo y prompt)
  public/prompt-ui.js · ask-ui.js · ask.js  el prompt directo, y el hilo donde se contesta una pregunta
  public/targets.js · board-ui.js  a quién puede ir un encargo, y los post-its de la pizarra
  public/flow.js · purpose.js  cuánto proceso lleva un trabajo; lo que ninguna directiva puede apagar
  public/impact.js · impact-ui.js  el impacto de un pedido como dibujos (árbol y grafo) y las preguntas por lo que no está en el mapa
  public/architecture.js · architecture-ui.js  la arquitectura como dibujo (cada nivel, su ubicación) y ⚙ › Mapa
  public/settings-ui.js · settings-sections.js  ⚙ Ajustes: un área propia (#settings/<sección>) y sus secciones
  public/loops-ui.js · e2e-ui.js · services-ui.js · prompts-ui.js  los loops, la pantalla e2e, los servicios y las preguntas de los agentes
  public/pulse-ui.js · models-hud.js  la tarjeta de en qué está cada uno, y los modelos que corren ahora
  public/curation-ui.js    las propuestas del loop de conocimiento
  public/request-ui.js     lo que le pediste a un personaje mientras sigue: la misma tarjeta para todos
  public/plugins.js · works-ui.js · phone-ui.js · skill-ui.js  la parte del navegador de los plugins, sus trabajos, llamar a un experto,
                           el texto de una skill
  public/contacts-ui.js              toda la gente, como los chats de un teléfono: quién hay lo dice main.js
  public/conversation.js             lo que tú y alguien se han dicho: una sola conversación, donde sea que le hables
  public/voice.js                    hablar en voz alta: tu voz como texto, y la suya
  public/carried.js                  lo que eliges va contigo, de una pantalla a otra
  public/where.js                    desde otra parte: lo que se hace en el computador de la oficina, y dónde
  public/face-ui.js                  cara a cara: con alguien enfrente, lo que dice ahora y cómo te recibe
  public/drafts-ui.js · keys-ui.js  un personaje con código mientras se hace, y lo que hay que llenar en el computador
  public/crew-ui.js · sources-ui.js  los personajes que trabajan para ti, y el switch de red
  public/apps-ui.js        las apps: sus preguntas, su botón, cómo van y el resultado en su formato
  public/talks.js          crear algo conversando no se pierde: se vuelve a pedir hasta que la oficina conteste, y lo que quedó a medias se guarda
  public/orgs-ui.js · guests-ui.js  las organizaciones, y a quién invitas
  public/peers-ui.js       tus otras oficinas: conectar una, en qué están y a quién le puedes pedir
  public/space-ui.js       tu espacio: lo que creaste o cambiaste, y dónde queda
  public/screen-ui.js      pone los bloques de cada personaje como los quieres, y el diálogo para ordenarlos
  public/guest/guest.js    la página de quien invitaste, aparte del juego
  public/tool-kit.js · tool-picker.js  la herramienta de un plugin: revisarla, contársela a su agente, elegirla
  public/activity.js       lo que usas de la oficina, para su bitácora de actividad
  public/character.js · models.js · compact.js  un personaje como JSON, los perfiles de modelos, el tope de la compactación
  public/markdown.js       un renderer de Markdown chico y seguro (el archivo)
  public/i18n.js · locales/  los idiomas, y cada texto de la interfaz (en.js, es.js)

Los agregados gráficos (engines/, themes/; server/addons.js, server/addon-kit.js, server/marketplaces.js)
  engines/canvas/          el motor base: la oficina en pixel art, vistas frontal e isométrica (index.js, iso.js)
  themes/anime/            el elenco anime (theme.json) y su dibujo, con trazos vectoriales

La terminal (tui/)
  tui/app.js · view.js · screen.js  el juego en la terminal: su ciclo y sus teclas, la escena en medios bloques, el framebuffer
  tui/feeds.js             de dónde saca sus eventos: el servidor en el mismo proceso, u otra oficina (`watch`)
  tui/console.js           la bitácora de la terminal donde parte la oficina
  tui/monitor.js           el monitor de actividad (dentro de herdr)
  tui/follow.js            el pane de un subagente dentro de herdr
  tui/settings.js          ⚙ Ajustes en la terminal (los de todos los días)

Lo que corre junto al agente
  integrations/common/     la librería del lado del agente: proyecto, subagentes, pipelines, gates, la ruta del reporter e2e
  integrations/claude-code/  el hook de Claude Code (y los hooks del plugin)
  integrations/codex/      el hook de Codex
  integrations/opencode/   el plugin de OpenCode
  integrations/pi/         la extensión de Pi (también sus subagentes)
  integrations/playwright/ el reporter de Playwright de la oficina
  skills/                  las skills de la oficina (cualquier harness): trabajar con la oficina, declarar roles, no desviarse
  .claude-plugin/          el plugin de Claude Code y su marketplace
  teams/                   packs de equipo instalables (una skill por rol, y lo mismo como subagentes)
  examples/tienda/         un proyecto de ejemplo con equipo, pipelines y agentes

docs/                      las guías (índice en docs/README.md), cada una en inglés y en español
test/                      node --test, con agentes y herdr de mentira (test/fixtures)
```

Para cambiar quién hace qué, edita las reglas de [`server/roles.js`](../server/roles.js).
