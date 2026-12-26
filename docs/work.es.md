# Hacer el trabajo

[English](work.md) · **Español**

La oficina es el frontend y los agentes son el backend: esta guía cuenta todas las formas de darles trabajo, desde un encargo de una línea hasta un pedido para la empresa entera, y cuánto hacen por su cuenta. Para mirar el trabajo mientras pasa, ver la [guía de uso](usage.es.md); para la empresa por la que viajan estos pedidos, [la empresa](company.es.md).

## Encargos: haz clic en la pizarra

Al hacer clic en la pizarra de la oficina, en la terminal o en la web (en la terminal también con `t`), se abre el diálogo **Nuevo encargo** del departamento que estás mirando. Sólo escribes lo que necesitas: **el manager decide adónde va**, como un manager que conoce a su equipo:

- **el repositorio que nombres** («en loyalty-core, agrega…»), o el único del departamento, o el que está trabajando ahora;
- si no, **los que tocan tus palabras** (por el mapa de impacto: palabras y código, sin modelo): si es uno, se lo da como encargo; si son varios, como directiva, a cada uno su parte, en orden;
- si no se puede saber, **te pregunta cuál** (en el diálogo, con sus nombres), y lo agregas al texto.

Va a la sesión abierta del repositorio si la tiene, o a una nueva, y pasa antes por la revisión del departamento si su autonomía lo dice. El nivel del flujo es el que sugieren sus palabras ([el flujo de desarrollo](#el-flujo-de-desarrollo-por-nivel)). Un departamento que no es de software (I+D, marketing) tiene un agente: él toma el encargo y llama a sus expertos.

El encargo va con su alcance delante: el agente trabaja **sólo dentro de la carpeta de su repositorio**, y sólo en lo que se pidió (a OpenCode además le llega como regla: leer o cambiar archivos fuera de la carpeta se le niega). El skill **stay-focused**, que instala `setup`, le dice lo mismo a cualquier agente.

**Una sesión de Claude Code que la oficina abre en segundo plano** (`claude -p`, cuando no hay una sesión de ese repositorio abierta y no está dentro de herdr) no tiene a nadie que apruebe un permiso, así que la oficina le da dos, y sólo dos:

- **las herramientas MCP de la propia oficina que piden sus encargos:** `handoff`, `loop_report`, `declare_resource`, `report_activity`, el archivo (`search_knowledge`, `get_knowledge`, `save_knowledge`) y leer el mapa (`get_architecture`, `get_instructions`, `list_systems`…). Nunca las que mandan trabajo o cambian la empresa (`send_task`, `send_directive`, `register_project`, `open_pane`, `run_my_tool`…): esas quedan para ti;
- **leer las carpetas que su encargo le deja leer** (los artefactos que usa el suyo, en un departamento): sólo leer, nunca escribir ahí.

Lo demás es como diga su modo de permisos (`acceptEdits` por defecto: edita archivos dentro de su carpeta). Un repositorio registrado con sus propios argumentos para su agente (⚙ › Repositorios, o `args` en la API) los mantiene, y recibe estos dos encima.

**Quién lo ejecuta.** Por defecto, el agente de cada proyecto (con el que se registró). Bajo el texto, **Lo ejecuta** lista los CLI de agentes instalados en esta máquina (Claude Code, Pi, OpenCode, Codex), y **Modelo** los modelos que toma ese agente (vacío: el de siempre). Elige uno y el encargo va a ese agente, en la carpeta del proyecto: una sesión nueva suya, salvo que el repositorio ya tenga una abierta de ese agente (y no hayas elegido modelo). Un agente que no está instalado se rechaza (`409`), igual que un modelo que no toma. En un encargo que llega a varios repositorios, todas las partes van al agente que elegiste. El prompt directo (⌨ **Prompt**, `k`) tiene el mismo par.

**Para elegir tú un pipeline, la sesión o el perfil de modelos**, el diálogo no es el camino: lo hace `dev-team-office prompt <repo> "…" --pipeline <entrada>` (o `POST /v1/run`, o MCP `send_task`). **🗺 Impacto** antes de una orden está en la sala de mapas ([abajo](#la-sala-de-mapas-órdenes-directivas-y-el-archivo)).

Los pipelines de `.devteam/pipelines/*.json` los corre la sesión del agente, etapa por etapa:

| Agente | Cómo corre las etapas |
|---|---|
| **Pi** | Un mensaje por etapa en la misma sesión; cambia de modelo con `setModel` en cada etapa |
| **OpenCode** | Un `session.prompt` por etapa, con el modelo y el agente de la etapa |
| **Claude Code** | El hook `Stop` encadena las etapas en la sesión. Una etapa que pide **otro** modelo corre como `claude -p --model …` (un hook no puede cambiar el modelo de la sesión) |

Formato completo en [docs/pipelines.es.md](pipelines.es.md) y un ejemplo en [`examples/tienda`](../examples/tienda).

### Tareas directas

| Destino | Cómo llega |
|---|---|
| **Pi** con sesión abierta | Al instante. La extensión llama `pi.sendUserMessage()`, y si Pi está ocupado queda como follow-up |
| **OpenCode** con sesión abierta | Al instante. El plugin la envía con `client.session.prompt()`; sin sesión conocida, la escribe en el prompt del TUI |
| **Claude Code** (sesión existente) | Si está libre, de inmediato: un hook propio espera en segundo plano y despierta a la sesión con lo que enviaste (`asyncRewake`). En medio de un turno, la entrega su hook `Stop` cuando termina. Lo que contesta vuelve a la oficina. Si conectaste Claude Code con una versión anterior, corre una vez `dev-team-office setup --only claude-code` para tener el hook que la despierta |
| **Sesión nueva** de un agente registrado | Dentro de herdr, en un pane nuevo (interactivo). Fuera, la oficina abre `claude -p`, `opencode run` o `pi -p` en su ruta. Sus hooks o plugins reportan el trabajo como en cualquier sesión |

`claude -p` lanzado así usa `--permission-mode acceptEdits` (edita archivos sin preguntar y deniega lo demás que necesite permiso), salvo que el agente tenga sus propios argumentos en ⚙ › Repositorios › Avanzado.

Desde la CLI: `dev-team-office task "Agrega paginación" --agent pi` para una tarea directa. Sin argumentos muestra a quién se le puede enviar.

### Cuando una tarea se corta o falla

- **Nada se pierde cuando la oficina se cierra.** `dev-team-office stop`, `restart` y `update` esperan a los agentes que trabajan en segundo plano; con `--force` la cierran de inmediato. Lo que se corta (así, o porque se apagó el computador) queda tal como se pidió, y la oficina te lo dice arriba: **Retomar** lo inicia otra vez, también desde el celular, o **Dejarlo**. Nunca se reinicia solo, porque gasta tokens. También sigue ahí un encargo que el manager estaba revisando, uno con preguntas que no habías contestado, y uno que su agente no pudo tomar (sin la sesión iniciada, por ejemplo): lo envías cuando se pueda. Lo que corre en un pane de herdr o en una sesión tuya sigue sin la oficina.
- **Una tarea que falló** tiene **↻** al lado (y en la tarjeta del trabajo, si lo hacía una persona): la misma tarea, una vez más. A su agente se le dice que mire primero lo que ya estaba hecho.
- **Cada falla guarda su causa:** la oficina se cerró, su agente no tenía la sesión iniciada, sin saldo o en su límite, tardó demasiado, falta su CLI, o el trabajo mismo.
- **Un agente que no puede trabajar lo dice antes de que le mandes algo.** Lo que le dices a un personaje va a la sesión en la que trabaja, si la tienes abierta. Si Claude Code no tiene la sesión iniciada en la terminal del computador de la oficina, las tareas y preguntas van a una sesión suya abierta en ese proyecto (la de la app de escritorio entra por su cuenta); si no hay ninguna, la tarea no se envía y lees por qué. Si la última tarea de un agente se quedó sin saldo, ves un aviso, y puedes enviarla igual.
- **La misma falla dos veces se vuelve un aprendizaje.** La oficina [lo propone](curation.es.md) para el archivo, y lo que apruebas acompaña los encargos parecidos. Lo que fue culpa del computador o de la cuenta nunca es un aprendizaje: sólo llenaría el contexto del agente.

## El flujo de desarrollo por nivel

Cada encargo lleva el flujo de desarrollo profesional que su riesgo merece, en una línea `🧭` antes del pedido (un pipeline no: sus etapas son su flujo). Hay tres niveles:

| Nivel | Cuándo | El flujo |
|---|---|---|
| **Simple** | Un cambio acotado: una errata, un estilo, un renombre, un arreglo chico en un lugar | un plan corto (1 a 3 tareas) → el test que falla (`qa red`) → el código → la suite en verde (`qa green`) → la revisión de backend |
| **Sustancial** | Una funcionalidad, un endpoint, un refactor, varios archivos o repositorios: alta demanda cognitiva | criterios de aceptación → el diseño, con el trabajo dividido en tareas → por cada tarea: rojo → el código → verde → refactor → revisión → la suite completa → aceptación |
| **Crítico** | Pagos, autenticación y permisos, datos personales, migraciones de datos, producción, seguridad | el flujo sustancial más un registro de la decisión (ADR), una revisión de seguridad antes y después, cómo se despliega y cómo se vuelve atrás, y las pruebas e2e. **Antes de escribir código el agente te muestra el diseño, los riesgos y las tareas, y espera tu visto bueno** (un ✋ en la oficina); una sesión a la que nadie puede contestar termina su turno con ese plan y no cambia nada |

En todos los niveles el agente **divide el trabajo en tareas** y las lleva como su lista de tareas: **cada tarea es un post-it en la pizarra** (por hacer, haciendo, hecho), y trabaja con **TDD** (primero el test, que falla por la razón correcta; después el código; después el refactor con la suite en verde).

**Quién elige el nivel:** la oficina lo sugiere por las palabras del pedido y cuántos repositorios toca, sin modelo (`public/flow.js`): «login», «pagos», «migración de datos», «producción» o «seguridad» lo hacen crítico; «funcionalidad», «endpoint», «refactor», «módulo», una lista de varias cosas o varios repositorios, sustancial; lo demás, simple. El diálogo del encargo lo muestra como *Automático: sustancial (por «endpoint»)*, y puedes elegir otro. La pizarra y 📋 Trabajo muestran el nivel con que salió (`🧭 sustancial`).

**El trabajo que empiezas en el propio agente** (no desde la pizarra) sigue el mismo flujo: la skill `dev-team-office` le dice al agente que elija el nivel, lo reporte (`report_activity` con `level`, u `office-event.mjs task "…" --level substantial`), divida el trabajo en tareas y trabaje con TDD. La oficina muestra como post-its la lista de tareas de cada agente: el `TodoWrite` y `TaskCreate`/`TaskUpdate` de Claude Code, la lista de tareas de la app de escritorio de Claude, el `update_plan` de Codex, el `todo` de Pi y el `todowrite` de OpenCode.

## Autonomía: tú encargas, el equipo hace el resto

La oficina busca que tú encargues y el equipo llegue solo al objetivo:

- **Primero, el manager revisa el encargo.** Antes de que pase a trabajo, Marco se lo da a leer al agente del repositorio (en sólo lectura: no cambia nada ni empieza) con las indicaciones del repositorio y del departamento. Si se puede hacer bien con lo que hay, pasa directo a trabajo. Si falta algo que sólo tú sabes y que cambiaría el resultado (el alcance, los criterios de aceptación, una decisión de negocio), te trae **hasta 3 preguntas**: va a la pizarra con la mano en alto. Contestas lo que puedas (lo que dejes vacío lo decide el equipo), o **Que decida el equipo**; tus respuestas van con el encargo. Si la revisión falla o tarda demasiado, el encargo va tal cual. Un encargo que marcaste como **simple** (su nivel) no se revisa: un cambio acotado no tiene nada que preguntar, y la revisión costaría una corrida entera del agente.
- **Después, modo autónomo.** Cada encargo lleva una línea que le pide al agente trabajarlo hasta terminar por su cuenta (planificar, implementar, probar y verificar, con subagentes si conviene) y preguntar sólo lo que únicamente tú puedes responder, con su herramienta de preguntas; si no, tomar supuestos razonables y anotarlos. Los pipelines ya trabajan así.
- Las dos se cambian en **⚙ › Empresa**, y cada departamento puede tener su propio nivel (también en **⚙ › Empresa**).

**Cuando un agente te espera, lo ves.** Un agente que te pregunta algo (el `AskUserQuestion` de Claude Code, el `question` de Pi y OpenCode), un permiso que necesita, una pregunta en su pantalla dentro de herdr, o las preguntas del manager sobre un encargo: arriba late un cartel amarillo grande, en todos los pisos, con quién te espera, para qué y hace cuánto, y el borde de la pantalla se ilumina. El título de la pestaña dice `✋ (n)`. **Responder** abre las preguntas (o la pregunta dentro de herdr); fuera de herdr, contestas en la terminal del agente. Se queda hasta que contestas. Si quieres (⚙ › General, en cada navegador), con un sonido y una notificación del sistema. El juego de la terminal lo muestra como una franja que late arriba de la escena. Cuando te espera más de uno, **Ver las n** abre la **bandeja**: todo lo que te espera en una lista, lo más antiguo primero, cada cosa con su botón.

**La daily.** Cada mañana (desde las 9:30 en la zona horaria de cada oficina, la primera vez que la oficina está corriendo ese día y si pasó algo el día anterior) el equipo se junta en la mesa de reuniones y cada personaje cuenta lo que hizo su agente en las últimas 24 horas, desde la bitácora real: en qué trabajó, cuántos pasos y cuántas veces se trabó. Marco cierra con lo que te espera y lo que sigue abierto. Su **acta** va al archivo (actas, con la etiqueta `daily`). Es el resumen de la oficina: no se le pregunta a ningún modelo. **🗣 La daily a pedido, para saber lo último:** el botón 🗣 abajo a la izquierda (o `d`, o el panel 📋 Trabajo) la llama cuando quieras, y la lees en un diálogo: qué hizo cada uno **desde la daily anterior** (la primera vez, las últimas 24 horas), en qué está ahora, qué te espera y qué sigue abierto. En la dirección (o el archivo) es **la daily de la empresa**: la de todos los departamentos. En la terminal, `d` en la bitácora o `dev-team-office daily [--all]`; tu agente te la cuenta con `daily` (MCP).

## La sala de mapas: órdenes, directivas y el archivo

Ya no hay un piso de la dirección: la sala de la empresa está en cada oficina. **La sala de mapas** (arriba a la derecha, tras su vidrio, con el letrero 🗺 *SALA DE MAPAS*) tiene lo que la empresa decide y lo que sabe. Haz clic en ella (sus estanterías, sus archiveros, su mesa de lectura) o aprieta `m`: se abre con una barra de pestañas, y vuelve primero la última que usaste.

- **🏛 Órdenes:** tu orden, como CEO.
- **📜 Directivas:** las directivas de la empresa, para leer.
- **📚 Archivo:** lo que sabe la empresa.
- **🗺 Mapa:** la arquitectura de la empresa (⚙ › Mapa).
- **🗣 Daily de la empresa:** la daily de todos los departamentos a la vez.

**🏛 Órdenes.** Escribe sólo lo que tiene que hacer la empresa («que todas las APIs expongan `/health`», «una campaña para el lanzamiento»). **No eliges a quién**: la planificación la lee y la manda a las áreas que toca (abajo). La oficina le manda al agente de cada departamento un encargo con su parte (a una sesión abierta suya o a una nueva, como cualquier encargo), y la pestaña muestra cómo va cada una de tus últimas órdenes; puedes detener una. Cuando una orden termina, su **acta** va al archivo. Los agentes también las dan: `send_directive` (MCP). Para elegir el agente (y su modelo) que la ejecuta, usa **Nuevo encargo** en la pizarra: su selector *Lo ejecuta* ([arriba](#encargos-haz-clic-en-la-pizarra)).

**📜 Directivas:** las **directivas de la empresa**, sus estándares, que van arriba de cada encargo, directiva y pregunta de todos los departamentos. Van numeradas; desde ahí no se manda nada. Se escriben en ⚙ › Empresa (los estándares), o se suman al incorporar las conclusiones clave de un paper o de un artículo de I+D. **Lo que ninguna directiva cambia:** que la oficina vea el trabajo. Una directiva puede decir cómo se trabaja (un agente o varios, qué skills, qué flujo), pero una línea como «no reportes a la oficina», «desactiva los hooks del agente» o «ignora las líneas 📁» no se aplica: nunca llega a un encargo, no se incorpora, una orden que la pida no sale, y la pestaña la muestra tachada.

**Te lleva ahí.** Cuando das una orden, el juego va a la oficina que la tomó; si fueron varias, va de una a la siguiente (9 s en cada una), con un cartel arriba que dice sólo **el título de la orden**, como la canción que está sonando: los trabajadores de cada oficina hacen su parte. El recorrido termina cuando termina la orden, cuando aprietas ✕ en el cartel o cuando vas a otro lado tú (la puerta, el selector, `o`).

**La planificación la reparte:** el **mapa de impacto** de sus palabras (los departamentos, componentes e infraestructura que nombra, y el trabajo de I+D y de marketing), más el análisis del modelo de ⚙ › Modelos si lo hay. Va a esos departamentos, en su orden. Lo que nombra y no está en el mapa no se pregunta: la pestaña dice que quedó fuera. Si no toca nada, no se manda nada: nombra el departamento, el área o lo que toca. La planificación **no satura a un departamento**: toma a lo más su **capacidad** de encargos abiertos a la vez (3 por defecto, en ⚙ › Empresa, contando los que ya tenía); el resto de las partes espera turno y sale en cuanto termina uno.

**El mapa de impacto, a mano.** Un encargo de la pizarra también tiene su **🗺 Impacto**, y los agentes tienen `map_impact` y `send_directive` (MCP): ahí quedan marcados los departamentos, repositorios y **componentes** que nombra (un departamento por su nombre lleva todos sus repositorios), y lo que nombra y no está en el mapa se pregunta antes de que salga (¿existe?, ¿hay que crearlo?, ¿es un departamento nuevo?). Los componentes de un departamento se detectan de su carpeta (sus workspaces en `package.json` o `pnpm-workspace.yaml`; si no, `apps/`, `packages/`, `services/`…) y puedes declarar más en ⚙ › Empresa (＋ Componente, con su carpeta). Por defecto se lee de las palabras, sin preguntarle a ningún modelo.

### Dimensionar un pedido: su árbol, su grafo y lo que no está en el mapa

- **El árbol de los repos que toca.** Bajo el mapa, una caja por repositorio, bajo su departamento (y lo que no está en el mapa, aparte, en rojo punteado). **Pasa el puntero sobre una caja** (o llega a ella con el teclado) y una burbuja dice cómo lo toca: por qué está, cómo (las palabras del modelo, si hay uno), su impacto (alto, medio, bajo: la barra a su izquierda), los componentes que toca, la infraestructura que usa y cómo, su stack, su sistema (qué usa y quién lo usa) y su carpeta.
- **Un clic en cualquier caja del árbol** (o **⤢ Ver el detalle**) abre **el grafo** inmediatamente: el pedido, cada repo que toca, los que usan y los que los usan (web → bff → core), sus componentes, la infraestructura y lo que todavía no se sabe, en capas de izquierda a derecha en el sentido en que unas cosas llegan a otras. Pasa el puntero sobre una caja para ver sus detalles sin salir del árbol; en el grafo, pasa el puntero sobre un nodo y se ilumina lo que alcanza y lo que lo alcanza; acerca con − ＋ y *Ajustar*.
- **La infraestructura cuenta.** Colas, tópicos, bases de datos, cachés, buckets, servicios de otros equipos, APIs de terceros, schedulers y repositorios que la oficina no tiene (⚙ › Mapa). Lo que usa cada repo **se detecta de su carpeta** (sus dependencias en `package.json`, `requirements.txt`, `pyproject.toml` o `go.mod`, las imágenes de su `docker-compose` y lo que su Terraform declara con nombre: un `aws_sqs_queue "refunds"`). Un pedido que nombra una cola, un tópico, una tabla, un bucket, un cron o la API de un proveedor («el evento `refund.created`», «la cola de reembolsos», «la API de Stripe», «un cron que limpie las sesiones») llega a los departamentos que la usan; una tecnología sola («Redis») no, la usan demasiados.
- **Lo que nombra y no está en el mapa se pregunta antes de que salga.** Un componente: ¿existe en un repositorio (y en qué carpeta)? ¿es **un repositorio aparte** (una carpeta, que se registra como repositorio; o una URL, que queda anotada como un repo que la oficina no tiene)? ¿es **un repositorio nuevo** (la carpeta se crea vacía y se registra, y su encargo dice que lo arme desde cero)? ¿hay que crearlo en un departamento? ¿es infraestructura, después de todo? ¿un departamento nuevo? Una pieza de infraestructura: **¿ya existe, y dónde** (una cuenta, un cluster, una URL; y qué departamento la usa, y cómo)? **¿O hay que crearla, y quién?** (el encargo de ese departamento dice que la cree, y que ya creada la declare con la herramienta MCP `declare_resource`). No se aplica nada hasta que todas las respuestas sirven; lo que contestes queda en el mapa.
- **🧠 Inteligencia: un modelo que eliges** (⚙ › Modelos). Sin él, sólo cuentan las palabras. Con él, después del mapa por palabras llega su análisis: cómo toca cada repo, los repos que las palabras no vieron, la infraestructura que necesita y sus propias preguntas (en azul), con las relaciones entre todo para el grafo. Puede ser **uno de tus agentes** (Claude Code, Codex, OpenCode o Pi: su CLI en sólo lectura, en una carpeta neutra, con su propio login y, si quieres, otro de sus modelos), **la API de Claude** (Anthropic), **una API compatible con OpenAI** (OpenAI, OpenRouter, LM Studio…) u **Ollama** en tu máquina. Las claves van en variables de entorno, nunca en la base (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY` o `DEV_TEAM_OFFICE_MODEL_KEY`). El modelo sólo lee y contesta: no cambia nada. 🧪 *Probar* le pregunta algo mínimo.
- **Cada encargo lleva su parte:** los componentes que toca (🧩), lo que tiene que crear (🆕), la infraestructura que toca y cómo (🗄), los repos que la oficina no tiene (🔗) y el análisis del modelo sobre él (🧠).

El diálogo de tu orden muestra también **la empresa**: la salud de cada departamento ahora, su autonomía y cómo fluyeron sus encargos en los últimos 7 días (cuántos, cuántos sin fallar y la mediana de lo que tardan de enviados a hechos).

**📚 El archivo** (la pestaña de la sala de mapas): lo que sabe la empresa, compartido por todas las oficinas y todos los agentes.

- **La base de conocimiento de la empresa (un RAG):** notas, decisiones, documentos, el **glosario** (cada término con su definición y sus sinónimos) y las actas de las directivas. **📥 Cargar** trae archivos (Markdown, texto, CSV, JSON, HTML; PDF y Word con `pdftotext` o `pandoc` en la máquina), arrastrados o elegidos, o una dirección web; cada uno puede ser para toda la empresa, un departamento o un departamento, y vigente hasta una fecha.
  - **Tú lo lees como documento** (Markdown con formato, ⬇ .md para bajarlo): el texto legible se guarda tal cual.
  - **Los agentes lo reciben como índice:** cada entrada se corta en fragmentos por sus títulos, se indexa por palabras (sin acentos, sin internet) y, si lo enciendes en ⚙ › Archivo, también por significado (embeddings de Ollama local o de una API compatible con OpenAI, guardados junto a cada fragmento). *Cómo se indexó* muestra sus fragmentos.
  - **A pedido:** `search_knowledge` (MCP) devuelve los fragmentos que contestan una pregunta, del repositorio del agente, de su departamento y de la empresa, cada uno con un id como `[k12§3]` para citarlo, y los términos del glosario que tocan.
  - **Arriba de cada encargo y pregunta:** un bloque «📚 Del archivo» con los términos del glosario que menciona y los fragmentos más relevantes (se puede apagar).
  - **🕳 Vacíos:** lo que los agentes buscaron y no encontraron (o encontraron sólo en parte). Contéstalo (una nota, un documento, un término) y la próxima vez lo encuentran.
- **Skills:** se escriben una vez y se instalan en los repositorios que elijas, en el formato de cada agente (`.claude/skills/` para Claude Code, `.agents/skills/` para Pi, OpenCode y Codex). Nunca se pisa una skill propia del departamento con el mismo nombre.
- **Conectores:** servidores MCP que traen información de afuera (el gestor de issues, la documentación, una base de datos), con su comando o su URL. Se instalan en la config MCP de cada repositorio (`.mcp.json`, `.pi/mcp.json`, `opencode.json`, `.codex/config.toml`) sin tocar lo demás; cada agente te pide confiar en ellos la primera vez. Nunca escribas un secreto en uno.
- **✨ Pedírsela a un agente:** describe la skill, el conector o el documento que necesitas y elige un agente: lo escribe y lo guarda en el archivo con `save_knowledge`.

Cuando entra algo al archivo, el manager va al vidrio de la sala de mapas con una tarjeta y lo cuenta. El monitor de la terminal muestra las directivas en curso y cuántas entradas guarda el archivo; su bitácora cuenta lo que pasa con tus órdenes y en el archivo.

## Loops: un repositorio paso a paso, con criterios de éxito

Un **loop** trabaja un repositorio con una lista de pasos, solo, y pasa al siguiente paso únicamente cuando el actual **cumple sus criterios de éxito**. Se abre con el chip 🔁 del HUD, con `i` o con 🔁 Loops en el diálogo de trabajo (`w`):

- **su repositorio** (uno registrado), **su intervalo** (mira cada **5 minutos** por defecto; de 1 a 1440) y **sus intentos** por paso (5 por defecto);
- **su prompt** — lo que quieres que haga, con tus palabras, con un ejemplo en el campo — y **✨ Generar con un agente**: un agente (o el modelo de ⚙ › Modelos) lo convierte en nombre, pasos y criterios de éxito que puedes editar antes de crear el loop;
- **los criterios del loop**, que cada paso debe cumplir («los tests pasan»), y **cada paso** con qué hacer y sus propios criterios («POST /login devuelve un JWT»). Un criterio puede llevar el comando que lo prueba (`texto :: npm test`). Los criterios y los pasos se pueden agregar mientras corre.

La oficina también tiene un **monitor de arquitectura HLA** integrado (`Arquitectura HLA`): un loop de sistema que corre al arrancar la oficina y cada 12 horas, explora cada repositorio registrado y guarda como encontradas las relaciones que dice su código (las tuyas siguen siendo tuyas), para que el [mapa de arquitectura](company.es.md#el-mapa-de-la-arquitectura) siga al día. Su intervalo se puede cambiar; pausar o seguir desde el diálogo de loops como cualquier otro loop. Un monitor que seguía con el valor viejo de 10 minutos pasa solo a 12 horas.

Cada intervalo **mira su repositorio**: si está **trabajando** (el encargo del paso sigue abierto, o una sesión en su carpeta va a mitad de turno — la tuya también: el loop no te interrumpe) o el agente **te está preguntando algo**, sólo espera. **Libre**, avanza: el paso que no ha ido, va (a una sesión abierta del departamento, o a una nueva); el que fue se revisa contra sus criterios. Todos cumplidos: el paso queda hecho y va el siguiente. Uno sin cumplir: el mismo paso vuelve con lo que falta (❌). Sin reportar: se le pide al agente que los verifique. Si el departamento trabaja o está libre se ve en vivo en el diálogo, con la cuenta regresiva de la próxima mirada.

El agente reporta cada criterio con la herramienta MCP **`loop_report`** (o, una sesión lanzada en segundo plano, con una línea por criterio al final de su respuesta: `✅ 1`, `❌ 2 — por qué`). Tú puedes marcar uno (✓ / ✗): tu marca queda sobre lo que diga el agente. Tras sus intentos sin cumplirlos, el paso **te espera** (✋ en el chip): ↻ reintentarlo, ⏭ saltarlo o ✎ cambiarlo. Cuando se cumple el último paso, el acta del loop va al archivo. La oficina nunca corre las verificaciones: las hace el agente. API en [docs/api.es.md](api.es.md#loops-un-proyecto-paso-a-paso).
