---
name: maintain-agent-docs
description: Maintains AI-agent documentation and adapters for .agents/, AGENTS.md, CLAUDE.md, .claude/, .codex/, .cursor/, and .github/. Use when creating, updating, auditing, or freshness-checking skills, agents, rules, hooks, MCP notes, prompts, checklists, or tool adapters.
argument-hint: '[agent-doc surface or change description]'
---

# Maintain Agent Docs

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/maintain-agent-docs/SKILL.md`.

When this skill is selected:

1. Read `AGENTS.md`.
2. Read `~/.local/share/agent-toolkit/current/README.md` and the rules under `~/.local/share/agent-toolkit/current/rules/`.
3. Read `~/.local/share/agent-toolkit/current/skills/maintain-agent-docs/SKILL.md`.
4. Follow the `~/.local/share/agent-toolkit/current` skill as the source of truth, including its freshness window and structural review.
5. Keep Claude-specific files as thin adapters into `~/.local/share/agent-toolkit/current/`.
