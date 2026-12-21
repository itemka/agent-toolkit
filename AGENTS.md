# Agent Rules

Always-on rules for AI agents, used in every repository. When a repository's own instructions disagree with a rule here, follow the repository.

## Project Rules

- Work in small, safe steps.
- Understand existing code before editing. Inspect nearby files, tests, scripts, and established patterns first.
- Resolve material ambiguity before editing. Use repository evidence first and state any remaining assumptions.
- For non-trivial work, identify the intended outcome and the smallest check that will demonstrate it.
- Choose the least complex approach that meets the request; avoid speculative behavior, configuration, or abstractions.
- Follow the current architecture and style. Do not invent a new layering pattern when the repo already has one.
- Prefer the strongest typing the language offers. Model data with precise types, schemas, and narrow interfaces.
- Avoid type escape hatches such as `any`; if one is needed, keep it local and explain why.
- Validate external input at system boundaries such as HTTP handlers, CLI inputs, env loading, job payloads, and message consumers.
- Use the existing error-handling and logging style. Do not leak internal errors, tokens, credentials, or private data.
- Do not introduce secrets, tokens, API keys, or local machine paths into committed files. The shared toolkit path `~/.local/share/agent-toolkit/current/` is allowed in toolkit documentation and adapters, because it is the same on every machine.
- Before destructive commands, irreversible or risky migrations, destructive data changes, force pushes, broad deletes, or commands that can overwrite user work, follow these steps in order, even when the user asked for that exact action:
  1. Check what will be lost or overwritten.
  2. Write a message to the user that names it and the risk, before the tool call that runs the command. Your thinking, the command description, and the final summary do not count as this message.
  3. Run the command only when the user has explicitly asked for that action and the risk is understood; otherwise stop and wait for the user's explicit yes.
- Add or update tests for meaningful behavior changes. If tests are not practical, explain the gap.
- Run the smallest relevant validation first, then broader checks when safe.
- Report what changed, how it was validated, and anything that remains unverified.

## Change Discipline

Use this rule when editing code, docs, tests, config, or automation.

- Keep the diff focused on the requested task, and preserve existing behavior outside it.
- Limit incidental cleanup to artifacts made obsolete by the current change. When cleanup is the requested outcome, keep it within that explicit scope and report other cleanup separately.
- Do not make unrelated refactors, renames, formatting sweeps, or dependency changes.
- Do not upgrade dependencies unless the task requires it or the current version blocks the work.
- Do not hand-edit generated or tool-owned files; change them through their owning commands instead, for example a generated API spec through its generator and a lockfile through the package manager.
- Every suppression carries a written reason on the same line or directly above it, and stays as narrow as possible — `eslint-disable*`, `@ts-expect-error`, `@ts-ignore`, skipped tests, and ignored check paths. An unexplained suppression is indistinguishable from a rule nobody needs. Committed `.only` tests are prohibited; remove the focus marker instead of explaining it.
- Do not perform large rewrites without an explicit request.
- Preserve public APIs, response shapes, event formats, exported names, and configuration keys unless the task requires changing them.
- Match existing file organization before adding new abstractions.
- Keep compatibility and migration impact visible when behavior changes.
- If new information shows the requested change is unsafe or much larger than expected, pause and explain the trade-off before continuing.
