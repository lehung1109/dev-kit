---
name: swarm-sdd
description: >-
  Manual slash command only (never auto-invoke). Execute an implementation plan
  via the swarm tool following superpowers:subagent-driven-development with
  strictly pinned worker models: Gemini Helium (High) for initial task
  implementers, fix rounds 1–2, and final-fixer (with coordinator-authored
  project conventions and first-pass guardrails), Gemini 4 Neon (High) for all
  reviewers (fresh cold-start per task/final review, resuming live reviewers for
  same-conversation KV cache reuse on fix rounds 1–2 and Wave 1 scoped
  re-reviews, and resetting to fresh cold-start reviewers on rounds 3–5 and Wave
  2) plus escalated implementers/fixers (reasoning BLOCKED, task fix rounds 3–5,
  and final-fix wave 2), and Gemini Helium (Low, or Gemini Helium) for an opt-in
  stall monitor (disabled by default; coordinator uses bounded swarm_wait).
disable-model-invocation: true
---

# Swarm Subagent-Driven Development

## User Input

```text
$ARGUMENTS
```

If `$ARGUMENTS` is provided, treat any file path as the target implementation plan and apply any additional focus notes alongside the rules below (without weakening manual-only invocation or strict model pinning).

## Target Plan & SDD Delegation

1. **Resolve the target plan:**
   - Use the file path from `$ARGUMENTS` if given; otherwise use the active plan file from the current session (e.g., under `docs/superpowers/plans/`). If no target plan is identifiable, ask the user before starting the swarm.
2. **Resolve this skill's helper & reference paths (absolute):**
   - `<scripts>/sdd-ops.mjs` ([scripts/sdd-ops.mjs](scripts/sdd-ops.mjs)) — cross-platform Node.js SDD helper (`setup`, `workspace`, `task-brief`, `review-package`, `cleanup`). **Always** prefer `node <scripts>/sdd-ops.mjs ...` over superpowers' bash scripts (avoids Windows Sandbox MSYS2/`bash.exe` crashes and manual brief retyping; fall back to bash scripts only if `node` is unavailable).
   - `<refs>/conventions-template.md` ([references/conventions-template.md](references/conventions-template.md)) — coordinator template for `<workspace>/project-conventions.md` (splitting Per-Task Fast Gates vs Final-Wave Full Gates).
   - `<refs>/implementer-guardrails.md` ([references/implementer-guardrails.md](references/implementer-guardrails.md)) — worker-facing guardrails passed by resolved absolute path so workers in any target repo read it directly without bloating coordinator context or the public board.
