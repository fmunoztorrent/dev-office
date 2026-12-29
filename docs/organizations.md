# Organizations

*[Español](organizations.es.md)*

An organization puts characters together and says who reports to whom. It is made in **More › Organization**: give it a name, add a character and choose their title and their boss.

- **Your character is still yours.** Joining an organization is only a relation: it does not copy them, move them or change what they do or what you allowed them. Leaving, or deleting the organization, only takes that relation away.
- **They can be in several,** with a different title in each one.
- **When someone leaves,** whoever reported to them goes to their boss. Nobody can be in charge of someone above them.
- **When a character is no longer in the office,** their place stays, marked, and you decide whether to take them out.

It is not the same as [your company](company.md): the company is the departments and the repositories where work is done; an organization is who is who.

**For now the hierarchy is seen and kept; it does not hand out work yet.** It is ready for it: `chainOf` says who something goes up to, and `under` whom someone is in charge of.

## The API

| Method | Route | What it does |
|---|---|---|
| `GET` · `POST` | `/v1/organizations` | The ones there are, each with its `members` and its `tree`; or a new one: `{ name }` |
| `GET` · `PATCH` · `DELETE` | `/v1/organizations/<id>` | One; changing its name; deleting it |
| `POST` | `/v1/organizations/<id>/members` | `{ character, title?, reportsTo? }`: someone joins |
| `PATCH` · `DELETE` | `/v1/organizations/<id>/members/<character>` | Another title or another boss; or they leave |

`character` is the id in `GET /v1/characters`. Each member has an `owner`, whose they are: today always you, and only the office writes it, so a character somebody else brings will need no other shape. Live, `{ type: "orgs" }` arrives when something changes.

The rules are in [`server/domain/orgs.js`](../server/domain/orgs.js), and `checkOrg` looks at an organization that comes from outside.
