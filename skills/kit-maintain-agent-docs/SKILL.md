---
name: kit-maintain-agent-docs
description: Use to create, update or audit AI-agent instructions, skills, roles, checklists, hooks, MCP guidance and tool adapters. Check structure, links and current official guidance.
metadata:
  created: '2026-07-03'
  status: 'baseline'
  portability: 'cross-tool'
  last-reviewed: '2026-12-21'
---

# Maintain Agent Docs

## Purpose

Keep AI-agent guidance accurate, lean, current, and structurally sound across canonical sources and tool-specific adapters.

## When To Use

- AI-agent docs, skills, agents, rules, hooks, prompts, checklists, MCP notes, or tool adapters need creating, updating, or auditing.
- The user asks for a best-practices refresh of agent guidance.
- A change to Codex, Claude Code, Cursor, AGENTS.md, Agent Skills, MCP, hooks, plugins, or subagents may have made guidance stale.

## When Not To Use

- General READMEs, API examples, changelogs, migration notes, setup docs, or developer workflows need updating; use [kit-update-docs](../kit-update-docs/SKILL.md) instead.
- The task has no AI-agent documentation impact.

## Inputs

- Current diff or implemented change, if any.
- Relevant skills, role specs, checklists, and `AGENTS.md`, `CLAUDE.md`, `.claude/`, `.codex/`, `.cursor/`, and `.github/` files.
- Current official docs for AI tools, CLIs, skill specs, subagents, hooks, MCP, or adapters being referenced.
- Recent official changelogs, release notes, and dated best-practice pages when the guidance may be stale.

## Related Role Specs

- [kit-maintain-agent-docs](../../agents/kit-maintain-agent-docs.md): load for role-shaped AI-agent documentation review or tool-native adapter behavior.
- [kit-update-docs](../../agents/kit-update-docs.md): load only when general project docs are also in scope.
- [kit-code-review](../../agents/kit-code-review.md): load when agent docs are part of a broader diff review.

## AI-Agent Docs Layout

Single source of truth for the AI-agent docs structure. Other files should reference this section instead of restating it.