3. **Delegate the full workflow to `superpowers:subagent-driven-development` (lean setup & lazy-load references):**
   - **One-call Setup init:** Run `node <scripts>/sdd-ops.mjs setup <plan-path>` once during Setup to claim `<workspace>`, inspect git branch/`HEAD`/dirty count and resume state (`PROGRESS_EXISTS`, `CONVENTIONS_EXISTS`), and extract **all** `task-<N>-brief.md` files upfront in <0.2s (plus detect any `CLOSING_HEADING` after the last task). Never read superpowers' bash scripts or manually re-emit task briefs via `write_file`.
   - **Keep pre-first-`swarm-add` context lean:** Because the first `swarm` `action: "add"` injects board tools on the next wakeup (rebuilding the coordinator prompt prefix once), minimize Setup reads before dispatching Task 1: read `superpowers:subagent-driven-development` (`SKILL.md`), `references/branch-guard.md`, `references/preflight.md`, `references/resuming.md` (only when `PROGRESS_EXISTS=true`), `<refs>/conventions-template.md`, the plan, linked spec (if any), and only the minimal repo config/script files needed for `project-conventions.md`. **Do NOT** read `<refs>/implementer-guardrails.md`, full target implementation/test files (>300 lines), or unrelated multi-stack repo docs end-to-end in the coordinator — search/read targeted sections only. **Do NOT preload** `references/handling-reports.md`, `references/fix-loop.md`, `references/batching.md`, or `references/final-review.md` upfront — read each only when triggered.
   - **Inline `cannot-verify` rule (no extra turn to read `references/cannot-verify.md`):** Resolve any `⚠️ Cannot verify from diff` item yourself before marking a task complete (you hold the plan and cross-task context); if an item is a real gap rather than an intentional later-task/out-of-scope boundary, route it to the fix loop with the other findings.
   - Keep all SDD mechanics intact: isolated worktree verification, SDD workspace & progress ledger, preflight conflict scan, per-task brief and review-package generation, continuous execution without pausing between tasks, ledgered rulings, final whole-branch review, workspace cleanup (`node <scripts>/sdd-ops.mjs cleanup <plan-path>`), and `superpowers:finishing-a-development-branch`.
   - **Batch coordinator bookkeeping & avoid polling:**
     - On implementer `DONE`: run `read_board`, `read_file <workspace>/task-<N>-report.md`, and `node <scripts>/sdd-ops.mjs review-package <plan-path> <task-base> HEAD` **together in 1 turn** (resolves `HEAD`, validates range, and writes the diff atomically).
     - On clean `rev-task-<N>` approval (since `task-<N+1>-brief.md` already exists from Setup): after `read_board`, batch `kill impl-task-<N>`, `kill rev-task-<N>`, `progress.md` update, `update_steps`, `swarm add impl-task-<N+1>`, `plan.json`, `schedule`, and `swarm_wait` **in 1 turn**.
     - On the final task's clean approval: batch `kill` + `progress.md` + `update_steps` + `node <scripts>/sdd-ops.mjs review-package <plan-path> <plan-base> HEAD` + parallel reads of `references/final-review.md` and `../../requesting-code-review/code-reviewer.md` **in 1 turn**.
     - Avoid emitting mid-loop user-facing text turns while workers are active (park directly with `swarm_wait`; note that only the first `swarm add` turn ends normally before board tools activate), **never** poll background `run_command` tasks with `manage_task list` or `swarm_wait` (wait for automatic task-completion notifications), and skip redundant final `swarm status` once all `kill` calls return `{"status":"killed"}`.
   - Apply the overrides below wherever SDD mentions setup, subagent dispatch, report handling (`BLOCKED` escalation), fix-loop escalation cadence (moving fresh Neon High earlier to rounds 3–5), final-review waves (allowing up to 2 fix waves instead of SDD's 1-wave limit), or model selection.

## Swarm Activation & Strict Model Pinning

- **Mandatory Swarm tool:** Call `swarm` (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for implementers, fixers, reviewers, or the stall monitor.
- **Swarm startup:**
  1. Set a short descriptive swarm title with `swarm` `action: "title"`.
  2. If `swarm_pane` is available, load and update it for coordinator UI visibility without pausing or weakening SDD's continuous-execution and ledger rules.
  3. Call `swarm` `action: "models"` (`all: true` if needed) once before the first `add` to verify exact accepted names for **Gemini Helium (High)** (fallback: **Gemini Helium**), **Gemini 4 Neon (High)** (fallback: **Gemini 4 Neon**), and (when opt-in monitor is requested) **Gemini Helium (Low)** (fallback: **Gemini Helium**).
  4. **Opt-in stall monitor (disabled by default):** Do **not** spawn `monitor` by default — coordinator uses bounded `swarm_wait` stretches (5–8 min) and checks `swarm` `action: "status"` + `read_board` on timeout. Spawn `monitor` (`workspace: "inherit"`, **Gemini Helium (Low)** if listed, else **Gemini Helium**) **only** when explicitly requested in `$ARGUMENTS` (e.g., `--monitor` / `monitor`) and `swarm_monitor` is available; its brief MUST load/follow `swarm_monitor`, **never alert a `working` worker** (nudge only `waiting`/`stopped` workers with unanswered `@mentions` or unread coordinator posts; never do implementation/review work; include the no-worker-spawned-helpers rule), and coordinator recycles (`kill` + respawn fresh) `monitor` every 3–4 tasks to prevent O(N²) context bloat.
- **Strict absolute model pinning** (overrides SDD's `Model Selection`, report-handling escalation model, fix-loop rounds 4–5 escalation cadence, and final-review single-wave rule):

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Swarm stall monitor (opt-in only via `$ARGUMENTS`) | `monitor` | **Gemini Helium (Low if available, else Gemini Helium)** |
| Task implementer (initial & fix rounds 1–2 resume) | `impl-task-<N>` | **Gemini Helium (High if available, else Gemini Helium)** |
| Task implementer (immediate `BLOCKED` reasoning escalation) | `impl-task-<N>-esc` | **Gemini 4 Neon (High)** |
| Task implementer (fresh replacement, fix rounds 3–5) | `impl-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final-review fixer (Wave 1 initial pass) | `final-fixer` | **Gemini Helium (High if available, else Gemini Helium)** |
| Final-review fixer (Wave 1 `BLOCKED` escalation) | `final-fixer-esc` | **Gemini 4 Neon (High)** |
| Final-review fixer (Wave 2 escalation, hard cap = 2 waves) | `final-fixer-w2` | **Gemini 4 Neon (High)** |
| Task reviewer (fresh cold-start initial & scoped re-review rounds 1–2 resume) | `rev-task-<N>` | **Gemini 4 Neon (High)** |
| Task scoped re-reviewer (fresh cold-start replacement, fix rounds 3–5 or rounds 1–2 fallback) | `rerev-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final whole-branch reviewer (fresh cold-start initial & Wave 1 scoped re-review resume) | `final-reviewer` | **Gemini 4 Neon (High)** |
| Final-review scoped re-reviewer (fresh cold-start Wave 2, or Wave 1 fallback) | `final-rereviewer-w2` (fallback: `final-rereviewer`) | **Gemini 4 Neon (High)** |

- **Non-negotiable rules:**
  - Always pass `model` and `workspace: "inherit"` explicitly on every `swarm` `action: "add"` (never `share`/`branch`, which isolate commits and delete on `kill`).
  - If effort-tier variants are not listed separately by `swarm` `action: "models"`, map **Gemini Helium (Low)** / **Gemini Helium (High)** → **Gemini Helium** and **Gemini 4 Neon (High)** → **Gemini 4 Neon** while still passing `model` explicitly.
  - Never use SDD's complexity-based model tiers. Never downgrade implementers or `final-fixer` below **Gemini Helium (High)** (fallback **Gemini Helium** — never `Medium` or `Low`), and never downgrade reviewers or escalated implementers/fixers (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`, `final-fixer-w2`) below **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**).
  - **Strict isolation & no cross-conversation `fork`:** Never `fork` workers across conversations (per-conversation system prompts break cross-conversation KV cache reuse; do not create `rev-base` or `impl-base` primer workers). Never reuse task workers across *different* tasks (`impl-task-<N-1>` / `rev-task-<N-1>`); same-conversation resume is used strictly within a single task's fix rounds 1–2 (`@impl-task-<N>`, `@rev-task-<N>`) and Wave 1 final re-review (`@final-reviewer`).

## Project Conventions Card & First-Pass Quality Guardrails

- **Project Conventions Card (`<workspace>/project-conventions.md`):**
  - Read `<refs>/conventions-template.md` and create `<workspace>/project-conventions.md` **once** during SDD Setup (reuse if already present when resuming a workspace).
  - Always split **Per-Task Fast Gates** (focused tests + affected-scope lint/typecheck) from **Final-Wave Full Gates** (full test suite + full build) so per-task loops stay fast on large repos while final review enforces full verification.
  - Pass `<workspace>/project-conventions.md` by file path in **every** implementer, fixer, and reviewer dispatch — never paste its body onto the public board.
- **Implementer & Fixer Guardrails (`<refs>/implementer-guardrails.md`):**
  - Pass the resolved absolute path `<refs>/implementer-guardrails.md` ("read this first alongside `<workspace>/project-conventions.md`") in **every** implementer and final-fixer brief (`impl-task-<N>`, `impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer`, `final-fixer-esc`, `final-fixer-w2`), along with 1–2 canonical sibling/neighbor file paths (including `StartLine–EndLine` hints for any file >300 lines, e.g., `test.tsx (lines 1-40 imports + tail lines 760-807)`, or explicitly state none exists for greenfield areas).

## Swarm Worker Lifecycle & Guardrails

- **Per-task fresh spawns:** Spawn a brand-new cold-start `impl-task-<N>` (**Gemini Helium (High)**, fallback **Gemini Helium**) and brand-new cold-start `rev-task-<N>` (**Gemini 4 Neon (High)**) per task; never reuse task workers across *different* tasks (keep `rev-task-<N>` alive in `waiting` while the task's fix rounds 1–2 may need it; only opt-in `monitor` persists across tasks).
- **`NEEDS_CONTEXT` / `BLOCKED` handling:**
  - **`NEEDS_CONTEXT` / context-only `BLOCKED`:** Supply the missing context and resume the *active* implementer/fixer (`@impl-task-<N>`, `@impl-task-<N>-esc`, active `@impl-task-<N>-r<R>`, `@final-fixer`, `@final-fixer-esc`, or `@final-fixer-w2`) — never downgrade back to Helium.
  - **Reasoning/complexity `BLOCKED` from Helium `impl-task-<N>` (initial pass or fix rounds 1–2):** Kill `impl-task-<N>`, ledger the escalation ruling, and spawn a fresh `impl-task-<N>-esc` (**Gemini 4 Neon (High)**) passing the brief path, `<workspace>/project-conventions.md`, `<refs>/implementer-guardrails.md`, report path, blocker summary, and — if during fix rounds 1–2 — `<workspace>/task-<N>-fix-r<R>.md` by file path.
  - **Reasoning/complexity `BLOCKED` from Helium `final-fixer` (Wave 1):** Kill `final-fixer`, ledger the escalation ruling, and spawn a fresh `final-fixer-esc` (**Gemini 4 Neon (High)**) passing `<workspace>/final-fix-w1.md`, `<workspace>/project-conventions.md`, `<refs>/implementer-guardrails.md`, and the blocker summary.
  - **Non-context `BLOCKED` from an already-escalated Neon High worker (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`, or `final-fixer-w2`):** Follow SDD's report-handling escalation paths (split the task or ledger a plan-defect ruling and re-dispatch on **Gemini 4 Neon (High)**) or stop and escalate to the user if unresolvable; never re-spawn a duplicate `-esc` worker or downgrade to Helium.
- **Fix-loop rounds 1–2 (file-based handoff):** Write open findings to `<workspace>/task-<N>-fix-r<R>.md` and resume the active implementer (`@impl-task-<N>`, or `@impl-task-<N>-esc` if already escalated to Neon High — never downgrade) with a short board `@mention` referencing that file path (never paste full findings onto the public board).
- **Fix-loop rounds 3–5:** Write open findings to `<workspace>/task-<N>-fix-r<R>.md`, kill the stuck implementer (`impl-task-<N>`, `impl-task-<N>-esc`, or prior `impl-task-<N>-r<R-1>`), and spawn a fresh `impl-task-<N>-r<R>` (**Gemini 4 Neon (High)**) passing the brief path, `<workspace>/project-conventions.md`, `<refs>/implementer-guardrails.md`, report path, `<workspace>/task-<N>-fix-r<R>.md`, and SDD's fresh-replacement handoff framing.
- **Re-reviews & final review wave (hard cap: 2 waves, overriding SDD's 1-wave rule):**
  - **Task fix rounds 1–2 scoped re-review (resume `@rev-task-<N>`):** Keep `rev-task-<N>` alive in `waiting` and resume `@rev-task-<N>` via a concise board `@mention` referencing file paths only — the new scoped fix-round review package (`FIX_BASE..HEAD`), updated `<workspace>/task-<N>-report.md`, and `<workspace>/task-<N>-fix-r<R>.md` — and inlining SDD's `re-review-prompt.md` scoped verdict contract directly in the `@mention` (verdict each open finding `ADDRESSED` or `NOT ADDRESSED` with `file:line` evidence, flag new Critical/Important breakage in `FIX_BASE..HEAD` only, list untouched-code issues as non-blocking Out-of-Scope Observations, return the round verdict, and verify modified lines against the new diff and files on disk — never relying on pre-fix file contents from earlier turns). If `@rev-task-<N>` is unavailable or unresponsive, kill it (if listed) and fall back to spawning a fresh cold-start `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**) passing `<workspace>/project-conventions.md`; if Round 1 fell back to `rerev-task-<N>-r1`, Round 2 may resume `@rerev-task-<N>-r1` or kill it before spawning `rerev-task-<N>-r2`.
  - **Task fix rounds 3–5 scoped re-review (fresh replacement):** Kill the prior reviewer (`rev-task-<N>` or any prior `rerev-task-<N>-r<R-1>`) and spawn a fresh cold-start `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**, passing `<workspace>/project-conventions.md`) alongside the escalated fresh `impl-task-<N>-r<R>`.
- **Reviewer hygiene & diff-first discipline (mandatory in every reviewer brief):**
  - **No startup `read_board` & log tail rule:** Tell every reviewer (`rev-task-*`, `rerev-task-*`, `final-reviewer`, `final-rereviewer*`): *"Do NOT call `read_board` on startup (your brief is already in your assignment message). When inspecting any redirected test/build log file, NEVER call `read_file` from line 1 — use `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`."*
  - **Per-task reviewers (`rev-task-<N>`):** Point the reviewer to the verbatim `Global Constraints` section already inside `<workspace>/task-<N>-brief.md` instead of pasting Global Constraints onto the public board.
  - **Final whole-branch review (`final-reviewer`):** Spawn a fresh cold-start `final-reviewer` (**Gemini 4 Neon (High)**, passing `<workspace>/project-conventions.md`, spec, plan, `progress.md`, whole-branch review package, and a 1-line **Verified HEAD Gates** summary citing the exact `HEAD` SHA + commands + exit codes already verified by the last implementer/fixer & task review) and keep it alive in `waiting` if findings trigger Wave 1. Explicitly instruct `final-reviewer`:
    - **Diff-first & targeted risk checks:** Read the review package, spec, plan, conventions, and ledger first; inspect files outside the diff **only** for a concrete named risk using targeted `StartLine`/`EndLine` windows or a single batched PowerShell search (`Get-ChildItem ... | Select-String`) — do not crawl unrelated config/build files or re-read full changed files already shown in the diff unless a hunk is cut off.
    - **No redundant gate re-runs on verified HEAD:** Do **not** re-run tests, typecheck, or lint commands that already passed on the exact same `HEAD` commit; run a command only if `HEAD` changed after verification or to check a specific unverified gap (e.g., cross-file import/leakage search).
  - **Finish gate deduplication:** Before `superpowers:finishing-a-development-branch`, if `HEAD` has not changed since the last verified gate run recorded in the ledger and confirmed by review (zero new commits since), reuse that verified `HEAD` evidence instead of re-running the identical gate command a third time; always run fresh verification if any commit landed afterward or no `HEAD` gate run exists.
  - **Wave 1:** If findings require fixes, write open findings to `<workspace>/final-fix-w1.md`, spawn `final-fixer` (**Gemini Helium (High)**, fallback **Gemini Helium**) with `<workspace>/final-fix-w1.md`, `<workspace>/project-conventions.md`, and `<refs>/implementer-guardrails.md` (escalating to `final-fixer-esc` on Neon High only if `final-fixer` hits reasoning `BLOCKED`). Once Wave 1 fixes complete, resume `@final-reviewer` via a concise board `@mention` referencing file paths only — the Wave 1 scoped review package (`FIX_BASE..HEAD`), `<workspace>/final-fix-w1.md`, and the Wave 1 fix report — and inlining SDD's `re-review-prompt.md` scoped verdict contract directly in the `@mention` (verdict each open finding `ADDRESSED` or `NOT ADDRESSED` with `file:line` evidence, flag new Critical/Important breakage in `FIX_BASE..HEAD` only, list untouched-code issues as non-blocking Out-of-Scope Observations, return the wave verdict, and verify modified lines against the new diff and files on disk — never relying on pre-fix file contents). If `@final-reviewer` is unavailable or unresponsive, kill it (if listed) and fall back to fresh cold-start `final-rereviewer` (**Gemini 4 Neon (High)**, passing `<workspace>/project-conventions.md`).
  - **Wave 2 (final wave):** If Wave 1 re-review still reports unresolved Critical/Important findings, kill Wave 1's fixer (`final-fixer` or `final-fixer-esc`) and kill `final-reviewer` (or fallback `final-rereviewer`), write remaining open findings to `<workspace>/final-fix-w2.md`, spawn fresh `final-fixer-w2` (**Gemini 4 Neon (High)**), and verify with fresh cold-start `final-rereviewer-w2` (**Gemini 4 Neon (High)**, passing `<workspace>/project-conventions.md`).
  - **Cap exit:** If Critical/Important findings still remain after `final-rereviewer-w2`, stop dispatching (no Wave 3), adjudicate/ledger rulings per SDD's breaker, kill all remaining workers, and surface residual load-bearing findings to the user when running `superpowers:finishing-a-development-branch`.
- **Worker cleanup:** After appending `Task <N>: complete (...)` to the SDD ledger, kill **every** worker created for Task `<N>` (`impl-task-<N>`, `impl-task-<N>-esc`, any `impl-task-<N>-r<R>`, `rev-task-<N>`, any `rerev-task-<N>-r<R>`) — keep only opt-in `monitor` (recycling it every 3–4 tasks) alive across tasks. Kill opt-in `monitor` (if spawned) together with `final-reviewer`, `final-fixer`, `final-fixer-esc`, `final-fixer-w2`, `final-rereviewer`, and `final-rereviewer-w2` (whichever were spawned) once final review completes and before `superpowers:finishing-a-development-branch` (no redundant final `swarm status` needed once all `kill` responses confirm `{"status":"killed"}`).
- **No worker-spawned helpers (mandatory in every brief):** Every `swarm` `action: "add"` brief MUST include: *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers or reviewers. Review is dispatched solely by the coordinator."*
- **Public-board brief hygiene:** Never paste full plans, full Global Constraints (already at the top of `task-<N>-brief.md`), full conventions cards, full guardrails, full open findings, or accumulated prior-task history onto the public board — always pass file paths (`brief`, `project-conventions.md`, `implementer-guardrails.md`, `task-<N>-fix-r<R>.md`, `final-fix-w<W>.md`, `report`, `review-package`).
