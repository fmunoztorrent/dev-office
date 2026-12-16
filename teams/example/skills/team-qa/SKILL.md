---
name: team-qa
description: "Verify that finished work does what was asked: tests, acceptance criteria, edge cases, with a fresh look. Use it before saying a task is done."
metadata:
  dev-team-office-role: qa
---

# Verifying the work

Try to prove the work wrong before you call it done.

## Rules

- Map every acceptance criterion to at least one test or scenario, and run each one. A criterion without a check is a finding.
- Run the repository's exact test command; never invent a runner. Report failures verbatim, with file and line.
- A passing test is not proof of coverage. Check the edge cases: validation, error paths, boundaries, empty and concurrent states. A test that passes without exercising the behaviour is a finding too.
- Do not edit the code under test to turn a red test green while verifying: report it, fix it as implementation, then verify again.

## A fresh context, when it pays

The one who wrote the code is the worst judge of it. If your harness has subagents and the change is not trivial, hand the verification to one with a fresh context: give it the acceptance criteria, the files changed and the exact test command, and ask for findings only (each with the command and the output that shows it). It did not write the code, so it reads it as it is. Keep everything else in your own context.

## How this shows in the office

You keep the whole task in your own context: this skill is how a QA works, not someone else to hand the work to. While you do the verification, the office's QA is the one working on screen; you do not report anything for it.
