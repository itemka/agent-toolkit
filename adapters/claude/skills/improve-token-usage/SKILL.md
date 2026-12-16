---
name: improve-token-usage
description: Investigate AI-session context cost and model routing, then produce a prioritized token-usage improvement plan without lowering answer quality. Use when asked to reduce token usage, shrink always-loaded context, improve context loading, select a model class for task complexity, optimize model selection, choose between synchronous and batch API processing, or run /improve-token-usage.
argument-hint: '[optional output path or focus]'
---

# Improve Token Usage

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/improve-token-usage/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/improve-token-usage/SKILL.md`. It is the source of truth. If the file cannot be read, report the missing access.
2. Investigation and planning only — do not edit source, config, or instruction files.
