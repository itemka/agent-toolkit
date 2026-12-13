# agent-toolkit

Shared agent skills, roles, checklists, and rules, with thin adapters for Claude Code and Codex.

The files come from the AI-agent material of
[nodejs-backend-mastery](https://github.com/itemka/nodejs-backend-mastery), moved here with their
history.

## Status

The moved files are unchanged, except for path pointers: each adapter now points to its source under
`~/.local/share/agent-toolkit/current/` instead of `.agents/`. Cleanup of the content itself, such as
Backend Mastery examples and links to files that only exist there, waits for Step 9 of the
extraction plan. Until then the known broken links are allowlisted in `scripts/check.mjs`.

## Layout

- `skills/<name>/` holds the canonical skills. Each has a `SKILL.md` with spec-only frontmatter,
  plus any templates and licence files.
- `agents/<name>.md` holds the canonical role specs.
- `checklists/` and `rules/` hold the shared checklists and the always-on rules.
- `adapters/claude/skills/<name>/SKILL.md` is the Claude Code wrapper for each skill.
- `adapters/claude/agents/<name>.md` and `adapters/codex/agents/<name>.toml` are the role adapters.
  Their names are `repo-<name>`. Read-only roles keep `disallowedTools: Edit, Write` in Claude Code
  and `sandbox_mode = "read-only"` in Codex.
- `AGENTS.md` is generated. It joins `rules/project.md` and `rules/change-discipline.md`, with
  relative links rewritten for the repository root. Do not edit it by hand.

Adapters stay thin. They name their source with a path under `~/.local/share/agent-toolkit/current/`,
the install location that points at a checkout of this repository.

## Commands

The scripts need Node 24.15.0 or newer; `.nvmrc` pins that version.

```sh
npm ci
npm run build:agents   # rewrite AGENTS.md from rules/
npm run check          # validate everything below
npm run format:check   # check formatting with Prettier
npm run format         # fix formatting with Prettier
npm run lint           # lint the scripts with ESLint
npm test               # run the script tests
```

`npm run check` verifies:

- skill frontmatter is YAML with spec-only keys, and each name matches its directory;
- every skill has one Claude wrapper and every role has one Claude and one Codex adapter, with the
  right names and descriptions;
- read-only roles keep their `disallowedTools` and `sandbox_mode`;
- every adapter points at an existing file under the install location;
- every relative Markdown link, templates included, resolves, apart from the allowlisted ones;
- `AGENTS.md` equals a fresh build;
- this README lists every moved file.

## Files and owners

Every moved file is listed once, under the skill or role that owns it. The check fails when a file is
missing here or listed here but gone.

### Skills

| Owner (skill)               | Files                                                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend-api-change`        | `skills/backend-api-change/SKILL.md`<br>`adapters/claude/skills/backend-api-change/SKILL.md`                                                                                                                  |
| `brainstorm`                | `skills/brainstorm/SKILL.md`<br>`adapters/claude/skills/brainstorm/SKILL.md`                                                                                                                                  |
| `branch-naming`             | `skills/branch-naming/SKILL.md`<br>`adapters/claude/skills/branch-naming/SKILL.md`                                                                                                                            |
| `code-review`               | `skills/code-review/SKILL.md`<br>`adapters/claude/skills/code-review/SKILL.md`                                                                                                                                |
| `coding-discipline`         | `skills/coding-discipline/SKILL.md`<br>`adapters/claude/skills/coding-discipline/SKILL.md`                                                                                                                    |
| `commit-preparation`        | `skills/commit-preparation/SKILL.md`<br>`skills/commit-preparation/commit-message-template.md`<br>`skills/commit-preparation/conventional-commits.md`<br>`adapters/claude/skills/commit-preparation/SKILL.md` |
| `configuring-mcp`           | `skills/configuring-mcp/SKILL.md`<br>`adapters/claude/skills/configuring-mcp/SKILL.md`                                                                                                                        |
| `data-storage-change`       | `skills/data-storage-change/SKILL.md`<br>`adapters/claude/skills/data-storage-change/SKILL.md`                                                                                                                |
| `debug`                     | `skills/debug/SKILL.md`<br>`adapters/claude/skills/debug/SKILL.md`                                                                                                                                            |
| `deprecation-and-migration` | `skills/deprecation-and-migration/SKILL.md`<br>`adapters/claude/skills/deprecation-and-migration/SKILL.md`                                                                                                    |
| `designing-hooks`           | `skills/designing-hooks/SKILL.md`<br>`adapters/claude/skills/designing-hooks/SKILL.md`                                                                                                                        |
| `grill-me`                  | `skills/grill-me/LICENSE`<br>`skills/grill-me/SKILL.md`<br>`adapters/claude/skills/grill-me/SKILL.md`                                                                                                         |
| `implement`                 | `skills/implement/SKILL.md`<br>`adapters/claude/skills/implement/SKILL.md`                                                                                                                                    |
| `improve-token-usage`       | `skills/improve-token-usage/SKILL.md`<br>`adapters/claude/skills/improve-token-usage/SKILL.md`                                                                                                                |
| `maintain-agent-docs`       | `skills/maintain-agent-docs/SKILL.md`<br>`adapters/claude/skills/maintain-agent-docs/SKILL.md`                                                                                                                |
| `plan`                      | `skills/plan/SKILL.md`<br>`skills/plan/plan-file-template.md`<br>`adapters/claude/skills/plan/SKILL.md`                                                                                                       |
| `pr-description`            | `skills/pr-description/SKILL.md`<br>`skills/pr-description/pr-description-template.md`<br>`adapters/claude/skills/pr-description/SKILL.md`                                                                    |
| `refactor`                  | `skills/refactor/SKILL.md`<br>`adapters/claude/skills/refactor/SKILL.md`                                                                                                                                      |
| `subagent-orchestration`    | `skills/subagent-orchestration/SKILL.md`<br>`adapters/claude/skills/subagent-orchestration/SKILL.md`                                                                                                          |
| `update-docs`               | `skills/update-docs/SKILL.md`<br>`adapters/claude/skills/update-docs/SKILL.md`                                                                                                                                |
| `validate`                  | `skills/validate/SKILL.md`<br>`adapters/claude/skills/validate/SKILL.md`                                                                                                                                      |

### Roles

| Owner (role)               | Files                                                                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `repo-backend-architect`   | `agents/backend-architect.md`<br>`adapters/claude/agents/backend-architect.md`<br>`adapters/codex/agents/backend-architect.toml`       |
| `repo-code-review`         | `agents/code-review.md`<br>`adapters/claude/agents/code-review.md`<br>`adapters/codex/agents/code-review.toml`                         |
| `repo-debug`               | `agents/debug.md`<br>`adapters/claude/agents/debug.md`<br>`adapters/codex/agents/debug.toml`                                           |
| `repo-delivery`            | `agents/delivery.md`<br>`adapters/claude/agents/delivery.md`<br>`adapters/codex/agents/delivery.toml`                                  |
| `repo-implement`           | `agents/implement.md`<br>`adapters/claude/agents/implement.md`<br>`adapters/codex/agents/implement.toml`                               |
| `repo-maintain-agent-docs` | `agents/maintain-agent-docs.md`<br>`adapters/claude/agents/maintain-agent-docs.md`<br>`adapters/codex/agents/maintain-agent-docs.toml` |
| `repo-plan`                | `agents/plan.md`<br>`adapters/claude/agents/plan.md`<br>`adapters/codex/agents/plan.toml`                                              |
| `repo-security-reviewer`   | `agents/security-reviewer.md`<br>`adapters/claude/agents/security-reviewer.md`<br>`adapters/codex/agents/security-reviewer.toml`       |
| `repo-task-analyst`        | `agents/task-analyst.md`<br>`adapters/claude/agents/task-analyst.md`<br>`adapters/codex/agents/task-analyst.toml`                      |
| `repo-tests`               | `agents/tests.md`<br>`adapters/claude/agents/tests.md`<br>`adapters/codex/agents/tests.toml`                                           |
| `repo-update-docs`         | `agents/update-docs.md`<br>`adapters/claude/agents/update-docs.md`<br>`adapters/codex/agents/update-docs.toml`                         |

### Checklists

Owner: the shared checklists, used by the roles and skills that link to them.

- `checklists/backend-api.md`
- `checklists/code-review.md`
- `checklists/documentation.md`
- `checklists/pr-readiness.md`
- `checklists/security-review.md`
- `checklists/tests.md`

### Rules

Owner: the always-on rules, joined into `AGENTS.md`.

- `rules/change-discipline.md`
- `rules/project.md`
