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
  stall monitor (disabled by default; coordinator pairs swarm_wait with a
  cancelling schedule safety timer).
disable-model-invocation: true
---

# Swarm Subagent-Driven Development

## User Input

```text
$ARGUMENTS
```

If `$ARGUMENTS` is provided, treat any file path as the target implementation plan and apply additional focus notes without weakening manual-only invocation or strict model pinning.

## Target Plan & SDD Delegation

1. **Resolve target plan & session hygiene:**
   - Use the path from `$ARGUMENTS` if given; otherwise use the active session plan (e.g., `docs/superpowers/plans/`). If unclear, ask before starting.
   - **Session hygiene guard (before Setup or `swarm`):** If invoked inside a session with substantial prior history (brainstorming, planning, or `/dev-kit:review-fix-plan`) and `$ARGUMENTS` omits `--in-place`, pause and warn in 1–2 lines about heavy coordinator context carry-over plus the first-`swarm-add` prefix cache miss, asking whether to proceed in-place or run `/compact` / a fresh session with `/dev-kit:swarm-sdd <plan-path>`. Otherwise proceed immediately.
2. **Resolve bundled helper & reference paths (absolute):**
   - `<scripts>/sdd-ops.mjs` ([scripts/sdd-ops.mjs](scripts/sdd-ops.mjs)) — cross-platform Node helper (`setup`, `workspace`, `task-brief`, `review-package`, `cleanup`). Always prefer `node <scripts>/sdd-ops.mjs ...` over superpowers' bash scripts (avoids Windows Sandbox MSYS2 crashes; fall back to bash only if `node` is unavailable).
   - `<refs>/conventions-template.md` ([references/conventions-template.md](references/conventions-template.md)) — template for `<workspace>/project-conventions.md` (splitting Per-Task Fast Gates vs Final-Wave Full Gates).
   - `<refs>/implementer-guardrails.md` ([references/implementer-guardrails.md](references/implementer-guardrails.md)) — implementer/fixer guardrails & report contract passed by path.
   - `<refs>/reviewer-guardrails.md` ([references/reviewer-guardrails.md](references/reviewer-guardrails.md)) — per-task & final reviewer guardrails, line-numbered diff rules, scoped re-review contract, and file-based verdict templates passed by path.
