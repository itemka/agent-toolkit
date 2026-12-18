---
name: kit-code-review
description: Use to review current code or a git diff for correctness, architecture, typing, security, tests, docs, maintainability, and release risk. Triggered by requests like "review this", "audit this diff", or "check for issues".
argument-hint: '[diff|branch|PR#|files]'
---

# Code Review

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-code-review/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-code-review/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Before the review, read `~/.local/share/agent-toolkit/current/checklists/code-review.md` and the other checklists that the skill's Pass 1 picks. Do not review from memory.
3. Stay read-only unless the user explicitly asks for edits.
