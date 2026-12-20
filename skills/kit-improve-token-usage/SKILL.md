---
name: kit-improve-token-usage
description: Investigate AI-session context cost and model routing, then produce a prioritized token-usage improvement plan without lowering answer quality. Use when asked to reduce token usage, shrink always-loaded context, improve context loading, select a model class for task complexity, optimize model selection, or choose between synchronous and batch API processing.
metadata:
  created: '2026-07-03'
  status: 'baseline'
  portability: 'cross-tool'
  last-reviewed: '2026-12-21'
---

# Improve Token Usage

## Purpose

Investigate where AI coding sessions spend context in this repo and produce an
execution-ready, prioritized plan that reduces token usage while preserving
answer quality and safe code changes.

## When To Use

- Sessions hit token or context limits, or context cost needs review.
- The user asks to reduce token usage, shrink always-loaded context, or improve
  how context is loaded.

## When Not To Use

- Implementing a previously produced token-usage plan; use
  [kit-implement](../kit-implement/SKILL.md) with that plan instead.
- General docs or agent-docs maintenance without a context-cost goal; use
  [kit-update-docs](../kit-update-docs/SKILL.md) or
  [kit-maintain-agent-docs](../kit-maintain-agent-docs/SKILL.md).

## Inputs

- Always-loaded context: entry files, rules, and tool configs.
- The project's context-loading notes or repo map, if it has one.
- Any previous token-usage plans or audit artifacts under `docs/`.

## Related Skills

- [kit-plan](../kit-plan/SKILL.md): owns the plan artifact policy, file template, and
  naming rules.
- [kit-maintain-agent-docs](../kit-maintain-agent-docs/SKILL.md): owns the freshness
  window for AI-agent guidance claims.

## Workflow

1. Treat the task as investigation and planning only. Do not edit source,
   tests, hooks, config, or instruction files while producing the plan.
2. Follow the kit-plan skill's artifact policy and file template. Prefer
   `docs/plan-improve-token-usage.md` unless the user provides another path.
3. If previous investigation artifacts exist, verify stale claims before
   reusing them, and produce a compact actionable plan instead of appending
   another long audit narrative.
4. Investigate:
   - Which files, folders, docs, rules, prompts, generated files, reports, or
     sample assets may consume too many tokens.
   - Which context is essential, and which can be shortened, moved, ignored,
     summarized, or loaded only on demand.
   - Whether AI instruction files are too verbose, duplicated, or loaded too
     often.
   - How to restructure agent instructions, rules, skills, commands, hooks,
     prompts, and docs so AI tools use less context.
   - What to add to ignore files, permission denies, tool config, hooks, or
     tool-specific guidance to avoid unnecessary context loading.
5. For AI-agent guidance claims, follow the freshness window in
   [kit-maintain-agent-docs](../kit-maintain-agent-docs/SKILL.md).

## Model Routing

Route each task to the least costly model class that can meet its correctness
and evidence requirements:

- Use the cheapest capable class for bounded retrieval, log reading, mechanical
  transformations, and simple checks.
- Use a balanced mid-tier class for ordinary implementation and routine
  multi-step work.
- Use the strongest available class for architecture, security reasoning,
  ambiguous business logic, migration strategy, and deep review.

Validate the routing on representative work and escalate only when the current
class cannot meet the required quality. For the existing specialist-review
application of this policy, follow
[kit-code-review](../kit-code-review/SKILL.md#parallel-specialist-review) instead of
duplicating its routing rules here.

## Processing Mode

Model routing decides what runs the request; processing mode decides how it is sent. Both are
cost levers, and this one turns on a single question: does anything block on the answer?

- Something waits — a pre-merge check, a person, an in-flight request — use synchronous calls.
  Latency is the requirement, and a cheaper mode that may take hours does not meet it.
- Nothing waits — overnight reports, dataset grading, backfills, bulk evaluation — use the
  provider's batch processing if it offers one. It is usually cheaper on the same model, but
  results can take hours.
- Check the provider's current price, limits, and deadlines before you rely on batch processing;
  they change, so do not copy them into the plan as fixed numbers. Size the deadline with margin:
  a window that lands exactly on the provider's expiry has no headroom, and requests that are
  still unprocessed at the expiry come back unfinished.
- Key results by an ID you choose for each request. Batch results can arrive in any order, each
  with its own outcome, such as succeeded, failed, canceled, or expired.
- Split work that is larger than the provider's batch size limits.

Typical batch work is dataset grading, evaluation runs, and backfills. Chat and other interactive
paths stay synchronous.

## Evidence Rules

- Prefer cheap repo evidence before opening large files: `git status --short`,
  `git ls-files <path>`, `git check-ignore -v <path>`, `wc -l` / `wc -c`, and
  `rg --files <focused-paths>`.
- Measure skill and plugin context cost instead of estimating it from file size.
  In Claude Code, `/skill-doctor` reports what each loaded skill costs and how
  often it is actually invoked, which separates "large" from "expensive": a long
  skill that loads on demand may cost less per session than a short one that
  loads every time. Prefer it over `wc -l` when ranking skills for removal, and
  treat a high-cost never-invoked skill as the first candidate. It needs a
  terminal session on the machine running Claude Code (not Remote Control), and
  prints as text under `-p`. Checked 2026-12. For other tools, or when it is
  unavailable, fall back to file-size evidence and say which was used.
- Every finding needs concrete file or folder references, with line numbers
  when useful.
- Do not bulk-read dependency folders, generated output, or binary assets
  unless the task explicitly requires them.
- Verify drift-prone findings before turning them into priority actions.
- Redact secrets; do not quote tokens, credentials, private URLs, or local
  secret-bearing config values.

## Plan Content Requirements

Use the kit-plan skill's file template, and make sure the plan includes:

- a short summary of the current token-usage problems
- concrete findings with file or folder references
- recommended actions ordered by priority
- suggested improved structure for AI instruction and context files, if needed
- things that should not change because they preserve quality
- tool-specific notes for Codex and Claude where relevant
- validation commands or evidence checks for each meaningful action
- a small checklist for starting a new session

Keep recommendations practical, low risk, and tool-agnostic where possible;
add Codex- or Claude-specific advice only when tool behavior differs. Order
actions so a future session can apply one focused change at a time.

## Output Format

- Plan file path.
- Highest-priority actions.
- Validation or evidence commands used.
- Official sources checked and whether the 30-day window was enough.
- Anything intentionally left unmodified.

## Safety Rules

- Do not edit source, tests, hooks, config, or instruction files during
  investigation.
- Do not remove important project-specific knowledge to save tokens; preserve
  repo orientation, safety rules, and validation discipline.
- Do not present unverified claims from earlier audits as current findings.
