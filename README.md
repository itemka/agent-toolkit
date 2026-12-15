# agent-toolkit

Shared agent skills, roles, checklists, and rules, with thin adapters for Claude Code and Codex.

## Status

Some skills, roles and checklists still contain project-specific examples and links to files outside
this repository. A content cleanup will remove them. Until then the known broken links are
allowlisted in `scripts/check.mjs`.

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

- `install.sh` links or copies the skills, roles, and rules into your home folder. See Install
  below.

Adapters stay thin. They name their source with a path under
`~/.local/share/agent-toolkit/current/`, which points at the toolkit folder: the folder where you
cloned agent-toolkit.

## Install

Clone the repository anywhere and run the installer from it. It needs only bash and works on macOS
and Linux. It makes symbolic links, and copies the Codex role files because Codex does not load
linked ones.

```sh
./install.sh --dry-run        # show what would change and write nothing
./install.sh                  # set up Claude Code and Codex
./install.sh --tool claude    # or --tool codex, to set up one of them
./install.sh --uninstall      # remove what the installer made
```

How it stays safe:

- Each skill and role gets its own link or copy. A shared folder such as `~/.claude/skills` is
  never linked as a whole.
- It checks every destination before it writes anything. If one already exists and is not in the
  manifest, it stops and changes nothing, and lists every blocked destination.
- A `CLAUDE.md` or `AGENTS.md` that already has content is left alone. The installer prints the line
  to add: `@~/.local/share/agent-toolkit/current/AGENTS.md` for Claude Code, and a line that tells
  Codex to read that file, because Codex has no import syntax. Codex reads
  `~/.codex/AGENTS.override.md` instead of `~/.codex/AGENTS.md` when that file exists and is not
  empty, so the link has no effect while an override file is there.
- Every link and copy it creates is recorded in `~/.local/share/agent-toolkit/manifest`, one line
  per entry with the tool, the path, and either the link's target or the copy's checksum, separated
  by tabs.
- `--uninstall` removes only links that still point at their recorded target and copies that are
  unchanged, and reports the ones it left alone. It keeps the folders it made, and it does not bring
  back an empty `CLAUDE.md` or `AGENTS.md` that it replaced. `--tool` limits an uninstall to one
  tool.
- Running it again also removes what an earlier run made and the toolkit no longer has, for example
  a skill or role that was removed or renamed. It uses the same rule as `--uninstall`. It removes a
  link only while the link still points at its recorded target, and a copy only while it is
  unchanged. Anything else stays, is reported as `Left alone`, and is dropped from the manifest. It
  never removes the `current` link this way. `--tool` limits this to one tool, and `--dry-run`
  shows what would go.
- It treats the manifest as a list of things to delete, so it accepts only the places it writes to:
  `~/.claude/skills/<name>`, `~/.claude/agents/<name>.md`, `~/.claude/CLAUDE.md`,
  `~/.agents/skills/<name>`, `~/.codex/agents/<name>.toml`, `~/.codex/AGENTS.md`, and
  `~/.local/share/agent-toolkit/current`. A line with any other path stops the run.
- It stops if you edited a copied role file. Move your edit into the adapter in the toolkit folder,
  or move the file away, and run it again.
- It supports only the default folders `~/.claude` and `~/.codex`, and stops if `CLAUDE_CONFIG_DIR`
  or `CODEX_HOME` points anywhere else.
- It never reads or writes settings, credentials, memory, or MCP configuration.

### Update or remove

Pull the change, then run the installer again. Do this after a skill or role is added, removed, or
renamed, and after you edit or pull a change to a file in `adapters/codex/agents/`, because those
are copies. The installer adds new entries, replaces changed ones, removes the ones the toolkit no
longer has, and skips the ones that are already in place.

```sh
git pull
./install.sh --dry-run   # optional: see what would be added, replaced, or removed
./install.sh             # reinstall
./install.sh --uninstall # remove everything the installer made
```

Running it from another clone of agent-toolkit moves `current` to that clone.

### The whole picture

`<toolkit-folder>` holds the real files. The installer makes the entries under `~`. `→` is a
symbolic link.

```text
<toolkit-folder>/                     the real files
├── AGENTS.md                         always-on rules, built from rules/
├── skills/  agents/  checklists/  rules/
└── adapters/claude/{skills,agents}/  adapters/codex/agents/

~/.local/share/agent-toolkit/
├── current  → <toolkit-folder>
└── manifest                          every link and copy the installer made

~/.claude/                            Claude Code
├── CLAUDE.md         → current/AGENTS.md  (only if it was missing or empty)
├── skills/<name>     → current/adapters/claude/skills/<name>
└── agents/<role>.md  → current/adapters/claude/agents/<role>.md

~/.codex/                             Codex
├── AGENTS.md         → current/AGENTS.md  (only if it was missing or empty)
└── agents/<role>.toml  a copy of current/adapters/codex/agents/<role>.toml

~/.agents/skills/<name> → current/skills/<name>   (Codex skills)
```

The adapters and skills read their source through `current`, so an edit in the toolkit folder
reaches every project at once. The Codex role files are copies, so run the installer again after you
change one. Nothing else in your home folder changes.

## Commands

The scripts need Node 24.15.0 or newer. `.nvmrc` selects the newest Node 24 release, which CI
also uses. The installer tests run `install.sh` against a temporary home folder; set
`TOOLKIT_TEST_BASH` to test it with a particular bash. ShellCheck is a separate tool, so install it
to lint the installer yourself.

```sh
npm ci
npm run build:agents   # rewrite AGENTS.md from rules/
npm run check          # validate everything below
npm run format:check   # check formatting with Prettier
npm run format         # fix formatting with Prettier
npm run lint           # lint the scripts with ESLint
npm test               # run the script and installer tests
shellcheck install.sh  # lint the installer
```

`npm run check` needs git. It reads only the files that Git tracks (`git ls-files --cached`), taken
from the working tree, so an edit counts before you commit it, but an untracked or ignored file
never changes the result. A new file is checked after `git add`. The check prints a note when
untracked files sit in the toolkit folders, and stops with a clear message when git cannot list the
files. It verifies:

- skill frontmatter is YAML with spec-only keys, and each name matches its directory;
- every skill has one Claude wrapper and every role has one Claude and one Codex adapter, with the
  right names and descriptions;
- read-only roles keep their `disallowedTools` and `sandbox_mode`;
- every adapter points at an existing file under the install location;
- every relative Markdown link, templates included, resolves, apart from the allowlisted ones;
- `AGENTS.md` equals a fresh build;
- this README lists every skill, role, checklist, rule, and adapter file.

## Files and owners

Every skill, role, checklist, rule, and adapter file is listed once, under the skill or role that owns it. The check fails when a file is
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
