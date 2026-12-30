# Ajustes

[English](settings.md) · **Español**

Todo lo que configuras en la oficina vive en un solo lugar: el **área de ajustes**. Se abre con **⚙** (arriba a la derecha del juego) o con `c`; `Esc` te devuelve a la oficina. Es una página propia, no un diálogo sobre el juego, y tiene dirección: `http://127.0.0.1:4317/#settings/<sección>` abre una sección directo (la página propia de un plugin: `#settings/plugins/<id>`). **←** vuelve una página, igual que el botón atrás del navegador: a la sección de donde venías (dice cuál), y desde la primera, a la oficina.

**Los ajustes sólo configuran.** El trabajo se pide en la oficina: la pizarra (**Nuevo encargo**: sólo lo que necesitas; el manager decide adónde va), las acciones rápidas de una persona, la sala de mapas (`m`). Ninguna sección manda un encargo.

Son diez secciones; una sección puede tener varias partes, cada una bajo su título (General tiene las del juego; Modelos, todos los modelos).

<img src="../.github/assets/settings.png" alt="El área de ajustes: el menú de secciones a la izquierda y la sección Infraestructura abierta, con cada recurso y quién lo usa" width="860">

- **El menú** de la izquierda agrupa las secciones. En un teléfono es la primera página, como en los ajustes de un teléfono: una lista que dice para qué es cada sección; tocas una y se abre, y **← Ajustes** vuelve.
- **El buscador** (arriba a la derecha) encuentra una sección por su nombre, por para qué es o por las palabras de lo que tiene («kafka», «tokens», «herdr»); Enter va a la primera.
- **Los cambios se aplican apenas los haces** y la oficina los usa al tiro. Sólo **Personajes** (Empresa › 🧑) y **Modelos**, que se editan como borrador, tienen el botón **Guardar** abajo.
- El juego en la terminal tiene sus propios ajustes, más chicos (`c`), sobre los mismos datos: los de todos los días (idioma, zona y ciudad, clima, la bitácora, la autocompactación, herdr, el perfil de modelos por defecto), los departamentos, los repositorios (preguntando siempre el departamento) y los personajes. Su pestaña General da la dirección de esta área para lo demás.

## Lo que va contigo

Lo que eliges en una pantalla está en la siguiente, porque lo guarda la oficina: cómo se te avisa que alguien te espera (un sonido, una notificación), cuándo te contestan con voz, y lo que el motor gráfico recuerda de cómo te gusta (su cámara, su sonido). Una pantalla que no puede guardar (alguien que sólo mira, o sin conexión) lo guarda para ella, y lo entrega cuando puede. El permiso de notificaciones es de cada navegador, así que cada uno pide el suyo.

**En el computador.** Desde un teléfono fuera de la oficina ves todo lo que hay, y lo que sólo se hace donde corre la oficina (qué programas, carpetas, cuentas y permisos hay) está en su propio grupo, **En el computador**. Tocas uno y te dice dónde está allá. **General** se cambia desde cualquier parte.

## Las secciones

