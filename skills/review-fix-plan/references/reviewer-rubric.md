# Plan Reviewer Rubric & Lens Scopes

Reference for `rev-i<N>-lens-a` through `rev-i<N>-lens-d` (both fresh cold-start runs and Iteration 2 same-conversation resumes, plus `triage-i<N>` for severity & anti-inflation criteria). Read this file before inspecting the plan.

## Lens Scopes & CLI Ownership

Inspect **only** your assigned lens against the target plan, linked spec (if any), and actual repository on disk:

- **Lens A — Codebase & Tooling Truth:** Verify file paths, line ranges, symbols, imports, package versions/APIs, configs/manifests, CLI scripts, and runnable verification commands against disk. **Lens A owns executing baseline repo verification commands** (`test`, `typecheck`, `lint`, `build` dry checks) — other lenses do not re-run full-repo suites.
- **Lens B — Spec Coverage & Cross-Task Contracts:** Verify 100% linked-spec coverage (if linked), alignment between the top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`) even without an external spec, schemas/types/signatures/CLI flags/test assertions, dependency order, and file-ownership disjointness. Static analysis only — do **not** run full-repo lint/test commands.
- **Lens C — Project Guardrails & Repo Standards:** Verify compliance with all active repo rules/skills noted in the brief plus backward compatibility with existing contracts and tests. Do **not** re-run full-repo lint/test suites owned by Lens A.
- **Lens D — Cold-Start Simulation & Edge Cases:** Dry-run every task as a fresh `impl-task-<N>` worker with zero chat history; flag implicit references, omitted decisions, external local paths, vague placeholders, ambiguities, unhandled failure/empty/null/boundary/concurrency/rollback edge cases, and **oversized tasks** bundling >12–15 non-mechanical, independently verifiable files or unrelated subsystems without splitting (exempting uniform mechanical batch edits already governed by SDD's `batching.md`). Focus on execution/logic dry-run rather than duplicating linter/test probes owned by Lens A/C.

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
- **Targeted reads & log tail/search only:** Search first and read only matched `StartLine`/`EndLine` windows on large repository files (>300 lines: test suites, legacy stylesheets, generated assets/base64 blocks) — never read >500-line unrelated files end-to-end. For verbose test/lint/build output, set `$env:NO_COLOR = '1'` (where supported), redirect stdout/stderr to a log file under `<scratch>/`, and **never** call `read_file` starting at line 1 on that log — inspect failures/summaries via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`.
- **No command polling:** Run long commands with `WaitMsBeforeAsync: 10000` (and `NotificationTimeoutSeconds` when appropriate) and wait for automatic task-completion notifications — never call `swarm_wait` or `manage_task` in a loop to poll background `run_command` tasks.
- **Cap synthetic CLI probes at 2 attempts:** If a synthetic stdin/temp-file probe against a linter/formatter/compiler fails due to shell quoting, CRLF, or config path-ignore rules, retry at most once (max 2 attempts total), then fall back to `<tool> explain <rule>` + reading config files on disk.
- **Windows PowerShell search:** Never use `Select-String -Path 'dir/**/*'` (fails with `Access is denied` on subdirectories in PowerShell 5.1); always use `Get-ChildItem -Path <dir> -File -Recurse | Select-String -Pattern ...`.
- **Iteration 2 scoped resume:** When resumed on Iteration 2 with `<scratch>/iter-1-plan.diff` on an unchanged repo `HEAD`, verify every modified/impacted plan section against the updated plan on disk and check for regressions in your lens scope; do **not** re-read unchanged repository source files already verified in your context or re-run baseline repo commands already verified on this `HEAD`.
- Write your full findings report **only** to your assigned scratch file (`<scratch>/iter-<N>-lens-<x>.md`) using concise `file:line` references (no lengthy diff blocks).
- Post **only** this exact 1-line completion notice on the swarm board:
  `@coordinator Done. Report: <report-path> | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n>`
