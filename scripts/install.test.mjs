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
  renameSync,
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
// A skill folder counts only with a SKILL.md, as in install.sh, so a folder that git
// left behind with an ignored file such as .DS_Store is skipped.
const hasSkill = (directory) => (entry) =>
  entry.isDirectory() && existsSync(path.join(REPO_ROOT, directory, entry.name, 'SKILL.md'));
const SKILLS = listNames('skills', hasSkill('skills'));
const CLAUDE_SKILLS = listNames('adapters/claude/skills', hasSkill('adapters/claude/skills'));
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

// A skill or role name from before the rename, which had no `kit-` prefix.
const oldName = (name) => name.replace(/^kit-/, '');

// The closing line of an install.
const summary = (created, replaced, removed = 0, left = 0) =>
  new RegExp(
    String.raw`^Done\. ${created} created, ${replaced} replaced, \d+ already in place, ${removed} removed, ${left} left alone\.$`,
    'm',
  );

// A second skill and a second role, in the places the installer links or copies
// from, and where it puts them. The skill name uses every kind of character a
// name may have.
const EXTRA_SOURCES = [
  'skills/kit-beta-2.0_a/SKILL.md',
  'adapters/claude/skills/kit-beta-2.0_a/SKILL.md',
  'adapters/claude/agents/kit-reviewer.md',
  'adapters/codex/agents/kit-reviewer.toml',
];
const EXTRA_DESTINATIONS = [
  '.claude/skills/kit-beta-2.0_a',
  '.agents/skills/kit-beta-2.0_a',
  '.claude/agents/kit-reviewer.md',
  '.codex/agents/kit-reviewer.toml',
];

// Takes the extra skill and role out of a stand-in toolkit folder.
const dropExtras = (checkout) => {
  for (const source of EXTRA_SOURCES) {
    const isSkill = source.endsWith('/SKILL.md');
    rmSync(path.join(checkout, isSkill ? path.dirname(source) : source), {
      force: true,
      recursive: true,
    });
  }
};

const write = (file, content = 'unrelated\n') => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
};

// A small stand-in for a toolkit checkout, with a copy of the installer.
const makeCheckout = (directory) => {
  write(path.join(directory, 'AGENTS.md'), '# Rules\n');
  write(path.join(directory, 'skills/kit-alpha/SKILL.md'));
  write(path.join(directory, 'adapters/claude/skills/kit-alpha/SKILL.md'));
  write(path.join(directory, 'adapters/claude/agents/kit-planner.md'));
  write(path.join(directory, 'adapters/codex/agents/kit-planner.toml'));
  cpSync(INSTALL, path.join(directory, 'install.sh'));
  return path.join(directory, 'install.sh');
};

