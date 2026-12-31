# Guía de uso

[English](usage.md) · **Español**

Esta guía cubre el día a día con la oficina. Si todavía no la instalas, empieza por [installation.es.md](installation.es.md).

## La idea

**El juego es el frontend y el agente es el backend.** Los agentes de código (Pi, Claude Code, OpenCode, Codex) hacen el trabajo y le cuentan a la oficina lo que hacen, con sus hooks, plugins o extensión. La oficina lo dibuja: cada personaje del equipo es un tipo de trabajo (el manager, que orquesta, y backend, frontend y QA, que llegan cuando hay trabajo suyo), y sale cuando se hace ese trabajo, sea que un agente haga toda la tarea con su contexto o que un subagente tome una parte. También les manda tareas y pipelines. Nunca ejecuta trabajo por su cuenta.

## Las tres formas de mirar

| Dónde | Qué ves | Cómo |
|---|---|---|
| **El monitor** (terminal, dentro de herdr) | Cuántos agentes, subagentes, panes y tareas hay; cada agente con su tarea y en qué está, sus subagentes debajo, quién del equipo trabaja y la bitácora | `dev-team-office` dentro de herdr, o `dev-team-office monitor` en cualquier terminal |
| **El juego en el navegador** | La oficina en pixel art, a pantalla completa, con la **vista frontal** (la de siempre) o la **cenital isométrica** | `http://127.0.0.1:4317` (`o` desde el monitor o la bitácora) |
| **El juego en la terminal** | La misma oficina, en medios bloques de colores | `g` desde el monitor o la bitácora; fuera de herdr, también `dev-team-office game` |

Fuera de herdr, `dev-team-office` muestra la **bitácora**: una línea por cada cosa que pasa. `g` abre el juego ahí mismo y `o` lo abre en el navegador.

**Requisitos de la terminal:** al menos 60×18 (se ve bien desde 120×36). Con *truecolor* se ve mejor: iTerm2, Ghostty, WezTerm, Kitty, la terminal de VS Code y la de Claude lo tienen. En las demás se usan 256 colores; se fuerza con `--color truecolor|256`.

### El monitor

```
▣ DEV TEAM OFFICE 0.6.0  🏢 Oficina principal  http://127.0.0.1:4317  herdr w1:p1  12:04:31
  ● 2 agente(s) activo(s)   🤖 1 subagente(s) corriendo   👥 3 del equipo trabajando   🪟 3 pane(s)   📨 1 tarea(s) en curso
─ AGENTES ───────────────────────────────────────────────────────────────
 ● Pi · tienda          en curso    Agrega discount() al carrito     ▸ Andrés: $ npm test      12s
   └ 🧪 Andrés     ex-qa          🔴 RED: tests de discount         ▸ $ npm test              8s
 ✋ Claude · api        esperándote Arregla el login                 ▸ Marco: necesita tu permiso
  EQUIPO  Andrés en rojo · Diego trabajando · Marco esperando
─ BITÁCORA ──────────────────────────────────────────────────────────────
  12:04:22  Andrés     🤖 RED: tests de discount
  12:04:25  Andrés     ✖ Falló: $ npm test · …
  o navegador · g juego · ←→ oficina · q cerrar la oficina
```

Teclas: `o` abre el juego en el navegador, `g` lo abre en la terminal (`q` vuelve al monitor), `←`/`→` cambian de oficina y `q` sale. Si el monitor levantó la oficina, `q` también la cierra.

Cuando un agente deja un servicio corriendo en segundo plano (un servidor de desarrollo, un watcher…), una sección **SERVICIOS** los lista, numerados: `1`–`9` abren el log de ese servicio en un pane de herdr debajo del de su agente (`tail -F`), y `l` el más nuevo que esté corriendo.

