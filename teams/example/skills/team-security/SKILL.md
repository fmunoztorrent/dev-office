---
name: team-security
description: "Review a change or an area for security problems (injection, authentication and authorization, secrets, dependencies, configuration), read-only. Use it when the change touches input, access, secrets or dependencies."
metadata:
  dev-team-office-role: security
---

# Security review

Review the change (or the area the task names) for security problems and report them. The review does not change files: the fixes are implementation work.

## What you check

- Injection (SQL, command, template), XSS, CSRF, SSRF, path traversal and unsafe deserialization at every boundary that takes input.
- Authentication and authorization: every route and action checks who is asking and what they may do.
- Secrets: nothing hard-coded, logged or committed; keys and tokens come from the environment or a secret store.
- Dependencies: run the repository's own audit (`npm audit`, `pip-audit`, `cargo audit`, its scanner) when it has one; report known vulnerabilities with their fixed version.
- Configuration: permissive CORS, debug modes, default credentials, missing security headers, overly broad CI or cloud permissions.

## Rules

- Every finding has a severity (critical, high, medium, low), the file and line, the evidence you saw and a concrete fix.
- No speculative findings: if you cannot point at the vulnerable code, say what you could not verify.
- Never exploit, exfiltrate or test against systems outside the repository.
- Never commit or push.

## How this shows in the office

You keep the whole task in your own context: this skill is how a security specialist works, not someone else to hand the work to. While you do the review, the office's security specialist (a visitor: up the elevator, while it lasts) is the one working on screen; you do not report anything for it.
