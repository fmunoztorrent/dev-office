# The knowledge loop

The office keeps its own memory. While it is **idle** — nobody is working, no brief is open and no one
waits for you — it looks at what it has learned and proposes things to keep. You approve or discard each
proposal; a discarded one is never asked again.

The loop is the office being the frontend here too: it proposes, you decide, and only then does it save
anything.

## The two pieces

**The work log (conclusions).** Every time a task or a pipeline run ends, the office writes one
*conclusion*: what was asked, how it ended and what was learned. It never feeds the raw stream of
instructions to the loop — only these conclusions.

**The proposals.** Every few minutes (30 by default), when the office is idle, the loop reads the
conclusions and the archive's gaps (what agents searched and did not find) and proposes:

| Kind | What it becomes when you approve it |
|---|---|
| note · decision · doc · term | A knowledge entry in the archive |
| guideline | An instruction added to the company's standards, a department's or a project's |

A failure is proposed (as a note) only when the same one happened at least twice in a project. The ones that are not the work's fault (the office closed, the agent was signed out or out of credit) are never read.

The proposals appear as the **📥 chip** in the HUD. Each one has **✔ Save** and **✖ Discard** (and *Save
all* / *Discard all*).

## Approve, discard, and never ask again

- **Approve** saves it: a knowledge entry to the archive, or a guideline to the instructions.
- **Discard** marks it discarded. Each proposal has a *fingerprint* (its kind, target and title): the
  same idea is never proposed again, even if the model says it later with other words.

A proposal is also skipped when the archive already has that knowledge.

## How it proposes

- **By rules** (no model): a gap that repeats enough times (`curation.minGaps`, 2 by default) becomes a
  *doc* proposal; a finished task that failed becomes a *note* with what went wrong.
- **With the model** (`curation.useModel`, on by default): the intelligence model (⚙ › Models)
  reads the same conclusions and gaps and proposes complete entries — their title, body and where they
  go.

## Settings

`dev-team-office config`:

| Key | What it is |
|---|---|
| `curation.enabled` | the loop, on or off |
| `curation.interval` | minutes between looks (5–1440; 30 by default) |
| `curation.useModel` | the model also proposes (off: rules alone) |
| `curation.minGaps` | how many times a gap must repeat before it is proposed |

## Where the data lives

- `work_log`: the conclusions of the finished work (the loop's feed).
- `suggestions`: one row per proposal, with its `fingerprint`, its `status` (`pending`, `approved`,
  `discarded`) and, for a discarded one, the fingerprint that keeps it from being asked again.

Both are part of **⚙ › System › Backup › ⟲ Start over › The activity**.
