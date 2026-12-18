---
name: kit-improve-token-usage
description: Investigate AI-session context cost and model routing, then produce a prioritized token-usage improvement plan without lowering answer quality. Use when asked to reduce token usage, shrink always-loaded context, improve context loading, select a model class for task complexity, optimize model selection, or choose between synchronous and batch API processing.
argument-hint: '[optional output path or focus]'
---

# Improve Token Usage

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-improve-token-usage/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-improve-token-usage/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Investigation and planning only — do not edit source, config, or instruction files.