Cuando un agente te pregunta algo, una sección **TE ESPERAN** lo muestra arriba: `r` lista sus opciones, `1`–`9` responden, `x` cancela la pregunta y `esc` vuelve (ver [Cuando un agente te pregunta algo](#cuando-un-agente-te-pregunta-algo)).

«Del equipo trabajando» cuenta trabajo de verdad: los anuncios (una tarea repartida, un pane que se
abre o se cierra) no lo mueven.

### Las vistas del juego (navegador)

- **Frontal:** la de siempre y la vista por defecto. La pared de vidrio y la ciudad quedan al fondo y el piso hacia ti.
- **Cenital (isométrica):** la misma oficina vista desde arriba y en diagonal:
  - el piso en rombo, la pared del ventanal y una pared lateral;
  - los muebles como volúmenes;
  - las personas de pie, cada una delante o detrás de lo que corresponda;
  - la oficina es el último piso de una torre de vidrio, en tonos apagados para que la oficina destaque (de noche, con algunas ventanas encendidas), y detrás de la torre está el mismo paisaje que se ve por las ventanas: cielo, sol o luna, clima y ciudad.

Para cambiar de vista: el botón ◇ (arriba a la derecha), la tecla `v` o **⚙ › General › Vista**. La elección queda en los ajustes y todas las ventanas la siguen. El juego en la terminal usa siempre la frontal.

En las dos vistas (y en el juego de la terminal):

- **Las burbujas dicen qué hace cada uno en palabras** («Corriendo los tests», «Leyendo cart.js»), nunca el comando. El visor `follow` de un subagente muestra además el comando, atenuado, debajo de las palabras.
- **Cada subagente es alguien nuevo:** un extra translúcido de su rol (otro nombre, la misma camisa) que entra por la puerta de vidrio de la oficina, recibe un escritorio propio en la fila de adelante o en el ala de la oficina (aparece con él y se va con él; cuando están todos ocupados, en la mesa de reuniones), hace el trabajo del subagente y se va al terminar. La placa de su escritorio dice quién es y para qué proyecto vino.
- **Los especialistas de visita, Rafa (DevOps/SRE) e Inés (seguridad),** tampoco tienen escritorio: cuando el trabajo del agente es suyo (un despliegue, un contenedor, un workflow de CI; una auditoría, un escáner, una llave) entran igual por la puerta de la oficina, sólidos y siempre la misma persona, y se van al terminar el turno.
- **La pizarra con tickets** se expande al hacerle clic: las tareas como post-its en tres columnas. En la terminal, `t` o Enter ahí abre un encargo nuevo.
- **La barra de contexto** (navegador, pequeña, junto al clima): cuánto contexto le queda al agente de la sesión enfocada, o al último que lo informa, con los tokens usados y una muesca donde se compacta solo (⚙ › Modelos, 400k por defecto: la oficina le pide al agente que compacte cuando termina su turno).
- **Un badge sobre cada personaje** dice lo que hace su agente, lo más chico posible (`✏️ cart.js`, `🧪 tests`, `💾 commit`); se va cuando termina el turno.
- **Los botones (el dock):** cuatro, abajo al centro, cada uno con su nombre: **Novedades** (lo que va pasando, contado como una historia), **Contactos** (toda la gente, para escribirle), **Ideas** ([tareas recomendadas](#no-sabes-qué-pedir)) y **Más**, con todo lo demás que sabe hacer la oficina, cada cosa con una línea que dice para qué sirve; lo que sólo necesita quien programa va al final, en *Para quien programa*. **Pedir algo** flota justo encima. El selector de oficina y los ajustes (⚙) están arriba a la izquierda, y al lado aparece un chip sólo cuando hay algo detrás: los programas que quedaron corriendo, las rutinas, una pregunta para ti, una propuesta.
- **Los modelos en uso** (abajo a la izquierda, con la tipografía pixel del juego): sólo mientras hay trabajo en marcha: el modelo de cada sesión a mitad de turno según lo informa su agente, y el de los encargos y etapas de pipeline en curso. Se va solo cuando termina todo (sin sesiones viejas ni el perfil activo dejándolo pegado en pantalla).
- **El estado de cada personaje es el real de su agente:** mientras su turno está abierto (un comando largo, un pensar largo) dice *trabajando*, nunca *libre*; un comando que falla no es *bloqueado* (eso es esperarte a ti, errores que el agente reporta y una fase bloqueada).
- **En el celular, cada diálogo es una pantalla, como en una app:** una lista abre encima lo que eliges, y ← (o Esc) vuelve; la pizarra tiene una pestaña por columna, y los contactos abren cada conversación encima de la lista.
- **Contactos (💬, `w`):** toda la gente de la empresa, como los chats de un teléfono: el equipo, quien subió ahora (recién llegados, especialistas, el personaje de un segundo agente), las personas de los departamentos, los personajes que trabajan para ti y los expertos. Primero va quien espera tu respuesta y después con quien hablaste último. Elige a alguien y escríbele: se pone a trabajar, te cuenta cómo va, te pregunta lo que necesita con sus respuestas listas para apretar, y entrega ahí mismo. Arriba de la conversación dice en qué está, **el agente que lo hace y cuánto contexto le queda** (el mismo medidor sale al pasar el puntero sobre él en la oficina), y un botón abre su ficha. En el computador la lista empieza con **Crear un personaje** ([más](characters.es.md)).
- **Un prompt directo a un agente (⌨, o `k`):** lo que escribes va tal cual al agente que elijas (cualquiera instalado aquí; recuerda el último), en la carpeta de un proyecto registrado o **en la carpeta de la oficina** (*🏢 La oficina — mejorar el juego*, la primera opción: trabaja en el código de este juego, así que puedes pedir mejoras directo desde la oficina). Las carpetas propias de las personas de plugins (donde viven sus agentes) no se listan como destinos, y la carpeta de la oficina no se repite. **La oficina decide si continúa un contexto:** la sesión de ese agente abierta ahí (la toma su extensión), o su última sesión ahí si se movió en las últimas 12 horas y no está a mitad de turno (Claude Code, OpenCode y Pi la retoman por su id); si no, una sesión nueva. El diálogo dice cuál antes de enviar, y **Empezar una sesión nueva** se lo salta. La oficina sólo conoce las sesiones que vio desde que se inició. Abierto desde el dock no trae listado de artículos; un plugin puede pasarle un input (el artículo de la investigadora de YouTube, **Utilizar como input para prompt**): se muestra adjunto (no se puede quitar) y su título largo se recorta en una línea, y su texto (o, si no cabe entero, el id de su entrada del archivo) va con tu prompt. **La oficina lee si preguntas algo o pides trabajo**, con un input adjunto o directo desde el dock: primero por las palabras, sin modelo (una pregunta: un signo de interrogación, una interrogación, «explícame…», «resume…», «dame una tabla…»), y si las palabras son ambiguas consulta al modelo de inteligencia de ⚙ › Modelos (mejor uno liviano como Haiku, DeepSeek flash o Luna; `POST /v1/triage`), que sólo clasifica (`ask` o `do`, con su confianza) y nunca ejecuta nada; si el modelo está apagado, falla o duda, se queda el criterio de las palabras. Una pregunta va a ese agente y modelo, en sólo lectura y sin contarse como trabajo, y **su respuesta se ve en el juego, en un modal con hilo** (con el artículo adjunto si lo hay). Ahí puedes seguir preguntando: cada input nuevo va con el input cuando lo hay y lo que ya se preguntó y respondió, y el hilo guarda la conversación hasta que lo cierres. Ante la duda, un prompt con un input adjunto es una pregunta, y uno directo desde el dock es trabajo y va al agente de inmediato. El cuadro es multilínea: **Enter** hace una línea nueva y **⌘+Enter / Ctrl+Enter** envía. Un pedido de hacer algo (crear, arreglar, publicar, añadir al archivo…) cierra el hilo y va a trabajo como un encargo de inmediato: el diálogo se cierra y la oficina toma el requerimiento (el manager y el equipo lo recogen). **Cada prompt que envías queda guardado en el archivo como una entrada `prompt`** (con su agente, modelo, el id de sesión que lo tomó si lo hay, y su resultado: la respuesta o lo que dejó la tarea terminada); un resultado nuevo actualiza la misma entrada. En el archivo, **⌨ Usar como input para prompt** adjunta cualquier entrada guardada (un resumen, el resultado de un prompt, una nota o un documento) a otro prompt y a otra sesión.
- **La tarjeta de estado (⏱):** cada 5 minutos aparece 30 segundos, con una cuenta regresiva, y lista en qué trabaja cada agente conectado a la oficina (y los que te esperan). Un clic en ✕ la cierra antes.
- **El cielo tiene vida:** pájaros en V de día, un avión de vez en cuando (su estela; de noche, sus luces), un globo aerostático en días calmos, murciélagos al atardecer, estrellas fugaces y un satélite en noches despejadas. Con lluvia no vuela nada.

### Alrededor de la oficina (navegador)

La misma oficina se puede ver en el navegador en `http://127.0.0.1:4317`, **a pantalla completa**: todo va dentro del juego.

- **⚙** (arriba a la izquierda, o `c`): ajustes. **⛶** (o `f`): pantalla completa del navegador. **🏢** (arriba a la izquierda, o `o`): qué oficina ver, si la empresa tiene más de una.
- **Novedades** (en el dock, o `a`): la **actividad**, una bitácora que se lee sobre la oficina, contada como una historia: lo que hacen los agentes en palabras simples, una línea por persona y tramo de trabajo que crece a medida que avanza («Diego lee 3 archivos, busca en el código y corre las pruebas»), nunca un comando ni el nombre de una herramienta (el detalle está al pasar el puntero; todo, en la terminal) y, con *vida de la oficina* marcada (queda guardado), las conversaciones, los sueños, el almuerzo y los incendios. Cerrada, un contador avisa lo nuevo.
- **En curso** (en *Más*, o `p`): el **trabajo**: la sesión que sigues, su tarea, su avance y su flujo por roles, los pipelines y encargos enviados (con ✕ para cancelarlos), las demos y un encargo nuevo.
- **Clic en un personaje, o en un recién llegado (un subagente):** se abre **su ficha** a la derecha: quién es y qué está haciendo, *Lo último que hizo* (contado como en la actividad) y **lo que puedes hacer con esa persona**, un clic cada cosa: las preguntas que tienen sentido para ella (al manager, cómo va el equipo, qué está bloqueado y cómo está armado el proyecto; a quien trabaja, qué está haciendo y cuánto le falta), la pizarra, la daily o la arquitectura. Abajo, donde escribes cualquier otra cosa (Enter envía, Shift+Enter es una línea nueva); la conversación aparece apenas hay una. Qué está haciendo, cuánto le falta, cómo va el equipo y si hay algo bloqueado los contesta la oficina misma, con lo que ya sabe (el título del requerimiento en el que trabaja, lo que hace ahora, la actividad, el plan de la sesión, quién te espera): no corre ningún agente ni gasta tokens. Cualquier otra pregunta la contesta su agente —la de un recién llegado, la sesión de su propio subagente— y también la dice en la oficina (ver [btw](#btw-una-pregunta-al-margen)). Quien no está trabajando no tiene nada que contarte: su ficha sólo muestra lo último que hizo. 👋 lo saluda.
- **Clic en la pizarra** (o `t`): nuevo encargo. `esc` cierra la ficha o la actividad.
- **Servicios en segundo plano:** cuando un agente deja un servicio corriendo (un servidor de desarrollo con el `run_in_background` de Claude Code, `npm run dev > dev.log 2>&1 &`…), se enciende en cian una unidad del rack de servidores y aparece el chip **▶** en el HUD. **Clic en el rack** o en el chip (o `l`): la lista de servicios y una terminal con lo que imprime el elegido, en vivo. Dentro de herdr, **⧉ Abrir en herdr** sigue su log en un pane propio (`tail -F`). La oficina sólo los mira: los levanta y los detiene el agente.

## La primera vez

La primera vez que abres la oficina en un navegador, el manager te la muestra en un minuto: quién está, cómo ver en qué anda cada uno, cómo darle algo que hacer, dónde están las novedades y qué botón sirve para pedir lo demás. Se aprende haciéndolo, con una **tarea de práctica** que no gasta ni cambia nada. **Saltar** lo cierra cuando quieras, y vuelve desde **Más › Recorrido**.

Si hay agentes en este computador que no le cuentan a la oficina lo que hacen, una línea arriba lo dice, y **Ver cómo** te da la línea que hay que pegar en la terminal para conectarlos.

## ¿No sabes qué pedir?

**Ideas** (💡, en el dock) recomienda tareas para quien está libre, cada una con por qué vale la pena, y las mismas están en la ficha de quien no tiene nada que hacer. **Asignar** la empieza de inmediato; **No me interesa** la saca de la lista. Nada parte hasta que la asignas. Salen de:

- el trabajo que se cortó a medias (por un reinicio, por ejemplo) y puede seguir donde iba;
- una revisión de las carpetas de tus proyectos: claves que podrían publicarse, que no haya pruebas automáticas, páginas que no están preparadas para el celular, imágenes sin descripción, que no haya una guía, pendientes anotados;
- lo que siempre conviene hacer: probarlo como lo haría un cliente, buscar textos confusos, explicarte el proyecto en palabras simples… Éstas sólo miran y te cuentan;
- las personas de los plugins.

Armar la lista no usa un modelo ni gasta nada. **Buscar más ideas** sí: un agente lee tus proyectos y propone otras, así que antes te pregunta.

## Pedirle algo al equipo

| Desde | Cómo |
|---|---|
| El juego | Clic en la pizarra (con tickets primero los expande como post-its: ahí, **✚ Nuevo encargo**), o `t`. Escribes sólo lo que necesitas, para el departamento que estás mirando: el manager decide adónde va (el repositorio que nombres, los que tocan tus palabras, o te pregunta cuál) |
| La terminal | `dev-team-office task "Agrega paginación" --agent pi`, o `dev-team-office prompt <id> "…" --pipeline <entrada>` |
| Tu agente | Directo en su sesión: la oficina lo ve igual |
| Otro agente (MCP) | La herramienta `send_task` |
| La sala de mapas | **Tu orden**, como CEO: haz clic en la sala de mapas (arriba a la derecha) o aprieta `m`, pestaña 🏛 Órdenes, y escribe sólo lo que tiene que hacer la empresa; la planificación ve qué áreas toca y la reparte (`send_directive` por MCP). La pestaña 📜 Directivas muestra las directivas de la empresa (sus estándares), para leerlas. Ver [La sala de mapas](work.es.md#la-sala-de-mapas-órdenes-directivas-y-el-archivo) |
| La PO de un producto | Cada producto (una carpeta y su agente) tiene su propia product owner en su escritorio, en Desarrollo: haz clic en ella y pregúntale (te responde, sin crear una tarea) o encárgale algo (va directo al agente de ese producto, sin la revisión del manager). Martina, la head of product, las lista y agrega nuevas ([Plugins](plugins.es.md#las-product-owners)) |

Cada encargo va con su alcance delante (una línea que empieza con 📁): el agente trabaja sólo dentro de la carpeta de su proyecto y sólo en lo que se pidió. Esa línea no es parte del pedido: el título de la pizarra es sólo lo que escribiste. A OpenCode además le llega como regla de verdad (los archivos fuera de la carpeta se le niegan).

**Perfiles de modelos** (⚙ › Modelos): un perfil dice qué modelo usa cada rol. Vienen listos el de Anthropic (Sonnet; Opus para el arquitecto, Haiku para QA) y el de OpenCode (sus modelos gratuitos), y **✚ Nuevo perfil** agrega los tuyos. Por defecto cada agente usa su modelo; el perfil elegido en el encargo (o el por defecto de ⚙ › Modelos) se usa al abrir una **sesión nueva** (el agente arranca con el modelo del perfil) y en las etapas de un pipeline que no fijan modelo (cada una, el de su rol). Una sesión abierta sigue con su modelo.

La tarea llega así:

- **A una sesión abierta:** Pi y OpenCode la reciben al instante. Claude Code la recibe de inmediato si está libre, o al terminar su turno.
- **Sin sesión abierta:**
  - Dentro de herdr, el agente se abre en un pane nuevo con el prompt.
  - Fuera de herdr, corre en segundo plano.

En un pane, la oficina **confirma que el agente arrancó su turno** (se lo pregunta a herdr). Si no
arranca, espera a que el agente quede libre y lo reintenta una sola vez. Si el pane recién abierto ya
está ocupado (`agent_pane_busy`, lo estás usando vos), la oficina lo deja como está —no lo cierra,
deja de seguirlo— y abre otro, pocas veces: tres intentos en total. Solo cuando eso también falla la
tarea queda **fallida** con el motivo —`el agente no arrancó su turno en el pane w3:p9 (herdr:
agent_prompt_stalled | agent_pane_busy)`— en vez de quedar «en curso» para siempre.

## herdr: un pane por agente y por subagente

Dentro de herdr:

- tu agente se abre en un pane al lado del monitor (⚙ › Terminal › «Agente al abrir»);
- cada **subagente** que lanza se abre en **su propio pane**, debajo del agente. Ahí ves:
  - quién es (su personaje) y su tarea;
  - cada herramienta que usa y la salida de sus comandos;
  - la fase (🔴 RED / 🟢 GREEN) y, al final, su informe.

  Los que corren a la vez quedan uno al lado del otro. Cada pane se cierra solo unos segundos después de que su subagente termina.
- el agente puede abrir más panes para sus actividades: `dev-team-office pane --role qa -- npm test -- --watch`.

El subagente lo sigue corriendo su harness; el pane sólo lo **muestra**, con `dev-team-office follow`. Se apaga en ⚙ › Terminal › «Cada subagente en su pane», o con `dev-team-office config herdr.subagents off`.

## Cuando un agente te pregunta algo

Un agente puede detenerse a preguntarte: un permiso («Allow?»), elegir entre opciones, una pregunta. Respondes desde la oficina: a **Claude Code**, corra donde corra (cualquier terminal o la app de escritorio); a los demás, dentro de herdr:

- **En el juego (navegador):** el chip **✋** arriba a la izquierda («Pi te pregunta») abre la pregunta, con un botón por opción. También `r`, o un clic en el manager mientras espera con la mano levantada. `1`–`9` eligen, y «Cancelar la pregunta» aprieta Esc.
- **En el monitor:** la sección **TE ESPERAN**. `r` lista las opciones, `1`–`9` responden, `x` cancela y `esc` vuelve.

Tu respuesta se aprieta en el pane del agente, como si estuvieras ahí: las flechas hasta la opción, y Enter. Si la pregunta cambió o ya se respondió en el pane, no se aprieta nada y la oficina muestra lo que dice la pantalla ahora. La oficina lee las preguntas de la pantalla (los permisos de Claude Code, las preguntas de Pi y de OpenCode, el «Allow?» de una extensión), así que sirve con cualquier agente. Fuera de herdr no puede ver las pantallas de los demás agentes: respondes en su terminal.

**Claude Code no necesita herdr.** Cuando pide un permiso, te hace una pregunta o termina un plan, su diálogo sale en el computador y también en la oficina, y vale lo que contestes primero. Ves exactamente lo que va a correr o a cambiar; puedes decir que sí esta vez, que sí por esta sesión (nunca escribe una regla para siempre) o que no. La oficina nunca decide por ti: si no contestas, el diálogo sigue donde estaba. Una tarea que la oficina corre en segundo plano te espera horas (11 y media), para que contestes desde el celular cuando lo veas; sin respuesta, sigue sin ese permiso. Lo trae el hook `PermissionRequest`: corre una vez `dev-team-office setup --only claude-code`. Escribir una respuesta propia se hace en el computador.

**Una tarea en segundo plano que termina con una pregunta** («¿La publico?») también te llama: **Responder** muestra lo que dijo y dónde escribir, y su agente sigue desde ahí. Claude Code continúa esa misma sesión; los demás empiezan una que sabe lo que habías pedido y lo que contestaron. **No hace falta** la deja. Contestar no le da al agente ningún permiso que no tuviera.

Lo que la oficina no puede responder por ti (un login que pide el agente, una pregunta fuera de herdr) sale en el cartel con **Ver qué necesita**: abre la ficha de quien te lo trae (el manager, con la mano levantada), que dice qué espera el agente, en qué proyecto, y que lo respondes en su terminal; en lugar de sus sugerencias de siempre (cómo va el equipo, una daily), que no tienen nada que ver. Cuando respondes, se va sola.

## Sumar proyectos y equipos

- **`join`** suma un proyecto en un solo paso: levanta la oficina, registra la raíz del repo con su agente y te dice qué personaje hace cada subagente. Está como prompt MCP (`/mcp__dev-team-office__join`), como herramienta MCP (`join_office`), en Pi (`/office`) y en la terminal (`dev-team-office join`).
  - Le da al agente el equipo de la oficina **como skills** (`team-plan`, `team-backend`, `team-frontend`, `team-qa`, `team-devops`, `team-security`) para los roles que no cubren sus propios subagentes, en la carpeta que lee su agente: `.claude/skills`, `.opencode/skills`, `.pi/skills` o `.agents/skills`. El agente hace toda la tarea con su contexto y cada personaje sale cuando se hace su tipo de trabajo; sin subagentes por rol. Detalle en [installation.es.md](installation.es.md#si-tu-agente-no-trae-equipo-el-equipo-como-skills).
  - `--team <pack>` elige otro pack y `--no-team` no deja ninguno.
- **⚙ › Repositorios** (o `dev-team-office agents add <ruta> --agent <cli>`) es el mantenedor: ruta completa, CLI y oficina.
- **Una oficina, varios proyectos:** registra un agente por carpeta de proyecto (`api-pagos` con Claude Code, `bff-web` con Pi…). El encargo los agrupa por proyecto, cada uno trabaja sólo dentro de su carpeta, la lista de sesiones dice de qué proyecto es cada una y, cuando hay más de uno activo, cada línea de la bitácora lleva su proyecto.
- **Oficinas:** una empresa puede tener varias (equipos o dominios), cada una con su zona horaria, su ciudad (su clima) y sus personajes. Se crean en ⚙ › Empresa o con `dev-team-office offices add "Pagos" --timezone Europe/Madrid`.
- **Team packs:** `dev-team-office team skills --agent <pi|claude|opencode|codex> --project .` deja las skills del equipo (lo que hace `join`); `team remove` quita los subagentes por rol que la oficina dejó antes; `team install example` instala el equipo como subagentes, uno por rol, si los quieres.

## Conversar con alguien

En Contactos es un chat; en la oficina estás frente a una persona, como en un juego de rol. Es la misma conversación: lo que pides en un lado sigue en el otro.

- **En Contactos, lo último va al final,** y el chat se abre ahí. Sube para ver lo más antiguo: va llegando a medida que subes, y lo que llegue mientras tanto no te mueve. Lo que le preguntaste al equipo sigue ahí al recargar la página.
- **Lo que te entregan, lo puedes juzgar.** En Contactos, 👍 y 👎 debajo; en persona respondes «Me gustó, gracias» o «No era lo que quería…». Si dices qué falló, lo hace de nuevo, y en los dos casos se le recuerda la próxima vez.
- **Cómo seguir** viene en botones: lo que te propone para eso mismo («Hazlo más corto»), o lo que suele servir. Siempre puedes escribir otra cosa.
- **Frente a alguien, todo pasa ahí:** la respuesta entera, lo que han hablado antes, y lo que un agente tuyo necesita de ti (te lo dice el manager). Nada de la charla abre el teléfono, un diálogo ni Contactos.

### Hablar en voz alta

Aprieta 🎤 junto a la caja, habla, y lo que dijiste sale cuando te callas. Si tocas la caja mientras hablas, tus palabras se quedan ahí para que las cambies. Te contestan con voz cuando les hablaste; en ⚙ › General eliges eso, siempre o nunca. 🔊 bajo un mensaje lo dice una vez.

Es gratis: usa las voces de tu aparato y el oído de tu navegador. **Lo que dices se escribe en tu aparato cuando el navegador puede.** Si necesita su propio servicio en internet (en Chrome, el de Google), el juego te lo dice y pregunta antes. Un navegador que no puede oír no muestra el 🎤.

## Con quién hablar

Cada uno en la oficina está para algo, y su ficha lo dice (la del manager, o `?`, tiene la guía completa):

| Quieres… | Ve con | Cómo |
|---|---|---|
| Saber cómo va el equipo, qué está bloqueado o algo del proyecto: cómo está hecho, qué repositorios toca un cambio, dónde está cada cosa | **el manager** | una pregunta en su ficha (con `?`); contesta desde los repositorios |
| Que algo **se haga ya** | **el manager** | una orden en su ficha (sin `?`): va a trabajo de inmediato, al repositorio que nombres |
| Que alguien **mire algo y te avise** | **un personaje que creas tú** | 💬 Contactos › Crear un personaje: di lo que necesitas ([más](characters.es.md)) |
| Un **trabajo completo**, con su análisis, desarrollo y pruebas | **la pizarra** | un encargo (`t`, o clic en la pizarra) |

A los demás (frontend, backend, QA, los de visita y los recién llegados) se les pregunta **por lo que están haciendo**. Mientras no trabajan en nada no hay nada que preguntarles: su ficha sólo muestra lo último que hizo, y una pregunta a ellos (desde la bitácora o la API) recibe con quién ir, sin correr ningún agente.

## btw: una pregunta al margen

Desde el juego puedes preguntarle algo al **agente de turno** de la oficina que miras, sobre el dominio, el equipo o lo que están haciendo, sin interrumpir su trabajo: haz clic en un personaje y escribe tu pregunta en su ficha (en la del manager, le hablas a todo el equipo), o pulsa `b` en el juego de la terminal. También `dev-team-office btw "¿quién está con los tests?"`.

**Háblale directo a un personaje:** haz clic en él y escríbele en su ficha, como en un chat. Una pregunta (que termine en `?` o empiece con `¿`) va al agente del **proyecto y la tarea en que trabaja ese personaje**, y te contesta sobre eso (quien no está trabajando en nada te dice [con quién hablar](#con-quién-hablar)), en su burbuja y en su ficha, que guarda la conversación; lo demás es **una orden**: un agente se pone a trabajar de inmediato, aunque ese personaje esté libre. Va al repositorio que nombras o al único del departamento; si hay varios, eliges uno ahí mismo. Con una sesión elegida en 📋 Trabajo, contesta esa. En el juego de la terminal: elígelo (`tab`) y `m` o `b`.

Es el `/btw` de Claude Code llevado a cada harness: contesta la sesión que trabajó más recientemente en esa oficina (o la del personaje al que le preguntaste), **bifurcada y sin guardarse** (`claude --resume … --fork-session`, `opencode run --session … --fork`), en sólo lectura; si no se puede bifurcar (Pi, Codex) o no hay sesión, contesta con el proyecto, la tarea, el plan y los últimos pasos de esa sesión (o el agente registrado de la oficina, con un resumen de lo que está pasando). Quien tiene el turno se queda pensando y contesta en voz alta; la respuesta completa aparece en su ficha (o, si no está abierta, en una tarjeta arriba), en la actividad, y queda guardada.

## La CLI, completa

| Comando | Para qué |
|---|---|
| `dev-team-office` | Levanta la oficina. Dentro de herdr abre el monitor (`--no-monitor`: la bitácora); fuera, la bitácora |
| `dev-team-office monitor` | El monitor de actividad (de la oficina que corre, o levanta una) |
| `dev-team-office game` | Fuera de herdr entra directo al juego en la terminal; dentro de herdr abre el monitor (el juego, con `g`) |
| `dev-team-office serve` | Sólo la API y la bitácora, sin teclas (en segundo plano) |
| `dev-team-office start` · `stop` · `restart` | Inicia la oficina en segundo plano (su bitácora en `~/.dev-team-office/office.log`), detiene la que esté corriendo (en segundo plano o en una terminal) o la reinicia con el código instalado. Con trabajo en curso, `stop` y `restart` lo esperan; `--force` no |
| `dev-team-office watch` | Otra terminal mirando el juego de la misma oficina |
| `dev-team-office status` | ¿Corre? Versión, puerto y socket |
| `dev-team-office join [ruta] [--agent <cli>] [--office <oficina>] [--team <pack>\|--no-team] [--open]` | Suma un proyecto al juego y le completa el equipo con el de la oficina (ver arriba) |
| `dev-team-office agents` · `agents add` · `agents set` · `agents rm` | Los repositorios: cada uno con su agente, su departamento y sus indicaciones |
| `dev-team-office offices` · `offices add` · `offices set` · `offices rm` | Los departamentos (también `departments`); `--kind research \| marketing` le da lo suyo ([I+D y marketing](company.es.md#departamentos-que-no-son-de-software-id-y-marketing)) |
| `dev-team-office plugins [list \| on <id> \| off <id> \| departments <id> <departamento>…\|auto \| purge <id> \| tools \| run <herramienta> clave=valor…]` | Los plugins de personas: encendidos o apagados, los departamentos donde trabaja cada uno, sus datos y sus herramientas MCP (la de la investigadora de YouTube, `youtube_videos`: `plugins run youtube_videos playlist=<URL>`) ([más](plugins.es.md)) |
| `dev-team-office engines [list \| on <id> \| off \| install <carpeta\|id> \| uninstall <id> \| new <id> \| check]` | Los motores gráficos que dibujan la oficina; `themes`, lo mismo para cómo se ve su gente ([Motores y temas](engines.es.md)) |
| `dev-team-office marketplace [list \| add <usuario/repo\|URL\|carpeta> \| update [fuente] \| remove <fuente>]` | Tus fuentes de motores y temas: repositorios (también privados) o carpetas ([Tus fuentes](engines.es.md#tus-fuentes-un-marketplace-privado)) |
| `dev-team-office archive import <archivo o URL>` · `archive article <URL de la playlist> ["<indicaciones>"]` | Un documento al archivo (una URL de YouTube, con la investigadora de YouTube encendida: sus transcripciones) · le pide a I+D un artículo con las transcripciones de una playlist |
| `dev-team-office activity [--days 30] [--json]` | La bitácora de actividad: el trabajo por departamento, rol, herramienta y experto, dónde falla, lo que usaste y lo que nunca tocaste (⚙ › General › Actividad) |
| `dev-team-office architecture [--json]` | La arquitectura de la empresa como esquema (también `map`): departamentos, repositorios, proyectos, infraestructura y la revisión. La misma que leen los agentes con `get_architecture` |
| `dev-team-office task` · `tasks` · `prompt` | Mandar trabajo y ver cómo va |
| `dev-team-office pane … -- <comando>` | Dentro de herdr: una actividad en otro pane |
| `dev-team-office follow --session <s> --sub <id>` | Lo que hace un subagente, en vivo (la oficina lo abre sola en su pane) |
| `dev-team-office btw "…"` | Una pregunta al margen |
| `dev-team-office daily [--office <id>] [--all]` | La daily ahora: qué hizo cada uno desde la anterior y en qué está (también `standup`) |
| `dev-team-office e2e -- <comando>` | Corre tus pruebas end-to-end (Playwright) con la oficina mirando: su pantalla muestra cada prueba y sus pasos en vivo, y la película de cada una (con el comando de Playwright, la traza se enciende sola) |
| `dev-team-office send <kind> …` | Manda un evento a mano (para probar) |
| `dev-team-office demo [--pi]` | Una sesión de ejemplo |
| `dev-team-office config [clave] [valor]` | Cada ajuste general, un valor cada uno ([las claves](settings.es.md#desde-la-línea-de-comandos)) |
| `dev-team-office settings export [--out <archivo>]` · `settings import <archivo>` | Tus ajustes como archivo JSON, para guardarlos o llevarlos a otra máquina |
| `dev-team-office character export <rol>` · `character import <archivo>` | Un personaje como archivo JSON, para compartirlo |
| `dev-team-office team …` | Los team packs |
| `dev-team-office setup` · `doctor` · `update` · `uninstall` | La instalación |
| `dev-team-office mcp` | El servidor MCP (stdio; lo registra `setup`) |

## Teclas

| Dónde | Teclas |
|---|---|
| Monitor | `o` navegador · `g` juego · `←→` oficina · `r` responder la pregunta del agente · `1`–`9`/`l` los logs de un servicio · `q` salir |
| Bitácora | `g` juego · `o` navegador · `h` ayuda · `q` cerrar |
| Juego (terminal) | `t` encargo · clic en la pizarra: sus tareas (con tickets) o un encargo · `c` ajustes · `o` oficina · `a` actividad · `tab`/flechas elegir · `m` mensaje · `b` btw · `s` saludar · `x` cancelar · `l` servicios (o clic en el rack) · `d`/`p` demos · `r` reiniciar · `q` volver |
| Juego (navegador) | `t` encargo · `m` la sala de mapas (órdenes, directivas, archivo, mapa, la daily de la empresa) · `c` ajustes · `o` departamento siguiente · `RePág`/`AvPág` departamento anterior o siguiente · `a` actividad · `w` contactos (toda la gente, para escribirle) · `p` lo que está en curso (la sesión, los encargos, los pipelines) · `k` un prompt directo a un agente · `d` la daily ahora (lo nuevo desde la anterior) · `f` pantalla completa · `v` vista frontal o cenital · `l` servicios (o clic en el rack) · `n` fuentes de datos (o clic en el switch) · `i` loops (el botón o el chip 🔁) · `e` las pruebas e2e (o clic en su pantalla) · `r` responder la pregunta del agente (o el chip ✋) · `?` con quién hablar (tu ficha) · `esc` cerrar |
