# API de integración

[English](api.md) · **Español**

Cualquier proceso (hooks de un agente, plugins, scripts, otra app) puede enviarle eventos a la oficina y leer su estado.

| Transporte | Dirección | Para qué |
|---|---|---|
| HTTP/JSON | `http://127.0.0.1:4317/v1/…` | Enviar eventos desde cualquier lenguaje o desde `curl` |
| WebSocket | `ws://127.0.0.1:4317/v1/ws` | Recibir el estado en vivo y enviar eventos o comandos por el mismo canal |
| Socket Unix | `~/.dev-team-office/office.sock` | La misma API HTTP y WebSocket, sin puerto TCP y accesible sólo para tu usuario |

El puerto se cambia con `--port` o `$DEV_TEAM_OFFICE_PORT`; el socket, con `--socket` o `$DEV_TEAM_OFFICE_SOCKET`.

## Por qué HTTP + WebSocket y no gRPC

- **Quien produce eventos son hooks de shell y plugins JS.** Un hook de Claude Code es un comando: con HTTP basta un `curl`, mientras que gRPC exige un cliente generado desde `.proto` o una herramienta aparte como `grpcurl`.
- **El streaming que hace falta es en un solo sentido y pequeño:** el servidor empuja eventos a los visores. WebSocket lo cubre, funciona en el navegador (la vista web lo usa) y existe en cualquier lenguaje.
- **Es local.** No hay red entre servicios que justifique HTTP/2, protobuf ni contratos generados. El esquema JSON de abajo es el contrato, versionado con el prefijo `/v1`.
- **El socket Unix es la vía idiomática de IPC local en macOS:** permisos de archivo (`0600`), sin choques de puertos, y `curl --unix-socket` lo soporta.

## Endpoints

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/health` | | `{ ok, name, version, pid, uptime, url, socket, lang, herdr, mode, root, unconnected }` (`mode`: `terminal` o `background`; `root`: la carpeta de la instalación; `unconnected`: los agentes instalados aquí que no están conectados, `[{ id, label, fix }]`) |
| `GET` | `/v1/state?office=<id>` | | El estado de una oficina (por defecto, la que se está mirando): `{ sessions, roles, log, tasks, pipelines, targets, appearance, weather, office, offices, prefs, herdr, asks }` |
| `POST` | `/v1/events/<source>` | Un evento o un array de eventos | `{ ok, accepted, ids }` |
| `POST` | `/v1/events?source=<source>` | Igual que la anterior | Igual |
| `POST` | `/v1/messages` | Un mensaje del protocolo WebSocket (`chat`, `poke`, `command`, `event`) | `{ ok, … }` |
| `POST` | `/v1/commands` | `{ action: "demo" \| "demo-pi" \| "stop-demo" \| "reset", speed?, office? }` | `{ ok }` |
| `GET` | `/v1/ws` | Upgrade a WebSocket | Ver abajo |

`<source>` dice cómo interpretar el cuerpo:

- **`claude-code`:** el JSON nativo que los hooks de Claude Code reciben por stdin. Se puede enviar tal cual.
- **`codex`:** el JSON nativo de los hooks de Codex (los mismos campos que Claude Code); sus herramientas se traducen (`shell` → `Bash`, `apply_patch` → `Edit`, `update_plan` → la pizarra).
- **Cualquier otro nombre** (`pi`, `opencode`, `mi-agente`…): el formato genérico, y el nombre aparece como origen en la bitácora.

Las rutas antiguas (`POST /event/<source>`, `GET /api/state`, `/ws`) siguen funcionando.

Un evento puede decir a qué **oficina** va (`office`, o `devteam_office` en el JSON de un hook de Claude Code) y en qué **pane de herdr** corre (`pane` o `herdr_pane`). Si no, va a la oficina de su sesión, a la del agente registrado cuya ruta contiene su `cwd`, o a la principal. Un evento **sin sesión** pero con `cwd` (el skill o el MCP de un agente que no conoce su id) cae en la sesión más reciente de esa carpeta.

## btw: preguntas al margen

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `POST` | `/v1/ask` | `{ text, office?, from?, role?, session?, wait? }` (`role`: el personaje al que le preguntas, que contesta desde el proyecto y la tarea en que trabaja; `session`: la que contesta) | `202 { ok, ask }` enseguida; con `wait: true`, `200 { ok, ask }` cuando llega la respuesta |
| `GET` | `/v1/asks?office=<id>&limit=20` | | `{ ok, asks }`: las últimas, con `{ id, office, agent, question, answer, status, error, from, forked, role, createdAt }` |
| `POST` | `/v1/asks/<id>/react` | `{ mark: "up" \| "down" \| null, why? }` | `{ ok, ask }`: qué te pareció una respuesta, igual que en un pedido |

La pregunta la contesta el agente de turno de la oficina (la sesión más reciente, bifurcada y en sólo lectura; o el agente registrado de la oficina). `status`: `asking` → `answered` | `failed`. En la oficina llegan como eventos `btw` con `phase` `ask`, `answer` o `failed`, y a los visores de esa oficina como `{ type: "ask", ask }`.

Un `role` al que se le pregunta por lo que hace (cualquiera salvo el `manager`) y que ahora no trabaja en nada, sin `session`: `400 { ok: false, code: "idle", error }`, donde `error` dice con quién ir. No corre ningún agente y no queda en la bitácora.

## Proyectos y áreas (la empresa)

Un proyecto es una **oficina** en la API (`/v1/offices`): un piso del edificio con su personal, sus indicaciones y su autonomía, en un **área**.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/areas` | | `{ ok, areas: [{ id, name, instructions, custom, projects: [ids de oficinas] }] }` (`general` primero: siempre está) |
| `POST` | `/v1/areas` | `{ name, instructions? }` | `201 { ok, area }` (`400` si ya hay una con ese nombre) |
| `PUT` · `DELETE` | `/v1/areas/<id>` | `{ name?, instructions? }` · | `{ ok, area }` · `{ ok }`: sus proyectos pasan a `general`, que no se elimina |
| `GET` · `POST` | `/v1/offices/<id>/retro` | `POST { learnings, task? }` (uno por línea) | La retro (la alfombra de la mesa de reuniones): `GET` responde `{ ok, task: { id, text, status, agent }, suggestions }` (los aprendizajes que la oficina sugiere de lo que dijo la última tarea del proyecto, sin modelo); `POST` guarda los que dejas en el archivo (una nota con la etiqueta `retro`), `{ ok, saved, entry? }`, y el equipo se junta en la mesa (`{ kind: "retro", lines }`). Sin ninguno, no se guarda nada |
| `GET` | `/v1/offices/<id>/narrate?role=<rol>&sub=<subagente>&name=&title=` | | Lo que hizo ese personaje últimamente, en una frase (el narrador): `{ ok, text, source: model \| rules \| none }`. Con `prefs.narrator` encendido, un modelo rápido la escribe desde los hechos de la bitácora (guardada según lo que vio); si no, por reglas. Al terminar un turno, con el modelo encendido, hasta tres de los que trabajaron en él lo dicen sobre su cabeza (`{ kind: "narrate", role, text }`) |


| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/offices` | | `{ ok, offices, view }`: cada una con `{ id, name, custom, area, kind, timezone, ownTimezone, location, instructions, autonomy, place, country, city, agents, sessions }`; `view`, la que se está mirando |
| `POST` | `/v1/offices` | `{ name, area?, kind?, harness?, path?, timezone?, location?, instructions?, autonomy? }` (`autonomy`: `guided` \| `balanced` \| `autonomous`; vacía o `null`: la de la empresa. `kind`: `dev` (por defecto) \| `research` \| `marketing`; los dos últimos llegan con lo suyo: su agente (`harness`, `claude-code` por defecto) registrado en `path` o en `departments/<id>/` junto a la base, sus indicaciones, skills, conectores y expertos) | `201 { ok, office, setup? }` (`setup`: `{ ok, agent, installed: [{ name, kind, ok, action \| reason }], experts }`); la sala de mapas toma nota (`{ type: "floor", event: { floor: "exec", kind: "department" } }`) |
| `GET` | `/v1/offices/<id>` | | `{ ok, office }` |
| `PUT` | `/v1/offices/<id>` | `{ name?, area?, kind?, timezone?, location?, instructions?, autonomy? }` (`null`: la de la empresa / la de la zona; `""` borra las indicaciones) | `{ ok, office, setup? }` (otro `kind`: lo suyo, sin pisar lo que ya hay) |
| `DELETE` | `/v1/offices/<id>` | | `{ ok }`; sus agentes pasan a la principal (`main`, que no se elimina) |
| `POST` | `/v1/offices/<id>/standup` | | La daily ahora, para saber lo último: lo que pasó **desde la daily anterior de la oficina** (la primera, las últimas 24 horas; nunca más de una semana). `{ ok, office, name, date, since, from, lines: [{ role, text }], people: { rol: "Diego (Backend)" }, waiting, open, empty, entry, text }`: `from` es desde cuándo, en palabras (`"desde las 14:05"`; `null` la primera vez), cada línea dice lo que hizo ese personaje y en qué está ahora (`Ahora: …`), y `text` es todo junto en Markdown. La bitácora de la oficina recibe un evento `standup` (`{ kind: "standup", role: "manager", text, lines, waiting, open }`, el juego reúne al equipo en la mesa) y, si pasó algo, su acta va al archivo (`entry`: tipo `minute`, etiqueta `daily`). También ocurre sola una vez al día, desde las 9:30 en la zona horaria de la oficina. Por WebSocket: `{ type: "standup", all? }` |
| `POST` | `/v1/standup` | | La daily de la empresa: la de todos los departamentos a la vez, `{ ok, reports: [ … como arriba ], text }` |

Cada oficina es un **proyecto**. Las `instructions` de su área, las suyas (cómo se trabaja ahí) y las de la carpeta de cada proyecto van arriba de cada encargo, pipeline, directiva y pregunta a sus proyectos, bajo la línea 📁 del alcance, como líneas `📋 …` con el texto en líneas `│ …` (la oficina saca esa cabecera del título de la pizarra):

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `PUT` | `/v1/projects/instructions` | `{ path, instructions }` (una carpeta absoluta que exista; `""` las borra) | `{ ok, path, instructions }`. También `instructions` en `POST`/`PUT /v1/agents` (son de la carpeta: todos sus agentes las comparten) |

`timezone` es una zona IANA (`Europe/Madrid`); de ella salen la hora y el país de la oficina. `location` es su propia ciudad: un nombre (`Valparaíso`), coordenadas (`-33.45,-70.65`) o las dos cosas, como la guarda el buscador de ciudades (`Concepción, Región del Biobío (-36.8270, -73.0498)`). `place` es la ciudad que usa, `{ name, lat, lon }`: la suya, la de la empresa (`prefs.city`) si hereda la zona horaria, o la de la zona horaria. Los cambios se difunden como `{ type: "offices", offices }`.

| Método | Ruta | Responde |
|---|---|---|
| `GET` | `/v1/places?q=<texto>&timezone=<zona>` (o `&office=<id>`) | `{ ok, country, places, offline? }`: las ciudades del país de esa zona que empiezan con `q` (el geocodificador de Open-Meteo), cada una con `{ name, region, country, lat, lon, label, location }`; `location` es lo que se guarda. Con `DEV_TEAM_OFFICE_WEATHER=off` o sin conexión, `offline: true` y sin ciudades |

## Los pisos compartidos: directivas y archivo

Las órdenes, las directivas y el archivo de la sala de mapas sirven a todas las oficinas (no dependen de la oficina que se mira).

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/directives?limit=` | | `{ ok, directives, overview }`: cada directiva `{ id, title, text, status, source, done, total, parts: [{ target, name, harness, office, kind: task \| run, ref, status, detail }], createdAt, updatedAt }`; `overview`, cada oficina `{ id, name, agents, working, waiting, tasks, title, lastAt, errors, context, waitMin, health }`: `errors` de la última hora (un test rojo en TDD no es error), `context` lo que les queda a sus agentes (el más bajo, 0–1; `null` si ninguno lo informa), `waitMin` cuánto hace que te espera, `autonomy` (su nivel o `company`), `flow` sus últimos 7 días `{ briefs, done, failed, leadMin }` (la mediana de minutos de enviado a hecho), `health` `ok` \| `warn` (te espera, 3+ errores o menos de 25 % de contexto) \| `bad` (te espera hace 15+ min, 10+ errores o menos de 10 % de contexto) |
| `GET` | `/v1/map` | | El mapa de la empresa: `{ ok, departments: [{ id, name, projects: [{ id, name, path, harness, components: [{ name, path, declared, id?, description? }] }] }] }`. Los componentes de un proyecto se detectan de su carpeta (sus workspaces en `package.json` o `pnpm-workspace.yaml`; si no, `apps/*`, `packages/*`, `services/*`, `libs/*`…), más los declarados |
| `POST` · `DELETE` | `/v1/components` · `/v1/components/<id>` | `{ project: id de agente \| ruta, name, path?, description? }` | Declara un componente de un proyecto (`path`: su carpeta dentro de él; con el mismo nombre se actualiza) · quita uno declarado |
| `POST` | `/v1/orders` | `{ text }` | La orden de la CEO (la pestaña 🏛 Órdenes de la sala de mapas): sólo palabras; la planificación la reparte según su impacto (y el análisis del modelo de ⚙ › Modelos, si lo hay). `201 { ok, directive, ignored: [lo que no está en el mapa], insight }`; `422 { noArea }` si no toca nada (no se manda nada) |
| `POST` | `/v1/directives/plan` | `{ text, offices?, targets?, systems?, think? }` | El impacto antes de que salga: `{ ok, map: { departments: [{ id, name, impacted, why, projects: [{ id, name, kind, infra, impacted, why: named \| chosen \| part \| department \| resource \| model \| …, how?, level?, components: [{ name, path, impacted }] }] }], systems, resources: [{ key, name, kind, tech, location, state, source, techOnly?, impacted: named \| model \| null, projects: [{ id, name, how }] }], unknown: [{ phrase, name, key, kind: component \| queue \| topic \| …, question, source? }], links?, insight?, targets, matched }, text }`. Por las palabras del pedido: los departamentos, proyectos, componentes e infraestructura que nombra, más los elegidos; `unknown` es lo que parece nombrar y no está en el mapa («el servicio de notificaciones», `billing-api`, «la cola de reembolsos»). Con `think: true` además le pregunta al modelo elegido en ⚙ › Modelos (lo espera): `insight: { ok, model, ms, error? }`, y en el mapa el `how` y el `level` de cada proyecto, los proyectos que agregó (`why: "model"`), sus preguntas (`source: "model"`) y `links` entre proyectos y recursos; ese análisis se guarda 30 min, y la directiva del mismo texto sale con él. El piso de la dirección lo muestra (`kind: "impact"`, o `"think"`) |
| `POST` | `/v1/directives` | `{ text, title?, offices?: [id \| nombre \| "all"], targets?: [id de agente \| ruta], answers?, exact?, ask?, from? }` | `201 { ok, directive, created }`: va a los proyectos que encuentra su impacto (con `exact`, sólo a los `targets` y a los que nombró una respuesta). Si el pedido nombra algo que no está en el mapa y no tiene respuesta, `409 { ok: false, needsAnswers, map, text, error }` (`ask: false` se lo salta). `answers: [{ key \| name, action, project?, path?, where?, harness?, office?, kind?, how?, department? }]`. Un componente: `exists` lo mapea como componente de ese proyecto (y carpeta), `create` también y su parte dice que hay que crearlo, `repo` es un repositorio aparte en `where` (una carpeta: se registra como proyecto con `harness` en `office`, en `registered`; una URL: queda anotada como un recurso `repo`), `newRepo` crea vacía la carpeta `where` y la registra (su encargo dice que lo arme), `resource` es infraestructura (`kind`, `where`, la usa `project` como `how`), `department` crea el departamento (`created`). Infraestructura: `exists` (dónde vive, y quién la usa y cómo) o `create` (la crea `project`: queda planificada y es suya). Todas las respuestas se revisan antes de aplicar ninguna. Cada parte lleva `components`, `fresh` (los nuevos) y `resources` (la infraestructura que toca), y su encargo los dice, con lo que tiene que crear y el análisis del modelo; una parte que no se pudo mandar queda `failed` con el motivo |
| `POST` | `/v1/impact/answers` | `{ text, targets?, systems?, answers, target }` | Las respuestas de un encargo solo (el 🗺 del diálogo de encargo): quedan en el mapa como en una directiva, y `{ ok, lines, created, registered, others }` devuelve las líneas que lleva su encargo (`lines`, para `target`: un id de agente o `system:<id>`) y los otros proyectos que el pedido también toca (`others`) |
| `GET` | `/v1/directives/<id>` | | `{ ok, directive }` |
| `POST` | `/v1/directives/<id>/cancel` | | `{ ok, directive }`: cancela lo que sigue en curso |
| `GET` | `/v1/knowledge?q=&kind=&office=&limit=&from=agent` | | `{ ok, entries, counts }`: sin su texto (en su lugar, un `excerpt`); con `q`, las que mejor coinciden. `from=agent` le cuenta al archivo (el manager lo dice junto a su vidrio) que busca un agente |
| `POST` | `/v1/knowledge` | `{ kind, title, body?, name?, tags?, office?, source?, config?: { command, args } \| { url }, proposals? }` (`proposals`, las de un paper: `[{ target: "company" \| el id o nombre de un departamento \| la carpeta de un proyecto, text }]`, guardadas como `config.proposals: [{ target: company \| office \| project, ref, text, applied }]`) | `201 { ok, entry, created }` (una skill o un conector con un `name` que ya existe: `200`, actualizado) |
| `GET` · `PUT` · `DELETE` | `/v1/knowledge/<id>` (`?from=agent`: cuenta como una lectura) | `PUT`: los campos a cambiar | `{ ok, entry }` · `{ ok }` |
| `POST` | `/v1/knowledge/<id>/install` | `{ targets: [id de agente] }` | `{ ok, results: [{ target, name, harness, ok, action: created \| updated \| same, reason?: exists \| manual \| invalid \| harness \| unknown, file, rel }] }` |
| `POST` | `/v1/knowledge/generate` | `{ kind: skill \| connector \| note \| doc \| paper \| article, text, target, gaps?, playlist?, sources? }` (un paper o un artículo sin `target` va al agente de I+D; las fuentes de un artículo son una `playlist` (sus transcripciones en el archivo) y/o `sources` (ids de entradas); `gaps: true`, un paper sobre los vacíos abiertos del archivo, que van en su encargo) | Como un encargo: `{ ok, task \| run }` (el agente guarda el resultado con `save_knowledge`) |
| `POST` | `/v1/knowledge/<id>/incorporate` | `{ only?: [índice] }` | Las propuestas de un paper o de un artículo (todas, o las de `only`) a las indicaciones: los estándares de la empresa, las de un departamento, las de un proyecto; un texto que ya está no se agrega dos veces. `{ ok, entry, results: [{ index, target, ref, ok, action: added \| there \| full \| gone }] }`, y el evento del piso `{ floor: "archive", kind: "incorporated", text, n }` |
| `GET` | `/v1/knowledge/search?q=&office=&project=&k=&source=&from=agent` | | **El RAG:** `{ ok, results: [{ id: "<entrada>§<n>", entryId, kind, title, heading, label, text, scope: project \| department \| company, origin, score }], terms: [{ term, definition, synonyms }], semantic }`. Por palabras (FTS5) y, con un proveedor de embeddings, por significado, fusionados. `from=agent` registra como vacío una pregunta que no contesta |
| `POST` | `/v1/knowledge/import` | `{ url }` (una URL que tome un plugin, como un video o una playlist de YouTube mientras la investigadora de YouTube está encendida: sus transcripciones) o `{ name, text \| base64 }`, más `kind?` (doc), `title?`, `office?`, `project?`, `tags?`, `validUntil?` | `201 { ok, entry }`: su texto legible (Markdown, texto, CSV, JSON, HTML; PDF y Word con `pdftotext`/`pandoc`), indexado. `400 { code: format \| convert \| empty \| tooBig \| url \| fetch }` |
| `GET` | `/v1/knowledge/gaps?office=` | | `{ ok, gaps: [{ id, query, office, project, source, count, firstAt, lastAt }] }`: lo que los agentes buscaron y no encontraron |
| `POST` | `/v1/knowledge/gaps/<id>/resolve` | | `{ ok }` |
| `GET` | `/v1/archive/schema` | | `{ ok, item, kinds: [{ kind, description }], send }`: **el item estándar del archivo** como JSON Schema (draft 2020-12), para que cualquier programa lo valide |
| `POST` | `/v1/archive/items` | `{ items: [item] }`, una lista, un item, o NDJSON (`content-type: application/x-ndjson`, un item por línea); hasta 200. Cabecera `x-source`: quién lo manda | **La entrada estándar del archivo, para todos los tipos.** Un item es `{ kind (doc por defecto), title, body \| file: { name, text \| base64 } \| fetch: URL, origin?, tags?, office?, project?, source?, validUntil?, name?, command?, args?, url?, proposals?, excerpt?, imagePrompt? }`. Una URL de `fetch` que toma un plugin (una playlist de YouTube) trae sus entradas. **El mismo tipo y `origin` otra vez** (una URL o tu propio id, `crm:ticket/123`) actualiza esa entrada, o la deja si nada cambió; una skill o un conector es uno por nombre. Cada item contesta por su cuenta: `{ ok, created, updated, same, failed, results: [{ index, ok, action: created \| updated \| same, id, kind, title } \| { index, ok: false, error }] }` (`201` si se creó alguno, `400` si fallaron todos). Por MCP: `add_to_archive` |
| `GET` · `POST` | `/v1/archive/index` · `/v1/archive/reindex` | | `{ chunks, embedded, model, embeddings, running, error }` · `{ ok, chunks }` |

`kind` es `note`, `decision`, `doc`, `minute` (el acta de una directiva), `skill`, `connector`, `paper` (de I+D, con sus propuestas), `article` (de I+D, para lectores de fuera: `config.excerpt`, `config.imagePrompt` y sus conclusiones clave como `config.proposals`) o `prompt` (un prompt enviado a un agente, guardado automáticamente: `config.prompt`, `config.result`, `config.agent`, `config.model`, `config.session`, `config.status`, `config.mode`, `config.taskId`, `config.cwd`; su cuerpo es el prompt y el resultado en Markdown). Una entrada puede llevar su `origin` (la URL de donde vino). Por WebSocket todos los espectadores reciben `{ type: "directives", directives }`, `{ type: "overview", overview }`, `{ type: "archive", archive: { counts, recent } }` y lo que pasa en la sala de mapas, `{ type: "floor", event: { floor: exec \| archive, kind, text, … } }` (`exec`: las órdenes; `archive`: el archivo. El de una directiva nueva, `kind: "directive"`, lleva su `id` y los `ids` de las oficinas que la tomaron); el cliente puede mandar `{ type: "directive", text, offices?, targets? }` y `{ type: "directive_cancel", id }`.

## Fuentes de datos

