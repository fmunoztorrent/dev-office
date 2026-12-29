# Organizaciones

*[English](organizations.md)*

Una organización junta personajes y dice quién le responde a quién. Se arma en **Más › Organización**: ponle un nombre, agrega un personaje y elige su cargo y su jefe.

- **Tu personaje sigue siendo tuyo.** Entrar a una organización es sólo una relación: no lo copia, no lo mueve y no cambia lo que hace ni lo que le permitiste. Salir, o borrar la organización, sólo quita esa relación.
- **Puede estar en varias,** con un cargo distinto en cada una.
- **Si alguien sale,** quienes le respondían pasan a su jefe. Nadie puede quedar a cargo de alguien que está por encima suyo.
- **Si un personaje ya no está en la oficina,** su lugar queda marcado, y tú decides si lo sacas.

No es lo mismo que [tu empresa](company.es.md): la empresa son los departamentos y los repositorios donde se trabaja; una organización es quién es quién.

**Por ahora la jerarquía se ve y se guarda; todavía no reparte trabajo.** Está lista para eso: `chainOf` dice a quién sube algo, y `under` a quiénes tiene alguien a cargo.

## La API

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` · `POST` | `/v1/organizations` | Las que hay, cada una con `members` y su `tree`; o una nueva: `{ name }` |
| `GET` · `PATCH` · `DELETE` | `/v1/organizations/<id>` | Una; cambiarle el nombre; borrarla |
| `POST` | `/v1/organizations/<id>/members` | `{ character, title?, reportsTo? }`: entra alguien |
| `PATCH` · `DELETE` | `/v1/organizations/<id>/members/<personaje>` | Otro cargo u otro jefe; o sale |

`character` es el id de `GET /v1/characters`. Cada miembro trae `owner`, de quién es: hoy siempre tú, y sólo lo escribe la oficina, así que un personaje que traiga otra persona no necesitará otra forma. En vivo llega `{ type: "orgs" }` cuando algo cambia.

Las reglas están en [`server/domain/orgs.js`](../server/domain/orgs.js), y `checkOrg` revisa una organización que venga de afuera.
