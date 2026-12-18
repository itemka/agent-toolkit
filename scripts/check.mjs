// Consistency check for the toolkit. Run it with `npm run check`.
//
// 1. Canonical skills carry spec-only frontmatter (Agent Skills specification),
//    and every skill name starts with `kit-`.
// 2. Every skill has exactly one Claude wrapper, and every wrapper points at its
//    source under the toolkit install location and stops when it cannot read it.
// 3. Every role starts with `kit-` and has exactly one Claude adapter and one
//    Codex adapter that point at their source and keep the role's name. Every
//    adapter keeps the wording that makes it read its sources first and stop when
//    it cannot. Claude adapters keep their read-only controls, set only the
//    frontmatter keys and tools the toolkit uses, and Codex adapters set no key
//    that Codex ignores in a role file.
// 4. Every relative Markdown link resolves, templates included.
// 5. AGENTS.md, the always-on rules that the installer links, exists.
// 6. README.md lists every toolkit file, and nothing that no longer exists.
// 7. Canonical files hold no `.agents/` path left over from the project they
//    came from.
//
// It reads only the files Git tracks (`git ls-files --cached`), from the working
// tree, so an edit counts before it is committed but an untracked or ignored
// file, such as .DS_Store or a draft plan, never changes the result. A new file
// is checked once it is added with `git add`.

import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse as parseToml } from 'smol-toml';
import { parseDocument } from 'yaml';

