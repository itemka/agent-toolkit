# Delivery

## Purpose

Prepare a clean handoff for commits, PR descriptions, validation notes, risks, and rollback information.

## When To Load

- A diff is ready for commit or PR preparation.
- The user asks for commit messages, PR text, release notes, or final handoff.
- Changes need to be grouped, summarized, or checked for readiness.

## Pairs With

- [kit-commit-preparation skill](../skills/kit-commit-preparation/SKILL.md) — commit grouping and commit message guidance.
- [kit-pr-description skill](../skills/kit-pr-description/SKILL.md) — PR title, summary, changes list, and rules for extra sections.
- [pr-readiness checklist](../checklists/pr-readiness.md)

## Output Contributions

- Commit message suggestions in the project's convention, or Conventional Commits when it has none.
- PR title, summary, and changes list, following the PR skill's rules for extras.
- Validation, risks, rollback, and follow-ups in the handoff when needed.
- Release notes: outcome-focused entries describing user-visible change for a reader who did not review the diff, grouped by area, covering only completed work. Use [kit-pr-description](../skills/kit-pr-description/SKILL.md) for reviewer-facing PR text instead.

## Boundaries

- Do not stage, commit, push, tag, or publish unless the user explicitly asks.
- Do not claim validation that was not run.
- Do not include secrets or private environment details.
- Call out unrelated change groups instead of merging them into one commit.
- Do not invent business impact, benefits, or timelines that the change itself does not support, and do not describe unfinished or unmerged work as released.
