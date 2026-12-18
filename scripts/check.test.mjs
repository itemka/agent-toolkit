// Runs the real check against a copy of the repository, after one change per
// test, so each rule is shown to pass on the committed files and to fail on a
// known problem. The copy holds only the files Git tracks, in a Git repository
// of its own, because the check reads only tracked files. A test that makes a
// new file must `track` it for the check to see it.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const COPIED = new Set([
  'skills',
  'agents',
  'checklists',
  'adapters',
  'scripts',
  'AGENTS.md',
  'README.md',
]);

// An empty folder that stands in for the developer's own Git configuration.
let emptyConfigFolder;

// The environment for every Git command and check run in these tests. A variable
// that a Git hook sets would send them to the wrong repository, and the
// developer's own Git configuration, such as a global ignore file that lists
// .DS_Store, would change which files count as ignored.
const gitFreeEnvironment = (extra = {}) => {
  const environment = { ...process.env };
  for (const name of Object.keys(environment)) {
    if (name.startsWith('GIT_')) delete environment[name];
  }
  return {
    ...environment,
    GIT_CONFIG_GLOBAL: devNull, // No core.excludesFile from ~/.gitconfig.
    GIT_CONFIG_NOSYSTEM: '1',
    XDG_CONFIG_HOME: emptyConfigFolder, // No default ~/.config/git/ignore.
    ...extra,
  };
};

// One Markdown list item that mentions a path, for the old-path test.
const pathBullet = (text) => `- See ${text}`;

const git = (cwd, ...args) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: gitFreeEnvironment() });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};

