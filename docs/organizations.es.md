# Organizaciones

*[English](organizations.md)*

Una organización junta personas y personajes, y dice quién le responde a quién. Se arma en **Más › Organización**: ponle un nombre, agrega un personaje y elige su cargo y su jefe.

- **Tu personaje sigue siendo tuyo.** Entrar a una organización es sólo una relación: no lo copia, no lo mueve y no cambia lo que hace ni lo que le permitiste. Salir, o borrar la organización, sólo quita esa relación.
- **Puede estar en varias,** con un cargo distinto en cada una.
- **Si alguien sale,** quienes le respondían pasan a su jefe. Nadie puede quedar a cargo de alguien que está por encima suyo.
- **Si un personaje ya no está en la oficina,** su lugar queda marcado, y tú decides si lo sacas.

## Las personas, y qué ve cada una

Es como en la vida: eres una sola persona, con un trabajo donde le respondes a alguien, y además le ofreces lo tuyo a clientes o amigos. Cada relación ve sólo su parte. Al trabajo lo ordena esta página; a los demás, [sus invitaciones](guests.es.md).

En el organigrama también están **tú** y la gente de tu trabajo que [invitaste](my-offices.es.md), cada quien con su cargo y su jefe. Y la organización dice **qué proyectos son suyos** (**Proyectos de la organización**). El puesto decide lo que se ve de tu trabajo:

| Dónde está | Qué ve, en los proyectos de la organización |
|---|---|
| **Por encima de ti** (tu jefe, el jefe de tu jefe) | En qué trabajas ahora y en qué trabajaste, hasta 14 días: el título de cada cosa que les pediste a tus agentes |
| **Al lado o por debajo** | Qué proyectos se mueven ahora, sin decir en qué |
| **Fuera de la organización** | Nada |

- **Lo personal no está en ninguna organización,** y de lo que no está no se entera nadie, ni de que existe. Tampoco si estás en dos: cada jefe ve sólo la suya.
- **Cuenta desde que marcas el proyecto.** Lo de antes no se guarda ni se muestra, y al sacarlo se borra lo anotado.
- **Un proyecto es su carpeta,** con todo lo que hay adentro, y no su nombre: otro que después se llame igual no se comparte solo. Uno personal que esté dentro de uno del trabajo se registra aparte, y queda fuera.
- **Cuenta la carpeta donde lo pediste.** De un encargo a varios proyectos sólo se dice que existe, porque los nombra a todos.
- **Ves lo mismo que ven:** el organigrama dice qué ve cada persona, y en **Más › Invitar** está, línea por línea, lo que ve ahora.
- **Cambia al momento:** si mueves a alguien en el organigrama, o lo sacas, cambia lo que ve.
- **No ve** las conversaciones, los archivos ni los resultados. Lo que pida se hace [a puerta cerrada](guests.es.md#qué-no-puede-saber-de-ti).
- **Un jefe con varias personas a cargo** se conecta a la oficina de cada una desde **Mis oficinas**: cada quien muestra lo suyo.

No es lo mismo que [tu empresa](company.es.md): la empresa son los departamentos y los repositorios donde se trabaja; una organización es quién es quién.

**Por ahora la jerarquía se ve y se guarda; todavía no reparte trabajo.** Está lista para eso: `chainOf` dice a quién sube algo, y `under` a quiénes tiene alguien a cargo.

## La API

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` · `POST` | `/v1/organizations` | Las que hay, cada una con `members` y su `tree`, y `projects` y `people` que pueden estar en una; o una nueva: `{ name }` |
| `GET` · `PATCH` · `DELETE` | `/v1/organizations/<id>` | Una; cambiarle el nombre (`{ name }`) o sus proyectos (`{ projects: [id] }`); borrarla |
| `POST` | `/v1/organizations/<id>/members` | `{ character, title?, reportsTo? }`: entra alguien |
| `PATCH` · `DELETE` | `/v1/organizations/<id>/members/<personaje>` | Otro cargo u otro jefe; o sale |

`character` es el id de `GET /v1/characters`, `you` (tú) o `person:<invitación>` (alguien de tu trabajo). Cada miembro trae `owner`, de quién es, y sólo lo escribe la oficina, así que un personaje que traiga otra persona no necesitará otra forma. En vivo llega `{ type: "orgs" }` cuando algo cambia.

Las reglas están en [`server/domain/orgs.js`](../server/domain/orgs.js), y `checkOrg` revisa una organización que venga de afuera.
