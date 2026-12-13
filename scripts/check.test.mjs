// Runs the real check against a copy of the repository, after one change per
// test, so each rule is shown to pass on the committed files and to fail on a
// known problem.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const COPIED = [
  'skills',
  'agents',
  'checklists',
  'rules',
  'adapters',
  'scripts',
  'AGENTS.md',
  'README.md',
];

describe('check', () => {
  let pristine;
  let root;

  before(() => {
    pristine = mkdtempSync(path.join(tmpdir(), 'toolkit-check-pristine-'));
    for (const entry of COPIED) {
      cpSync(path.join(REPO_ROOT, entry), path.join(pristine, entry), { recursive: true });
    }
  });

  after(() => {
    rmSync(pristine, { force: true, recursive: true });
  });

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'toolkit-check-test-'));
    cpSync(pristine, root, { recursive: true });
    symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  });

  afterEach(() => {
    rmSync(root, { force: true, recursive: true });
  });

  const read = (file) => readFileSync(path.join(root, file), 'utf8');
  const write = (file, text) => writeFileSync(path.join(root, file), text);
  const edit = (file, from, to) => {
    const text = read(file);
    assert.ok(text.includes(from), `${file} no longer contains ${JSON.stringify(from)}`);
    write(file, text.replace(from, to));
  };
  const runCheck = () =>
    spawnSync(process.execPath, [path.join(root, 'scripts', 'check.mjs')], {
      cwd: root,
      encoding: 'utf8',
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
    edit('skills/branch-naming/SKILL.md', 'metadata:', "argument-hint: '[task]'\nmetadata:");

    assertFails(/`argument-hint` is not an Agent Skills frontmatter key/);
  });

  it('rejects a skill without a Claude wrapper', () => {
    rmSync(path.join(root, 'adapters/claude/skills/branch-naming'), { recursive: true });

    assertFails(/skills\/branch-naming: missing Claude wrapper/);
  });

  it('rejects a wrapper description that differs from its skill', () => {
    edit(
      'adapters/claude/skills/branch-naming/SKILL.md',
      'description: Branch name format',
      'description: Changed branch name format',
    );

    assertFails(/`description` must equal the one in skills\/branch-naming\/SKILL\.md/);
  });

  it('rejects a wrapper that points at an old repository path', () => {
    edit(
      'adapters/claude/skills/branch-naming/SKILL.md',
      '1. Read `AGENTS.md`.',
      '1. Read `.agents/README.md`.',
    );

    assertFails(/still points at `\.agents`/);
  });

  it('rejects a wrapper over the thin-adapter line limit', () => {
    const file = 'adapters/claude/skills/branch-naming/SKILL.md';
    write(file, `${read(file)}${'\nPadding.'.repeat(20)}\n`);

    assertFails(/over the 30-line limit for thin adapters/);
  });

  it('rejects a read-only Claude role that can write', () => {
    edit('adapters/claude/agents/plan.md', 'disallowedTools: Edit, Write\n', '');

    assertFails(/read-only role must list `Edit` in `disallowedTools`/);
  });

  it('rejects a read-only Codex role without a read-only sandbox', () => {
    edit(
      'adapters/codex/agents/plan.toml',
      'sandbox_mode = "read-only"',
      'sandbox_mode = "workspace-write"',
    );

    assertFails(/read-only role must set `sandbox_mode = "read-only"`/);
  });

  it('rejects a broken relative link and a missing heading anchor', () => {
    const file = 'checklists/tests.md';
    write(file, `${read(file)}\n[gone](missing.md) and [part](../rules/project.md#no-such-part)\n`);

    assertFails(/missing\.md target does not exist/);
    assertFails(/no heading matches #no-such-part/);
  });

  it('asks to drop an allowlisted link once it resolves', () => {
    write('rules/repo-map.md', '# Repo Map\n');

    assertFails(/\.\.\/rules\/repo-map\.md now resolves; remove it from the allowlist/);
  });

  it('rejects an AGENTS.md that differs from a fresh build', () => {
    write('AGENTS.md', `${read('AGENTS.md')}\nHand edit.\n`);

    assertFails(/AGENTS\.md differs from a fresh build/);
  });

  it('rejects a README that misses a toolkit file', () => {
    edit('README.md', '`checklists/tests.md`', '`checklists/tests-renamed.md`');

    assertFails(/README\.md does not list `checklists\/tests\.md`/);
    assertFails(/README\.md lists `checklists\/tests-renamed\.md`, which does not exist/);
  });
});