import {
  headingSlugs,
  isLocalTarget,
  listLinks,
  listProseLines,
  splitTarget,
} from './lib/markdown-links.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// Adapters refer to the toolkit through this path; the install step makes
// `current` point at a checkout of this repository.
const INSTALL_ROOT = '~/.local/share/agent-toolkit/current';
const INSTALL_REFERENCE = /~\/\.local\/share\/agent-toolkit\/current(?:\/([^\s`'")\]]*))?/g;
const STALE_POINTER = /\.(?:agents|claude|codex)(?![\w-])/;
// A path that starts at `.agents` and runs to whitespace, a quote, a backtick,
// or a bracket. The look-behind skips a name that only ends in `.agents`, such
// as `config.agents`.
const AGENTS_PATH = /(?<![\w.-])\.agents[^\s`'"<>()[\]{}]*/g;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

const MAX_ADAPTER_LINES = 30;
// Every skill and role name starts with this, which makes a clash with a user's
// own skills and roles, or with the clients' built-in ones, much less likely.
const NAME_PREFIX = 'kit-';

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

// Roles that must stay read-only: no Edit or Write in Claude Code. Every other
// role keeps both write tools. Codex has no per-role control for this, so its
// adapters can only ask.
const READ_ONLY_ROLES = new Set([
  'kit-backend-architect',
  'kit-code-review',
  'kit-debug',
  'kit-security-reviewer',
  'kit-task-analyst',
  'kit-tests',
]);
const WRITE_TOOLS = ['Edit', 'Write'];
// The only tools a Claude role may name. `NotebookEdit` is left out on purpose,
// because it writes files, and so is every MCP tool. A read-only role must name
// its tools, because a role that does not inherits all of them.
const ROLE_TOOLS = new Set([
  'Read',
  'Glob',
  'Grep',
  'Bash',
  'WebSearch',
  'WebFetch',
  ...WRITE_TOOLS,
]);

// Tools a Claude role must keep, because its workflow needs them: the
// maintain-agent-docs workflow fetches current official docs.
const REQUIRED_ROLE_TOOLS = new Map([['kit-maintain-agent-docs', ['WebSearch', 'WebFetch']]]);

// The only frontmatter keys an adapter may set. The adapters are installed for
// the user, so they act in every project: `allowed-tools` would pre-approve
// tools while a skill runs, and `permissionMode`, `hooks`, or `mcpServers` would
// change what a role may do.
const WRAPPER_KEYS = new Set(['argument-hint', 'description', 'name']);
const CLAUDE_ROLE_KEYS = new Set(['description', 'disallowedTools', 'model', 'name', 'tools']);

// The role that writes a plan file, and may write nothing else, and the template
// that both of its adapters must have it read.
const PLAN_ROLE = 'kit-plan';
const PLAN_TEMPLATE = 'skills/kit-plan/plan-file-template.md';
const CLAUDE_PLAN_TEXT =
  'Edit and Write only the plan file. Do not edit, create, or delete any other file, ' +
  'and use Bash only for inspection and safe validation commands.';
const CODEX_PLAN_TEXT =
  'Write only the plan file. Do not edit, create, or delete any other file, ' +
  'and use shell commands only for inspection and safe validation.';

// In Claude Code a read-only role has no Edit or Write tool, but Bash can still
// change files, so this sentence is what keeps it from doing so.
const CLAUDE_READ_ONLY_TEXT =
  'You have no Edit or Write tool. Bash can still change files, so use it only for ' +
  'inspection and safe validation commands, never to edit, create, or delete files.';

// Codex has no per-role read-only control, so these sentences in a read-only
// role's instructions are all that keeps it from writing. The whole text is
// required, as the last paragraph, so the sentences cannot be weakened, for
// example with "unless the user asks", and nothing can follow them to undo them.
const CODEX_READ_ONLY_TEXT =
  'Stay read-only: do not edit, create, or delete files, even when the sandbox allows it. ' +
  'Use shell commands only for inspection and safe validation.';

// Session settings that Codex ignores in a custom agent file: a role runs with the
// parent session's sandbox, approvals, provider, and MCP servers. Setting one
// would suggest a control that does not exist.
// https://developers.openai.com/codex/subagents
const IGNORED_CODEX_ROLE_KEYS = [
  'sandbox_mode',
  'approval_policy',
  'model_provider',
  'mcp_servers',
];

// What a role adapter must say so that the role reads its sources before it
// starts and stops when it cannot. The laptop tests showed that this wording
// works, so a later edit must not lose it. A role that reads one file says "it"
// and "the read", a role that reads several says "them" and "a read".
const ROLE_READ_RULES = [
  [/Before anything else, read /, '"Before anything else, read ..."'],
  [
    /Do not start the task until you have read (?:them|it), then follow (?:them|it)\./,
    '"Do not start the task until you have read them, then follow them."',
  ],
  [
    /If (?:a|the) read fails, stop and report BLOCKED with the path\./,
    '"If a read fails, stop and report BLOCKED with the path."',
  ],
];

// What a skill wrapper must say right after the read line for its own skill, so
// that it stops instead of working from its description alone. Only the clauses
// listed here may end the read line first; any other text could weaken the stop.
const WRAPPER_FALLBACK_TEXT =
  'It is the source of truth. If the file cannot be read, stop and report BLOCKED with the path.';
const WRAPPER_READ_CLAUSES = [', including its freshness window and structural review'];
const WRAPPER_FALLBACK = new RegExp(
  String.raw`^(?:${WRAPPER_READ_CLAUSES.map((clause) => RegExp.escape(clause)).join('|')})?\. ${RegExp.escape(WRAPPER_FALLBACK_TEXT)}`,
);

const TOOLKIT_DIRECTORIES = ['skills', 'agents', 'checklists', 'adapters'];

const GIT_OPTIONS = {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'pipe'],
};

// Git is found through PATH, like every other tool a developer runs in this
// checkout. The command name and the arguments are fixed and nothing from
// outside reaches them, so Sonar's S4036 (a writeable PATH) does not apply to a
// script that runs on the developer's own machine and in CI. The marker below
// must stay on the line of the call, because that is the line Sonar reports.
const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], GIT_OPTIONS); // NOSONAR

// The files Git tracks, relative to the repository root. A file that is tracked
// but gone from the working tree counts as missing, which the checks then report.
const listTrackedFiles = () => {
  let output;
  try {
    output = git('ls-files', '--cached', '-z');
  } catch (error) {
    const reason =
      error.code === 'ENOENT'
        ? 'git is not installed'
        : (error.stderr?.toString().trim().split('\n')[0] ?? error.message);
    console.error(`[check] cannot list the files Git tracks, so nothing was checked: ${reason}`);
    console.error(
      '[check] The check reads only tracked files. Run it with git installed, in a Git checkout of the toolkit.',
    );
    process.exit(1);
  }
  return output
    .split('\0')
    .filter((file) => file !== '')
    .filter((file) => {
      try {
        lstatSync(path.join(ROOT, file));
        return true;
      } catch {
        return false;
      }
    });
};

const trackedFiles = listTrackedFiles();
const trackedSet = new Set(trackedFiles);
const trackedDirectories = new Set(
  trackedFiles.flatMap((file) => {
    const parts = file.split('/').slice(0, -1);
    return parts.map((_, index) => parts.slice(0, index + 1).join('/'));
  }),
);

