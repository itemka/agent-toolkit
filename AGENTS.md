# Agent Rules

Always-on rules for AI agents working in this repository.

## Project Rules

- Work in small, safe steps. Prefer a focused diff that can be reviewed quickly.
- Understand existing code before editing. Inspect nearby files, tests, scripts, and established patterns first.
- Resolve material ambiguity before editing. Use repository evidence first and state any remaining assumptions.
- For non-trivial work, identify the intended outcome and the smallest check that will demonstrate it.
- Choose the least complex approach that meets the request; avoid speculative behavior, configuration, or abstractions.
- Follow the current architecture and style. Do not invent a new layering pattern when the repo already has one.
- Prefer TypeScript strictness and strong typing. Model data with precise types, schemas, and narrow interfaces.
- Avoid `any` unless there is a clear reason. If `any` is necessary, keep it local and explain why.
- Validate external input at system boundaries such as HTTP handlers, CLI inputs, env loading, job payloads, and message consumers.
- Use the existing error-handling and logging style. Do not leak internal errors, tokens, credentials, or private data.
- Do not introduce secrets, tokens, API keys, or local machine paths into committed files.
- Do not run destructive commands or irreversible migrations unless the user explicitly asks and the risk is understood.
- Add or update tests for meaningful behavior changes. If tests are not practical, explain the gap.
- Run the smallest relevant validation first, then broader checks when safe.
- Report what changed, how it was validated, and anything that remains unverified.

For AI-agent docs design rules (skills are canonical, adapters are thin, role specs link from skills), see [.agents/README.md](README.md).

Progress and handoff state for work in flight lives in the file-backed plan itself — see [skills/plan/SKILL.md](skills/plan/SKILL.md) § _Plan Artifact Policy_ and _Executing a Plan_ (`Status`, `Current step`) — not in a separate session file.

## Change Discipline

Use this rule when editing code, docs, tests, config, or automation.

- Keep the diff focused on the requested task.
- Limit incidental cleanup to artifacts made obsolete by the current change. When cleanup is the requested outcome, keep it within that explicit scope and report other cleanup separately.
- Do not make unrelated refactors, renames, formatting sweeps, or dependency changes.
- Do not upgrade dependencies unless the task requires it or the current version blocks the work.
- Do not hand-edit generated or tool-owned files; change them through their owning commands instead — e.g. `docs/architecture/generated/**` via `pnpm run arch:export`, `workspaces/apps/shop-mvc-express/docs/openapi.json` via `pnpm --filter shop-mvc-express openapi:generate`, and `pnpm-lock.yaml` via pnpm commands.
- Every suppression carries a written reason on the same line or directly above it, and stays as narrow as possible — `eslint-disable*`, `@ts-expect-error`, `@ts-ignore`, skipped tests, and ignored check paths. An unexplained suppression is indistinguishable from a rule nobody needs. Committed `.only` tests are prohibited; remove the focus marker instead of explaining it.
- Do not perform large rewrites without an explicit request.
- Prefer minimal diffs that preserve existing behavior outside the requested scope.
- Preserve public APIs, response shapes, event formats, exported names, and configuration keys unless the task requires changing them.
- Match existing file organization before adding new abstractions.
- Keep compatibility and migration impact visible when behavior changes.
- Stop and report before risky migrations, destructive data changes, force pushes, broad deletes, or commands that can overwrite user work.
- If new information shows the requested change is unsafe or much larger than expected, pause and explain the trade-off before continuing.