Los cables del switch (`server/sources.js`): `GET`/`POST /v1/sources`, `GET`/`PUT`/`DELETE /v1/sources/<id>`, `POST /v1/sources/<id>/plug` y `/unplug`, y `GET`/`POST /v1/sources/<id>/read` (sus datos tal cual). Las claves sólo como `${VARIABLE}`. Los pedidos de la antena: `GET /v1/antenna` y `POST /v1/antenna/requests/<key>/accept` o `/discard` ([la antena](sources.es.md#la-antena-claude-duet-y-las-sesiones-remotas)). [Más](sources.es.md#la-api)

## Personajes que trabajan para ti

Los personajes hechos de datos (`server/kernel.js`). [Más](characters.es.md)

| Ruta | Qué hace |
|---|---|
| `GET /v1/crew` | `{ ok, crew, alerts }`: quiénes hay, con sus pasos en palabras, y lo que tienen que contarte |
| `GET /v1/crew/sdk` | El contrato, en palabras |
| `POST /v1/crew` | Una receta para guardar, como disponible |
| `POST /v1/crew/cast` `{ messages: [{ who: "you" \| "model", text }], recipe?, plan?, turn? }` | Un turno de la conversación: `{ ok, say, recipe, missing, about }`, o `{ ok, say, plan, way, lacks }` si hace falta código (`way`: `turnOn` o `computer`, con lo que falta) Con `turn` (8 a 64 letras, números, `-` o `_`), el mismo cuerpo dicho otra vez dentro de media hora recibe la misma respuesta sin preguntarle dos veces al modelo; `POST /v1/apps/make` también lo recibe. |
| `POST /v1/crew/try` `{ recipe \| id, inputs?, office? }` | Lo que haría; nada se envía, se guarda ni se recuerda |
| `POST /v1/crew/<id>/hire` `{ needs, inputs?, office? }` | `409` con los `needs` de ahora si no son los que permites |
| `POST /v1/crew/<id>/rest` · `/work` · `/run` | Pausarlo, que vuelva a trabajar, o una vez ahora |
| `GET` · `DELETE /v1/crew/<id>` | Uno de ellos · despedirlo |
| `PUT /v1/crew/<id>/body` `{ body }` | El cuerpo 3D que lleva (un id de `GET /v1/bodies`), o `null` |
| `GET /v1/drafts` | Los personajes con código en preparación: `{ drafts: [{ id, status, name, look, does, missing, keys, programs, sites, uses, error, details }] }` (`status`: `planned`, `building`, `checking`, `ready` o `failed`) |
| `POST /v1/drafts/<id>/build` · `/on` · `DELETE /v1/drafts/<id>` | Que un agente lo escriba (o lo arregle) · encenderlo, o `409` con lo que falta (`missing`) · descartarlo |
| `PUT` · `DELETE /v1/keys/<plugin>/<clave>` `{ value }` | Guardar o quitar una clave que ese plugin pide: `{ ok, place }`. Ninguna ruta la devuelve |
| `POST /v1/alerts/<id>/done` · `/accept` | Visto · aceptar el trabajo que propone |

Quien mira recibe `{ type: "crew" }`, `{ type: "alerts" }` y `{ type: "crew-act", id, what, to, text }` (lo que dicen o hacen en la escena).

## Plugins

Los plugins de personas (`server/plugins.js`): cuáles hay, encendidos o apagados, dónde trabajan, y las rutas propias de cada uno. [Más](plugins.es.md)

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/plugins` | | `{ ok, plugins: [{ id, version, icon, name, description, builtin, enabled, running, error, departments, chosen, kinds, persona, client, skills, tables, state }] }` |
| `PUT` | `/v1/plugins/<id>` | `{ enabled?, departments?: [oficina] \| null, persona?: { name… } \| null, agent?: id \| null }` | `{ ok, plugin }`: `departments: null` es automático (los departamentos de sus tipos); `agent` es quién hace su trabajo (`null`: el agente del departamento, nunca un repositorio de código solo); los navegadores reciben `{ type: "plugins" }` |
| `DELETE` | `/v1/plugins/<id>/data` | | `{ ok, dropped }`: sus tablas y su carpeta (`409` mientras está encendido) |
| `GET` | `/v1/plugins/tools` | | `{ ok, tools: [{ plugin, name, title, description, inputSchema }] }`: las herramientas MCP de los plugins encendidos |
| `POST` | `/v1/plugins/tools/<nombre>` | `{ args }` | `{ ok, plugin, text, data }` |
| `POST` | `/v1/plugins/<id>/brief` | `{ action?, text?, office?, source?: { work \| knowledge }, count? }` | `201 { ok, work, task }`: un trabajo para el agente que hace su trabajo (una de sus acciones rápidas, `persona.actions`, más tus palabras, y la fuente desde la que sigue); `office` elige uno de sus departamentos (el primero si no lo das). `409` si está apagado o no tiene agente |
| `GET` | `/v1/works?plugin=&parent=&limit=` | | `{ ok, works }`: lo que hicieron las personas, con su texto, archivos (`url`) y lo que salió de cada uno. [Más](plugins.es.md#el-trabajo-de-un-plugin-es-la-entrada-del-siguiente) |
| `GET` · `POST` | `/v1/plugins/<id>/personas` | `{ name, agent, slug?, look?, departments? }` | Los personajes de un plugin, y otro más (`201`). `PUT` · `DELETE` `/v1/plugins/<id>/personas/<slug>`. [Más](plugins.es.md#un-plugin-varios-personajes) |
| `GET` | `/v1/works/next?kind=` | | `{ ok, next }`: las acciones de plugins que toman ese tipo de trabajo |
| `POST` | `/v1/works` | `{ character, text?, action?, source?, count?, office?, after? }` | `201 { ok, work, task }`: pedirle algo a cualquier personaje (`plugin:<id>[:<persona>]` o `crew:<id>`). Con `text` basta. `after`: el id de un pedido anterior a ese mismo personaje, desde el que sigue. También `{ plugin, action, … }`, como el encargo de arriba. [Más](characters.es.md#pedirle-algo-y-cómo-contesta) |
| `GET` · `DELETE` | `/v1/works/<id>` | | `{ ok, work }` · `{ ok }` |
| `POST` | `/v1/works/<id>/tell` | `{ say: progress \| ask \| deliver \| fail, text, options? }` | `{ ok, work }`: lo que el personaje le dice a la oficina (MCP `tell_office`); `409` si ya terminó |
| `POST` | `/v1/works/<id>/answer` | `{ text }` o `{ skip: true }` | `{ ok, work }`: tu respuesta a su pregunta (o que decida) |
| `POST` | `/v1/works/<id>/cancel` · `/v1/works/<id>/seen` | | `{ ok, work }`: ya no lo quieres · ya viste cómo terminó |
| `POST` | `/v1/works/<id>/react` | `{ mark: "up" \| "down" \| null, why? }` | `{ ok, work }`: qué te pareció lo que entregó (`null` lo deshace). La próxima vez se le recuerdan las últimas |
| `POST` | `/v1/works/<id>/deliver` | `{ title?, text, files?, data?, next?, character? }` | `{ ok, work }`: lo que entregó el agente (MCP `deliver_work`); archivos dentro de su carpeta; `next`, hasta 3 cosas que quizás quieras pedirle después |
| `GET` | `/v1/works/<id>/files/<n>` | | Una de sus imágenes |
| cualquiera | `/v1/plugins/<id>/api/…` | | Las rutas propias del plugin (`409` si está apagado). Las de la investigadora de YouTube: [Plugins](plugins.es.md#sus-rutas) |
| `GET` | `/plugins/<id>/client/…` · `locales/…` · `assets/…` | | Su parte del navegador (nunca su código de servidor) |

## Motores y temas

Lo que dibuja la oficina y cómo se ve su gente (`server/addons.js`). Los temas contestan lo mismo en `/v1/themes`. [Más](engines.es.md)

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/engines` | | `{ ok, engines: [{ id, version, icon, name, description, author, license, homepage, preview, base, builtin, installed, active, error, client, views, context, sdk, overrides, look, from }] }` (un tema: su `cast` en vez de `views`, `context`, `sdk`, `overrides` y `look`) |
| `PUT` | `/v1/engines/<id>` | `{ active?, installed? }` | `{ ok, engine }`: `active: true` lo enciende (y apaga el otro), `false` vuelve al base; `installed: false` lo desinstala. `404` no existe, `409` el base no se desinstala, o no se puede encender |
| `POST` | `/v1/engines/scan` | | `{ ok, engines, themes }`: mira otra vez las carpetas |
| `GET` | `/engines/<id>/client/…` · `assets/…` | | Sus archivos, para el navegador (sólo de los instalados) |

De dónde salen más: tus fuentes (`server/marketplaces.js`). [Más](engines.es.md#tus-fuentes-un-marketplace-privado)

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/marketplaces` | | `{ ok, marketplaces: [{ id, kind, source, name, description, items: [{ type, id, version, state }] }] }`. `state`: `new`, `installed`, `update` (trae otra versión) o `taken` (ese id ya es de otro) |
| `POST` | `/v1/marketplaces` | `{ source }` | Agrega una: `usuario/repositorio`, una URL de git o una carpeta. `400` si no se entiende o trae una clave |
| `POST` | `/v1/marketplaces/<id>/update` | | La lee otra vez (un repositorio se vuelve a clonar) |
| `POST` | `/v1/marketplaces/<id>/install` | `{ type: "engine" \| "theme", id }` | Instala o actualiza uno de los suyos |
| `DELETE` | `/v1/marketplaces/<id>` | | La quita; lo instalado queda |

Cuando uno cambia, el servidor manda `{ type: "addons", engines, themes }` por WebSocket; las dos listas también llegan en el primer mensaje.

## Actividad

La bitácora de actividad (`server/activity.js`, ⚙ › General › Actividad): lo que usas de la oficina, en qué trabajan los agentes y cómo termina, y las llamadas de la oficina a su modelo, contado por día. Nunca el texto de un prompt o de un comando.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/activity?days=30` | | `{ ok, since, days, record, work: { turns, hours, fails, byOffice, roles, experts, tools, subagents }, ui: [{ what, n }], unused: [what], model: [{ what, n, tokens }], text }` |
| `POST` | `/v1/activity` | `{ what }` o `{ list: [what] }` (hasta 50), `office?` | `{ ok, n }`: lo que usaste (`settings:<sección>`, `plugin:<id>`, `dialog:<id>`, `floor:<id>`, `view:<modo>`…); lo demás no se cuenta. Mientras `activity.record` esté apagado no se guarda nada |

## Servicios en segundo plano

Los servicios que un agente deja corriendo (un servidor de desarrollo, un watcher, una cola…). La oficina los lista y muestra lo que imprimen; nunca los levanta ni los detiene.

| Método | Ruta | Responde |
|---|---|---|
| `GET` | `/v1/services?office=<id>` | `{ ok, services }`: cada uno `{ id, name, command, cwd, log, agent, session, role, status: "running" \| "ended", pids, startedAt, endedAt }`, primero los que corren |
| `GET` | `/v1/services/<id>/log?from=<byte>` | `{ ok, text, offset, size, status, reset?, missing? }`: sin `from`, el final de su log (64 KB); con él, lo que llegó después de ese byte (pasa el último `offset`). `reset`: el archivo se achicó y empieza de nuevo. Sin los colores de la terminal |
| `POST` | `/v1/services/<id>/terminal` | `{ ok, pane }`: dentro de herdr, un pane debajo del de su agente que sigue el log (`tail -n 200 -F`). Fuera de herdr, `409` |

- **De dónde salen:**
  - un `Bash` de Claude Code con `run_in_background` (su `backgroundTaskId`; Claude escribe la salida en `/tmp/claude-<uid>/…/tasks/<id>.output`);
  - un comando de cualquier agente mandado a segundo plano con su salida a un archivo (`npm run dev > dev.log 2>&1 &`, `nohup … > out.log &`), en un `tool_end` con `input.command`;
  - una integración que lo reporta tal cual: `{ kind: "service_start", id, command, cwd, log }` y `{ kind: "service_stop", id }`.
- **¿Sigue corriendo?** Quien tiene su log abierto es el servicio (`lsof`); cuando nadie lo tiene, terminó. `KillShell`/`TaskStop` también lo terminan. Sin `lsof` cuenta como corriendo hasta que el agente lo detiene o (los de Claude Code) termina su sesión. Uno terminado sigue en la lista 30 minutos.
- **En vivo:** la lista le llega a quien mira esa oficina como `{ type: "services", services, office }`, y viene en el snapshot (`state.services`). La bitácora lo cuenta con los eventos `service_up` y `service_down` (`{ role, service, text }`).

## Lo que te preguntan los agentes (dentro de herdr)

Cuando un agente te pregunta algo en su pantalla (un permiso, una pregunta con opciones), la oficina lo lee del pane de herdr del agente, y tu respuesta se aprieta ahí: las mismas teclas que apretarías tú.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/prompts?office=<id>` | | `{ ok, prompts }`: cada una `{ id, rev, pane, agent, project, office, question, summary, options: [{ label, detail }], cursor, since }`, la más antigua primero. `cursor` es la opción marcada en la pantalla; `summary`, la pregunta en una línea |
| `POST` | `/v1/prompts/<id>/answer` | `{ rev, option }` o `{ rev, cancel: true }` | `{ ok, pane, keys, answer }`. `option` cuenta desde 0; `cancel` aprieta Esc. Antes de apretar nada la oficina vuelve a leer la pantalla: si la pregunta ya no está o `rev` no es la que muestra, `409` y no se aprieta nada. Fuera de herdr, `409` |

Las de **Claude Code** llegan por su hook `PermissionRequest`, sin herdr (`pane: null`, con su `session`): `rev` es obligatorio, `cancel` es un no, y `more: true` dice que falta otra respuesta de la misma pregunta. El hook espera en `POST /v1/hooks/claude-code/permission` (`{ decision }`, `{ again }` o `{ stop }`).

- **Cómo se lee:** en cada vuelta (2,5 s) la oficina lee el final del pane de cada agente (`herdr pane read`). Una pregunta es un cursor (`→`, `❯`, `›`) sobre una de varias opciones, con la ayuda «↑↓ … enter» del agente u opciones numeradas. Una lista mientras escribes (autocompletar) no lo es.
- **En vivo:** `{ type: "prompts", prompts, office }` a quien mira esa oficina, y en el snapshot (`state.prompts`). Una pregunta nueva también llega a la bitácora como evento `waiting` («Pi te pregunta: …»), salvo que acabe de llegar el del propio agente (el hook de permisos de Claude Code).

## herdr: panes

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/panes` | | `{ ok, available, pane, workspace, panes }`: los panes que la oficina sigue (`{ pane, office, role, title, agent, kind, status, main? }`) |
| `POST` | `/v1/panes` | `{ pane, parent?, role?, title?, command?, agent?, office?, cwd? }` | `{ ok, office, role }`. Un agente anuncia un pane que abrió para una actividad (lo hace `dev-team-office pane`); la oficina se lo asigna a alguien del equipo hasta que se cierra |
| `POST` | `/v1/herdr/launch` | `{ cwd?, agent? }` | `{ ok, pane, agent }`: abre el agente en un pane nuevo (lo que hace la oficina al empezar) |

Los panes llegan a la oficina como eventos `pane_open`, `pane_close` y `pane_state` (`{ pane, role, text, state? }`), y su estado a las interfaces como `{ type: "herdr", herdr }`.

**Un pane por subagente.** Cada `subagent_start` abre un pane (`kind: "sub"`) bajo el del agente que lo lanzó (el `pane` de sus eventos) o, si no se sabe, bajo el de la oficina; los que corren a la vez van uno al lado del otro. En el pane corre `dev-team-office follow --session <s> --sub <subId> --office <o>`, que muestra los eventos con ese `subId`. El pane se cierra solo cuando el subagente terminó y lleva unos segundos sin reportar. Se apaga con el ajuste `herdr.subagents`.

## Agentes (el mantenedor) y prompts

Un agente es una ruta completa + el CLI que la atiende (`claude-code`, `opencode`, `pi`, `codex` o `antigravity`; el `agy` de Antigravity la oficina lo lanza en segundo plano (`agy -p`), todavía nunca en un pane de herdr; sus hooks, que instala `setup`, muestran sus pasos en vivo como los de cualquier agente). Se guarda en la base SQLite de la oficina (`~/.dev-team-office/office.db`). Lo que trae su ruta (Errementari, comandos, prompts, `.devteam/`) se detecta en cada consulta: son sus `entries`, las entradas por las que un prompt arranca el pipeline de su harness.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/agents` | | `{ agents }`: los registrados y las sesiones abiertas sin registrar (`registered: false`) |
| `POST` | `/v1/agents/detect` | `{ path }` | `{ exists, name, harnesses, kinds, entries }`: lo que hay en esa ruta, sin guardar nada |
| `POST` | `/v1/agents` | `{ path, harness, name?, bin?, args? }` | `201 { ok, agent }` |
| `GET` | `/v1/agents/<id>` | | `{ agent, prompts }`: con su historial |
| `PUT` | `/v1/agents/<id>` | lo que cambie: `{ path?, harness?, name?, bin?, args? }` | `{ ok, agent }` |
| `DELETE` | `/v1/agents/<id>` | | `{ ok }` (su carpeta no se toca) |
| `POST` | `/v1/agents/<id>/prompt` | `{ text, entry?, session? }` | `{ ok, task }` o `{ ok, run }` |
| `GET` | `/v1/agents/<id>/mcp` | | Los servidores MCP que ese agente ya tiene, leídos de su propia configuración (la de su carpeta, la tuya y, en Claude Code, los conectores de tu cuenta de Claude): `{ ok, agent, harness, servers: [{ name, from: "project" \| "user" \| "account", label?, disabled? }] }`. Sólo los nombres: nunca una URL, un comando ni una clave |
| `POST` | `/v1/agents/<id>/team` | `{ team? }` (el pack; por defecto `example`) | Instala en su carpeta (en el formato del harness) los agentes del pack cuyos roles no cubre ningún subagente de su harness, y las sesiones abiertas ahí lo aprenden: `{ ok, installed: true, team, dir, files, agents, whole, fresh, agent }`. Con todo cubierto: `{ ok, installed: false, reason: "has-team", have }`. Lo usan `join` y el `/office` de Pi |
| `POST` | `/v1/briefs` | `{ text, office?, from?, agent?, model? }` | El **Nuevo encargo** de la pizarra: sólo el texto (y, si los eliges, el agente instalado que lo ejecuta y su modelo: `409` si no está instalado, `400` con un modelo que no toma; sin ellos, el agente de cada proyecto), para un departamento (`main` por defecto); el manager decide adónde va: el repositorio que nombra, el único del departamento o el que está trabajando, si no los que tocan sus palabras (uno: un encargo, con la revisión del departamento; varios: una directiva, `{ ok, directive }`). Si no se puede saber: `400 { error }` con los nombres de los repositorios. También `{ type: "brief", text, office }` por WebSocket |
| `POST` | `/v1/run` | `{ target, entry?, text, session?, profile? }` | Igual, para cualquier agente de `/v1/agents` (también una sesión sin registrar: `session:<id>`). `profile`: el id de un perfil de modelos, o `none` (el modelo del agente); sin él, `prefs.models.active` |
| `GET` | `/v1/launchers` | | `{ ok, launchers }`: los CLI de agentes que esta máquina puede correr — `[{ id, name, bin, path, available, models: [{ id, source }], modelsExact }]` (`source`: `cli`, `profile:<id>` o `alias`; `modelsExact`: la lista es la del propio CLI (`models` de OpenCode, `--list-models` de Pi: sólo lo que funciona en esta máquina) y un modelo fuera de ella se rechaza; Claude Code y Codex no tienen listado, así que lo que viene es sólo una sugerencia (perfiles, alias) y su CLI decide) |
| `POST` | `/v1/instructions` | `{ text, agent, model?, project?, cwd?, title? }` | Redirige una instrucción al agente que elijas (`claude-code`, `opencode`, `pi`, `codex`, `antigravity`), con el modelo que elijas, en una **sesión nueva** (no hace falta un proyecto registrado; `project` es un id o una ruta de la que se usa su carpeta y su departamento, `cwd` una carpeta; si no, la de la oficina). `{ ok, task, agent, model, office }`; `409 { ok: false, available }` si ese agente no está instalado aquí, `400` por un agente desconocido, un modelo inválido o uno que el CLI no lista. Se sigue en `GET /v1/tasks`. Con **`mode: "answer"`** (y `timeout?`, segundos, 120 por defecto y 900 como máximo) la llamada espera y devuelve en cambio la respuesta del agente como texto: `{ ok, answer, agent, model, ms }`. La instrucción va tal cual (la oficina no agrega alcance de carpeta, flujo de desarrollo ni contexto del proyecto), el agente es de sólo lectura y trabaja en una carpeta neutra (o `cwd`), y el juego no lo cuenta como trabajo; es el CLI del agente como generador de texto. `502` si el agente falla o termina sin respuesta (con su motivo), `504` si se acaba el tiempo, `413` sobre 100.000 caracteres. Los dos modos guardan el prompt en el archivo como tipo `prompt` (`config`: `prompt`, `result`, `agent`, `model`, `session`, `status`, `mode`, `taskId`, `cwd`); `title` es el título de la entrada (la primera línea de `text` si no se da) |
| `POST` | `/v1/prompt` | `{ text, agent?, model?, project?, cwd?, fresh?, title? }` | Un prompt directo a un agente, **tal como lo escribiste** (sin alcance ni flujo): a `agent` (el primero instalado si no lo das), en la carpeta de un proyecto o `cwd` (si no, la de la oficina). Salvo `fresh`, **continúa el contexto de ese agente ahí**: su sesión abierta en esa carpeta (`continued: "live"`, la tarea va a ella), o su última sesión ahí si se movió en las últimas 12 horas y no está a mitad de turno (`continued: "resumed"`, lanzado con `--resume`/`--session <id>`: Claude Code, OpenCode y Pi); si no, una nueva (`continued: null`). `{ ok, task, agent, office, continued, session? }`. Se guarda en el archivo como entrada `prompt` con el prompt, el agente, el modelo, el id de sesión que lo tomó y su resultado al terminar (`title`: su título; la primera línea de `text` si no se da) |
| `GET` | `/v1/prompts/history?agent=<id>&limit=` | | `{ ok, prompts }`: el historial de lo que mandaste (lo último primero, 50 por defecto, hasta 200), de todos los agentes o de uno |
| `POST` | `/v1/triage` | `{ text, attached? }` | Clasifica un prompt directo como `ask` (una pregunta para responder en el hilo) o `do` (trabajo para un agente): `{ ok, intent: "ask" \| "do", confidence, source: "rules" \| "model" }`. Las palabras claras las resuelven las reglas sin llamar al modelo; un prompt ambiguo le pregunta al modelo de inteligencia (`prefs.intelligence`) por `{ intent, confidence }` y cae a las reglas si está apagado, falla, pasa de su tope de 5 s o contesta con menos de 0,6 de confianza. `400` vacío, `413` sobre 4.000 caracteres; el modelo sólo clasifica y nunca ejecuta trabajo |
| `POST` | `/v1/advise` | `{ text, agent?, office? }` | Lo que dice [quien te aconseja](characters.es.md#quien-te-aconseja-antes-de-que-salga) de un prompt antes de que salga: `{ ok, who, say, ways: [{ kind, id, label, text? }] }`. `say` es `""` cuando no vale la pena detenerte. No manda nada |

Cada agente de `/v1/agents` trae:

```jsonc
{
  "id": "errementari-claude-code", "name": "Errementari", "path": "/Users/yo/Workspace/Errementari", "harness": "claude-code",
  "registered": true, "exists": true, "available": true,          // available: su CLI está en el PATH
  "kinds": ["Errementari 2.1.0"],                                  // qué harness engineering detectó
  "entries": [                                                     // por dónde se arranca su pipeline
    { "id": "prompt", "label": "Prompt directo" },
    { "id": "errementari:bugfix", "label": "Errementari · bugfix", "command": "task", "prefix": "bug: ",
      "stages": [{ "role": "manager", "phase": "analiza", "name": "Triage + SPDD Analysis + Canvas", "agent": "spec" }, …] },
    { "id": "devteam:feature-tdd", "label": "Pipeline · Feature con TDD", "needsSession": true, "stages": [...] }
  ],
  "sessions": [{ "session": "pi-1234", "agent": "pi", "live": true, "label": "Pi · sesión abierta" }],
  "roles": { "spec": "manager", "architect": "backend", "qa": "qa", "pipeline": "manager" }
}
```

`session` en un prompt: el id de una sesión abierta en esa ruta, `null` para forzar una sesión nueva, u omitido (la abierta si hay; si no, una nueva). Una entrada `devteam:*` necesita una sesión abierta. Por WebSocket: `{ "type": "run", target, entry, text, session?, ref? }`.

`bin` y `args` (el ejecutable y sus argumentos para las sesiones nuevas) sólo se definen en el agente registrado: `POST /v1/tasks` no los acepta.

## Pipelines de `.devteam/`

La oficina es el frontend: los pipelines de `.devteam/` los corre la sesión del agente, dentro de sí misma.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/projects` | | `{ projects }`: por directorio, con sus pipelines y las sesiones (`hosts`) que pueden correr cada uno |
| `POST` | `/v1/agents/announce` | `{ agent, session, cwd, project }` | `{ ok }`. Lo usa el hook de Claude Code; Pi y OpenCode anuncian al registrarse por WebSocket |
| `GET` | `/v1/pipelines` | | `{ runs, projects }`: estado de cada ejecución y de sus etapas |
| `POST` | `/v1/pipelines` | `{ pipeline, task, session?, agent? }` | `{ ok, run }` |
| `POST` | `/v1/pipelines/<id>/cancel` | | `{ ok }` |
| `POST` | `/v1/pipelines/<id>/update` | `{ status, detail?, stages? }` (lo envía el agente) | `{ ok }` |

Formato y protocolo con los agentes: [pipelines.es.md](pipelines.es.md).

## ⚙ Ajustes

| Método | Ruta | Cuerpo |
|---|---|---|
| `GET` | `/v1/settings?office=<id>` | Responde `{ office: { id, file, appearance, prefs }, offices, systemZone, herdr }` (`file`: la base SQLite; `appearance`: la de esa oficina) |
| `PUT` | `/v1/settings` | `{ prefs?: { … }, appearance?: { rol: { name?, title?, sex?, personality?, style?, shirt?, pants?, hair?, skin?, long?, beard?, glasses? } \| null }, office? }` |
| `GET` | `/v1/characters?office=<id>` | Quién es quién (toda la empresa, o un departamento): `{ ok, characters: [{ id, name, title, kind: "team" \| "visitor" \| "persona" \| "crew" \| "expert", does, when, … }], others }`; una persona trae además `plugin`, `persona`, `agent`, `available`, `why` y `actions` `cards`: los mismos en una sola forma, con lo que puede hacer cada uno ([capacidades](capabilities.es.md)) |
| `GET` | `/v1/characters/<rol>?office=<id>` | Contesta el personaje como JSON, para compartirlo: `{ kind: "dev-team-office/character", version: 1, role, name, sex, personality, style, shirt, … }` |
| `PUT` | `/v1/characters/<rol>?office=<id>` | Ese JSON: pasa a ser el `<rol>` de esa oficina (las claves desconocidas o inválidas se ignoran; `400` si no es un personaje) |
| `GET` | `/v1/bodies` | Los cuerpos 3D de esta oficina: `{ ok, bodies: [{ id, name, author, license, use, share, kind, weight, faces, at }] }`. [Más](bodies.es.md) |
| `POST` | `/v1/bodies?name=<archivo>` | Los bytes del archivo, tal cual. Lo revisa y lo guarda: `{ ok, body, warnings, bodies }`; `422` con `errors` si no cumple el contrato |
| `DELETE` | `/v1/bodies/<id>` | Lo saca; quien lo llevaba se dibuja como antes |
| `GET` | `/bodies/<id>.glb` | El archivo, para el motor que lo dibuja |
| `GET` | `/v1/settings/export?skills=0` | Tus ajustes como archivo JSON (`attachment`): `{ kind: "dev-team-office/settings", version: 2, app, exportedAt, prefs, areas: [{ id, name, instructions }], departments: [{ id, name, area, timezone, location, instructions, autonomy, characters }], projects: [{ name, path, harness, bin?, args?, department, kind?, instructions }], relations: [{ from, to, how, note? }], instructions: [{ path, instructions }], mine: { skills, tools }, skills: [{ name, from, description, files: { "SKILL.md": "…", … } }], experts, resources }`. `skills` son tus skills con sus archivos de texto (las de las carpetas personales de tus agentes y las skills de proyecto que usan tus expertos; `?skills=0`: ninguna). No van el historial (la bitácora, los encargos, las directivas, las dailies, las preguntas), el archivo, ni el piso u oficina que miras (`prefs.view` guarda sólo `mode`). No se guarda ningún secreto, así que ninguno viaja |
| `POST` | `/v1/settings/import?skills=global\|repos\|none&repos=<id o carpeta>,…` | Ese JSON. Mezcla: lo que trae reemplaza lo de aquí y lo demás queda. Cada pieza se revisa por su cuenta: `{ ok, applied: { prefs, areas, departments, characters, projects, relations, skills, installed, tools, experts, resources }, installed: [{ name, label, action, dir }], skipped: [{ what, error }] }`. Sus skills van a tus carpetas personales (`global`, por defecto), a los repositorios registrados de `repos` (`.claude/skills` para Claude Code, `.agents/skills` para los demás) o a ninguna parte (`none`: las privadas quedan en ⚙ › Mío, apagadas); una skill distinta que ya esté nunca se pisa (`skipped`). `400` si no es un archivo de ajustes o viene de una versión más nueva |
| `POST` | `/v1/reset` | `{ parts: ["prefs", "look", "company", "activity", "archive"] }` (cualquiera de ellas): vuelve al primer día, en una sola transacción. `company` deja la oficina principal vacía y nunca toca las carpetas de los repositorios; tus skills y herramientas privadas quedan. `{ ok, reset }`, o `400` si no eliges nada |

`prefs` (los ajustes generales, todos opcionales al cambiarlos):

| Clave | Valores |
|---|---|
| `lang` | `en` (por defecto) o `es` |
| `timezone` | zona IANA de la empresa, o `null` (la del sistema) |
| `city` | la ciudad de la empresa (como la `location` de arriba), o `null` (la de la zona horaria). Cambiar `timezone` sin `city` la borra |
| `models` | los perfiles de modelos: `{ active, profiles: { <id>: { label, harnesses, roles: { default, manager, qa… } } } }`. `active` es el que usa un encargo (`null`: el modelo de cada agente). `{ models: { active } }` sólo elige uno. Una sesión nueva arranca con el `default` del perfil; las etapas de un pipeline sin modelo toman el de su rol |
| `weather` | `true` / `false` (clima real o simulado) |
| `view` | `{ office: <id>, mode: "flat" \| "iso" }`: la oficina que se mira y cómo se ve en el navegador (frontal, por defecto, o cenital isométrica) |
| `engine` | el motor gráfico que dibuja la oficina: `"canvas"` (por defecto, el base) o uno instalado (los tuyos, o los de tus fuentes). [Más](engines.es.md) |
| `theme` | `"pixel"` (por defecto, el base) o uno instalado (`"anime"`, los tuyos): cómo se ve la gente y quiénes son. [Más](engines.es.md). Cada tema guarda sus propios personajes: `appearance` (en `GET\|PUT /v1/settings`, `/v1/characters/<rol>`, el archivo de ajustes) es siempre la del tema en uso; cambiar de tema manda el `{ type: "appearance" }` de cada oficina |
| `herdr` | `{ launch: bool, subagents: bool, direction: "right" \| "down", startAgent: "auto" \| "none" \| <id de agente> }` (`subagents`: un pane por subagente) |
| `log` | `{ life: bool }` (la vida de la oficina en la bitácora) |
| `archive` | `{ push: bool, embeddings: "off" \| "ollama" \| "openai", model, url }`: lo que sabe el archivo va arriba de cada encargo y pregunta; el proveedor de embeddings para la búsqueda por significado (su clave en `$DEV_TEAM_OFFICE_EMBED_KEY`) |
| `autonomy` | `{ clarify: bool, autonomous: bool }`: el manager revisa cada encargo primero; cada encargo le pide al agente trabajar solo hasta terminar (los dos encendidos por defecto). Un departamento con su propia `autonomy` (`guided` \| `balanced` \| `autonomous`) la reemplaza |
| `standards` | Los estándares de la empresa (los del CTO), hasta 4000 caracteres: arriba de cada encargo, antes de las indicaciones del departamento y del proyecto |
| `capacity` | Cuántos encargos abiertos toma un departamento a la vez de una directiva (1–20, 3 por defecto); el resto de sus partes espera turno (`status: "waiting"`) |
| `compact` | `{ auto: bool, at: number, unit: "tokens" \| "pct" }`: pasado esto, el contexto de un agente se compacta solo (encendido, 400 000 tokens por defecto; `pct`: una parte de la ventana del modelo, 10–99; tokens: 10k–10M). Cambiar `unit` sin `at` toma el valor por defecto de esa unidad (80 % o 400k). Ver [Autocompactación](#autocompactación) |
| `intelligence` · `narrator` | `{ provider: off \| agent \| anthropic \| openai \| ollama, harness, model, url, timeout }`: el modelo con que juzga la oficina, y el rápido que cuenta en una frase qué hizo cada uno (`claude-haiku-5-5` por defecto con `anthropic`). Ver [La infraestructura y el modelo de la oficina](#la-infraestructura-y-el-modelo-de-la-oficina) |

- **Validación:** todo se valida antes de escribir. Si hay un error, la respuesta es `400 { error }` (en el idioma del juego) y no se toca nada.
- **En vivo:** al cambiar los ajustes el servidor difunde `{ type: "prefs", prefs }`; la apariencia, `{ type: "appearance", appearance, office }` a quienes miran esa oficina; los agentes o las sesiones, `{ type: "targets", targets }`.

## Autocompactación

Cuando el contexto de un agente pasa `prefs.compact` (400k tokens por defecto), la oficina le pide al agente que lo compacte. Nunca toca la conversación ella misma:

- **Pi y OpenCode conectados a la oficina** (su extensión se registra con `can: [..., "compact"]`): reciben `{ "type": "compact", "session", "used", "at" }` y compactan cuando quedan libres (Pi: `ctx.compact()`; OpenCode: `client.session.summarize`), nunca en medio de una respuesta ni de un pipeline.
- **Cualquier otro agente en un pane de herdr** (Claude Code, Codex…): cuando termina su turno, se escribe `/compact` en su prompt.
- **Si no** (Claude Code en una terminal suya): la bitácora te avisa, una vez, para que escribas `/compact`.
- **Los Claude Code que abre la oficina** reciben el tope como propio (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, o `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` con `pct`): compactan solos.
- **Tus propias sesiones de Claude Code y sus subagentes:** la oficina deja la misma variable en `~/.claude/settings.json` (`env`, marcada con `DEV_TEAM_OFFICE_COMPACT`), así Claude Code las compacta (a un subagente con la misma regla que a su conversación). Nunca encima de una que pusiste tú.

Cada pedido deja un evento `autocompact` en la bitácora (`via`: `agent`, `pane`, `manual`, o `failed` cuando el agente no pudo y dice por qué). Se vuelve a pedir a los 10 minutos si el contexto sigue sobre el tope; una compactación (`compact`) lo reinicia. Hasta su próxima respuesta, la barra de contexto muestra la sesión como recién compactada (`context.compacted`).

## Relaciones, y un encargo a un proyecto

Los repositorios de un proyecto, y lo que cada uno usa de otro (`relations`). `GET /v1/systems` todavía responde cada proyecto con sus repositorios como un «sistema» (sus `parts`, sus tipos, qué usa cada uno y el `order`).

| Método | Ruta | Cuerpo |
|---|---|---|
| `GET` | `/v1/relations` | `{ ok, relations: [{ id, from, to, how, note, source: you \| found, evidence }], hows }` (`from`, `to`: ids de repositorios; `how`: `calls`, `uses`, `consumes` o `reads`) |
| `POST` | `/v1/relations` | `{ from, to, how?, note? }`: la dice (una que ya está se actualiza; una encontrada pasa a ser tuya). `400` si cierra un círculo dentro de un proyecto |
| `DELETE` | `/v1/relations/<id>` | La quita |
| `POST` | `/v1/relations/explore` | Lee las carpetas de los repositorios registrados y deduce sus relaciones sin modelo (puertos y URLs a los que llama, variables de entorno con el nombre de otro repo, dependencias de paquetes, `depends_on` de `docker-compose`, colas que uno publica y otro consume): `{ ok, found, added: [relación], skipped }`; las nuevas tienen `source: "found"` y su `evidence` (`archivo:línea texto`). Una que dijiste tú nunca se reemplaza |
| `GET` | `/v1/resources/explain?repo=<id>&tech=<nombre>` | Cómo usa un repositorio una tecnología (Redis, PostgreSQL, Kafka…), desde su código: `{ ok, how: [{ evidence }], where: [{ evidence }], purpose: [sessions \| queue \| pubsub \| rateLimit \| cache \| tables \| …], details }` |
| `GET` | `/v1/systems` | Cada proyecto con repositorios, como sistema: `{ systems: [{ id, name, office, officeName, instructions, order: [nombres], parts: [{ name, project, path, kind, uses, owner, shared }] }], kinds }` |
| `POST` | `/v1/systems/<id>/brief` | `{ text, title?, from? }`: una directiva a los repositorios del proyecto, en orden (ver abajo) |
| `POST` | `/v1/handoff` | `{ cwd, text }`: el traspaso de un repositorio para los que lo usan (la herramienta MCP `handoff`): va a la parte en curso de la directiva que trabaja en esa carpeta. `404` si no hay ninguna |

- **Tipos:** `frontend`, `mobile`, `bff`, `backend`, `worker`, `library`, `data`, `infra`, `other`. Se detectan de la carpeta (Next, Vue, React… un frontend; react-native o Expo, mobile; Express, Go, Java… un backend, un `bff` si su nombre lo dice; un consumidor de colas, un worker; Terraform o Helm, infra; dbt o Airflow, data; un paquete sin servidor ni pantalla, una librería), o el que le pongas al repositorio (`kind` en `POST`/`PUT /v1/agents`).
- **Orden:** cada repositorio parte después de los que usa (`after`, `status: "waiting"`), lleva su traspaso y las carpetas que puede leer; si uno falla o se cancela, los que lo usan se cancelan.
- **Impacto:** una directiva que cambia un repositorio llega a los que lo usan (`why: "uses"`, `via`); nombrar el proyecto trae a todos sus repositorios.
- **El personaje:** el código que ninguna regla reclama (por su ruta o su comando) lo hace el personaje del tipo: frontend y mobile, el frontend; infra, DevOps; lo demás, el backend.
- `POST /v1/systems` (un archivo o cliente de antes) sigue funcionando: se convierte en un proyecto con relaciones. `PUT`/`DELETE /v1/systems/<id>` responden `410`: edita el proyecto y sus relaciones.

## Loops: un proyecto paso a paso

Un loop trabaja un proyecto registrado con sus pasos, uno tras otro, y avanza sólo cuando un paso cumple sus criterios de éxito (server/loops.js). Mira su proyecto cada `interval` minutos (5 por defecto).

| Método | Ruta | Cuerpo |
|---|---|---|
| `GET` | `/v1/loops` | `{ loops: [{ id, name, system?, agent, project, path, office, interval, tries, status, activity, activitySince, detail, lastTick, nextTick, current, prompt?, criteria, steps: [{ id, text, criteria, status, tries, detail, sentAt, endedAt, ref, results: { <id del criterio>: { met, note, by, at } \| null } }], arch? }] }` |
| `POST` | `/v1/loops/draft` | `{ prompt, project? }`: un agente (o el modelo de ⚙ › Modelos; si no hay, el CLI del proyecto) convierte el prompt en `{ name, interval, tries, criteria, steps }`; devuelve `{ ok, draft, model }` sin crear nada (`400` si el agente no responde un loop utilizable) |
| `POST` | `/v1/loops` | `{ name, project (id, carpeta o nombre de un proyecto registrado), interval? (minutos, 1–1440), tries? (1–50), prompt?, criteria?: [texto \| { text, check? }], steps: [texto \| { text, criteria? }], paused? }`: lo crea; su primera mirada es ahora. `201` |
| `GET` · `PUT` · `DELETE` | `/v1/loops/<id>` | El loop · cambiarlo (los mismos campos; los pasos que ya fueron conservan cómo les fue, por su `id`) · borrarlo |
| `POST` | `/v1/loops/<id>/criteria` | `{ criteria: [texto \| { text, check? }], step? }`: agrega criterios al loop (todos los pasos) o a un paso (su número o id), mientras corre |
| `POST` | `/v1/loops/<id>/steps` | `{ steps: [texto \| { text, criteria? }] }`: agrega pasos al final (un loop terminado sigue) |
| `POST` | `/v1/loops/<id>/mark` | `{ step?, criterion (su número en el encargo o su id), met: true \| false \| null, note? }`: tu marca (queda sobre la del agente; `null` la olvida) |
| `POST` | `/v1/loops/<id>/pause` · `resume` · `skip` · `tick` | Pausar · seguir (un paso que te espera recupera sus intentos) · saltar el paso en curso · mirar ahora |
| `POST` | `/v1/loops/report` | `{ cwd \| loop, step?, results: [{ criterion, met, note? }] }`: el reporte del agente (la herramienta MCP `loop_report`): el loop por su id o nombre, o el que corre en esa carpeta; el paso por su número, o el que va. Devuelve `{ loop, step, met, total, missing }` |

- **Estados:** un loop está `running`, `paused`, `blocked` (un paso gastó sus intentos, o no se pudo enviar: te espera) o `done`; la `activity` de su proyecto es `idle`, `working` (el encargo del paso está abierto, o una sesión en su carpeta va a mitad de turno) o `waiting` (el agente te pregunta algo). Un paso está `pending`, `working`, `done`, `blocked` o `skipped`.
- **Cada mirada** (cada `interval`, o `tick`): trabajando o esperándote, sólo espera. Libre: un paso `pending` va; uno `working` se revisa: todos sus criterios `met` → `done`, y el siguiente va al tiro; uno sin cumplir → vuelve (`🔁 … · intento n de m`, con ❌ lo que falta); ninguno reportado → vuelve pidiendo verificarlos y reportarlos. Un paso sin criterios se cumple cuando su encargo terminó bien.
- **El encargo** empieza con `🔁 Loop «nombre» · paso n de m`, luego el paso, sus criterios numerados (los del loop primero, después los del paso; `— verifícalo con \`cmd\`` cuando uno tiene comando) y cómo reportarlos. Va por el registro como cualquier prompt (una sesión abierta del proyecto, o una nueva).
- **Resultados:** `by: "agent"` (MCP), `"output"` (las líneas `✅ n` / `❌ n — por qué` al final de la respuesta de una sesión en segundo plano) o `"you"`. Cada ronda nueva olvida los del agente y conserva los tuyos.
- **Eventos:** `kind: "loop"` (`phase`: `created`, `start`, `retry`, `verify`, `report`, `passed`, `skipped`, `blocked`, `failed`, `done`), del manager; por WebSocket, `{ type: "loops", loops }`. El acta de un loop terminado va al archivo (`kind: "minute"`, etiqueta `loop`).
- **El monitor de arquitectura:** `sys-architecture` es un loop de la oficina (`system: "architecture"`, sin proyecto ni agente) que corre al arrancar la oficina y cada 12 horas: explora cada repositorio registrado y guarda las relaciones encontradas, y cuenta lo que vio en `arch` (`repos`, `found`, `added`, `relations`). Se puede pausar, seguir, mirar ahora y cambiar su intervalo; no se puede borrar.

## Pruebas E2E, miradas

Lo que está haciendo una corrida de Playwright (server/e2e.js), contado por el reporter de la oficina (integrations/playwright/reporter.cjs, instalado como `~/.dev-team-office/lib/playwright-reporter.cjs`; la sesión de cada agente lo recibe en `$PW_TEST_REPORTER`). La oficina no corre nada: muestra.

| Método | Ruta | Cuerpo |
|---|---|---|
| `POST` | `/v1/e2e` | `{ run, cwd, events: [{ type: "begin", total, version, projects: [{ name, outputDir, trace, video }] } \| { type: "test", test, title, file, line, project, retry } \| { type: "step", test, title, category ("pw:api", "expect", "test.step"), depth, at, duration, error } \| { type: "testEnd", test, status, duration, error, attachments: [{ name, contentType, path }] } \| { type: "end", status, duration }] }`: lo que cuenta el reporter, por tandas y en orden |
| `GET` | `/v1/e2e` | `{ runs: [{ id, project, office, cwd, status, startedAt, endedAt, total, counts: { passed, failed, skipped, running }, trace, video, current: { test, title, step } \| null, last: { test, title, frame \| video } \| null }] }`, la más nueva primero |
| `GET` · `DELETE` | `/v1/e2e/<corrida>` | La corrida con sus pruebas: `tests: [{ idx, title, file, line, project, retry, status, duration, error, steps, actions: [{ title, subtitle, category, depth, start, end, error, point: { x, y } \| null }], start, end, frames: [{ t, w, h, url }], video, shots }]` · olvidarla (y sus archivos) |
| `GET` | `/v1/e2e/<corrida>/<prueba>/frame/<i>` · `video` · `shot/<i>` | Un cuadro de su película (JPEG), su video (WebM), una captura (PNG) |

- **La película** sale de la traza de cada prueba (`trace.zip`): sus cuadros del screencast (a lo más 240 por prueba, raleados parejo) y sus acciones de los pasos del runner (`test.trace`; sin él, las llamadas del navegador), cada una con dónde hizo clic o escribió (`point`, en los píxeles de la página, los mismos del `w`×`h` de los cuadros). Los tiempos son el reloj de la traza (ms).
- **Sólo dentro de la carpeta de la corrida:** un adjunto fuera de `cwd` no se lee. La traza, el video (hasta 80 MB) y hasta 5 capturas se copian cuando termina la prueba (la próxima corrida los borra), junto a la base (`e2e-runs/`); quedan las últimas 6 corridas, en memoria hasta que la oficina se reinicia.
- Una corrida que deja de contar 10 minutos sin su `end` queda `interrupted`.
- **Eventos:** `kind: "e2e"` (`phase`: `start`, `fail`, `end`, con `ok`), de QA; por WebSocket, `{ type: "e2e", runs }`, y el estado (`/v1/state`) trae `e2e`.
- **`dev-team-office e2e -- <comando>`** corre el comando con el reporter y la URL de la oficina, y le agrega `--trace=on` al comando de Playwright (`npx playwright test`, `pnpm exec playwright test`, `node …/playwright/cli.js test`) cuando no dice nada de la traza.

## Expertos: quién sabe de una skill

Los expertos (SME, server/experts.js): un personaje asociado a mano a una skill. Cuando un agente usa esa skill, su evento es del experto (`role: "sme"`, `expert: { id, name, title, skill, shirt }`, badge `🎓 <skill>`) y el juego lo hace entrar por la puerta de la oficina hasta que termina el turno.

| Método | Ruta | Cuerpo |
|---|---|---|
| `GET` | `/v1/experts` | `{ experts: [{ id, skill, topic, look, actions }], skills: [{ name, where }] }` (`skills`: las que conoce la empresa, para elegir: las del archivo, las tuyas y las de los proyectos registrados) |
| `POST` | `/v1/experts` | `{ skill, topic?, look: { name, title?, sex?, personality?, style?, shirt?, pants?, hair?, skin?, long?, beard?, glasses? }, actions?: [{ label, prompt }] }`: lo crea (o actualiza al experto de esa skill). Una skill tiene un experto |
| `PUT` · `DELETE` | `/v1/experts/<id>` | Cambiarlo (su `look` se reemplaza entero) · borrarlo (también por su skill) |
| `GET` | `/v1/experts/suggest?skill=<nombre>` | `{ actions: [{ label, prompt }] }`: las acciones rápidas que ofrece una skill, leídas de su tabla de acciones en el `SKILL.md` (o de sus recetas `##`) |
| `GET` | `/v1/skills/<name>` | `{ skill: { name, where, file, body, truncated } }`: las instrucciones de una skill (su `SKILL.md`: tus carpetas personales, tus plugins de Claude Code, los proyectos registrados y, al final, lo que sólo vive en la oficina), cortadas a 64 KB. `file` es `null` si no es un archivo. `404` si no hay |
| `POST` | `/v1/experts/<id>/run` | `{ prompt, agent? }`: lo manda como tarea al agente del proyecto que conoce la skill del experto (por la revisión del manager, como la pizarra). Una skill personal (tuya, o de un plugin) la lee todo agente: si ningún proyecto la tiene, la tarea va a `agent` (un id o una carpeta) o, por omisión, al primer proyecto de la oficina principal, con el encabezado «usa la skill …». La respuesta trae el `agent` que la recibió |

Cada experto guarda una lista de acciones rápidas (`actions`: `[{ label, prompt }]`, como máximo 12): botones de acción inmediata, uno por receta que ofrece la skill. En ⚙ › Plugins cada acción tiene un ▶ que despacha su texto al agente del proyecto que conoce la skill; las que la skill misma declara se pueden sugerir desde su `SKILL.md` (⤳ Sugerir). Las acciones son parte del experto y viajan en el archivo de ajustes.

- **Qué skill usa una herramienta:** `Skill` de Claude Code (`{ skill }`, sin su plugin: `plugin:nombre` → `nombre`), `skill` de OpenCode (`{ name }`), o una ruta con `…/skills/<nombre>/…` (leer el `SKILL.md` de la skill, como hacen Pi y Codex; también en un comando).
- Por WebSocket, `{ type: "experts", experts }`; el estado (`/v1/state`) trae `experts`. Viajan en tu archivo de ajustes (`experts`).

## La arquitectura

Todo el mapa como un solo grafo (server/architecture.js): lo que dibuja ⚙ › Mapa en los ajustes, lo que la herramienta MCP `get_architecture` le cuenta a un agente y lo que imprime `dev-team-office architecture --json`.

| Método | Ruta | Respuesta |
|---|---|---|
| `GET` | `/v1/architecture` | `{ ok, nodes, edges, findings, stats }` |

- **`nodes`:** `{ id, type, name, key }` y, según el tipo: un área (`area:<id>`: `projects`); un proyecto (`project:<oficina>`: `area`, `order` (el orden en que va un cambio), `repos`); un repositorio (`repo:<agente>`: `project`, `path`, `harness`, `kind`, `exists`, `shared` (lo usan otros proyectos), `moduleCount`, `internalEdges`); un módulo dentro de un repositorio (`module:<agente>:<ruta>`: `repo`, `path`, `group` (su subproyecto, `""` en la raíz), `kind: entry | ui | api | service | domain | data | infra | tool | sdk | module`, `files`, `src`; sólo cuando el repositorio tiene dos o más módulos); un recurso (`res:<id>`: `kind`, `tech`, `location`, `state`, `source: declared | detected`, `techOnly` (el stack de un repositorio), `users: [{ id, name, how }]`).
- **`edges`:** `{ from, to, kind: uses, how, note, source: you | found, relation }` (un repositorio usa a otro), `{ from, to, kind: imports, repo, via: import | reference, count }` (un módulo usa a otro dentro del mismo repositorio, leído de su código), o `{ from, to, kind: link, how }` (un repositorio y su infraestructura).
- **`findings`:** la revisión, primero las advertencias: `{ level: warn | info, code, node, vars }`. Códigos: `noConsumer`, `noPublisher`, `resourceUnused`, `repoMissing`, `projectOrder` (advertencias); `noRelations`, `relationFound`, `sharedRepo`, `resourcePlanned`, `resourceDetected`, `emptyProject` (notas).
- **`stats`:** `{ areas, projects, repos, relations, resources, stack }`.
- **Los módulos de un repositorio** se detectan de su carpeta en cada pedido (server/internals.js; en caché un minuto y se invalida cuando corre el monitor de arquitectura o 🔍 explorar): paquetes, carpetas de código (o los archivos de una librería plana), imports, alias de rutas de tsconfig/jsconfig y referencias entre tipos de Swift. Una carpeta `sdk` dentro de un módulo (`public/sdk`) es un módulo `sdk` propio. Abrir el repositorio en ⚙ › Mapa (vista `archView` con alcance `repo`) los dibuja; los demás niveles los ignoran.

## La infraestructura y el modelo de la oficina

La infraestructura en el mapa (server/resources.js): colas, tópicos, bases de datos, cachés, almacenamiento, servicios de otros equipos, APIs de terceros, schedulers y repositorios que la oficina no tiene. Lo que usa cada repo se detecta de su carpeta (`GET /v1/map` → el `infra: [{ kind, tech, name?, source }]` de cada proyecto, y `resources` con lo declarado y lo detectado juntos).

| Método | Ruta | Cuerpo |
|---|---|---|
| `GET` | `/v1/resources` | `{ ok, resources: [{ id, kind, name, tech, location, state: exists \| planned, notes, links: [{ project, how }] }], kinds }` |
| `POST` | `/v1/resources` | `{ kind, name, tech?, location?, state?, notes?, links?: [{ project: id de agente \| carpeta, how }], addLinks? }`: la pone en el mapa (el mismo tipo y nombre la actualiza; `addLinks` suma a sus enlaces). `how`: `uses`, `publishes`, `consumes`, `reads`, `writes`, `calls`, `schedules` u `owns` |
| `PUT` · `DELETE` | `/v1/resources/<id>` | Cambiarla (lo que no se dice queda igual) · quitarla |
| `GET` | `/v1/intelligence` | `{ ok, enabled, model, config: { provider, harness, model, url, timeout }, problem, problemText }`: el modelo en que se apoya la oficina (`prefs.intelligence`; `problem`: `key`, `model`, o por qué no se le puede preguntar a su agente; `problemText`, lo mismo en palabras, que muestra ⚙ › Modelos) |
| `POST` | `/v1/intelligence/test` | Le pregunta algo mínimo: `{ ok, ms, model }`, o `502 { ok: false, error }`; `400` si no hay uno |
| `GET` · `POST` | `/v1/narrator` · `/v1/narrator/test` | Lo mismo, para el narrador (`prefs.narrator`) |

- **`prefs.intelligence`:** `{ provider: off | agent | anthropic | openai | ollama, harness, model, url, timeout }` (`timeout` en segundos, 10–600). `agent` corre la CLI de uno de tus agentes en sólo lectura en la carpeta temporal del sistema (`claude -p --permission-mode plan`, `codex exec --sandbox read-only`, `opencode run --agent plan`, `pi -p --tools read,…`), con `--model` si le das uno. `anthropic` llama a la API de Messages (`anthropic-version: 2026-10-21`, salida estructurada con el esquema JSON del análisis; su clave en `DEV_TEAM_OFFICE_MODEL_KEY` o `ANTHROPIC_API_KEY`). `openai`: `POST <url>/chat/completions` (su clave en `DEV_TEAM_OFFICE_MODEL_KEY` u `OPENAI_API_KEY`). `ollama`: `POST <url>/api/chat`. Las claves nunca se guardan. También clasifica prompts directos ambiguos (`POST /v1/triage`) y propone conocimiento (`prefs.curation.useModel`).
- **`prefs.alerts`** `{ sound, notify }`, **`prefs.voice`** `reply | always | off` y **`prefs.kept`** `{ <motor>: { <nombre>: una palabra, un número o verdadero/falso } }`: lo que va contigo de una pantalla a otra. En `kept`, `null` olvida un nombre, y un motor guarda hasta 2.000 caracteres.
- Los recursos viajan en tu archivo de ajustes (`resources`); un enlace a una carpeta que no está en la otra máquina se deja fuera.

## Lo tuyo: skills privadas y tus herramientas

Lo que es tuyo, no de la empresa (⚙ › Mío). No va al archivo, a los encargos ni a ningún repo, y viaja en tu archivo de ajustes.

| Método | Ruta | Cuerpo |
|---|---|---|
| `GET` | `/v1/mine` | `{ skills, tools, dirs }` (`dirs`: dónde se instalan tus skills: `~/.claude/skills` si Claude Code está en esta máquina, `~/.agents/skills` si están Pi, OpenCode o Codex) |
| `POST` | `/v1/mine` | `{ kind: "skill" \| "tool", name, title, body, enabled?, config? }`: la crea, o actualiza la de ese tipo y nombre. `201` (creada) o `200`, con `installed: [{ dir, ok, action \| reason }]` para una skill |
| `PUT` | `/v1/mine/<id>` | Lo mismo, para cambiar esa (renombrar una skill saca la anterior de tus carpetas) |
| `DELETE` | `/v1/mine/<id>` | La borra (una skill también sale de tus carpetas) |
| `GET` | `/v1/mine/tools` | Tus herramientas activas, enteras (con su programa): lo que ofrece el servidor MCP |

- **Una skill** (`name`: en minúsculas con guiones; `title`: qué hace y cuándo usarla; `body`: sus instrucciones en Markdown) se escribe como `<dir>/<name>/SKILL.md` en cada una de `dirs`, con la marca de la oficina. Apagada (`enabled: false`) o borrada, se saca. Una skill tuya ahí sin la marca nunca se pisa (`reason: "exists"`).
- **Una herramienta** (`body`: su programa) tiene `config: { run: "sh" | "bash" | "node" | "python3", params: [{ name, description?, required? }], timeout: 1–600 (segundos, 60 por defecto), role? }`. Tus agentes la ven como la herramienta MCP `my_<name>` ([mcp.es.md](mcp.es.md)) y la corren en la carpeta en la que trabajan: los parámetros llegan en orden (`$1`, `$2`… en sh/bash, `process.argv.slice(1)` en node, `sys.argv[1:]` en python3) y como variables `TOOL_<NOMBRE>`. En el juego la usa el `role` que elegiste (si no, según lo que hace), dicho como «Usando tu herramienta «deploy»», con su badge 🧰.
- Los agentes no pueden crearlas ni cambiarlas (ninguna herramienta MCP guarda una): lo que corre en cada sesión tuya sólo lo defines tú.

## El clima de afuera

| Método | Ruta | Responde |
|---|---|---|
| `GET` | `/v1/weather` | `{ ok, enabled, weather }` |

`weather` es `null` hasta la primera respuesta de Open-Meteo, o si está apagado (`DEV_TEAM_OFFICE_WEATHER=off`). Si no, es `{ kind, code, clouds, precip, wind, temp, sunrise, sunset, lat, lon, place, source }`:
- `kind`: `clear`, `partly`, `cloudy`, `fog`, `drizzle`, `rain`, `snow` o `storm`.
- `clouds` y `precip`: de 0 a 1.
- `sunrise` y `sunset`: ms de época.

`GET /v1/weather?office=<id>` da el de esa oficina. También llega en el snapshot (`state.weather`) y, cuando cambia, en `{ type: "weather", weather, office }`. El lugar es el `place` de la oficina: su `location`, la `prefs.city` de la empresa o, sin ninguna, `DEV_TEAM_OFFICE_LOCATION` o la ciudad de la zona horaria.

## La revisión del manager (autonomía)

Un encargo tuyo (`run` por WebSocket, `POST /v1/run`, `POST /v1/agents/<id>/prompt`) se revisa primero cuando `prefs.autonomy.clarify` está encendido (por defecto): la respuesta es `{ ok, clarify: { id, status: "reviewing", … } }` y el encargo pasa a trabajo cuando el agente del proyecto dice que está listo, o después de que contestas las preguntas del manager.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/clarifications?office=<id>` | | `{ ok, clarifications }`: cada una `{ id, office, target, name, text, status: reviewing \| asking \| sent \| failed \| cancelled, questions, answers, createdAt }` |
| `POST` | `/v1/clarifications/<id>/answer` | `{ answers: [..] }` o `{ skip: true }` (decide el equipo) | lo que devuelve mandar el encargo, con `clarify` |
| `POST` | `/v1/clarifications/<id>/cancel` | | `{ ok }` |

Por WebSocket: `{ type: "clarify_answer", id, answers?, skip? }` y `{ type: "clarify_cancel", id }`; los cambios llegan como `{ type: "clarify", clarify }` (y `clarifications` en el snapshot). La bitácora de la oficina recibe eventos `clarify` (`phase`: review, ask, sent, failed, cancelled; con el rol del manager). `prefs.autonomy.autonomous` (encendido por defecto) agrega la línea del modo autónomo a cada encargo.

**Te esperan:** una sesión que espera algo tuyo (un evento `waiting`, o un `tool_start` de la herramienta de preguntas del agente) tiene `status: "waiting"` y `waiting: { text, since, question, role }` hasta su próximo evento.

## Tareas para los agentes

La oficina también funciona al revés: puedes mandarle una tarea al agente.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/tasks` | | `{ tasks, agents, launchers, defaultCwd, warnings }` (`warnings`: `[{ agent, text }]`, los agentes que no pueden trabajar como están; `launchers[].available`: hay un agente conectado que puede lanzar) |
| `POST` | `/v1/tasks` | `{ text, agent, session?, mode?: "session" \| "launch", cwd? }` | `{ ok, task }` o `{ ok: false, error }` |
| `GET` | `/v1/tasks/<id>` | | `{ ok, task }`: una tarea con la salida que guardó (`output`) y su `result`; `404` si la oficina no la conoce |
| `POST` | `/v1/tasks/<id>/cancel` | | `{ ok }`; también deja una que se cortó |
| `POST` | `/v1/tasks/<id>/resume` | | `{ ok, task }`: inicia otra vez una tarea que falló, con su mismo id (`cause`: `restart`, `signin`, `credit`, `timeout`, `missing`, `stopped` o `agent`) |
| `POST` | `/v1/tasks/<id>/reply` | `{ text }` o `{ dismiss: true }` | `{ ok, task }`: contesta una tarea terminada (la que terminó preguntándote algo lleva su `question`), y su agente sigue en la `task` nueva; `dismiss` deja la pregunta |
| `GET` | `/v1/working` | | `{ ok, tasks }`: lo que se cortaría si la oficina se cerrara ahora |
| `POST` | `/v1/hooks/claude-code` | JSON del hook | Lo que la oficina tiene para esa sesión: `{ task?: { id, text }, pipeline?: { id, pipeline, task }, cancel?: [id] }`. Qué hacer con eso lo decide el hook ([`hook.mjs`](../integrations/claude-code/hook.mjs)) |

`agent` es `pi`, `opencode` o `claude-code`. Cómo llega la tarea en cada caso:

| `mode` | Pi / OpenCode | Claude Code |
|---|---|---|
| `session` (por defecto) | Inmediata a la sesión conectada. Pi la recibe con `pi.sendUserMessage` (como follow-up si está ocupado) y OpenCode con `client.session.prompt` | En cola. Cuando Claude termina su turno, el hook `Stop` responde `{"decision":"block","reason":"<tarea>"}` y Claude sigue con ella. Si la sesión está libre, el hook que espera en segundo plano la despierta con ella |
| `launch` | Dentro de herdr, el agente en un pane nuevo (interactivo) con la tarea como prompt. Fuera, la oficina abre `opencode run "<tarea>"` / `pi -p "<tarea>"` en `cwd` | Dentro de herdr, en un pane nuevo. Fuera, la oficina abre `claude -p "<tarea>" --permission-mode acceptEdits` en `cwd` |

Estados de una tarea: `queued` → `sent` → `running` → `done`, `failed` o `cancelled`. Una tarea enviada a una sesión termina con el `turn_end` de esa sesión: `done`, o `failed` con la razón en `detail` cuando el turno terminó en un error (el proveedor rechazó la respuesta del modelo: sin saldo, una clave vencida). Pi y OpenCode informan ese `error` en su `turn_end`; Pi, cuando deja de reintentar. La tarea se pasa como un único argumento, sin shell, así que su texto nunca se interpreta como comando.

### Protocolo para agentes (plugins y extensiones)

Un agente que quiere recibir tareas abre `ws://127.0.0.1:4317/v1/ws` y se registra:

```jsonc
→ { "type": "register", "agent": "pi", "session": "pi-1234", "cwd": "/ruta", "pid": 1234,
    "can": ["task", "pipeline", "compact"], "project": { "dir", "name", "pipelines": [...] } }
   // se puede repetir cuando cambia de sesión
← { "type": "task", "id": "t3", "text": "Agrega paginación", "session": "pi-1234" }
→ { "type": "task_update", "id": "t3", "status": "accepted" }
   // también done | failed (con error)
← { "type": "task", "id": "t4", "text": "/task bug: …", "command": "task", "args": "bug: …" }
   // un comando del harness: Pi lo expande, OpenCode lo corre con session.command
← { "type": "pipeline", "id": "p1", "session": "pi-1234", "pipeline": "feature-tdd", "task": "…" }
→ { "type": "pipeline_update", "id": "p1", "status": "running", "stages": [...] }
← { "type": "pipeline_cancel", "id": "p1" }
← { "type": "compact", "session": "pi-1234", "used": 412000, "at": 400000 }
   // sólo a los que pueden: compactar el contexto cuando quede libre (ver Autocompactación)
```

Una conexión registrada no recibe la difusión de eventos de la oficina, sólo sus tareas. Desde un visor, `{ "type": "task", text, agent, session?, mode?, cwd?, ref? }` crea una tarea; con `ref`, el servidor responde con un `ack`.

## Formato genérico de un evento

```jsonc
{
  "session": "id-de-sesion",          // agrupa los eventos de una misma tarea
  "kind": "tool_start",
  "tool": "Edit",                     // tool_start / tool_end
  "input": { "file_path": "src/App.tsx" },  // decide el personaje: file_path | filePath | path | command
  "text": "texto libre",
  "ok": true,                         // tool_end: false si falló
  "error": "402 Insufficient balance",  // turn_end: el turno terminó en un error, y por qué (la tarea que hacía falla)
  "role": "frontend",                 // opcional: fuerza el personaje
  "phase": "red",                     // kind: phase
  "from": "manager",                     // kind: phase, opcional
  "todos": [{ "content": "…", "status": "pending|in_progress|completed" }],
  "toolUseId": "…", "agentId": "…", "agentType": "Explore",
  "child": "4321",                    // opcional: lo cuenta un subagente con proceso propio (ver abajo)
  "output": "ℹ pass 3\nℹ fail 1",     // opcional, tool_end: lo que devolvió (de un subagente: su pane lo muestra)
  "pane": "w1:p2",                    // opcional: el pane de herdr donde corre el agente
  "cwd": "/ruta/del/proyecto"
}
```

Todo lo que hace un subagente sale de la oficina con su `subId`: lo de un subagente con proceso propio
(`child`) y, en Claude Code, las herramientas que traen `agent_id` (las que corren dentro de un subagente).
De sus `tool_end` viaja `output` (el final de la salida de sus comandos, o de lo que falló); `subagent_start`
lleva el principio de su `task` y `subagent_end` el principio de su informe (`output`).

**Subagentes con proceso propio** (los de Pi: gentle-pi, pi-subagents): cada subagente es otro proceso del
agente, con la misma integración. Reporta a la sesión del padre con `child` (su pid). La oficina lo asocia
al subagente que lo lanzó (por la tarea que recibió, o el más antiguo abierto) y su trabajo lo hace el
personaje de ese subagente. Su `session_start`, `task`, `turn_end`, `session_end`, `todos` y `done` son
suyos: no cambian la sesión del padre. Una `phase` suya cambia la fase del subagente, no el turno de la sesión.

| `kind` | Qué representa | En la oficina |
|---|---|---|
| `session_start` / `session_end` | Abre o cierra una sesión del agente | El manager saluda o se despide |
| `task` | El pedido del usuario | El manager lo lee en la pizarra y lo reparte |
| `thinking` | El modelo está pensando | El rol de turno piensa 💭 |
| `tool_start` / `tool_end` | Una herramienta empieza o termina | El rol que corresponde trabaja; si falla, aparece el bug |
| `subagent_start` / `subagent_end` | Una subtarea delegada | El manager lleva la tarjeta; luego "✔ Listo" |
| `todos` | La lista de tareas del agente | El kanban de la pizarra |
| `phase` / `phase_end` | Un rol toma o suelta el turno (ver [events-by-role.es.md](events-by-role.es.md)) | Etiqueta ▶FASE y traspaso de tarjeta |
| `dispatch` | Tarea enviada desde la oficina (la emite el servidor) | El manager lo lee en la pizarra y lo reparte |
| `waiting` | El agente espera al usuario | Banner naranja; el manager va a la pizarra y levanta la mano |
| `error` | Error general | El personaje se bloquea |
| `turn_end` | El agente termina su turno; con `error`, su turno terminó en un error (el proveedor rechazó la respuesta del modelo) | El rol de turno lo dice y vuelve a descansar. La tarea enviada a esa sesión queda `done`, o `failed` con ese `error` |
| `compact` | Compactación de contexto | El manager ordena notas; la barra de contexto la muestra recién compactada hasta la próxima respuesta |
| `autocompact` | La oficina le pidió al agente que compacte (lo emite el servidor): `via` `agent` \| `pane` \| `manual` \| `failed` | Una línea en la bitácora |
| `done` | Fin de la tarea | Celebración en la mesa |
| `context` | Qué tan lleno está el contexto del agente: `context: { used, max }` (tokens). Cualquier evento puede traer también `context` | La barra de contexto, abajo al centro. No va a la bitácora |
| `resumed` | Lo que esperaba una sesión ya se respondió (lo emite el servidor cuando se va una pregunta de la pantalla de herdr de un agente) | La sesión deja de esperarte: el cartel se va y el encargado baja la mano. No va a la bitácora |

La oficina le agrega un `badge` a cada `tool_start`, `thinking` y `subagent_start`: lo que se está haciendo, lo más chico posible (`✏️ cart.js`, `🧪 tests`, `💾 commit`, `🔍 total`, `👥 ex-qa`, `🧰 deploy`). El juego lo dibuja sobre el personaje hasta que termina el turno de esa sesión.

Roles: `manager`, `backend`, `frontend`, `qa`, y los especialistas de visita `devops` y `security` (sin escritorio: entran por la puerta de la oficina mientras dura su trabajo). Backend, frontend y QA también entran por la puerta de la oficina cuando hay trabajo suyo, y se van un rato después de que termina; el manager está siempre. También se aceptan alias como `arquitecto`, `tester`, `ux`, `sre` o `appsec`, y los roles retirados: `po` y `analyst` son el manager, `tl` es backend, `designer` es frontend.

## Protocolo WebSocket

Al conectar, el servidor envía:

```jsonc
{ "type": "hello", "name": "dev-team-office", "version": "0.6.0", "lang": "en", … }
{ "type": "snapshot", "state": { "sessions": [...], "roles": {...}, "log": [...], "office": {...}, "offices": [...], "prefs": {...}, … } }
```

Cada visor mira **una oficina** (al conectar, la guardada en los ajustes, o la de `/v1/ws?office=<id>` sin cambiar la guardada) y recibe sólo lo de esa oficina. Luego, por cada evento:

```jsonc
{ "type": "event", "event": { "id", "ts", "kind", "role", "text", "session", "source", "ok", "phase"?, "from"? }, "session": { …resumen… }, "office": "main" }
```

Tras un `reset` llega un `snapshot` nuevo.

El cliente puede enviar:

```jsonc
{ "type": "event", "source": "mi-agente", "payload": { …evento… }, "id": 1 }
{ "type": "chat", "text": "¡Buen trabajo!", "role": "qa", "from": "Fabián" }
{ "type": "poke", "role": "backend" }
{ "type": "command", "action": "demo" | "demo-pi" | "stop-demo" | "reset" }
{ "type": "view", "office": "pagos" }              // mirar otra oficina: llega su snapshot (y queda guardada)
{ "type": "prefs", "prefs": { "lang": "es" } }     // cambiar ajustes generales
{ "type": "ask", "text": "¿quién está con los tests?", "role": "qa", "id": 2 }  // btw (role, session: opcionales, como en POST /v1/ask): el ack trae { ask } y la respuesta llega como { type: "ask", ask }
{ "type": "order", "text": "agrega a loyalty-core un endpoint de vencimiento", "id": 3 }  // una orden al manager: de inmediato, al repositorio que nombra (o al único del proyecto), sin la revisión del manager; el ack trae { target, said } (también POST /v1/messages)
{ "type": "client", "app": "web" }                  // la página web dice que se recarga sola cuando `hello` trae otra versión
```

Una conexión del navegador (manda un `Origin`) que no manda `client` en 3 s se cargó desde una oficina más vieja: el servidor le manda `{ "type": "error", "error": "…recarga esta página…" }`.


El chat, los saludos y los comandos van a la oficina que mira el visor.

Si el mensaje trae `id`, el servidor responde `{ "type": "ack", "id", "ok", "accepted"? }`. Así un cliente puede confirmar que su evento entró.

## Las tareas recomendadas

Lo que hay por hacer para quien está libre (`server/ideas/`): trabajo que quedó cortado, lo que encuentra la revisión de la propia oficina, tareas de todos los días para el repositorio, y lo que ofrece cada plugin (su hook `ideas(office)`). No se le pregunta a ningún modelo, salvo con `more`.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/ideas?office=<id>&role=<rol>` | | `{ ok, office, projects, agents, ideas: [{ id, title, why, role, … }] }`, las más útiles primero. `projects` y `agents`: cuántos repositorios tiene el departamento y cuántos CLI de agentes hay instalados (sin unos u otros, no hay a quién darla) |
| `POST` | `/v1/ideas/assign` | `{ id, office?, role? }` | La asigna: parte de inmediato como una tarea del agente del repositorio. `404` si ya no está en la lista |
| `POST` | `/v1/ideas/dismiss` | `{ id, office? }` | No la quieres: no se vuelve a proponer |
| `POST` | `/v1/ideas/more` | `{ office? }` | Le pide más ideas al agente del repositorio, en sólo lectura (gasta tokens de ese agente, así que sólo cuando lo pides) |

## El loop de conocimiento

Lo que la oficina propone a partir del trabajo terminado ([curación](curation.es.md)); nada se guarda hasta que lo apruebas.

| Método | Ruta | Respuesta |
|---|---|---|
| `GET` | `/v1/suggestions?office=&status=pending \| approved \| discarded` | `{ ok, suggestions }` |
| `POST` | `/v1/suggestions/<id>/approve` · `/v1/suggestions/<id>/discard` | La guarda (en el archivo, o en las indicaciones a las que va) · la descarta, para siempre |
| `DELETE` | `/v1/suggestions/<id>` | La saca de la lista |
| `GET` | `/v1/work-log?office=&since=<ms>` | `{ ok, work }`: las conclusiones del trabajo terminado |
| `DELETE` | `/v1/work-log/<id>` | Olvida una |

## Todas las rutas

Directo del código: cada función es un archivo en [`server/routes`](../server/routes/index.js). Una ruta nueva aparece aquí con `node scripts/routes.mjs --write`, y un test avisa cuando esto quedó atrás.

<!-- routes: node scripts/routes.mjs --write -->
| Función | Rutas |
|---|---|
| [`system.js`](../server/routes/system.js) | `GET /v1/health`<br>`GET /v1/state`<br>`GET /api/state`<br>`GET /v1/working`<br>`POST /v1/messages`<br>`POST /v1/commands`<br>`GET POST /v1/panes`<br>`POST /v1/herdr/launch` |
| [`events.js`](../server/routes/events.js) | `POST /v1/events`<br>`POST /event`<br>`POST /v1/hooks/claude-code`<br>`POST /v1/hooks/claude-code/permission`<br>`POST /v1/hooks/claude-code/wait`<br>`POST /v1/agents/announce`<br>`GET /v1/projects`<br>`POST /v1/events/<source>`<br>`POST /event/<source>` |
| [`settings.js`](../server/routes/settings.js) | `GET PUT /v1/settings`<br>`GET /v1/settings/export`<br>`POST /v1/settings/import`<br>`POST /v1/reset`<br>`GET /v1/weather`<br>`GET /v1/places` |
| [`offices.js`](../server/routes/offices.js) | `GET POST /v1/offices`<br>`POST /v1/standup`<br>`GET /v1/characters`<br>`PUT /v1/projects/instructions`<br>`GET POST /v1/areas`<br>`GET PUT PATCH DELETE /v1/offices/<id>`<br>`POST /v1/offices/<id>/standup`<br>`GET /v1/offices/<id>/narrate`<br>`GET POST /v1/offices/<id>/retro`<br>`GET PUT /v1/characters/<role>`<br>`PUT DELETE /v1/areas/<id>` |
| [`agents.js`](../server/routes/agents.js) | `GET POST /v1/agents`<br>`POST /v1/agents/detect`<br>`GET /v1/launchers`<br>`POST /v1/instructions`<br>`POST /v1/prompt`<br>`POST /v1/briefs`<br>`POST /v1/run`<br>`GET /v1/clarifications`<br>`GET /v1/prompts/history`<br>`GET /v1/agents/<id>/mcp`<br>`POST /v1/agents/<id>/team`<br>`GET PUT PATCH DELETE /v1/agents/<id>`<br>`POST /v1/agents/<id>/prompt`<br>`POST /v1/clarifications/<id>/answer`<br>`POST /v1/clarifications/<id>/cancel` |
| [`tasks.js`](../server/routes/tasks.js) | `GET POST /v1/tasks`<br>`GET POST /v1/pipelines`<br>`POST /v1/ask`<br>`GET /v1/asks`<br>`GET /v1/tasks/<id>`<br>`POST /v1/tasks/<id>/cancel`<br>`POST /v1/tasks/<id>/resume`<br>`POST /v1/tasks/<id>/reply`<br>`POST /v1/pipelines/<id>/cancel`<br>`POST /v1/pipelines/<id>/update`<br>`POST /v1/asks/<id>/react` |
| [`waiting.js`](../server/routes/waiting.js) | `GET /v1/prompts`<br>`GET /v1/services`<br>`POST /v1/prompts/<id>/answer`<br>`GET /v1/services/<id>/log`<br>`POST /v1/services/<id>/terminal` |
| [`ideas.js`](../server/routes/ideas.js) | `GET /v1/ideas`<br>`POST /v1/ideas/assign`<br>`POST /v1/ideas/dismiss`<br>`POST /v1/ideas/more` |
| [`directives.js`](../server/routes/directives.js) | `GET POST /v1/directives`<br>`POST /v1/directives/plan`<br>`POST /v1/impact/answers`<br>`POST /v1/orders`<br>`POST /v1/handoff`<br>`GET /v1/directives/<id>`<br>`POST /v1/directives/<id>/cancel`<br>`POST /v1/systems/<id>/brief` |
| [`map.js`](../server/routes/map.js) | `GET /v1/map`<br>`GET /v1/architecture`<br>`GET POST /v1/resources`<br>`GET /v1/resources/explain`<br>`POST /v1/components`<br>`GET POST /v1/relations`<br>`POST /v1/relations/explore`<br>`GET POST /v1/systems`<br>`POST /v1/systems/suggest`<br>`PUT DELETE /v1/resources/<id>`<br>`DELETE /v1/components/<id>`<br>`DELETE /v1/relations/<id>`<br>`PUT DELETE /v1/systems/<id>` |
| [`archive.js`](../server/routes/archive.js) | `GET POST /v1/knowledge`<br>`GET /v1/knowledge/search`<br>`POST /v1/knowledge/import`<br>`GET /v1/knowledge/gaps`<br>`POST /v1/knowledge/generate`<br>`GET /v1/archive/schema`<br>`POST /v1/archive/items`<br>`GET /v1/archive/index`<br>`POST /v1/archive/reindex`<br>`GET /v1/suggestions`<br>`GET /v1/work-log`<br>`POST /v1/knowledge/gaps/<id>/resolve`<br>`POST /v1/knowledge/<id>/incorporate`<br>`POST /v1/knowledge/<id>/install`<br>`GET PUT PATCH DELETE /v1/knowledge/<id>`<br>`POST /v1/suggestions/<id>/approve`<br>`POST /v1/suggestions/<id>/discard`<br>`DELETE /v1/suggestions/<id>`<br>`DELETE /v1/work-log/<id>` |
| [`experts.js`](../server/routes/experts.js) | `GET POST /v1/experts`<br>`GET /v1/experts/suggest`<br>`GET POST /v1/mine`<br>`GET /v1/mine/tools`<br>`PUT DELETE /v1/experts/<id>`<br>`POST /v1/experts/<id>/run`<br>`GET /v1/skills/<name>`<br>`PUT DELETE /v1/mine/<id>` |
| [`loops.js`](../server/routes/loops.js) | `GET POST /v1/loops`<br>`POST /v1/loops/draft`<br>`POST /v1/loops/report`<br>`GET PUT DELETE /v1/loops/<id>`<br>`POST /v1/loops/<id>/pause`<br>`POST /v1/loops/<id>/resume`<br>`POST /v1/loops/<id>/skip`<br>`POST /v1/loops/<id>/tick`<br>`POST /v1/loops/<id>/criteria`<br>`POST /v1/loops/<id>/steps`<br>`POST /v1/loops/<id>/mark` |
| [`plugins.js`](../server/routes/plugins.js) | `GET /v1/plugins`<br>`GET /v1/plugins/tools`<br>`GET POST /v1/works`<br>`GET /v1/works/next`<br>`PUT /v1/plugins/<id>`<br>`DELETE /v1/plugins/<id>/data`<br>`POST /v1/plugins/tools/<name>`<br>`GET POST /v1/plugins/<id>/personas`<br>`PUT DELETE /v1/plugins/<id>/personas/<slug>`<br>`GET PUT /v1/plugins/<id>/personas/<slug>/mine`<br>`POST /v1/plugins/<id>/brief`<br>`GET POST PUT PATCH DELETE /v1/plugins/<id>/api`<br>`GET POST PUT PATCH DELETE /v1/plugins/<id>/api/<rest>`<br>`GET /plugins/<id>/<file>`<br>`GET PATCH DELETE /v1/works/<id>`<br>`POST /v1/works/<id>/tell`<br>`POST /v1/works/<id>/deliver`<br>`POST /v1/works/<id>/answer`<br>`POST /v1/works/<id>/cancel`<br>`POST /v1/works/<id>/react`<br>`POST /v1/works/<id>/seen`<br>`GET /v1/works/<id>/files/<n>` |
| [`crew.js`](../server/routes/crew.js) | `GET POST /v1/crew`<br>`GET /v1/crew/sdk`<br>`POST /v1/crew/cast`<br>`POST /v1/crew/try`<br>`GET POST /v1/bodies`<br>`GET DELETE /v1/crew/<id>`<br>`POST /v1/crew/<id>/hire`<br>`POST /v1/crew/<id>/rest`<br>`POST /v1/crew/<id>/work`<br>`POST /v1/crew/<id>/undo`<br>`POST /v1/crew/<id>/original`<br>`POST /v1/crew/<id>/run`<br>`PUT /v1/crew/<id>/body`<br>`POST /v1/alerts/<id>/done`<br>`POST /v1/alerts/<id>/accept`<br>`DELETE /v1/bodies/<id>`<br>`GET /bodies/<id>.glb` |
| [`workshop.js`](../server/routes/workshop.js) | `GET /v1/drafts`<br>`POST /v1/drafts/<id>/build`<br>`POST /v1/drafts/<id>/on`<br>`DELETE /v1/drafts/<id>`<br>`PUT DELETE /v1/keys/<plugin>/<key>` |
| [`sources.js`](../server/routes/sources.js) | `GET POST /v1/sources`<br>`GET /v1/antenna`<br>`GET PUT DELETE /v1/sources/<id>`<br>`POST /v1/sources/<id>/plug`<br>`POST /v1/sources/<id>/unplug`<br>`GET POST /v1/sources/<id>/read`<br>`POST /v1/antenna/requests/<id>/accept`<br>`POST /v1/antenna/requests/<id>/discard` |
| [`models.js`](../server/routes/models.js) | `GET /v1/intelligence`<br>`POST /v1/intelligence/test`<br>`GET /v1/narrator`<br>`POST /v1/narrator/test`<br>`POST /v1/advise`<br>`POST /v1/triage` |
| [`activity.js`](../server/routes/activity.js) | `GET POST /v1/activity` |
| [`e2e.js`](../server/routes/e2e.js) | `GET POST /v1/e2e`<br>`GET DELETE /v1/e2e/<id>`<br>`GET /v1/e2e/<id>/<test>/frame\|video\|shot`<br>`GET /v1/e2e/<id>/<test>/frame\|video\|shot/<n>` |
| [`addons.js`](../server/routes/addons.js) | `GET /v1/engines`<br>`POST /v1/engines/scan`<br>`GET /v1/themes`<br>`POST /v1/themes/scan`<br>`GET POST /v1/marketplaces`<br>`PUT /v1/engines/<id>`<br>`GET /engines/<id>/<file>`<br>`PUT /v1/themes/<id>`<br>`GET /themes/<id>/<file>`<br>`DELETE /v1/marketplaces/<id>`<br>`POST /v1/marketplaces/<id>/update`<br>`POST /v1/marketplaces/<id>/install` |
| [`orgs.js`](../server/routes/orgs.js) | `GET POST /v1/organizations`<br>`GET PATCH DELETE /v1/organizations/<id>`<br>`POST /v1/organizations/<id>/members`<br>`PATCH DELETE /v1/organizations/<id>/members/<character>` |
| [`guests.js`](../server/routes/guests.js) | `GET POST /v1/invitations`<br>`PATCH DELETE /v1/invitations/<id>`<br>`POST /v1/invitations/<id>/link`<br>`POST /v1/invitations/<id>/close`<br>`POST /v1/invitations/asks/<id>/accept\|decline`<br>`GET POST /g/<path>` |
| [`peers.js`](../server/routes/peers.js) | `GET POST /v1/peers`<br>`PATCH DELETE /v1/peers/<id>` |
| [`apps.js`](../server/routes/apps.js) | `GET POST /v1/apps`<br>`GET /v1/apps/sdk`<br>`POST /v1/apps/make`<br>`GET DELETE /v1/apps/<id>`<br>`POST /v1/apps/<id>/on`<br>`POST /v1/apps/<id>/off`<br>`POST /v1/apps/<id>/run`<br>`GET DELETE /v1/app-runs/<id>`<br>`POST /v1/app-runs/<id>/accept`<br>`POST /v1/app-runs/<id>/cancel`<br>`POST /v1/app-runs/<id>/again`<br>`POST /v1/app-runs/<id>/seen` |
| [`screens.js`](../server/routes/screens.js) | `GET /v1/screens`<br>`GET PUT /v1/screens/<character>`<br>`POST /v1/screens/<character>/propose` |
| [`space.js`](../server/routes/space.js) | `GET /v1/space` |

**Mensajes del WebSocket (`type`):** `event`, `register`, `task_update`, `pipeline_update`, `task`, `task_cancel`, `order`, `brief`, `run`, `clarify_answer`, `clarify_cancel`, `directive`, `directive_cancel`, `pipeline_start`, `pipeline_cancel`, `standup`, `ask`, `chat`, `poke`, `command`, `view`, `prefs`, `client`.
<!-- /routes -->

## Ejemplos

```bash
# HTTP
curl -s localhost:4317/v1/events/mi-agente -H 'content-type: application/json' \
  -d '{"session":"s1","kind":"phase","role":"qa","phase":"red","text":"2 tests fallan"}'

# Socket Unix
curl -s --unix-socket ~/.dev-team-office/office.sock http://localhost/v1/state

# Desde la propia CLI
dev-team-office send tool_start --tool Edit --file src/components/Nav.tsx --source mi-agente
dev-team-office send chat --text "¡Vamos equipo!"
```

```python
# Python, sólo biblioteca estándar
import json, urllib.request
req = urllib.request.Request("http://127.0.0.1:4317/v1/events/mi-agente",
    data=json.dumps({"session": "py", "kind": "task", "text": "Migrar a Postgres"}).encode(),
    headers={"content-type": "application/json"})
print(urllib.request.urlopen(req).read())
```

```js
// Node: escuchar todo lo que pasa en la oficina
import WebSocket from 'ws';
const ws = new WebSocket('ws://127.0.0.1:4317/v1/ws');
ws.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.type === 'event') console.log(m.event.role, m.event.kind, m.event.text);
});
```

## Seguridad

- **Sólo localhost.** Por defecto escucha en `127.0.0.1`. `--host 0.0.0.0` la expone en la red, no trae autenticación y queda bajo tu responsabilidad: ponla detrás de tu propio proxy autenticado o un túnel.
- **Navegadores.** Se rechazan las peticiones y conexiones WebSocket con un `Origin` de otro sitio y los `Host` que no son locales (DNS rebinding). Así una página web abierta no puede leer lo que hace tu agente ni inyectar eventos. Los clientes que no son navegadores (curl, hooks, plugins) no envían `Origin` y no se ven afectados.
- **Socket Unix.** Se crea con permisos `0600` dentro de `~/.dev-team-office/` (`0700`).
- **Los plugins y las herramientas son código.** Plugins, servidores MCP, agentes y tus herramientas corren con los permisos de tu usuario. Instala y configura sólo lo que confíes.
- **Terminal.** La interfaz de terminal elimina los caracteres de control del texto de los eventos, así que un evento no puede inyectar secuencias de escape.
- **Tamaño.** Un cuerpo puede pesar como máximo 16 MB, porque `PostToolUse` de Claude Code incluye la salida completa de la herramienta.
