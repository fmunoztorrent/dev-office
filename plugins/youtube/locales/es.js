// The YouTube plugin's texts (Spanish): the host keeps them under plugins.youtube (server/plugins.js).
export default {
  "lang": "es",
  "desk": {
    "from": "la investigadora de YouTube de I+D",
    "presets": {
      "tutorial": {
        "name": "Tutorial paso a paso",
        "description": "Convierte el material en una guía práctica que el lector pueda seguir.",
        "body": "Estructura el artículo como un tutorial práctico paso a paso que el lector pueda seguir. Pasos numerados para lo secuencial y los requisitos al principio. Comandos, código, ajustes y valores concretos antes que descripciones abstractas; el código en bloques con su lenguaje. Donde las fuentes muestran una decisión, di qué elegir y por qué. Cierra con los errores comunes y cómo reconocerlos."
      },
      "executive": {
        "name": "Resumen ejecutivo",
        "description": "Breve y orientado a decisiones, para quien no verá los videos.",
        "body": "Escribe para alguien ocupado que decide y no verá los videos. Abre con una lista corta de lo clave: los 3 a 5 puntos que de verdad importan. Breve: implicancias, trade-offs, costos y riesgos antes que mecánica o pasos. Párrafos cortos y lenguaje simple; explica cada sigla la primera vez."
      },
      "beginners": {
        "name": "Guía para principiantes",
        "description": "Supone cero contexto y define cada término.",
        "body": "Supón que el lector es completamente nuevo en el tema. Define cada término y sigla la primera vez, y explica por qué algo importa antes de cómo funciona. Analogías y ejemplos chicos en vez de jerga. Frases cortas; no des por conocida ninguna herramienta."
      },
      "deep": {
        "name": "Análisis en profundidad",
        "description": "Técnico y exhaustivo, para lectores con experiencia.",
        "body": "Escribe para alguien con experiencia que quiere profundidad, no una introducción. Entra en mecanismos, casos borde y trade-offs; sáltate el contexto que ya tiene. Donde las fuentes no coinciden o dejan algo abierto, dilo explícitamente. Precisión con números, versiones y nombres."
      },
      "comparison": {
        "name": "Comparativa",
        "description": "Contrasta los enfoques o herramientas de las fuentes.",
        "body": "Organiza el artículo como una comparación de los enfoques, herramientas o posturas de las fuentes, con al menos una tabla Markdown que los contraste en lo que de verdad los diferencia. Trato justo a cada opción, y cuándo conviene cada una. Compara sólo en lo que las fuentes respaldan: deja una celda vacía antes que adivinar."
      },
      "social": {
        "name": "Post para redes",
        "description": "Prosa orgánica y lista para publicar.",
        "body": "Escribe el cuerpo como un post orgánico para redes sociales, listo para publicar: una prosa orgánica y natural, no una transcripción ni una lista de puntos numerados. Abre con un gancho que diga de qué se trata y el beneficio concreto de leerlo; desarrolla en párrafos cortos, una idea por párrafo, explicando por qué importa y con un ejemplo o una acción concreta; cierra con una invitación clara a leer el artículo o probar la herramienta o idea. Sin marcas de tiempo, sin `[mm:ss]`, sin enlaces con `?t=`, sin numerar los puntos de la transcripción (`1/`, `**1/8**`, `1.`) y sin sección de fuentes con minutos. Si mencionas la fuente, una sola línea discreta al final con el enlace al video, sin marca de tiempo."
      },
      "skill": {
        "name": "Para una skill",
        "description": "Sus conclusiones clave se vuelven una skill para los agentes.",
        "body": "El artículo es la materia prima de una skill para los agentes de la empresa: privilegia lo que se puede aplicar (cómo hacerlo, en qué orden, qué revisar, qué evitar) por sobre la narración. Escribe sus conclusiones clave como reglas que una skill pueda llevar tal cual."
      },
      "instructions": {
        "name": "Para mejorar indicaciones",
        "description": "Sus conclusiones clave mejoran las indicaciones de un departamento o proyecto.",
        "body": "El artículo es para mejorar cómo trabaja un equipo de la empresa: privilegia prácticas, restricciones y errores conocidos que cambian cómo se trabaja. Escribe sus conclusiones clave como indicaciones cortas e imperativas, listas para pegar."
      },
      "standards": {
        "name": "Para los estándares de la empresa",
        "description": "Sus conclusiones clave mejoran los estándares que van arriba de cada directiva.",
        "body": "El artículo es para mejorar los estándares de toda la empresa (lo que va arriba de cada directiva y encargo): privilegia lo que vale para cualquier proyecto. Escribe sus conclusiones clave como estándares cortos e imperativos, listos para pegar."
      }
    },
    "field": {
      "name": "el nombre",
      "description": "la descripción",
      "body": "las instrucciones",
      "prompt": "tus indicaciones"
    },
    "err": {
      "name": "ponle un nombre a la plantilla",
      "body": "las instrucciones no pueden estar vacías",
      "long": "{field}: como máximo {n} caracteres",
      "preset": "una plantilla de la galería no se cambia: duplícala",
      "template": "esa plantilla no existe",
      "noVideos": "marca al menos un video",
      "accept": "{n} video(s) no tienen subtítulos ({min} min): acepta transcribirlos o desmárcalos",
      "noTranscripts": "ninguno de esos videos tiene transcripción: no se encarga un artículo sin fuentes",
      "request": "ese pedido no existe"
    },
    "brief": {
      "head": "🎬 I+D · YouTube: escribe UN artículo con {n} video(s) de la playlist «{playlist}» ({url}). Usa la skill «youtube-research», acción «Article».",
      "headTopic": "🎬 I+D · YouTube: escribe UN artículo con {n} video(s) que elegí sobre «{playlist}». Usa la skill «youtube-research», acción «Article».",
      "forCompany": "Sus conclusiones clave (proposals) son para los estándares de la empresa: cada una { target: \"company\", text }.",
      "forOffice": "Sus conclusiones clave (proposals) son para las indicaciones de «{name}»: cada una { target: \"{id}\", text }.",
      "forSkill": "Sus conclusiones clave (proposals) son la base de una skill para los agentes: escríbelas como reglas que una skill pueda llevar tal cual (target \"company\").",
      "forNone": "Su artículo es sólo para leer, no para incorporar nada al juego: no escribas conclusiones clave (deja proposals vacío o sin proposals).",
      "direction": "Indicaciones del autor:",
      "social": "Es un texto para redes sociales: escribe prosa orgánica de post, con gancho y cierre que invite a leer; prohibido incluir marcas de tiempo (`[mm:ss]`), enlaces `?t=`, numerar puntos de la transcripción (`1/`, `**1/8**`) o volcar el orden del video.",
      "sources": "Las fuentes, en orden:",
      "transcribe": "Sin subtítulos, AUTORIZADO a transcribir ({min} min): {title} ({url})",
      "titleOnly": "Sin transcripción (entra sólo con su título; no lo transcribas): {title} ({url})",
      "save": "Guárdalo con la herramienta MCP save_knowledge de dev-team-office: kind \"article\", con las etiquetas {tags} además de sus temas, excerpt, imagePrompt en inglés y proposals. No cambies archivos.",
      "saveNone": "Guárdalo con la herramienta MCP save_knowledge de dev-team-office: kind \"article\", con las etiquetas {tags} además de sus temas, excerpt e imagePrompt en inglés, sin proposals. No cambies archivos.",
      "skill": "🎬 I+D · YouTube: haz una skill con el artículo «{title}» (id {id}): léelo con get_knowledge y usa la skill «youtube-research», acción «Skill». Guárdala con save_knowledge (kind \"skill\", con la etiqueta youtube)."
    },
    "log": {
      "request": "🎬 Artículo pedido: {n} video(s) de «{playlist}»",
      "skill": "🎬 Skill pedida con el artículo «{title}»"
    },
    "react": {
      "request": "Me pongo con «{text}»: {n} video(s)",
      "loaded": "🎞 Cargué {n} transcripción(es) de «{text}»",
      "article": "📰 Listo el artículo «{text}»",
      "skill": "🧩 Skill lista: «{text}»",
      "skillAsk": "Hago una skill con «{text}»"
    },
    "hello": "Hola: soy la investigadora de YouTube. Pídeme videos de un tema: tus playlists, la galería y los artículos también están en mi escritorio.",
    "ui": {
      "title": "🎬 YouTube",
      "titleOf": "🎬 {name} · YouTube",
      "tabs": {
        "search": "🔎 Buscar",
        "playlists": "🎞 Playlists",
        "gallery": "🗂 Galería",
        "articles": "📰 Artículos"
      },
      "noDept": "La investigadora de YouTube todavía no tiene agente: elige uno de los que tienes instalados. Trabaja en una carpeta propia; no necesita un departamento.",
      "pickAgent": "Su agente",
      "model": "Modelo",
      "ownModel": "El modelo del agente",
      "effort": "Esfuerzo de razonamiento",
      "effortOwn": "El del agente",
      "agentSave": "Guardar agente",
      "agentSaved": "Listo: guardé su modelo y esfuerzo.",
      "loadingAgents": "Buscando agentes instalados…",
      "noAgents": "No hay agentes instalados",
      "useAgent": "Usar este agente",
      "agentSet": "Listo: escribe con {agent}.",
      "dept": "Escribe con {name} ({harness})",
      "notConnected": "Inicia sesión con tu cuenta de YouTube para ver tus playlists (también las privadas).",
      "needClient": "Antes, la app OAuth de Google Cloud: la ruta de su archivo JSON (client_secret_….json).",
      "clientFile": "El archivo JSON de Google (su ruta)",
      "saveClient": "Guardar",
      "clientBad": "Ese archivo no se puede leer o no es el JSON del cliente de Google.",
      "howTo": "¿Cómo lo consigo?",
      "login": "🔓 Iniciar sesión en YouTube",
      "waiting": "Termina el inicio de sesión en la pestaña de Google; esto se actualiza solo.",
      "connectedNow": "Conectada: {channel}.",
      "loginTimeout": "No llegó el inicio de sesión. Vuelve a intentarlo.",
      "toSettings": "⚙ › YouTube",
      "topic": "Tema",
      "topicPh": "¿De qué quieres videos?",
      "search": "Buscar",
      "searching": "Buscando…",
      "searchHint": "Escribe un tema: lo busco en tus playlists, eliges los videos que quieras y haces con ellos un artículo, un resumen, un post o una skill.",
      "searchNone": "No encontré videos de «{topic}». Prueba con otras palabras.",
      "searchNoneMine": "En tus playlists no encontré videos de «{topic}». Prueba con otras palabras, o pídemelo en Contactos: ahí busco por lo que significa.",
      "searchSkipped": "No pude leer: {names}.",
      "searchAll": "Buscar en todo YouTube",
      "searchMine": "Buscar en mis playlists",
      "fromMine": "De tus playlists",
      "fromAll": "De todo YouTube",
      "inPlaylist": "en {names}",
      "showHidden": "Mostrar ocultas",
      "findVideo": "Buscar un video…",
      "noMatch": "Ningún video con esas palabras.",
      "moreVideos": "Ver más ({n})",
      "chosen": "Elegidos: {n}",
      "chooseHint": "Elige los videos",
      "clearChosen": "Limpiar",
      "askArticle": "✍ Crear contenido",
      "backVideos": "← Videos",
      "newest": "Más nuevas primero",
      "oldest": "Más antiguas primero",
      "refresh": "↻ Actualizar",
      "hide": "Ocultar",
      "unhide": "Mostrar",
      "hiddenTag": "oculta",
      "none": "No hay playlists.",
      "videosN": "{n} videos",
      "back": "← Playlists",
      "close": "Cerrar",
      "states": {
        "yes": "transcripción",
        "likely": "subtítulos",
        "unknown": "sin revisar",
        "no": "sin subtítulos"
      },
      "stateHint": {
        "yes": "Su transcripción está en el archivo (gratis). Clic para leerla.",
        "likely": "YouTube dice que tiene subtítulos: se cargan gratis al pedir el artículo.",
        "unknown": "Todavía no se revisa: sus subtítulos, si los tiene, se cargan gratis al pedir el artículo.",
        "no": "Se revisó y no tiene subtítulos: sólo sirve transcribiendo su audio (con costo)."
      },
      "summary": "{yes} con transcripción · {likely} con subtítulos · {unknown} sin revisar · {no} sin subtítulos",
      "all": "Todos",
      "video": "Video",
      "added": "Agregado",
      "duration": "Duración",
      "state": "Transcripción",
      "template": "Plantilla",
      "noTemplate": "Sin plantilla (sólo tus indicaciones)",
      "presetsGroup": "De la galería",
      "customGroup": "Mías",
      "target": "Sus conclusiones clave van a",
      "configureLink": "⚙ Configurar",
      "retry": "Reintentar",
      "discard": "Descartar",
      "targets": {
        "company": "🏛 Los estándares de la empresa (arriba de cada directiva)",
        "skill": "🧩 Una skill para los agentes",
        "office": "📋 Las indicaciones de «{name}»",
        "none": "🚫 A ninguna parte (sólo el artículo)"
      },
      "mode": "Artículos a crear",
      "modeAll": "Un artículo con los {n} videos",
      "modeEach": "Un artículo por video ({n} artículos)",
      "prompt": "Tus indicaciones (opcional)",
      "promptPh": "Tono, público, largo, en qué fijarse… «Para gerentes de producto, 1.500 palabras»",
      "quote": "{n} video(s) sin subtítulos: {min} min de audio para transcribir con «{tool}».",
      "quoteCost": "Cuesta: {cost}",
      "quoteNoTool": "No hay herramienta de transcripción (⚙ › Herramientas › Transcribir).",
      "accept": "Acepto transcribirlos",
      "generate": "📰 Escribir ({n})",
      "pick": "Marca los videos del artículo",
      "asked": "Encargado a {name}: el artículo llega a «Artículos» cuando termine.",
      "transcript": "Transcripción",
      "presets": "De la galería (fijas)",
      "custom": "Mías",
      "duplicate": "Duplicar",
      "edit": "Editar",
      "remove": "Borrar",
      "removeAsk": "¿Borrar la plantilla «{name}»?",
      "newTpl": "✚ Nueva plantilla",
      "name": "Nombre",
      "description": "Descripción",
      "body": "Instrucciones para el artículo",
      "save": "Guardar",
      "cancel": "Cancelar",
      "saved": "Guardada.",
      "removed": "Borrada.",
      "copyOf": "{name} (copia)",
      "noCustom": "Todavía no tienes plantillas: duplica una de la galería o crea una.",
      "sending": "Encargando…",
      "writing": "{name} está escribiendo el artículo",
      "writingHint": "Tarda unos minutos. Puedes cerrar esto: te aviso aquí y en la oficina.",
      "writingDone": "📰 Listo: «{title}»",
      "openArticle": "📰 Abrir el artículo",
      "writingFailed": "No se pudo escribir el artículo: {error}",
      "writingAnswered": "Terminó sin guardar el artículo en el archivo: su respuesta está en la pizarra.",
      "incorporatedTo": "✔ {n} conclusión(es) incorporada(s) a {where}.",
      "incorporatedThere": "Ya estaban incorporadas: no se agregó nada.",
      "incorporateFailed": "{n} no se pudieron incorporar ({why}).",
      "where": {
        "company": "los estándares de la empresa",
        "office": "las indicaciones de «{name}»"
      },
      "requests": "Pedidos",
      "noRequests": "Todavía no hay pedidos.",
      "status": {
        "working": "escribiendo…",
        "answered": "terminó sin guardar el artículo",
        "done": "listo",
        "failed": "falló",
        "cancelled": "cancelado",
        "unknown": "—"
      },
      "list": "Artículos",
      "noArticles": "Todavía no hay artículos.",
      "conclusions": "Conclusiones clave",
      "copy": "📋 Copiar lista",
      "copied": "Copiada.",
      "incorporate": "✔ Incorporar",
      "incorporated": "{n} incorporada(s).",
      "applied": "incorporada",
      "skill": "🧩 Hacer una skill con esto",
      "skillAsked": "Encargado: la skill llega al archivo.",
      "useAsPrompt": "Utilizar como input para prompt",
      "inputArticle": "el artículo",
      "cover": "Portada (para la diseñadora de marketing)",
      "articleImages": "{n, plural, one {# imagen lista} other {# imágenes listas}}",
      "backList": "← Artículos",
      "reqLine": "{n} videos de «{playlist}»"
    }
  },
  "youtube": {
    "err": {
      "noClient": "no hay una app OAuth para YouTube: pon en ⚙ › YouTube el JSON que te da Google Cloud (o DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE)",
      "network": "no se pudo llegar a YouTube: {error}",
      "timeout": "no contestó en {s} s",
      "denied": "no diste acceso a tu cuenta de YouTube",
      "google": "Google contestó: {error}",
      "state": "ese inicio de sesión venció o no es de esta oficina: empiézalo de nuevo",
      "noRefresh": "Google no dio un acceso duradero: quita el acceso de la app en tu cuenta de Google y vuelve a iniciar sesión",
      "reauth": "tu acceso a YouTube ya no vale: vuelve a iniciar sesión en ⚙ › YouTube",
      "signIn": "primero inicia sesión en YouTube (⚙ › YouTube)",
      "signInOrKey": "para leer una playlist, inicia sesión en YouTube (⚙ › YouTube) o define una API key (DEV_TEAM_OFFICE_YOUTUBE_KEY)",
      "notFound": "YouTube no lo encontró (es privado, se borró o la URL está mal): {error}",
      "quota": "se acabó la cuota de la API de YouTube por hoy: {error}",
      "notPlaylist": "«{ref}» no es una playlist",
      "notVideo": "«{ref}» no es un video de YouTube",
      "blocked": "YouTube le pide un captcha a esta máquina (demasiadas peticiones): prueba más tarde",
      "unavailable": "el video {id} no está disponible (privado, borrado o bloqueado en tu región)",
      "none": "«{title}» no tiene subtítulos",
      "captions": "no se pudieron leer sus subtítulos: {error}",
      "emptyTrack": "la pista llegó vacía",
      "noTopic": "escribe un tema para buscar",
      "longTopic": "el tema es muy largo: como máximo {n} caracteres",
      "search": "YouTube no contestó la búsqueda ({error}). Prueba de nuevo en un rato.",
      "nothing": "pasa la URL de un video o de una playlist, o los videos",
      "tooMany": "como máximo {n} videos a la vez"
    },
    "page": {
      "title": "Dev Team Office · YouTube",
      "done": "Listo: tu cuenta de YouTube ({channel}) quedó conectada a la oficina.",
      "close": "Puedes cerrar esta pestaña."
    }
  },
  "settings": {
    "agent": "Su agente",
    "agentHint": "Elige con qué agente escribe los artículos, su modelo y su esfuerzo de razonamiento. Se guarda una vez y todos los pedidos usan esto.",
    "agentSave": "Guardar agente",
    "agentSaved": "Guardado: así escribe los artículos.",
    "hint": "Tu cuenta de YouTube, para que la investigadora de YouTube de I+D lea tus playlists (también las privadas) y escriba artículos con sus transcripciones: clic en ella, en I+D. La oficina sólo lee (youtube.readonly); tu acceso se guarda en un archivo propio junto a la base, nunca en ella.",
    "account": "Tu cuenta",
    "connected": "Conectada: {channel}",
    "notConnected": "Sin conectar.",
    "needClient": "Primero la app OAuth (abajo): YouTube la pide para iniciar sesión.",
    "connect": "🔓 Iniciar sesión en YouTube",
    "disconnect": "Desconectar",
    "disconnected": "Desconectada de YouTube.",
    "connectedNow": "Conectada: {channel}",
    "keyOn": "También hay una API key (DEV_TEAM_OFFICE_YOUTUBE_KEY): las playlists públicas se leen sin iniciar sesión.",
    "client": "La app OAuth",
    "fromEnv": "Del entorno (DEV_TEAM_OFFICE_GOOGLE_CLIENT_ID y _SECRET).",
    "fromFile": "Del archivo JSON (app {type}).",
    "noClient": "Ninguna todavía.",
    "file": "El archivo JSON de Google (su ruta)",
    "fileBad": "Ese archivo no se puede leer o no es el JSON del cliente de Google.",
    "redirect": "La dirección a la que Google te devuelve (una app de escritorio la acepta tal cual; una app web la necesita en sus «URI de redireccionamiento autorizados»):",
    "howTo": "Google Cloud Console › APIs y servicios: habilita «YouTube Data API v3», crea un ID de cliente OAuth (tipo App de escritorio) y descarga su JSON. Su ruta va aquí: el secreto queda en ese archivo.",
    "transcribe": "🎞 Transcribir (los videos sin subtítulos)",
    "transcribeHint": "Los subtítulos los lee ella sola, gratis. Un video sin ellos necesita una herramienta que pase su audio a texto: la oficina escribe cómo usarla en las carpetas de sus departamentos (tools/youtube.md); nunca la corre ella.",
    "presets": { "whisper": "Whisper en esta máquina (yt-dlp + whisper, gratis)", "openai": "OpenAI (yt-dlp + su API, pagado)" }
  },
  "persona": {
    "title": "Investigadora de YouTube",
    "topic": "Artículos con las playlists de YouTube",
    "actions": {
      "article": {
        "label": "Artículo de una playlist…",
        "prompt": "Usa la skill youtube-research (acción «Article»): un artículo con las transcripciones de esta playlist de YouTube (cárgalas con import_youtube): "
      }
    }
  },
  "cli": {
    "usage": "Uso: dev-team-office youtube [login | logout | playlists | videos <playlist> | import <url> [--office <id>]]",
    "status": "YouTube: {state}",
    "connected": "conectado como {channel}",
    "not": "sin conectar",
    "noClient": "sin app OAuth: define DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE (o dev-team-office config youtube.clientFile <archivo>)",
    "key": "una API key para las playlists públicas",
    "login": "Inicia sesión en Google en tu navegador: {url}",
    "waiting": "Esperando el inicio de sesión (Ctrl+C para cortar)…",
    "out": "Desconectado de YouTube.",
    "imported": "{n} transcripción(es) al archivo · {there} ya estaban · {missing} sin subtítulos",
    "missing": "  ✖ {title} ({min} min): sin subtítulos — I+D lo transcribe con ⚙ › Herramientas › Transcribir"
  },
  "react": {
    "archive": "🎞 Archivé {n} transcripción(es) de «{title}»"
  },
  "log": {
    "archive": "🎞 {n} transcripción(es) de «{title}» al archivo"
  },
  "err": {
    "noDept": "la investigadora de YouTube no tiene agente: elige uno de los instalados en su escritorio o en ⚙ › Plugins"
  }
};
