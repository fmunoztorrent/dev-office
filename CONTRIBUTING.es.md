# Cómo contribuir

[English](CONTRIBUTING.md) · **Español**

Gracias por querer mejorar Dev Team Office. Esta guía explica cómo armar el entorno, cómo probar y qué se espera de un cambio. Las reglas del código están en [docs/conventions.es.md](docs/conventions.es.md).

## El entorno

Necesitas **Node.js ≥ 22.13**. El proyecto no tiene dependencias de ejecución; `npm install` sólo instala `ws`, que se usa en los tests.

```bash
git clone https://github.com/fmunoztorrent/dev-office
cd dev-office
npm install
npm test
```

Para correr la oficina desde el código sin tocar tu instalación:

```bash
DEV_TEAM_OFFICE_DB=/tmp/dto-dev.db DEV_TEAM_OFFICE_WEATHER=off node bin/dev-team-office.js --port 4320 --no-socket
```

Para ver el juego con actividad sin un agente de verdad, combina la oficina con el agente de mentira:

```bash
PORT=4320 DEV_TEAM_OFFICE_DB=/tmp/dto-demo.db DEV_TEAM_OFFICE_WEATHER=off node server/index.js &
node test/fixtures/fake-agent.mjs --url http://127.0.0.1:4320 --delay 450
```

Y abre `http://127.0.0.1:4320`. Con `dev-team-office demo --pi --port 4320` corre la demo TDD.

## Cómo probar un cambio

1. **Los tests:** `npm test`. Todos deben pasar.
2. **El juego (navegador):** si tocaste `public/`, revísalo en el navegador con la oficina de demo, en las dos vistas (frontal y cenital, con `v`), en español y en inglés.
3. **La terminal:** si tocaste `tui/`, pruébalo en una terminal real, chica (60×18) y grande.
4. **Como un usuario, con agentes reales:** un cambio que vea el usuario no está listo hasta probarlo como lo usaría un usuario. [`scripts/dev-session.sh`](scripts/dev-session.sh) lo arma siempre igual y aislado:
   - `scripts/dev-session.sh up --agent pi` instala tu checkout con `install.sh` en un `HOME` temporal en `/tmp`: con el login de tu agente enlazado, un proyecto de prueba, su propia sesión de herdr y el puerto 4390;
   - abre el herdr que imprime (`scripts/dev-session.sh herdr`) en una terminal de verdad, corre `dev-team-office` y tu agente en panes, abre el juego en `http://127.0.0.1:4390` y pídele trabajo de verdad;
   - después de cada cambio, `scripts/dev-session.sh update` y reinicia la oficina; al terminar, `scripts/dev-session.sh down`.

   Nunca uses tu configuración real ni tu sesión de herdr por defecto.
5. **La instalación:** si tocaste `install.sh`, `bin/setup.js` o una integración, corre `node scripts/install-check.mjs`. Instala la oficina como lo haría un usuario nuevo, una vez por agente (Claude Code, Pi, OpenCode), cada una en un `HOME` vacío con sólo Node y ese agente, y revisa cada paso:
   - el instalador termina, el comando queda en el `PATH` (o el instalador dice cómo agregarlo) y `doctor` ve al agente;
   - el agente lista el servidor MCP, y una corrida del agente sin interfaz llega a la oficina;
   - instalar de nuevo no duplica nada, y `uninstall` deja la configuración propia del usuario tal como estaba.

   Opciones: `--container` (un Linux limpio, con podman o docker), `--source github` (el comando de una línea del README, tal como está publicado) o `--source download` (tu instalador, descargando de GitHub), y `--login` (los logins de tus agentes, para que el modelo conteste). El CI la corre en Linux y macOS en cada push.

## Qué se espera de un cambio

