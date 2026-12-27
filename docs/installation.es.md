# Instalación e inicialización en un entorno nuevo

[English](installation.md) · **Español**

Esta guía sirve para una máquina en la que todavía no está Dev Team Office. Al final tienes la oficina corriendo, tus agentes conectados y tu proyecto en el juego.

## 1. Lo que necesitas

| Qué | Para qué | ¿Obligatorio? |
|---|---|---|
| **Node.js ≥ 22.13** (macOS o Linux) | La oficina, su base SQLite (`node:sqlite`) y su WebSocket. No tiene otras dependencias | Sí |
| Un agente de código: **Pi**, **Claude Code**, **OpenCode** o **Codex** (también Gemini CLI o Cursor, sólo con MCP) | Hace el trabajo. La oficina lo dibuja y le manda tareas | Sí, al menos uno |
| **[herdr](https://herdr.dev)** | Cada agente y cada subagente en su propio pane, con el monitor de actividad al lado | No, pero es la forma recomendada |
| Una terminal con *truecolor* (iTerm2, Ghostty, WezTerm, Kitty, VS Code) | El juego en la terminal se ve mejor | No |

Para comprobar Node:

```bash
node -v
```

Con **Pi** y **gentle-pi** se necesita Pi ≥ 1.2. Las versiones anteriores no cargan gentle-pi 4.x.

### El login de tu agente

La oficina no usa ningún modelo: el trabajo lo hace tu agente, con su propio login. Sin él la oficina igual muestra las sesiones del agente, pero el agente no puede hacer nada.

| Agente | Cómo iniciar sesión |
|---|---|
| Claude Code | Abre `claude` y corre `/login` |
| Pi | Abre `pi`, corre `/login` (o define la API key de tu proveedor) y elige un modelo con `/model` |
| OpenCode | Sus modelos gratuitos funcionan tal como se instala; `opencode auth login` agrega tus propios proveedores |
| Codex | `codex login` |

## 2. Instalar

La forma recomendada es el instalador de una línea:

```bash
curl -fsSL https://raw.githubusercontent.com/fmunoztorrent/dev-office/main/install.sh | sh
```

Al terminar tienes:

- **la versión más nueva (el tag de versión más alto, o `main` si ya trae una versión más nueva)** de la oficina en `~/.dev-team-office/app`. Su primera línea dice cuál (`Downloading fmunoztorrent/dev-office@v0.9.0…`), así que todos los que instalan reciben la misma versión;
- **el comando** `dev-team-office` en `~/.local/bin`;
- **tus agentes conectados**, porque el instalador corre `dev-team-office setup` (ver el paso 3).

**La única pregunta.** Si `~/.local/bin` no está en tu `PATH` (un Mac nuevo no lo tiene), el instalador ofrece agregarlo al perfil de tu shell. Aprieta Enter para aceptar y **abre una terminal nueva**: ésa encuentra `dev-team-office`. En la terminal donde instalaste, `~/.local/bin/dev-team-office` funciona de inmediato.

| Tu shell | El perfil que usa |
|---|---|
| zsh (la de macOS) | `~/.zshrc` |
| bash en macOS · en Linux | `~/.bash_profile` · `~/.bashrc` |
| fish | `~/.config/fish/conf.d/dev-team-office.fish` |
| cualquier otra | `~/.profile` |

Es una sola línea marcada, y `dev-team-office uninstall` la quita.

Si algo falla en el camino, el instalador dice `the install did not finish` y sale con error. Nunca termina como si hubiera funcionado. El mismo comando se puede correr de nuevo siempre.

Otras formas:

| Cómo | Comando |
|---|---|
| Con npm | `npm install -g github:fmunoztorrent/dev-office && dev-team-office setup` |
| Desde el código (para contribuir) | `git clone https://github.com/fmunoztorrent/dev-office && cd dev-office && node bin/dev-team-office.js setup` |
| Probarla sin instalar | `npx github:fmunoztorrent/dev-office` |
| Plugin de Claude Code | `/plugin marketplace add fmunoztorrent/dev-office` y `/plugin install dev-team-office@dev-office` |

El instalador acepta estas variables:

- `DEV_TEAM_OFFICE_BIN_DIR`: dónde va el comando.
- `DEV_TEAM_OFFICE_REF`: qué tag o rama instalar. Por defecto, la versión más nueva (el tag de versión más alto, o `main` si su versión es más nueva: una versión cuyo tag todavía no está); `main` es el código más nuevo: `curl -fsSL … | DEV_TEAM_OFFICE_REF=main sh`.
- `DEV_TEAM_OFFICE_NO_SETUP=1`: sólo instala, sin conectar los agentes.
- `DEV_TEAM_OFFICE_MODIFY_PATH=1`: agrega `~/.local/bin` al perfil de tu shell sin preguntar; `0` no lo toca nunca.
- `DEV_TEAM_OFFICE_SOURCE`: una carpeta local o un `.tar.gz` para instalar en vez de descargar (para probar un checkout).
- `DEV_TEAM_OFFICE_REPO`: el `dueño/repo` de GitHub de donde descargar (un fork).

## 3. Conectar los agentes (`setup`)

```bash
dev-team-office setup --dry-run   # qué haría, sin tocar nada
dev-team-office setup             # lo hace
```

`setup` busca cada agente por su comando o por su carpeta de configuración y le deja lo suyo:

- **Claude Code:** los hooks, el servidor MCP y los skills.
- **Codex:** los hooks, el MCP y los skills. La primera vez, confía en los hooks nuevos con `/hooks`.
- **OpenCode:** el plugin, el MCP y los skills.
- **Pi:** la extensión, el MCP (`~/.pi/agent/mcp.json`) y los skills.
- **Gemini CLI y Cursor:** el MCP.

Antes de tocar un archivo de configuración, `setup` lo respalda en `<archivo>.dev-team-office.bak` y agrega sus entradas junto a las tuyas. Se puede repetir sin problemas. Con `--only pi,claude` conecta sólo esos.

Para revisar que todo quedó bien:

```bash
dev-team-office doctor
```

`doctor` revisa Node, el lanzador, la oficina y cada agente, y dice qué arreglar.

## 4. Primer arranque

Elige el flujo que te acomode. Todos usan la misma oficina, en `http://127.0.0.1:4317`.

### A. Con herdr (recomendado)

1. Entra a herdr en tu proyecto:

   ```bash
   cd ~/ruta/de/tu/proyecto && herdr
   ```

2. En el pane, levanta la oficina:

   ```bash
   dev-team-office
   ```

   Dentro de herdr la terminal **no abre el juego**: muestra el **monitor de actividad**. Ahí ves cuántos agentes y subagentes corren, en qué está cada uno, quién del equipo trabaja y la bitácora. Tu agente (el de la carpeta) se abre en un pane a la derecha.

3. Pídele algo a tu agente en su pane, o desde el juego en el navegador (`o` en el monitor, y después `t` o clic en la pizarra). Cada subagente que lance se abre en **su propio pane**, debajo del agente, y se cierra solo al terminar.

Si la oficina ya está corriendo en otro lado, `dev-team-office monitor` abre el monitor conectado a ella.

### B. Sin herdr

```bash
dev-team-office
```

La terminal muestra la bitácora. `g` abre el juego en la misma terminal y `o` lo abre en el navegador.

### C. Con Pi, sin levantar nada a mano

Abre `pi` en tu proyecto. La extensión hace lo demás: levanta la oficina en segundo plano si no está corriendo, registra el proyecto y te dice la URL. Dentro de Pi:

- `/office` repite todo eso y te muestra qué personaje hace cada subagente;
- `/office open` abre el juego en el navegador.

### D. Con el plugin de Claude Code

Pídele a Claude que se sume a la oficina, o usa el comando que trae el servidor MCP:

```text
/mcp__dev-team-office__join
```

## 5. Sumar un proyecto al juego

Sirve cualquier carpeta, con cualquier agente: un repositorio que ya trae sus subagentes (en `.claude/agents/`, `.pi/agents/`, `.opencode/agents/` o `.codex/agents/`) o uno recién creado que no trae ninguno. Para sumarla:

1. Entra a la carpeta y abre herdr (`herdr`).
2. Abre tu agente (`pi`, `claude`, `opencode`…).
3. Súmalo al juego con un solo comando, según tu agente:

| Desde | Comando |
|---|---|
| Claude Code (o cualquier cliente MCP que muestre los prompts como comandos) | `/mcp__dev-team-office__join` (opcional: con la oficina, `office: Pagos`) |
| Cualquier agente con MCP | Pídele: «súmate a la oficina» (usa la herramienta `join_office`) |
| Pi | `/office` |
| La terminal | `dev-team-office join` (o `dev-team-office join --agent pi --office Pagos`) |

En un solo paso, esto:

- levanta la oficina si no está corriendo;
- registra la raíz del repositorio con tu agente (si ya estaba registrada, no la duplica);
- si a tu agente **le faltan roles** (o no trae subagentes), le completa el equipo con el **de la oficina**, en el proyecto (ver abajo);
- detecta los subagentes de la carpeta y te dice qué personaje hace cada uno.

El personaje de cada subagente sale, en este orden, de:

1. su `role:` declarado (`role: qa` en el frontmatter, o `role = "qa"` en el TOML de Codex);
2. su nombre (`qa`, `architect`, `sdd-apply`…);
3. su descripción («Runs the e2e tests» → QA).

Los que no calzan con nada se listan para que les agregues `role:`. Desde ese momento, cada sesión que trabaje en esa carpeta ya sabe qué subagente es qué personaje, aunque su agente no lo diga.

### Si tu agente no trae equipo: el equipo como skills

Cada personaje es **un tipo de trabajo**, no un agente aparte: planificar, backend, frontend, QA, DevOps, seguridad. La oficina muestra a quien estaría haciendo lo que el agente hace ahora (sus archivos, sus comandos, sus herramientas), así que **un agente que hace toda la tarea con su propio contexto** ya hace salir a cada personaje a su turno. Así se usan hoy los agentes: un contexto compartido por toda la tarea, skills para el conocimiento especializado, y subagentes sólo donde convienen (una búsqueda amplia de sólo lectura, investigar en paralelo, una verificación independiente con contexto limpio). Dividir una tarea en subagentes por rol cuesta contexto y tokens, y la oficina no lo pide.

Por eso `join` le da a tu agente el equipo de la oficina **como skills**, en el proyecto. Mira qué roles cubren los subagentes propios de tu agente (en el proyecto y en tu carpeta de usuario: `~/.claude/agents`, `~/.pi/agent/agents`…); esos se respetan. Los roles que falten reciben su skill; si no trae ninguno, recibe las seis:

| Skill | Personaje | Para qué es |
|---|---|---|
| `team-plan` | Marco (Manager) | Planificar antes de implementar: unidades de trabajo, cada una con su verificación |
| `team-backend` | Diego (Backend) | Trabajo de backend con TDD |
| `team-frontend` | Lucía (Frontend) | Trabajo de interfaz con TDD, todos sus estados y accesibilidad |
| `team-qa` | Andrés (QA) | Verificar el trabajo terminado; con un subagente de contexto limpio cuando conviene |
| `team-devops` | Rafa (DevOps/SRE, de visita) | CI/CD, contenedores, infraestructura y despliegues; nunca aplica en ambientes compartidos sin tu OK |
| `team-security` | Inés (Seguridad, de visita) | Revisión de seguridad con severidad y evidencia; sólo lee |

Cuando el agente carga una (la herramienta de skills de Claude Code y de OpenCode, o leer su `SKILL.md` en Pi y Codex), su personaje es el que trabaja, en la sesión principal. Los dos especialistas de visita sólo van a un proyecto cuyo equipo es el de la oficina; Rafa e Inés igual suben a la oficina cuando el trabajo del agente es suyo.

| Agente | Dónde | ¿Hay que reiniciarlo? |
|---|---|---|
| Claude Code | `.claude/skills/<nombre>/SKILL.md` | Sí, si la carpeta `.claude/skills` no existía (`claude --continue` sigue la conversación) |
| OpenCode | `.opencode/skills/<nombre>/SKILL.md` | Sí |
| Pi | `.pi/skills/<nombre>/SKILL.md` | `/reload` |
| Codex | `.agents/skills/<nombre>/SKILL.md` | Abre una sesión nueva |

Son archivos tuyos: cámbialos, súbelos al repositorio o bórralos. `join` no pisa una skill que ya existe y, con todos los roles cubiertos, no instala nada. Para otro pack: `dev-team-office join --team <pack>`; para ninguno: `--no-team`. A mano, en cualquier agente:

```bash
dev-team-office team skills --agent claude --project .
```

**Antes de esta versión, `join` instalaba un subagente por rol** (`ex-architect`, `ex-backend`…). Ya no cuentan como que cubren un rol, y `join` te avisa si siguen ahí; nunca los borra. Para quitar los que no cambiaste:

```bash
dev-team-office team remove --agent claude --project .
```

Si de verdad quieres el equipo como subagentes, uno por rol, `dev-team-office team install example --agent claude --project .` todavía los instala.

## 6. Comprobar que funciona

```bash
dev-team-office status      # ¿corre? versión, puerto y socket
dev-team-office demo --pi   # una sesión de ejemplo: el equipo se mueve
```

En el navegador, `http://127.0.0.1:4317` muestra la oficina. Dos atajos útiles:

- **⚙ › General** elige el idioma, la zona horaria, la **ciudad** (para el clima, el sol y la luna: una zona horaria abarca muchas ciudades), y **⚙ › General**, la **vista**: la **frontal** de siempre o la **cenital (isométrica)**. También se cambia con el botón ◇ o con `v`.
- **⚙ › Repositorios** muestra lo que quedó registrado.

Si un agente instalado en tu máquina no está conectado (le falta su integración o sus hooks), la oficina lo dice al arrancar y arriba en el juego, con el comando que lo conecta (`dev-team-office setup --only <agente>`); hasta entonces su trabajo no se ve.

## 7. Dónde queda cada cosa

| Qué | Dónde |
|---|---|
| La base (oficinas, agentes, ajustes, historial) | `~/.dev-team-office/office.db` (o `DEV_TEAM_OFFICE_DB`) |
| El socket Unix (sólo tu usuario) | `~/.dev-team-office/office.sock` |
| La bitácora de una oficina que levantó un agente | `~/.dev-team-office/office.log` |
| El lanzador estable que usan los hooks y el MCP | `~/.dev-team-office/bin/dev-team-office` |
| La librería que usan las integraciones | `~/.dev-team-office/lib/` |

## Actualizar y desinstalar

```bash
dev-team-office update                 # o el mismo curl de arriba
dev-team-office uninstall              # quita lo que agregó setup (y la línea del PATH) y restaura tus archivos
dev-team-office uninstall --purge      # además borra ~/.dev-team-office (tu base incluida)
```

`update` nunca baja de versión: avisa cuando ya tienes la versión más nueva, y solo instala una más vieja si defines `DEV_TEAM_OFFICE_REF`.

Una oficina que sigue corriendo mantiene el código con que arrancó, así que después de instalar `update` (y el `curl`) la reinicia: la que está en segundo plano (la que inició Pi, el MCP o `dev-team-office start`) vuelve sola con la versión nueva, y el juego abierto en el navegador se recarga; la que está abierta en una terminal se cierra, para abrirla otra vez ahí con `dev-team-office`. Abrir un `dev-team-office` más nuevo también reemplaza una oficina más vieja que siga corriendo. Mientras no se reinicie, ningún comando cambia sus datos: el que necesita los de la versión nueva lo dice y te pide reiniciarla. A mano:

```bash
dev-team-office start      # la oficina en segundo plano
dev-team-office stop       # la detiene (en segundo plano o en una terminal)
dev-team-office restart    # la detiene y la vuelve a iniciar con el código instalado
```

En un clon de git (el comando corre tu checkout), `update` hace `git pull --ff-only` (nunca un merge ni un rebase de tu trabajo), corre `setup` para que tus agentes reciban los hooks, la extensión y las skills nuevas, y reinicia la oficina si el código cambió. Con cambios locales o en otra rama lo dice y te lo deja a ti.

De cualquiera de las dos formas, `update` termina con `setup`, así que las skills de la oficina son las de esta versión: cada una reemplazada entera, las que ya no trae quitadas, y nunca una carpeta que no sea de la oficina. Con el plugin de Claude Code, además actualiza el plugin desde su marketplace (reinicia Claude Code para usarlo); sin la CLI de Claude Code te dice los dos comandos.

## Si algo no anda

| Síntoma | Qué hacer |
|---|---|
| `dev-team-office: command not found` | Abre una terminal nueva: el instalador agregó `~/.local/bin` al perfil de tu shell. Si dijiste que no, agrégale `export PATH="$HOME/.local/bin:$PATH"`, o usa `~/.local/bin/dev-team-office` |
| `the install did not finish` | Las líneas de arriba dicen qué falló (sin Node ≥ 22.13, sin red…). Corrígelo y corre el mismo comando de nuevo |
| El agente se conecta pero no hace nada | No tiene login o no tiene modelo: ver [El login de tu agente](#el-login-de-tu-agente) |
| El puerto 4317 está ocupado | `dev-team-office --port 4318`, o `DEV_TEAM_OFFICE_PORT=4318` |
| Pi no muestra nada | `dev-team-office doctor`; revisa que la extensión esté en `~/.pi/agent/extensions/` y que Pi sea ≥ 1.2 si usas gentle-pi |
| Claude Code (en la terminal, o en la pestaña Code de la app de escritorio de Claude) no aparece | `dev-team-office doctor`; si dice que a Claude Code le falta algo, `dev-team-office setup --only claude-code`. La app de escritorio lee el mismo `~/.claude/settings.json`: conectado, sus sesiones también aparecen |
| Codex no reporta | Confía en los hooks nuevos con `/hooks` |
| Los subagentes salen con el personaje equivocado | Agrega `role: <rol>` a su archivo (`manager`, `backend`, `frontend`, `qa`, `devops`, `security`) y vuelve a correr `join` |
| Dentro de herdr no se abren panes por subagente | ⚙ › Terminal › «Cada subagente en su pane», o `dev-team-office config herdr.subagents on` |
