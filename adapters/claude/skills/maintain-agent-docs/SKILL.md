---
name: maintain-agent-docs
description: Maintains AI-agent documentation and adapters for .agents/, AGENTS.md, CLAUDE.md, .claude/, .codex/, .cursor/, and .github/. Use when creating, updating, auditing, or freshness-checking skills, agents, rules, hooks, MCP notes, prompts, checklists, or tool adapters.
argument-hint: '[agent-doc surface or change description]'
---

# Maintain Agent Docs

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/maintain-agent-docs/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/maintain-agent-docs/SKILL.md`, including its freshness window and structural review. It is the source of truth. If the file cannot be read, report the missing access.
2. Keep Claude-specific files as thin adapters into `~/.local/share/agent-toolkit/current/`.
