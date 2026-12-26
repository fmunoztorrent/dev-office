# Motores y temas

[English](engines.md) · **Español**

Lo que dibuja la oficina no es parte del juego: es un **agregado** que se instala y se enciende, como los [plugins](plugins.es.md). Hay dos tipos, cada uno en su carpeta con todo lo que necesita:

- Un **motor** dibuja la oficina entera: las salas, los muebles y la gente. Su carpeta está en `engines/<id>/`.
- Un **tema** dice quién es la gente de la oficina y cómo se ve. Su carpeta está en `themes/<id>/`.

Hay un motor y un tema encendidos a la vez: encender uno apaga el otro. El juego siempre tiene uno **base** de cada tipo, el pixel art de siempre, que **no se puede desinstalar**. El base dibuja cuando no hay otro encendido, y también cuando el que está encendido se desinstala, no carga o falla al dibujar.

## Los que vienen con la oficina

| Tipo | Id | Qué es |
|---|---|---|
| Motor | `canvas` | **El base.** La oficina en pixel art, en vista frontal y en cenital isométrica |
| Motor | `plan` | Un plano simple visto desde arriba. Es el de referencia del SDK: un motor nuevo puede partir de él |
| Motor | `blocks` | La oficina en bloques 3D, con WebGL y dos cámaras |
| Tema | `pixel` | **El base.** El equipo de siempre |
| Tema | `anime` | Un equipo de mujeres adultas al estilo del anime japonés. El motor base las dibuja así; `plan` y `blocks` dibujan a la misma gente a su manera |

## Encenderlos y apagarlos

En **⚙ › Plugins › Motores gráficos y estilos** eliges el motor y el estilo en uso, uno de cada uno, y cada tarjeta tiene su botón **Desinstalar** (o **Instalar**). ⚙ › General › El juego tiene la misma elección en dos listas, con los instalados. Desde la terminal:

```bash
dev-team-office engines                   # cuáles hay, y el que está encendido
dev-team-office engines on blocks
dev-team-office engines off               # de vuelta al base
dev-team-office engines uninstall blocks
dev-team-office engines install blocks    # venía con la oficina: vuelve
dev-team-office themes on anime           # los mismos comandos, para los temas
```

El cambio se ve en vivo en cada navegador abierto. `?renderer=<id>` en la dirección del juego dibuja sólo esa pantalla con otro motor instalado. El juego de la terminal sigue dibujando a su manera, con la gente del tema.

## Instalar los tuyos

`install` recibe una carpeta con su `engine.json` o su `theme.json`, la revisa y la copia a tu carpeta de datos (`~/.dev-team-office/engines/<id>` o `themes/<id>`):

```bash
dev-team-office engines install ~/Downloads/voxel
```

- **Instalarlo otra vez** con el mismo id actualiza la copia.
- **Desinstalar** borra la copia que hizo la oficina. Uno que viene con la oficina, o una carpeta que pusiste tú, sólo queda aparte: sus archivos siguen ahí y se puede volver a instalar.
- Nunca reemplaza a uno que viene con la oficina ni a una carpeta tuya. Una carpeta con enlaces simbólicos, o de más de 100 MB, se rechaza.

Un agregado es código que corre en la página del juego, con el mismo acceso que el juego: instala sólo los que te den confianza. La oficina nunca lo ejecuta; lee su manifiesto y le sirve sus archivos al navegador.

## Tus fuentes: un marketplace privado

Una **fuente** es un repositorio de git o una carpeta tuya con motores y temas adentro. Sirve para los que no son públicos: quien puede leer el repositorio puede agregarla, y nadie más los ve.

```bash
dev-team-office marketplace add usuario/mis-motores     # o https://…, git@…, o una carpeta
dev-team-office marketplace                             # tus fuentes y lo que trae cada una
dev-team-office engines install voxel                   # lo busca en tus fuentes
dev-team-office marketplace update                      # vuelve a leer los repositorios
dev-team-office marketplace remove mis-motores          # lo que instalaste desde ella queda
```

También están en **⚙ › Plugins › Tus fuentes**, con sus botones.

- **El acceso es el de tu git** (una llave SSH, tu gestor de credenciales). La oficina no pide claves, no guarda ninguna y rechaza una dirección que traiga una.
- **Nada pasa solo:** un motor se instala o se actualiza cuando tú lo dices, con la misma revisión que una carpeta. Cuando la fuente trae otra versión, se ve «hay una nueva».
- Los repositorios se copian en `marketplaces/`, en tu carpeta de datos. Una carpeta se lee donde está.

