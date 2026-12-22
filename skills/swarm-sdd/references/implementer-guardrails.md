# Implementer & Fixer Quality Guardrails

Reference for `impl-task-<N>`, `impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer`, `final-fixer-esc`, and `final-fixer-w2`. Read this file alongside `<workspace>/project-conventions.md` before editing any repository file.

## 1. Read-Before-Edit Grounding

Before editing any file, read:
1. `<workspace>/project-conventions.md`
2. Your assigned task brief or findings file (`<workspace>/task-<N>-brief.md`, `<workspace>/task-<N>-fix-r<R>.md`, or `<workspace>/final-fix-w<W>.md`), plus **only** the coordinator-specified `StartLine–EndLine` section windows of any linked Design Spec (do not read unrelated spec sections end-to-end).
3. The 1–2 canonical sibling/neighbor reference files named by the coordinator (or the closest analogous module/test file for greenfield areas; proceed cleanly if the coordinator states none exists).
4. **Fix rounds (`task-<N>-fix-r<R>.md` / `final-fix-w<W>.md`):** Read **only** the files and targeted `<= 80`-line `StartLine`/`EndLine` windows directly implicated by the open findings — do **not** re-read unrelated files end-to-end or re-verify facts already quoted verbatim with `file:line` unless needed to edit accurately or confirm a suspected false positive.

Mirror local codebase patterns instead of inventing new ones.

## 2. Dirty Working Tree Recovery (`workspace: "inherit"`)

