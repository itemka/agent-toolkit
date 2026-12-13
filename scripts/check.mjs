// Consistency check for the toolkit. Run it with `npm run check`.
//
// 1. Canonical skills carry spec-only frontmatter (Agent Skills specification).
// 2. Every skill has exactly one Claude wrapper, and every wrapper points at its
//    source under the toolkit install location.
// 3. Every role has exactly one Claude adapter and one Codex adapter that point
//    at their source, keep the `repo-` name, and keep their read-only controls.
// 4. Every relative Markdown link resolves, templates included.
// 5. The committed AGENTS.md matches a fresh `npm run build:agents`.
// 6. README.md lists every moved file, and nothing that no longer exists.
//
// It imports nothing from Backend Mastery or its workspaces.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse as parseToml } from 'smol-toml';
import { parseDocument } from 'yaml';

import { buildAgentsMd } from './build-agents-md.mjs';
import { headingSlugs, isLocalTarget, listLinks, splitTarget } from './lib/markdown-links.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// Adapters refer to the toolkit through this path; the install step makes
// `current` point at a checkout of this repository.
const INSTALL_ROOT = '~/.local/share/agent-toolkit/current';
const INSTALL_REFERENCE = /~\/\.local\/share\/agent-toolkit\/current(?:\/([^\s`'")\]]*))?/g;
const STALE_POINTER = /\.(?:agents|claude|codex)(?![\w-])/;

const MAX_ADAPTER_LINES = 30;
const ROLE_PREFIX = 'repo-';

// Agent Skills specification: the only top-level frontmatter keys.
const SPEC_SKILL_KEYS = new Set([
  'allowed-tools',
  'compatibility',
  'description',
  'license',
  'metadata',
  'name',
]);
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Roles that must stay read-only: no Edit or Write in Claude Code, and a
// read-only sandbox in Codex. Every other role keeps both write tools.
const READ_ONLY_ROLES = new Set([
  'backend-architect',
  'code-review',
  'debug',
  'plan',
  'security-reviewer',
  'task-analyst',
  'tests',
]);
const WRITE_TOOLS = ['Edit', 'Write'];

// Known problems that came over unchanged from Backend Mastery. Content cleanup
// is Step 9 of the extraction plan, so each entry is allowed for now. An entry
// that stops being a problem must be removed, and the check fails until it is.
const BACKEND_MASTERY_ONLY_LINKS = new Set([
  'agents/delivery.md -> ../../docs/templates/release-notes.md',
  'agents/task-analyst.md -> ../rules/repo-map.md',
  'checklists/code-review.md -> ../skills/architecture-diagrams/SKILL.md',
  'skills/configuring-mcp/SKILL.md -> ../../../docs/mcp-servers.md',
  'skills/configuring-mcp/SKILL.md -> ../../../docs/mcp-servers.md#personal-servers',
  'skills/maintain-agent-docs/SKILL.md -> ../../../docs/adr/0003-ai-agent-surface-promotion-bar.md',
  'skills/maintain-agent-docs/SKILL.md -> ../../../docs/adr/0004-path-scoped-claude-rules.md',
]);
const BACKEND_MASTERY_DESCRIPTION_DRIFT = new Set([
  // Wrapper says `/improve-token-usage`, the canonical skill says `improve-token-usage`.
  'skill:improve-token-usage',
  // Claude adapter says "agents", Codex adapter says "commands".
  'role:maintain-agent-docs',
]);

const read = (relativePath) => readFileSync(path.join(ROOT, relativePath), 'utf8');
const exists = (relativePath) => existsSync(path.join(ROOT, relativePath));

const listDir = (relativePath) => {
  try {
    return readdirSync(path.join(ROOT, relativePath), { withFileTypes: true });
  } catch {
    return [];
  }
};
const dirNames = (relativePath) =>
  listDir(relativePath)
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
const stems = (relativePath, extension) =>
  listDir(relativePath)
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => entry.name.slice(0, -extension.length))
    .sort();

const walk = (relativePath) =>
  listDir(relativePath).flatMap((entry) => {
    if (entry.name === '.git' || entry.name === 'node_modules') return [];
    const child = path.posix.join(relativePath, entry.name);
    return entry.isDirectory() ? walk(child) : [child];
  });

const lineCount = (text) => {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? 0 : trimmed.split(/\r?\n/).length;
};

const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';

// Parses the same YAML surface the clients read; checking field names alone
// would accept malformed YAML that a client ignores at load time.
const readFrontmatter = (relativePath) => {
  const text = read(relativePath);
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (match === null)
    return { problem: 'frontmatter must open with `---` on the first line and close with `---`' };
  const document = parseDocument(match[1]);
  if (document.errors.length > 0 || document.warnings.length > 0)
    return { problem: 'frontmatter must contain valid YAML with supported tags' };
  let fields;
  try {
    fields = document.toJS();
  } catch {
    return { problem: 'frontmatter contains invalid YAML aliases' };
  }
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields))
    return { problem: 'frontmatter must be a YAML mapping' };
  return { body: text.slice(match[0].length), fields };
};

const splitList = (value) =>
  typeof value === 'string'
    ? value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

// Shared by every adapter: thin, pointing at an existing toolkit file, and free
// of pointers to the old `.agents/`, `.claude/`, or `.codex/` locations. `text`
// is the whole file; `instructions` is the part a client reads as instructions.
const checkAdapterText = (report, file, { instructions, source, text }) => {
  const lines = lineCount(text);
  if (lines > MAX_ADAPTER_LINES)
    report(`${file}: ${lines} lines, over the ${MAX_ADAPTER_LINES}-line limit for thin adapters`);
  const references = [...instructions.matchAll(INSTALL_REFERENCE)].map((match) => match[1] ?? '');
  if (!references.includes(source))
    report(`${file}: must point to its source at ${INSTALL_ROOT}/${source}`);
  for (const reference of new Set(references)) {
    if (!exists(reference))
      report(`${file}: ${INSTALL_ROOT}/${reference} does not exist in the toolkit`);
  }
  const stale = STALE_POINTER.exec(instructions);
  if (stale !== null)
    report(`${file}: still points at \`${stale[0]}\`, which is not part of the toolkit`);
};

const reportSetDifference = (report, label, expected, actual, describe) => {
  for (const name of expected) if (!actual.includes(name)) report(describe(name));
  for (const name of actual) if (!expected.includes(name)) report(`${label}: unexpected ${name}`);
};

const checkSkills = (report) => {
  const names = dirNames('skills');
  for (const name of names) {
    const file = `skills/${name}/SKILL.md`;
    if (!exists(file)) {
      report(`skills/${name}/: missing SKILL.md`);
      continue;
    }
    const { fields, problem } = readFrontmatter(file);
    if (problem !== undefined) {
      report(`${file}: ${problem}`);
      continue;
    }
    for (const key of Object.keys(fields)) {
      if (!SPEC_SKILL_KEYS.has(key))
        report(
          `${file}: \`${key}\` is not an Agent Skills frontmatter key; put extra data under \`metadata\``,
        );
    }
    if (fields.name !== name) report(`${file}: \`name\` must equal the directory name \`${name}\``);
    if (!SKILL_NAME.test(name) || name.length > 64)
      report(
        `${file}: directory name must be lowercase letters, digits, and single hyphens, up to 64 characters`,
      );
    if (!isNonEmptyString(fields.description) || fields.description.length > 1024)
      report(`${file}: \`description\` must be a non-empty string of up to 1024 characters`);
    if (fields.license !== undefined && !isNonEmptyString(fields.license))
      report(`${file}: \`license\` must be a non-empty string`);
    if (fields.metadata !== undefined) {
      const { metadata } = fields;
      const valid =
        metadata !== null &&
        typeof metadata === 'object' &&
        !Array.isArray(metadata) &&
        Object.values(metadata).every((value) => typeof value === 'string');
      if (!valid) report(`${file}: \`metadata\` must map string keys to string values`);
    }
  }
};

const checkSkillWrappers = (report) => {
  const skills = dirNames('skills');
  const wrappers = dirNames('adapters/claude/skills');
  reportSetDifference(
    report,
    'adapters/claude/skills',
    skills,
    wrappers,
    (name) => `skills/${name}: missing Claude wrapper adapters/claude/skills/${name}/SKILL.md`,
  );

  const driftSeen = new Set();
  for (const name of wrappers) {
    const file = `adapters/claude/skills/${name}/SKILL.md`;
    if (!exists(file)) {
      report(`adapters/claude/skills/${name}/: missing SKILL.md`);
      continue;
    }
    const { body, fields, problem } = readFrontmatter(file);
    if (problem !== undefined) {
      report(`${file}: ${problem}`);
      continue;
    }
    if (fields.name !== name) report(`${file}: \`name\` must equal the directory name \`${name}\``);
    if (!isNonEmptyString(fields.description))
      report(`${file}: \`description\` must be a non-empty string`);

    const source = `skills/${name}/SKILL.md`;
    if (exists(source)) {
      const canonical = readFrontmatter(source).fields;
      const drift = canonical !== undefined && canonical.description !== fields.description;
      const key = `skill:${name}`;
      if (BACKEND_MASTERY_DESCRIPTION_DRIFT.has(key)) {
        driftSeen.add(key);
        if (!drift)
          report(
            `${file}: description no longer differs from ${source}; remove ${key} from the drift list`,
          );
      } else if (drift) {
        report(`${file}: \`description\` must equal the one in ${source}`);
      }
    }
    checkAdapterText(report, file, { instructions: body, source, text: read(file) });
  }
  reportStaleDrift(report, 'skill:', driftSeen);
};

const reportStaleDrift = (report, prefix, seen) => {
  for (const key of BACKEND_MASTERY_DESCRIPTION_DRIFT) {
    if (key.startsWith(prefix) && !seen.has(key))
      report(`drift list entry ${key} matches nothing; remove it`);
  }
};

const checkClaudeRole = (report, role) => {
  const file = `adapters/claude/agents/${role}.md`;
  const { body, fields, problem } = readFrontmatter(file);
  if (problem !== undefined) {
    report(`${file}: ${problem}`);
    return undefined;
  }
  if (fields.name !== `${ROLE_PREFIX}${role}`)
    report(`${file}: \`name\` must be \`${ROLE_PREFIX}${role}\``);
  if (!isNonEmptyString(fields.description))
    report(`${file}: \`description\` must be a non-empty string`);

  const tools = splitList(fields.tools);
  const disallowed = splitList(fields.disallowedTools);
  if (READ_ONLY_ROLES.has(role)) {
    for (const tool of WRITE_TOOLS) {
      if (!disallowed.includes(tool))
        report(`${file}: read-only role must list \`${tool}\` in \`disallowedTools\``);
      if (tools.includes(tool))
        report(`${file}: read-only role must not grant \`${tool}\` in \`tools\``);
    }
  } else {
    if (fields.disallowedTools !== undefined)
      report(`${file}: only read-only roles set \`disallowedTools\``);
    for (const tool of WRITE_TOOLS) {
      if (!tools.includes(tool)) report(`${file}: write role must grant \`${tool}\` in \`tools\``);
    }
  }
  checkAdapterText(report, file, {
    instructions: body,
    source: `agents/${role}.md`,
    text: read(file),
  });
  return fields.description;
};

const checkCodexRole = (report, role) => {
  const file = `adapters/codex/agents/${role}.toml`;
  let toml;
  try {
    toml = parseToml(read(file));
  } catch (error) {
    report(`${file}: invalid TOML: ${error.message.split('\n')[0]}`);
    return undefined;
  }
  if (toml.name !== `${ROLE_PREFIX}${role}`)
    report(`${file}: \`name\` must be \`${ROLE_PREFIX}${role}\``);
  if (!isNonEmptyString(toml.description))
    report(`${file}: \`description\` must be a non-empty string`);
  if (!isNonEmptyString(toml.developer_instructions))
    report(`${file}: \`developer_instructions\` must be a non-empty string`);

  if (READ_ONLY_ROLES.has(role)) {
    if (toml.sandbox_mode !== 'read-only')
      report(`${file}: read-only role must set \`sandbox_mode = "read-only"\``);
  } else if (toml.sandbox_mode !== undefined) {
    report(`${file}: only read-only roles set \`sandbox_mode\``);
  }
  checkAdapterText(report, file, {
    instructions: String(toml.developer_instructions ?? ''),
    source: `agents/${role}.md`,
    text: read(file),
  });
  return toml.description;
};

const checkRoles = (report) => {
  const roles = stems('agents', '.md');
  const claude = stems('adapters/claude/agents', '.md');
  const codex = stems('adapters/codex/agents', '.toml');
  reportSetDifference(
    report,
    'adapters/claude/agents',
    roles,
    claude,
    (role) => `agents/${role}.md: missing Claude adapter adapters/claude/agents/${role}.md`,
  );
  reportSetDifference(
    report,
    'adapters/codex/agents',
    roles,
    codex,
    (role) => `agents/${role}.md: missing Codex adapter adapters/codex/agents/${role}.toml`,
  );
  for (const role of READ_ONLY_ROLES) {
    if (!roles.includes(role))
      report(`read-only list names ${role}, which is not a role in agents/`);
  }

  const driftSeen = new Set();
  for (const role of roles) {
    const claudeDescription = claude.includes(role) ? checkClaudeRole(report, role) : undefined;
    const codexDescription = codex.includes(role) ? checkCodexRole(report, role) : undefined;
    if (claudeDescription === undefined || codexDescription === undefined) continue;

    const drift = claudeDescription !== codexDescription;
    const key = `role:${role}`;
    const file = `adapters/codex/agents/${role}.toml`;
    if (BACKEND_MASTERY_DESCRIPTION_DRIFT.has(key)) {
      driftSeen.add(key);
      if (!drift)
        report(
          `${file}: description no longer differs from the Claude adapter; remove ${key} from the drift list`,
        );
    } else if (drift) {
      report(`${file}: \`description\` must equal the one in adapters/claude/agents/${role}.md`);
    }
  }
  reportStaleDrift(report, 'role:', driftSeen);
};

const linkProblem = (file, target) => {
  const { fragment, path: linkPath } = splitTarget(target);
  const resolved = linkPath === '' ? file : path.posix.join(path.posix.dirname(file), linkPath);
  if (resolved === '..' || resolved.startsWith('../')) return 'points outside the repository';
  if (!exists(resolved)) return 'target does not exist';
  if (fragment !== '' && resolved.endsWith('.md') && statSync(path.join(ROOT, resolved)).isFile()) {
    if (!headingSlugs(read(resolved)).has(fragment.toLowerCase()))
      return `no heading matches #${fragment}`;
  }
  return null;
};

const checkLinks = (report) => {
  const allowedSeen = new Set();
  for (const file of walk('.').filter((entry) => entry.endsWith('.md'))) {
    for (const { line, target } of listLinks(read(file))) {
      if (!isLocalTarget(target)) continue;
      const problem = linkProblem(file, target);
      const key = `${file} -> ${target}`;
      if (BACKEND_MASTERY_ONLY_LINKS.has(key)) {
        allowedSeen.add(key);
        if (problem === null)
          report(`${file}:${line}: ${target} now resolves; remove it from the allowlist`);
      } else if (problem !== null) {
        report(`${file}:${line}: ${target} ${problem}`);
      }
    }
  }
  for (const key of BACKEND_MASTERY_ONLY_LINKS) {
    if (!allowedSeen.has(key)) report(`allowlist entry "${key}" matches no link; remove it`);
  }
};

const checkAgentsMd = (report) => {
  if (!exists('AGENTS.md')) {
    report('AGENTS.md is missing; run `npm run build:agents`');
  } else if (read('AGENTS.md') !== buildAgentsMd(ROOT)) {
    report(
      'AGENTS.md differs from a fresh build; run `npm run build:agents` and commit the result',
    );
  }
};

const MOVED_DIRECTORIES = ['skills', 'agents', 'checklists', 'rules', 'adapters'];

const checkReadme = (report) => {
  if (!exists('README.md')) {
    report('README.md is missing');
    return;
  }
  const readme = read('README.md');
  const moved = MOVED_DIRECTORIES.flatMap((directory) => walk(directory));
  for (const file of moved) {
    if (!readme.includes(`\`${file}\``)) report(`README.md does not list \`${file}\``);
  }
  const mentioned = [
    ...readme.matchAll(/`((?:skills|agents|checklists|rules|adapters)\/[^`\s<>*]+)`/g),
  ];
  for (const [, file] of mentioned) {
    if (!exists(file)) report(`README.md lists \`${file}\`, which does not exist`);
  }
};

const CHECKS = [
  ['canonical skills', checkSkills],
  ['Claude skill wrappers', checkSkillWrappers],
  ['role adapters', checkRoles],
  ['relative links', checkLinks],
  ['AGENTS.md', checkAgentsMd],
  ['README', checkReadme],
];

let failed = false;
for (const [label, run] of CHECKS) {
  const problems = [];
  run((message) => problems.push(message));
  if (problems.length === 0) {
    console.log(`[check] ok    ${label}`);
    continue;
  }
  failed = true;
  console.error(`[check] FAIL  ${label}`);
  for (const message of problems) console.error(`  - ${message}`);
}
process.exit(failed ? 1 : 0);
