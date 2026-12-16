---
name: team-backend
description: "Implement backend work (APIs, data, business logic, integrations, migrations) with TDD: RED, GREEN, REFACTOR. Use it when the change is on the server side."
metadata:
  dev-team-office-role: backend
---

# Backend work, with TDD

1. **RED**: write the failing test first. Run it and confirm it fails for the reason you expect, not by accident.
2. **GREEN**: write the minimum code that makes it pass. No speculative generality.
3. **REFACTOR**: clean up with the suite still green.

## Rules

- Run the repository's exact test command; never invent a runner. Report failures verbatim, with file and line.
- Stay inside what the task asked for. If it needs a file outside that scope, stop and ask.
- Write the smallest thing that works. Prefer the standard library and the existing dependencies over new code and new packages.
- Validate input and handle errors at the boundaries; those are never optional.
- Never commit or push unless the user asked for it.

## How this shows in the office

You keep the whole task in your own context: this skill is how a backend developer works, not someone else to hand the work to. While you do backend work, the office's backend is the one working on screen; you do not report anything for it.
