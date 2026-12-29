# CLAUDE.md

Las reglas y el mapa del proyecto son los mismos para todos los agentes y están en AGENTS.md:

@AGENTS.md

## Además, para Claude Code

- **La integración de Claude Code** está en [`integrations/claude-code/hook.mjs`](integrations/claude-code/hook.mjs): un único hook para todos los eventos.
  - Su contrato (stdout sólo con la decisión del `Stop` y la que tú das a un `PermissionRequest`, siempre sale con 0, salvo la espera de una sesión libre, que la despierta con 2) se prueba en `test/claude-hook.test.js`.
  - El plugin está en [`.claude-plugin/`](.claude-plugin/plugin.json), con sus hooks en `integrations/claude-code/plugin-hooks.json`.
- **El servidor MCP** que registra el plugin es `node bin/dev-team-office.js mcp`. Su prompt `join` aparece como `/mcp__dev-team-office__join`.
- **Los subagentes de Claude Code** (`Task`/`Agent`) llegan como `PreToolUse(Task)` + `SubagentStart`, y la oficina los empareja. Las herramientas que corren dentro de un subagente traen `agent_id`; la oficina se las atribuye a ese subagente (`subId`).
- **El flujo real se abre en el panel Terminal** (AGENTS.md, «Probar como un usuario»).
  - Después de `scripts/dev-session.sh up`, abre herdr con `run_in_terminal`, usando el comando que imprime `scripts/dev-session.sh herdr`, en una pestaña «herdr dto-dev». Así el usuario ve lo mismo que tú.
  - Manéjalo con `scripts/dev-session.sh h …`.
  - El navegador del panel abre el juego en `http://localhost:4390`.
- **Un encargo que cambia la interfaz (`public/`) termina reiniciando el juego** para que la UI se actualice (`scripts/dev-session.sh update`, reiniciar la oficina en su pane y recargar el navegador), sin perder los agentes que el juego muestra; si no se puede conservar ese estado, avisa antes.
- **AGENTS.md es corto a propósito.** Lo de cada parte está en `.agents/notes/`: `node scripts/guide.mjs <archivo>` dice cuál leer antes de tocarlo y qué tests corren.
- **Antes de agregar algo, mira dónde se enchufa** (AGENTS.md, «Qué me piden» y «Antes de agregar algo», y [docs/internals.es.md](docs/internals.es.md#cómo-hacerla-crecer)): casi siempre es un archivo nuevo y una línea en su lista, no más código en `server/server.js` ni en `public/main.js`.
- **Mientras trabajas**, `node --import ./test/fixtures/isolate.mjs --test test/structure.test.js test/docs.test.js` tarda un segundo y dice si rompiste las capas, dejaste un módulo suelto o la documentación atrasada. `npm test` entero, antes de dar algo por listo.
- **Una captura para el usuario** se saca del juego en el navegador del panel, en celular (402 × 874) y en computador (1280 × 800), con el recorrido de la primera vez ya cerrado.
- **Para juzgar un movimiento o una burbuja, el panel del navegador tiene que estar a la vista** (`tabs_context` lo dice; `show_pane` lo muestra). Escondido, la página corre en segundo plano: la gente casi no camina y las burbujas parecen faltar.
- **Los skills del proyecto están en `.agents/skills/`** (AGENTS.md, «Los skills del proyecto»). Claude Code busca los suyos en `.claude/skills/`: para que los cargue solo, enlázalos una vez con `mkdir -p .claude/skills && cd .claude/skills && ln -s ../../.agents/skills/* .`. Sin el enlace, léelos según la tabla.
- **`.claude/` es local de cada quien y no se versiona.** Ahí puede haber un `launch.json` con la oficina de prueba (puerto 4320, base aislada y el agente de mentira) para revisar el juego en el navegador. Una directriz nunca se queda sólo ahí, ni en tu memoria.
- **No corras `dev-team-office setup` en la máquina del usuario** a menos que lo pida: cambia su configuración real de Claude Code, Codex, OpenCode y Pi. Para probar `setup`, usa un `HOME` temporal con `DEV_TEAM_OFFICE_BIN_DIR` y `DEV_TEAM_OFFICE_SETUP_CLI=0` (ver `test/setup.test.js`).
- **Commits:** sólo cuando el usuario lo pida («deja todo en git» es pedirlo: guardar y subir, con los pasos de [`antes-de-subir`](.agents/skills/antes-de-subir/SKILL.md)), con prefijo convencional y, si los hace un agente, con su línea `Co-Authored-By`.
