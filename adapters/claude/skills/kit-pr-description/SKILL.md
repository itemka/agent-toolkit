---
name: kit-pr-description
description: Generate concise PR titles, summaries, and logical change breakdowns from branch and working-tree diffs. Use when asked to write a PR description, prepare PR text, create a pull request, or summarize branch changes for review.
argument-hint: '[base branch or PR context]'
---

# PR Description

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-pr-description/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-pr-description/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Do not push or open a PR unless the user explicitly asks.