Applies to every replacement/escalation worker (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`, `final-fixer-w2`):
- Inspect `git status` and `git diff` **first** before writing code.
- Build on valid uncommitted partial work left by the killed predecessor, or cleanly revert broken partial edits, before making your final commits.

## 3. Mandatory Pre-Report Gate & Report Contract

Before committing and reporting `DONE`, execute and log all three sections in your report file (`<workspace>/task-<N>-report.md` or final-fix report):

1. **Spec / Findings Checklist:** Line-by-line confirmation of every requirement, edge case, or open finding (`file:line` or verified behavior).
2. **Conventions Self-Audit:** Explicit audit of your own `git diff` against `<workspace>/project-conventions.md`, fixing any violation before committing. Run `git diff` **before or in parallel with** launching slow/async verification gates so you do not burn an extra waiting turn while gates run.
3. **Verification Evidence:** Exact commands run and pristine command output:
   - **Format-first & fail-fast order:** If `<workspace>/project-conventions.md` lists a scoped auto-formatter (e.g., `npx biome check --write <touched-files>`), run it on your touched files **before** running slow test/typecheck gates, and order fast checks (lint/format) ahead of slow checks (`tsc`/full suite) to fail fast. If only a pure formatting edit is needed after tests and typecheck already passed, re-run only the formatter/linter check rather than re-running slow typecheck/full suites unnecessarily.
   - **Per-task implementers (`impl-task-*`):** Run all **Per-Task Fast Gates** defined in `<workspace>/project-conventions.md` (focused tests + affected lint/typecheck; add broader tests only when the task brief explicitly requires them).
   - **Final-review fixers (`final-fixer*`):** Run **Final-Wave Full Gates** defined in `<workspace>/project-conventions.md` (full test suite + full build/lint/typecheck).

**Board handoff contract (under 15 lines):** Once your commit succeeds (returning SHA + `--stat`), batch `write_file(<report-path>)` + `post_message(@coordinator ...)` + `swarm_wait` **in the same final turn**. Include **only**: Status (`DONE` | `DONE_WITH_CONCERNS` | `BLOCKED` | `NEEDS_CONTEXT`), commits created (short SHA + subject), one-line test & gate summary, concerns (if any), and the report file path.

## 4. Execution & Context Hygiene

- **No startup `read_board` & clean resume wakeup:** Do **not** call `read_board` when you start — your full assignment brief is already delivered in your initial system message. When woken later on a fix round or `NEEDS_CONTEXT` reply by `[board] the latest message is #<H>`, call `read_board(since: H - 1)` so you fetch **only** the coordinator's new `@mention` instead of re-reading earlier intermediate board posts.
- **No `swarm_wait` or `manage_task` polling for terminal commands:** Run long build/test/lint/typecheck commands with `WaitMsBeforeAsync: 10000` (and `NotificationTimeoutSeconds` when appropriate) and wait for automatic task-completion notifications — **never** call `swarm_wait` or `manage_task` in a loop to poll background `run_command` tasks.
- **No unaddressed interim board posts & clean parking:** Call `post_message` + `swarm_wait` **in the same turn** (never emit a follow-up prose turn after `post_message`) **only** when reporting an explicit status (`DONE`, `DONE_WITH_CONCERNS`, `NEEDS_CONTEXT`, `BLOCKED`) addressed to `@coordinator`. Never post an unaddressed interim status update and park.
- **Chunked Turn-1 reads, Search-before-Read & log tail/search only:**
  - `read_file` caps each call at **800 lines OR 46,080 bytes (~45 KB)**. Whenever the coordinator supplies `BRIEF_<N>_CHUNKS` or `SPEC_SECTIONS` windows, follow them in parallel on Turn 1; if a brief, plan, or findings file exceeds `800 lines` **or** `44 KB` without precomputed chunks, read all `<= 40 KB` `StartLine`/`EndLine` chunks **in parallel on Turn 1** instead of discovering truncation on Turn 2.
  - On `> 200`-line repository files (scripts, test suites, components, stylesheets), run read-only `Select-String` first (batching multiple lookups in one command) or follow the coordinator's `StartLine`/`EndLine` hint, then batch parallel `<= 80`-line `StartLine`/`EndLine` windows in one turn — never scan large files chunk-by-chunk across sequential turns or drip-feed 1–2 single-call turns at high context (`> 80k`).
  - For verbose test/lint/build output, set `$env:NO_COLOR = '1'` (where supported) and redirect stdout/stderr to a log file under `<workspace>/`. **NEVER** call `read_file` starting at line 1 on any `*.log` file — always inspect failures and summaries via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`.
- **Fail-fast minimal git commits with inline stats:** Keep `git add` + `git commit` + commit stats in one dedicated command with explicit exit-code checks (`git add -- <files>; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git commit -m "..."; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git log -n 1 --stat`) so exact SHA and file stats are immediately available for your report without an extra follow-up `git show`/`git status` turn.
- **Windows PowerShell 5.1 search, formatting, line counts & synthetic CLI probes:** On Windows PowerShell 5.1, restrict recursive `Get-ChildItem -Path <dir> -File -Recurse` with `-Include *.ts,*.tsx,*.mjs,*.js,*.py,*.json,*.md` (or exclude `__pycache__`, `node_modules`, `.git`, `dist`, `build`) so binary `.pyc` and bulk fixtures are never scanned; never use `Select-String -Path 'dir/**/*'` (throws `Access is denied` on subdirectories) or PowerShell 7-only `-MaxDepth` (use `-Depth`). **Never mix `Select-Object <Property>` (e.g., `Get-ChildItem | Select-Object Name`) with `Select-String` in the same command** (PS 5.1 locks table formatting to the first object's columns and prints blank lines for `Select-String` matches) — stringify both (`Select-Object -ExpandProperty ...` and `Select-String ... | Select-Object -First 40 | ForEach-Object { $l = $_.Line.Trim(); "$($_.Filename):$($_.LineNumber): $($l.Substring(0, [Math]::Min(140, $l.Length)))" }`) so output never prints blank lines or truncates mid-stream. Never use `(Get-Content <f> | Measure-Object -Line).Lines` (skips blank lines on PowerShell 5.1 — use `(Get-Content <f>).Count`). Cap synthetic stdin/temp-file CLI probes (e.g., linter/formatter stdin checks) at 2 attempts before falling back to `<tool> explain <rule>` or config inspection.

## 5. Strict No-Guessing Escalation & No-Helpers Rule

- If any requirement, cross-task contract, or repository convention is ambiguous or exceeds confidence, stop immediately and return `NEEDS_CONTEXT` or `BLOCKED` with concrete specifics rather than guessing.
- **No worker-spawned helpers:** Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers or reviewers. Review is dispatched solely by the coordinator.
