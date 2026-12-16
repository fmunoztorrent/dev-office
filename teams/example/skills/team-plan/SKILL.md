---
name: team-plan
description: "Plan a task before implementing it, in your own context: units of work, each with how it will be verified. Use it at the start of any task with more than one step."
metadata:
  dev-team-office-role: manager
---

# Planning the work

Plan before you write code, without leaving your context: the plan is yours, and so is the implementation.

## What you produce

- The task split into units. Each unit says what changes and its **verification**: the exact command or check that proves it is done.
- The files and symbols it touches, with the evidence you saw (read them; do not guess).
- The assumptions you had to make and what you could not find out.

## Rules

- Keep the plan in the harness's own todo list, one item per unit, and update it as you go.
- Order the units so each one can be checked on its own. If two must land together, say so.
- If a required input is missing (the acceptance criteria, the exact test command), ask instead of guessing.
- Do not split the work into subagents by role. Use a subagent only when it pays: a wide read-only search that would flood your context, research in parallel, or the independent verification at the end (see the `team-qa` skill). It brings back a summary, not its whole transcript.

## How this shows in the office

You keep the whole task in your own context: this skill is how a planner works, not someone else to hand the work to. While you do the planning, the office's manager is the one working on screen; you do not report anything for it.
