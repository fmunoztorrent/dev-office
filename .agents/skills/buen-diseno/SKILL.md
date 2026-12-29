---
name: buen-diseno
description: Protege la simplicidad y el buen diseño de la interfaz. Úsalo SIEMPRE que crees, cambies o revises algo que se ve (un botón, un diálogo, un formulario, una lista, un panel, estilos CSS, la vista en el celular) o un contrato que termina en pantalla (un personaje, un plugin, un motor), aunque el pedido sea funcional y no hable de diseño. Deja una acción clara por pantalla en vez de un montón de ajustes, cuida botones, espaciado y estilo, y mide el resultado antes de darlo por listo.
---

# Buen diseño en el frontend

Una pantalla que funciona pero se ve descuidada, o que pide entender demasiado, **no está lista**.

## Primero, simple

La regla para la gente está en [docs/contracts.es.md](../../../docs/contracts.es.md#que-sea-simple-de-usar); esto es cómo se cumple. **Un botón que hace algo es mejor que una lista de ajustes que hay que entender.** Antes de dibujar:

1. **Di LA acción de la pantalla en una frase** que empiece con un verbo: ése es el botón. Si salen dos, son dos pantallas, o una es secundaria.
2. **Haz la lista de lo que ibas a preguntar o mostrar** y pasa cada cosa por esto, en orden. Se queda con la primera que sirva:
   - ¿la oficina ya lo sabe, o lo puede deducir? → no se pregunta;
   - ¿casi todos contestarían lo mismo? → ése es su valor, y va plegado;
   - ¿se cambia una vez en la vida? → va en ⚙, no aquí;
   - ¿sólo la persona lo sabe? → se pregunta, a la vista. A lo más tres.
3. **Dibuja primero el celular.** Ahí se mira y se actúa: el botón principal a todo el ancho, pocos más, y el resto tras uno solo. Nada de configurar, dar permisos ni conectar cuentas: eso no se muestra ni se menciona (la excepción: contratar un personaje, con lo que le permites a la vista).
4. **Ordénala así:** qué es · qué recibes · el botón · qué pasó la última vez · «Cómo trabaja», plegado.
5. **Después de apretar, di qué pasó** en una línea, aunque no haya pasado nada. Lo que autorizas nunca va plegado cuando estás por autorizarlo.
6. **Léela como alguien que no programa.** Un id, un campo, un `$algo`, «loop» o «brief» a la vista es un error.

**Si la pieza la trae otra persona** (un personaje, un plugin, un motor), la simplicidad va en su contrato, no en su buena voluntad: la pieza dice qué hace y el juego la dibuja. Un campo nuevo en un SDK que termina en pantalla trae su límite y su test (`INTERFACE` en `character-sdk/index.js`, `PLACES` en `public/interface.js`). Si para agregar algo hay que subir un límite, lo que sobra es otra cosa.

## Antes de escribir

1. **Mira la pantalla como está hoy**, en celular y en computador, y dos pantallas vecinas. Lo nuevo tiene que parecer de la misma familia.
2. **Usa lo que ya existe:** las clases de botón (`.btn`, `.btn ghost`, `.s-mini`) y los tokens (`--r`, `--surface`, `--text-1`, `--font-ui`… en `public/style.css`; los de un motor, en su propia hoja). Un color, radio o tamaño escrito a mano sólo si no hay token.

## Botones

- **Tres tipos y no más:** el principal (con color), el secundario (claro) y el de sólo ícono. Las opciones que se eligen (chips) son iguales entre sí.
- **Un solo principal por pantalla o por tarjeta.** Lo que borra o termina algo nunca se ve como el principal.
- **Los del mismo tipo miden lo mismo:** alto, radio, letra y peso. Dos botones en una fila, el mismo alto.
- **Tamaño en el celular:** el principal, 48–50 px de alto y todo el ancho; los demás, al menos 40 px. Una ✕ o un lápiz sueltos también: 40 × 40.
- **El texto va centrado, entero y dice lo que hace** («Guardar en el archivo», no «OK»). Un ícono solo lleva `aria-label`.
- **Todos sus estados:** normal, encima, foco visible con el teclado, apretado, desactivado y esperando.

## Espaciado

- **Una escala:** 4, 8, 12, 16, 24. Entre cosas de un mismo grupo, 8–12; entre grupos, 16–24.
- **Nada pegado:** al menos 8 px entre un campo y su botón, un aviso y su campo, el encabezado y lo primero que sigue.
- **Todo parte en la misma línea:** el título, los textos, los campos y los botones comparten el margen izquierdo.
- **Lo vacío no ocupa lugar:** un mensaje de estado, una lista o una barra sin contenido se esconden (`:empty { display: none }`).

## Menos en pantalla

- **Una cosa, un solo lugar.** Dos íconos que abren lo mismo: sobra uno. Antes de quitarlo, comprueba que se sigue llegando por el otro.
- **No repitas en cada fila lo que se entiende una vez** («sin agente ahora» junto a «libre»).
- **Los ceros y las secciones vacías se esconden**, salvo que sean la invitación a empezar: una sola frase.
- **Los párrafos técnicos no van arriba de la acción.** Una línea; el detalle, donde se busca.
- **Quitar algo que hace una función lo decide quien pidió el cambio:** si no hay otro camino para llegar, pregunta.

## Un solo estilo

- **No mezcles estilos en una pantalla.** Si un motor trae su propia interfaz, nada de la del pixel art asoma en ella: ni letra, ni bordes, ni emoji de ícono; y al revés.
- **Cuidado con lo heredado:** la letra del pixel art necesita 19–20 px para leerse; con otra letra, ese tamaño queda enorme. Es lo primero que se cuela.
- **Contraste:** el texto se lee sobre su fondo (4,5:1), también los nombres de color sobre un panel oscuro.
- **Nada se corta ni se tapa:** un título largo usa dos líneas, un estado no se sale del borde, una barra fija no tapa lo que se desliza.

## Antes de decir «listo»

1. **Mide**, con la pantalla abierta: corre todo [`scripts/audit.js`](scripts/audit.js) en la página (la herramienta de JavaScript del navegador). Revisa el diálogo o la ficha abierta; para otra parte, `auditDesign('selector')`. Hazlo a **402 × 874** y a **1280 × 800**, en cada pantalla que tocaste.
2. **Mira la captura**, quieta (una a mitad de animación engaña), con datos y vacía. El revisor no ve si algo es feo, confuso o está de más: eso lo ves tú.
3. **Arregla la causa, no el caso:** si un botón está mal, casi siempre lo están todos los de su clase.
4. **Cada hallazgo se arregla o se explica.** No subas el límite del revisor para que calle; si es una falsa alarma, dilo.
5. **Muestra la captura final** y di qué no pudiste probar (un teléfono de verdad, por ejemplo).

Si el pedido obliga a romper una regla, no la rompas en silencio: dilo en una línea, con tu recomendación.

**Si lo que cambias está en otro repositorio,** lee también los skills de ese repositorio (`.claude/skills/`): lo que es propio de él está ahí, y nunca se copia aquí. Este skill sólo dice lo general.
