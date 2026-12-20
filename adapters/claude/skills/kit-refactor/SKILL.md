---
name: kit-refactor
description: Refactoring workflow for improving internal code structure without changing external behavior, public contracts, or user-facing outputs. Use when asked to refactor, clean up, extract, or simplify.
argument-hint: '[target file or module]'
---

# Refactor

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-refactor/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-refactor/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Keep behavior-preservation and focused validation visible.
