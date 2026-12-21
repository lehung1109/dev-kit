# Project Conventions Card Template

Coordinator guide for creating `<workspace>/project-conventions.md` **once** during SDD Setup (after resolving `<workspace>` and before dispatching Task 1). When resuming an existing workspace (`<workspace>/progress.md` exists), reuse `<workspace>/project-conventions.md` if present and create it only if missing.

Keep the generated file compact (**~30–60 lines**) and grounded strictly in live repository files, configs, and scripts.

```markdown
# Project Conventions — <repo-name>

## Active Rules & Guardrails
- <Hard requirements distilled from AGENTS.md, CLAUDE.md, GEMINI.md, .agents/rules/, .agents/skills/, .github/instructions/, plugin rules/skills, and active global plugin rules>

## Implicit Codebase Conventions
- **Layout & naming:** <directory structure, file/symbol naming>
- **Imports & boundaries:** <canonical import style, no pass-through barrels, alias conventions>
- **Error handling & styling:** <error patterns, CSS/UI conventions, .editorconfig/formatter/linter rules>
- **Test patterns:** <test runner, file naming, mocking/fixture conventions>

## Per-Task Fast Gates (run by every task implementer before DONE)
- **Auto-format (run first on touched files, if available):** `<exact scoped auto-format command, e.g. npx biome check --write <files>>`
- **Affected lint / typecheck:** `<exact scoped lint and typecheck commands (fast checks first)>`
- **Focused tests:** `<exact command for affected test files/filter>`

## Final-Wave Full Gates (run before merge / by final-fixer waves)
- **Full test suite:** `<exact full test suite command>`
- **Full build & verification:** `<exact full build / typecheck / lint commands>`

## Common Traps ("Do NOT")
- <High-signal pitfalls observed in target areas that would trigger review findings>
```
