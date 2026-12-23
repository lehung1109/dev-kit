# Reviewer Quality & Efficiency Guardrails

Reference for `rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`, and `final-rereviewer-w2`. Read this file in parallel with your assigned inputs in Turn 1.

## 1. Read-Only Isolation & Startup Hygiene

- You are strictly **read-only** on the repository — never mutate the working tree, index, `HEAD`, or branch state.
- **No startup `read_board`:** Do **not** call `read_board` on startup — your full assignment is already in your initial message.
- **No worker-spawned helpers:** Do **not** call `swarm` (`add`) or `invoke_subagent` to spawn helpers or sub-reviewers. Review is dispatched solely by the coordinator.
- **Chunked Turn-1 diff/file reads (precomputed byte-safe `DIFF_CHUNKS` / `PLAN_CHUNKS` / `SPEC_CHUNKS`):** `read_file` returns at most **800 lines OR 46,080 bytes (~45 KB)** per call. Whenever the brief provides `DIFF_CHUNKS`, `PLAN_CHUNKS`, or `SPEC_CHUNKS` (precomputed to stay `<= 800 lines` AND `<= 40 KB` UTF-8, even for dense multi-byte content), read **all** listed `StartLine`/`EndLine` chunks **in parallel on Turn 1** (if chunk ranges are absent and a file exceeds `800 lines` or `44 KB`, split into `<= 40 KB` parallel chunks on Turn 1 instead of discovering truncation on Turn 2). When the brief specifies linked-spec section line windows (`StartLine–EndLine`) for a per-task review, read **only** those assigned sections rather than the full spec (`final-reviewer` reads the full spec via `SPEC_CHUNKS`).

## 2. Diff-First Review, Line-Numbered Diffs, Batched Reads & Gate Deduplication

- Read the review package diff, brief/spec/plan, report/ledger, and `<workspace>/project-conventions.md` first.
- **Line-numbered diffs — do not re-read diffed files just for line numbers:** `sdd-ops.mjs review-package` uses adaptive unified context (`-U5` for `<= 400` changed lines, `-U3` for `> 400` changed lines) and annotates every context and added line with its exact target-file line number (`<line>|+...` for added lines, `<line>| ...` for context lines, `-|-...` for removed lines). Cite exact `file:line` directly from those annotations instead of re-reading newly added/changed files from disk or running `git grep`/`Select-String` solely to look up line numbers.
- **Batched outside-diff reads (protect implementer & coordinator KV cache):** Inspect files outside the diff **only** for a concrete named risk, caller, schema/DTO boundary, or migration check. Batch **all** needed outside-diff reads into **1–2 parallel turns** rather than 4–6 sequential piecemeal turns (never drip-feed 1–2 single-call turns at high context) so per-task reviews finish quickly (`< 150s`) and `final-reviewer` stays `< 120s`, keeping live KV caches warm.
  - **Single-call reads on `<= 450`-line files:** Always read any needed file `<= 450 lines` (e.g., helper/probe modules like `domProbe.ts`) in **one** `read_file` call — **never** split a 150–300 line file across two sequential turns (`1-100` then `101-167`).
  - **Structured summaries for `> 300`-line data/JSON fixtures (zero guessed paths/keys, bounded stdout):** Never dump full `> 300`-line JSON/content/fixture files verbatim into context solely to inspect string lengths, field counts, or schema keys — run a compact read-only summary script instead. Always copy exact file paths verbatim from the brief, `FILE_LINES`, `TOUCHED_FILE_LINES`, or `## Diff Index` (never guess or synthesize speculative paths). For any JSON/manifest file whose exact schema you have not already inspected, guard top-level types (`isinstance(data, dict)` / `Array.isArray(data)` / `.get(...)`) so scripts succeed on the first attempt without `AttributeError`/`KeyError` retries, and keep audit script stdout concise (`<= 120` lines) so output never truncates into an `output.txt` file requiring follow-up reads.
  - **Search-before-Read on unknown/`> 450`-line source files:** Never call blind `read_file` from line 1 (avoids 800-line truncations) — run a single batched `git grep -n -E` lookup for the exact symbol/interface/prop name first, then batch parallel `<= 120`-line `StartLine`/`EndLine` windows in one turn.
  - **Final-reviewer cross-task focus & large-diff Index-First mode (`> 4,000` lines):** When prior per-task reviews passed cleanly, keep whole-branch rigor by focusing outside-diff reads on **cross-task boundaries, callers, shared invariants, and deferred minors**. Whole-branch packages built with `--summarize-generated` / `--summarize-deleted` already collapse bulk `[generated/data]` files and large `[deleted]` files into `(+A/-R)` stats + head/tail previews (open a summarized file from disk/git only if a specific defect is suspected).
    - *Compact whole-branch diffs (`LINES <= 4,000`):* Read the precomputed `DIFF_CHUNKS` directly in parallel on Turn 1 instead of hand-computing slices.
    - *Large whole-branch diffs (`LINES > 4,000`) after clean per-task reviews:* Do **not** dump 15+ chunks into Turn 1. On **Turn 1**, read `## Diff Index` (first chunk of the diff package) + `SPEC_CHUNKS` + `PLAN_CHUNKS` + `progress.md` in parallel. On **Turn 2**, batch all cross-task boundary/integration slices from `## Diff Index` plus **1** consolidated read-only audit script in parallel, then synthesize your full verdict on Turn 3 (3–4 turns total).
    - Do **not** re-read full files already completely shown in the diff, unchanged helper slices already audited in per-task reviews (unless a cross-task risk implicates them), unrelated configs, unverified guessed filenames, or test-suite files already confirmed passing in **Verified HEAD Gates** (unless auditing a specific suspect assertion).
