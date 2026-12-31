# Documentation

**English** · [Español](README.es.md)

Dev Team Office shows your coding agents at work as a pixel-art development team, and hands them work. Start with the installation; the guides go deeper into each part.

## Start here

| Guide | What it covers |
|---|---|
| [Installation](installation.md) | Requirements, installing, connecting your agents, the first start, adding a project, updating and troubleshooting |
| [Usage](usage.md) | Day to day: the monitor, the log, the game's views, asking the team for something, the full CLI and the keys |

## Guides

| Guide | What it covers |
|---|---|
| [The office](the-office.md) | Who is who, what each character stands for, office life, the styles and the weather |
| [Getting work done](work.md) | Briefs, direct tasks, autonomy, the map room (orders, directives and the archive), sizing an order, the archive and loops |
| [The knowledge loop](curation.md) | The office's own memory: conclusions of the finished work, and the knowledge and guidelines it proposes when it is idle, for you to approve or discard |
| [The company](company.md) | Departments, repositories, components, projects, infrastructure, and the architecture map |
| [Characters that work for you](characters.md) | Creating someone by talking who watches something and tells you; what they may do, sharing them, and the character SDK |
| [3D bodies](bodies.md) | Bringing your own 3D model for a character: what the file must have, how to check it and how an engine draws it |
| [What each character can do](capabilities.md) | Everyone's card (what they can do, with which agent, what it starts from and what it leaves), putting them to work one after another from an app, and what each one works for |
| [Inviting people from outside](guests.md) | Letting someone without your office ask the characters you pick for things, with a link: what they may ask for, your yes, their limits and how it is reached from the internet |
| [My offices](my-offices.md) | Directing your office at work from yours, having your coworkers join, and using a character you are lent |
| [Your space](space.md) | Where what you make is kept, how you change the ones that come with the office, and how you make one from another |
| [Organizations](organizations.md) | Who reports to whom among your characters, who are still yours |
| [The screen of each character, your way](screens.md) | Moving, folding and hiding what a character shows you, by hand or in your words, and saying the blocks of yours |
| [Apps](apps.md) | What you open on your phone that is not a character: a few questions, your characters working one after another, and the result in the format you want |
| [Plugins](plugins.md) | Characters who bring a whole feature (the YouTube researcher): turning them on and off, where they work, and writing your own with the plugin SDK |
| [Engines and themes](engines.md) | What draws the office and how its people look, as add-ons: turning them on and off, installing and uninstalling them, and writing your own |
| [Data sources](sources.md) | The switch's cables: databases, REST APIs, commands, MCP servers and files, plugged in for the agents and the plugins; and the antenna, through which Claude Duet and remote sessions reach the office |
| [Settings](settings.md) | Every section of the settings area, and where everything is kept |
| [herdr](herdr.md) | The agent in a pane, and each subagent in its own |
| [E2E tests](e2e.md) | Your Playwright tests, watched as they run |

## Integrating

| Guide | What it covers |
|---|---|
| [Integrations](integrations.md) | What `setup` connects for each agent, and the ways in for other programs |
| [MCP server](mcp.md) | Every tool an agent can call |
| [HTTP API](api.md) | Every route, what it takes and what it answers |
| [Pipelines](pipelines.md) | Stages, gates and loops, run by the agent |
| [Events by role](events-by-role.md) | Which event moves which character |
| [Connecting a harness](connect-a-harness.md) | Bringing a new agent into the office |

## Contributing

| Guide | What it covers |
|---|---|
| [How it is built](internals.md) | The pieces, how an event travels through them, and the code map. Its layers, and where each new thing plugs in. |
| [Contracts](contracts.md) | What every part that plugs in has to keep: to hold, to be simple to use, and the steps before you push |
| [Rendering](rendering.md) | The renderer SDK: the scene, the interfaces between the game and whatever draws it, and how to add an engine |
| [Conventions](conventions.md) | Code, texts, tests and docs |
| [Contributing](../CONTRIBUTING.md) | Running it from source, the tests, and how a change gets in |

Also: the [changelog](../CHANGELOG.md), the [security policy](../SECURITY.md), the [code of conduct](../CODE_OF_CONDUCT.md) and [where to get help](../SUPPORT.md). Every document has its Spanish version next to it (`.es.md`).
