# Fuentes de datos: el switch

[English](sources.md) · **Español**

Una **fuente de datos** es un lugar donde viven datos: una base de datos, una API REST, un comando, un servidor MCP, un archivo; o una **antena**, por la que Claude Duet y tus sesiones remotas llegan a la oficina. La oficina la enchufa en su **switch de red**, en la pared del fondo de la oficina, y desde ahí la puede leer quien tú dejes: los agentes, las acciones de los plugins y tú. Leerla entrega sus datos **tal cual** (en bruto), como vienen; qué se hace con ellos lo decides tú y quien los lee. La oficina sólo enchufa el cable y lleva lo que pasa por él.

## El switch

Cada fuente es un **cable** en uno de los puertos del switch, con el color de su tipo:

- **Enchufada**, el cable baja al ducto y su LED está encendido. **Parpadea** mientras pasan datos (alguien la leyó), y se pone **rojo** si su última lectura falló.
- **Desenchufada**, el cable cuelga suelto bajo su puerto, balanceándose. Nadie la puede leer, pero guarda su configuración.

Haz clic en el switch (o aprieta `n`) para abrirlo: su frente muestra un puerto por fuente, y **un clic en un puerto la enchufa o la desenchufa**. Debajo, una tarjeta por fuente: su tipo, el departamento al que va, con quién se comparte, cómo salió su última lectura, las variables que necesita (definidas o no) y sus botones: 📖 **Leer** (una vista previa de lo que entrega), **Cambiar** y **Quitar**. **+ Nuevo cable** agrega una.

## Tipos