3. **Delegate workflow to `superpowers:subagent-driven-development` (lean setup & batched transitions):**
   - **One-call Setup init:** Run `node <scripts>/sdd-ops.mjs setup <plan-path>` once to claim `<workspace>`, inspect `BRANCH`/`HEAD`/`DIRTY_COUNT`/`DIRTY_FILES`/`IS_WORKTREE`, detect `CONFIG_FILES`, compute exact `PLAN_LINES`/`PLAN_BYTES`/`PLAN_CHUNKS` (UTF-8 byte-safe), linked spec metadata (`SPEC_PATH`/`SPEC_LINES`/`SPEC_BYTES`/`SPEC_CHUNKS`/`SPEC_SECTIONS`), binary-safe `FILE_LINES` (never use PowerShell `Measure-Object -Line`), resume state (`PROGRESS_EXISTS`, `CONVENTIONS_EXISTS`), `CLOSING_HEADING`, and extract all `task-<N>-brief.md` files with exact lines, bytes, and optional `BRIEF_<N>_CHUNKS`. Never read superpowers' bash scripts or manually write task briefs. To avoid Turn-1 46 KB plan truncation, either read `PLAN_CHUNKS` in parallel on Turn 2 after `setup`, or read only `1..350` on Turn 1 and remaining `PLAN_CHUNKS` on Turn 2.
   - **Keep pre-first-`swarm-add` context lean:** Because the first `swarm add` injects board tools on the next wakeup (rebuilding the coordinator prefix once), read only `superpowers:subagent-driven-development` (`SKILL.md`), `references/branch-guard.md`, `references/preflight.md`, `references/resuming.md` (only if `PROGRESS_EXISTS=true`), `<refs>/conventions-template.md`, the plan (`PLAN_CHUNKS`), and minimal `CONFIG_FILES` needed for `project-conventions.md`. **Do NOT** read `implementer-prompt.md`, `task-reviewer-prompt.md`, `<refs>/implementer-guardrails.md`, `<refs>/reviewer-guardrails.md`, full linked specs upfront (read only targeted `SPEC_SECTIONS` windows if resolving `NEEDS_CONTEXT`/`BLOCKED`/disputes; `final-reviewer` reads full spec), full target files (>300 lines), or unrelated docs. **Do NOT preload** `handling-reports.md`, `batching.md`, or `final-review.md` upfront — read each at most once when triggered, and never re-read `<workspace>/progress.md` in the same session when you authored every line.
   - **Inlined `cannot-verify` & `fix-loop` rules (zero extra reference reads):**
     - *`cannot-verify`:* Resolve any `⚠️ Cannot verify from diff` item yourself using plan/cross-task context; route real gaps to the fix loop.
     - *`fix-loop`:* Do **not** read `references/fix-loop.md` repeatedly — follow the cadence in **Swarm Worker Lifecycle & Guardrails** (rounds 1–2 file-based resume on active implementer + `@rev-task-<N>`; rounds 3–5 kill both and spawn fresh Neon High `impl-task-<N>-r<R>` + `rerev-task-<N>-r<R>`; hard cap 5 rounds before escalating to user).
   - Keep all SDD mechanics intact: isolated worktree verification (reusing `IS_WORKTREE` from `sdd-ops.mjs`), workspace & progress ledger, preflight scan, continuous execution, ledgered rulings, final whole-branch review, `node <scripts>/sdd-ops.mjs cleanup <plan-path>`, and `superpowers:finishing-a-development-branch`.
   - **Coordinator-only subagent tools (e.g., `image-generator`):** Swarm workers lack `invoke_subagent`. During preflight, identify tasks needing coordinator-only tools: invoke all independent subagents in parallel, wait for **all** to finish, and batch post-processing (e.g., `ffmpeg`) in **one** command instead of 1-asset-per-turn loops. If the downstream implementer and reviewer already perform mandatory visual QA on those assets, skip loading generated images into coordinator context (or batch-inspect at `MediaResolution: "low"` in 1 turn only if coordinator sign-off is required) so image tokens never bloat subsequent turns.
   - **Batched bookkeeping & deadlock-safe waiting:**
     - On implementer `DONE`: batch `read_board`, `read_file <workspace>/task-<N>-report.md`, and `node <scripts>/sdd-ops.mjs review-package --allow-empty <plan-path> <task-base> HEAD` **in 1 turn** (`--allow-empty` returns `COMMITS=0` / `DIFF_PATH=NONE` cleanly for artifact-only tasks; when `COMMITS > 0`, it writes a target-line-numbered diff and prints `LINES`, `BYTES`, `DIFF_CHUNKS`, `DIRTY_COUNT`, and `COMMIT_LIST` so unexpected intervening commits are caught without an extra `git log` turn).
     - On clean `rev-task-<N>` approval (`Critical: 0`, `Important: 0`, no unresolved `Cannot verify`): read `<workspace>/task-<N>-review-r<R>.md` only if `Cannot verify` is non-empty or board summary omitted deferred minor details; otherwise batch `kill impl-task-<N>`, `kill rev-task-<N>`, `progress.md` update, `update_steps`, `swarm add impl-task-<N+1>`, `plan.json` (if `swarm_pane` active), `schedule`, and `swarm_wait` **in 1 turn**.
     - On the final task's clean approval: batch `kill` + `progress.md` + `update_steps` + `node <scripts>/sdd-ops.mjs review-package <plan-path> <plan-base> HEAD` + read `references/final-review.md` **in 1 turn** (skip `requesting-code-review/code-reviewer.md`).
     - **Bounded waits (`schedule` + `swarm_wait`) & no polling/deadlocks:** `swarm_wait` has no timeout parameter — pair coordinator `swarm_wait` with a single cancelling safety timer `schedule(DurationSeconds: 360, TimerCondition: "any", Prompt: "6-minute safety wakeup: check swarm status and board for <worker>.")` (`480` for long builds/renders; check `swarm status` + `read_board` only if it fires). Note that **`Stop hook` wakeups do NOT cancel an active `schedule(TimerCondition: "any")` timer**, so after a `Stop hook` wakeup re-park via `swarm_wait` **without** re-calling `schedule` (only re-arm `schedule` after a `[Message]` arrival or timer fire cancels the prior timer). **Never batch `read_board` + `swarm_wait` in the same turn** when waiting for replies (read first, then park on the next turn only if still waiting). Avoid mid-loop user prose turns (1 short line max on the first `swarm add` turn before board tools activate), **never** poll background `run_command` tasks via `manage_task` or `swarm_wait`, and skip final `swarm status` once all `kill` responses confirm `{"status":"killed"}`.
   - Apply the overrides below wherever SDD mentions setup, subagent dispatch, `BLOCKED` escalation, fix-loop rounds 3–5 escalation, 2-wave final review, or model selection.