// The role file in a stand-in toolkit folder.
const roleSource = (checkout) => path.join(checkout, 'adapters/codex/agents/kit-planner.toml');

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
  const roleCopy = () => path.join(home, '.codex/agents/kit-planner.toml');
  const isPresent = (destination) =>
    isLink(path.join(home, destination)) || existsSync(path.join(home, destination));

  // A stand-in toolkit folder installed once, the way each copied-role case starts.
  const installStandIn = () => {
    const checkout = path.join(scratch, 'checkout');
    const script = makeCheckout(checkout);
    assert.equal(run([], { script }).status, 0);
    return { checkout, script };
  };

  // The stand-in folder with the extra skill and role added, installed once.
  const installWithExtras = () => {
    const checkout = path.join(scratch, 'checkout');
    const script = makeCheckout(checkout);
    for (const file of EXTRA_SOURCES) write(path.join(checkout, file));
    const result = run([], { script });
    assert.equal(result.status, 0, result.stderr);
    for (const destination of EXTRA_DESTINATIONS) {
      assert.ok(isPresent(destination), destination);
    }
    return { checkout, script };
  };

  const manifestLines = () =>
    readFileSync(path.join(home, DATA, 'manifest'), 'utf8')
      .trimEnd()
      .split('\n');

  const recorded = (destination) =>
    manifestLines().some((line) => line.split('\t')[1] === path.join(home, destination));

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

  // What an installer from before the rename left behind for the old names:
  // the links and role copies in the home folder, and the manifest that records
  // them. The installer no longer makes such names, so the state is written by hand.
  const seedOldInstall = (oldCheckout, oldNames) => {
    const current = path.join(home, DATA, 'current');
    mkdirSync(path.dirname(current), { recursive: true });
    symlinkSync(oldCheckout, current);
    const lines = [`shared\t${current}\t${oldCheckout}`];
    const link = (tool, destination, target) => {
      mkdirSync(path.dirname(destination), { recursive: true });
      symlinkSync(target, destination);
      lines.push(`${tool}\t${destination}\t${target}`);
    };
    link('claude', path.join(home, '.claude/CLAUDE.md'), path.join(current, 'AGENTS.md'));
    link('codex', path.join(home, '.codex/AGENTS.md'), path.join(current, 'AGENTS.md'));
    for (const name of oldNames.skills) {
      link(
        'claude',
        path.join(home, '.claude/skills', name),
        path.join(current, 'adapters/claude/skills', name),
      );
      link('codex', path.join(home, '.agents/skills', name), path.join(current, 'skills', name));
    }
    for (const name of oldNames.claudeAgents) {
      link(
        'claude',
        path.join(home, '.claude/agents', name),
        path.join(current, 'adapters/claude/agents', name),
      );
    }
    for (const name of oldNames.codexAgents) {
      const destination = path.join(home, '.codex/agents', name);
      write(destination);
      const [sum, size] = spawnSync('cksum', { encoding: 'utf8', input: 'unrelated\n' })
        .stdout.trim()
        .split(/\s+/);
      lines.push(`codex\t${destination}\tcopy:${sum}:${size}`);
    }
    writeFileSync(path.join(home, DATA, 'manifest'), `${lines.join('\n')}\n`);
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
      assert.match(result.stdout, summary(0, 0));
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

  describe("names that are not the toolkit's", () => {
    const DRAFTS = [
      'skills/draft/SKILL.md',
      'adapters/claude/skills/draft/SKILL.md',
      'adapters/claude/agents/draft.md',
      'adapters/codex/agents/draft.toml',
      'skills/my draft/SKILL.md',
    ];
    const DRAFT_DESTINATIONS = [
      '.claude/skills/draft',
      '.agents/skills/draft',
      '.claude/agents/draft.md',
      '.codex/agents/draft.toml',
    ];

    it('leaves out a skill or role without the kit- prefix, and says so', () => {
      const checkout = path.join(scratch, 'checkout');
      const script = makeCheckout(checkout);
      for (const file of DRAFTS) write(path.join(checkout, file));

      const result = run([], { script });

      assert.equal(result.status, 0, result.stderr);
      for (const skipped of [
        'skills/draft',
        'skills/my draft',
        'adapters/claude/skills/draft',
        'adapters/claude/agents/draft.md',
        'adapters/codex/agents/draft.toml',
      ]) {
        assert.ok(
          result.stdout
            .split('\n')
            .includes(`Skipped ${skipped}: the name does not start with kit-.`),
          `${skipped}\n${result.stdout}`,
        );
      }
      for (const destination of DRAFT_DESTINATIONS) assert.equal(isPresent(destination), false);
      assert.equal(
        manifestLines().some((line) => line.includes('draft')),
        false,
      );
      assert.match(result.stdout, summary(7, 0));
    });

    it('says so only for the tool it sets up', () => {
      const checkout = path.join(scratch, 'checkout');
      const script = makeCheckout(checkout);
      for (const file of DRAFTS) write(path.join(checkout, file));

      const result = run(['--tool', 'codex', '--dry-run'], { script });

      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /^Skipped skills\/draft: /m);
      assert.match(result.stdout, /^Skipped adapters\/codex\/agents\/draft\.toml: /m);
      assert.doesNotMatch(result.stdout, /adapters\/claude/);
    });

    for (const source of [
      'skills/kit-bad name/SKILL.md',
      'adapters/claude/agents/kit-bad:role.md',
    ]) {
      it(`stops before writing anything on ${source}, a kit- name with a character it does not take`, () => {
        const checkout = path.join(scratch, 'checkout');
        const script = makeCheckout(checkout);
        write(path.join(checkout, source));
        const name = source.endsWith('/SKILL.md')
          ? path.basename(path.dirname(source))
          : path.basename(source);
        const before = snapshot(home);

        const result = run([], { script });

        assert.equal(result.status, 1);
        assert.ok(
          result.stderr
            .split('\n')
            .includes(`install.sh: unsupported name in the toolkit: ${name}`),
          result.stderr,
        );
        assert.deepEqual(snapshot(home), before);
      });
    }

    it('does not mention a folder that holds no SKILL.md', () => {
      const checkout = path.join(scratch, 'checkout');
      const script = makeCheckout(checkout);
      mkdirSync(path.join(checkout, 'skills/leftover'));
      mkdirSync(path.join(checkout, 'adapters/claude/skills/leftover'));

      const result = run([], { script });

      assert.equal(result.status, 0, result.stderr);
      assert.doesNotMatch(result.stdout, /Skipped/);
    });

    it('removes an earlier install of a name without the prefix', () => {
      const checkout = path.join(scratch, 'checkout');
      const script = makeCheckout(checkout);
      assert.equal(run([], { script }).status, 0);
      // The state an installer from before the prefix rule left: a draft skill that it linked.
      const current = path.join(home, DATA, 'current');
      const link = path.join(home, '.claude/skills/draft');
      symlinkSync(path.join(current, 'adapters/claude/skills/draft'), link);
      const manifest = path.join(home, DATA, 'manifest');
      writeFileSync(
        manifest,
        `${readFileSync(manifest, 'utf8')}claude\t${link}\t${path.join(current, 'adapters/claude/skills/draft')}\n`,
      );
      write(path.join(checkout, 'adapters/claude/skills/draft/SKILL.md'));

      const result = run([], { script });

      assert.equal(result.status, 0, result.stderr);
      assert.ok(
        result.stdout.includes('remove: ~/.claude/skills/draft (no longer in the toolkit)'),
      );
      assert.equal(isPresent('.claude/skills/draft'), false);
      assert.equal(recorded('.claude/skills/draft'), false);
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

    it('names the blocked folder instead of crashing when current is already the checkout', () => {
      const script = makeCheckout(path.join(home, DATA, 'current'));
      // A second Claude skill, so that two destinations share the blocked folder.
      write(path.join(home, DATA, 'current/adapters/claude/skills/kit-beta/SKILL.md'));
      write(path.join(home, '.claude/skills'), 'not a folder');
      const before = snapshot(home);

      const result = run(['--tool', 'claude', '--dry-run'], { script });

      assert.equal(result.status, 1);
      assert.doesNotMatch(result.stderr, /unbound variable/);
      assert.match(result.stderr, /nothing was changed/);
      assert.equal(result.stderr.split('~/.claude/skills exists and is not a directory').length, 2);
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
      const target = path.join(home, DATA, 'current/adapters/codex/agents/kit-planner.toml');
      rmSync(roleCopy());
      symlinkSync(target, roleCopy());
      const manifest = path.join(home, DATA, 'manifest');
      writeFileSync(manifest, `${readFileSync(manifest, 'utf8')}codex\t${roleCopy()}\t${target}\n`);
      const before = snapshot(checkout);

      assert.match(run(['--dry-run'], { script }).stdout, /would recopy: ~\/\.codex\/agents\//);
      assert.ok(isLink(roleCopy()));

      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, summary(0, 1));
      assert.equal(isLink(roleCopy()), false);
      assert.deepEqual(snapshot(checkout), before);
    });

    it('copies again after the source changes', () => {
      const { checkout, script } = installStandIn();
      writeFileSync(roleSource(checkout), 'changed\n');
      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, summary(0, 1));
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
      assert.match(result.stdout, summary(0, 1));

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
      assert.match(uninstall.stdout, /Left alone: .*kit-planner\.toml is the toolkit's own file/);
      assert.deepEqual(snapshot(checkout), before);
    });

    it('leaves an edited copy behind on uninstall', () => {
      const { script } = installStandIn();
      writeFileSync(roleCopy(), 'my own edit\n');
      const result = run(['--uninstall'], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Left alone: .*kit-planner\.toml was changed/);
      assert.equal(readFileSync(roleCopy(), 'utf8'), 'my own edit\n');
    });

    it('removes an unchanged copy even after the source changes', () => {
      const { checkout, script } = installStandIn();
      writeFileSync(roleSource(checkout), 'changed\n');
      assert.equal(run(['--uninstall'], { script }).status, 0);
      assert.equal(existsSync(roleCopy()), false);
    });
  });

  describe('entries the toolkit no longer has', () => {
    it('removes the links and the role copy of a skill and a role that were dropped', () => {
      seedUnrelated();
      const { checkout, script } = installWithExtras();
      const unrelated = snapshot(home).filter((line) => line.includes('.bashrc'));
      dropExtras(checkout);

      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      for (const destination of EXTRA_DESTINATIONS) {
        assert.equal(isPresent(destination), false, destination);
        assert.equal(recorded(destination), false, destination);
        assert.ok(
          result.stdout.split('\n').includes(`remove: ~/${destination} (no longer in the toolkit)`),
          result.stdout,
        );
      }
      assert.match(result.stdout, summary(0, 0, 4));

      // What the toolkit still has, and what is not the toolkit's, stays.
      assert.ok(isLink(path.join(home, '.claude/skills/kit-alpha')));
      assert.ok(isLink(path.join(home, '.agents/skills/kit-alpha')));
      assert.ok(isLink(path.join(home, '.claude/agents/kit-planner.md')));
      assert.equal(readFileSync(roleCopy(), 'utf8'), 'unrelated\n');
      assert.ok(existsSync(path.join(home, '.claude/skills/mine/SKILL.md')));
      assert.ok(existsSync(path.join(home, '.codex/agents/mine.toml')));
      for (const line of unrelated) assert.ok(snapshot(home).includes(line));

      // The next run has nothing left to do, and the toolkit's own files are untouched.
      const before = snapshot(home);
      const again = run([], { script });
      assert.equal(again.status, 0, again.stderr);
      assert.match(again.stdout, summary(0, 0));
      assert.deepEqual(snapshot(home), before);

      assert.equal(run(['--uninstall'], { script }).status, 0);
      assert.equal(existsSync(path.join(home, DATA, 'manifest')), false);
    });

    it('swaps the old name for the new one when a skill and a role are renamed', () => {
      const { checkout, script } = installStandIn();
      const move = (from, to) => renameSync(path.join(checkout, from), path.join(checkout, to));
      move('skills/kit-alpha', 'skills/kit-delta');
      move('adapters/claude/skills/kit-alpha', 'adapters/claude/skills/kit-delta');
      move('adapters/claude/agents/kit-planner.md', 'adapters/claude/agents/kit-writer.md');
      move('adapters/codex/agents/kit-planner.toml', 'adapters/codex/agents/kit-writer.toml');

      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, summary(4, 0, 4));
      for (const old of [
        '.claude/skills/kit-alpha',
        '.agents/skills/kit-alpha',
        '.claude/agents/kit-planner.md',
      ]) {
        assert.equal(isPresent(old), false, old);
      }
      assert.equal(existsSync(roleCopy()), false);
      for (const added of ['.claude/skills/kit-delta', '.agents/skills/kit-delta']) {
        assert.ok(isLink(path.join(home, added)), added);
      }
      assert.equal(
        readFileSync(path.join(home, '.codex/agents/kit-writer.toml'), 'utf8'),
        'unrelated\n',
      );
      assert.equal(
        manifestLines().some((line) =>
          /\/(kit-alpha|kit-planner\.md|kit-planner\.toml)\t/.test(line),
        ),
        false,
      );
    });

    it('replaces an install of the old names with the kit- names of this toolkit', () => {
      // The toolkit as it was before the rename: the same skills and roles, without the prefix.
      const oldCheckout = path.join(scratch, 'old checkout');
      write(path.join(oldCheckout, 'AGENTS.md'), '# Rules\n');
      seedOldInstall(oldCheckout, {
        skills: CLAUDE_SKILLS.map((name) => oldName(name)),
        claudeAgents: CLAUDE_AGENTS.map((name) => oldName(name)),
        codexAgents: CODEX_AGENTS.map((name) => oldName(name)),
      });
      const oldDestinations = [
        ...CLAUDE_SKILLS.map((name) => `.claude/skills/${oldName(name)}`),
        ...SKILLS.map((name) => `.agents/skills/${oldName(name)}`),
        ...CLAUDE_AGENTS.map((name) => `.claude/agents/${oldName(name)}`),
        ...CODEX_AGENTS.map((name) => `.codex/agents/${oldName(name)}`),
      ];
      for (const destination of oldDestinations) assert.ok(isPresent(destination), destination);

      // The renamed toolkit installed from another folder: current moves to it,
      // and every old skill and role is replaced by its kit- name.
      const result = run();

      assert.equal(result.status, 0, result.stderr);
      const entries = oldDestinations.length;
      assert.match(result.stdout, summary(entries, 1, entries));
      for (const destination of oldDestinations)
        assert.equal(isPresent(destination), false, destination);
      assertLinks(expectedLinks(home));
      assertCodexRoles(home);
      for (const folder of [
        '.claude/skills',
        '.agents/skills',
        '.claude/agents',
        '.codex/agents',
      ]) {
        const names = readdirSync(path.join(home, folder));
        assert.ok(names.length > 0, folder);
        assert.deepEqual(
          names.filter((name) => !name.startsWith('kit-')),
          [],
          `${folder} holds a name without the kit- prefix`,
        );
      }
      assert.equal(
        manifestLines().some((line) =>
          oldDestinations.some(
            (destination) => line.split('\t')[1] === path.join(home, destination),
          ),
        ),
        false,
      );
    });

    it('also removes a role link that an installer from before the copies recorded', () => {
      const { script } = installStandIn();
      const old = path.join(home, '.codex/agents/gone.toml');
      const target = path.join(home, DATA, 'current/adapters/codex/agents/gone.toml');
      symlinkSync(target, old);
      const manifest = path.join(home, DATA, 'manifest');
      writeFileSync(manifest, `${readFileSync(manifest, 'utf8')}codex\t${old}\t${target}\n`);

      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(isLink(old), false);
      assert.match(result.stdout, summary(0, 0, 1));
      assert.equal(recorded('.codex/agents/gone.toml'), false);
    });

    it('leaves a role copy the user edited, says so once, and still installs', () => {
      const { checkout, script } = installWithExtras();
      writeFileSync(path.join(home, '.codex/agents/kit-reviewer.toml'), 'my own edit\n');
      dropExtras(checkout);
      write(path.join(checkout, 'skills/kit-gamma/SKILL.md'));
      write(path.join(checkout, 'adapters/claude/skills/kit-gamma/SKILL.md'));

      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        result.stdout,
        /^Left alone: ~\/\.codex\/agents\/kit-reviewer\.toml was changed after the installer copied it \(no longer in the toolkit\)\.$/m,
      );
      assert.match(result.stdout, summary(2, 0, 3, 1));
      assert.equal(
        readFileSync(path.join(home, '.codex/agents/kit-reviewer.toml'), 'utf8'),
        'my own edit\n',
      );
      assert.ok(isLink(path.join(home, '.claude/skills/kit-gamma')));
      assert.equal(recorded('.codex/agents/kit-reviewer.toml'), false);

      const again = run([], { script });
      assert.doesNotMatch(again.stdout, /Left alone/);
      assert.equal(
        readFileSync(path.join(home, '.codex/agents/kit-reviewer.toml'), 'utf8'),
        'my own edit\n',
      );
    });

    it('leaves a link the user pointed somewhere else', () => {
      const { checkout, script } = installWithExtras();
      const link = path.join(home, '.claude/skills/kit-beta-2.0_a');
      rmSync(link);
      symlinkSync(path.join(home, 'elsewhere'), link);
      dropExtras(checkout);

      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        result.stdout,
        /^Left alone: ~\/\.claude\/skills\/kit-beta-2\.0_a no longer points at its recorded target \(no longer in the toolkit\)\.$/m,
      );
      assert.match(result.stdout, summary(0, 0, 3, 1));
      assert.equal(readlinkSync(link), path.join(home, 'elsewhere'));
      assert.equal(recorded('.claude/skills/kit-beta-2.0_a'), false);
    });

    it('drops the record of a destination that is already gone', () => {
      const { checkout, script } = installWithExtras();
      rmSync(path.join(home, '.claude/skills/kit-beta-2.0_a'));
      rmSync(path.join(home, '.codex/agents/kit-reviewer.toml'));
      dropExtras(checkout);

      const result = run([], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, summary(0, 0, 2));
      for (const destination of EXTRA_DESTINATIONS) {
        assert.equal(recorded(destination), false, destination);
      }
    });

    it('never removes current because the plan leaves it out', () => {
      const first = makeCheckout(path.join(scratch, 'checkout'));
      assert.equal(run([], { script: first }).status, 0);
      const current = path.join(home, DATA, 'current');
      const linesBefore = manifestLines().filter((line) => line.startsWith('shared\t'));
      assert.equal(linesBefore.length, 1);

      // Run through the link, so the checkout already is current and the plan has no row for it.
      const result = run([], { script: path.join(current, 'install.sh') });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, summary(0, 0));
      assert.equal(readlinkSync(current), path.join(scratch, 'checkout'));
      assert.deepEqual(
        manifestLines().filter((line) => line.startsWith('shared\t')),
        linesBefore,
      );
    });

    it('only cleans up the tool it was asked to set up', () => {
      const { checkout, script } = installWithExtras();
      dropExtras(checkout);

      const claude = run(['--tool', 'claude'], { script });
      assert.equal(claude.status, 0, claude.stderr);
      assert.match(claude.stdout, summary(0, 0, 2));
      assert.equal(isPresent('.claude/skills/kit-beta-2.0_a'), false);
      assert.equal(isPresent('.claude/agents/kit-reviewer.md'), false);
      assert.equal(isPresent('.agents/skills/kit-beta-2.0_a'), true);
      assert.equal(isPresent('.codex/agents/kit-reviewer.toml'), true);
      assert.equal(recorded('.agents/skills/kit-beta-2.0_a'), true);
      assert.equal(recorded('.codex/agents/kit-reviewer.toml'), true);

      const codex = run(['--tool=codex'], { script });
      assert.equal(codex.status, 0, codex.stderr);
      assert.match(codex.stdout, summary(0, 0, 2));
      assert.equal(isPresent('.agents/skills/kit-beta-2.0_a'), false);
      assert.equal(isPresent('.codex/agents/kit-reviewer.toml'), false);
    });

    it('writes nothing on a dry run, and says what it would remove', () => {
      const { checkout, script } = installWithExtras();
      dropExtras(checkout);
      const before = snapshot(home);

      const result = run(['--dry-run'], { script });
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        result.stdout,
        /^would remove: ~\/\.claude\/skills\/kit-beta-2\.0_a \(no longer in the toolkit\)$/m,
      );
      assert.match(
        result.stdout,
        /^Dry run, nothing was changed\. 0 would be created, 0 replaced, \d+ already in place, 4 would be removed, 0 left alone\.$/m,
      );
      assert.deepEqual(snapshot(home), before);
    });

    it('removes nothing when another destination blocks the install', () => {
      const { checkout, script } = installWithExtras();
      dropExtras(checkout);
      write(path.join(checkout, 'skills/kit-gamma/SKILL.md'));
      write(path.join(checkout, 'adapters/claude/skills/kit-gamma/SKILL.md'));
      write(path.join(home, '.claude/skills/kit-gamma/SKILL.md'));
      const before = snapshot(home);

      const result = run([], { script });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /nothing was changed/);
      assert.deepEqual(snapshot(home), before);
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

    // Cleanup deletes what the manifest names, so a destination must be one the
    // installer writes: its own tool's folder, and one plain name below it.
    const BAD_DESTINATIONS = [
      ['claude', '/.bashrc'],
      ['claude', '/.claude/settings.json'],
      ['claude', '/.claude/skills'],
      ['claude', '/.claude/skills/'],
      ['claude', '/.claude/skills/a/b'],
      ['claude', '/.claude/skills/..'],
      ['claude', '/.claude/skills/../../.bashrc'],
      ['claude', '/.claude/skills/.hidden'],
      ['claude', '/.claude//skills/a'],
      ['claude', '/.claude/agents/notes.txt'],
      ['claude', '/.claude/agents/.md'],
      ['claude', '/.claude/agents/a.toml'],
      ['claude', '/.agents/skills/a'],
      ['claude', '/.codex/AGENTS.md'],
      ['codex', '/.claude/skills/a'],
      ['codex', '/.codex/agents/a.md'],
      ['codex', '/.codex/AGENTS.override.md'],
      ['codex', '/.codex/agents/sub/a.toml'],
      ['shared', '/.local/share/agent-toolkit/manifest'],
      ['shared', '/.local/share/agent-toolkit/current/skills'],
      ['shared', '/.claude/skills/a'],
    ];

    for (const [tool, relative] of BAD_DESTINATIONS) {
      it(`refuses a ${tool} manifest entry at ~${relative}`, () => {
        const valid = `claude\t${home}/.claude/skills/ok\t${home}/target\n`;
        write(
          path.join(home, DATA, 'manifest'),
          `${valid}${tool}\t${home}${relative}\t${home}/target\n`,
        );
        const before = snapshot(home);
        for (const args of [[], ['--uninstall'], ['--dry-run']]) {
          const result = run(args);
          assert.equal(result.status, 1, args.join(' '));
          assert.match(result.stderr, /manifest is malformed \(line 2\)/);
        }
        assert.deepEqual(snapshot(home), before);
      });
    }

    it('refuses a manifest entry in a folder that is not the home folder', () => {
      const lookalikes = [
        `${home}-other/.claude/skills/a`,
        // The same length as the home folder, so only its text tells them apart.
        `${'x'.repeat(home.length)}/.claude/skills/a`,
      ];
      for (const destination of lookalikes) {
        write(path.join(home, DATA, 'manifest'), `claude\t${destination}\t${home}/target\n`);
        const result = run(['--uninstall']);
        assert.equal(result.status, 1, destination);
        assert.match(result.stderr, /manifest is malformed \(line 1\)/);
      }
    });

    it('accepts an entry for every place the installer writes to', () => {
      const entries = [
        ['shared', '.local/share/agent-toolkit/current'],
        ['claude', '.claude/skills/my.skill_2-a'],
        ['claude', '.claude/agents/my.role_2-a.md'],
        ['claude', '.claude/CLAUDE.md'],
        ['codex', '.agents/skills/my.skill_2-a'],
        ['codex', '.codex/agents/my.role_2-a.toml'],
        ['codex', '.codex/AGENTS.md'],
      ];
      write(
        path.join(home, DATA, 'manifest'),
        entries
          .map(([tool, relative]) => `${tool}\t${home}/${relative}\t${home}/target\n`)
          .join(''),
      );
      const result = run(['--uninstall', '--dry-run']);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /0 would be removed, 0 left alone, 7 already gone/);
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
      assert.match(result.stdout, summary(0, 1));
      assert.equal(readlinkSync(path.join(home, DATA, 'current')), path.join(scratch, 'second'));
      assert.ok(existsSync(path.join(home, '.claude/skills/kit-alpha/SKILL.md')));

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
      assert.ok(existsSync(path.join(home, '.agents/skills/kit-alpha/SKILL.md')));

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
