---
name: kit-deprecation-and-migration
description: Removing or replacing a system, API, feature, or dependency and migrating its consumers onto the replacement, including feature-flag cleanup and dead-code removal. Use when sunsetting legacy code or deciding whether to maintain or retire existing code.
argument-hint: '[system, feature, flag, or dependency to deprecate]'
---

# Deprecation And Migration

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-deprecation-and-migration/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-deprecation-and-migration/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Do not remove the old path until a proven replacement exists and all consumers have migrated.
