---
name: deprecation-and-migration
description: Removing or replacing a system, API, feature, or dependency and migrating its consumers onto the replacement, including feature-flag cleanup and dead-code removal. Use when sunsetting legacy code or deciding whether to maintain or retire existing code.
argument-hint: '[system, feature, flag, or dependency to deprecate]'
---

# Deprecation And Migration

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/deprecation-and-migration/SKILL.md`.

When this skill is selected:

1. Read `AGENTS.md`.
2. Read `~/.local/share/agent-toolkit/current/README.md` and the rules under `~/.local/share/agent-toolkit/current/rules/`.
3. Read `~/.local/share/agent-toolkit/current/skills/deprecation-and-migration/SKILL.md`.
4. Follow the `~/.local/share/agent-toolkit/current` skill as the source of truth.
5. Do not remove the old path until a proven replacement exists and all consumers have migrated.
