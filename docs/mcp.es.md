# El servidor MCP

[English](mcp.md) · **Español**

`dev-team-office mcp` es un servidor [MCP](https://modelcontextprotocol.io) por stdio (JSON-RPC 2.0, un
mensaje por línea; versiones del protocolo 2024-11-05 a 2025-11-25). Le da a cualquier agente con MCP
las herramientas para trabajar con la oficina sin conocer su API: registrar proyectos, ver qué trae
cada uno, contar en qué fase está y mandarle trabajo a otro agente.

`dev-team-office setup` lo registra solo en Claude Code, Codex, OpenCode, Pi, Gemini CLI y Cursor. Esta
página sirve para entender qué hace y para registrarlo a mano en otro cliente.

## Herramientas

| Herramienta | Argumentos | Qué hace |
|---|---|---|
| `join_office` | `path?`, `office?`, `name?`, `harness?`, `open?`, `team?` | **Todo en un paso** para sumar un proyecto al juego: levanta la oficina si no corre, registra la raíz del repo (la carpeta con `.git` que contiene `path`) con el agente que llama, le enseña a su sesión qué subagente es qué personaje y devuelve la URL y el equipo (`team`: cada subagente con su `role`, su personaje y cómo se dedujo: `declared`, `name` o `description`). Los roles del pack `team` (por defecto `example`; `none`: ninguno) que no cubre ningún subagente del agente (ni en el proyecto ni en su carpeta de usuario) reciben su **skill** en el proyecto, en la carpeta que lee su agente, y lo cuenta en `given` (`{ as: 'skills', team, dir, files, skills, whole, fresh }`; `whole`: no tenía ninguno; `fresh`: la carpeta de skills no existía). Los subagentes por rol que instaló antes la oficina no cuentan, y se listan en `legacy` (nunca se borran). Idempotente |
| `office_status` | — | ¿Está corriendo? URL, versión, oficinas, proyectos registrados y sesiones abiertas |
| `office_start` | `open?` | La levanta en segundo plano si no está (`dev-team-office serve`, bitácora en `~/.dev-team-office/office.log`) y devuelve la URL; con `open`, abre el navegador |
| `detect_project` | `path?` | Qué trae una carpeta: harnesses, entradas (pipelines, comandos, prompts) y el rol de cada subagente (`roles`, `roleIssues`) |
| `register_project` | `path?`, `harness?`, `name?`, `office?`, `instructions?` | Registra la carpeta con el CLI que la atiende. `harness` por defecto es el del cliente (por su `clientInfo.name`); `office` se busca por id o nombre y se crea si no existe. Idempotente |
| `list_projects` | `office?` | Los proyectos registrados |
| `update_project` | `id`, `name?`, `path?`, `harness?`, `office?`, `instructions?` | Cambia un proyecto; sus `instructions` (cómo trabajar con él) van arriba de cada encargo, pipeline y pregunta a su carpeta |
| `remove_project` | `id` | Lo quita del registro (no toca sus archivos) |
| `list_offices` | — | Los departamentos (oficinas: equipos o dominios), con sus indicaciones |
| `create_office` | `name`, `kind?`, `timezone?`, `location?`, `instructions?` | Un departamento nuevo, con su zona IANA (hora, luz y clima) y cómo se trabaja ahí. `kind`: `dev` (por defecto), `research` (I+D: papers) o `marketing` (redes sociales e imágenes, con las herramientas de ⚙ › Plugins); los dos últimos llegan con su carpeta, su agente, sus skills, conectores y expertos |
| `update_office` | `id`, `name?`, `timezone?`, `location?`, `instructions?`, `autonomy?` | El mantenedor de departamentos: cambia un departamento (`autonomy`: `guided`, `balanced`, `autonomous`, o vacía para la de la empresa) |
| `get_instructions` | `path?` | Cómo trabajar con la carpeta de un proyecto: las indicaciones de su departamento y las suyas (las mismas que van arriba de cada encargo) |
| `report_activity` | `kind`, `text?`, `role?`, `phase?`, `from?`, `todos?`, `level?`, `roles?`, `cwd?` | Con `task`, `level` (`simple` · `substantial` · `critical`) es el [nivel del flujo de desarrollo](work.es.md#el-flujo-de-desarrollo-por-nivel). `task` · `phase` · `phase_end` · `todos` · `waiting` · `error` · `turn_end` · `done` · `chat` · `agent_roles`. Sin oficina no falla: devuelve `delivered: false` |
| `send_task` | `project` (id o ruta), `text`, `entry?`, `newSession?` | Le manda un prompt al agente de un proyecto registrado, por una entrada de su harness |
| `list_characters` | `office?` | **Quién es quién:** cada personaje, qué hace y cuándo aparece (el equipo, los especialistas de visita, las personas de los plugins y los expertos); de una persona, además, qué se le puede pedir, desde qué puede partir y si hay un agente que haga su trabajo |
| `send_brief` | `text`, `office?`, `agent?`, `model?` | **El «Nuevo encargo» de la pizarra:** el manager decide a qué proyecto va (el primero que nombra, el único o, si no nombra ninguno, los que tocan sus palabras: varios son una directiva) y puede preguntar antes. Para varios proyectos por su nombre, `send_directive`. Pone a trabajar a un agente de verdad |
| `ask_character` | `character` (id o nombre), `text?`, `action?`, `from?`, `count?`, `office?` | Le pide algo a cualquier personaje, con tus palabras en `text`: también a los que creaste (`crew:…`). La persona de un plugin tiene además acciones (`image` a Valentina, `draft` a Tomás…). Para encadenar, `from` es un trabajo terminado (`w-…`) o una entrada del archivo (`k…`). Sus herramientas pueden gastar tus créditos, y las de Tomás publicar en tus redes |
| `follow_request` | `id?`, `office?` | Cómo va lo que mandaste: un encargo en revisión (`c…`), una tarea (`t…`), una directiva (`d…`) o un trabajo (`w-…`), con sus preguntas o su resultado. Sin `id`, lo que espera tu respuesta, lo que está en curso y lo último que terminó. Los trabajos quedan guardados; lo demás se pierde al reiniciar la oficina |
| `answer_questions` | `id` (`c…` o `w-…`), `answers` \| `skip` | Tus respuestas a las preguntas del manager, o a la de un personaje sobre su trabajo, en orden (o `skip`: que decida el equipo). El encargo pasa a trabajo |
| `cancel_request` | `id` | Detiene un encargo en revisión, una tarea, una directiva o un trabajo en curso. Lo que el agente ya cambió queda como está, y una tarea que ya tomó una sesión abierta no se puede detener desde aquí |
| `list_agents` | | Los CLI de agentes instalados en esta máquina (Claude Code, OpenCode, Pi, Codex) y los modelos que ofrece cada uno |
| `relay_instruction` | `text`, `agent`, `model?`, `project?`, `cwd?`, `title?`, `mode?`, `timeout?` | Redirige una instrucción al agente y modelo que elijas (`POST /v1/instructions`); el agente debe estar instalado aquí. `mode: "work"` (por defecto): trabaja en una sesión nueva. `mode: "answer"`: esperas y recibes su respuesta como texto (sólo lectura, sin contexto del proyecto) |
| `open_pane` | `command?` \| `agent?` + `prompt?`, `role?`, `title?`, `direction?` | Dentro de herdr: abre un pane con una actividad y se lo cuenta a la oficina |
| `map_impact` | `text`, `offices?`, `projects?`, `systems?`, `think?` | Antes de una directiva: los departamentos, proyectos, componentes e infraestructura (colas, tópicos, bases de datos, APIs de terceros, schedulers…) que toca un pedido (por lo que nombra, más los que elijas), y lo que nombra que no está en el mapa. Con `think`, el modelo elegido en la oficina (⚙ › Modelos) suma cómo toca cada repo y lo que las palabras no vieron (lo espera). Sólo lectura |
| `declare_resource` | `kind`, `name`, `tech?`, `location?`, `how?`, `notes?` | Pone en el mapa de la empresa la infraestructura que usa o creó el proyecto del agente (una cola, un tópico, una base de datos, una caché, almacenamiento, un servicio de otro equipo, una API de terceros, un scheduler, un repositorio que la oficina no tiene): dónde vive y cómo la usa el proyecto de esa carpeta (`how`: uses, publishes, consumes, reads, writes, calls, schedules, owns). Un encargo que pide crear infraestructura (🆕) la pide una vez que existe |
| `send_directive` | `text`, `title?`, `offices?` (ids o nombres, o `["all"]`), `systems?` (sus artefactos, en orden: ver list_systems), `projects?` (ids o rutas), `answers?` | **Las órdenes de la sala de mapas:** una orden para varias oficinas o proyectos. Va a los proyectos que encuentra su mapa de impacto (y a los elegidos). Si nombra algo que no está en el mapa («el servicio de notificaciones»), no sale: la herramienta lista las preguntas, el agente se las hace al usuario y la vuelve a llamar con `answers: [{ name, action, project?, path?, where?, harness?, office?, kind?, how?, department? }]` (un componente: `exists`, `create`, `repo` — un repositorio aparte en `where`, una carpeta o una URL —, `newRepo` — se crea vacío en `where` —, `resource`, `department` o `ignore`; infraestructura: `exists` — dónde vive, y quién la usa —, `create` — la crea `project` — o `ignore`). El agente de cada proyecto recibe un encargo con su parte (empieza con 🏛) y los componentes que toca (y los nuevos que hay que crear); la oficina sigue cada parte y, cuando terminan todas, archiva el acta. Un departamento que todavía no existe es un error que dice cómo crearlo (`create_office`) |
| `list_directives` | — | Las últimas directivas, cómo va cada proyecto y qué hace cada oficina ahora |
| `daily` | `office?`, `all?` | La daily a pedido, para contarle al usuario lo último: qué hizo cada personaje desde la daily anterior, en qué está ahora, qué lo espera y qué sigue abierto (en el idioma de la oficina). Junta al equipo en la mesa y guarda el acta; `all`: todos los departamentos |
| `search_knowledge` | `query?`, `kind?`, `limit?` | **El archivo (su base de conocimiento):** con una pregunta, los fragmentos que la contestan (del proyecto del agente, de su departamento y de la empresa), cada uno con un id como `[k12§3]` para citarlo, y los términos del glosario que tocan; una pregunta sin respuesta queda como vacío. Sin pregunta (o con `kind`), las entradas. Funciona también con la oficina apagada (sólo por palabras) |
| `get_knowledge` | `id` (o una cita como `k12§3`) o `name` | Una entrada entera |
| `get_knowledge` | `id` \| `name` + `kind?` | Una entrada completa (una skill o un conector también por su nombre). Cuenta como una lectura |
| `list_sources` | — | **Las [fuentes de datos](sources.es.md) del switch** que el usuario enchufó y comparte con los agentes: sus ids, nombres y tipos |
| `read_source` | `id`, `query?` | Lee una: sus datos tal cual (JSON, filas, CSV o texto; 256 KB / 500 filas como mucho). Una desenchufada, o que no se comparte con los agentes, lo dice |
| `save_knowledge` | `kind`, `title`, `body?`, `name?`, `tags?`, `office?`, `command?` + `args?` \| `url?`, `proposals?`, `excerpt?`, `imagePrompt?`, `origin?`, `id?` | Guarda una nota, decisión, documento, skill (`name`, `title`: qué hace y cuándo usarla, `body`: sus instrucciones), conector (`name`, `command`/`args` o `url`; sin secretos) paper (I+D: `proposals: [{ target: "company" \| un departamento \| la carpeta de un proyecto, text }]`, que el usuario incorpora a las indicaciones) o artículo (I+D, para lectores de fuera: `excerpt`, `imagePrompt` y sus conclusiones clave como `proposals`). Un documento que vino de una URL (la transcripción de un video) la lleva como `origin`. El mismo `name` (o el `id`) la actualiza. Funciona también con la oficina apagada |
| `add_to_archive` | `items: [item]` (hasta 200) | **La entrada estándar del archivo**: items de cualquier tipo, con su contenido como `body`, un `file` o una URL para `fetch`; el mismo tipo y `origin` otra vez actualiza su entrada en vez de duplicarla. Cada item contesta por su cuenta. La misma forma que `POST /v1/archive/items` (su JSON Schema: `GET /v1/archive/schema`) |
| `youtube_search` | `topic`, `all_youtube?` | *(el plugin de la investigadora de YouTube, mientras está encendido)* Videos de un tema en las playlists del usuario, primero los más cercanos: título, canal, duración, cuándo, URL y si su transcripción ya está en el archivo. Con `all_youtube`, en todo YouTube: sólo si el usuario lo pidió |
| `youtube_videos` | `playlist?` | *(el plugin de la investigadora de YouTube, mientras está encendido)* Sin `playlist`, las playlists de YouTube del usuario (necesita su inicio de sesión, ⚙ › Plugins › YouTube); con una (URL o id), sus videos: id, título, duración, si tiene subtítulos y si su transcripción ya está en el archivo, y la etiqueta de la playlist |
| `import_youtube` | `url` \| `videos`, `lang?`, `office?`, `refresh?` | *(el plugin de la investigadora de YouTube)* Las transcripciones de una playlist o de un video al archivo, de sus subtítulos (gratis): un documento cada una, con su URL y las etiquetas `youtube`, `transcript`, `playlist-<id>`. Los videos sin subtítulos vuelven con sus minutos: se transcriben con `TOOLS.md` › Transcribe |
| `get_activity` | `days?` | La bitácora de actividad: el trabajo por departamento (turnos, horas, cuántos terminaron mal), qué roles, expertos y plugins trabajaron y con qué herramientas, lo que el usuario usó de la oficina y lo que nunca tocó, y las llamadas al modelo de la oficina. Nunca un prompt ni un comando |
| `list_teams` · `install_team` | `team`, `harness`, `project?` | Los team packs: `join_office` da sus skills; `install_team` los instala como subagentes, uno por rol, para Pi, Claude Code, OpenCode o Codex |
| `list_systems` | — | **Los sistemas:** cada producto y sus artefactos (repo o componente, tipo, lo que usa, compartido o no), el orden en que va un cambio y su equipo |
| `get_architecture` | — | **La arquitectura de la empresa:** cada departamento con sus repositorios y sus componentes, los módulos internos de cada repositorio y qué importa qué, cada proyecto con qué usa qué y el orden en que va un cambio, la infraestructura con quién publica, consume, lee o llama a cada cosa, y una revisión de lo que merece una mirada (una cola que nadie consume, un repositorio en ningún proyecto…). Para leerla antes de un cambio que cruza repositorios. También con la oficina apagada |
| `tell_office` | `work`, `say`, `text`, `options?` | Mientras haces un trabajo (`work: "w-…"`), cómo le hablas a la oficina: `progress`, `ask` (una pregunta, y terminas tu turno: te llega la respuesta) o `fail`. [Más](characters.es.md#pedirle-algo-y-cómo-contesta) |
| `deliver_work` | `work`, `text`, `title?`, `files?`, `data?`, `next?`, `character?` | Cuando tu encargo lleva `work: "w-…"`, es el trabajo de la persona de un plugin (un post, imágenes, un artículo…): entrégalo con esto, su texto en Markdown, sus archivos (rutas absolutas dentro de tu carpeta: las imágenes) y sus datos (los canales que leíste, lo que publicaste). La siguiente persona lo recibe como su entrada. [Más](plugins.es.md#el-trabajo-de-un-plugin-es-la-entrada-del-siguiente) `next`: hasta 3 cosas que el usuario quizás quiera pedir después, como botones |
| `get_work` | `work` | Un trabajo entero (su texto, archivos y datos): la fuente que tu encargo cortó. Sólo lectura |
| `handoff` | `text` | Cuando tu encargo es parte de un sistema y otros artefactos usan el tuyo (su cabecera dice «lo usan …»): lo que necesitan saber (qué cambió en lo que expones: endpoints, formas, tipos, eventos, cómo probarlo). Sus encargos lo llevan; van después del tuyo |
| `loop_report` | `results: [{ criterion, met, note? }]`, `loop?`, `step?` | Cuando tu encargo empieza con 🔁 es un paso de un **loop del proyecto**: verifica de verdad cada criterio numerado (corre su comando si lo tiene) y repórtalos todos. El loop pasa al siguiente paso sólo cuando se cumplen todos; si no, el paso vuelve con lo que falta |
| `list_loops` | — | **Los loops de los proyectos:** los pasos y criterios de cada uno, qué paso va, cómo está cada criterio (✅ ❌ ❔) y si su proyecto está trabajando o libre |
| `my_<nombre>` | los parámetros de la herramienta | **Las herramientas propias del usuario** (⚙ › Mío, [api.es.md](api.es.md#lo-tuyo-skills-privadas-y-tus-herramientas)): cada una activa es una herramienta en sí, con su descripción y sus parámetros. Corre en la carpeta del agente y contesta su salida y su código (error si no es 0 o se le acabó el tiempo). Funciona también con la oficina apagada (lee la base) |
| `list_my_tools` · `run_my_tool` | — · `name`, `args?` | Las herramientas del usuario, y correr una por su nombre: también una agregada después de que empezó la sesión (la lista de herramientas se lee cuando el agente se conecta) |

Los resultados son texto: una línea para leer y, debajo, el JSON con los datos.

**¿Qué sesión?** `report_activity` no necesita el id de la sesión: el evento lleva la carpeta (`cwd`) y
la oficina lo junta con la sesión más reciente de esa carpeta (la que reporta su hook). Si el entorno
trae `DEV_TEAM_OFFICE_SESSION` o `CLAUDE_CODE_SESSION_ID`, se usa ese. `DEV_TEAM_OFFICE_OFFICE` fija la
oficina.

**Con la oficina apagada**, `register_project`, `create_office` y compañía escriben en la base SQLite
(`~/.dev-team-office/office.db`); al abrir la oficina, ahí están.

## Prompts

| Prompt | Argumentos | Qué hace |
|---|---|---|
| `join` | `office?` | Le pide al agente que llame a `join_office` y te muestre la URL, el proyecto y el equipo. En Claude Code es el comando `/mcp__dev-team-office__join`; en otros clientes, el que muestre sus prompts |

Lo mismo desde la terminal: `dev-team-office join [ruta] [--agent <cli>] [--office <oficina>] [--team <pack>|--no-team] [--open]`. En Pi, `/office`.

## Registrarlo a mano

`setup` usa un lanzador estable que recuerda qué Node usar: `~/.dev-team-office/bin/dev-team-office`.
Con eso, en cualquier cliente el servidor es `<lanzador> mcp`.

**Claude Code**

```bash
claude mcp add --scope user dev-team-office -- ~/.dev-team-office/bin/dev-team-office mcp
```

**Codex** (`~/.codex/config.toml`)

```toml
[mcp_servers.dev-team-office]
command = "/Users/tu-usuario/.dev-team-office/bin/dev-team-office"
args = ["mcp"]
startup_timeout_sec = 20
```

**OpenCode** (`~/.config/opencode/opencode.json`)

```json
{ "mcp": { "dev-team-office": { "type": "local", "command": ["/Users/tu-usuario/.dev-team-office/bin/dev-team-office", "mcp"], "enabled": true } } }
```

**Pi** (`~/.pi/agent/mcp.json`: el MCP propio de Pi 1.x y pi-mcp-adapter leen el mismo archivo), **Antigravity** (`~/.gemini/config/mcp_config.json`), **Gemini CLI** (`~/.gemini/settings.json`), **Cursor** (`~/.cursor/mcp.json`), **Claude Desktop** y otros con `mcpServers`:

```json
{ "mcpServers": { "dev-team-office": { "command": "/Users/tu-usuario/.dev-team-office/bin/dev-team-office", "args": ["mcp"] } } }
```

Como **plugin de Claude Code** no hace falta nada: el plugin trae el servidor (`node ${CLAUDE_PLUGIN_ROOT}/bin/dev-team-office.js mcp`).

## Variables de entorno

| Variable | Para qué |
|---|---|
| `DEV_TEAM_OFFICE_URL` | La oficina (por defecto `http://127.0.0.1:4317`) |
| `DEV_TEAM_OFFICE_SOCKET` | Su socket Unix (por defecto `~/.dev-team-office/office.sock`; se prueba primero) |
| `DEV_TEAM_OFFICE_DB` | La base, cuando la oficina está apagada |
| `DEV_TEAM_OFFICE_OFFICE` | La oficina a la que van los reportes |
| `DEV_TEAM_OFFICE_PORT` | El puerto con que `office_start` la levanta |