- **Do not re-run verified `HEAD` gates:** When the brief lists **Verified HEAD Gates** for the exact `HEAD` commit, do **not** re-run identical test, lint, typecheck, or build commands. Run commands only if `HEAD` changed, a report claim looks suspect, or an unverified gap exists.
- **Cross-task integration defect escalation (do NOT downgrade to `Minor`):** If a per-task review uncovers a user-visible contract mismatch between the current task's output and an **earlier task's** code (e.g., new JSON/data fields silently ignored by an earlier component, or mismatched enum/tone routing), do **not** bury it as an optional `Minor` — flag it explicitly as **`Important (Cross-Task Integration — resolve before downstream QA/render)`** with exact `file:line` in both tasks so the coordinator can fix it before expensive visual QA or final build/render steps.
- **Fast repo search (`git grep` first), PowerShell 5.1 & sandbox-safe log-tail hygiene:**
  - Prefer **`git grep -n -E '<pattern>' -- <paths>`** for codebase searches (instant ~30ms, respects `.gitignore`, automatically skips `node_modules`/`__pycache__`/`dist`/`build`/binaries, and avoids PowerShell 5.1 table-formatter bugs).
  - Only use `Get-ChildItem -Recurse` on untracked/gitignored directories, and pass **leaf subdirectories** (`video_studio/src`, never a parent directory like `video_studio` containing `node_modules` — piping `Get-ChildItem -Recurse` into `Where-Object` still enumerates all of `node_modules` before filtering!). Restrict with `-Include *.ts,*.tsx,*.mjs,*.js,*.py,*.json,*.md`; never use `Select-String -Path 'dir/**/*'` or PowerShell 7-only `-MaxDepth` (use `-Depth`).
  - **Never pass multi-quote, f-string, ESM `import(...)`, or multi-statement Python/JS snippets via `python -c "..."` or `node -e "..."` on PowerShell 5.1** (PS 5.1 mangles/strips nested quotes and braces) — always pipe a single-quoted here-string (`@'\n...\n'@ | <python> -` or `@'\n...\n'@ | node --input-type=module -` / `node -`; never pass `@'...'@` as an argument to `-c`/`-e`).
  - **Never mix `Select-Object <Property>` with `Select-String` in the same PowerShell command** (PS 5.1 table-formatter lock prints blank lines for `Select-String` matches) — stringify both (`Select-Object -ExpandProperty ...` and `Select-String ... | Select-Object -First 40 | ForEach-Object { $l = $_.Line.Trim(); "$($_.Filename):$($_.LineNumber): $($l.Substring(0, [Math]::Min(140, $l.Length)))" }`) so output stays compact and never truncates.
  - Never use `(Get-Content <f> | Measure-Object -Line).Lines` on PowerShell 5.1 (skips blank lines); use `(Get-Content <f>).Count`.
  - If you run a verbose command and redirect stdout/stderr to a log file, redirect **only** to `$env:TEMP` (or your own `brain/<own-conv-id>/scratch/`) — never inside the repo workspace (violates read-only isolation) and never via shell redirection into another conversation's brain dir (Windows sandbox throws `Access is denied`). Never call `read_file` from line 1 on redirected logs — inspect via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`.
  - Never poll background `run_command` tasks with `swarm_wait` or `manage_task`.

## 3. Scoped Re-Review Contract (Fix Rounds 1–2 & Final Wave 1 Resume)

When resumed via `@mention` for a scoped re-review:
1. When woken by `[board] the latest message is #<H>`, call `read_board(since: H - 1)` so you fetch **only** the coordinator's scoped re-review `@mention` (skipping intermediate board posts).
2. Read the new `FIX_BASE..HEAD` diff package **first** (in parallel using `DIFF_CHUNKS` if multi-chunk) and use targeted `<= 80`-line `StartLine`/`EndLine` disk reads only if a hunk lacks context (never re-read unchanged files or full files covered by the diff).
3. Verdict every open finding `ADDRESSED` or `NOT ADDRESSED` with `file:line` evidence verified against the new line-numbered diff/disk (never pre-fix memory).
4. Flag new `Critical`/`Important` regressions introduced in `FIX_BASE..HEAD` only; list untouched-code issues as non-blocking `Out-of-Scope Observations`.
5. Write the complete scoped re-review to the assigned `<review-report-path>` (`<workspace>/task-<N>-review-r<R>.md` or `<workspace>/final-review-w<W>.md`), then batch `write_file(<review-report-path>)` + concise `<= 15`-line `post_message(@coordinator ...)` + `swarm_wait` **in the same turn**.

## 4. File-Based Review Report, Concise Board Handoff & Clean Parking

Report `file:line` evidence for every finding and check. **Write your complete structured review** (using the exact template below) to the assigned `<review-report-path>` (`<workspace>/task-<N>-review-r<R>.md` or `<workspace>/final-review-w<W>.md`), then batch `write_file(<review-report-path>)` + a concise `post_message` addressed to `@coordinator` + `swarm_wait` **in the same turn** (never emit a follow-up prose turn after `post_message`).

**Board handoff contract (under 15 lines — never paste the full review body onto the public board):**
- Assessment (`Approved` / `Needs fixes` / `Ready to merge: Yes | No | With fixes`) and Spec Compliance (`✅` / `❌`)
- Issue counts: `Critical: <c> | Important: <i> | Minor: <m>`
- `Cannot verify`: 1-line list (or `none`)
- If `Approved` with `Minor > 0`: 1-line summary per deferred minor so coordinator can ledger it without extra reads
- If `Needs fixes`: 1-line title + `file:line` per Critical/Important finding
- Full review report file path (`<review-report-path>`)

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