// Every file and folder name below goes through one of these, so none of them
// can see an entry that Git does not track.
const read = (relativePath) => {
  if (!trackedSet.has(relativePath))
    throw new Error(`internal error: ${relativePath} is not tracked by Git, so it is not read`);
  return readFileSync(path.join(ROOT, relativePath), 'utf8');
};

// One spelling for every path to the same entry: `a/./b`, `a/x/../b` and `a/b/`
// all become `a/b`, and an empty path becomes `.`.
const normalizePath = (relativePath) => {
  // normalize leaves at most one trailing slash.
  const cleaned = path.posix.normalize(relativePath);
  return cleaned.length > 1 && cleaned.endsWith('/') ? cleaned.slice(0, -1) : cleaned;
};

// True for a tracked file, a folder that holds one, and the root. A path that
// leaves the repository, or that only an untracked file would satisfy, is false.
const exists = (relativePath) => {
  const normalized = normalizePath(relativePath);
  return normalized === '.' || trackedSet.has(normalized) || trackedDirectories.has(normalized);
};

// The tracked files below a folder, as paths relative to it.
const within = (relativePath) => {
  const prefix = `${relativePath}/`;
  return trackedFiles
    .filter((file) => file.startsWith(prefix))
    .map((file) => file.slice(prefix.length));
};
const dirNames = (relativePath) => [
  ...new Set(
    within(relativePath)
      .filter((rest) => rest.includes('/'))
      .map((rest) => rest.slice(0, rest.indexOf('/'))),
  ),
];
const stems = (relativePath, extension) =>
  within(relativePath)
    .filter((rest) => !rest.includes('/') && rest.endsWith(extension))
    .map((rest) => rest.slice(0, -extension.length));

const walk = (relativePath) =>
  relativePath === '.'
    ? trackedFiles
    : within(relativePath).map((rest) => path.posix.join(relativePath, rest));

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

// A `tools` or `disallowedTools` value. Claude Code reads a comma-separated
// string and a YAML list alike, so both are accepted.
const splitList = (value) => {
  let items = [];
  if (Array.isArray(value)) items = value;
  else if (typeof value === 'string') items = value.split(',');
  return items
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
};

// The toolkit paths that adapter instructions name under the install location,
// normalized, so two spellings of one path count as the same file.
const installReferences = (instructions) => [
  ...new Set(
    [...instructions.matchAll(INSTALL_REFERENCE)].map((match) => normalizePath(match[1] ?? '')),
  ),
];

// The paragraphs of a text, each with its whitespace collapsed to single spaces,
// so a sentence that a file wraps over two lines still compares equal.
const paragraphsOf = (text) =>
  text
    .split(/\r?\n\s*\n/)
    .map((paragraph) => paragraph.replaceAll(/\s+/g, ' ').trim())
    .filter((paragraph) => paragraph !== '');

const checkAllowedKeys = (report, file, fields, allowed, owner) => {
  for (const key of Object.keys(fields)) {
    if (!allowed.has(key))
      report(
        `${file}: \`${key}\` is not allowed in ${owner}; allowed keys: ${[...allowed].join(', ')}`,
      );
  }
};

