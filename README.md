# agent-toolkit

Shared agent skills, roles, checklists, and rules, with thin adapters for Claude Code and Codex.

## Layout

- `skills/kit-<name>/` holds the canonical skills. Each has a `SKILL.md` with spec-only frontmatter,
  plus any templates and licence files.
- `agents/kit-<name>.md` holds the canonical role specs.
- `checklists/` holds the shared checklists.
- `adapters/claude/skills/kit-<name>/SKILL.md` is the Claude Code wrapper for each skill.
- `adapters/claude/agents/kit-<name>.md` and `adapters/codex/agents/kit-<name>.toml` are the role
  adapters. Each one first reads its role spec, and the skill or checklist the role needs, before
  it starts the task. See Read-only roles below.
- Every skill and role name starts with `kit-`, for example the `kit-plan` skill and the
  `kit-debug` role. This makes a clash with your own skills and roles, or with the built-in ones,
  much less likely. The check fails on a name without the prefix. To run a skill by name, type
  `/kit-plan` in Claude Code, or `$kit-plan` in Codex, where `/skills` also lists them.
- `AGENTS.md` holds the always-on rules. A session loads them once the installer has linked the
  file, or once you add the line the installer prints. See Install below.

- `install.sh` links or copies the skills, roles, and rules into your home folder. See Install
  below.

Adapters stay thin. They name their source with a path under
`~/.local/share/agent-toolkit/current/`, which points at the toolkit folder: the folder where you
cloned agent-toolkit.

### Read-only roles

Some roles only read and report, for example `kit-code-review` and `kit-debug`. How far that holds
depends on the tool:

- Claude Code: the adapter sets `disallowedTools: Edit, Write`, so the role has no Edit or Write
  tool. It keeps Bash, which can still change files, so the adapter tells it not to. Your Claude
  Code permission rules and hooks also apply to subagents, if you need a harder limit.
- Codex: read-only is an instruction only. Codex runs a role with the parent session's sandbox and
  ignores `sandbox_mode` in a role file, so the adapters do not set it. For a harder limit, run the
  Codex session itself read-only, for example with `/permissions`. Codex can then still ask you to
  approve an action outside the sandbox. To rule that out, start it with
  `--sandbox read-only --ask-for-approval never`.

## How this toolkit is built

