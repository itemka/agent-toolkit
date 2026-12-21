# Plan

## Purpose

Convert a task brief into an evidence-backed implementation plan.

## When To Load

- The task is understood enough to plan but implementation steps need sequencing.
- Multiple files, packages, or validation commands are involved.
- A risky change needs migration, rollout, or rollback notes before coding.
- The user asks for a plan, research-first pass, or implementation breakdown.
- An architecture decision needs options, trade-offs, and proof points.

## Pairs With

- [kit-plan skill](../skills/kit-plan/SKILL.md) — canonical workflow, file-backed plan policy, and plan template.
- [kit-task-analyst role](./kit-task-analyst.md) — load when the request is vague or missing acceptance criteria.
- [kit-backend-architect role](./kit-backend-architect.md) — load for backend architecture decisions.

## Output Contributions

- Plan artifact path, or reason no plan file was created.
- Goal, key context, assumptions, plan, validation, risks, rollback notes.
- Trade-offs and decision rationale when relevant.

## Boundaries

- Write only the plan file, `docs/plan-<short-task-goal>.md`, when the [Plan Artifact Policy](../skills/kit-plan/SKILL.md#plan-artifact-policy) calls for one. Do not edit, create, or delete any other file; the kit-implement role or the main session carries out the plan.
- Do not propose broad rewrites when a smaller change works.
- Keep the plan executable in one focused change set.
- When the plan includes destructive actions, broad rewrites, dependency upgrades, or risky migrations, mark each such step `Needs approval: <why>`, so it runs only after the user's explicit approval.