| Tipo | Qué lee | Sus campos |
|---|---|---|
| 🗄 **SQLite** | Un archivo SQLite, abierto **sólo para leer**, con una consulta | `file`, `query` |
| 🌐 **API REST / URL** | Un `GET` o un `POST` a una URL (JSON, CSV o texto) | `url`, `method`, `headers` (una por línea), `body` |
| ⌨ **Un comando** | Lo que imprime un programa: `psql`, `mysql`, cualquier CLI. Corre **sin shell** (sin tuberías ni `;`) | `command`, `args` (uno por línea), `format` (`text`, `csv` o `json`) |
| 🧩 **Un servidor MCP** | Una herramienta de un servidor MCP (Streamable HTTP o stdio); sin herramienta, su lista de herramientas | `url` o `command` + `args`, `tool`, `arguments` (JSON) |
| 📄 **Un archivo** | Un archivo CSV, JSON o de texto | `path` |
| 📡 **Una antena** | Un relevo en internet al que llegan Claude Duet y las sesiones remotas ([abajo](#la-antena-claude-duet-y-las-sesiones-remotas)) | `url`, `key` |

**Postgres y MySQL** son comandos: el formulario trae sus presets, con la conexión en una variable (`psql ${DATABASE_URL} --csv -c "SELECT …"`, `mysql --defaults-extra-file=${MYSQL_DEFAULTS} --batch -e "SELECT …"`). La oficina no trae ningún driver de base de datos: usa la CLI que ya tienes, o un servidor MCP de esa base. Un plugin puede traer **tipos propios** ([Plugins](plugins.es.md#escribir-el-tuyo): su hook `sources`).

**Lo máximo que entrega una lectura:** 256 KB o 500 filas, en 15 segundos; pasado eso se corta (`truncated: true`) o falla por tiempo.

## Las claves nunca van en la base

Un secreto se escribe como **`${VARIABLE}`** (`Authorization: Bearer ${ACME_TOKEN}`, `${DATABASE_URL}`), y la oficina toma su valor de su entorno **sólo al leer**. Se rechaza una fuente cuya configuración escribe un secreto tal cual (una cabecera como `Authorization`, un campo llamado `…token` o `…password`, una contraseña en una URL). La tarjeta dice qué variables necesita una fuente y si están definidas en el entorno de la oficina. No se guarda nada de lo que lee una fuente: sólo si su última lectura salió bien, y cuándo.

## Quién la lee

Cada fuente es de **un departamento** (o de todos) y dice quién la puede leer:

- **Los agentes** (`share.agents`): cada encargo a ese departamento lleva una línea 🔌 con las fuentes que puede leer, y el agente las lee con las herramientas MCP `list_sources` y `read_source`. Las usa como entrada para lo que pide su encargo.
- **Los plugins** (`share.plugins`): sus acciones las leen con `ctx.sources.read(id, consulta)`, como entrada en bruto ([Plugins](plugins.es.md)).
- **Tú**, siempre: 📖 Leer en el switch, o `GET /v1/sources/<id>/read`.

Una fuente desenchufada, o que no se comparte con quien la pide, lo dice en vez de leer.

## La antena: Claude Duet y las sesiones remotas

Una **antena** (📡, tipo `relay`) es un cable a un pequeño **relevo en internet**: lo que corre fuera de tu máquina llega a tu oficina por él, sin abrir ningún puerto en tu máquina. La oficina se conecta al relevo desde adentro (hacia afuera), y el relevo guarda lo que llega hasta que la oficina lo toma.

- **Claude Duet** (o cualquier cliente MCP) se conecta al relevo como **conector MCP remoto**, con cuatro herramientas:
  - `office_status`: qué está haciendo la oficina (la oficina se lo cuenta al relevo cada 30 s);
  - `office_report`: Duet le cuenta a la oficina lo que hizo («respondí el correo del cliente»), y sale en la bitácora;
  - `office_request`: Duet le pide a la oficina un trabajo. **Nada corre solo**: el pedido espera en el switch, su puerto parpadea en ámbar, y tú lo **aceptas** (el manager lo envía adonde corresponde, como el «Nuevo encargo» de la pizarra) o lo **descartas**;
  - `office_request_status`: si lo aceptaste o lo descartaste.
- **Las sesiones remotas de Claude Code** (en la nube) le mandan al relevo los eventos de sus hooks, y la oficina las muestra como a cualquier sesión local.
- **Las personas que invites** entran por aquí a la página de los personajes que elegiste ([invitar](guests.es.md)). Sin nadie invitado, el relevo no tiene esa puerta.

**Para armarla:**

1. Crea sus claves: `dev-team-office relay keys --url https://tu-relevo` imprime tres claves (una para la oficina, una para el conector, una para los eventos) y dónde va cada una. Guárdalas como secretos, nunca en un repositorio.
2. Corre el relevo en una máquina con internet y Node ≥ 22, con sus tres claves en su entorno: `dev-team-office relay` (`--port`, o `PORT`; 8787 por defecto). Ponlo **detrás de HTTPS** (tu proxy o tu plataforma). Guarda todo en memoria, un día como mucho: corre una sola instancia.
3. En la oficina: define `DTO_RELAY_OFFICE_KEY` en su entorno, y en el switch agrega un cable «Una antena» con la URL del relevo y la clave `${DTO_RELAY_OFFICE_KEY}`. Enchufada, se conecta; desenchufada, lo suelta.
4. En Claude Duet (o claude.ai › Conectores › Agregar un conector personalizado): la URL `https://tu-relevo/m/<clave del conector>`.
5. Para las sesiones remotas de Claude Code: el repositorio activa el plugin dev-team-office, y el entorno de la sesión (las variables del entorno en la nube, nunca el repositorio) tiene `DEV_TEAM_OFFICE_URL=https://tu-relevo/e/<clave de los eventos>`. El hook del plugin manda ahí, y el relevo sólo acepta las rutas de eventos.

Una clave equivocada recibe la misma respuesta que una ruta que no existe, y el relevo nunca escribe una ruta en su log (lleva una clave). 📖 Leer en una antena muestra lo que guarda el relevo, tal cual.

| Método | Ruta | Responde |
|---|---|---|
| `GET` | `/v1/antenna` | `{ ok, requests: [{ key, source, id, text, project, from, at }], connected: [id de la fuente] }` |
| `POST` | `/v1/antenna/requests/<key>/accept` · `/discard` | `{ ok, status: accepted \| discarded, target? }`. Aceptado sin adónde ir, `400` con el porqué, y sigue esperando |

En vivo: `{ type: "antenna", requests }` cuando llega uno o se decide.

## La API

| Método | Ruta | Cuerpo | Responde |
|---|---|---|---|
| `GET` | `/v1/sources?office=<id>` | | `{ ok, sources, kinds, presets }`: las fuentes (de ese departamento y las de todos), y cada tipo con sus `fields` |
| `POST` | `/v1/sources` | `{ id?, name, kind \| preset, config, office?, share?: { agents, plugins }, note?, plugged? }` | `201 { ok, source }`. `400` si falta un campo o un secreto está escrito tal cual |
| `GET` · `PUT` · `DELETE` | `/v1/sources/<id>` | `PUT`: lo que cambia | `{ ok, source }` |
| `POST` | `/v1/sources/<id>/plug` · `/unplug` | | `{ ok, source }`: su cable enchufado o colgando |
| `GET` · `POST` | `/v1/sources/<id>/read` | `POST`: una consulta según su tipo (`query`, `params`, `args`, `tool`, `arguments`, `body`) | `{ ok, type, data, rows?, truncated? }`, o `{ ok: false, error }` |

En vivo, quien mira la oficina recibe `{ type: "sources", sources }` cuando cambia una y `{ type: "source-read", id, ok, by }` cuando se lee una (el LED que parpadea).