// Shared by every adapter: thin, pointing at an existing toolkit file, and free
// of pointers to the old `.agents/`, `.claude/`, or `.codex/` locations. `text`
// is the whole file; `instructions` is the part a client reads as instructions.
const checkAdapterText = (report, file, { instructions, source, text }) => {
  const lines = lineCount(text);
  if (lines > MAX_ADAPTER_LINES)
    report(`${file}: ${lines} lines, over the ${MAX_ADAPTER_LINES}-line limit for thin adapters`);
  const references = installReferences(instructions);
  if (!references.includes(source))
    report(`${file}: must point to its source at ${INSTALL_ROOT}/${source}`);
  for (const reference of references) {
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
    if (!name.startsWith(NAME_PREFIX))
      report(`${file}: directory name must start with \`${NAME_PREFIX}\``);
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

// A wrapper must say which file to read, by the skill's own name, and, in the
// same sentence or right after it, that the file is the source of truth and what
// to do when it cannot be read. The path in the intro line alone would let the
// line that is acted on point at another skill.
const checkWrapperRead = (report, file, name, body) => {
  const text = body.replaceAll(/\s+/g, ' ');
  const readLine = `Read and follow \`${INSTALL_ROOT}/skills/${name}/SKILL.md\``;
  const start = text.indexOf(readLine);
  if (start === -1) {
    report(`${file}: must say: ${readLine}`);
    return;
  }
  if (!WRAPPER_FALLBACK.test(text.slice(start + readLine.length)))
    report(
      `${file}: must say, word for word, right after its read line: "${WRAPPER_FALLBACK_TEXT}"`,
    );
};

// A role adapter must make the role read its sources before it starts, stop when
// it cannot, and name its own spec first.
const checkRoleRead = (report, file, role, instructions) => {
  const text = instructions.replaceAll(/\s+/g, ' ');
  for (const [pattern, wording] of ROLE_READ_RULES) {
    if (!pattern.test(text)) report(`${file}: must say ${wording}`);
  }
  const references = installReferences(instructions);
  if (references[0] !== `agents/${role}.md`)
    report(`${file}: must name its own spec ${INSTALL_ROOT}/agents/${role}.md first`);
  if (role === PLAN_ROLE && !references.includes(PLAN_TEMPLATE))
    report(`${file}: plan role must read the plan template ${INSTALL_ROOT}/${PLAN_TEMPLATE}`);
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
    checkAllowedKeys(report, file, fields, WRAPPER_KEYS, 'a skill wrapper');

    const source = `skills/${name}/SKILL.md`;
    if (exists(source)) {
      const canonical = readFrontmatter(source).fields;
      if (canonical !== undefined && canonical.description !== fields.description)
        report(`${file}: \`description\` must equal the one in ${source}`);
    }
    checkAdapterText(report, file, { instructions: body, source, text: read(file) });
    checkWrapperRead(report, file, name, body);
  }
};

// A `tools` or `disallowedTools` value must be text or a list of text; splitList
// would drop anything else without a word.
const checkToolListType = (report, file, key, value) => {
  if (value === undefined) return;
  const items = Array.isArray(value) ? value : [value];
  if (!items.every((item) => isNonEmptyString(item)))
    report(
      `${file}: \`${key}\` must name tools as text, in a comma-separated string or a YAML list`,
    );
};

// The tools of a Claude role: only the ones the toolkit uses, no write tool for a
// read-only role, and Edit and Write for every other role.
const checkClaudeTools = (report, file, role, fields) => {
  checkToolListType(report, file, 'tools', fields.tools);
  checkToolListType(report, file, 'disallowedTools', fields.disallowedTools);
  const tools = splitList(fields.tools);
  for (const tool of REQUIRED_ROLE_TOOLS.get(role) ?? []) {
    if (!tools.includes(tool)) report(`${file}: ${role} must keep \`${tool}\` in \`tools\``);
  }
  for (const tool of tools) {
    if (!ROLE_TOOLS.has(tool))
      report(
        `${file}: \`tools\` lists \`${tool}\`, which no toolkit role uses; allowed tools: ${[...ROLE_TOOLS].join(', ')}`,
      );
  }
  if (!READ_ONLY_ROLES.has(role)) {
    if (fields.disallowedTools !== undefined)
      report(`${file}: only read-only roles set \`disallowedTools\``);
    for (const tool of WRITE_TOOLS) {
      if (!tools.includes(tool)) report(`${file}: write role must grant \`${tool}\` in \`tools\``);
    }
    return;
  }
  if (tools.length === 0)
    report(
      `${file}: read-only role must list its \`tools\`; without them it inherits every tool, including the ones that write`,
    );
  const disallowed = splitList(fields.disallowedTools);
  for (const tool of WRITE_TOOLS) {
    if (!disallowed.includes(tool))
      report(`${file}: read-only role must list \`${tool}\` in \`disallowedTools\``);
    if (tools.includes(tool))
      report(`${file}: read-only role must not grant \`${tool}\` in \`tools\``);
  }
};

// What a role's instructions must say about writing: the read-only text, as the
// last paragraph, for a read-only role, and nowhere for any other role, even
// inside a longer paragraph. The plan role must also keep its own limit.
// `texts` holds the wording of the client the adapter is for.
const checkWriteText = (report, file, role, instructions, texts) => {
  const paragraphs = paragraphsOf(instructions);
  const collapsed = paragraphs.join(' ');
  if (READ_ONLY_ROLES.has(role)) {
    if (paragraphs.at(-1) !== texts.readOnly)
      report(
        `${file}: read-only role must say, word for word, as its last paragraph: "${texts.readOnly}"`,
      );
  } else if (collapsed.includes(texts.readOnly)) {
    report(`${file}: only read-only roles say "${texts.readOnly}"`);
  }
  if (role === PLAN_ROLE && !paragraphs.includes(texts.plan))
    report(`${file}: plan role must say, word for word, as a paragraph: "${texts.plan}"`);
};

const checkClaudeRole = (report, role) => {
  const file = `adapters/claude/agents/${role}.md`;
  const { body, fields, problem } = readFrontmatter(file);
  if (problem !== undefined) {
    report(`${file}: ${problem}`);
    return;
  }
  if (fields.name !== role) report(`${file}: \`name\` must be \`${role}\``);
  if (!isNonEmptyString(fields.description))
    report(`${file}: \`description\` must be a non-empty string`);

  checkAllowedKeys(report, file, fields, CLAUDE_ROLE_KEYS, 'a Claude role');
  checkClaudeTools(report, file, role, fields);
  checkWriteText(report, file, role, body, {
    plan: CLAUDE_PLAN_TEXT,
    readOnly: CLAUDE_READ_ONLY_TEXT,
  });
  checkAdapterText(report, file, {
    instructions: body,
    source: `agents/${role}.md`,
    text: read(file),
  });
  checkRoleRead(report, file, role, body);
  return { description: fields.description, references: installReferences(body) };
};

const checkCodexRole = (report, role) => {
  const file = `adapters/codex/agents/${role}.toml`;
  let toml;
  try {
    toml = parseToml(read(file));
  } catch (error) {
    report(`${file}: invalid TOML: ${error.message.split('\n')[0]}`);
    return;
  }
  if (toml.name !== role) report(`${file}: \`name\` must be \`${role}\``);
  if (!isNonEmptyString(toml.description))
    report(`${file}: \`description\` must be a non-empty string`);
  if (!isNonEmptyString(toml.developer_instructions))
    report(`${file}: \`developer_instructions\` must be a non-empty string`);

  const instructions = String(toml.developer_instructions ?? '');
  checkWriteText(report, file, role, instructions, {
    plan: CODEX_PLAN_TEXT,
    readOnly: CODEX_READ_ONLY_TEXT,
  });
  for (const key of IGNORED_CODEX_ROLE_KEYS) {
    if (Object.hasOwn(toml, key))
      report(
        `${file}: remove \`${key}\`; Codex ignores it in a role file and uses the parent session's setting`,
      );
  }
  checkAdapterText(report, file, {
    instructions,
    source: `agents/${role}.md`,
    text: read(file),
  });
  checkRoleRead(report, file, role, instructions);
  return { description: toml.description, references: installReferences(instructions) };
};

// The toolkit files a role adapter reads, as one sorted line, for comparing two
// adapters. A folder that an adapter only mentions, such as the install
// location itself, is left out; checkAdapterText still checks that it exists.
const listReads = (references) =>
  references
    .filter((reference) => trackedSet.has(reference))
    .toSorted((left, right) => left.localeCompare(right))
    .join(', ');

// The two adapters of a role must read the same toolkit files and carry the
// same description, so the role behaves alike in both clients.
const compareRoleAdapters = (report, role, claudeRole, codexRole) => {
  const claudeReads = listReads(claudeRole.references);
  const codexReads = listReads(codexRole.references);
  if (claudeReads !== codexReads)
    report(
      `adapters/codex/agents/${role}.toml: must point at the same toolkit files as adapters/claude/agents/${role}.md (${codexReads} vs ${claudeReads})`,
    );
  if (claudeRole.description !== codexRole.description)
    report(
      `adapters/codex/agents/${role}.toml: \`description\` must equal the one in adapters/claude/agents/${role}.md`,
    );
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
  for (const role of [...READ_ONLY_ROLES, PLAN_ROLE, ...REQUIRED_ROLE_TOOLS.keys()]) {
    if (!roles.includes(role)) report(`the check names ${role}, which is not a role in agents/`);
  }

  for (const role of roles) {
    if (!role.startsWith(NAME_PREFIX))
      report(`agents/${role}.md: role name must start with \`${NAME_PREFIX}\``);
    // The toolkit's own rule, as for skill names. Claude Code itself skips a
    // subagent file only for a few of these names, such as one with a colon.
    if (!SKILL_NAME.test(role))
      report(`agents/${role}.md: role name must be lowercase letters, digits, and single hyphens`);
    const claudeRole = claude.includes(role) ? checkClaudeRole(report, role) : undefined;
    const codexRole = codex.includes(role) ? checkCodexRole(report, role) : undefined;
    if (claudeRole !== undefined && codexRole !== undefined)
      compareRoleAdapters(report, role, claudeRole, codexRole);
  }
};

const linkProblem = (file, target) => {
  const { fragment, path: linkPath } = splitTarget(target);
  const resolved = linkPath === '' ? file : path.posix.join(path.posix.dirname(file), linkPath);
  if (resolved === '..' || resolved.startsWith('../')) return 'points outside the repository';
  if (!exists(resolved)) return 'target does not exist';
  if (
    fragment !== '' &&
    resolved.endsWith('.md') &&
    trackedSet.has(resolved) &&
    !headingSlugs(read(resolved)).has(fragment.toLowerCase())
  )
    return `no heading matches #${fragment}`;
  return null;
};

const checkLinks = (report) => {
  for (const file of walk('.').filter((entry) => entry.endsWith('.md'))) {
    for (const { line, target } of listLinks(read(file))) {
      if (!isLocalTarget(target)) continue;
      const problem = linkProblem(file, target);
      if (problem !== null) report(`${file}:${line}: ${target} ${problem}`);
    }
  }
};

const checkAgentsMd = (report) => {
  if (!exists('AGENTS.md'))
    report('AGENTS.md is missing; the installer links it as the always-on rules');
};

// The first `.agents` path in a line that is not inside `.agents/skills`, or
// null. Canonical files may name a project's `.claude/` or `.codex/` folder, but
// not `.agents/`, which was the layout of the project the files came from. Only
// the `.agents/skills` folder stays, because Codex reads skills from it, both in
// a repository and in the home folder.
const staleAgentsPath = (text) => {
  for (const [found] of text.matchAll(AGENTS_PATH)) {
    const candidate = found.replace(TRAILING_PUNCTUATION, '');
    // Another name that starts with `.agents`, such as `.agents.json`.
    if (candidate !== '.agents' && !candidate.startsWith('.agents/')) continue;
    const normalized = path.posix.normalize(candidate);
    if (normalized === '.agents/skills' || normalized.startsWith('.agents/skills/')) continue;
    return candidate;
  }
  return null;
};

// The adapters have their own, stricter rule in checkAdapterText. Fenced
// examples are skipped; code spans are not, because a leftover path is most
// often written as one.
const checkCanonicalPaths = (report) => {
  const files = [
    ...['skills', 'agents', 'checklists'].flatMap((directory) => walk(directory)),
    'AGENTS.md',
  ].filter((file) => file.endsWith('.md') && trackedSet.has(file));
  for (const file of files) {
    for (const { line, text } of listProseLines(read(file))) {
      const stale = staleAgentsPath(text);
      if (stale !== null)
        report(`${file}:${line}: still points at \`${stale}\`, which is not part of the toolkit`);
    }
  }
};

const checkReadme = (report) => {
  if (!exists('README.md')) {
    report('README.md is missing');
    return;
  }
  const readme = read('README.md');
  const files = TOOLKIT_DIRECTORIES.flatMap((directory) => walk(directory));
  for (const file of files) {
    if (!readme.includes(`\`${file}\``)) report(`README.md does not list \`${file}\``);
  }
  const mentioned = [...readme.matchAll(/`((?:skills|agents|checklists|adapters)\/[^`\s<>*]+)`/g)];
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
  ['old paths in canonical files', checkCanonicalPaths],
];

// A file Git does not track yet is not checked. Say so, because a new skill that
// was never added would otherwise pass without being looked at. Ignored files
// are left out, so a .DS_Store never shows up here.
const reportUntracked = () => {
  let files;
  try {
    files = git('ls-files', '--others', '--exclude-standard', '-z', '--', ...TOOLKIT_DIRECTORIES)
      .split('\0')
      .filter((file) => file !== '');
  } catch {
    return; // This is only a hint, and the tracked files were listed.
  }
  if (files.length === 0) return;
  const shown = files.slice(0, 5).join(', ');
  const more = files.length > 5 ? `, and ${files.length - 5} more` : '';
  console.log(
    `[check] note  ${files.length} untracked file(s) are not checked: ${shown}${more}. Run \`git add\` to include them.`,
  );
};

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
reportUntracked();
process.exit(failed ? 1 : 0);
