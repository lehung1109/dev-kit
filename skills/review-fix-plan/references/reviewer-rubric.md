# Plan Reviewer Rubric & Lens Scopes

Reference for `rev-i<N>-lens-a` through `rev-i<N>-lens-d` (both fresh cold-start runs and Iteration 2 same-conversation resumes, plus `triage-i<N>` for severity & anti-inflation criteria). Read this file before inspecting the plan.

## Lens Scopes, Read Boundaries & CLI Ownership

Inspect **only** your assigned lens against the target plan, linked spec (if any), and actual repository on disk. Respect each lens's read boundary so sibling lenses do not duplicate full-repo reads:

- **Lens A — Codebase & Tooling Truth (sole owner of full codebase truth, script CLI flags & CLI baseline):** Verify file paths, line ranges, exact doc/copy quotes (e.g., `SETUP.md`, `README.md`), migration lists, repo-wide symbol/caller searches (`Select-String`), imports, package versions/APIs, configs/manifests, **all script CLI flags/subcommands/groups (`scripts/*`)**, and runnable verification commands against disk. **Lens A owns executing baseline repo verification commands** (`test`, `typecheck`, `lint`, `build` dry checks) and auditing legacy test suites — other lenses do not re-run full-repo suites or duplicate CLI/test crawls.
- **Lens B — Spec Coverage & Cross-Task Contracts:** Verify 100% linked-spec coverage (if linked), alignment between the top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`) even without an external spec, schemas/types/signatures/DTOs/test assertions, dependency order, and file-ownership disjointness. **No test/build execution — use read-only `Select-String` first** to locate exact export/type/DTO lines before reading targeted `<= 80`-line `StartLine`/`EndLine` windows on `> 200`-line files (never scan large scripts or test files chunk-by-chunk across sequential turns). Do **not** audit script CLI flags/groups, docs/UI copy, migration history, or full test suites owned by Lens A.
- **Lens C — Project Guardrails & Repo Standards:** Verify compliance with all **plan-relevant repo-local** rules/skills noted in the brief plus already-injected global `<user_rules>` (do **not** re-read global plugin rule files from disk) and backward compatibility with existing contracts and tests. Inspect the plan plus **only** the specific config, framework, or contract-test files directly implicated by a guardrail rule (using `Select-String` + targeted `<= 80`-line windows on `> 200`-line files) — do **not** duplicate script CLI flag checks, full-repo doc/copy audits, or full test-suite reads owned by Lens A.
- **Lens D — Cold-Start Simulation & Edge Cases:** Dry-run every task as a fresh `impl-task-<N>` worker with zero chat history; flag implicit references, omitted decisions, external local paths, vague placeholders, ambiguities, unhandled failure/empty/null/boundary/concurrency/rollback edge cases, and **oversized tasks** bundling >12–15 non-mechanical, independently verifiable files or unrelated subsystems without splitting (exempting uniform mechanical batch edits already governed by SDD's `batching.md`). Read **only** the repository files each task actually modifies or mocks (using `Select-String` + targeted `<= 80`-line `StartLine`/`EndLine` windows on `> 200`-line files) — do **not** crawl unrelated configs/docs or duplicate CLI/linter/test probes owned by Lens A/C.

## Anti-Inflation & Evidence Standard

Applies to every Lens A–D reviewer and `triage-i<N>`:

- Reporting `0 Critical / 0 Important` is expected and ideal when the plan is solid — never inflate a `Medium`/`Minor` preference into `Important`.
- Every `Critical` or `Important` finding MUST cite:
  1. Exact plan location (section/task/line).
  2. Concrete codebase, spec, or rule evidence verified on disk.
  3. Concrete execution failure or wrong-implementation impact.

## Review Rubric

Inspect the plan against the actual repository on disk:

1. **Standalone & Zero Chat-History Dependency:** Executable cold-start from plan + referenced repo files only; no prior-discussion references, omitted decisions, external local paths, or missing concrete values/tokens/signatures/paths/assertions.
2. **Codebase & Spec Alignment:** Referenced paths, lines, symbols, imports, scripts, and commands match disk; linked spec requirements covered; cross-task `Interfaces`, types, and assertions consistent.
3. **Project Guardrails:** Complies with all active repo/plugin rules and skills noted in the brief; per-task verification gates use real runnable commands.
4. **Actionability, Sizing & Verification:** No vague placeholders ("TBD", "handle edge cases", "add appropriate tests"); tasks stay right-sized (flag as `Important` when a single task bundles >12–15 non-mechanical, independently verifiable files or unrelated subsystems without splitting, exempting uniform mechanical batch edits governed by SDD's `batching.md`); every task has runnable commands and expected outcomes.

## Severity Definitions

- **Critical:** Blocks execution, contradicts codebase/spec, breaks build/tests/guardrails, breaks cross-task contracts, or requires chat history.
- **Important:** Significant ambiguity, gap, inconsistency, missing gate, hidden external/chat dependency risking wrong implementation, or oversized task scope (>12–15 non-mechanical, independently verifiable files or unrelated subsystems without splitting).
- **Medium:** Non-blocking clarity, structure, or completeness improvement.
- **Minor:** Small polish, wording, formatting, or tidy-up.

## Reporting, Verification & Context Hygiene Rules

- You are strictly **read-only** on the repository. Never edit repo files, never create files inside the repo, and ignore all prior swarm board posts.
- **No startup `read_board`:** Do **not** call `read_board` when you start — your full brief is already delivered in your initial assignment message.
- **Chunked Turn-1 reads, Search-before-Read & log tail/search only:** `read_file` caps each call at **800 lines OR 46,080 bytes (~45 KB)**. Whenever the brief notes that the target plan, linked spec, or `iter-1-plan.diff` exceeds `800 lines` **or** `44 KB`, read all `StartLine`/`EndLine` chunks (e.g., `1–350`, `351–517` for a 517-line / 48 KB plan, or `1–800`, `801–1600`, ...) **in parallel on Turn 1** instead of discovering truncation on Turn 2. On `> 200`-line repository files (scripts, test suites, components, utility modules, stylesheets), run read-only `Select-String` first to locate exact lines, then batch parallel `<= 80`-line `StartLine`/`EndLine` windows in one turn — never scan large files chunk-by-chunk sequentially, and cite section/task headings + symbols (verify exact line numbers via `Select-String` rather than estimating by eye). For verbose test/lint/build output, set `$env:NO_COLOR = '1'` (where supported), redirect stdout/stderr to a log file under `<scratch>/`, and **never** call `read_file` starting at line 1 on that log — inspect failures/summaries via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`.
- **No command polling:** Run long commands with `WaitMsBeforeAsync: 10000` (and `NotificationTimeoutSeconds` when appropriate) and wait for automatic task-completion notifications — never call `swarm_wait` or `manage_task` in a loop to poll background `run_command` tasks.
- **Cap synthetic CLI probes at 2 attempts:** If a synthetic stdin/temp-file probe against a linter/formatter/compiler fails due to shell quoting, CRLF, or config path-ignore rules, retry at most once (max 2 attempts total), then fall back to `<tool> explain <rule>` + reading config files on disk.
- **Windows PowerShell search & line counts:** Never use `Select-String -Path 'dir/**/*'` (fails with `Access is denied` on subdirectories in PowerShell 5.1); always use `Get-ChildItem -Path <dir> -File -Recurse | Select-String -Pattern ... | Select-Object -First 40` and exclude bulk data/fixture files when grepping UI copy so output never truncates. Never use `(Get-Content <f> | Measure-Object -Line).Lines` on PowerShell 5.1 (skips blank lines); use `(Get-Content <f>).Count`.
- **Iteration 2 diff-first resume & clean board wakeup:** When woken on Iteration 2 by `[board] the latest message is #<H>`, call `read_board(since: H - 1)` so you fetch **only** the coordinator's Iteration 2 `@mention` (skipping intermediate Iteration 1 posts from sibling lenses, triage, and fixer). Then read `<scratch>/iter-1-plan.diff` **first** (in parallel `StartLine`/`EndLine` chunks if `> 800 lines` or `> 44 KB` — the pre-fix plan is already in your Iteration 1 context), and read targeted `StartLine`/`EndLine` windows from the updated plan on disk **only** if a diff hunk lacks surrounding context — do **not** read `1-EOF` of the full updated plan alongside a full diff, do **not** re-read unchanged repository source files already verified in your context, and do **not** re-run baseline repo commands already verified on this `HEAD`.
- Write your full findings report **only** to your assigned scratch file (`<scratch>/iter-<N>-lens-<x>.md`) using concise `file:line` references (no lengthy diff blocks).
- Once verification is complete, batch `write_file(<scratch>/iter-<N>-lens-<x>.md)` + `post_message` + `swarm_wait` **in the same final turn** (never emit a follow-up prose turn after `post_message`), posting **only** this exact 1-line completion notice on the swarm board:
  `@coordinator Done. Report: <report-path> | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n>`