- **Un tema por cambio**, con su test. Los tests van en `test/<tema>.test.js` y sus nombres son frases en español que dicen qué se espera.
- **Sin dependencias nuevas de ejecución.** Si de verdad hace falta una, explica por qué en el PR.
- **Los textos de la interfaz en los dos idiomas** (`public/locales/en.js` y `es.js`, con las mismas claves y las mismas `{variables}`).
- **La documentación al día, en los dos idiomas:** cada documento en inglés (`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `SUPPORT.md`, `CODE_OF_CONDUCT.md`, `docs/<nombre>.md`) tiene su versión en español al lado (`.es.md`), con los mismos títulos; un cambio en uno va también en el otro. `test/docs.test.js` revisa cada enlace, ancla e imagen, y los pares. El README es la puerta de entrada y se mantiene corto: lo que hace una función en detalle va en su guía de `docs/` ([el índice](docs/README.es.md)). También la ayuda de la CLI (`cli.help`), si el usuario ve el cambio.
- **Los comentarios del código, en inglés.**
- **Las integraciones no rompen al agente:** con la oficina apagada no hacen nada, siempre con un tope de tiempo y sin escribir en la salida del agente.
- **El mensaje del commit** con prefijo convencional: `feat(herdr): …`, `fix(office): …`, `docs: …`.

**Antes de subirlo,** prueba el commit como quien lo clona: `node scripts/clean-check.mjs`. Los cuatro pasos, y lo que se le pide a un contrato, en [Contratos](docs/contracts.es.md#antes-de-subir).

**¿Por dónde empiezo?** `node scripts/guide.mjs <archivo>` dice qué leer y qué tests cubren lo que vas a tocar; con `--run`, los corre. [AGENTS.md](AGENTS.md) tiene la tabla «qué me piden → qué toco».

**Si trabajas con un agente,** esos pasos ya están como skills en [`.agents/skills/`](.agents/skills), y [AGENTS.md](AGENTS.md) le dice cuándo leer cada uno.

## Dónde va un cambio

El proyecto está hecho de capas que sólo usan lo que les toca, y casi todo lo nuevo es un archivo y una línea en una lista. [Cómo está hecha](docs/internals.es.md#las-capas) dice qué capa usa a cuál, y [Cómo hacerla crecer](docs/internals.es.md#cómo-hacerla-crecer) dónde se enchufa cada cosa. En corto:

- **Busca primero su fila en esa tabla.** Una ruta, un mensaje, un botón, una fuente de ideas, un plugin o un motor nunca necesitan que cambien los demás.
- **`server/server.js` sólo junta las piezas.** Una ruta va en `server/routes/`, un mensaje en `server/messages.js`, y lo que hacen, en el módulo de su tema.
- **Un cliente le pregunta a la oficina; nunca mete la mano en ella.** El navegador, la terminal y las integraciones de los agentes usan su API.
- **Lo que necesita un agregado es un puerto de su contrato,** nunca una excepción con su nombre en el núcleo.
- **Después de agregar o cambiar una ruta,** `node scripts/routes.mjs --write` pone al día la tabla de [docs/api.es.md](docs/api.es.md), en los dos idiomas.

`test/structure.test.js` lo revisa todo, y dice qué hacer cuando falla.

## Lo más común

| Quiero… | Dónde |
|---|---|
| Que una herramienta o un archivo lo haga otro personaje | [`server/roles.js`](server/roles.js) y `TEXT_RULES` en [`integrations/common/devteam.mjs`](integrations/common/devteam.mjs) |
| Conectar otro agente | [docs/connect-a-harness.es.md](docs/connect-a-harness.es.md): adaptador, integración, `setup` |
| Un evento nuevo | [`server/office.js`](server/office.js) (`#enrich`), la simulación ([`public/sim.js`](public/sim.js)) y [docs/api.es.md](docs/api.es.md) |
| Algo nuevo en la oficina (un mueble, una reacción) | [`public/sim.js`](public/sim.js) para la lógica y [`engines/canvas/client/index.js`](engines/canvas/client/index.js) para dibujarlo en las dos vistas (la cenital usa [`iso.js`](engines/canvas/client/iso.js)). La terminal está en [`tui/view.js`](tui/view.js) |
| Algo que contesta la oficina | Un archivo en [`server/routes/`](server/routes/index.js) y una línea en `FEATURES`; después, `node scripts/routes.mjs --write` |
| Un botón, o una pantalla del juego | `ACTIONS` en [`public/interface.js`](public/interface.js) y sus textos; un diálogo, con [`public/dom.js`](public/dom.js). Sus palabras son para alguien que no programa ([convenciones](docs/conventions.es.md#palabras-que-entiende-cualquiera)) |
| Una tarea que la oficina recomiende | Una fuente en [`server/ideas/`](server/ideas/index.js), o una línea de `CHECKS` en [`checkup.js`](server/ideas/checkup.js) |
| Una tabla o una columna | Un paso al final de `MIGRATIONS` en [`server/migrations.js`](server/migrations.js) |
| Un ajuste | [`server/store.js`](server/store.js), [`public/settings-ui.js`](public/settings-ui.js) (una sección nueva: su id en [`public/settings-sections.js`](public/settings-sections.js) y sus `settings.nav`, `settings.desc` y `settings.words` en los dos idiomas), [`tui/settings.js`](tui/settings.js), `dev-team-office config` y [docs/settings.es.md](docs/settings.es.md) |
| Una guía nueva | `docs/<nombre>.md` y `docs/<nombre>.es.md`, en la lista de [docs/README.es.md](docs/README.es.md) y de su versión en inglés |
| Una herramienta MCP | [`server/mcp.js`](server/mcp.js) y [docs/mcp.es.md](docs/mcp.es.md) |

## Publicar una versión

1. Actualiza el [`CHANGELOG.md`](CHANGELOG.md) con la versión nueva.
2. Sube la versión en `package.json` (y `npm install --package-lock-only`), `server/server.js` y `.claude-plugin/plugin.json`; `test/release.test.js` revisa que coincidan.
3. Intégrala en `main`. Nada más: cuando el CI pasa ahí, etiqueta la versión (`v<versión>`) y publica su release en GitHub con su sección del CHANGELOG (el job `release` de `.github/workflows/test.yml`).

Los usuarios la reciben con `dev-team-office update`, sin pasos extra: el instalador toma el tag de versión más alto, o `main` si `main` ya trae una versión más nueva (una versión cuyo tag todavía no está).

## Reportar un problema

Abre un issue con:

- qué hiciste y qué esperabas;
- qué pasó, con la salida de `dev-team-office doctor`;
- las versiones de Node y de tu agente.

Si es un error del juego, ayuda una captura y saber en qué vista estabas.
