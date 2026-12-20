---
name: kit-commit-preparation
description: Commit preparation for current or staged diffs, Conventional Commit messages, scopes, grouping, and handoff notes. Use when asked to prepare a commit, draft a commit message, or plan logical commits.
metadata:
  created: '2026-04-25'
  status: 'baseline'
  portability: 'cross-tool'
  last-reviewed: '2026-12-18'
---

# Commit Preparation

## Purpose

Turn a current diff into logical commit guidance and handoff notes.

## When To Use

- The user asks for a commit message or commit plan.
- A diff is ready and needs grouping or validation notes.
- The user wants a final handoff after implementation.

## Inputs

- Current git diff and status.
- Tests run and results.
- Issue or task context.
- Any migration or risk notes.
- Requested scope, especially whether the user wants staged-only commit text.

## Supporting Files

- [conventional-commits](conventional-commits.md): commit type, scope, and example guidance.
- [commit-message-template](commit-message-template.md): subject and body shape for detailed commit messages.
- [kit-pr-description skill](../kit-pr-description/SKILL.md): PR title, summary, changes list, and rules for extra sections.

## Related Role Specs

- [kit-delivery](../../agents/kit-delivery.md): load for full handoff work that includes commit grouping, PR text, validation notes, risks, rollback, and follow-ups.

## Workflow

1. Find the project's commit convention: a contributing guide, or a clear style in recent `git log`. When there is one, follow it in place of the Conventional Commits format below.
2. Inspect git status.
3. If the user asks for staged changes, use only `git diff --cached`; otherwise compare staged and unstaged changes explicitly.
4. Group changes logically and call out unrelated groups; recommend separate commits when the diff crosses unrelated logical changes.
5. Otherwise, use [conventional-commits](conventional-commits.md) for commit type, scope, subject, and breaking-change guidance.
6. Suggest one or more commit messages in the project's convention, or Conventional Commit messages when it has none.
7. Keep the commit subject as a single title line in that format; when a body is useful, use [commit-message-template](commit-message-template.md).
8. Add a commit body only when it adds information the subject cannot carry; skip the body for single-purpose commits with self-explanatory subjects.
9. If the body mentions more than one important change, prefer concise one-line bullets ordered by importance or logical sequence instead of a paragraph.
10. For PR text, use [kit-pr-description](../kit-pr-description/SKILL.md) and [pr-readiness checklist](../../checklists/pr-readiness.md); the kit-pr-description Extra Sections rules decide what goes in the PR body.
11. Keep broader handoff notes outside the PR body. Report validation results, or say they were not provided; include motivation, user-visible changes, internal changes, risks, rollback, migration notes, and follow-ups when relevant.
12. Call out breaking changes explicitly.
13. Do not stage, commit, open a PR, tag, or publish unless explicitly requested.
14. Never push or otherwise mutate remote state from this workflow; if the user asks to push, stop and ask them to use an explicit delivery or GitHub workflow.

## Output Format

- Suggested commit title.
- Optional commit body, using bullets when multiple important changes need mention.
- Optional commit grouping.
- Optional PR summary when part of a broader handoff.
- Validation.
- Breaking changes.
- Risks and follow-ups.

## Safety Rules

- If explicitly asked to commit, inspect the current branch first; stop and notify the user instead of committing on `main` or `master`.
- Do not include secrets or internal-only values in commit text.
- Do not claim tests passed if they were not run.
- Keep commit scope accurate and narrow.
- Do not describe unstaged or untracked files as part of a staged-only commit.
- Keep commits atomic: one logical change per commit, with the codebase left in a working state.
- Exclude noise from commit suggestions, such as stray build output, IDE files, commented-out code, debug statements, and sensitive data. Keep generated files that the project tracks on purpose, such as lockfiles or generated API specs.

## When Not To Use

- No diff exists.
- The user only asks for PR text; use [kit-pr-description](../kit-pr-description/SKILL.md) instead.
- The user asks to implement or debug instead of prepare commit text.
