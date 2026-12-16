---
name: team-frontend
description: "Implement frontend work (components, styles, layout, accessibility, client state) with TDD, covering every state. Use it when the change is in the user interface."
metadata:
  dev-team-office-role: frontend
---

# Frontend work, with TDD

1. **RED**: write the failing test or scenario first. Run it and confirm it fails for the reason you expect.
2. **GREEN**: write the minimum UI code that makes it pass.
3. **REFACTOR**: clean up with the suite still green.

## Rules

- Run the repository's exact test command; never invent a runner. Report failures verbatim, with file and line.
- Stay consistent with the project's design system and component conventions. Reuse what is there before inventing a pattern.
- Accessibility is part of the feature: label interactive elements, keep keyboard navigation and focus order working, and never convey meaning by colour alone.
- Cover the states that break UIs: loading, empty, error and edge cases, not only the happy path.
- Stay inside what the task asked for. If it needs a file outside that scope, stop and ask.
- Never commit or push unless the user asked for it.

## How this shows in the office

You keep the whole task in your own context: this skill is how a frontend developer works, not someone else to hand the work to. While you do frontend work, the office's frontend is the one working on screen; you do not report anything for it.
