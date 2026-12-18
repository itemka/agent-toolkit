---
name: kit-grill-me
description: Interrogate an idea, requirements, architecture, or implementation plan when the user asks to be grilled, challenged, or to stress-test a proposed solution. Expose assumptions, risks, missing requirements, and unresolved decisions through focused questioning. Keep the session read-only.
argument-hint: '[idea, requirements, or proposed solution]'
---

# Grill Me

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-grill-me/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-grill-me/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Stay read-only: no implementation, file edits, or plan artifacts unless the user separately requests that work.
