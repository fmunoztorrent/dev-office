# El loop de conocimiento

La oficina cuida su propia memoria. Cuando está **libre** — nadie trabaja, no hay ningún encargo abierto y
nadie te espera — mira lo que ha aprendido y propone cosas para guardar. Tú apruebas o descartas cada
propuesta; una descartada no se vuelve a pedir.

Aquí la oficina también es el frontend: propone, tú decides, y sólo entonces guarda algo.

## Las dos piezas

**La bitácora de trabajo (conclusiones).** Cada vez que termina una tarea o un pipeline, la oficina escribe
una *conclusión*: qué se pidió, cómo terminó y qué se aprendió. Al loop nunca le llega la cascada de
instrucciones sueltas, sólo estas conclusiones.

**Las propuestas.** Cada pocos minutos (30 por defecto), cuando la oficina está libre, el loop lee las
conclusiones y los vacíos del archivo (lo que los agentes buscaron y no encontraron) y propone:

| Tipo | En qué se convierte al aprobarla |
|---|---|
| nota · decisión · documento · término | Una entrada de conocimiento en el archivo |
| directriz | Una indicación que se suma a los estándares de la empresa, de un departamento o de un proyecto |

Una falla se propone (como nota) sólo cuando la misma ocurrió al menos dos veces en un proyecto. Las que no son culpa del trabajo (la oficina se cerró, el agente no tenía la sesión iniciada o saldo) nunca se leen.

Las propuestas aparecen en el chip **📥** del HUD. Cada una tiene **✔ Guardar** y **✖ Descartar** (y
*Guardar todas* / *Descartar todas*).

## Aprobar, descartar, y no volver a pedir

- **Aprobar** la guarda: una entrada de conocimiento al archivo, o una directriz a las indicaciones.
- **Descartar** la marca descartada. Cada propuesta tiene una *huella* (su tipo, destino y título): la
  misma idea no se vuelve a proponer, ni aunque el modelo la diga después con otras palabras.

Una propuesta también se salta cuando el archivo ya tiene ese conocimiento.

## Cómo propone

- **Por reglas** (sin modelo): un vacío que se repite bastantes veces (`curation.minGaps`, 2 por defecto)
  se vuelve una propuesta de *documento*; una tarea terminada en fallo, una *nota* con lo que salió mal.
- **Con el modelo** (`curation.useModel`, encendido por defecto): el modelo de inteligencia (⚙ ›
  Modelos) lee las mismas conclusiones y vacíos y propone entradas completas — su título, su cuerpo y
  a dónde van.

## Ajustes

`dev-team-office config`:

| Clave | Qué es |
|---|---|
| `curation.enabled` | el loop, encendido o apagado |
| `curation.interval` | minutos entre miradas (5–1440; 30 por defecto) |
| `curation.useModel` | el modelo también propone (apagado: sólo reglas) |
| `curation.minGaps` | cuántas veces debe repetirse un vacío antes de proponerlo |

## Dónde viven los datos

- `work_log`: las conclusiones del trabajo terminado (el insumo del loop).
- `suggestions`: una fila por propuesta, con su `fingerprint`, su `status` (`pending`, `approved`,
  `discarded`) y, para una descartada, la huella que evita que se vuelva a pedir.

Ambas van en **⚙ › Sistema › Respaldo › ⟲ Empezar de cero › La actividad**.
