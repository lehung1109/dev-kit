# Implementer & Fixer Quality Guardrails

Reference for `impl-task-<N>`, `impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer`, `final-fixer-esc`, and `final-fixer-w2`. Read this file alongside `<workspace>/project-conventions.md` before editing any repository file.

## 1. Read-Before-Edit Grounding

Before editing any file, read:
1. `<workspace>/project-conventions.md`
2. Your assigned task brief or findings file (`<workspace>/task-<N>-brief.md`, `<workspace>/task-<N>-fix-r<R>.md`, or `<workspace>/final-fix-w<W>.md`)
3. The 1–2 canonical sibling/neighbor reference files named by the coordinator (or the closest analogous module/test file for greenfield areas; proceed cleanly if the coordinator states none exists).
4. **Fix rounds (`task-<N>-fix-r<R>.md` / `final-fix-w<W>.md`):** Read **only** the files and targeted `StartLine`/`EndLine` windows directly implicated by the open findings — do **not** re-read unrelated files end-to-end.

Mirror local codebase patterns instead of inventing new ones.

## 2. Dirty Working Tree Recovery (`workspace: "inherit"`)

Applies to every replacement/escalation worker (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`, `final-fixer-w2`):
- Inspect `git status` and `git diff` **first** before writing code.
- Build on valid uncommitted partial work left by the killed predecessor, or cleanly revert broken partial edits, before making your final commits.

## 3. Mandatory Pre-Report Gate

Before committing and reporting `DONE`, execute and log all three sections in your report file (`task-<N>-report.md` or final-fix report):

1. **Spec / Findings Checklist:** Line-by-line confirmation of every requirement, edge case, or open finding (`file:line` or verified behavior).
2. **Conventions Self-Audit:** Explicit audit of your own `git diff` against `<workspace>/project-conventions.md`, fixing any violation before committing.
3. **Verification Evidence:** Exact commands run and pristine command output:
   - **Format-first & fail-fast order:** If `<workspace>/project-conventions.md` lists a scoped auto-formatter (e.g., `npx biome check --write <touched-files>`), run it on your touched files **before** running slow test/typecheck gates, and order fast checks (lint/format) ahead of slow checks (`tsc`/full suite) to fail fast. If only a pure formatting edit is needed after tests and typecheck already passed, re-run only the formatter/linter check rather than re-running slow typecheck/full suites unnecessarily.
   - **Per-task implementers (`impl-task-*`):** Run all **Per-Task Fast Gates** defined in `<workspace>/project-conventions.md` (focused tests + affected lint/typecheck; add broader tests only when the task brief explicitly requires them).
   - **Final-review fixers (`final-fixer*`):** Run **Final-Wave Full Gates** defined in `<workspace>/project-conventions.md` (full test suite + full build/lint/typecheck).

## 4. Execution & Context Hygiene

- **No startup `read_board`:** Do **not** call `read_board` when you start — your full assignment brief is already delivered in your initial system message.
- **No `swarm_wait` or `manage_task` polling for terminal commands:** Run long build/test/lint/typecheck commands with `WaitMsBeforeAsync: 10000` (and `NotificationTimeoutSeconds` when appropriate) and wait for automatic task-completion notifications — **never** call `swarm_wait` or `manage_task` in a loop to poll background `run_command` tasks.
- **No unaddressed interim board posts & clean parking:** Call `post_message` + `swarm_wait` **in the same turn** (never emit a follow-up prose turn after `post_message`) **only** when reporting an explicit status (`DONE`, `DONE_WITH_CONCERNS`, `NEEDS_CONTEXT`, `BLOCKED`) addressed to `@coordinator`. Never post an unaddressed interim status update and park.
- **Keep context lean & inspect logs by tail/search only:**
  - For large repository files (>300 lines, e.g., test suites or legacy stylesheets with embedded assets), search first or follow the coordinator's `StartLine`/`EndLine` hint rather than reading entire unrelated files end-to-end.
  - For verbose test/lint/build output, set `$env:NO_COLOR = '1'` (where supported) and redirect stdout/stderr to a log file under `<workspace>/`. **Never** call `read_file` starting at line 1 on a redirected log file — inspect failures and summaries via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`.
- **Fail-fast minimal git commits:** Keep `git add` + `git commit` in a dedicated minimal command with an explicit exit-code check between steps (`git add -- <files>; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git commit -m "..."`) so any blocked write fails cleanly without running follow-up commands.
- **Windows PowerShell search & synthetic CLI probes:** On Windows PowerShell 5.1, always search recursively via `Get-ChildItem -Path <dir> -File -Recurse | Select-String -Pattern ...` (never `Select-String -Path 'dir/**/*'`, which throws `Access is denied` on subdirectories). Cap synthetic stdin/temp-file CLI probes (e.g., linter/formatter stdin checks) at 2 attempts before falling back to `<tool> explain <rule>` or config inspection.

## 5. Strict No-Guessing Escalation & No-Helpers Rule

- If any requirement, cross-task contract, or repository convention is ambiguous or exceeds confidence, stop immediately and return `NEEDS_CONTEXT` or `BLOCKED` with concrete specifics rather than guessing.
- **No worker-spawned helpers:** Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers or reviewers. Review is dispatched solely by the coordinator.
