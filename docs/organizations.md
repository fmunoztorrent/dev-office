# Organizations

*[Español](organizations.es.md)*

An organization puts people and characters together and says who reports to whom. It is made in **More › Organization**: give it a name, add a character and choose their title and their boss.

- **Your character is still yours.** Joining an organization is only a relation: it does not copy them, move them or change what they do or what you allowed them. Leaving, or deleting the organization, only takes that relation away.
- **They can be in several,** with a different title in each one.
- **When someone leaves,** whoever reported to them goes to their boss. Nobody can be in charge of someone above them.
- **When a character is no longer in the office,** their place stays, marked, and you decide whether to take them out.

## The people, and what each one sees

It is like life: you are one person, with a job where you answer to someone, and you also offer what is yours to clients or friends. Each relation sees only its part. This page is about work; the rest is in [their invitations](guests.md).

In the chart there are also **you** and the people from your work you [invited](my-offices.md), each with their job title and their boss. And the organization says **which projects are its own** (**The organization's projects**). The place decides what is seen of your work:

| Where they are | What they see, in the organization's projects |
|---|---|
| **Above you** (your boss, your boss's boss) | What you work on now and what you worked on, up to 14 days: the title of each thing you asked your agents |
| **Next to you or below** | Which projects are moving now, not what in |
| **Out of the organization** | Nothing |

- **What is personal is in no organization,** and nobody learns of what is in none, not even that it exists. Nor if you are in two: each boss sees only theirs.
- **It counts from when you tick the project.** What came before is neither kept nor shown, and taking it out deletes what was written down.
- **A project is its folder,** with all that is inside, and not its name: another one that is later called the same is not shared by itself. A personal one that is inside one from work is registered on its own, and stays out.
- **What counts is the folder you asked in.** Of an order to several projects only that there is one is told, because it names them all.
- **You see the same they see:** the chart says what each person sees, and in **More › Invite** there is, line by line, what they see now.
- **It changes at once:** if you move someone in the chart, or take them out, what they see changes.
- **They do not see** the conversations, the files or the results. What they ask is done [behind closed doors](guests.md#what-they-cannot-learn-about-you).
- **A boss with several people under them** connects to each one's office from **My offices**: everyone shows their own.

It is not the same as [your company](company.md): the company is the departments and the repositories where work is done; an organization is who is who.

**For now the hierarchy is seen and kept; it does not hand out work yet.** It is ready for it: `chainOf` says who something goes up to, and `under` whom someone is in charge of.

## The API

| Method | Route | What it does |
|---|---|---|
| `GET` · `POST` | `/v1/organizations` | The ones there are, each with its `members` and its `tree`, and the `projects` and `people` that may be in one; or a new one: `{ name }` |
| `GET` · `PATCH` · `DELETE` | `/v1/organizations/<id>` | One; another name (`{ name }`) or its projects (`{ projects: [id] }`); deleting it |
| `POST` | `/v1/organizations/<id>/members` | `{ character, title?, reportsTo? }`: someone joins |
| `PATCH` · `DELETE` | `/v1/organizations/<id>/members/<character>` | Another title or another boss; or they leave |

`character` is the id in `GET /v1/characters`, `you`, or `person:<invitation>` (someone from your work). Each member has an `owner`, whose they are, and only the office writes it, so a character somebody else brings will need no other shape. Live, `{ type: "orgs" }` arrives when something changes.

The rules are in [`server/domain/orgs.js`](../server/domain/orgs.js), and `checkOrg` looks at an organization that comes from outside.
