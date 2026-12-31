# Los agentes de verdad: Claude Code, Pi, herdr y los demás

Léela entera antes de tocar: `integrations/`, `bin/setup.js`, `bin/skills.js`, `server/mcp.js`, `server/mine.js`. Cada punto es algo que ya se rompió una vez o que el código no dice solo.

- **Los subagentes de Pi** (gentle-pi) son otros procesos `pi` con la misma extensión.
  - Reportan a la sesión del padre con `child: <pid>` (la marca es `DEV_TEAM_OFFICE_PI_PID`).
  - La oficina los asocia por la tarea que recibieron.
  - Sus `session_start`, `turn_end` y `todos` no son de la sesión del padre.
- **Tu configuración de Claude Code** (`syncClaudeCompact`, `server/compact.js`): sólo la oficina real (`server/index.js`, `bin/dev-team-office.js`) le pasa `claudeSettings`; **los tests nunca**, salvo con un archivo temporal. Sólo escribe sus dos variables marcadas en `env`, y nunca crea el archivo.
- **Las skills en el archivo de ajustes** (`server/skill-bundle.js`): `collectSkills` sólo lee tu HOME si recibe `home` (los tests le dan uno temporal); `importSettings` sólo instala en tus carpetas personales si su `mine` tiene `home`.
- **Antigravity (`agy`)**: sus hooks (`integrations/antigravity`, PR #4) muestran en vivo lo que hace; la oficina además lo registra como agente y lo lanza, sólo en segundo plano (`HARNESSES.antigravity.background`: `agy -p`). En un pane de herdr todavía no: herdr lo conoce (`--kind agy`), pero falta en `HERDR_KIND` y darle allí su `--settings`. En `-p` agy niega toda herramienta sin una regla `permissions.allow`: la oficina se las da con `--settings` (las suyas, `mcp(dev-team-office/…)`, y las de las herramientas de su carpeta). Claude Code ignora el `.claude/settings.json` de una carpeta en la que no confías: la oficina le pasa esas mismas reglas en `--allowedTools` (`plugins.allowsFor`, `hub.allowsFor`). Lanzada desde una sesión de Claude Code (la app de escritorio), una oficina hereda sus variables `CLAUDE_*`/`ANTHROPIC_*` y sus `claude -p` no cargan los conectores de claude.ai: pruébala iniciada con `dev-team-office start` desde un entorno limpio.
- **Lo tuyo nunca toca tu HOME real en un test:** `Mine` (y `startServer({ mine: { home } })`, `importSettings(store, raw, { mine })`) recibe el `home`. La oficina de prueba del navegador también se levanta con un `HOME` temporal si vas a guardar skills. Los agentes no pueden crear skills ni herramientas tuyas por MCP, a propósito: una skill privada corre en todas tus sesiones.
- **Las skills de la oficina** (`skills/`, `bin/skills.js`) las instala sólo `setup` (no `install.js`), una copia por agente: `~/.claude/skills` y `~/.agents/skills`.
  - Una skill nueva en `skills/` (con su `SKILL.md`) se instala sola; no hay lista que mantener. `LEGACY` son sólo los nombres de antes de la marca.
  - Con el plugin de Claude Code, el plugin trae las skills: `setup` borra las copias marcadas de `~/.claude/skills` y corre `claude plugin marketplace update` + `claude plugin update` (con `cli`; en los tests, `DEV_TEAM_OFFICE_SETUP_CLI=0` o un `run` falso).
- **Dentro de herdr** (`HERDR_ENV=1`):
  - `dev-team-office` abre el **monitor**, no el juego;
  - cada `subagent_start` abre un pane con `follow` (`server/subpanes.js`);
  - los panes toman el tamaño del cliente de herdr conectado.
- **El servidor MCP** contesta en inglés (es para agentes). `join_office` es idempotente.
