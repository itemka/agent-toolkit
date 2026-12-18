---
name: kit-plan
description: Implementation planning for vague or multi-step software tasks before coding. Use when asked to plan, /kit-plan, or create/update a docs/plan-*.md file with scope, files, risks, steps, and validation.
argument-hint: '[task brief]'
---

# Plan

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-plan/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-plan/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Treat direct skill invocation as a file-backed plan request unless the user explicitly says not to create a file.
