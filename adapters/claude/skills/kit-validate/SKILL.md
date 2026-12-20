---
name: kit-validate
description: Validation workflow for tests, typechecks, linting, formatting, builds, and focused verification. Use before finishing changes or when asked to validate, run tests, or check work.
argument-hint: '[changed files, package, or command]'
---

# Validate

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-validate/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-validate/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Prefer the smallest relevant check first, then broader checks when safe.
