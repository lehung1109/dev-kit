# Project Conventions Card Template

Coordinator guide for creating `<workspace>/project-conventions.md` **once** during SDD Setup (after resolving `<workspace>` and before dispatching Task 1). When resuming an existing workspace (`<workspace>/progress.md` exists), reuse `<workspace>/project-conventions.md` if present and create it only if missing.

Keep the generated file compact (**~30–50 lines**) and grounded strictly in live repository files, configs, and scripts. **Do NOT** copy globally injected `<user_rules>` verbatim (every worker already receives `<user_rules>` in its system prompt) — include only repo-specific rules, conventions, gates, and traps.

```markdown
# Project Conventions — <repo-name>

## Active Rules & Guardrails (Repo-Specific)
- <Repo-local requirements distilled from AGENTS.md, CLAUDE.md, GEMINI.md, .agents/rules/, .agents/skills/, and .github/instructions/ — omit rules already injected via global user_rules>

## Implicit Codebase Conventions
- **Layout & naming:** <directory structure, file/symbol naming>
- **Imports & boundaries:** <canonical import style, shared type-contract files (list all canonical type modules so workers do not discover them piecemeal on Turn 2), no pass-through barrels, alias conventions>
- **Error handling & styling:** <error patterns, CSS/UI conventions, .editorconfig/formatter/linter rules>
- **Available CLI / runtime tools:** <Python venv / runtime paths & **verified** installed packages/assets/fonts (only list packages confirmed via manifests/lockfiles or a 1-shot probe — note confirmed missing packages and exact installed font/asset imports so workers skip redundant discovery probes), Node/package manager, system CLIs; if multi-unit tasks share a repo-wide audit/inventory, note its workspace file path once>
- **Sandbox & elevated commands:** <Commands confirmed working inside sandbox vs commands requiring `BypassSandbox: true` (network, `rclone`, local TTS/GPU servers, `npx` downloads such as `npx seek2mp4` — verify whether a script shells out to `npx` over the network) — assign known host-elevated steps to coordinator so worker prompts never 60s-timeout; if sandbox denies `.git/index.lock` (detected in Setup or Task 1), switch to coordinator-owned commits (`sdd-ops.mjs commit-package`) for remaining tasks so workers leave clean verified edits on disk with exact `Files to stage` + `Commit message`>
- **Test patterns:** <test runner, file naming, mocking/fixture conventions>

## Per-Task Fast Gates (run by every task implementer before DONE)
- **Auto-format (run first on touched files, if available):** `<exact scoped auto-format command, e.g. npx biome check --write <files>>`
- **Affected lint / typecheck:** `<exact scoped lint and typecheck commands (fast checks first; for partial-file typecheck print both TARGET_ERRORS and TOTAL_ERRORS instead of a silent empty pipe)>`
- **Focused tests:** `<exact command for affected test files/filter>`

## Final-Wave Full Gates (run before merge / by final-fixer waves — order FASTEST checks first, SLOWEST suites last)
- **Fast validators / typecheck / unit tests:** `<exact fast commands first, e.g. schema validator, tsc --noEmit, focused JS/TS test suite>`
- **Slow full suites & build/bundle verification:** `<exact slower commands last, e.g. full pytest/E2E suite, bundler/compositions build>`

## Common Traps ("Do NOT")
- <High-signal pitfalls observed in target areas that would trigger review findings — always state exact scope, e.g. "target element AND all its descendants" rather than just "outer wrapper">
```
