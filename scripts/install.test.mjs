// Runs the real install.sh against a temporary home directory, one case per
// test. Each case compares the files and links in the home before and after, so
// a change to anything the installer does not own shows up as a failure.
//
// The home path contains a space on purpose. Set TOOLKIT_TEST_BASH to choose
// the bash that runs the script; CI uses /bin/bash on macOS, which is bash 3.2.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';

const REPO_ROOT = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const INSTALL = path.join(REPO_ROOT, 'install.sh');
const BASH = process.env.TOOLKIT_TEST_BASH ?? 'bash';
const DATA = '.local/share/agent-toolkit';

const listNames = (directory, keep) =>
  readdirSync(path.join(REPO_ROOT, directory), { withFileTypes: true })
    .filter((entry) => keep(entry))
    .map((entry) => entry.name)
    .toSorted();
const SKILLS = listNames('skills', (entry) => entry.isDirectory());
const CLAUDE_SKILLS = listNames('adapters/claude/skills', (entry) => entry.isDirectory());
const CLAUDE_AGENTS = listNames('adapters/claude/agents', (entry) => entry.name.endsWith('.md'));
const CODEX_AGENTS = listNames('adapters/codex/agents', (entry) => entry.name.endsWith('.toml'));

// The links a full install makes for the given tools, as destination -> target.
const expectedLinks = (home, tools = ['claude', 'codex']) => {
  const current = path.join(home, DATA, 'current');
  const links = new Map([[current, REPO_ROOT]]);
  if (tools.includes('claude')) {
    for (const name of CLAUDE_SKILLS) {
      links.set(
        path.join(home, '.claude/skills', name),
        path.join(current, 'adapters/claude/skills', name),
      );
    }
    for (const name of CLAUDE_AGENTS) {
      links.set(
        path.join(home, '.claude/agents', name),
        path.join(current, 'adapters/claude/agents', name),
      );
    }
    links.set(path.join(home, '.claude/CLAUDE.md'), path.join(current, 'AGENTS.md'));
  }
  if (tools.includes('codex')) {
    for (const name of SKILLS) {
      links.set(path.join(home, '.agents/skills', name), path.join(current, 'skills', name));
    }
    links.set(path.join(home, '.codex/AGENTS.md'), path.join(current, 'AGENTS.md'));
  }
  return links;
};

const isLink = (target) => {
  try {
    return lstatSync(target).isSymbolicLink();
  } catch {
    return false;
  }
};

const assertLinks = (links) => {
  for (const [destination, target] of links) {
    assert.ok(isLink(destination), `${destination} is not a link`);
    assert.equal(readlinkSync(destination), target, destination);
    assert.ok(existsSync(destination), `${destination} does not resolve`);
  }
};

// Codex role files are copied, because Codex does not load a symlinked one.
const assertCodexRoles = (home) => {
  for (const name of CODEX_AGENTS) {
    const destination = path.join(home, '.codex/agents', name);
    assert.equal(isLink(destination), false, `${destination} is a link`);
    assert.equal(
      readFileSync(destination, 'utf8'),
      readFileSync(path.join(REPO_ROOT, 'adapters/codex/agents', name), 'utf8'),
      destination,
    );
  }
};

// The tool a link is recorded under in the manifest.
const toolOf = (destination) => {
  if (destination.includes('/.claude/')) return 'claude';
  if (destination.includes('/.local/')) return 'shared';
  return 'codex';
};

// Every file, link, and directory under a root, with file bytes and link
// targets, as sorted text lines that can be compared.
const snapshot = (root) => {
  const lines = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      const relative = path.relative(root, full);
      if (entry.isSymbolicLink()) {
        lines.push(`link ${relative} -> ${readlinkSync(full)}`);
      } else if (entry.isDirectory()) {
        lines.push(`dir ${relative}`);
        walk(full);
      } else {
        lines.push(`file ${relative} ${readFileSync(full).toString('base64')}`);
      }
    }
  };
  walk(root);
  return lines.toSorted();
};
const withoutDirectories = (lines) => lines.filter((line) => !line.startsWith('dir '));

