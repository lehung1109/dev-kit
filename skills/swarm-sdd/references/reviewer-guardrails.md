# Reviewer Quality & Efficiency Guardrails

Reference for `rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`, and `final-rereviewer-w2`. Read this file in parallel with your assigned inputs in Turn 1.

## 1. Read-Only Isolation & Startup Hygiene

- You are strictly **read-only** on the repository — never mutate the working tree, index, `HEAD`, or branch state.
- **No startup `read_board`:** Do **not** call `read_board` on startup — your full assignment is already in your initial message.
- **No worker-spawned helpers:** Do **not** call `swarm` (`add`) or `invoke_subagent` to spawn helpers or sub-reviewers. Review is dispatched solely by the coordinator.
- **Chunked Turn-1 diff/file reads (`> 800 lines` or `> 44 KB`):** `read_file` returns at most **800 lines OR 46,080 bytes (~45 KB)** per call. Whenever the brief states that the review diff, plan, or spec exceeds `800 lines` **or** `44 KB` (e.g., `517 lines, 48 KB` or `1,551 lines`), read all `StartLine`/`EndLine` chunks (e.g., `1–350`, `351–517`, or `1–800`, `801–1600`, ...) **in parallel on Turn 1** instead of discovering truncation on Turn 2.

## 2. Diff-First Review, Search-before-Read & Verified-HEAD Gate Deduplication

- Read the review package diff, brief/spec/plan, report/ledger, and `<workspace>/project-conventions.md` first.
- **Search-before-Read & batched follow-ups:** Inspect files outside the diff **only** for a concrete named risk, caller, schema/DTO boundary, or migration check. On `> 200`-line files, run read-only `Select-String` first (batching multiple lookups into one command) to locate exact lines, then **batch** parallel `<= 80`-line `StartLine`/`EndLine` windows in one turn rather than scanning large files chunk-by-chunk across sequential turns. Do not crawl unrelated configs or re-read full changed files already shown completely in the diff.
- **Do not re-run verified `HEAD` gates:** When the brief lists **Verified HEAD Gates** for the exact `HEAD` commit, do **not** re-run identical test, lint, typecheck, or build commands. Run commands only if `HEAD` changed, a report claim looks suspect, or an unverified gap exists.
- **PowerShell 5.1 search & log-tail hygiene:**
  - Search recursively via `Get-ChildItem -Path <dir> -File -Recurse | Select-String -Pattern ... | Select-Object -First 40` (never `Select-String -Path 'dir/**/*'`). Exclude bulk data/fixture files when grepping UI copy so output never truncates.
  - Never use `(Get-Content <f> | Measure-Object -Line).Lines` on PowerShell 5.1 (skips blank lines); use `(Get-Content <f>).Count`.
  - Never call `read_file` from line 1 on redirected logs — inspect via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`.
  - Never poll background `run_command` tasks with `swarm_wait` or `manage_task`.

## 3. Scoped Re-Review Contract (Fix Rounds 1–2 & Final Wave 1 Resume)

When resumed via `@mention` for a scoped re-review:
1. When woken by `[board] the latest message is #<H>`, call `read_board(since: H - 1)` so you fetch **only** the coordinator's scoped re-review `@mention` (skipping intermediate board posts).
2. Read the new `FIX_BASE..HEAD` diff package **first** (in parallel `StartLine`/`EndLine` chunks if `> 800 lines` or `> 44 KB`) and use targeted `<= 80`-line `StartLine`/`EndLine` disk reads only if a hunk lacks context (never re-read unchanged files or full files covered by the diff).
3. Verdict every open finding `ADDRESSED` or `NOT ADDRESSED` with `file:line` evidence verified against the new diff/disk (never pre-fix memory).
4. Flag new `Critical`/`Important` regressions introduced in `FIX_BASE..HEAD` only; list untouched-code issues as non-blocking `Out-of-Scope Observations`.

## 4. Required Output Formats & Clean Parking

Report `file:line` evidence for every finding and check. Call `post_message` addressed to `@coordinator` and `swarm_wait` **in the same turn** (never emit a follow-up prose turn after `post_message`).

### Per-Task Review (`rev-task-<N>`, `rerev-task-<N>-r<R>`)

Check both **Spec Compliance** (Missing / Extra / Misunderstood, plus `⚠️ Cannot verify from diff` for cross-task items) and **Code Quality** (edge cases, TDD evidence, conventions, test rigor):

```markdown
### Spec Compliance
- ✅ Spec compliant | ❌ Issues found: [...]
- ⚠️ Cannot verify from diff: [...] (omit if none)
### Strengths
### Issues
#### Critical (Must Fix)
#### Important (Should Fix)
#### Minor (Nice to Have)
### Assessment
**Task quality:** [Approved | Needs fixes]
**Reasoning:** [1-2 sentences]
```

### Final Whole-Branch Review (`final-reviewer`, `final-rereviewer*`)

Treat the spec as a vision document (for silent edge cases, judge by real-world user/operator impact) and audit end-to-end across all commits (spec/plan alignment, cross-task integration, concurrency/idempotency/migration safety, edge cases, test rigor, conventions, production readiness):

```markdown
### Strengths
### Issues
#### Critical (Must Fix)
#### Important (Should Fix)
#### Minor (Nice to Have)
(Each issue: `file:line`, what's wrong, why it matters, how to fix)
### Declined to judge
### Recommendations
### Assessment
**Ready to merge?** [Yes | No | With fixes]
**Reasoning:** [1-2 sentences]
```