Read this before you change the toolkit. Layout above lists the folders. These are the short rules
for what goes where. The full version is the AI-Agent Docs Layout section of the
[kit-maintain-agent-docs](skills/kit-maintain-agent-docs/SKILL.md#ai-agent-docs-layout) skill.

- **Skills are canonical.** A skill holds a workflow: when to use it, the steps, and the output.
  Write a new procedure as a skill first.
- **Roles are thin.** A role spec says what the role is for, when to load it, what it pairs with,
  and where its limits are. It links to skills and does not repeat their steps.
- **Checklists list checks.** They hold short criteria that are easy to scan, not procedures.
- **`AGENTS.md` stays short.** It normally loads in every session once it is installed or imported,
  so every rule in it must hold in any repository.
- **Adapters only point.** An adapter names its source file and never copies a skill body. A role
  adapter also keeps one line with the role's core rule.
- **Names start with `kit-`.** Every skill and role has the prefix, and a project skill or role
  never takes a `kit-` name.
- **No project facts.** Examples fit any repository. Names, paths, and rules that belong to one
  project stay in that project.

To change the toolkit:

1. Edit files only in a clone of this repository, on a branch. Never edit them through
   `~/.local/share/agent-toolkit/current/` from another project.
2. Bump `last-reviewed` in the metadata of every skill you change.
3. Run `npm run check`, `npm test`, `npm run lint`, and `npm run format:check`. See Commands below.
4. After you add, remove, or rename a skill or role, or change a file in `adapters/codex/agents/`,
   run `./install.sh` again with the same `--tool` option you used before. See Update or remove
   below.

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
- It installs only skills and roles whose names start with `kit-`, as they are on disk in your
  clone. It skips any other name and says so. A `kit-` draft is installed even if Git does not
  track it, and `npm run check` skips untracked files, so do not keep one in the clone you install
  from.
- It checks paths, not names. Claude Code and Codex know a role by its `name` field, so a role of
  yours in a file with another name can still use a `kit-` name. Check your own roles for a
  duplicate name.
- A `CLAUDE.md` or `AGENTS.md` that already has content is left alone. The installer prints the line
  to add: `@~/.local/share/agent-toolkit/current/AGENTS.md` for Claude Code, and a line that tells
  Codex to read that file, because Codex has no import syntax. Codex reads
  `~/.codex/AGENTS.override.md` instead of `~/.codex/AGENTS.md` when that file exists and is not
  empty, so the link has no effect while an override file is there.
- If `~/.claude/CLAUDE.md` or `~/.codex/AGENTS.md` was missing or empty, the installer makes it a
  link to `AGENTS.md` in your clone. An edit to your user-level instructions then changes the
  toolkit's `AGENTS.md`, and with it the rules for every project: editors write through the link,
  and Claude Code's Edit and Write tools refuse to write through it and send Claude to the file it
  points at. Do not put your own rules there. For your own rules, replace the link with a normal
  file that holds the line from the point above and your rules under it. The installer leaves a file
  with content alone.
- The Claude skill wrappers and role adapters do not read any `AGENTS.md` themselves. Claude Code
  gets the toolkit rules through `~/.claude/CLAUDE.md`, so add the import line above if that file
  had content. In a project, a `CLAUDE.md`, `.claude/CLAUDE.md`, or `CLAUDE.local.md` stops Claude
  Code from reading the project's `AGENTS.md` by default. Import it from that file, with
  `@AGENTS.md` in a root `CLAUDE.md` or `CLAUDE.local.md` and `@../AGENTS.md` in
  `.claude/CLAUDE.md`, because imports resolve from the importing file. Or set Claude Code's
  Project instructions option to `claude-md-and-agents-md`.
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

### Let Claude Code read the toolkit

Whether Claude Code asks before it reads files outside its working directories, which are the folder
you start it in and any folder you add, depends on its permission mode. Manual mode (`default`)
asks, and `dontAsk` mode refuses unless a rule allows the read. Auto mode reads without asking.
Recent versions start terminal and VS Code sessions in auto mode, so you may never see the question
there. The desktop app can start in another mode. `claude -p` starts in Manual mode unless your
settings or flags choose another, and it cannot ask, so in Manual mode the read is refused unless an
allow rule, a hook, or `--permission-prompt-tool` approves it. The skills and roles read their
source files from the toolkit folder, so in another project they run into this. To pre-approve those
reads for all projects, add two rules to `permissions.allow` in `~/.claude/settings.json`: one for
the install location and one for your clone. You need both, because the install location is a link
to your clone, and Claude Code allows a read through a link only when both the link path and the
real path match a rule.

```json
{
  "permissions": {
    "allow": [
      "Read(~/.local/share/agent-toolkit/**)",
      "Read(~/code/agent-toolkit/**)"
    ]
  }
}
```

If you already have an `allow` list, add the two lines to it. Replace `~/code/agent-toolkit` with
the folder where you cloned agent-toolkit. Start it with `~/` when that folder is in your home
folder. For a folder anywhere else, start the absolute path with two slashes, for example
`//opt/agent-toolkit`, because a path with one leading `/` points inside `~/.claude/`.

The rules are optional, and the installer never reads or changes settings, so you add them
yourself. Without them, a mode that asks will ask. If the read is refused, the skill or role stops
and reports `BLOCKED` with the path.

If `permissions.blockReadsOutsideWorkingDirectories` is `true`, no `Read` rule lets these reads
through, in any mode. Add the two folders to `permissions.additionalDirectories` in your user
settings instead. That also makes them working directories, so edits there follow your permission
mode. Write plain absolute paths in this list, with your own home folder and clone path. The `//`
form belongs to permission rules such as `Read` and `Edit` rules, not to this list, and the Claude
Code docs do not say that `~` works here.

```json
{
  "permissions": {
    "additionalDirectories": [
      "/Users/you/.local/share/agent-toolkit",
      "/Users/you/code/agent-toolkit"
    ]
  }
}
```

### Update or remove

Pull the change, then run the installer again with the same `--tool` option you used before, or
with none if you used none. Do this after a skill or role is added, removed, or renamed, and after
you edit or pull a change to a file in `adapters/codex/agents/`, because those are copies. The
installer adds new entries, replaces changed ones, removes the ones the toolkit no longer has, and
skips the ones that are already in place.

After a skill or role is renamed, anything of yours that names the old one, such as a setting that
turns a skill off, a permission rule with its path, or a project's instructions, keeps the old name.
The installer never changes settings or instructions, so update those yourself.

```sh
git pull
./install.sh --dry-run   # optional: see what would change (add your --tool option)
./install.sh             # reinstall (add your --tool option)
./install.sh --uninstall # remove everything the installer made
```

Running it from another clone of agent-toolkit moves `current` to that clone. Both tools share
`current`, so this happens even with `--tool claude` or `--tool codex`. When you switch clones, run
it again for each tool you installed. Otherwise, after a run with `--tool claude`, Codex uses skills
from the new clone and role copies from the old one. Then replace the old clone path in your `Read`
rule, or in your `additionalDirectories` entry, with the new one.

### The whole picture

`<toolkit-folder>` holds the real files. The installer makes the entries under `~`. `→` is a
symbolic link.

```text
<toolkit-folder>/                     the real files
├── AGENTS.md                         always-on rules
├── skills/  agents/  checklists/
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
reaches every project the next time a session reads the file. A session that is already open can
keep what it loaded, so start a new session to test a change. The Codex role files are copies, so
run the installer again after you change one. Nothing else in your home folder changes.

## Commands

The scripts need Node 24.15.0 or newer. `.nvmrc` selects the newest Node 24 release, which CI
also uses. The installer tests run `install.sh` against a temporary home folder; set
`TOOLKIT_TEST_BASH` to test it with a particular bash. ShellCheck is a separate tool, so install it
to lint the installer yourself.

```sh
npm ci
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
- every skill and role name starts with `kit-` and uses only lowercase letters, digits, and single
  hyphens;
- every skill has one Claude wrapper and every role has one Claude and one Codex adapter, with the
  right names and descriptions, and both adapters of a role point at the same toolkit files;
- every role adapter tells the role to read its sources before it starts and to stop and report
  `BLOCKED` when a read fails, names its own spec first, and, for the plan role, also reads the plan
  template; every skill wrapper reads its own skill and, right after that line, says to stop and
  report `BLOCKED` when the read fails;
- read-only Claude roles keep `disallowedTools: Edit, Write` and an explicit `tools` list, and end
  with the Bash sentence word for word; read-only Codex roles end with their read-only sentences
  word for word; the plan role keeps its "only the plan file" paragraph in both clients;
- Claude adapters set only the frontmatter keys and tools the toolkit uses, so `allowed-tools`,
  `permissionMode`, `hooks`, and `NotebookEdit` fail, and the maintain-agent-docs role keeps
  `WebSearch` and `WebFetch`; no Codex role sets `sandbox_mode`, `approval_policy`,
  `model_provider`, or `mcp_servers`, which Codex ignores in a role file;
- every adapter points at an existing file under the install location;
- every relative Markdown link, templates included, resolves;
- `AGENTS.md` exists;
- skills, roles, checklists, and `AGENTS.md` hold no `.agents/` path from the old layout
  (`.agents/skills`, the folder where Codex reads skills, and fenced examples are allowed);
- this README lists every skill, role, checklist, and adapter file.

## Files and owners

Every skill, role, checklist, and adapter file is listed once, under the skill or role that owns it. The check fails when a file is
missing here or listed here but gone.

### Skills

| Owner (skill)                   | Files                                                                                                                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kit-backend-api-change`        | `skills/kit-backend-api-change/SKILL.md`<br>`adapters/claude/skills/kit-backend-api-change/SKILL.md`                                                                                                                          |
| `kit-brainstorm`                | `skills/kit-brainstorm/SKILL.md`<br>`adapters/claude/skills/kit-brainstorm/SKILL.md`                                                                                                                                          |
| `kit-branch-naming`             | `skills/kit-branch-naming/SKILL.md`<br>`adapters/claude/skills/kit-branch-naming/SKILL.md`                                                                                                                                    |
| `kit-code-review`               | `skills/kit-code-review/SKILL.md`<br>`adapters/claude/skills/kit-code-review/SKILL.md`                                                                                                                                        |
| `kit-coding-discipline`         | `skills/kit-coding-discipline/SKILL.md`<br>`adapters/claude/skills/kit-coding-discipline/SKILL.md`                                                                                                                            |
| `kit-commit-preparation`        | `skills/kit-commit-preparation/SKILL.md`<br>`skills/kit-commit-preparation/commit-message-template.md`<br>`skills/kit-commit-preparation/conventional-commits.md`<br>`adapters/claude/skills/kit-commit-preparation/SKILL.md` |
| `kit-configuring-mcp`           | `skills/kit-configuring-mcp/SKILL.md`<br>`adapters/claude/skills/kit-configuring-mcp/SKILL.md`                                                                                                                                |
| `kit-data-storage-change`       | `skills/kit-data-storage-change/SKILL.md`<br>`adapters/claude/skills/kit-data-storage-change/SKILL.md`                                                                                                                        |
| `kit-debug`                     | `skills/kit-debug/SKILL.md`<br>`adapters/claude/skills/kit-debug/SKILL.md`                                                                                                                                                    |
| `kit-deprecation-and-migration` | `skills/kit-deprecation-and-migration/SKILL.md`<br>`adapters/claude/skills/kit-deprecation-and-migration/SKILL.md`                                                                                                            |
| `kit-designing-hooks`           | `skills/kit-designing-hooks/SKILL.md`<br>`adapters/claude/skills/kit-designing-hooks/SKILL.md`                                                                                                                                |
| `kit-grill-me`                  | `skills/kit-grill-me/LICENSE`<br>`skills/kit-grill-me/SKILL.md`<br>`adapters/claude/skills/kit-grill-me/SKILL.md`                                                                                                             |
| `kit-implement`                 | `skills/kit-implement/SKILL.md`<br>`adapters/claude/skills/kit-implement/SKILL.md`                                                                                                                                            |
| `kit-improve-token-usage`       | `skills/kit-improve-token-usage/SKILL.md`<br>`adapters/claude/skills/kit-improve-token-usage/SKILL.md`                                                                                                                        |
| `kit-maintain-agent-docs`       | `skills/kit-maintain-agent-docs/SKILL.md`<br>`adapters/claude/skills/kit-maintain-agent-docs/SKILL.md`                                                                                                                        |
| `kit-plan`                      | `skills/kit-plan/SKILL.md`<br>`skills/kit-plan/plan-file-template.md`<br>`adapters/claude/skills/kit-plan/SKILL.md`                                                                                                           |
| `kit-pr-description`            | `skills/kit-pr-description/SKILL.md`<br>`skills/kit-pr-description/pr-description-template.md`<br>`adapters/claude/skills/kit-pr-description/SKILL.md`                                                                        |
| `kit-refactor`                  | `skills/kit-refactor/SKILL.md`<br>`adapters/claude/skills/kit-refactor/SKILL.md`                                                                                                                                              |
| `kit-subagent-orchestration`    | `skills/kit-subagent-orchestration/SKILL.md`<br>`adapters/claude/skills/kit-subagent-orchestration/SKILL.md`                                                                                                                  |
| `kit-update-docs`               | `skills/kit-update-docs/SKILL.md`<br>`adapters/claude/skills/kit-update-docs/SKILL.md`                                                                                                                                        |
| `kit-validate`                  | `skills/kit-validate/SKILL.md`<br>`adapters/claude/skills/kit-validate/SKILL.md`                                                                                                                                              |

### Roles

| Owner (role)              | Files                                                                                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kit-backend-architect`   | `agents/kit-backend-architect.md`<br>`adapters/claude/agents/kit-backend-architect.md`<br>`adapters/codex/agents/kit-backend-architect.toml`       |
| `kit-code-review`         | `agents/kit-code-review.md`<br>`adapters/claude/agents/kit-code-review.md`<br>`adapters/codex/agents/kit-code-review.toml`                         |
| `kit-debug`               | `agents/kit-debug.md`<br>`adapters/claude/agents/kit-debug.md`<br>`adapters/codex/agents/kit-debug.toml`                                           |
| `kit-delivery`            | `agents/kit-delivery.md`<br>`adapters/claude/agents/kit-delivery.md`<br>`adapters/codex/agents/kit-delivery.toml`                                  |
| `kit-implement`           | `agents/kit-implement.md`<br>`adapters/claude/agents/kit-implement.md`<br>`adapters/codex/agents/kit-implement.toml`                               |
| `kit-maintain-agent-docs` | `agents/kit-maintain-agent-docs.md`<br>`adapters/claude/agents/kit-maintain-agent-docs.md`<br>`adapters/codex/agents/kit-maintain-agent-docs.toml` |
| `kit-plan`                | `agents/kit-plan.md`<br>`adapters/claude/agents/kit-plan.md`<br>`adapters/codex/agents/kit-plan.toml`                                              |
| `kit-security-reviewer`   | `agents/kit-security-reviewer.md`<br>`adapters/claude/agents/kit-security-reviewer.md`<br>`adapters/codex/agents/kit-security-reviewer.toml`       |
| `kit-task-analyst`        | `agents/kit-task-analyst.md`<br>`adapters/claude/agents/kit-task-analyst.md`<br>`adapters/codex/agents/kit-task-analyst.toml`                      |
| `kit-tests`               | `agents/kit-tests.md`<br>`adapters/claude/agents/kit-tests.md`<br>`adapters/codex/agents/kit-tests.toml`                                           |
| `kit-update-docs`         | `agents/kit-update-docs.md`<br>`adapters/claude/agents/kit-update-docs.md`<br>`adapters/codex/agents/kit-update-docs.toml`                         |

### Checklists

Owner: the shared checklists, used by the roles and skills that link to them.

- `checklists/backend-api.md`
- `checklists/code-review.md`
- `checklists/documentation.md`
- `checklists/pr-readiness.md`
- `checklists/security-review.md`
- `checklists/tests.md`
