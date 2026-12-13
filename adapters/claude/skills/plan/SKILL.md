---
name: plan
description: Implementation planning for vague or multi-step software tasks before coding. Use when asked to plan, /plan, or create/update a docs/plan-*.md file with scope, files, risks, steps, and validation.
argument-hint: '[task brief]'
---

# Plan

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/plan/SKILL.md`.

When this skill is selected:

1. Read `AGENTS.md`.
2. Read `~/.local/share/agent-toolkit/current/README.md` and the rules under `~/.local/share/agent-toolkit/current/rules/`.
3. Read `~/.local/share/agent-toolkit/current/skills/plan/SKILL.md`.
4. Follow the `~/.local/share/agent-toolkit/current` skill as the source of truth.
5. Treat direct skill invocation as a file-backed plan request unless the user explicitly says not to create a file.