In this toolkit (the README section [How this toolkit is built](../../README.md#how-this-toolkit-is-built) is the short version, with the steps for changing it; when the two differ, this section wins):

- `skills/<name>/` is the canonical home for reusable workflows. Put durable step-by-step procedures here first.
- `agents/` holds thin role specs (`Purpose`, `When To Load`, `Pairs With`, `Output Contributions`, `Boundaries`). Roles do not restate skill workflows.
- `checklists/` holds compact, scannable verification criteria. Checklists list checks, not procedures.
- `AGENTS.md` holds the always-on rules. Once it is installed or imported, it normally loads in every session, so keep wording tight.
- `adapters/claude/` and `adapters/codex/` are thin pointers to the files above. They never copy skill bodies.
- A role adapter opens with a hard read of its role spec, plus the skill or checklist the role needs, and keeps one line with the role's core rule, so the role still behaves if it skips a read. A read-only role gets `disallowedTools: Edit, Write` in Claude Code; Codex has no per-role read-only control, so its adapter can only ask.

In a project that uses the toolkit:

- `AGENTS.md` and `CLAUDE.md` are thin entry points; they hold project facts and links, not workflows. When a project has both, `CLAUDE.md` imports `AGENTS.md` (`@AGENTS.md`, or `@../AGENTS.md` from `.claude/CLAUDE.md`, because imports resolve from the importing file), since by default Claude Code reads `AGENTS.md` only when there is no `CLAUDE.md` or `CLAUDE.local.md`.
- Project-only skills and roles live in the tool folders (`.claude/`, `.codex/`, `.cursor/`, `.github/`); Codex reads project skills from `.agents/skills/`. Never copy a toolkit skill into a project, and never give a project skill or role a toolkit name, because one can shadow the other or make the choice ambiguous.
- Path-scoped rules (`.claude/rules/` with `paths` frontmatter) stay short and hold product behavior only.
- Hook scripts and their operational notes belong to the project. Design guidance lives in skills, not in hooks.

## Instruction Surface Selection

Choose the surface from what the instruction has to do, before deciding which folder the file goes in.

- **Applies to every session and every task** → entry-point instructions (`AGENTS.md`, `CLAUDE.md`). Keep them short, because they load whether or not they apply.
- **Applies to a file type or area wherever it lives** → a path-scoped rule in the tool's rules directory. Conditional loading is the point; splitting an entry-point file into imports does not reduce context, because imports are inlined eagerly when the file loads. A rule that declares no `paths` is an always-on surface wearing a rule's clothing.
- **A multi-step procedure run on demand** → a skill.
- **Must hold on every run** → client-enforced settings or a hook. Entry-point instruction files are joined into one context, not merged. In Claude Code no file wins: Claude may follow either of two contradictory instructions. In Codex a file nearer the working directory comes later and overrides earlier guidance, but only as later text in the same prompt. Either way, remove the conflict instead of relying on load order.
- **Must shape what the agent writes** → always-loaded context. Tool-event hooks fire around tool calls and can gate an action. Like prompt- and session-event hooks, they can also add context that the model reads next (`additionalContext` in Claude Code and Codex), but that context steers without guaranteeing anything, so it suits dynamic state such as git status rather than a standing convention.

## Freshness Window

Use this rule when the change touches AI tools, CLIs, framework versions, cloud APIs, security-sensitive guidance, or user-flagged stale docs:

1. Note the file or subject being refreshed and the tools, specs, or APIs it references.
2. Fetch current official docs for those tools or specs, such as Codex, Claude Code, Cursor, AGENTS.md, Agent Skills, MCP, hooks, plugins, or subagents.
3. Fetch recent official changelogs, release notes, or dated best-practice pages:
   - First window: last 30 days.
   - Fallback window: last 90 days, only when the 30-day scan finds no useful dated updates.
   - State whether 30 days was enough or the search broadened to 90.
4. Use vendor docs and official changelogs as primary sources. Use community posts only as clearly secondary context when official sources are silent.
5. If web access or docs lookup is unavailable, say so and do not claim the update is freshness-verified.
6. Report sources checked, the recency window used, and any meaningful old-to-new guidance changes.

## Structural Review

Run this when the change touches AI-agent guidance (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.codex/`, `.cursor/`, `.github/`, related context files, or any skill, role spec, checklist, rule, hook, or adapter).

1. Inspect the in-scope files plus their neighbors.
2. Run the `Freshness Window` above before editing.
3. When the change adds a new surface — a skill, role spec, checklist, rule, hook, or tool adapter — check it first against the promotion bar. Add a new surface only when all four hold: **repetition** (done by hand 2–3 times), **trigger** (a clear condition, distinct from every existing surface), **contract** (stated inputs and outputs, no duplicate home), and **validation** (a way to tell it worked). Otherwise run a time-boxed pilot with a stated date to keep or remove it. Prefer extending an existing surface over adding one.
4. Compare the current layout against `AI-Agent Docs Layout` and the latest official guidance. If official docs or recent best practices suggest a materially better structure, surface the trade-off and recommend keep-or-change. Do not silently restructure.
5. Look for duplicated guidance across skills, agents, checklists, rules, hooks, and tool adapters. Move durable content into the matching skill; leave other surfaces as thin pointers.
6. Look for stale links, stale references to removed or renamed folders/skills, broken relative paths, and dead anchors.
7. Look for overgrown files: rules longer than they need to be, role specs restating procedures, checklists that explain instead of check, or tool adapters copying skill bodies. Trim them.
8. Apply cross-tool changes to the canonical file first, then to the adapters.
9. Preserve frontmatter contracts:
   - Portable skill `name` matches the folder name.
   - `name` is lowercase, hyphenated, 64 characters or fewer, and contains no XML tags.
   - `description` is non-empty, under 1024 characters, contains no XML tags, and front-loads the key use case and trigger terms.
   - Product-specific fields stay on product-specific surfaces unless deliberately documenting a product-specific skill.
   - In the toolkit, the portable `metadata` block carries `created`, `status`, `portability`, and `last-reviewed` as quoted ISO dates or values: keep all four keys, and bump `last-reviewed` when you edit a skill. In another project, follow its own convention. A read-only audit reports a stale date instead of changing it.
   - Know what a tool-native frontmatter field does before adding it to an adapter, because the same-sounding field differs by surface. On a **skill**, `allowed-tools` pre-approves tools so they run without a permission prompt; it grants rather than restricts, and `disallowed-tools` is the restricting field. On a **subagent**, `tools` is the opposite: an allowlist that replaces the inherited set, with `disallowedTools` applied before it. Confusing the two either leaves a reviewer agent able to write or silently strips tools it needs.
10. Preserve discovery contracts:
    - Codex and Claude both discover skills by directory location; keep the canonical skill folder and its Claude wrapper (if any) aligned when adding or renaming a skill.
    - In Claude Code, skill descriptions are loaded before full bodies. Each one is cut at a length cap, and in a large skill set whole descriptions are dropped, least-used skills first, so keep the first sentence specific and the name descriptive. Checked 2026-12.
    - Codex CLI 0.176.0 and later lists only skill names and locations by default and picks a skill when its name matches the task, so give each skill a name that says what it does. Checked 2026-12.
    - In Claude Code, a skill's `name` field sets its slash command, and the directory name also invokes it.
    - A skill is a directory whose entrypoint is `SKILL.md`. A flat `.md` file dropped into a skills directory registers nothing. Flat-file commands are the older form of the same surface and a skill wins a name collision with a command, so prefer skills.
    - A subagent file whose opening `---` is not the first line, or that has no `name`, is skipped as documentation and never reported; a malformed `name` or a missing `description` reaches only the debug log. Because every one of these fails silently at runtime, a check should assert them: the toolkit's `npm run check` does for toolkit adapters, and a project can use its own adapter check if it has one. Run it after editing `.claude/agents/`, and do not rely on noticing the agent is missing.
11. Keep `SKILL.md` bodies concise. Move large references, examples, or templates into supporting files when a skill grows too large.

## Skill Behavior Validation

Run this for new or materially changed skills, including changes to the description, trigger conditions, or workflow.

1. Write two or three realistic prompts that should trigger the skill and one near-miss prompt that should not.
2. Run each should-trigger prompt in a fresh, isolated session with the skill available and compare its output with another fresh session using the complete previous skill version or no skill. Confirm the skill is selected and visibly improves the output.
3. Run the near-miss prompt in its own fresh, isolated session and confirm the skill is not selected.
4. Record the prompts, selection results, and observed uplift in the change summary.

Skip only for cosmetic edits such as typo or link fixes, and state why validation was skipped.

The manual protocol above is the portable one and stays the baseline, because these skills
target more than one tool. To automate steps 1-3 for Claude specifically, the skill-creator
plugin reads `evals/evals.json` from inside a skill directory, runs each case in its own
subagent, and its benchmark mode aggregates pass rate, tokens, and time with the skill against
the same cases without it. That comparison answers two questions a single run cannot: whether
the skill has been **outgrown** — the base model now passes the cases unaided, so the skill is
cost without benefit — and whether a new model has caused a **regression**. Do not reach for
`claude plugin eval` here: it evaluates a plugin, not a project skill under `.claude/skills/`,
and its case format is deliberately not interchangeable with `evals/evals.json`. Checked
2026-12.

## Safety Rules

- Do not copy large official-doc examples into repo guidance; summarize and link.
- Do not present old community posts as current best practice unless clearly secondary.
- Do not duplicate shared canonical guidance in tool-specific adapters.
- Change toolkit files only in a session opened in a clone of the toolkit, on a branch. Never edit through `~/.local/share/agent-toolkit/current/` from another project; report the change instead.
- Do not keep README-only folders when their useful content belongs in a skill.
- Do not silently restructure AI-agent folders. Surface the trade-off first.
- Do not encode time-sensitive vendor claims as permanent repo rules unless the guidance says how to refresh them.

## Output Format

- Files updated.
- Sources checked and recency window used.
- Freshness changes adopted or intentionally skipped.
- Structural review findings: duplicates removed, stale links fixed, overgrown files trimmed.
- Structure recommendation, with trade-off, when official docs suggest a materially better layout.
- Trigger-validation evidence (prompts run, selection result, uplift) for new or materially changed skills, or the stated reason it was skipped.
- Remaining gaps.
