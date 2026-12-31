# Apps

[English](apps.md) · **Español** · [Documentación](README.es.md)

Una app es algo que abres en el celular y que **no es un personaje**: contestas unas preguntas, aprietas un botón y recibes un resultado en el formato que quieres. Por detrás pueden trabajar uno o varios de tus personajes, uno después de otro.

| | Un personaje | Una app |
|---|---|---|
| Está en la oficina | Sí, con su escritorio | No |
| Parte sola | Puede (la hora, algo nuevo) | Nunca: aprietas su botón |
| Tiene código | Puede ([plugins](plugins.es.md)) | No. Lo que pide código lo hace un personaje al que se lo encarga |

## Usar una

Más › **Apps** 📱. Con la oficina vienen dos: *Qué me espera* y *Pedido al equipo*.

1. **Dale permiso.** La primera vez dice qué hace y qué necesita. Encenderla permite eso y nada más.
2. **Contesta y aprieta su botón.** Puedes cerrarla: sigue sola.
3. **Te avisa** cuando necesita tu sí, cuando un personaje tiene una pregunta y cuando el resultado está listo.

Si un paso falla, lo hecho se conserva y sigues desde ahí. Un pedido que se estaba enviando cuando se cerró la oficina no se manda dos veces: la app se detiene y lo dice.

## Crear una

Apps › **Crear una app**, y cuéntalo: qué le vas a dar, quiénes trabajan y cómo quieres el resultado.

> Le doy un tema, Lupe lo investiga, Tomás escribe la publicación y me la muestras antes de guardarla.

La oficina muestra qué hace y qué le permitirías, antes de encenderla. Si nadie sabe hacer una parte, dice qué personaje hay que crear primero. Después se cambia conversando (en el computador). Una que vino con la oficina nunca se pisa: tus cambios van encima, y *Dejarla como venía* los quita.

## La receta

Una app es JSON, y la revisa `checkApp` (`character-sdk/app.js`). `GET /v1/apps/sdk` entrega la referencia completa.

```json
{
  "sdk": 1, "id": "topic-to-post", "version": "1.0.0", "icon": "✍️",
  "name": "Del tema a la publicación", "action": "Escribirla",
  "asks": [{ "id": "topic", "type": "text", "label": "¿Sobre qué?" }],
  "does": [
    { "do": "ask", "to": "crew:lupe", "text": "Investiga {topic}" },
    { "do": "check", "text": "¿Sigo con esto?" },
    { "do": "write", "ask": "Una publicación corta con esto:\n{last}" }
  ],
  "gives": { "as": "text", "like": "tres párrafos, sin hashtags" }
}
```

- **`asks`**: `text`, `long`, `number`, `date` o `choice`. Hasta tres obligatorias; las demás traen su `value` o son `optional`, y quedan plegadas.
- **`does`**: los pasos, en orden. `{topic}` es una respuesta y `{last}`, lo que dejó el paso anterior. `when` se salta un paso.
- **`gives`**: `text`, `list` o `table`. Con `fields`, cada valor se revisa según su tipo; un enlace que no es `https` queda afuera. Si el resultado no se puede poner en el formato, lo recibes como lo entregaron, y la app lo dice.

| Paso | Qué hace | Qué le permites |
|---|---|---|
| `ask` | Le pide trabajo a un personaje | Ese personaje |
| `write` | Escribe el modelo de la oficina | El modelo |
| `read` · `office` · `search` | Una fuente, el estado de la oficina, el archivo | Cada uno |
| `keep` · `first` | Filtra y recorta una lista | Nada |
| `check` | Te lo muestra y espera | Nada |
| `save` | Lo guarda en el archivo | Guardar |
| `team` | Trabajo para el equipo, **después de que lo leas** | Dar trabajo |

## Desde otro programa

```bash
curl -X POST http://127.0.0.1:4317/v1/apps/topic-to-post/run -H 'content-type: application/json' -d '{"answers":{"topic":"gatos"}}'
curl http://127.0.0.1:4317/v1/app-runs/<id>     # su estado, sus pasos y, al final, su resultado
```

Quien mira recibe `{ type: "apps" }` y `{ type: "app-run", run }`.

## Límites

- Los pasos van uno después de otro, nunca a la vez.
- Una app no parte sola, y las [personas de afuera](guests.es.md) no pueden usarla.
- 60 apps, 12 pasos y 3 en marcha a la vez en cada app.
- Las reglas están en `server/domain/apps.js`, sobre puertos: se cambia dónde se guarda o quién hace el trabajo sin tocarlas.