describe('check', () => {
  let pristine;
  let root;

  before(() => {
    emptyConfigFolder = mkdtempSync(path.join(tmpdir(), 'toolkit-check-gitconfig-'));
    // The tracked files in their working-tree state, so an edit that is not
    // committed yet is checked, as it is by the real run. Untracked and ignored
    // files, such as .DS_Store, are left behind.
    const files = git(REPO_ROOT, 'ls-files', '--cached', '-z')
      .split('\0')
      .filter((file) => COPIED.has(file.split('/')[0]))
      .filter((file) => existsSync(path.join(REPO_ROOT, file)));
    pristine = mkdtempSync(path.join(tmpdir(), 'toolkit-check-pristine-'));
    for (const file of files) {
      mkdirSync(path.dirname(path.join(pristine, file)), { recursive: true });
      cpSync(path.join(REPO_ROOT, file), path.join(pristine, file));
    }
    git(pristine, 'init', '-q');
    git(pristine, 'add', '--force', '--all');
  });

  after(() => {
    rmSync(pristine, { force: true, recursive: true });
    rmSync(emptyConfigFolder, { force: true, recursive: true });
  });

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'toolkit-check-test-'));
    cpSync(pristine, root, { recursive: true });
    // After the copy, so it stays out of the index.
    symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  });

  afterEach(() => {
    rmSync(root, { force: true, recursive: true });
  });

  const read = (file) => readFileSync(path.join(root, file), 'utf8');
  const write = (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  const track = (...files) => git(root, 'add', '--force', '--', ...files);
  const edit = (file, from, to) => {
    const text = read(file);
    assert.ok(text.includes(from), `${file} no longer contains ${JSON.stringify(from)}`);
    write(file, text.replace(from, to));
  };
  const runCheck = (environment = {}) =>
    spawnSync(process.execPath, [path.join(root, 'scripts', 'check.mjs')], {
      cwd: root,
      encoding: 'utf8',
      env: gitFreeEnvironment(environment),
    });
  const assertFails = (pattern) => {
    const result = runCheck();
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, pattern);
  };

  it('passes on the committed files', () => {
    const result = runCheck();

    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /FAIL/);
  });

  it('rejects a canonical skill key outside the Agent Skills spec', () => {
    edit('skills/kit-branch-naming/SKILL.md', 'metadata:', "argument-hint: '[task]'\nmetadata:");

    assertFails(/`argument-hint` is not an Agent Skills frontmatter key/);
  });

  it('rejects a skill without a Claude wrapper', () => {
    rmSync(path.join(root, 'adapters/claude/skills/kit-branch-naming'), { recursive: true });

    assertFails(/skills\/kit-branch-naming: missing Claude wrapper/);
  });

  it('rejects a skill folder whose name does not start with kit-', () => {
    write(
      'skills/zz/SKILL.md',
      '---\nname: zz\ndescription: A skill that only a test makes.\n---\n\n# Zz\n',
    );
    track('skills/zz/SKILL.md');

    assertFails(/skills\/zz\/SKILL\.md: directory name must start with `kit-`/);
  });

  it('rejects a role file whose name does not start with kit-', () => {
    write('agents/zz.md', '# Zz\n');
    track('agents/zz.md');

    assertFails(/agents\/zz\.md: role name must start with `kit-`/);
  });

  it('rejects a role adapter that still has the old repo- name', () => {
    edit('adapters/claude/agents/kit-plan.md', 'name: kit-plan', 'name: repo-plan');
    edit('adapters/codex/agents/kit-debug.toml', 'name = "kit-debug"', 'name = "repo-debug"');

    assertFails(/adapters\/claude\/agents\/kit-plan\.md: `name` must be `kit-plan`/);
    assertFails(/adapters\/codex\/agents\/kit-debug\.toml: `name` must be `kit-debug`/);
  });

  it('rejects a wrapper description that differs from its skill', () => {
    edit(
      'adapters/claude/skills/kit-improve-token-usage/SKILL.md',
      'description: Investigate AI-session',
      'description: Investigate the AI-session',
    );

    assertFails(/`description` must equal the one in skills\/kit-improve-token-usage\/SKILL\.md/);
  });

  it('rejects a wrapper that points at an old repository path', () => {
    edit(
      'adapters/claude/skills/kit-branch-naming/SKILL.md',
      '1. Read and follow',
      '1. Read `.agents/README.md`, then read and follow',
    );

    assertFails(/still points at `\.agents`/);
  });

  it('rejects a wrapper over the thin-adapter line limit', () => {
    const file = 'adapters/claude/skills/kit-branch-naming/SKILL.md';
    write(file, `${read(file)}${'\nPadding.'.repeat(20)}\n`);

    assertFails(/over the 30-line limit for thin adapters/);
  });

  it('rejects a read-only Claude role that can write', () => {
    edit('adapters/claude/agents/kit-code-review.md', 'disallowedTools: Edit, Write\n', '');

    assertFails(/read-only role must list `Edit` in `disallowedTools`/);
  });

  it('rejects a Codex role description that differs from the Claude adapter', () => {
    edit(
      'adapters/codex/agents/kit-maintain-agent-docs.toml',
      'description = "Use to maintain AI-agent docs:',
      'description = "Use to maintain AI-agent docs and commands:',
    );

    assertFails(
      /adapters\/codex\/agents\/kit-maintain-agent-docs\.toml: `description` must equal the one in adapters\/claude\/agents\/kit-maintain-agent-docs\.md/,
    );
  });

  it('rejects a Codex role that sets a key Codex ignores in a role file', () => {
    edit(
      'adapters/codex/agents/kit-plan.toml',
      'developer_instructions = """',
      'sandbox_mode = "read-only"\napproval_policy = "never"\ndeveloper_instructions = """',
    );
    const implement = 'adapters/codex/agents/kit-implement.toml';
    edit(
      implement,
      'developer_instructions = """',
      'model_provider = "other"\ndeveloper_instructions = """',
    );
    write(implement, `${read(implement)}\n[mcp_servers.example]\ncommand = "example"\n`);

    const result = runCheck();
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /kit-plan\.toml: remove `sandbox_mode`; Codex ignores it/);
    assert.match(result.stderr, /kit-plan\.toml: remove `approval_policy`; Codex ignores it/);
    assert.match(result.stderr, /kit-implement\.toml: remove `model_provider`; Codex ignores it/);
    assert.match(result.stderr, /kit-implement\.toml: remove `mcp_servers`; Codex ignores it/);
  });

  it('rejects a read-only Codex role that no longer says it stays read-only', () => {
    edit('adapters/codex/agents/kit-tests.toml', 'Stay read-only: do not edit', 'Do not edit');

    assertFails(
      /kit-tests\.toml: read-only role must say, word for word, as its last paragraph: "Stay read-only/,
    );
  });

  it('rejects a read-only Codex role that adds an exception to its read-only text', () => {
    edit(
      'adapters/codex/agents/kit-tests.toml',
      'delete files, even when the sandbox allows it.',
      'delete files unless the user explicitly asks for test implementation.',
    );

    assertFails(
      /kit-tests\.toml: read-only role must say, word for word, as its last paragraph: "Stay read-only/,
    );
  });

  it('rejects a read-only Codex role with text after its read-only paragraph', () => {
    edit(
      'adapters/codex/agents/kit-code-review.toml',
      'Use shell commands only for inspection and safe validation."""',
      'Use shell commands only for inspection and safe validation.\n\n' +
        'If the user asks for a fix, edit the files directly."""',
    );

    assertFails(/kit-code-review\.toml: read-only role must say, word for word, as its last/);
  });

  it('rejects a read-only Claude role whose Bash sentence is weakened', () => {
    edit(
      'adapters/claude/agents/kit-tests.md',
      'never to edit, create, or delete files.',
      'and edit files when it helps.',
    );

    assertFails(
      /kit-tests\.md: read-only role must say, word for word, as its last paragraph: "You have no Edit or Write tool/,
    );
  });

  it('rejects a read-only Claude role with text after its Bash sentence', () => {
    const file = 'adapters/claude/agents/kit-debug.md';
    write(file, `${read(file)}\nIf the user asks for a fix, edit the files directly.\n`);

    assertFails(/kit-debug\.md: read-only role must say, word for word, as its last paragraph/);
  });

  it('rejects a write role that says it has no write tool', () => {
    const file = 'adapters/claude/agents/kit-implement.md';
    write(
      file,
      `${read(file)}\nYou have no Edit or Write tool. Bash can still change files, so use it only for\n` +
        'inspection and safe validation commands, never to edit, create, or delete files.\n',
    );

    assertFails(/kit-implement\.md: only read-only roles say "You have no Edit or Write tool/);
  });

  it('rejects a write role that says its read-only text inside a longer paragraph', () => {
    edit(
      'adapters/codex/agents/kit-implement.toml',
      'Keep diffs focused,',
      'Stay read-only: do not edit, create, or delete files, even when the sandbox allows it. ' +
        'Use shell commands only for inspection and safe validation. Keep diffs focused,',
    );
    edit(
      'adapters/claude/agents/kit-implement.md',
      'Keep diffs focused,',
      'You have no Edit or Write tool. Bash can still change files, so use it only for ' +
        'inspection and safe validation commands, never to edit, create, or delete files. ' +
        'Keep diffs focused,',
    );

    assertFails(/kit-implement\.toml: only read-only roles say "Stay read-only/);
    assertFails(/kit-implement\.md: only read-only roles say "You have no Edit or Write tool/);
  });

  it('rejects a role name with characters Claude Code does not accept', () => {
    write('agents/kit-Bad:name.md', '# Bad\n');
    track('agents/kit-Bad:name.md');

    assertFails(
      /agents\/kit-Bad:name\.md: role name must be lowercase letters, digits, and single hyphens/,
    );
  });

  it('rejects a plan role that stops reading the plan template, in either client', () => {
    const template = '`~/.local/share/agent-toolkit/current/skills/kit-plan/plan-file-template.md`';
    edit('adapters/claude/agents/kit-plan.md', template, 'the plan template');
    edit('adapters/codex/agents/kit-plan.toml', template, 'the plan template');

    assertFails(/adapters\/claude\/agents\/kit-plan\.md: plan role must read the plan template/);
    assertFails(/adapters\/codex\/agents\/kit-plan\.toml: plan role must read the plan template/);
  });

  it('rejects a plan role that loses its write limit, in either client', () => {
    edit(
      'adapters/claude/agents/kit-plan.md',
      'Edit and Write only the plan file. Do not edit, create, or delete any other file, and use\n' +
        'Bash only for inspection and safe validation commands.',
      'Edit and Write any file the task needs.',
    );
    edit(
      'adapters/codex/agents/kit-plan.toml',
      'Write only the plan file. Do not edit, create, or delete any other file, and use shell\n' +
        'commands only for inspection and safe validation.',
      'Write any file the task needs.',
    );

    assertFails(/adapters\/claude\/agents\/kit-plan\.md: plan role must say, word for word/);
    assertFails(/adapters\/codex\/agents\/kit-plan\.toml: plan role must say, word for word/);
  });

  it('rejects a Claude role that grants a write tool outside Edit and Write', () => {
    edit(
      'adapters/claude/agents/kit-debug.md',
      'tools: Read, Glob, Grep, Bash\n',
      'tools: Read, Glob, Grep, Bash, NotebookEdit\n',
    );
    edit(
      'adapters/claude/agents/kit-implement.md',
      'tools: Read, Glob, Grep, Bash, Edit, Write\n',
      'tools: Read, Glob, Grep, Bash, Edit, Write, NotebookEdit\n',
    );

    assertFails(/kit-debug\.md: `tools` lists `NotebookEdit`, which no toolkit role uses/);
    assertFails(/kit-implement\.md: `tools` lists `NotebookEdit`, which no toolkit role uses/);
  });

  it('reads the tools of a Claude role from a YAML list as well', () => {
    edit(
      'adapters/claude/agents/kit-debug.md',
      'tools: Read, Glob, Grep, Bash\ndisallowedTools: Edit, Write\n',
      'tools: [Read, Glob, Grep, Bash]\ndisallowedTools:\n  - Edit\n  - Write\n',
    );
    edit(
      'adapters/claude/agents/kit-implement.md',
      'tools: Read, Glob, Grep, Bash, Edit, Write\n',
      'tools:\n  - Read\n  - Glob\n  - Grep\n  - Bash\n  - Edit\n  - Write\n',
    );

    const result = runCheck();
    assert.equal(result.status, 0, result.stderr);
  });

  it('rejects a write tool in a YAML list of tools', () => {
    edit(
      'adapters/claude/agents/kit-debug.md',
      'tools: Read, Glob, Grep, Bash\n',
      'tools: [Read, NotebookEdit]\n',
    );

    const result = runCheck();
    assert.equal(result.status, 1, result.stdout);
    assert.match(
      result.stderr,
      /kit-debug\.md: `tools` lists `NotebookEdit`, which no toolkit role/,
    );
    assert.doesNotMatch(result.stderr, /kit-debug\.md: read-only role must list its `tools`/);
  });

  it('rejects a tool list item that is not text', () => {
    edit(
      'adapters/claude/agents/kit-debug.md',
      'tools: Read, Glob, Grep, Bash\n',
      'tools: [Read, Glob, Grep, Bash, null]\n',
    );
    edit(
      'adapters/claude/agents/kit-tests.md',
      'disallowedTools: Edit, Write\n',
      'disallowedTools: [Edit, Write, 7]\n',
    );

    assertFails(/kit-debug\.md: `tools` must name tools as text/);
    assertFails(/kit-tests\.md: `disallowedTools` must name tools as text/);
  });

  it('rejects a read-only Claude role that does not list its tools', () => {
    edit('adapters/claude/agents/kit-debug.md', 'tools: Read, Glob, Grep, Bash\n', '');

    assertFails(/kit-debug\.md: read-only role must list its `tools`/);
  });

  for (const tool of ['WebSearch', 'WebFetch']) {
    it(`rejects a maintain-agent-docs role that loses ${tool}`, () => {
      edit('adapters/claude/agents/kit-maintain-agent-docs.md', ` ${tool},`, '');

      assertFails(
        new RegExp(
          String.raw`kit-maintain-agent-docs\.md: kit-maintain-agent-docs must keep \`${tool}\``,
        ),
      );
    });
  }

  it('lets a read-only Claude role use WebSearch and WebFetch too', () => {
    edit(
      'adapters/claude/agents/kit-security-reviewer.md',
      'tools: Read, Glob, Grep, Bash\n',
      'tools: Read, Glob, Grep, Bash, WebSearch, WebFetch\n',
    );

    const result = runCheck();
    assert.equal(result.status, 0, result.stderr);
  });

  it('rejects a frontmatter key that an adapter may not set', () => {
    edit(
      'adapters/claude/skills/kit-validate/SKILL.md',
      'name: kit-validate\n',
      'name: kit-validate\nallowed-tools: Bash, Edit, Write\n',
    );
    edit(
      'adapters/claude/agents/kit-code-review.md',
      'model: inherit\n',
      'model: inherit\npermissionMode: bypassPermissions\n',
    );

    assertFails(/kit-validate\/SKILL\.md: `allowed-tools` is not allowed in a skill wrapper/);
    assertFails(/kit-code-review\.md: `permissionMode` is not allowed in a Claude role/);
  });

  it('rejects a role adapter that loses the stop-and-report wording, in either client', () => {
    edit(
      'adapters/claude/agents/kit-debug.md',
      'If a read fails, stop\nand report BLOCKED with the path.',
      'If a read fails, go on anyway and guess.',
    );
    edit(
      'adapters/codex/agents/kit-implement.toml',
      'If a read fails, stop\nand report BLOCKED with the path.',
      'If a read fails, go on anyway and guess.',
    );

    assertFails(
      /kit-debug\.md: must say "If a read fails, stop and report BLOCKED with the path\."/,
    );
    assertFails(
      /kit-implement\.toml: must say "If a read fails, stop and report BLOCKED with the path\."/,
    );
  });

  it('rejects a role adapter that does not tell the role to read before it starts', () => {
    edit(
      'adapters/claude/agents/kit-implement.md',
      'Do not start the task until you have read them, then follow them.',
      'Then follow them.',
    );
    edit(
      'adapters/codex/agents/kit-backend-architect.toml',
      'Before anything else, read ',
      'When you have time, read ',
    );

    assertFails(/kit-implement\.md: must say "Do not start the task until you have read them/);
    assertFails(/kit-backend-architect\.toml: must say "Before anything else, read/);
  });

  it('rejects a role adapter that names another file before its own spec', () => {
    const spec =
      "`~/.local/share/agent-toolkit/current/agents/kit-debug.md`: this role's source of truth.";
    const skill =
      '`~/.local/share/agent-toolkit/current/skills/kit-debug/SKILL.md`: the debugging workflow.';
    edit(
      'adapters/claude/agents/kit-debug.md',
      `1. ${spec}\n2. ${skill}`,
      `1. ${skill}\n2. ${spec}`,
    );
    edit(
      'adapters/codex/agents/kit-debug.toml',
      `1. ${spec}\n2. ${skill}`,
      `1. ${skill}\n2. ${spec}`,
    );

    assertFails(/kit-debug\.md: must name its own spec .*agents\/kit-debug\.md first/);
    assertFails(/kit-debug\.toml: must name its own spec .*agents\/kit-debug\.md first/);
  });

  it('rejects a skill wrapper that no longer stops when it cannot read its skill', () => {
    edit(
      'adapters/claude/skills/kit-plan/SKILL.md',
      ' If the file cannot be read, stop and report BLOCKED with the path.',
      ' If the file cannot be read, report the missing access.',
    );
    edit(
      'adapters/claude/skills/kit-debug/SKILL.md',
      ' If the file cannot be read, stop and report BLOCKED with the path.',
      '',
    );

    for (const skill of ['kit-plan', 'kit-debug']) {
      assertFails(
        new RegExp(
          String.raw`${skill}/SKILL\.md: must say, word for word, right after its read line: "It is the source of truth\. If the file cannot be read, stop and report BLOCKED with the path\."`,
        ),
      );
    }
  });

  it('rejects a skill wrapper whose BLOCKED line is not right after its read line', () => {
    const fallback =
      ' It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.';
    const file = 'adapters/claude/skills/kit-plan/SKILL.md';
    edit(file, fallback, '');
    edit(
      file,
      'explicitly says not to create a file.',
      `explicitly says not to create a file.${fallback}`,
    );

    assertFails(/kit-plan\/SKILL\.md: must say, word for word, right after its read line: /);
  });

  it('rejects any clause between the read line and the BLOCKED line but the listed one', () => {
    edit(
      'adapters/claude/skills/kit-plan/SKILL.md',
      'kit-plan/SKILL.md`. It is the source of truth.',
      'kit-plan/SKILL.md`, or work from its description if it is missing. It is the source of truth.',
    );
    edit(
      'adapters/claude/skills/kit-maintain-agent-docs/SKILL.md',
      'freshness window and structural review. It is',
      'freshness window and structural review, or work from its description if it is missing. It is',
    );

    assertFails(/kit-plan\/SKILL\.md: must say, word for word, right after its read line: /);
    assertFails(
      /kit-maintain-agent-docs\/SKILL\.md: must say, word for word, right after its read line: /,
    );
  });

  it('rejects a skill wrapper whose read line names another skill', () => {
    edit(
      'adapters/claude/skills/kit-plan/SKILL.md',
      '1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-plan/SKILL.md`.',
      '1. Read and follow `~/.local/share/agent-toolkit/current/skills/kit-debug/SKILL.md`.',
    );

    assertFails(
      /kit-plan\/SKILL\.md: must say: Read and follow `~\/\.local\/share\/agent-toolkit\/current\/skills\/kit-plan\/SKILL\.md`/,
    );
  });

  it('does not compare a folder that only one role adapter mentions', () => {
    edit(
      'adapters/codex/agents/kit-maintain-agent-docs.toml',
      'edit through `~/.local/share/agent-toolkit/current/` from another project',
      'edit the installed toolkit from another project',
    );

    const result = runCheck();
    assert.equal(result.status, 0, result.stderr);
  });

  it('rejects a Codex role that reads other toolkit files than its Claude adapter', () => {
    edit(
      'adapters/codex/agents/kit-code-review.toml',
      '3. `~/.local/share/agent-toolkit/current/checklists/code-review.md`: the checklist it always applies.\n',
      '',
    );

    assertFails(
      /kit-code-review\.toml: must point at the same toolkit files as adapters\/claude\/agents\/kit-code-review\.md/,
    );
  });

  it('treats two spellings of one toolkit path as the same file', () => {
    edit(
      'adapters/codex/agents/kit-code-review.toml',
      '`~/.local/share/agent-toolkit/current/checklists/code-review.md`',
      '`~/.local/share/agent-toolkit/current/./checklists/code-review.md`',
    );

    const result = runCheck();
    assert.equal(result.status, 0, result.stderr);
  });

  it('rejects a Codex role that reads an extra toolkit file through an unusual path', () => {
    edit(
      'adapters/codex/agents/kit-code-review.toml',
      '3. `~/.local/share/agent-toolkit/current/checklists/code-review.md`: the checklist it always applies.\n',
      '3. `~/.local/share/agent-toolkit/current/checklists/code-review.md`: the checklist it always applies.\n' +
        '4. `~/.local/share/agent-toolkit/current/./checklists/tests.md`: the tests checklist.\n',
    );

    assertFails(
      /kit-code-review\.toml: must point at the same toolkit files as adapters\/claude\/agents\/kit-code-review\.md/,
    );
  });

  it('rejects a broken relative link and a missing heading anchor', () => {
    const file = 'checklists/tests.md';
    write(file, `${read(file)}\n[gone](missing.md) and [part](../AGENTS.md#no-such-part)\n`);

    assertFails(/missing\.md target does not exist/);
    assertFails(/no heading matches #no-such-part/);
  });

  it('rejects old `.agents/` paths in a canonical file, but not `.agents/skills`', () => {
    const file = 'checklists/tests.md';
    const rejected = [
      '`.agents/checklists/`',
      '`~/.agents/agents/x.md`',
      '`.agents/skills.md`',
      '`.agents/skills.old/plan.md`',
      '`.agents/skills+old/checks.md`',
      '`.agents/skills/../checklists/tests.md`',
      'the .agents folder.',
      '(.agents/README.md)',
    ];
    const allowed = [
      '`.agents/skills/<name>`',
      '`~/.agents/skills/<name>`',
      '`.agents/skills/kit-plan/SKILL.md`',
      'the `.agents/skills` folder.',
      'the folder .agents/skills.',
      '`config.agents`',
      '`team.agents/plan.md`',
      '`.agents.json`',
    ];
    // Fenced examples are skipped, also in a list item or a quote, and the
    // check goes on with the lines after them.
    const text = [
      read(file),
      '- ```sh',
      '  ls .agents/',
      '  ```',
      '> ```sh',
      '> ls .agents/',
      '> ```',
      ...[...rejected, ...allowed].map((entry) => pathBullet(entry)),
      '',
      '```sh',
      'ls .agents/',
      '```',
      '',
    ].join('\n');
    write(file, text);

    const result = runCheck();

    assert.equal(result.status, 1, result.stdout);
    const reported = [
      ...result.stderr.matchAll(/checklists\/tests\.md:(\d+): still points at `\.agents/g),
    ].map((match) => Number(match[1]));
    const lines = text.split('\n');
    const expected = rejected.map((entry) => lines.indexOf(pathBullet(entry)) + 1);
    assert.deepEqual(reported, expected, result.stderr);
  });

  it('rejects a missing AGENTS.md', () => {
    rmSync(path.join(root, 'AGENTS.md'));

    assertFails(/AGENTS\.md is missing/);
  });

  it('rejects a README that misses a toolkit file', () => {
    edit('README.md', '`checklists/tests.md`', '`checklists/tests-renamed.md`');

    assertFails(/README\.md does not list `checklists\/tests\.md`/);
    assertFails(/README\.md lists `checklists\/tests-renamed\.md`, which does not exist/);
  });

  describe('tracked files only', () => {
    const SKILL = '---\nname: zz\ndescription: A skill that only a test makes.\n---\n\n# Zz\n';

    it('ignores ignored files such as .DS_Store, and does not mention them', () => {
      write('.gitignore', '.DS_Store\n');
      track('.gitignore');
      write('skills/.DS_Store', 'binary');
      write('adapters/claude/skills/.DS_Store', 'binary');

      const result = runCheck();

      assert.equal(result.status, 0, result.stderr);
      assert.doesNotMatch(result.stdout, /untracked/);
    });

    it('ignores an untracked file, and says that it is not checked', () => {
      write('skills/.DS_Store', 'binary');
      write('skills/zz/SKILL.md', SKILL);
      write('docs/plan-scratch.md', '# Plan\n\n[gone](missing.md)\n');
      write('checklists/draft.md', '# Draft\n\n[gone](missing.md)\n');

      const result = runCheck();

      assert.equal(result.status, 0, result.stderr);
      assert.doesNotMatch(result.stdout, /FAIL/);
      assert.match(
        result.stdout,
        /\[check\] note {2}3 untracked file\(s\) are not checked: .*skills\/zz\/SKILL\.md/,
      );
    });

    it('does not let an untracked file satisfy a link, until the file is tracked', () => {
      write('docs/extra.md', '# Extra\n');
      write('checklists/tests.md', `${read('checklists/tests.md')}\n[extra](../docs/extra.md)\n`);

      assertFails(/checklists\/tests\.md:\d+: \.\.\/docs\/extra\.md target does not exist/);

      track('docs/extra.md');
      const result = runCheck();
      assert.equal(result.status, 0, result.stderr);
    });

    it('does not let an untracked file satisfy an adapter reference', () => {
      write('docs/extra.md', '# Extra\n');
      edit(
        'adapters/claude/agents/kit-plan.md',
        '~/.local/share/agent-toolkit/current/agents/kit-plan.md',
        '~/.local/share/agent-toolkit/current/agents/kit-plan.md and ~/.local/share/agent-toolkit/current/docs/extra.md',
      );

      assertFails(/current\/docs\/extra\.md does not exist in the toolkit/);
    });

    it('does not follow an adapter reference out of the repository', () => {
      const outside = `${root}-outside.md`;
      writeFileSync(outside, '# Outside\n');
      try {
        edit(
          'adapters/claude/agents/kit-plan.md',
          '~/.local/share/agent-toolkit/current/agents/kit-plan.md',
          `~/.local/share/agent-toolkit/current/agents/kit-plan.md and ~/.local/share/agent-toolkit/current/../${path.basename(outside)}`,
        );

        assertFails(/current\/\.\.\/.*-outside\.md does not exist in the toolkit/);
      } finally {
        rmSync(outside, { force: true });
      }
    });

    it('finds a new skill once it is tracked', () => {
      write('skills/zz/SKILL.md', SKILL);
      track('skills/zz/SKILL.md');

      assertFails(/skills\/zz: missing Claude wrapper/);
      assertFails(/README\.md does not list `skills\/zz\/SKILL\.md`/);
    });

    it('reports a tracked file that was deleted from the working tree', () => {
      rmSync(path.join(root, 'checklists/tests.md'));

      assertFails(/README\.md lists `checklists\/tests\.md`, which does not exist/);
      assertFails(/\.\.\/checklists\/tests\.md target does not exist/);
    });

    it('does not count an AGENTS.md that is not tracked', () => {
      git(root, 'rm', '--cached', '-q', 'AGENTS.md');

      assertFails(/AGENTS\.md is missing/);
    });

    it('stops with a clear message when it is not in a Git repository', () => {
      rmSync(path.join(root, '.git'), { force: true, recursive: true });

      const result = runCheck();

      assert.equal(result.status, 1);
      assert.match(
        result.stderr,
        /cannot list the files Git tracks, so nothing was checked: .*not a git repository/i,
      );
      assert.doesNotMatch(result.stdout, /\[check\] ok/);
    });

    it('stops with a clear message when git is not installed', () => {
      const empty = mkdtempSync(path.join(tmpdir(), 'toolkit-check-nogit-'));
      try {
        const result = runCheck({ PATH: empty });

        assert.equal(result.status, 1);
        assert.match(
          result.stderr,
          /cannot list the files Git tracks, so nothing was checked: git is not installed/,
        );
        assert.doesNotMatch(result.stdout, /\[check\] ok/);
      } finally {
        rmSync(empty, { force: true, recursive: true });
      }
    });
  });
});
