# Plugins

[English](plugins.md) · **Español**

Un plugin es **un experto que trae una funcionalidad entera consigo**, como un plugin de WordPress: el juego crece agregando expertos a sus departamentos. Lo enciendes o lo apagas cuando quieras y eliges en qué departamentos trabaja; mientras está encendido, su persona está en esos pisos, en su propio escritorio, lista para que le hagas clic. Todo lo que necesita un plugin está en su carpeta: su código, sus ajustes, sus textos, sus skills y sus tablas. Apagar uno nunca rompe el juego: la oficina no depende de ningún plugin.

La oficina trae cuatro: la **investigadora de YouTube** para I+D, la **diseñadora gráfica** y el **community manager** para marketing, y los **product owners** para software (abajo). Su código vive en la carpeta `plugins/<id>/` de este repositorio (así pueden pasar después a un repositorio de marketplace de plugins); los tuyos van en `<carpeta de datos>/plugins/<id>/`. Las carpetas generadas `plugin-agents/<id>/` son las carpetas de trabajo de los agentes que elijas, no el código del plugin.

## Los departamentos y sus pisos

La empresa está hecha de **departamentos**, cada uno un piso del edificio con su personal. **Desarrollo** (🏢, el departamento de software de la empresa: su tipo no cambia) está siempre y no se puede sacar; cada oficina tiene la **sala de mapas** (🗺: tus órdenes, las directivas de la empresa y el archivo), que no es un departamento. Cada departamento que agregas (⚙ › Empresa › ＋ Agregar departamento: software, I+D o marketing) suma su propio piso, y llegas a él desde el selector de pisos o la puerta de la oficina. Los plugins trabajan en departamentos: su persona está en el piso de cada departamento donde trabaja.

## Encenderlos y apagarlos

**⚙ › Plugins** lista cada plugin con su persona, su versión y de dónde viene (*viene con la oficina* o *tuyo*):

