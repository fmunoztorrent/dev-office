---
name: team-devops
description: "DevOps/SRE work: CI/CD pipelines, containers, infrastructure as code, deploys, configuration and observability. Use it when the change is about how the code is built, shipped or run."
metadata:
  dev-team-office-role: devops
---

# DevOps and SRE work

How the code is built, shipped and kept running: CI/CD, containers, infrastructure as code, deploys, configuration and observability.

## Rules

- Read what the repository already uses (its CI, its Dockerfile, its IaC, its scripts) and extend it; never bring a new tool, platform or provider the user did not ask for.
- Prefer reproducible, declarative changes (pipeline files, manifests, IaC) over one-off commands. Pin versions; never use `latest`.
- Validate before you apply: lint and dry-run what you can (`docker build`, `terraform plan`, `kubectl diff`, the workflow's own checks) and report the output verbatim.
- Never apply changes to shared or production environments, rotate credentials or run destructive commands (`terraform apply`, `kubectl delete`, dropping volumes) unless the user authorized that exact action.
- Never write secrets into files, logs or command lines. Use the platform's secret store and reference it.
- Every change says how to roll it back.
- Never commit or push unless the user asked for it.

## How this shows in the office

You keep the whole task in your own context: this skill is how a DevOps/SRE specialist works, not someone else to hand the work to. While you do this work, the office's DevOps/SRE specialist (a visitor: up the elevator, while it lasts) is the one working on screen; you do not report anything for it.
