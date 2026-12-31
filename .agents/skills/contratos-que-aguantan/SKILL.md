---
name: contratos-que-aguantan
description: Pasos para crear o cambiar un contrato de Dev Team Office sin dejar cabos sueltos. Úsalo SIEMPRE que agregues o cambies algo que se enchufa o que recibe datos de afuera, un SDK, un puerto, un verbo del kernel, un conector o fuente de datos, una ruta o un mensaje, un plugin, un motor, un tema o un personaje, siempre que un motor gráfico necesite algo del juego o al revés, y cuando te pidan revisar si un contrato es sólido.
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

## Entre quien dibuja y el juego, sólo el SDK

El juego sabe qué pasa; el motor sabe cómo se ve. Se hablan sólo por `public/sdk/`: la escena de ida, lo que tocaste de vuelta. Así se cambia de motor, o se suma uno, sin tocar el juego.

1. **¿De quién es?** Un dato, un diálogo, una lista de gente, un permiso o una respuesta a un agente es del juego, y sale igual en todos los motores. La cámara, las paredes, la luz, el movimiento y el lugar donde se muestra un diálogo son del motor. Si dudas: ¿haría falta igual con otro motor? Entonces es del juego.
2. **El motor no importa nada del juego,** ni lee su página, su base o su API. Todo le llega en `host` y en la escena.
3. **¿Le falta algo? El puerto va primero,** general y sin nombrar a quien lo pide: `buildScene` o `public/sdk/kit.js`, sus tipos en `index.d.ts`, `docs/rendering.md` y su test. Después, en otro paso, el motor que lo usa. Nunca un atajo «por ahora».
4. **El juego no pregunta qué motor hay.** Nada de `if (motor === …)`: pregunta qué sabe hacer (`overrides`, `views`, `fluid`).
5. **Cada lado aguanta que el otro sea de otra versión.** Un campo nuevo es opcional; el motor pregunta si está y sin él hace lo de siempre. Un botón que no conoce se muestra con su ícono y su nombre. Algo que cambia de significado sube `SCENE_VERSION`.
6. **Un personaje, un plugin o una pantalla nuevos no tocan ningún motor.** Si lo obligan, el contrato está mal: vuelve al paso 3.
7. **Compruébalo:** `node --import ./test/fixtures/isolate.mjs --test test/addons.test.js test/sdk.test.js test/scene.test.js test/interface.test.js`, `node scripts/check-renderer.mjs <carpeta del motor>`, y mira lo nuevo también con el motor base.

## Al revisar si algo es sólido

No contestes por lo que dice el documento: corre cada pregunta contra el código. Di qué probaste y cómo, qué falló y qué no pudiste probar.