- **Encendido / apagado.** Un plugin que viene con la oficina está encendido la primera vez que la oficina lo conoce; uno tuyo empieza apagado. Apagar uno lo detiene: su persona se va de los pisos, sus skills salen de las carpetas de los agentes de sus departamentos, sus rutas contestan `409` y sus herramientas MCP ya no se listan. Sus datos quedan, para cuando vuelva.
- **Dónde trabaja.** *Automático*: todos los departamentos de sus tipos (la investigadora de YouTube: los de I+D, también los que agregues después). **Un plugin no necesita un departamento:** sin ninguno de sus tipos, trabaja solo en el primer piso de la empresa. Desmárcalo para elegir tú los departamentos.
- **Su persona.** Cámbiale el nombre (su aspecto viene con el plugin). Su ícono en el juego es el del plugin (`icon` en `plugin.json`), o `persona.icon` (o `persona.look.icon`) si le das uno: sale en un emblema sobre su cabeza, en su placa de nombre y junto a su nombre en la lista del personal.
- **Sus datos.** Las tablas que guarda (`plugin_<id>_…`). Un plugin apagado puede **🗑 Borrar sus datos**: se van sus tablas y su carpeta, y la próxima vez empieza de cero.
- **Sus propios ajustes**: **⚙ Configurar** abre su propia página (`#settings/plugins/<id>`), que dibuja el mismo plugin mientras está encendido (la investigadora de YouTube: el agente que escribe, su modelo y su esfuerzo de razonamiento, tu cuenta de YouTube y la herramienta de transcripción; la diseñadora y el community manager: su herramienta). **←** te devuelve a la lista.
- **Quién hace su trabajo.** *El agente del departamento* (por defecto): el de la carpeta propia del departamento (`departments/<id>/`, junto a la base) o, en un departamento de I+D o marketing, su primer agente; **nunca un repositorio de código solo**. O **elige un agente instalado en tu computador** (Pi, Claude Code, OpenCode…): la oficina le hace al personaje una carpeta propia (`plugin-agents/<id>`, o `<id>.<personaje>` para otro personaje, junto a la base) y registra ese agente ahí; su escritorio y su diálogo ofrecen lo mismo cuando todavía no tiene a nadie (`PUT /v1/plugins/<id>` o `/personas/<slug>` con `{ "agent": "cli:pi" }`). O elige uno de tus agentes registrados (el que tiene tu conector de Buffer, por ejemplo). Sus skills y `tools/<id>.md` van sólo a la carpeta de ese agente; las copias que un plugin dejó antes en otras carpetas (marcadas como suyas) se quitan.
- **Sus acciones rápidas.** Haz clic en su persona en su piso: un plugin sin escritorio propio abre un encargo chico con sus acciones (la diseñadora: *Generar imagen*, *Imágenes para el post*, *Tres variaciones*) y una caja para tus palabras; va al agente que hace su trabajo. Debajo, **lo que hizo**: una galería de cuadros (la imagen misma, o las primeras líneas de un texto), con un punto que dice cómo va; un clic en uno lo abre entero (su texto, sus archivos, quién puede seguir desde él) y *← Toda la galería* te devuelve ([más abajo](#el-trabajo-de-un-plugin-es-la-entrada-del-siguiente)).
- **Cuando cambia.** No reinicias nada: si cambia la carpeta de un plugin, la oficina lo carga de nuevo en segundos, y su persona **se desvanece y vuelve a aparecer** en su escritorio, ya al día. Lo mismo con un aspecto nuevo, o con una skill que alguien cambió en la carpeta de su agente. Si lo que cambió no carga, sigue el que había y el registro dice por qué. Uno *tuyo* con código nuevo espera a que lo apagues y lo enciendas: la oficina no corre código que no has aceptado.
- **A mi manera: lo que es tuyo de ella.** Un personaje tiene tres capas, cada una con un solo dueño:

  | Capa | Qué es | Quién la cambia |
  |---|---|---|
  | **Instalado** | Lo que trae el plugin | La oficina, cuando se actualiza |
  | **Tuyo** | Lo que siempre quieres de ella, y tu versión de sus skills | Sólo tú, o su agente cuando le pides ser de otra manera |
  | **En uso** | La skill en la carpeta de su agente: las otras dos juntas | Nadie: la oficina la vuelve a hacer cuando hace falta |

  Escribe lo tuyo en **A mi manera**, en su tarjeta. Si le pides *a ella* que cambie y su agente edita su propia skill, ese cambio también pasa a tu capa. Sobrevive a una actualización, a apagarla, a otro agente y a una carpeta borrada; **↶ Deshacer el último cambio** vuelve atrás (hasta diez veces) y **Volver a la original** la deja como viene. Cuando tienes tu versión de una skill y el plugin trae una nueva, sigue la tuya y la tarjeta avisa que hay novedades. Lo tuyo se guarda en la base de la oficina, con todo lo demás que respaldas, detrás de un puerto (`server/domain/repository.js`), así que puede vivir en otro almacén. Caben texto y archivos chicos, 512 KB por skill: un cambio que no cabe se queda en la carpeta, sin tocar. Cubre **cómo trabaja**; un botón o una pantalla nueva es código, y va en [un plugin tuyo](#escribir-el-tuyo).

Desde la terminal (con la oficina corriendo o no):

```bash
dev-team-office plugins                       # la lista: encendido o apagado, dónde trabaja, sus datos
dev-team-office plugins off youtube           # apagar uno (on: encenderlo)
dev-team-office plugins departments youtube i-d marketing   # elegir sus departamentos (auto: vuelve a sus tipos)
dev-team-office plugins purge youtube         # borrar los datos de uno apagado
dev-team-office plugins tools                 # las herramientas MCP de los plugins encendidos
dev-team-office plugins run youtube_videos playlist=PL…     # correr una (--json '{…}' para sus argumentos)
```

Un plugin se asocia únicamente a departamentos que existen: en modo automático sus ajustes nombran los existentes de su tipo (y, si no hay ninguno, en cuál trabaja), y al eliminar un departamento se quita de todos los plugins y personajes que lo tenían y se te avisa cuáles se desasociaron. Por la API: `GET /v1/plugins`, `PUT /v1/plugins/<id>` `{ enabled, departments, persona, agent }`, `DELETE /v1/plugins/<id>/data`, `POST /v1/plugins/<id>/brief` `{ action, text, office, source?, count? }`, los trabajos (`/v1/works`, [más abajo](#el-trabajo-de-un-plugin-es-la-entrada-del-siguiente)), y las rutas propias de cada plugin bajo `/v1/plugins/<id>/api/…` ([API HTTP](api.es.md#plugins)).

## La investigadora de YouTube

El plugin `youtube` (`plugins/youtube/`). Trae a Sofía, su skill `youtube-research`, su escritorio, sus ajustes (tu cuenta de YouTube), sus herramientas MCP (`youtube_search`, `youtube_videos`, `import_youtube`) y las palabras que mandan una orden de la sala de mapas a su departamento («un artículo de la playlist…», «videos de YouTube…»).

**Una playlist (o un video) de YouTube entra al archivo como sus transcripciones:** un documento por video (tipo *doc*) con su URL como origen y las etiquetas `youtube`, `transcript` y `playlist-<id>`, indexado como cualquier documento, para que todos los agentes encuentren lo que se dijo. El texto sale de los propios subtítulos del video (primero los manuales, después los automáticos; en el idioma del pedido, español o inglés), con su minuto en cada párrafo (`[12:30]`), y no cuesta nada. Se cargan solas cuando le pides un artículo a la investigadora de YouTube de I+D (abajo), y con `dev-team-office archive import <url>`, con `POST /v1/knowledge/import` y con la herramienta MCP `import_youtube`.

- **Tu cuenta de YouTube** (⚙ › Plugins › YouTube) muestra tus playlists, también las privadas. Es el inicio de sesión de Google con una app OAuth tuya: en Google Cloud Console habilita *YouTube Data API v3*, crea un ID de cliente OAuth de tipo *App de escritorio*, descarga su JSON y da su ruta en ⚙ › Plugins › YouTube (o `DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE`; también `DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID` y `_SECRET`). El secreto queda en ese archivo; la oficina sólo lee (`youtube.readonly`) y guarda tu acceso en `youtube.json` en la carpeta propia del plugin (`plugin-data/youtube/`, junto a la base, `0600`), nunca en ella. Sin iniciar sesión, una playlist pública se lee con una API key (`DEV_TEAM_OFFICE_YOUTUBE_KEY`), y un video solo funciona siempre.
- **Un video sin subtítulos** lo transcribe el agente de su departamento con su **🎙 herramienta de transcripción** (en su página de ajustes: Whisper en esta máquina, gratis, u OpenAI, pagada, o una tuya; queda escrita en `tools/youtube.md` de la carpeta de su departamento), nunca la oficina, y sólo si lo aceptaste para ese pedido.

**Sofía, la investigadora de YouTube, es la entrada a todo esto.** Trabaja todos los días en los departamentos del plugin (I+D, salvo que elijas otros), en su propio escritorio (no viene y se va como los demás expertos); **haz clic en ella** y se abre su escritorio, con cuatro pestañas:

- **🔎 Buscar:** escribe un tema y te trae los videos relacionados **de tus playlists**, primero los más cercanos (canal, en cuál playlist está, cuándo, duración y cómo está su transcripción). Compara palabras con los títulos, también entre español e inglés cuando se parecen («animaciones» encuentra «animated»); no mira las playlists que ocultaste. **Buscar en todo YouTube** es otro botón, que aparece con el resultado y sólo aprietas tú: es la búsqueda pública, no pide cuenta ni gasta nada. Marca los que quieras y **✍ Crear contenido**: las mismas plantillas, indicaciones y destino que con una playlist, abajo. Lo que hace lleva la etiqueta `topic-<palabras>`. También se lo pides en Contactos («busca videos de…»): su agente te propone los mejores, te pregunta cuáles y qué hacer con ellos, y sólo entonces los carga.
- **🎞 Playlists:** las tuyas (ocultas una; *Mostrar ocultas* la trae de vuelta), las más nuevas o las más antiguas primero. Los videos de una playlist dicen cómo está su transcripción: **✔ transcripción** (en el archivo, gratis: clic para leerla), **◐ subtítulos** (YouTube dice que los tiene: se cargan gratis al pedir), **? sin revisar** (se cargan gratis si los hay) y **✖ sin subtítulos** (se revisó y no tiene: sólo sirve transcribiendo su audio, el único estado que cuesta). Marca los videos (al principio no hay ninguno marcado; al hacer clic en el título de un video se selecciona en vez de abrir YouTube), elige una plantilla de la galería, agrega tus indicaciones (hasta 2.000 caracteres) y di **a dónde van sus conclusiones clave**: los estándares de la empresa (arriba de cada directiva), una skill para los agentes, las indicaciones de un departamento o proyecto, o a ninguna parte (sólo el artículo, sin conclusiones que incorporar). Si marcas varios videos eliges entre **un artículo con todos** o **un artículo por video**. El listado de videos de una playlist se guarda cacheado 60 minutos y, pasado el tiempo, se refresca de forma diferencial: sólo se piden a YouTube los videos nuevos. Los videos sin subtítulos vienen con su cotización (minutos y la herramienta, con su precio): marca *Acepto transcribirlos* (sin marcar, y se desmarca cada vez que la cotización cambia) o desmarca esos videos. **📰 Escribir el artículo** manda UN encargo al agente de su departamento (la skill `youtube-research`) con todos los videos; mientras su agente escribe, un indicador arriba de su escritorio lo dice, y cuando termina abre el artículo (o dice qué falló). Un video que en el camino resulta no tener subtítulos no estaba en tu cotización, así que no se transcribe: entra con su título, y el próximo pedido lo cotiza.
- **🗂 Galería:** nueve plantillas fijas, seis estilos (tutorial paso a paso, resumen ejecutivo, guía para principiantes, análisis en profundidad, comparativa, post para redes) y tres propósitos (para una skill, para mejorar indicaciones, para los estándares de la empresa); duplica una para empezar la tuya (nombre de hasta 80 caracteres, descripción 200, instrucciones 4.000). Una plantilla y tus indicaciones se suman. La plantilla de post para redes pide prosa orgánica lista para publicar (gancho, por qué importa, invitación a leer), nunca una transcripción numerada ni marcas de tiempo.
- **📰 Artículos:** cómo va cada pedido, y los artículos: su bajada, etiquetas y cuerpo, su prompt de portada y sus **conclusiones clave**: márcalas e **✔ Incorpóralas**, **📋 Copia la lista** (Markdown, para el prompt de otro agente), **Utilizar como input para prompt** (abre el diálogo *Prompt a un agente* de la oficina con ese artículo adjunto, su texto delante de lo que escribas; si no cabe entero, va también el id de su entrada del archivo. Una pregunta sobre él se responde en un modal con hilo donde puedes seguir preguntando; pedir trabajo va como un encargo) o **🧩 Haz una skill con esto** (la escribe el agente de su departamento y la guarda en el archivo). Bajo las conclusiones dice qué se incorporó y dónde. Un pedido que falló se puede **↻ reintentar** con los mismos videos, plantilla, indicaciones y destino, o **✕ descartar** (también desde la tarjeta de la escritura).
- **Siguiente:** debajo de cada artículo, quién puede seguir desde él: *Tomás · Post para redes* y *Valentina · Imágenes para el post* (los plugins encendidos que toman un artículo). Elige uno, agrega tus palabras si quieres, y el artículo le llega como su entrada ([más abajo](#el-trabajo-de-un-plugin-es-la-entrada-del-siguiente)).

Su agente se configura una sola vez en **⚙ › Plugins › YouTube**: eliges el agente, su **modelo** y su **esfuerzo de razonamiento** (low, medium, high, xhigh o max) y queda guardado para todos los pedidos; su escritorio lo muestra con un enlace para cambiarlo cuando quieras.

Cuando tiene novedades (un artículo pedido, las transcripciones cargadas, un artículo o una skill listos) lo dice en su escritorio. Apaga el plugin y se va de todos los pisos, con su skill; enciéndelo y vuelve, con todo lo que tenía.

**I+D escribe artículos** (tipo *article*) con las fuentes del archivo: un artículo para lectores de fuera de la empresa, ordenado por tema y no video por video, en **prosa orgánica** (gancho, párrafos cortos, secciones, cierre), **nunca con marcas de tiempo**: sin `[mm:ss]`, sin enlaces `[0:00](…)` ni `&t=`, sin puntos numerados de la transcripción. Las fuentes cierran el texto como enlaces planos a los videos, sin minuto, en el idioma del pedido. Para redes sociales (la plantilla social o unas indicaciones que nombren una red) el brief pide un post orgánico listo para publicar: gancho, por qué importa, ejemplo o acción concreta e invitación a leer el artículo o probar la herramienta; sin marcas de tiempo, sin lista de capítulos y sin numerar el hilo. El artículo lleva su **bajada** (excerpt), un **prompt de imagen de portada** (para la diseñadora gráfica de marketing) y sus **conclusiones clave**: lecciones que la empresa podría reutilizar, que, como las propuestas de un paper, marcas y **✔ Incorporas** a las indicaciones. Se pide en su escritorio (arriba), con una directiva («un artículo sobre la playlist …») o `dev-team-office archive article <URL de la playlist> "<indicaciones>"`.

*Por qué un artículo no es un paper:* un paper contesta una pregunta de la empresa y propone cambios a sus indicaciones; un artículo es para gente de fuera, marketing lo puede publicar, y tiene su bajada y su portada. Lo que comparten (propuestas que se incorporan) funciona igual en los dos.

## La diseñadora gráfica y el community manager

Dos plugins de expertos para marketing (`plugins/graphic-design/`, `plugins/social-media/`), encendidos por defecto y trabajando en los departamentos de marketing. Cada uno trae su persona (Valentina, Tomás), su skill (`graphic-design`, `social-media`), sus acciones rápidas y **su herramienta**, que eliges en su página de ajustes: un preset (la diseñadora: Antigravity · Nano Banana, ComfyUI, OpenAI Images, Gemini; el community manager: Buffer), ninguna, o la tuya por un comando, una llamada REST o un servidor MCP. El plugin escribe en la carpeta de cada uno de sus departamentos `tools/<plugin>.md` (cómo llamarla, lo que lee su skill), el servidor MCP de la herramienta y, con Claude Code, sus permisos; la oficina nunca la corre. El pedido que encarga el trabajo es el visto bueno: una herramienta pagada se usa sin volver a pedir confirmación (el agente dice cuánto costó en el resultado). Su trabajo corre en segundo plano, nunca en un pane que te pida confiar en la carpeta o en una herramienta. [Más](company.es.md#la-herramienta-de-un-experto-un-comando-una-api-rest-o-un-servidor-mcp)

**Buffer, el conector de tu cuenta de Claude** (preset *Buffer (el conector de tu cuenta de Claude)*, `buffer-claude`): si tu Claude Code tiene Buffer conectado en claude.ai, el community manager lo usa tal cual: un servidor MCP que el agente ya tiene (`server: "claude_ai_Buffer"`, sus herramientas `mcp__claude_ai_Buffer__…`). No se instala nada ni se pide una clave; la oficina sólo le permite esas herramientas al agente que hace su trabajo. Sólo lo tiene un Claude Code con esa cuenta, así que elige ese agente en **Quién hace su trabajo**. *Buffer (clave de API)* sigue ahí para cualquier otro agente.

**Tus redes y publicar.** Debajo de cada post que terminó:

- **Al pasar el puntero sobre él en la oficina** muestra las redes que administra (una vez que las leyó).
- **🔎 Ver mis redes** le pide a su agente leer los canales conectados a tu herramienta (`list_channels` de Buffer); la oficina nunca habla con Buffer. Aparecen como casillas (*LinkedIn · tu nombre*, *Instagram · …*), con cuándo se leyeron y **🔄 Volver a leerlas**.
- Marca las que quieras, elige **Cuándo** (*A la cola*, por defecto; *Programar*: la fecha y hora que elijas, que su herramienta programa con su propia programación, también la de Buffer; *Como borrador*: una idea de Buffer; *Ahora*, que te pregunta antes) y **📣 Publicar**: un encargo a su agente con el texto del post para cada red, sus imágenes (las que hizo la diseñadora desde él) y sólo los canales que marcaste. Aparece debajo del post (*Tomás · A la cola en …*) con lo que reporta el agente.

Sus rutas, bajo `/v1/plugins/<id>/api` mientras está encendido: `GET` → `{ tool, departments }`, `PUT { tool }` (el id de un preset, `off`, o la herramienta como objeto) → `{ tool, written }`. El community manager además tiene `GET /channels` → `{ list: [{ id, service, name }], at, error, reading }`, `POST /channels` (`202 { work }`: volver a leerlas) y `POST /posts/<trabajo>/publish` `{ channels: [id], when: queue | schedule | draft | now, at? }` → `202 { work }` (`at`: una fecha ISO para `schedule`, al menos 2 minutos adelante y antes de un año; `409` sin herramienta o antes de leer los canales; `400` con un canal que no es tuyo o un `at` malo). La diseñadora tiene `GET /balance` → `{ credits, plan, note, at, checking }` y `POST /balance` (`202 { work }`: su agente lee el saldo de su herramienta, sin gastar nada): lo muestran su página de ajustes y su tarjeta al pasar el puntero, una imagen cuya entrega dice el saldo lo mantiene al día, y **cuando una imagen o varias terminan sin decirlo, la oficina le pide el saldo a su agente por su cuenta** (y lo vuelve a leer si otra imagen terminó mientras se estaba leyendo).

**La galería de prompts de la diseñadora** (su página de ajustes, ⚙ › Plugins › Diseñadora gráfica): los prompts que guardas para un tipo de imagen, por ejemplo una infografía isométrica para un artículo técnico. Van después de su herramienta en `tools/graphic-design.md`: cuando un encargo nombra uno («su nombre») o pide ese tipo de imagen, parte de él, rellena sus partes `[ENTRE CORCHETES]` con el post y dice cuál usó. Una infografía es una invitación visual: el título nombra la herramienta o la idea, el subtítulo promete un beneficio concreto, cada módulo dice un beneficio (no una etiqueta suelta) y el pie cierra con la conclusión y una llamada a leer el artículo o descubrir la herramienta. Cada imagen que entrega lleva el prompt exacto que mandó, que lees en la galería de trabajos. Rutas: `GET /prompts` → `{ prompts: [{ id, name, text, at }] }`, `PUT /prompts` `{ name, text, id? }` (`id`: el que editas; `409` por un nombre que ya está), `DELETE /prompts/<id>`.

## Las product owners

El plugin `product-owner` (`plugins/product-owner/`), encendido por defecto en los departamentos de software. Cada uno de **tus productos** (tu sitio web, una app, un chatbot…) es **una carpeta, el agente que trabaja ahí** (Pi por defecto) **y su propia product owner**, que tiene su escritorio en el departamento: Camila para uno, Ignacio para el siguiente (el primer nombre libre, o el que le des), con el producto en su título. **Martina**, la head of product, lleva la lista.

- **Haz clic en Martina** para ver todos los productos con su PO, su carpeta y su agente, y para **agregar uno**: su nombre, su carpeta (la ruta completa), su agente y, si quieres, el nombre de su PO. Queda registrado en la oficina como un proyecto del departamento donde le hiciste clic (la misma carpeta con el mismo agente es el mismo proyecto, nunca uno segundo), y llega su PO. No se escribe nada en su carpeta. **Pídele algo al head of product** desde su diálogo: se lo lleva al manager (conversan en el escritorio de él, en la oficina) y abre un modal con el impacto del pedido en la arquitectura (el mismo grafo de impacto que se ve antes de enviar una orden); no se manda trabajo a ningún agente de producto.
- **Haz clic en la PO de un producto** (o en el producto, en la lista de Martina) y escríbele. La oficina distingue por tus palabras una pregunta de un encargo (y, si no son claras, con el modelo de ⚙ › Modelos):
  - **Una pregunta** la responde el agente de ese producto, en sólo lectura y **sin crear una tarea**, en la conversación con su PO. La conversación se guarda: cerrarla, un celular que se desconecta o reiniciar la oficina no la pierden.
  - **Un encargo** va **directo al agente de ese producto** como tarea, sin la revisión del manager: a su sesión abierta ahí, o a una nueva (*En una sesión nueva* pide una). Si acaban de conversar, lleva la última respuesta como contexto. La PO dice que lo pasó, en su escritorio, y la bitácora lo cuenta.
  - **Si no queda claro**, la PO responde, y **Hacerlo tarea** convierte lo que escribiste en un encargo.
- **✕** en la lista de Martina quita un producto: su PO deja la oficina; el proyecto sigue registrado (⚙ › Repositorios lo quita).

Cada PO es [otro personaje del plugin](#un-plugin-varios-personajes) cuyo agente es el proyecto de su producto: ⚙ › Plugins también las muestra. Un producto cuya carpeta ya no está, o cuyo agente no está instalado aquí, lo dice. Los agentes también las tienen: `list_products` y `product_prompt` (MCP). Las rutas, bajo `/v1/plugins/product-owner/api`: `GET` → `{ products: [{ id, name, path, harness, office, exists, available, live, po: { slug, name, look }, talk: [{ id, at, q, status, a?, error? }] }], harnesses }`, `POST /products` `{ name, path, harness, office?, po? }` → `201 { product }` (`400`: una ruta que no es completa o no existe, un agente desconocido), `DELETE /products/<id>` (su PO se va), `POST /products/<id>/prompt` `{ text, fresh?, as?: "ask" | "do" }` (o `{ line }`: una pregunta de la conversación, hecha tarea) → `202 { as: "do", task, product, po }` o `202 { as: "ask", line, product, po }`, cuya respuesta llega al `talk` de su producto en el `GET` (`409`: todavía responde la anterior), `POST /ask` `{ text, office? }` → `200 { map, text }` (el impacto del pedido en la arquitectura; la head of product habla con el manager).

## El trabajo de un plugin es la entrada del siguiente

Todo lo que hace la persona de un plugin es un **trabajo**: qué se pidió, quién lo hizo, cómo va y qué **entregó** su agente: su texto (Markdown), sus archivos (las imágenes, dentro de la carpeta de su agente) y sus datos. Un trabajo sabe de dónde salió (una entrada del archivo u otro trabajo) y qué salió de él, así que una cadena queda junta:

1. Sofía escribe un **artículo** desde un video de YouTube (en el archivo).
2. Debajo del artículo, **Siguiente: Tomás · Post para redes**. Él recibe el artículo como su entrada y entrega un **post** (el texto para cada red).
3. Debajo del post, **Siguiente: Valentina · Imágenes para el post**, con **Cuántas** (de 1 a 4). Ella recibe el post (y el artículo del que salió) y entrega las imágenes.
4. De vuelta en el post: las imágenes debajo, y **📣 Publicar** en las redes que marques.

Quién puede seguir desde un trabajo lo dicen las acciones de cada plugin: `takes` (los tipos de trabajo que acepta: `article`, `post`, `image`…), `makes` (el tipo que entrega) y `count` (cuántos, como máximo). Sólo se ofrecen los plugins encendidos. El encargo lleva el texto de la fuente (cortado para que quepa, con cómo leer el resto: `get_work`, `get_knowledge`) y las rutas de sus archivos.

**Cómo entrega el agente:** con la herramienta MCP `deliver_work` (`work`, `title?`, `text`, `files?`, `data?`, `next?`, `character?`), que la oficina le permite a cada Claude Code que lanza. Si termina sin llamarla, lo que imprimió es el trabajo (y las rutas de imágenes que nombra dentro de su carpeta son sus archivos); si falla, su error. Un trabajo cuyo agente corría cuando la oficina se reinició queda fallido.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/works?plugin=&parent=&limit=` | | `{ ok, works }`: los más nuevos primero, cada uno con `who`, `icon`, `files: [{ path, name, image, url }]`, `children` y, ya listo, `next` (quién puede seguir desde ahí) y `follow` (lo que sugiere pedirle después: el `next` de su entrega) |
| `GET` | `/v1/works/next?kind=` | | `{ ok, next: [{ plugin, action, label, icon, name, count }] }`: quién puede seguir desde ese tipo |
| `POST` | `/v1/works` | `{ plugin, action, text?, source?: { work \| knowledge }, count?, office? }` | `201 { ok, work, task }`: un encargo al agente que hace el trabajo de ese plugin. `400` si la acción no toma ese tipo, `409` sin agente para él |
| `GET` · `DELETE` | `/v1/works/<id>` | | `{ ok, work }` · `{ ok }` (lo olvida, con lo que salió de él; nunca borra archivos) |
| `POST` | `/v1/works/<id>/deliver` | `{ title?, text, files?: [ruta], data?, next?, character? }` | `{ ok, work }` (lo que hace `deliver_work`). Los archivos tienen que existir dentro de la carpeta del agente |
| `GET` | `/v1/works/<id>/files/<n>` | | La imagen (PNG, JPEG, WebP, GIF, SVG) |

### Sus rutas

Bajo `/v1/plugins/youtube/api` mientras el plugin está encendido (`409` si está apagado):

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `POST` | `/v1/knowledge/import` | `{ url }` (un video o una playlist de YouTube: sus transcripciones, como `POST /v1/plugins/youtube/api/import`) o `{ name, text \| base64 }`, más `kind?` (doc), `title?`, `office?`, `project?`, `tags?`, `validUntil?` | `201 { ok, entry }`: su texto legible (Markdown, texto, CSV, JSON, HTML; PDF y Word con `pdftotext`/`pandoc`), indexado. `400 { code: format \| convert \| empty \| tooBig \| url \| fetch }` |
| `GET` | `/v1/plugins/youtube/api` | | `{ ok, configured, from: env \| file \| null, type, connected, channel: { id, title }, key, redirect }`: nunca un secreto. `redirect` es la dirección a la que Google te devuelve |
| `GET` | `/v1/plugins/youtube/api/login` | | `302` al inicio de sesión de Google (PKCE, `youtube.readonly`); sin app OAuth, una página que lo dice |
| `GET` | `/v1/plugins/youtube/api/callback?code=&state=` | | La vuelta de Google: una página que dice cómo fue; los espectadores reciben `{ type: "youtube" }` |
| `POST` | `/v1/plugins/youtube/api/logout` | | `{ ok, was }`: revoca el acceso en Google y lo olvida |
| `GET` | `/v1/plugins/youtube/api/playlists` | | `{ ok, playlists: [{ id, title, count, url }] }` (necesita el inicio de sesión) |
| `GET` | `/v1/plugins/youtube/api/search?q=&where=` | | Videos de un tema en tus playlists (con tu cuenta), o en todo YouTube con `where=youtube` (sin cuenta): `{ ok, where, skipped?: [playlist que no se pudo leer], playlist: { id: null, topic, title, url }, videos: [{ id, title, channel, playlists?, ago?, views?, url, seconds, duration, entry, state }], quote }` |
| `GET` | `/v1/plugins/youtube/api/videos?playlist=` | | `{ ok, playlist: { id, title, channel, url }, videos: [{ id, title, url, seconds, duration, captions, addedAt, entry, state }], quote }`: `entry`, la entrada del archivo con su transcripción, si la hay; `state`, cómo está su transcripción (`yes`, `likely`, `unknown`, `no`); `quote`, los minutos de los que están en `no` y la herramienta de transcripción (con el inicio de sesión o una API key). El listado se cachea 60 minutos y se refresca diferencialmente |
| `POST` | `/v1/plugins/youtube/api/import` | `{ url?, playlist?, videos?: [id \| URL], lang?, office?, project?, tags?, refresh? }` | `201 { ok, playlist, saved: [{ id, entry, title, action: there \| created \| updated }], missing: [{ id, title, seconds, url }], failed: [{ id, title, error, code }] }`: un documento por video (como máximo 200). `missing`: los sin subtítulos. También por `POST /v1/knowledge/import` con una `url` de YouTube |
| `GET` | `/v1/plugins/youtube/api/desk` | | El escritorio de la investigadora de YouTube de I+D: `{ ok, department: { office, agent, config }, articles, working, latest, templates, connected }`; `config` es `{ model, effort }` de su agente |
| `PUT` | `/v1/plugins/youtube/api/agent` | `{ model?, effort? }` | `{ ok, config }`: el modelo y el esfuerzo de razonamiento (`low`, `medium`, `high`, `xhigh`, `max` o vacío: el del agente) con que se lanzan sus encargos |
| `GET` | `/v1/plugins/youtube/api/templates` | | `{ ok, presets: [{ id: "builtin:…", name, description, body, target? }], custom: [...] }`: la galería |
| `POST` | `/v1/plugins/youtube/api/templates` | `{ name, description?, body }` | `201 { ok, template }` (nombre ≤ 80, descripción ≤ 200, instrucciones ≤ 4000) |
| `PUT` · `DELETE` | `/v1/plugins/youtube/api/templates/<id>` | `{ name?, description?, body? }` | `{ ok, template }` · `{ ok }`; una `builtin:` contesta `400` |
| `PUT` | `/v1/plugins/youtube/api/playlists/<id>/hidden` | `{ hidden }` | `{ ok, id, hidden }`: un filtro de la vista, nunca un borrado; `GET /v1/plugins/youtube/api/playlists?hidden=1` también las lista, cada una con `hidden` |
| `GET` | `/v1/plugins/youtube/api/articles` | | `{ ok, articles: [{ id, title, excerpt, tags, createdAt, proposals, social, image }], requests: [{ id, at, playlist, videos, template, for, transcribe, social, status: working \| answered \| done \| failed \| cancelled \| unknown, article }] }` |
| `POST` | `/v1/plugins/youtube/api/articles` | `{ playlist \| topic, videos: [id], template?, prompt?, for?: company \| skill \| <oficina> \| none, transcribe?, perVideo? }` | `202 { ok, request, task, requests, tasks }`: UN encargo al agente de I+D; con `perVideo` y varios videos, uno por video. `402 { quote }` si hay videos sin subtítulos y `transcribe` no es `true`; `409` sin agente |
| `POST` | `/v1/plugins/youtube/api/articles/<id>/retry` | `{ office? }` | `202 { ok, request, task, requests, tasks }`: reintenta ese pedido con los mismos videos, plantilla, indicaciones y destino, y descarta el anterior |
| `DELETE` | `/v1/plugins/youtube/api/articles/<id>` | | `{ ok }`: descarta un pedido de la lista |
| `POST` | `/v1/plugins/youtube/api/articles/<id>/skill` | `{ prompt? }` | `202`: el agente de su departamento hace una skill con ese artículo |
| `GET` · `PUT` | `/v1/plugins/youtube/api/settings` | `{ clientFile }` | `{ ok, clientFile }`: la ruta del JSON del cliente OAuth de Google (su contenido, nunca) |

## Un plugin, varios personajes

Un plugin puede trabajar con **más de un personaje**, y lo que hace a un personaje es **su agente**. Cada uno de tus agentes (Claude Code, OpenCode, Pi, Antigravity…) ya tiene sus conexiones MCP, con sus propias cuentas: un personaje manda su trabajo a su agente, que usa lo que ya tiene. Dos community managers, por ejemplo, uno cuyo agente es un Claude Code con el Buffer de una cuenta y otro cuyo agente es Antigravity (`agy`) con el Buffer de otra, para aprovechar dos capas gratuitas. **La oficina no guarda esas credenciales:** se quedan en cada agente (las claves que necesita el código de un plugin son [otra cosa](#claves-y-programas)).

El trabajo de Antigravity la oficina lo lanza en segundo plano (`agy -p`, en su carpeta), y sus hooks (`setup`) lo muestran en vivo: registra su carpeta con el CLI `antigravity`. Al lanzar un agente, la oficina le da las reglas de permisos que necesitan las herramientas de su carpeta (`--allowedTools` en Claude Code, `--settings` en Antigravity), para que las use en `-p` sin que nadie las apruebe; y el encargo dice dónde está su archivo de herramientas, con su ruta completa.

Además del personaje propio del plugin, cada uno tiene:

- **Su nombre y su aspecto**, y un identificador sacado de su nombre (`clara`): en el juego es `plugin:<id>:<slug>`.
- **Su agente**, que eliges y que no puede ser el de otro personaje del mismo plugin (dos agentes de una carpeta, un Claude Code y un OpenCode, pueden ser uno cada uno). Su skill va a la carpeta de su agente.
- **La herramienta del plugin, o una suya** (opcional): por defecto usa la del plugin; dale otra sólo cuando su agente la llama distinto (su servidor MCP de Buffer es `buffer`, no `claude_ai_Buffer`). Cómo usarla va a `tools/<id>.<slug>.md` en la carpeta de su agente, y el encargo le dice cuál es la suya.
- **Lo suyo en el plugin**: el community manager guarda aparte las redes de cada personaje (las que lee su agente). Las rutas del plugin toman `?persona=<slug>`.

Al quitar un personaje se van su configuración y sus archivos; sus trabajos quedan.

**En ⚙ › Plugins**, la tarjeta de cada plugin lista sus personajes: agrega uno con su nombre y su agente, cámbiale el agente o quítalo. Debajo de cada uno, **sus conexiones MCP**: los servidores que su agente ya tiene, leídos de su propia configuración (sólo los nombres: nunca una URL ni una clave). **⚙ Lo suyo** abre la página del plugin para ella: su herramienta empieza como «La del plugin», y la página te avisa cuando su agente no tiene un servidor MCP con ese nombre y te ofrece los que tiene. **En el juego** cada personaje tiene su escritorio y su aspecto; un clic en ella abre su diálogo, y lo que pidas ahí va a su agente. Debajo de un trabajo, «Siguiente:» tiene un botón por personaje (*Tomás · Post para redes*, *Clara · Post para redes*).

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/v1/plugins/<id>/personas` | | `{ ok, personas: [{ slug, id, name, look, agent, worker, departments }] }`: el propio primero (`slug: ""`) |
| `POST` | `/v1/plugins/<id>/personas` | `{ name, agent, slug?, look?, departments? }` | `201 { ok, persona }`. `409` si el agente es de otro personaje |
| `PUT` · `DELETE` | `/v1/plugins/<id>/personas/<slug>` | `{ name?, look?, agent?, departments? }` | `{ ok, persona }` · `{ ok }` |
| `GET` · `PUT` | `/v1/plugins/<id>/personas/<slug>/mine` (`-`: su propia persona) | `{ instructions }`, `{ undo: true }` o `{ original: true }` | Lo que es tuyo de ella: `{ ok, mine: { instructions, skills: [{ name, news }], at, undo } }` |
| `GET` | `/v1/agents/<agente>/mcp` | | `{ ok, servers: [{ name, from }] }`: las conexiones MCP que su agente ya tiene ([API](api.es.md)) |
| `GET` · `PUT` | `/v1/plugins/<id>/api?persona=<slug>` | `{ tool }` (`null`: de nuevo la del plugin; `off`: ninguna) | `{ ok, tool, inherited }` (la diseñadora y el community manager) |

Un trabajo, un encargo y `POST /v1/works` toman `persona`; `GET /v1/works?persona=` lista los de un personaje (vacío: los del propio).

## Escribir el tuyo

Los plugins tienen una **interfaz estándar y desacoplada**: el **SDK de plugins** (`plugin-sdk/` en la instalación), como el de los renderers. Es el contrato entre un plugin y la oficina: lo que un plugin puede pedir (sus **puertos**, `PluginContext`), lo que puede devolver (sus **hooks**) y cómo se revisan los dos. Un plugin nunca importa los módulos de la oficina: todo lo que usa le llega por sus puertos, así que sigue funcionando entre versiones.

**Para empezar uno:**

```bash
dev-team-office plugins new acme-reports "Reportes Acme"
```

Escribe un plugin que funciona en `~/.dev-team-office/plugins/acme-reports/` (junto a la base: la **carpeta de plugins**): su `plugin.json`, su parte del servidor con una herramienta MCP, su parte del navegador, sus textos en inglés y español, una skill y sus propios tests, que corren con el kit de pruebas del SDK. Enciéndelo en ⚙ › Plugins. `dev-team-office plugins check [id|carpeta]` revisa uno (o todos) contra el contrato, y `node scripts/check-plugin.mjs` lo hace desde el código.

Un plugin es una carpeta cuyo nombre es su id (`a-z`, `0-9` y `-`):

```text
mi-plugin/
  plugin.json              { id, sdk: 1, version, name: { en, es }, description: { en, es }, icon,
                             persona: { skill, icon?, look: { name, sex, style, shirt, hair, glasses, icon?… } },
                             departments: { kinds: ["research"] }, duties: [palabras], options: {…},
                             actions: [{ id, label: { en, es }, prompt: { en, es },
                                         takes?: [tipo], makes?: tipo, own?: true, count?: { max, prompt: { en, es } } }],
                             screen: { blocks: [{ id, label: { en, es }, keep?, folded?, folds? }] } }
  server/index.js          export default { migrate(ctx), setup(ctx) → { route, tools, snapshot, importUrl, onKnowledge, onWork, folder, sources, ideas, request, stop } }
  client/index.js          export default { activate(ctx) → { open, work, tip, settings, onState, onWork, onEvent, deactivate } }
  client/*.css, assets/    lo que necesita la parte del navegador (servido en /plugins/<id>/…)
  locales/en.js, es.js     sus textos (ctx.t('clave') lee plugins.<id>.clave)
  skills/<nombre>/SKILL.md se instala en las carpetas de los agentes de sus departamentos mientras está encendido
  test/*.test.js           sus tests (npm test los corre)
```

Cada parte es opcional. `sdk` es la versión del contrato para la que se escribió: una más nueva que la de la oficina se rechaza, con un mensaje. La oficina rechaza un plugin cuyo `plugin.json` o cuyos hooks no pasan las revisiones, y dice por qué.

**Sus puertos** (los recibe `setup(ctx)`; los tipos están en `plugin-sdk/index.d.ts`):

| `ctx.` | Qué es |
|---|---|
| `t(clave)`, `tr(clave)` | Sus textos, y los de la oficina |
| `state.get(clave)`, `state.set(clave, valor)` | Una tabla clave → JSON propia (`plugin_<id>_state`) |
| `keys.get(id)`, `keys.has(id)` | Una clave de su `needs`: lo que escribiste en el computador, o `null` ([abajo](#claves-y-programas)) |
| `db` | La base, para tablas propias: siempre con nombre `plugin_<id>_…` (purgar las borra) |
| `dataDir` | Su carpeta para archivos (`plugin-data/<id>/` junto a la base) |
| `departments()`, `agentOf(office)`, `persona()` | Dónde trabaja, el agente que hace su trabajo en un departamento, y su persona |
| `personas()`, `as(slug)` | Sus personajes, y uno de ellos: `{ slug, persona(), state, agentOf(office), departments() }` (`as('')`: el propio). `folder(agent, persona)` y sus rutas (`?persona=`) usan los suyos; un ajuste que ella no tiene puede caer en el del personaje propio |
| `works.create(…)`, `works.get(id)`, `works.list(filtro)` | Sus trabajos: un encargo a su agente que vuelve entregado ([arriba](#el-trabajo-de-un-plugin-es-la-entrada-del-siguiente)) |
| `knowledge.save(entrada)`, `.get(id)`, `.list(consulta)`, `.byOrigin(origen)` | El archivo: lo que sabe la empresa |
| `office(id)`, `offices()` | Los departamentos de la empresa |
| `agents.list()`, `agents.register({ name, path, harness, office? })` | Los proyectos registrados (`{ id, name, path, harness, office, exists, available, live }`), y registrar uno (una carpeta y el CLI de agente que trabaja ahí: `pi`, `claude-code`, `opencode`, `codex`). Registrar no escribe nada en la carpeta |
| `addPersona({ name, agent, look?, departments?, slug? })`, `removePersona(slug)` | Otro personaje suyo, creado por el plugin (las product owners: una por producto), con las mismas revisiones que ⚙ › Plugins (su agente no puede ser el de otro personaje); y quitar uno |
| `agents.run({ target, text, title, session?, agent?, model? })`, `agents.tasks()` | Un prompt directo a un proyecto registrado (su sesión abierta, o una nueva; `session: null`: una nueva; `agent`/`model`: otro agente instalado), sin la revisión del manager; y las tareas que sigue la oficina |
| `agents.intent(text)`, `agents.answer({ target, text, title?, from?, timeout? })` | Si un texto pregunta o encarga (`{ intent: 'ask' \| 'do', certain }`), y la respuesta del agente de un proyecto a una pregunta (`{ ok, answer }`), en sólo lectura y sin crear una tarea |
| `sources.list()`, `sources.read(id, consulta)` | Las [fuentes de datos](sources.es.md) que enchufaste en el switch y compartes con los plugins: sus datos, tal cual, como entrada de una acción |
| `kit` (`cleanTool`, `toolOf`, `howTo`), `resync()` | El kit de herramientas (un preset, ninguna, o una por CLI, REST o MCP; y cómo usarla, para el agente), y volver a escribir sus carpetas después de un cambio |
| `say(texto)`, `send(evento)`, `changed()` | Su persona dice algo; cualquier cosa para su parte del navegador; su estado cambió |
| `every(minutos, fn)`, `notify({ title, items, urgent, office })` | El reloj de la oficina: `fn` corre cada tantos minutos mientras está encendido. Un aviso que te espera en el cartel hasta que lo ves (`items`: `[{ text, link }]`) |
| `log(texto)`, `floor(piso, tipo, datos)`, `url(sub)` | Una línea en la bitácora de la oficina; una reacción a tus órdenes o en el archivo; la URL completa de una de sus rutas |

(El `ctx` todavía presta lo interno de la oficina, `store`, `archive`, `registry`, `hub` y `company`, a los plugins que vienen con ella; no es parte del contrato y puede cambiar.)

**Sus hooks** (lo que devuelve `setup`): `route({ method, path, query, body })` contesta sus rutas (`{ json, status }`, `{ redirect }` o `{ page }`); `tools` son herramientas MCP (`{ name, description, inputSchema, run(args) → { text, data } }`); `snapshot()` es lo que recibe el navegador; `importUrl(url, opts)` toma una URL para `archive import`; `onKnowledge(entrada)` escucha el archivo; `onWork(trabajo)` escucha cuando cambian sus trabajos; `folder(agent)` es lo que necesitan las carpetas de sus departamentos, `{ doc, tools }` (`doc` va a `tools/<id>.md`; se instalan el servidor MCP y los permisos de cada herramienta, y se retiran cuando ya no se piden; una herramienta con `server` es una que el agente ya tiene, y sólo se escribe su permiso); `sources` son tipos nuevos de [fuente de datos](sources.es.md) (`{ kind, icon, label, fields, check(config), read(config, query, io) }`); `ideas({ office })` es lo que su persona podría hacer ahora, para las tareas recomendadas de la oficina (`[{ id, title, why?, text, action? }]`): al instante y sin modelo ni red, porque la lista se arma cada vez que alguien la mira; asignada, es un trabajo suyo como cualquier otro; `request(req, office)` contesta lo que le piden ([abajo](#cuando-el-plugin-hace-el-trabajo)); `stop()` limpia al apagarlo.

En el navegador, `activate(ctx)` recibe `screen` (sus bloques como los quiere el usuario: [la pantalla de cada personaje](screens.es.md#en-tu-plugin)), `id`, `t`, `tr`, `api(ruta, cuerpo, método)` (sus propias rutas), `css(archivo)`, `offices()`, `persona()`, `state()`, `hhmm(ts)` y `lib` (`netError`, `renderMarkdown`, `silencesOffice`, `toolPicker`, `toolError`, `cleanTool`, `howTo`). `lib` también tiene `nextSteps(caja, { kind, source, office, next })`, los botones *Siguiente:* para lo que guarda en otra parte, y `openPrompt({ input })`, el diálogo *Prompt a un agente* de la oficina con un input adjunto (`{ kind, id, title, body?, icon?, label? }`: su texto va primero en el prompt, y su id cuando el resto no cabe). Devuelve lo que abre un clic en su persona (`open({ office })`; sin él, el encargo con sus `actions` y sus trabajos), su parte bajo cada uno de sus trabajos (`work(caja, trabajo)`: el *Publicar en tus redes* del community manager), qué hace con sus novedades (`onEvent(evento) → { say, ms, working }`, `onWork(trabajo)`), su página de ajustes (`settings(caja, { card, msg })`, a la que se llega desde ⚙ › Plugins › Configurar) y `deactivate()`.

### Claves y programas

Lo que un plugin necesita del computador se declara en `needs`, en su `plugin.json`:

```json
"needs": {
  "keys": [{ "id": "api", "label": { "en": "Invoices key", "es": "Clave de Facturas" }, "help": { "en": "In your account, under API.", "es": "En tu cuenta, en API." }, "url": "https://example.com/keys" }],
  "programs": [{ "id": "ffmpeg", "url": "https://ffmpeg.org" }],
  "sites": ["api.example.com"]
}
```

- Hasta 3 claves, 3 programas y 5 sitios. Con `"optional": true`, no hace falta para encenderlo. Sin lo demás no se enciende, y ⚙ › Plugins muestra qué falta y dónde ponerlo.
- El código pide la clave cada vez que la usa: `await ctx.keys.get('api')` (`null` si no está).
- La guarda el **llavero del sistema** (en macOS, Llaveros; en Linux, `secret-tool`). Sin uno, queda en `keys.json`, junto a la base, que sólo tu usuario puede leer. La base sabe qué claves hay, nunca su valor. `DEV_TEAM_OFFICE_KEYS=file` usa siempre el archivo.
- Si por error el plugin pone una clave en lo que entrega, dice, guarda en su estado o le pasa a un agente, sale como `•••`. Eso evita descuidos; un plugin que quisiera filtrarla podría, así que enciende sólo los que quieras.

En un test, `setupWith(server, manifest, { keys: { api: 'x' } })`.

### Cuando el plugin hace el trabajo

El trabajo de una persona lo hace casi siempre su agente. Si lo hace el código del plugin, marca la acción con `own: true` (sin `prompt`) y contesta en el hook `request`. Adentro puede dar los pasos que quiera, uno tras otro; con la oficina habla [como todos](characters.es.md#pedirle-algo-y-cómo-contesta):

```js
export default { setup(ctx) { return {
  async request(req, office) {
    office.progress('Leyendo las cifras');
    const plan = await firstStep(req.text);
    if (!req.answers.length) return { say: 'ask', text: '¿De qué mes?', options: ['Este', 'El pasado'] };
    office.progress('Escribiendo el informe');
    return { say: 'deliver', title: 'Informe', text: await lastStep(plan, req.answers[0].answer) };
  },
}; } };
```

- Después de preguntar, `request` **se llama de nuevo** con el mismo pedido y la respuesta en `req.answers`: no guardes nada en memoria para eso.
- `req.action` es la acción, o `null` si te lo pidieron sólo con palabras. `req.source` trae lo que ya estaba hecho, y `req.by`, quién lo pide.
- `office.signal` se corta si ya no lo quieren. Un error que se escape se cuenta como «no se pudo».
- Para probarlo: `askWith(live, { text, answers })`, de `plugin-sdk/testing.js`, conversa igual que la oficina.

**Probarlo:** `plugin-sdk/testing.js` da un `fakeContext(manifest)` con todos los puertos en memoria (lo que hizo queda en `ctx.calls`), `setupWith(parteDelServidor, manifest)` (corre `migrate` y `setup` y revisa los hooks: `{ ctx, live }`) y `request(método, ruta, cuerpo)` para sus rutas. El test del andamio muestra cómo.

```js
// (el andamio escribe por ti la ruta del import al SDK)
import { setupWith, request } from '…/plugin-sdk/testing.js';
import server from '../server/index.js';

const { live, ctx } = await setupWith(server, manifest);
const out = await live.route(request('GET', '/hello'));
// ctx.calls: lo que hizo por sus puertos (say, send, log…)
```

## Dónde se guarda todo

| Qué | Dónde |
|---|---|
| Encendido o apagado, sus departamentos, el nombre de su persona | La tabla `plugins` de la base de la oficina |
| Su estado y sus tablas propias | Tablas `plugin_<id>_…` en la misma base |
| Sus archivos (la investigadora de YouTube: tu acceso a Google, `youtube.json`) | `plugin-data/<id>/` junto a la base |
| Los plugins que vienen con la oficina | `plugins/` en la instalación |
| Los tuyos | `plugins/` junto a la base (`~/.dev-team-office/plugins/`) |
| Sus claves | El llavero del sistema, o `keys.json` junto a la base si no hay uno ([más](#claves-y-programas)) |