## Swarm Activation & Strict Model Pinning

- **Mandatory Swarm tool:** Call `swarm` (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for implementers, fixers, reviewers, or the stall monitor.
- **Startup:**
  1. Set a short title (`swarm` `action: "title"`), load/update `swarm_pane` if available, and call `swarm` `action: "models"` (`all: true` if needed) once before the first `add` to verify accepted names for **Gemini Helium (High)** (fallback **Gemini Helium**), **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**), and (when opt-in monitor is requested) **Gemini Helium (Low)** (fallback **Gemini Helium**).
  2. **Opt-in stall monitor (disabled by default):** Do **not** spawn `monitor` unless requested in `$ARGUMENTS` (e.g., `--monitor`) and `swarm_monitor` is available; its brief must follow `swarm_monitor`, **never alert a `working` worker** (nudge only `waiting`/`stopped` workers with unanswered `@mentions`/unread posts; no implementation/review work; no helpers), and recycle (`kill` + respawn) `monitor` every 3–4 tasks.

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Stall monitor (opt-in via `$ARGUMENTS`) | `monitor` | **Gemini Helium (Low if available, else Gemini Helium)** |
| Task implementer (initial & fix rounds 1–2 resume) | `impl-task-<N>` | **Gemini Helium (High if available, else Gemini Helium)** |
| Task implementer (`BLOCKED` reasoning escalation) | `impl-task-<N>-esc` | **Gemini 4 Neon (High)** |
| Task implementer (fresh replacement, fix rounds 3–5) | `impl-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final-review fixer (Wave 1 initial pass) | `final-fixer` | **Gemini Helium (High if available, else Gemini Helium)** |
| Final-review fixer (Wave 1 `BLOCKED` escalation) | `final-fixer-esc` | **Gemini 4 Neon (High)** |
| Final-review fixer (Wave 2 escalation, hard cap = 2 waves) | `final-fixer-w2` | **Gemini 4 Neon (High)** |
| Task reviewer (fresh initial & rounds 1–2 resume) | `rev-task-<N>` | **Gemini 4 Neon (High)** |
| Task scoped re-reviewer (fresh rounds 3–5 or fallback) | `rerev-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final whole-branch reviewer (fresh initial & Wave 1 resume) | `final-reviewer` | **Gemini 4 Neon (High)** |
| Final-review scoped re-reviewer (fresh Wave 2 / fallback) | `final-rereviewer-w2` (fallback: `final-rereviewer`) | **Gemini 4 Neon (High)** |