const write = (file, content = 'unrelated\n') => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
};

// A small stand-in for a toolkit checkout, with a copy of the installer.
const makeCheckout = (directory) => {
  write(path.join(directory, 'AGENTS.md'), '# Rules\n');
  write(path.join(directory, 'skills/alpha/SKILL.md'));
  write(path.join(directory, 'adapters/claude/skills/alpha/SKILL.md'));
  write(path.join(directory, 'adapters/claude/agents/planner.md'));
  write(path.join(directory, 'adapters/codex/agents/planner.toml'));
  cpSync(INSTALL, path.join(directory, 'install.sh'));
  return path.join(directory, 'install.sh');
};

// The role file in a stand-in toolkit folder.
const roleSource = (checkout) => path.join(checkout, 'adapters/codex/agents/planner.toml');

describe('install.sh', () => {
  let home;
  let scratch;

  beforeEach(() => {
    scratch = mkdtempSync(path.join(realpathSync(tmpdir()), 'toolkit install '));
    home = path.join(scratch, 'home dir');
    mkdirSync(home);
  });

  afterEach(() => {
    rmSync(scratch, { force: true, recursive: true });
  });

  const run = (args = [], { env = {}, script = INSTALL } = {}) => {
    const environment = { ...process.env };
    delete environment.CODEX_HOME;
    delete environment.CLAUDE_CONFIG_DIR;
    Object.assign(environment, { HOME: home }, env);
    // The timeout turns a hang in the installer into a failed test.
    const result = spawnSync(BASH, [script, ...args], {
      encoding: 'utf8',
      env: environment,
      timeout: 20_000,
    });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  };

  const firstClaudeSkill = () => path.join(home, '.claude/skills', CLAUDE_SKILLS[0]);
  const roleCopy = () => path.join(home, '.codex/agents/planner.toml');

  // A stand-in toolkit folder installed once, the way each copied-role case starts.
  const installStandIn = () => {
    const checkout = path.join(scratch, 'checkout');
    const script = makeCheckout(checkout);
    assert.equal(run([], { script }).status, 0);
    return { checkout, script };
  };

  const manifestLines = () =>
    readFileSync(path.join(home, DATA, 'manifest'), 'utf8')
      .trimEnd()
      .split('\n');

  // Files the installer must never touch, including bytes that are not text.
  const seedUnrelated = () => {
    write(path.join(home, '.bashrc'), 'export A=1\n');
    write(path.join(home, '.claude/settings.json'), Buffer.from([0, 255, 10, 123]));
    write(path.join(home, '.claude/CLAUDE.md'), 'my own claude rules\n');
    write(path.join(home, '.claude/skills/mine/SKILL.md'));
    write(path.join(home, '.claude/agents/mine.md'));
    write(path.join(home, '.agents/skills/other/SKILL.md'));
    write(path.join(home, '.codex/AGENTS.md'), 'my own codex rules\n');
    write(path.join(home, '.codex/agents/mine.toml'));
    write(path.join(home, '.local/share/other-app/data.txt'));
    write(path.join(home, DATA, 'notes.txt'));
  };

  describe('install', () => {
    it('links every skill, role, and instruction file into an empty home', () => {
      const result = run();
      assert.equal(result.status, 0, result.stderr);
      const links = expectedLinks(home);
      assertLinks(links);
      assertCodexRoles(home);
      const lines = manifestLines();
      const copies = lines.filter((line) => /\tcopy:\d+:\d+$/.test(line));
      assert.deepEqual(
        copies.map((line) => line.split('\t')[1]).toSorted(),
        CODEX_AGENTS.map((name) => path.join(home, '.codex/agents', name)),
      );
      assert.deepEqual(
        lines.filter((line) => !copies.includes(line)).toSorted(),
        [...links]
          .map(([destination, target]) => `${toolOf(destination)}\t${destination}\t${target}`)
          .toSorted(),
      );
    });

    it('sets up only claude with --tool claude', () => {
      const result = run(['--tool', 'claude']);
      assert.equal(result.status, 0, result.stderr);
      assertLinks(expectedLinks(home, ['claude']));
      assert.equal(existsSync(path.join(home, '.codex')), false);
      assert.equal(existsSync(path.join(home, '.agents')), false);
    });

    it('sets up only codex with --tool=codex', () => {
      const result = run(['--tool=codex']);
      assert.equal(result.status, 0, result.stderr);
      assertLinks(expectedLinks(home, ['codex']));
      assertCodexRoles(home);
      assert.equal(existsSync(path.join(home, '.claude')), false);
    });

    it('rejects an unknown tool and unknown options with a usage error', () => {
      for (const args of [['--tool', 'cursor'], ['--tool'], ['--bogus']]) {
        const result = run(args);
        assert.equal(result.status, 2, args.join(' '));
        assert.match(result.stderr, /Usage: install\.sh/);
      }
      assert.deepEqual(readdirSync(home), []);
    });

    it('keeps unrelated files and prints the import line for a non-empty instruction file', () => {
      seedUnrelated();
      const before = snapshot(home);
      const result = run();
      assert.equal(result.status, 0, result.stderr);

      const after = snapshot(home);
      for (const line of before) {
        assert.ok(after.includes(line), `changed or removed: ${line}`);
      }
      assert.match(result.stdout, /^ {4}@~\/\.local\/share\/agent-toolkit\/current\/AGENTS\.md$/m);
      assert.match(result.stdout, /Read ~\/\.local\/share\/agent-toolkit\/current\/AGENTS\.md/);

      const links = expectedLinks(home);
      links.delete(path.join(home, '.claude/CLAUDE.md'));
      links.delete(path.join(home, '.codex/AGENTS.md'));
      assertLinks(links);
      assert.equal(isLink(path.join(home, '.claude/CLAUDE.md')), false);
      assert.equal(isLink(path.join(home, '.codex/AGENTS.md')), false);
    });

    it('replaces an empty instruction file with a link', () => {
      write(path.join(home, '.claude/CLAUDE.md'), '');
      write(path.join(home, '.codex/AGENTS.md'), '');
      const result = run();
      assert.equal(result.status, 0, result.stderr);
      assertLinks(expectedLinks(home));
      assert.doesNotMatch(result.stdout, /Left alone/);
    });

    it('does nothing the second time', () => {
      seedUnrelated();
      assert.equal(run().status, 0);
      const before = snapshot(home);
      const result = run();
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(snapshot(home), before);
      assert.match(result.stdout, /Done\. 0 created, 0 replaced, \d+ already in place\./);
    });

    it('puts back a link the user deleted, without duplicating the manifest', () => {
      assert.equal(run().status, 0);
      const manifestBefore = manifestLines().length;
      rmSync(path.join(home, '.claude/skills', CLAUDE_SKILLS[0]));
      const result = run();
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Done\. 1 created/);
      assertLinks(expectedLinks(home));
      assert.equal(manifestLines().length, manifestBefore + 1);
      assert.equal(run(['--uninstall']).status, 0);
      assert.equal(existsSync(path.join(home, DATA, 'manifest')), false);
    });
  });

  describe('a destination that already exists', () => {
    const cases = {
      'a folder': () => write(path.join(firstClaudeSkill(), 'SKILL.md')),
      'a file': () => write(firstClaudeSkill()),
      'a link to somewhere else': () => {
        mkdirSync(path.dirname(firstClaudeSkill()), { recursive: true });
        symlinkSync(path.join(home, 'elsewhere'), firstClaudeSkill());
      },
      'a link with the right target that is not in the manifest': () => {
        mkdirSync(path.dirname(firstClaudeSkill()), { recursive: true });
        symlinkSync(
          path.join(home, DATA, 'current/adapters/claude/skills', CLAUDE_SKILLS[0]),
          firstClaudeSkill(),
        );
      },
    };

    for (const [label, setup] of Object.entries(cases)) {
      it(`stops before writing anything when it is ${label}`, () => {
        seedUnrelated();
        setup();
        const before = snapshot(home);
        const result = run();
        assert.equal(result.status, 1);
        assert.match(result.stderr, /nothing was changed/);
        assert.ok(result.stderr.includes(`~/.claude/skills/${CLAUDE_SKILLS[0]}`), result.stderr);
        assert.deepEqual(snapshot(home), before);
      });
    }

    it('reports every blocked destination, not only the first', () => {
      write(path.join(home, '.claude/skills', CLAUDE_SKILLS[0]));
      write(path.join(home, '.codex/agents', CODEX_AGENTS[0]));
      const before = snapshot(home);
      const result = run();
      assert.equal(result.status, 1);
      assert.ok(result.stderr.includes(`~/.claude/skills/${CLAUDE_SKILLS[0]}`));
      assert.ok(result.stderr.includes(`~/.codex/agents/${CODEX_AGENTS[0]}`));
      assert.deepEqual(snapshot(home), before);
    });

    it('stops when a parent folder is a file, and says so once', () => {
      write(path.join(home, '.claude'), 'not a folder');
      const before = snapshot(home);
      const result = run();
      assert.equal(result.status, 1);
      assert.equal(result.stderr.split('~/.claude exists and is not a directory').length, 2);
      assert.deepEqual(snapshot(home), before);
    });

    it('stops when two folders are really the same folder', () => {
      mkdirSync(path.join(home, '.agents'));
      mkdirSync(path.join(home, '.claude'));
      mkdirSync(path.join(home, 'shared'));
      symlinkSync(path.join(home, 'shared'), path.join(home, '.agents/skills'));
      symlinkSync(path.join(home, 'shared'), path.join(home, '.claude/skills'));
      const before = snapshot(home);
      const result = run();
      assert.equal(result.status, 1);
      assert.match(result.stderr, /more than one entry would write here/);
      assert.deepEqual(snapshot(home), before);
    });

    it('stops when the manifest says a link is ours but it now points elsewhere', () => {
      assert.equal(run().status, 0);
      const link = path.join(home, '.agents/skills', SKILLS[0]);
      rmSync(link);
      symlinkSync(path.join(home, 'elsewhere'), link);
      const before = snapshot(home);
      const result = run();
      assert.equal(result.status, 1);
      assert.match(result.stderr, /recorded in the manifest, but now points at/);
      assert.deepEqual(snapshot(home), before);
    });
  });

  describe('copied Codex roles', () => {
    it('replaces a link from an earlier install without writing through it', () => {
      const { checkout, script } = installStandIn();
      const target = path.join(home, DATA, 'current/adapters/codex/agents/planner.toml');
      rmSync(roleCopy());
      symlinkSync(target, roleCopy());
      const manifest = path.join(home, DATA, 'manifest');
      writeFileSync(manifest, `${readFileSync(manifest, 'utf8')}codex\t${roleCopy()}\t${target}\n`);
      const before = snapshot(checkout);

      assert.match(run(['--dry-run'], { script }).stdout, /would recopy: ~\/\.codex\/agents\//);
      assert.ok(isLink(roleCopy()));

      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Done\. 0 created, 1 replaced, \d+ already in place\./);
      assert.equal(isLink(roleCopy()), false);
      assert.deepEqual(snapshot(checkout), before);
    });

    it('copies again after the source changes', () => {
      const { checkout, script } = installStandIn();
      writeFileSync(roleSource(checkout), 'changed\n');
      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Done\. 0 created, 1 replaced, \d+ already in place\./);
      assert.equal(readFileSync(roleCopy(), 'utf8'), 'changed\n');
    });

    it('stops before writing anything when a copy was edited', () => {
      const { script } = installStandIn();
      writeFileSync(roleCopy(), 'my own edit\n');
      const before = snapshot(home);
      const result = run([], { script });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /was edited after the installer copied it/);
      assert.deepEqual(snapshot(home), before);
    });

    it('takes over a copy again once its edit is moved into the toolkit folder', () => {
      const { checkout, script } = installStandIn();
      writeFileSync(roleCopy(), 'my own edit\n');
      assert.equal(run([], { script }).status, 1);
      writeFileSync(roleSource(checkout), 'my own edit\n');
      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Done\. 0 created, 1 replaced, \d+ already in place\./);

      writeFileSync(roleSource(checkout), 'changed again\n');
      assert.equal(run([], { script }).status, 0);
      assert.equal(readFileSync(roleCopy(), 'utf8'), 'changed again\n');
      assert.equal(run(['--uninstall'], { script }).status, 0);
      assert.equal(existsSync(roleCopy()), false);
    });

    it('stops before writing anything when a role link is not in the manifest', () => {
      const role = path.join(home, '.codex/agents', CODEX_AGENTS[0]);
      mkdirSync(path.dirname(role), { recursive: true });
      symlinkSync(path.join(home, 'elsewhere.toml'), role);
      const before = snapshot(home);
      const result = run();
      assert.equal(result.status, 1);
      assert.match(result.stderr, /already exists \(a link to .*\) and is not in the manifest/);
      assert.deepEqual(snapshot(home), before);
    });

    it('stops before writing anything when a copy was turned into a link elsewhere', () => {
      const { script } = installStandIn();
      rmSync(roleCopy());
      symlinkSync(path.join(home, 'elsewhere.toml'), roleCopy());
      const before = snapshot(home);
      const result = run([], { script });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /recorded in the manifest, but now points at/);
      assert.deepEqual(snapshot(home), before);
    });

    it('never touches the toolkit folder when the roles folder links into it', () => {
      const { checkout, script } = installStandIn();
      const roles = path.join(home, '.codex/agents');
      rmSync(roles, { recursive: true });
      symlinkSync(path.join(checkout, 'adapters/codex/agents'), roles);
      const before = snapshot(checkout);

      const install = run([], { script });
      assert.equal(install.status, 1);
      assert.match(install.stderr, /is the toolkit's own file/);

      const uninstall = run(['--uninstall', '--tool', 'codex'], { script });
      assert.equal(uninstall.status, 0, uninstall.stderr);
      assert.match(uninstall.stdout, /Left alone: .*planner\.toml is the toolkit's own file/);
      assert.deepEqual(snapshot(checkout), before);
    });

    it('leaves an edited copy behind on uninstall', () => {
      const { script } = installStandIn();
      writeFileSync(roleCopy(), 'my own edit\n');
      const result = run(['--uninstall'], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Left alone: .*planner\.toml was changed/);
      assert.equal(readFileSync(roleCopy(), 'utf8'), 'my own edit\n');
    });

    it('removes an unchanged copy even after the source changes', () => {
      const { checkout, script } = installStandIn();
      writeFileSync(roleSource(checkout), 'changed\n');
      assert.equal(run(['--uninstall'], { script }).status, 0);
      assert.equal(existsSync(roleCopy()), false);
    });
  });

  describe('--dry-run', () => {
    it('writes nothing for an install into an empty home', () => {
      const result = run(['--dry-run']);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(readdirSync(home), []);
      assert.match(result.stdout, /would link: ~\/\.claude\/skills\//);
      assert.match(result.stdout, /Dry run, nothing was changed\. \d+ would be created/);
    });

    it('writes nothing for an install into a busy home', () => {
      seedUnrelated();
      const before = snapshot(home);
      const result = run(['--dry-run']);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(snapshot(home), before);
    });

    it('still stops on a blocked destination', () => {
      write(path.join(home, '.claude/skills', CLAUDE_SKILLS[0]));
      const before = snapshot(home);
      const result = run(['--dry-run']);
      assert.equal(result.status, 1);
      assert.deepEqual(snapshot(home), before);
    });

    it('writes nothing for an uninstall', () => {
      assert.equal(run().status, 0);
      const before = snapshot(home);
      const result = run(['--uninstall', '--dry-run']);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /would remove: /);
      assert.deepEqual(snapshot(home), before);
    });
  });

  describe('--uninstall', () => {
    it('puts a busy home back as it was', () => {
      seedUnrelated();
      const before = snapshot(home);
      assert.equal(run().status, 0);
      const result = run(['--uninstall']);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Done\. \d+ removed, 0 left alone, 0 already gone\./);
      // Folders the installer made, such as ~/.codex/agents, may stay behind.
      assert.deepEqual(withoutDirectories(snapshot(home)), withoutDirectories(before));
    });

    it('removes the links that replaced empty instruction files', () => {
      write(path.join(home, '.claude/CLAUDE.md'), '');
      assert.equal(run().status, 0);
      assert.equal(run(['--uninstall']).status, 0);
      assert.equal(existsSync(path.join(home, '.claude/CLAUDE.md')), false);
      assert.equal(existsSync(path.join(home, DATA)), false);
    });

    it('leaves a link the user changed and removes the rest', () => {
      seedUnrelated();
      assert.equal(run().status, 0);
      const changed = path.join(home, '.claude/skills', CLAUDE_SKILLS[0]);
      const replaced = path.join(home, '.claude/agents', CLAUDE_AGENTS[0]);
      const gone = path.join(home, '.codex/agents', CODEX_AGENTS[0]);
      rmSync(changed);
      symlinkSync(path.join(home, 'elsewhere'), changed);
      rmSync(replaced);
      write(replaced, 'my own agent\n');
      rmSync(gone);

      const result = run(['--uninstall']);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Left alone: ~\/\.claude\/skills\/.* no longer points/);
      assert.match(result.stdout, /Done\. \d+ removed, 2 left alone, 1 already gone\./);

      const remaining = withoutDirectories(snapshot(home));
      assert.ok(
        remaining.includes(
          `link ${path.relative(home, changed)} -> ${path.join(home, 'elsewhere')}`,
        ),
      );
      assert.ok(
        remaining.some((line) => line.startsWith(`file ${path.relative(home, replaced)} `)),
      );
      assert.equal(remaining.filter((line) => line.startsWith('link ')).length, 1);
      assert.equal(existsSync(path.join(home, DATA, 'manifest')), false);
      assert.ok(existsSync(path.join(home, DATA, 'notes.txt')));
    });

    it('removes one tool at a time and keeps current until the last one goes', () => {
      assert.equal(run().status, 0);
      assert.equal(run(['--uninstall', '--tool', 'claude']).status, 0);
      assertLinks(expectedLinks(home, ['codex']));
      assertCodexRoles(home);
      assert.equal(isLink(path.join(home, '.claude/skills', CLAUDE_SKILLS[0])), false);
      assert.deepEqual(
        manifestLines().toSorted(),
        manifestLines()
          .filter((line) => !line.startsWith('claude\t'))
          .toSorted(),
      );

      assert.equal(run(['--uninstall', '--tool', 'codex']).status, 0);
      assert.equal(existsSync(path.join(home, DATA)), false);
    });

    it('does nothing when nothing was installed', () => {
      seedUnrelated();
      const before = snapshot(home);
      const result = run(['--uninstall']);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Nothing to uninstall/);
      assert.deepEqual(snapshot(home), before);
    });

    it('never removes an entry the manifest does not list', () => {
      assert.equal(run(['--tool', 'claude']).status, 0);
      const stranger = path.join(home, '.claude/skills/stranger');
      symlinkSync(path.join(home, 'elsewhere'), stranger);
      assert.equal(run(['--uninstall']).status, 0);
      assert.ok(isLink(stranger));
    });
  });

  describe('environment', () => {
    it('rejects a CODEX_HOME other than ~/.codex', () => {
      const result = run([], { env: { CODEX_HOME: path.join(home, 'elsewhere') } });
      assert.equal(result.status, 1);
      assert.match(
        result.stderr,
        /CODEX_HOME is set to .* only the default ~\/\.codex is supported/,
      );
      assert.deepEqual(readdirSync(home), []);
    });

    it('rejects a CLAUDE_CONFIG_DIR other than ~/.claude, also for an uninstall', () => {
      for (const args of [[], ['--uninstall']]) {
        const result = run(args, { env: { CLAUDE_CONFIG_DIR: path.join(home, 'elsewhere') } });
        assert.equal(result.status, 1);
        assert.match(result.stderr, /CLAUDE_CONFIG_DIR is set to /);
      }
      assert.deepEqual(readdirSync(home), []);
    });

    it('accepts the default folders, with or without a trailing slash', () => {
      const result = run([], {
        env: { CODEX_HOME: `${home}/.codex/`, CLAUDE_CONFIG_DIR: `${home}/.claude` },
      });
      assert.equal(result.status, 0, result.stderr);
      assertLinks(expectedLinks(home));
    });

    it('ignores the variable of a tool that is not being set up', () => {
      const result = run(['--tool', 'claude'], { env: { CODEX_HOME: '/elsewhere' } });
      assert.equal(result.status, 0, result.stderr);
      assertLinks(expectedLinks(home, ['claude']));
    });

    it('needs an absolute HOME', () => {
      const result = run([], { env: { HOME: 'relative/home' } });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /HOME must be an absolute path/);
    });

    it('stops when HOME is not a directory that exists', () => {
      for (const missing of [path.join(home, 'missing'), '/nonexistent/home']) {
        const result = run(['--dry-run'], { env: { HOME: missing } });
        assert.equal(result.status, 1);
        assert.match(result.stderr, /HOME is not a directory/);
      }
    });

    it('refuses a manifest it cannot read', () => {
      write(path.join(home, DATA, 'manifest'), 'claude\tonly-two-fields\n');
      const before = snapshot(home);
      for (const args of [[], ['--uninstall']]) {
        const result = run(args);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /manifest is malformed \(line 1\)/);
      }
      assert.deepEqual(snapshot(home), before);
    });

    it('refuses a manifest entry outside the home folder', () => {
      write(path.join(home, DATA, 'manifest'), 'claude\t/etc/passwd\t/etc/passwd\n');
      const result = run(['--uninstall']);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /manifest is malformed/);
    });
  });

  describe('where it runs from', () => {
    it('follows a symlinked installer back to the checkout', () => {
      const linked = path.join(scratch, 'bin/toolkit-install');
      mkdirSync(path.dirname(linked));
      symlinkSync(INSTALL, linked);
      const result = run([], { script: linked });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readlinkSync(path.join(home, DATA, 'current')), REPO_ROOT);
    });

    it('points current at the new checkout when it runs from another one', () => {
      const first = makeCheckout(path.join(scratch, 'first'));
      const second = makeCheckout(path.join(scratch, 'second'));
      assert.equal(run([], { script: first }).status, 0);
      assert.equal(readlinkSync(path.join(home, DATA, 'current')), path.join(scratch, 'first'));

      const result = run([], { script: second });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Done\. 0 created, 1 replaced, \d+ already in place\./);
      assert.equal(readlinkSync(path.join(home, DATA, 'current')), path.join(scratch, 'second'));
      assert.ok(existsSync(path.join(home, '.claude/skills/alpha/SKILL.md')));

      assert.equal(run(['--uninstall'], { script: second }).status, 0);
      assert.equal(existsSync(path.join(home, DATA)), false);
    });

    it('leaves current alone when the checkout already sits there', () => {
      const script = makeCheckout(path.join(home, DATA, 'current'));
      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(lstatSync(path.join(home, DATA, 'current')).isDirectory(), true);
      assert.equal(
        manifestLines().some((line) => line.startsWith('shared\t')),
        false,
      );
      assert.ok(existsSync(path.join(home, '.agents/skills/alpha/SKILL.md')));

      assert.equal(run(['--uninstall'], { script }).status, 0);
      assert.ok(existsSync(script));
    });

    it('stops when the folder around it is not a toolkit checkout', () => {
      const lonely = path.join(scratch, 'lonely');
      mkdirSync(lonely);
      cpSync(INSTALL, path.join(lonely, 'install.sh'));
      const result = run([], { script: path.join(lonely, 'install.sh') });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /does not look like a toolkit checkout/);
      assert.deepEqual(readdirSync(home), []);
    });
  });
});
