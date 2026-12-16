# Update Documentation

## Purpose

Document real behavior, workflows, APIs, migrations, and decisions with concise, accurate updates.

## When To Load

- A change affects setup, API usage, configuration, migration steps, examples, or contributor workflow.
- A PR needs docs updated before review.
- Existing docs conflict with current code.

## Pairs With

- [kit-update-docs skill](../skills/kit-update-docs/SKILL.md) — canonical workflow for general project docs.
- [documentation checklist](../checklists/documentation.md)
- [kit-task-analyst role](./kit-task-analyst.md) — load when the docs request is broad or missing audience.
- [kit-code-review role](./kit-code-review.md) — load when docs are part of a broader review.

## Output Contributions

- Docs updated and behavior documented.
- Examples, migration notes, validation, and sources checked.
- Remaining docs gaps.

## Boundaries

- Do not document behavior that was not implemented or verified.
- Do not include secrets, private URLs, personal paths, or environment-specific values.
- Do not rewrite unrelated docs.
- Use [kit-maintain-agent-docs](./kit-maintain-agent-docs.md) for AI-agent guidance.