- **Non-negotiable rules:**
  - Always pass `model` and `workspace: "inherit"` explicitly on every `swarm` `action: "add"` (never `share`/`branch`). If effort-tier variants are omitted by `swarm models`, map **Gemini Helium (Low)**/**Gemini Helium (High)** → **Gemini Helium** and **Gemini 4 Neon (High)** → **Gemini 4 Neon**.
  - Never use SDD complexity tiers. Never downgrade implementers/`final-fixer` below **Gemini Helium (High)** (fallback **Gemini Helium**, never `Medium`/`Low`) or reviewers/escalated workers below **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**).
  - **Strict isolation & no cross-conversation `fork`:** Never `fork` workers across conversations (breaks cross-conversation KV cache; no `rev-base`/`impl-base` primers). Never reuse workers across *different* tasks; same-conversation resume is strictly within one task's fix rounds 1–2 (`@impl-task-<N>`, `@rev-task-<N>`) and Wave 1 final re-review (`@final-reviewer`).

## Project Conventions Card & First-Pass Quality Guardrails

- **Project Conventions Card (`<workspace>/project-conventions.md`):** Create once during Setup from `<refs>/conventions-template.md` (reuse on resume), omitting global `<user_rules>`, noting available CLI/runtime tools, and splitting **Per-Task Fast Gates** from **Final-Wave Full Gates**. Pass by file path in every worker dispatch.
- **Implementer & Fixer Briefs (`<refs>/implementer-guardrails.md`):** Pass `<refs>/implementer-guardrails.md`, `<workspace>/project-conventions.md`, task brief size (`<lines> lines, <KB> KB` + `BRIEF_<N>_CHUNKS` if multi-chunk), 1–2 canonical neighbor paths with `FILE_LINES` (`StartLine–EndLine` hints for `>300`-line files, or state none exists), and — when the brief cites Design Spec sections — **only** the matching `SPEC_SECTIONS` `StartLine–EndLine` windows (never assign a full 30+ KB spec to a per-task worker). Never re-type static guardrails or report contracts on the board.
- **Reviewer Briefs (`<refs>/reviewer-guardrails.md`):** Pass `<refs>/reviewer-guardrails.md`, `<workspace>/project-conventions.md`, output review report path (`<workspace>/task-<N>-review-r0.md`..`r5.md` or `<workspace>/final-review-w0.md`..`w2.md`), 1-line **Verified HEAD Gates** summary (`HEAD` SHA + commands + exit codes), and exact `LINES`/`BYTES`/`DIFF_CHUNKS` alongside `DIFF_PATH` (for per-task reviewers, pass only relevant `SPEC_SECTIONS` windows; for `final-reviewer*`, pass full spec via `SPEC_CHUNKS`, plan via `PLAN_CHUNKS`, and `progress.md`). Reviewers write their complete verdict to the review report file and post **only a concise `<= 15`-line summary** on the public board.

## Swarm Worker Lifecycle & Guardrails

- **Per-task fresh spawns:** Spawn fresh `impl-task-<N>` (**Gemini Helium (High)**) and fresh `rev-task-<N>` (**Gemini 4 Neon (High)**) per task (keep `rev-task-<N>` alive in `waiting` until the task completes).
- **`NEEDS_CONTEXT` / `BLOCKED` handling:**
  - *Context-only:* Supply missing context and resume the *active* worker — never downgrade back to Helium.
  - *Reasoning `BLOCKED` from Helium (`impl-task-<N>` or Wave 1 `final-fixer`):* Kill it, ledger the escalation ruling, and spawn fresh `impl-task-<N>-esc` or `final-fixer-esc` (**Gemini 4 Neon (High)**) with brief/findings path, `<workspace>/project-conventions.md`, `<refs>/implementer-guardrails.md`, report path, and blocker summary.
  - *Non-context `BLOCKED` from an already-escalated Neon High worker:* Follow SDD's escalation paths (split task or ledger plan-defect ruling and re-dispatch on **Gemini 4 Neon (High)**) or escalate to the user; never spawn a duplicate `-esc` or downgrade to Helium.
- **Task fix loop (hard cap = 5 rounds):**
  - *Rounds 1–2 (diff-first resume):* Write open findings to `<workspace>/task-<N>-fix-r<R>.md` and resume the active implementer (`@impl-task-<N>` or `@impl-task-<N>-esc`) via concise `@mention` referencing that file path. After fixes, resume `@rev-task-<N>` via concise `@mention` referencing `<refs>/reviewer-guardrails.md` §3, `FIX_BASE..HEAD` (`LINES`/`BYTES`/`DIFF_CHUNKS`), updated `task-<N>-report.md`, `task-<N>-fix-r<R>.md`, and output `task-<N>-review-r<R>.md` (fallback if unavailable: kill and spawn fresh `rerev-task-<N>-r<R>` on **Gemini 4 Neon (High)**).
  - *Rounds 3–5 (fresh Neon High replacement):* Kill stuck implementer and prior reviewer; spawn fresh `impl-task-<N>-r<R>` (**Gemini 4 Neon (High)**) with SDD replacement framing + `task-<N>-fix-r<R>.md`, and verify with fresh `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**) writing `task-<N>-review-r<R>.md`.
- **Final whole-branch review (hard cap = 2 waves, overriding SDD's 1-wave rule):**
  - *Wave 1 (`final-reviewer` kept in `waiting`):* Write open findings to `<workspace>/final-fix-w1.md`, spawn `final-fixer` (**Gemini Helium (High)**, escalating to `final-fixer-esc` on Neon High only on reasoning `BLOCKED`). After Wave 1 fixes, resume `@final-reviewer` via concise `@mention` with Wave 1 `FIX_BASE..HEAD` (`LINES`/`BYTES`/`DIFF_CHUNKS`), `final-fix-w1.md`, Wave 1 fix report, and output `final-review-w1.md` referencing `<refs>/reviewer-guardrails.md` §3 (fallback: kill and spawn fresh `final-rereviewer` on **Gemini 4 Neon (High)**).
  - *Wave 2 (final wave):* If Critical/Important remain, kill Wave 1 fixer and `final-reviewer`/`final-rereviewer`, write `<workspace>/final-fix-w2.md`, spawn fresh `final-fixer-w2` (**Gemini 4 Neon (High)**), and verify with fresh `final-rereviewer-w2` (**Gemini 4 Neon (High)**) writing `final-review-w2.md`.
  - *Cap exit:* If Critical/Important remain after Wave 2, stop, ledger rulings per SDD's breaker, kill all workers, and surface residual findings in `superpowers:finishing-a-development-branch`.
- **Finish gate deduplication:** Before `superpowers:finishing-a-development-branch`, if `HEAD` matches the last ledgered verified gate run — or `git diff <verified-HEAD>..HEAD -- ':!docs/**' ':!*.md'` is empty — reuse that verified gate evidence; always re-run if any non-doc code/test/config file changed or no `HEAD` run exists.
- **Worker cleanup:** After appending `Task <N>: complete (...)` to the ledger, kill **every** worker spawned for Task `<N>` (keep only opt-in `monitor`, recycling every 3–4 tasks). Kill opt-in `monitor` and all final-review/fixer workers once final review completes and before `superpowers:finishing-a-development-branch`.
- **Turn-1 mandatory brief rules (in EVERY `swarm` `action: "add"` brief — implementers, fixers, AND reviewers):** Include these 2 lines verbatim before the worker reads any guardrail file:
  1. *"Do NOT call `read_board` on startup (your full assignment is here)."*
  2. *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers or reviewers. Review is dispatched solely by the coordinator."*
- **Public-board hygiene:** Never paste full plans, Global Constraints, conventions cards, guardrails, report contracts, verdict templates, full reviewer reports, open findings, or prior-task history onto the public board — always pass file paths (`brief`, `project-conventions.md`, `implementer-guardrails.md`, `reviewer-guardrails.md`, `task-<N>-review-r<R>.md`, `final-review-w<W>.md`, `task-<N>-fix-r<R>.md`, `final-fix-w<W>.md`, `report`, `review-package`).