| Grupo | Sección | Qué hay |
|---|---|---|
| La oficina | **General** | El idioma (inglés o español: lo cambia todo en vivo, en el navegador, la terminal y la bitácora), la zona horaria de la empresa (escribe una ciudad, una región o un país) y su ciudad (para el clima, el sol y la luna), si el clima es el real o simulado, y la **bitácora de actividad** (encendida por defecto): lo que usas de la oficina, en qué trabajan los agentes y cómo termina, y lo que la oficina le pregunta a sus modelos, contado por día y guardado de 30 a 365 días (nunca el texto de un prompt o de un comando). Se lee con `dev-team-office activity` o pidiéndoselo a un agente (MCP `get_activity`): qué sirve, qué falla, qué no usa nadie. Debajo, **El juego**: la vista (frontal, o cenital isométrica), el motor gráfico que lo dibuja y el estilo de su gente (los instalados: [motores y temas](engines.es.md)), la vida de la oficina en la bitácora, y el sonido y la notificación del sistema de este navegador cuando un agente te espera |
| La empresa | **Empresa** | La empresa como es, en un solo lugar: sus estándares (los del CTO: van arriba de cada encargo) y su capacidad, y sus **áreas**, cada una con sus **departamentos**. La tarjeta de un departamento muestra sus repositorios (＋ uno, ya en ese departamento), su personal (🧑), el mapa (🗺) y ✎ su nombre, área, **tipo** (software, I+D o marketing y redes sociales: los dos últimos llegan con su carpeta, su agente, sus skills, conectores y expertos; ver [la empresa](company.es.md#departamentos-que-no-son-de-software-id-y-marketing)), indicaciones, autonomía, zona horaria y ciudad. Debajo, **Autonomía**: si el manager revisa cada encargo antes de que pase a trabajo, y si los agentes trabajan hasta el final sin detenerse a preguntar. Cada departamento puede tener su propio nivel. El 🧑 de un departamento abre sus **Personajes** (`#settings/company/people`): el personal del departamento que estás mirando, como una fila de retratos; eliges uno para editar quién es (nombre, cargo, personalidad: conversador, concentrado, ansioso o tranquilo, que cambia cuántas pausas y dudas tiene y el tono de sus respuestas; estilo: cómo te contesta) y cómo se ve (sexo, colores, pelo largo, barba, lentes), con 🎲 al azar, ↺ volver al de siempre, ⬇ exportar y ⬆ importar como archivo JSON |
| | **Plugins** | Los plugins de expertos (la investigadora de YouTube, la diseñadora gráfica, el community manager, los product owners…): encendidos o apagados, los departamentos donde trabaja cada uno (automático o los tuyos), el nombre de su persona, sus otros personajes (cada uno con su agente y las conexiones MCP que ya tiene), sus datos (bórralos, de uno apagado) y **⚙ Configurar**, un enlace a su propia página con lo que necesita (la investigadora de YouTube: el agente que escribe, su modelo y su esfuerzo de razonamiento, tu cuenta de YouTube y la herramienta de transcripción; la diseñadora: su herramienta de imágenes; el community manager: su herramienta de publicación). [Más](plugins.es.md). Un experto es un plugin: una persona con su skill, sus herramientas y sus acciones rápidas, que trabaja en los departamentos que elijas. Debajo, **Motores gráficos**: lo que dibuja la oficina y los temas de su gente, uno de cada uno en uso, instalado o no, y **tus fuentes**: los repositorios o carpetas de donde instalar más. [Más](engines.es.md) |
| | **Repositorios** | Una fila liviana por repositorio, agrupados por área y departamento, con 🗺 mapa, ✎ editar y 🗑. Agregar o editar uno abre su ventana: su ruta completa (el harness que trae se detecta mientras escribes), su nombre, **su departamento (siempre se pregunta)**, su agente, su tipo, sus indicaciones, qué usa de otros repositorios y, en Avanzado, su ejecutable y argumentos. ⌕ **Elegir uno conocido** lista las sesiones abiertas que nadie registró |
| | **Mapa** | El [mapa de la arquitectura](company.es.md#el-mapa-de-la-arquitectura): áreas, departamentos, repositorios e infraestructura; relacionar repositorios (🔗), 🔍 explorar sus relaciones en el código, y su revisión. Debajo, **Infraestructura**: los recursos declarados con quién usa cada uno y cómo (vincular y desvincular ahí mismo), lo que nombran los repositorios y nadie declaró todavía (**Declarar**), el stack de cada repositorio (haz clic en uno: para qué, dónde y cómo, desde el código), y el formulario |
| Los agentes | **Modelos** | Todos los modelos que usan la oficina y sus agentes, en un lugar. Los perfiles de modelos: qué modelo usa cada rol, para qué harnesses, y el perfil por defecto. **Inteligencia y narrador**: el modelo en que se apoya la oficina para juzgar (hoy, el impacto de un pedido), y el **narrador**: un modelo rápido y barato (Claude Haiku por defecto; un DeepSeek flash o cualquier API compatible con OpenAI; Ollama; la CLI de un agente) que dice en una frase corta qué hizo cada uno, en su ficha y en su burbuja al terminar un turno (apagado: por reglas, de la bitácora). Cada uno con **🧪 Probar**, y un aviso cuando falta algo (la clave, el modelo, la CLI del agente). Las claves van en el entorno, nunca en la base. **Contexto**: la autocompactación: encendida o apagada, y el tope (en miles de tokens, o una parte de la ventana; 400k tokens por defecto). **Búsqueda por significado**: los embeddings del archivo, con Ollama u OpenAI |
| | **Archivo** | Si los fragmentos del archivo van arriba de cada encargo, y el índice (**↻ Indexarlo de nuevo**). El loop de conocimiento propio de la oficina se ajusta con `dev-team-office config curation.*` ([más](curation.es.md)) |
| | **Terminal** | herdr: abrir el agente en un pane, cada subagente en el suyo, hacia dónde se abren los panes y qué agente se abre al partir |
| Lo tuyo | **Mío** | Tus skills privadas (instaladas en tu carpeta personal de cada agente, nunca en un repositorio) y tus herramientas (scripts que tus agentes ven como la herramienta MCP `my_<nombre>`). Los agentes no pueden crearlas: sólo tú |
| Sistema | **Sistema** | **⬇ Exportar / ⬆ Importar** tus ajustes como archivo JSON (también `dev-team-office settings export\|import`), dónde está la base, y **⟲ Empezar de cero**: volver al primer día lo que elijas (ajustes generales, personajes y expertos, la empresa, la actividad, el archivo), después de exportarlo si quieres. Y la versión que está corriendo, su dirección, dónde guarda sus datos, la documentación y las teclas del juego |

Las direcciones de antes siguen funcionando y te llevan a donde está ahora su parte (`#settings/look` → Empresa › Personajes, `#settings/intelligence` → Modelos, `#settings/backup` → Sistema…).

**Qué lleva un archivo de ajustes:** los ajustes generales, las áreas y sus departamentos con sus indicaciones, autonomía y personajes, los repositorios con sus indicaciones, tipos y relaciones, la infraestructura, los expertos, tus herramientas y **tus skills con sus archivos** (las privadas, las de las carpetas personales de tus agentes y las skills de departamento que usan tus expertos). No van el historial, los loops ni el archivo. Importar mezcla pieza por pieza: lo que trae el archivo reemplaza lo que hay, lo demás queda, y lo que no se puede traer (un repositorio cuya carpeta no está en esta máquina) se lista.

**Sus skills van donde digas:** cuando el archivo trae skills, la oficina pregunta antes de aplicarlo: **en tus carpetas personales** (las tiene cada sesión de tus agentes), **en algunos repositorios** (su `.claude/skills` o `.agents/skills`) o **en ninguna parte**. Una skill distinta que ya esté nunca se pisa: queda como estaba, y se dice. Desde la CLI: `settings import <archivo> --skills global|repos|none [--repos <repo>,…]`, y `settings export --no-skills` las deja fuera.

## Desde la línea de comandos

`dev-team-office config` lista cada ajuste general con su valor; `dev-team-office config <clave> <valor>` cambia uno (desde una terminal, también con la oficina corriendo: se aplica al tiro). Encendido y apagado son `on`/`off`.

| Clave | Valores |
|---|---|
| `lang` · `engine` · `theme` | `en`\|`es` · un motor instalado (`canvas`, el base) · un tema instalado (`pixel`, el base). [Más](engines.es.md) |
| `timezone` · `city` | una zona IANA o `system` · una ciudad del país de esa zona, o `zone` (la ciudad de la zona) |
| `weather` · `log.life` | `on`\|`off`: el clima real · la vida de la oficina en la bitácora de la terminal |
| `view.office` · `view.mode` | el departamento que miras · `flat`\|`iso` |
| `standards` · `capacity` | los estándares de la empresa (`-` los vacía) · encargos que toma a la vez un departamento de una directiva (1–20) |
| `autonomy.clarify` · `autonomy.autonomous` | `on`\|`off`: el manager revisa cada encargo primero · los agentes trabajan hasta el final sin detenerse a preguntar |
| `compact.auto` · `compact.at` | `on`\|`off` · el tope: tokens (`400k`) o una parte de la ventana (`80%`) |
| `archive.push` · `archive.embeddings` · `archive.model` · `archive.url` | `on`\|`off` · `off`\|`ollama`\|`openai` · el modelo y la dirección de los embeddings |
| `intelligence.provider` · `.harness` · `.model` · `.url` · `.timeout` | `off`\|`agent`\|`anthropic`\|`openai`\|`ollama` · el agente cuya CLI usa · su modelo · su dirección · segundos (10–600) |
| `narrator.provider` · `.harness` · `.model` · `.url` · `.timeout` | lo mismo, para el narrador (el modelo rápido de las frases cortas; `claude-haiku-5-5` por defecto con `anthropic`) |
| `curation.enabled` · `curation.interval` · `curation.useModel` · `curation.minGaps` | `on`\|`off`: el loop de conocimiento · minutos entre miradas (5–1440; 30 por defecto) · el modelo también propone (`on`\|`off`) · un vacío debe repetirse estas veces antes de proponerlo (1–100; 2 por defecto) |
| `herdr.launch` · `herdr.subagents` · `herdr.direction` · `herdr.startAgent` | `on`\|`off` · `on`\|`off` · `right`\|`down` · `auto`\|`none`\|el id de un repositorio |
| `activity.record` · `activity.keep` | `on`\|`off`: guardar la bitácora de actividad · cuántos días (7–3650; 90 por defecto) |
| `alerts.sound` · `alerts.notify` · `voice` | `on`\|`off` · `on`\|`off` · `reply` (te contestan con voz cuando les hablaste) \| `always` \| `off` |

`dev-team-office departments`, `agents`, `character`, `architecture` y `settings export|import` cubren el resto. Todos los comandos: [la CLI completa](usage.es.md#la-cli-completa).

## Variables de entorno

Todo lo de arriba se guarda en la base. Estas se leen del entorno, al partir la oficina:

| Variable | Para qué |
|---|---|
| `DEV_TEAM_OFFICE_PORT` · `DEV_TEAM_OFFICE_HOST` | El puerto HTTP y WebSocket (4317) y la interfaz (`127.0.0.1`); también `--port`, `--host`. Cambiar el host a una interfaz de red expone la API sin autenticación: mantén loopback o protégela ([seguridad](../SECURITY.es.md)) |
| `DEV_TEAM_OFFICE_SOCKET` | El socket Unix que usan las integraciones (`~/.dev-team-office/office.sock`) |
| `DEV_TEAM_OFFICE_DB` | El archivo de la base (`~/.dev-team-office/office.db`) |
| `DEV_TEAM_OFFICE_LANG` | El idioma mientras no se guarde uno en ⚙ (`en`, `es`) |
| `DEV_TEAM_OFFICE_WEATHER=off` · `DEV_TEAM_OFFICE_LOCATION` | Sin clima real (ni la búsqueda de ciudades) · la ciudad o `lat,lon` del clima cuando ⚙ no pone una (si no, la ciudad de la zona) |
| `DEV_TEAM_OFFICE_MODEL_KEY` | La clave del modelo de ⚙ › Modelos (o `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) |
| `DEV_TEAM_OFFICE_EMBED_KEY` | La clave de la búsqueda por significado con OpenAI (o `OPENAI_API_KEY`) |
| `DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE` · `DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID` · `_SECRET` | La investigadora de YouTube (un plugin): la app OAuth de tu cuenta de YouTube (el JSON de Google, o su id y su secreto; también `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) |
| `DEV_TEAM_OFFICE_YOUTUBE_KEY` | La investigadora de YouTube: una API key para leer playlists públicas sin iniciar sesión (o `YOUTUBE_API_KEY`) |
| `DEV_TEAM_OFFICE_CLAUDE_BIN` | Qué `claude` lanza la oficina |
| `DEV_TEAM_OFFICE_URL` · `DEV_TEAM_OFFICE_OFFICE` | Para una integración o un comando: la dirección de la oficina, y el departamento al que van sus eventos |
| `DEV_TEAM_OFFICE_AUTOSTART=0` | La extensión de Pi no levanta la oficina al abrir una sesión (sólo `/office`) |
| `DEV_TEAM_OFFICE_SETUP_CLI=0` | `setup` no llama a las CLIs de los agentes (la actualización del plugin de Claude Code) |

El instalador tiene las suyas: [instalación](installation.es.md#2-instalar). La oficina pone algunas a los agentes que lanza (`DEV_TEAM_OFFICE_LAUNCHED`, `DEV_TEAM_OFFICE_SESSION`, `DEV_TEAM_OFFICE_BTW`…, y `PW_TEST_REPORTER` para las [pruebas E2E](e2e.es.md)): no son para que las pongas tú.

## Dónde se guarda todo

**De la zona horaria sale todo lo "local":** la fecha y la hora (el reloj, el almuerzo, el día y la noche), el **país** y la ciudad (de la tabla de zonas IANA, sin conexión: `America/Santiago` → Chile, Santiago, −33.45, −70.67) y, con esas coordenadas, **el clima**. Por defecto, la zona del sistema.

Todo se guarda en una base **SQLite** (también desde la CLI: `dev-team-office config`, `dev-team-office offices`): `~/.dev-team-office/office.db`, o la ruta de `DEV_TEAM_OFFICE_DB`. Usa `node:sqlite`, así que no hay dependencias nativas, y el archivo tiene permisos `0600`. Sus tablas principales:

- `areas`: las áreas de la empresa, con sus indicaciones;
- `offices`: los departamentos (cada uno un piso), con su área, indicaciones y autonomía;
- `agents`: los repositorios registrados (cada uno con su agente, tipo y departamento);
- `relations`: lo que cada repositorio usa de otro, y cómo (tuyas, o encontradas en el código);
- `projects`: las indicaciones de la carpeta de cada departamento;
- `components`: los componentes declarados de cada repositorio;
- `settings`: los ajustes generales (`prefs`: idioma, estilo, zona horaria y ciudad, clima, vista, perfiles de modelos, autonomía, estándares, capacidad, archivo, autocompactación, inteligencia, narrador y herdr) y los personajes de cada departamento;
- `activity`: la bitácora de actividad, una fila por día y por cosa (lo que usaste, quién trabajó con qué, los turnos y cómo terminaron, las llamadas al modelo), para `dev-team-office activity`;
- `prompts`: el historial de lo que les mandaste y cómo terminó;
- `asks`: las preguntas al paso (btw) y sus respuestas;
- `directives`: las órdenes de la sala de mapas y cómo fue cada parte;
- `knowledge` (con `knowledge_chunks`, `knowledge_fts` y `knowledge_gaps`): el archivo, sus fragmentos para la búsqueda y las búsquedas que no encontraron nada;
- `mine`: tus skills privadas y tus herramientas;
- `systems`: los productos de antes (hoy son departamentos y relaciones; queda vacía);
- `loops`: los loops de los departamentos, sus criterios y cómo va cada paso;
- `experts`: los expertos y sus skills;
- `resources`: la infraestructura en el mapa (dónde vive y qué repositorios la usan).

Las bases de versiones anteriores se migran solas (se agrega la oficina principal). `DEV_TEAM_OFFICE_LANG=es` elige el idioma mientras no se haya guardado uno.

Si existía un `~/.dev-team-office/config.json` de versiones anteriores, se importa la primera vez.

**Tu configuración de Claude Code:** con la autocompactación encendida, la oficina deja tu tope también en `~/.claude/settings.json` (`env`: `CLAUDE_CODE_AUTO_COMPACT_WINDOW` o `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, marcadas con `DEV_TEAM_OFFICE_COMPACT`), así las sesiones de Claude Code que abres tú **y sus subagentes** compactan donde dijiste. Sólo esas variables, y nunca una que pusiste tú; `uninstall` las quita.

Todo se valida antes de escribir, se aplica en caliente y un sitio web ajeno no puede cambiar nada.
