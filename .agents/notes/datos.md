# La base de datos y las carpetas

Léela entera antes de tocar: `server/store.js`, `server/migrations.js`, `server/paths.js`. Cada punto es algo que ya se rompió una vez o que el código no dice solo.

- **macOS:** `/tmp` es `/private/tmp`. Las rutas se comparan con `insideDir`/`realDir` (`server/paths.js`), nunca como texto.
- **Las migraciones de la base son posicionales** (`MIGRATIONS` en `server/migrations.js`, contadas por `PRAGMA user_version`): dos ramas que agregan una cada una usan el mismo número, y una base que pasó por las dos queda «al día» sin una tabla. Quien junta segundo pone la suya al final, escrita con `IF NOT EXISTS`. Al abrir, `schemaGaps` compara la base con lo que hacen las migraciones de una vacía y, si falta algo, `openStore` se niega con `err.dbSchema` (ver [docs/conventions.es.md](../../docs/conventions.es.md#las-migraciones-de-la-base)).
- **Sólo la oficina que inicia pone al día la base** (`openStore(file, { office: true })`, en `server/server.js`). Un comando o un MCP la actualiza sólo si nadie más la tiene abierta (`upgradeAlone`, que se lo pregunta a SQLite); si no, `err.dbInUse` y no cambia nada. Para decir algo en su idioma se usa `savedLanguage()`, que sólo lee: nunca `openStore()`. Y la oficina mira si su puerto está libre (`checkPort`) antes de abrirla.
