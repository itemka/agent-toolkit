---
name: kit-update-docs
description: Updates general project documentation for READMEs, API examples, changelogs, migration notes, setup docs, and developer workflows. Use when non-agent docs need to match implemented behavior.
argument-hint: '[doc surface or change description]'
---

# Update Docs

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-update-docs/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-update-docs/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Document only behavior that was implemented or verified.
