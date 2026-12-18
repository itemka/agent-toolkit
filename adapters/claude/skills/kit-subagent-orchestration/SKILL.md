---
name: kit-subagent-orchestration
description: Orchestrate subagents for complex plan execution, parallel research, independent reviews, and implement-review loops. Use when executing a plan with independent or dependent tracks, when the user asks for subagents, agent teams, parallel work, or isolated context, or when a focused reviewer loop would improve quality.
argument-hint: '[plan or complex task]'
---

# Subagent Orchestration

Canonical instructions live in `~/.local/share/agent-toolkit/current/skills/kit-subagent-orchestration/SKILL.md`.

When this skill is selected:

1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-subagent-orchestration/SKILL.md`. It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.
2. Use Claude-native subagents, forks, or agent teams only when they fit the task and file-ownership boundaries.
