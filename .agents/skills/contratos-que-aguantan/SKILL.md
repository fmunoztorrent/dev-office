---
name: contratos-que-aguantan
description: Pasos para crear o cambiar un contrato de Dev Team Office sin dejar cabos sueltos. Úsalo SIEMPRE que agregues o cambies algo que se enchufa o que recibe datos de afuera, un SDK, un puerto, un verbo del kernel, un conector o fuente de datos, una ruta o un mensaje, un plugin, un motor, un tema o un personaje, y cuando te pidan revisar si un contrato es sólido.
---

# Contratos que aguantan

La regla, con un ejemplo en el código para cada pregunta, está en [docs/contracts.es.md](../../../docs/contracts.es.md). Esto es el orden en que se hace.

1. **Busca si ya existe.** Casi todo cabe en un contrato que ya está ([Cómo hacerla crecer](../../../docs/internals.es.md#cómo-hacerla-crecer)). Si falta un puerto, se crea general: sin nombrar a quien lo necesita.
2. **Escribe primero el contrato:** sus tipos (`index.d.ts`), su revisión y su documento. Después, quien lo cumple y quien lo usa.
3. **Contesta la tabla [Que aguante](../../../docs/contracts.es.md#que-aguante), pregunta por pregunta:** dañado, sin respuesta, de más, reiniciado, a medias, cambiado, permiso, gasto y de verdad. Una pregunta sin respuesta es trabajo que falta, no un detalle.
4. **Rómpelo antes que otro.** Suma su línea a `CONTRACTS` en `test/contracts.test.js`: prueba tu documento con cada pieza dañada. Un error sin capturar es una falla, aunque el caso parezca imposible.
5. **Pruébalo con la oficina entera,** no sólo con piezas de mentira: `startServer` en el puerto 0, con su base temporal.
6. **Si termina en pantalla,** el contrato trae su límite y su test, y sigue el skill `buen-diseno`: un botón, pocas preguntas y lo demás plegado.
7. **Cuando encuentres una falla, deja su salvaguarda** donde se repita sola: una línea en `CONTRACTS`, una fila en la tabla o un paso en un skill.

## Al revisar si algo es sólido

No contestes por lo que dice el documento: corre cada pregunta contra el código. Di qué probaste y cómo, qué falló y qué no pudiste probar.
