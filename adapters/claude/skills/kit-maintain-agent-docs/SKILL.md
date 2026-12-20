---
name: kit-maintain-agent-docs
description: Use to create, update or audit AI-agent instructions, skills, roles, checklists, hooks, MCP guidance and tool adapters. Check structure, links and current official guidance.
argument-hint: '[agent-doc surface or change description]'
---

# Maintain Agent Docs

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-maintain-agent-docs/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-maintain-agent-docs/SKILL.md`, including its freshness window and structural review. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Change toolkit files only in a session opened in a clone of agent-toolkit, on a branch. Never edit through `~/.local/share/agent-toolkit/current/` from another project; report the change instead.
