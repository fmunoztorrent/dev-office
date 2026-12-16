# Política de seguridad

[English](SECURITY.md) · **Español**

Dev Team Office es local por defecto. Escucha sólo en `127.0.0.1` y en un socket Unix que sólo tu usuario puede leer (`0600` dentro de una carpeta `0700`). Las rutas que cambian algo rechazan las peticiones de otros sitios web (revisan Host y Origin), y el archivo de la base tiene permisos `0600`.

## Cómo escucha

- **Loopback por defecto.** Déjala en `127.0.0.1` salvo que sepas lo que haces. `--host 0.0.0.0` expone la API y el WebSocket en tu red y **la oficina no trae autenticación**: cualquiera que alcance esa dirección puede leer el estado, mandar trabajo a tus agentes y cambiar ajustes. Si necesitas acceso remoto, ponla detrás de tu propio proxy inverso con autenticación (o un túnel SSH).
- **Socket Unix.** Las integraciones locales usan `~/.dev-team-office/office.sock`, que sólo tu usuario puede leer (`0600`).
- **Protección del navegador.** Se rechazan las peticiones y conexiones WebSocket con un `Origin` de otro sitio y los `Host` ajenos cuando escucha en loopback (DNS rebinding). Los clientes que no son navegadores (hooks, `curl`, plugins) no envían `Origin` y pasan.
- **Permisos de los datos locales.** `office.db` es `0600`; los datos de los plugins viven en `plugin-data/` (`0700`). Revisa los permisos de los respaldos o copias que hagas (`~/.dev-team-office/backup-*`, archivos de ajustes exportados), porque pueden tener los mismos datos.

## Qué corre con tus permisos

- **Los plugins son código, no declaraciones.** La parte de servidor y la del navegador de un plugin corren con los permisos de tu usuario (la de servidor en el proceso de la oficina, la del navegador en la página). Instala sólo plugins en los que confíes. El SDK de plugins revisa el manifiesto y los hooks, no lo que hace el plugin.
- **Agentes, herramientas y servidores MCP.** Las CLIs que lanza la oficina, tus herramientas propias (`⚙ › Mío`), las herramientas de los plugins, los conectores instalados y los servidores MCP corren con los permisos de tu usuario y heredan tu entorno. La oficina no los aísla en una caja.
- **Skills de los agentes.** La oficina escribe sus skills y notas de herramientas sólo en las carpetas de los agentes que hacen el trabajo, y nunca pisa una skill que no sea suya.

## Secretos

- **Las claves se leen del entorno, no se guardan en la base.** Las del modelo de la oficina usan `DEV_TEAM_OFFICE_MODEL_KEY`, `ANTHROPIC_API_KEY` u `OPENAI_API_KEY`; la búsqueda por significado del archivo usa `DEV_TEAM_OFFICE_EMBED_KEY` u `OPENAI_API_KEY`; el plugin de YouTube usa `DEV_TEAM_OFFICE_YOUTUBE_KEY` (o `YOUTUBE_API_KEY`) y `DEV_TEAM_OFFICE_GOOGLE_CLIENT_FILE` / `_CLIENT_ID` / `_SECRET`.
- **Escribe los secretos como `${VARIABLE}`.** Las fuentes de datos y las cabeceras de herramientas rechazan credenciales escritas tal cual (una cabecera `Authorization`, una contraseña en una URL, un campo llamado token/key/secret…). Usa también variables de entorno para URLs de conectores, cuerpos de herramientas o comandos de CLI: un valor pegado tal cual en una herramienta de un plugin, un conector, una nota o el archivo de un proyecto puede terminar en la base, en una exportación de ajustes o en la carpeta de un proyecto. Las exportaciones de ajustes llevan marcadores `${VARIABLE}`, nunca sus valores.
- **OAuth de YouTube.** El JSON del cliente OAuth queda en el archivo que indiques; tus tokens se guardan en `plugin-data/youtube/youtube.json` con permisos `0600`, nunca en la base. Cerrar sesión revoca el token en Google y borra el archivo.
- **No subas credenciales locales al repositorio.** El repositorio ignora `.env`, `.env.*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.sqlite`, `*.db`, `client_secret_*.json`, `google-client.json` y `youtube.json`. Mantén también fuera del control de versiones `~/.dev-team-office/` y cualquier archivo de ajustes exportado.

## Qué sale de tu máquina

Nada, salvo lo que enciendas:

| Qué | A dónde va | Cómo apagarlo |
|---|---|---|
| El clima y la búsqueda de una ciudad | [Open-Meteo](https://open-meteo.com) (gratis, sin clave) | ⚙ › General › clima real, o `DEV_TEAM_OFFICE_WEATHER=off` |
| El modelo de la oficina, si eliges uno (⚙ › Modelos) | La API de Claude, una API compatible con OpenAI o tu Ollama local; o uno de tus propios agentes | Está apagado si no eliges uno |
| La búsqueda por significado del archivo, si la enciendes (⚙ › Modelos › Búsqueda por significado) | Tu Ollama local, o la API de OpenAI | Está apagada si no la enciendes |
| Importar un documento o un ítem del archivo desde una URL | Esa URL | Sólo cuando importas uno |
| La investigadora de YouTube (⚙ › Plugins › YouTube) | El OAuth de Google y la API/reproductor de YouTube; la herramienta de transcripción (o la del agente) sólo cuando aceptas su cotización | Apaga el plugin o cierra sesión; no aceptes una cotización de transcripción |
| Fuentes de datos, la antena/relevo, herramientas de plugins, servidores MCP y agentes que configures | Los servicios y carpetas que configures (YouTube, Buffer, herramientas de imágenes o transcripción, relevos, etc.) | Desenchufa la fuente, apaga la herramienta/plugin o quita el conector/agente |

Tus agentes hablan con sus propios proveedores, como siempre; la oficina no ve ese tráfico.

## Reportar una vulnerabilidad

Por favor no abras un issue público. Usa el reporte privado de GitHub: **Security › Report a vulnerability** en [fmunoztorrent/dev-office](https://github.com/fmunoztorrent/dev-office/security/advisories/new). Tendrás una respuesta en pocos días.

Sólo la última versión tiene soporte.