En la fuente, cada agregado va en `engines/<id>/` o `themes/<id>/`; una fuente también puede ser la carpeta de uno solo. Un `marketplace.json` en la raíz es opcional: le da nombre y dice cuáles ofrece.

```json
{ "name": "Mis motores", "description": "Los que todavía no publico", "engines": ["engines/voxel"], "themes": [] }
```

## La carpeta de un agregado

```
engines/voxel/              themes/noir/
  engine.json                 theme.json
  client/index.js             client/index.js     (opcional en un tema)
  assets/                     assets/
```

El nombre de la carpeta es su id. Al navegador sólo se le sirven `client/` y `assets/`. No importa nada del juego: lo que necesita le llega en `host.kit`, así que la misma carpeta funciona se instale desde donde se instale.

### El manifiesto

| Campo | Qué es |
|---|---|
| `id` | Minúsculas, dígitos y guiones (2 a 31), igual que su carpeta |
| `sdk` | La versión del SDK para la que fue escrito (hoy `1`) |
| `version` | Como `1.0.0`. Una versión nueva hace que el navegador cargue otra vez su código |
| `name`, `description` | Un texto, o uno por idioma: `{ "en": "…", "es": "…" }` |
| `icon`, `author`, `license`, `homepage`, `preview` | Opcionales. `preview` es una imagen en `assets/` |
| `views` | Motores: sus vistas, la primera es la de por defecto (la tecla `v` las recorre) |
| `context` | Motores, opcional: `2d`, `webgl` o `webgl2` |
| `overrides`, `look` | Motores, opcional: las partes de la interfaz que trae, y su hoja de estilos (abajo) |
| `cast` | Temas: quién es su gente (abajo) |

### Traer su propia interfaz

La interfaz base es la del pixel art: siempre está, no se desinstala, y **lo que ella tiene es lo que un motor puede reemplazar**. La lista vive en `public/interface.js` (`OVERRIDES`), y el motor dice en `overrides` qué partes trae:

| Parte | Qué cubre | Qué pone el motor |
|---|---|---|
| `controls` | La barra de abajo, el prompt, los botones y avisos de arriba | Los suyos, desde `host.ui.state().actions` |
| `status` | El contexto, la conexión, los modelos, en qué está cada quien | Lo que quiera mostrar de `host.ui.state()` |
| `attention` | El cartel de quién te espera | Tiene que mostrar `state().attention` |
| `hover` | El cartel junto al puntero | El suyo, o ninguno |
| `portraits` | Los retratos (la ficha, los ajustes) | `portrait(canvas, cfg, options)` en su instancia |
| `look` | Cómo se ven los diálogos y los ajustes, sin íconos en pixel art | Una hoja de estilos: `"look": "client/look.css"` |

El juego esconde lo suyo mientras ese motor dibuja y lo muestra otra vez apenas se apaga o falla. **Lo que nunca se reemplaza:** lo que dice y hace un diálogo, las respuestas que esperan tus agentes, los ajustes y el teclado. El motor los pide (`host.ui.run`) y el juego abre los suyos. Los detalles, en [Rendering](rendering.es.md#la-interfaz-del-motor).

### La gente de un tema

`cast` son datos planos, así que el servidor y la terminal también saben los nombres:

| Campo | Qué es |
|---|---|
| `team` | `manager`, `frontend`, `backend` y `qa`: el nombre, los colores (`shirt`, `pants`, `hair`, `skin`), `long`, `beard`, `glasses`, y lo que lea su propio dibujo |
| `visitors` | `devops` y `security` |
| `expert` | Cómo se ve un experto sin aspecto propio |
| `newcomers` | Los nombres de quienes entran por un rato |
| `everyone` | Lo que le impone a todos, personalices lo que personalices (anime: `{ "sex": "f", "beard": false }`) |

Lo que no diga se toma del equipo de siempre. Cada tema guarda sus propias personalizaciones (⚙ › Empresa › Personajes). Un tema sin `client/index.js` es sólo su elenco, dibujado a la manera del motor. Con él, además dibuja a la gente de los motores que usan un contexto 2D: ver [Rendering](rendering.es.md#los-temas).

## Escribir el tuyo

```bash
dev-team-office engines new voxel "Voxel"   # una carpeta que ya dibuja, en tu carpeta de datos
dev-team-office engines on voxel
dev-team-office engines check voxel         # contra el contrato
```

`themes new` y `themes check` hacen lo mismo con un tema. Lo que recibe y debe contestar un motor está en [Rendering](rendering.es.md). Después de editar el código, sube su `version` o recarga la página sin caché.
