# AGENTS.md

Guía para los agentes de código que trabajan **en este repositorio**: Codex, OpenCode, Pi, Gemini CLI, Cursor, Claude Code. Para usar la oficina con tu agente, ver el [README](README.md) (en inglés) o el [README.es.md](README.es.md) (en español).

Está escrita para que **cualquier modelo** pueda seguirla, también uno chico. No hace falta entender todo el proyecto: haz los pasos en orden y no te saltes ninguno.

## Empieza aquí

1. **Escribe el pedido en una frase:** «Voy a … en …». Haz sólo eso. Lo demás que encuentres, dilo al final; no lo arregles.
2. **Busca tu fila** en [Qué me piden](#qué-me-piden). Ahí dice qué tocar y qué no. Si calzan dos filas, son dos cambios: haz el primero, pruébalo y sigue con el otro.
3. **Pregúntale al proyecto** por los archivos que vas a tocar. Contesta qué nota leer y qué tests los cubren:

   ```bash
   node scripts/guide.mjs public/why.js
   ```

4. **Abre un ejemplo que ya exista** del mismo tipo y copia su forma: sus nombres, su comentario de arriba, su test.
5. **Escribe el cambio más chico que cumpla el pedido,** con su test.
6. **Revisa lo que cambiaste.** Sin archivos, mira todo lo cambiado y corre sus tests:

   ```bash
   node scripts/guide.mjs --run
   ```

7. **Antes de decir «listo»,** `npm test` entero, y en el navegador si se ve.
8. **Cuenta la verdad:** qué cambiaste, qué probaste y qué no pudiste probar.

## Para y pregunta

No sigas por tu cuenta si pasa una de estas cosas. Di cuál, y qué propones:

- Tu cambio no está en ninguna fila de la tabla, o pide tocar **más de tres archivos que no son de su tema**.
- Un test que no escribiste falla y la única forma que ves de pasarlo es **cambiar el test**.
- Necesitas una **dependencia nueva**, borrar algo que no creaste, o cambiar lo que hace un botón que ya existe.
- Hace falta **reiniciar la oficina del usuario** (puerto 4317), entrar a una cuenta, gastar saldo o publicar algo.
- Llevas **dos intentos** con el mismo error. Muestra el error tal cual.

Y nunca, aunque parezca más rápido: inventar un nombre de función, de ruta o de clave (búscalo con `grep -rn`; si no aparece, no existe), reescribir un archivo entero para cambiar unas líneas, «ordenar» código vecino, suavizar un test, ni guardar o subir a git sin que te lo pidan.

## Qué me piden

| Me piden… | Toco | No toco | Pruebo con |
|---|---|---|---|
| Cambiar un texto | `public/locales/es.js` **y** `en.js`, la misma clave | El texto dentro del código | `test/i18n.test.js` |
| Un botón nuevo | Una línea en `ACTIONS` (`public/interface.js`), sus textos `interface.actions.<id>` y lo que hace en `actions` de `public/main.js` | `public/index.html`: entra solo en «Más» | `test/interface.test.js` |
| Un diálogo nuevo | `public/<nombre>-ui.js`, con `sheetDialog` (con su `app` y su `who`) y `h` de `public/dom.js` | Estilos escritos en el HTML | `test/dialogs.test.js`, `test/ui-shell.test.js` |
| Una ruta de la API | `server/routes/<tema>.js`; si el tema es nuevo, una línea en `FEATURES`. Después, `node scripts/routes.mjs --write` | `server/server.js`, salvo para prestarle una pieza nueva | `test/structure.test.js` |
| Guardar un dato nuevo | Un paso **al final** de `MIGRATIONS` (`server/migrations.js`) y su función en `server/store.js` | Un paso que ya existe | `test/store.test.js` |
| Un personaje que vigila algo o hace un encargo | Una receta en `characters/` ([guía](docs/characters.es.md)) | `server/kernel.js` | `test/kernel.test.js` |
| Una app (se abre, no es un personaje) | Una receta en `apps/` ([guía](docs/apps.es.md)) | `server/domain/apps.js` | `test/apps.test.js` |
| Un personaje con su propia función | `dev-team-office plugins new <id>` ([guía](docs/plugins.es.md)) | El núcleo: `server/`, `public/` | `dev-team-office plugins check` |
| Que un personaje pueda hacer algo más | Sus `actions` en `plugin.json`, o su receta | El juego y los motores: les llega solo ([capacidades](docs/capabilities.es.md)) | `test/abilities.test.js` |
| Hacer trabajar a varios, uno tras otro | `host.cast`, o `POST /v1/works` con `source` ([capacidades](docs/capabilities.es.md)) | Un personaje por su nombre | `test/abilities.test.js` |
| Cambiar cómo se ve la gente o la oficina | `engines/canvas/client/` o un tema en `themes/` | `public/sim.js`: decide qué pasa, no cómo se ve | `node scripts/check-renderer.mjs` |
| Que un motor sepa algo nuevo | Primero la escena (`public/scene.js`) o un puerto, con sus tipos en `public/sdk/index.d.ts` ([guía](docs/rendering.es.md)) | El motor, hasta que el puerto exista | `test/scene.test.js`, `test/sdk.test.js` |
| Cambiar lo que hace la gente en la oficina | `public/sim.js` | Los motores | `test/sim.test.js` |
| Cambiar qué personaje hace cada trabajo | `server/roles.js` | `public/sim.js` | `test/office.test.js` |
| Conectar otro agente | `server/adapters.js` e `integrations/<agente>/` ([guía](docs/connect-a-harness.es.md)) | Los otros agentes | `test/codex.test.js` (de ejemplo) |
| Documentación | `docs/<nombre>.md` **y** `docs/<nombre>.es.md` | Sólo uno de los dos | `test/docs.test.js` |

Si tu caso no está, mira [Cómo hacerla crecer](docs/internals.es.md#cómo-hacerla-crecer). Si tampoco está ahí, para y pregunta.

## Qué es

Dev Team Office es una oficina en pixel art que muestra en vivo lo que hacen los agentes de código. Cada personaje de un equipo de desarrollo es un tipo de trabajo, y sale cuando el agente hace ese trabajo (un agente con todo su contexto, o un subagente cuando conviene). **El juego es el frontend y el agente es el backend:** la oficina dibuja lo que reportan los hooks, plugins y extensiones de cada agente, y les manda tareas. Nunca ejecuta trabajo por su cuenta.

- **Node.js ≥ 22.13**, módulos ES y **cero dependencias en tiempo de ejecución**: `node:sqlite`, un WebSocket propio y el `WebSocket` global de Node.
- **Interfaces:**
  - el juego en el navegador (canvas, con vista frontal o cenital isométrica);
  - el juego en la terminal (medios bloques);
  - la bitácora de la terminal;
  - el monitor de actividad (dentro de herdr);
  - el visor de un subagente (`follow`).
- **Integraciones:** hooks de Claude Code y Codex, plugin de OpenCode, extensión de Pi, un servidor MCP (stdio) y skills.

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| `public/` | El juego en el navegador: la simulación (`sim.js`), la escena (`scene.js`), la página (`main.js`) y cada diálogo (`*-ui.js`) |
| `public/sdk/` | Los contratos con lo que dibuja: la escena, los motores, los cuerpos y las capacidades de los personajes |
| `server/` | La oficina: recibe los eventos de los agentes, guarda y manda trabajo. Sus rutas, en `server/routes/` |
| `engines/` · `themes/` | Quien dibuja la oficina y a su gente |
| `plugins/` · `characters/` | Personajes con una función propia, y personajes hechos de datos |
| `plugin-sdk/` · `character-sdk/` | Los contratos de esos personajes |
| `integrations/` | Lo que corre dentro de cada agente (hooks, extensiones) |
| `tui/` · `bin/` | El juego en la terminal, y la línea de comandos |
| `test/` · `scripts/` · `docs/` | Los tests, las herramientas del proyecto y las guías |

Archivo por archivo: [`.agents/notes/mapa.md`](.agents/notes/mapa.md). Busca ahí la palabra; no hace falta leerlo entero.

## Las notas

Lo que no es obvio de cada parte. **Lee la tuya entera antes de tocar esos archivos, y sólo la tuya:**

| Nota | Antes de tocar |
|---|---|
| [`gente`](.agents/notes/gente.md) | Quién aparece en la oficina, sus roles, qué dicen, los badges |
| [`dibujo`](.agents/notes/dibujo.md) | El mundo, la escena, los motores, los temas, los íconos |
| [`pantalla`](.agents/notes/pantalla.md) | Botones, diálogos, ajustes, el recorrido, las pruebas E2E |
| [`personajes`](.agents/notes/personajes.md) | Los plugins, el kernel, los trabajos y pedirle algo a alguien |
| [`encargos`](.agents/notes/encargos.md) | Encargos, directivas, rutinas, ideas, la antena, el contexto |
| [`empresa`](.agents/notes/empresa.md) | Departamentos, proyectos, repositorios y el mapa |
| [`agentes`](.agents/notes/agentes.md) | Claude Code, Pi, Antigravity, herdr, el MCP, `setup` |
| [`datos`](.agents/notes/datos.md) | La base, las migraciones, las rutas de carpetas |

Algo nuevo que no sea obvio va en su nota, no aquí: este archivo se mantiene corto a propósito (`test/agents-guide.test.js`).

## Comandos

```bash
node scripts/guide.mjs                     # qué leer y qué tests corren para lo que cambiaste (--run: los corre)
npm test                                   # todos los tests (deben pasar siempre)
node --import ./test/fixtures/isolate.mjs --test test/office.test.js   # un archivo (nunca sin isolate: usaría tu carpeta personal)
node bin/dev-team-office.js --help         # la CLI desde el código
PORT=4320 DEV_TEAM_OFFICE_DB=/tmp/dto-demo.db DEV_TEAM_OFFICE_WEATHER=off node server/index.js   # oficina de prueba
node test/fixtures/fake-agent.mjs --url http://127.0.0.1:4320 --delay 450                         # un agente de mentira
scripts/dev-session.sh up --agent pi       # el flujo real, aislado (ver «Probar como un usuario»)
node scripts/install-check.mjs             # la instalación de un usuario nuevo, con cada agente (--container: Linux limpio)
node scripts/routes.mjs --write            # después de agregar o cambiar una ruta o un mensaje: su tabla en docs/api
node scripts/clean-check.mjs               # el último commit, probado como quien lo clona (sólo con lo que lleva el commit)
node scripts/check-renderer.mjs            # los motores y temas contra el contrato del SDK (o: … <carpeta>)
```

## Antes de agregar algo

La oficina está hecha de capas que sólo usan lo que les toca, y casi todo lo nuevo es **un archivo y una línea en una lista**. Lee [las capas](docs/internals.es.md#las-capas) y busca tu caso en [Cómo hacerla crecer](docs/internals.es.md#cómo-hacerla-crecer) antes de escribir. En corto:

- **Una función nueva no cambia a las demás.** Una ruta, un mensaje, un botón (`ACTIONS`), una fuente de ideas, un plugin, un motor: cada uno se enchufa en su lista. Si para agregar algo tienes que tocar tres módulos que no son de ese tema, falta un puerto: créalo primero en el contrato.
- **Quien necesita algo lo recibe, no lo va a buscar.** Las rutas y los mensajes nombran lo que usan en sus parámetros y `server/server.js` se lo presta; si falta, el error dice quién necesita qué.
- **El núcleo no nombra agregados** (`if (theme === 'anime')`, el id de un plugin), y un agregado no importa nada de fuera de su carpeta.
- **`server/server.js` y `public/main.js` no son el lugar por defecto.** El primero tiene un tope de líneas en su test; en el segundo sólo va lo que une una pieza con la página.
- **Lo que ve la gente está escrito para alguien que no programa** ([convenciones](docs/conventions.es.md#palabras-que-entiende-cualquiera)): nada de «loop», «brief» ni nombres de archivos en un botón, un título o un aviso.
- **Todo lo que se enchufa cumple [Contratos](docs/contracts.es.md):** aguanta (dañado, sin respuesta, de más, reiniciado) y es simple de usar. Un contrato nuevo o cambiado pasa por su tabla «Que aguante» y suma una línea a `CONTRACTS` (`test/contracts.test.js`).
- **Una pantalla, una acción.** Se pregunta sólo lo que nadie más puede saber; lo demás trae su valor y queda plegado. En el celular se mira y se actúa, nunca se configura.
- **`test/structure.test.js` lo revisa** (capas, círculos, módulos sin uso, rutas, el mapa del código). Si falla, arregla la causa: nunca lo suavices.

## Los skills del proyecto

Los pasos que se repiten están en `.agents/skills/`, versionados y para cualquier agente. **Lee el que toca antes de empezar,** aunque tu herramienta no lo cargue sola:

| Skill | Cuándo |
|---|---|
| [`buen-diseno`](.agents/skills/buen-diseno/SKILL.md) | Al crear, cambiar o revisar algo que se ve, o un contrato que termina en pantalla |
| [`contratos-que-aguantan`](.agents/skills/contratos-que-aguantan/SKILL.md) | Al agregar o cambiar algo que se enchufa o que recibe datos de afuera, o al revisar si es sólido |
| [`antes-de-subir`](.agents/skills/antes-de-subir/SKILL.md) | Antes de un commit, un push, un PR o una versión |

**Una directriz de desarrollo vive en un repositorio, nunca en el perfil ni en la memoria de un agente:** ahí nadie más la ve. Lo que vale para todos va aquí: en `docs/` (los dos idiomas) si es para personas, en este archivo si es una regla, en una nota si es de una sola parte, o en un skill si son pasos. Lo que sólo vale en otro repositorio va en ése, y aquí no se nombra. `skills/` es otra cosa: lo que la oficina instala a sus usuarios.

## Reglas

1. **No toques la instalación real del usuario.**
   - Los tests y las pruebas usan una base `:memory:` o temporal, `port: 0` (o uno distinto de 4317), `socket: null` (o uno temporal) y `weather: false`.
   - Su oficina (puerto 4317) no se detiene ni se reinicia sin su sí.
   - **Lo que el usuario crea o pide dentro de su oficina es suyo** (un personaje, una app, un encargo, lo que guarda): queda ahí. Nunca llega al repositorio, ni como ejemplo de un test o de un documento: inventa otro.
   - Nunca uses `~/.dev-team-office/office.db`, `~/.claude`, `~/.pi`, `~/.codex` ni `~/.config/opencode` de verdad.
2. **Los agentes reales y herdr se prueban aislados**, con `scripts/dev-session.sh`.
   - Un `HOME` temporal en `/tmp`, un puerto propio y `herdr --session <nombre>`; nunca la sesión de herdr por defecto.
   - Al terminar se borra todo (`scripts/dev-session.sh down`), desenlazando antes los enlaces simbólicos.
3. **Cero dependencias nuevas** en tiempo de ejecución.
4. **Los textos de la interfaz van en los dos idiomas:** `public/locales/en.js` y `es.js`, con las mismas claves y `{variables}`; `test/i18n.test.js` lo comprueba.
5. **Los comentarios del código van en inglés.** Cada archivo abre con un comentario que dice qué es.
   - La documentación va en los dos idiomas: cada documento en inglés (`README.md`, `CONTRIBUTING.md`, `docs/<nombre>.md`) tiene al lado su versión en español (`.es.md`), y un cambio en uno va también en el otro.
   - `AGENTS.md` y `CLAUDE.md` van en español.
6. **Una integración nunca rompe a su agente:** tope de tiempo, sin errores hacia el agente, y los hooks salen con 0.
7. **Cada cambio de comportamiento trae su test**, y su documentación si lo ve el usuario (en los dos idiomas: README, `docs/`; y `cli.help`).
8. **Un cambio visible en el juego se revisa en el navegador**, en las dos vistas (`v` las alterna).
9. **Un cambio que vea el usuario se prueba como lo usaría un usuario**, en el flujo real (abajo). Los tests y la oficina de prueba con el agente de mentira sirven para iterar, pero no bastan.

## Probar como un usuario

Un cambio que vea el usuario no está listo hasta probarlo en el flujo real: la oficina instalada como la instala un usuario, una terminal de verdad con herdr, un agente real y el juego en el navegador. [`scripts/dev-session.sh`](scripts/dev-session.sh) lo arma siempre igual y aislado:

1. **Crearlo:** `scripts/dev-session.sh up --agent pi` (se puede repetir `--agent`: `pi`, `opencode`, `codex`, `claude`; con `claude` en macOS el `HOME` temporal lleva un llavero propio, para que su `/login` se guarde sin tocar el tuyo). Deja en `/tmp/dto-dev`:
   - un `HOME` temporal con los logins del agente enlazados;
   - este checkout instalado con `install.sh` + `setup`;
   - un proyecto de prueba (`tienda`);
   - la sesión de herdr `dto-dev` y la oficina en el puerto 4390.
2. **Abrirlo en una terminal de verdad**, con lo que imprime `scripts/dev-session.sh herdr`, a la vista del usuario.
3. **Usarlo como un usuario:**
   - `dev-team-office` en un pane (el monitor; abre al agente registrado);
   - el agente en otro (`pi`, y `/office`);
   - el juego en `http://127.0.0.1:4390`;
   - trabajo de verdad, pedido desde la pizarra o desde el agente.
4. **Mirar y manejar herdr desde fuera:** `scripts/dev-session.sh h pane list`, `h pane read <pane>`, `h pane send-text`, `h pane send-keys`, y `scripts/dev-session.sh status`.
5. **Después de cada cambio:** `scripts/dev-session.sh update`, y reinicia la oficina en su pane (`q`, y otra vez `dev-team-office`).
6. **Al terminar:** `scripts/dev-session.sh down`. Detiene herdr y la oficina, quita los enlaces y borra todo.

Si un agente no puede trabajar (sin créditos, una API key vencida), se dice y se prueba con uno que sí pueda. No se reemplaza en silencio por eventos de mentira.

Más detalle en [docs/conventions.es.md](docs/conventions.es.md) y [CONTRIBUTING.es.md](CONTRIBUTING.es.md). Para publicar una versión: la sección «Releasing» de [CONTRIBUTING.md](CONTRIBUTING.md) y el [CHANGELOG](CHANGELOG.md).
