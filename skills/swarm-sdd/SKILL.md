---
name: swarm-sdd
description: >-
  Manual slash command only (never auto-invoke). Execute an implementation plan
  via the swarm tool following superpowers:subagent-driven-development with
  strictly pinned worker models: Gemini Helium (High) for initial task
  implementers, fix rounds 1–2, and final-fixer (with coordinator-authored
  project conventions and first-pass guardrails), Gemini 4 Neon (High) for a
  neutral rev-base primer (on 2+ task plans) and all reviewers (forking
  rev-base, resuming live reviewers for rounds 1–2 and Wave 1 scoped
  re-reviews, resetting to fresh reviewers on rounds 3–5 and Wave 2) plus
  escalated implementers/fixers (reasoning BLOCKED, task fix rounds 3–5, and
  final-fix wave 2), and Gemini Helium (Low, or Gemini Helium) for an opt-in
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
2. **Resolve this skill's reference paths (absolute):**
   - `<refs>/conventions-template.md` ([references/conventions-template.md](references/conventions-template.md)) — coordinator template for `<workspace>/project-conventions.md` (splitting Per-Task Fast Gates vs Final-Wave Full Gates).
   - `<refs>/implementer-guardrails.md` ([references/implementer-guardrails.md](references/implementer-guardrails.md)) — worker-facing guardrails passed by resolved absolute path so workers in any target repo read it directly without bloating the public board.
3. **Delegate the full workflow to `superpowers:subagent-driven-development` (lazy-load references):**
   - Read `superpowers:subagent-driven-development` (`SKILL.md`) plus **only** the references Setup actually needs (`references/branch-guard.md`, `references/preflight.md`, and `references/resuming.md` only when `<workspace>/progress.md` exists). **Do NOT preload** `references/handling-reports.md`, `references/fix-loop.md`, `references/cannot-verify.md`, `references/batching.md`, or `references/final-review.md` upfront — read each on demand only when that branch actually triggers (keeping coordinator context lean across all tasks).
   - Keep all SDD mechanics intact: isolated worktree verification, SDD workspace & progress ledger, preflight conflict scan, per-task brief and review-package scripts, continuous execution without pausing between tasks, ledgered rulings, final whole-branch review, workspace cleanup, and `superpowers:finishing-a-development-branch`.
   - Batch independent coordinator bookkeeping calls at task boundaries into a single turn (e.g., on clean task review: kill `impl-task-<N>` + `rev-task-<N>`, append ledger completion, update steps, and run `task-brief` for Task `<N+1>` together; on `DONE`: read report + generate `review-package` together).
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
| Neutral reviewer primer (only when plan has `>= 2` tasks) | `rev-base` | **Gemini 4 Neon (High)** |
| Task implementer (initial & fix rounds 1–2 resume) | `impl-task-<N>` | **Gemini Helium (High if available, else Gemini Helium)** |
| Task implementer (immediate `BLOCKED` reasoning escalation) | `impl-task-<N>-esc` | **Gemini 4 Neon (High)** |
| Task implementer (fresh replacement, fix rounds 3–5) | `impl-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final-review fixer (Wave 1 initial pass) | `final-fixer` | **Gemini Helium (High if available, else Gemini Helium)** |
| Final-review fixer (Wave 1 `BLOCKED` escalation) | `final-fixer-esc` | **Gemini 4 Neon (High)** |
| Final-review fixer (Wave 2 escalation, hard cap = 2 waves) | `final-fixer-w2` | **Gemini 4 Neon (High)** |
| Task reviewer (initial & scoped re-review rounds 1–2 resume; forks `rev-base` when active) | `rev-task-<N>` | **Gemini 4 Neon (High)** |
| Task scoped re-reviewer (fresh replacement, fix rounds 3–5 or rounds 1–2 fallback; forks `rev-base` when active) | `rerev-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final whole-branch reviewer (initial & Wave 1 scoped re-review resume; forks `rev-base` when active) | `final-reviewer` | **Gemini 4 Neon (High)** |
| Final-review scoped re-reviewer (Wave 2 fresh, or Wave 1 fallback; forks `rev-base` when active) | `final-rereviewer-w2` (fallback: `final-rereviewer`) | **Gemini 4 Neon (High)** |

- **Non-negotiable rules:**
  - Always pass `model` and `workspace: "inherit"` explicitly on every `swarm` `action: "add"` (never `share`/`branch`, which isolate commits and delete on `kill`).
  - If effort-tier variants are not listed separately by `swarm` `action: "models"`, map **Gemini Helium (Low)** / **Gemini Helium (High)** → **Gemini Helium** and **Gemini 4 Neon (High)** → **Gemini 4 Neon** while still passing `model` explicitly.
  - Never use SDD's complexity-based model tiers. Never downgrade implementers or `final-fixer` below **Gemini Helium (High)** (fallback **Gemini Helium** — never `Medium` or `Low`), and never downgrade `rev-base`, reviewers, or escalated implementers/fixers (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`, `final-fixer-w2`) below **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**).
  - **Strict fork isolation:** Only Neon High reviewers (`rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`, `final-rereviewer-w2`) may `fork: "rev-base"` (same model: **Gemini 4 Neon (High)**). Never `fork: "coordinator"`, never fork across different models, never fork implementers/fixers or `monitor` from `rev-base` (do not create a Helium `impl-base`), and never reuse or fork task workers from another task's worker (`impl-task-<N-1>` / `rev-task-<N-1>`).

## Project Conventions Card & First-Pass Quality Guardrails

- **Project Conventions Card (`<workspace>/project-conventions.md`):**
  - Read `<refs>/conventions-template.md` and create `<workspace>/project-conventions.md` **once** during SDD Setup (reuse if already present when resuming a workspace).
  - Always split **Per-Task Fast Gates** (focused tests + affected-scope lint/typecheck) from **Final-Wave Full Gates** (full test suite + full build) so per-task loops stay fast on large repos while final review enforces full verification.
  - Pass `<workspace>/project-conventions.md` by file path in **every** implementer/fixer dispatch AND **every** non-forked/cold-start reviewer dispatch (forked Neon High reviewers inherit it from `rev-base`) — never paste its body onto the public board.
- **Implementer & Fixer Guardrails (`<refs>/implementer-guardrails.md`):**
  - Pass the resolved absolute path `<refs>/implementer-guardrails.md` ("read this first alongside `<workspace>/project-conventions.md`") in **every** implementer and final-fixer brief (`impl-task-<N>`, `impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer`, `final-fixer-esc`, `final-fixer-w2`), along with 1–2 canonical sibling/neighbor file paths (or explicitly state none exists for greenfield areas).
- **Neutral Reviewer Primer (`rev-base`, only when the plan has `>= 2` tasks):**
  - During SDD Setup right after `<workspace>/project-conventions.md` exists, spawn `rev-base` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, fallback **Gemini 4 Neon**) to preload only the 2 static review files once across tasks: `<workspace>/project-conventions.md` and SDD's `task-reviewer-prompt.md` (resolved absolute path).
  - `rev-base` MUST be strictly **read-only & zero-commentary**: read those 2 files in parallel via `read_file`; do **not** read repo source code, diffs, plans, or task briefs; do **not** summarize or comment; ignore prior board posts; include the no-worker-spawned-helpers rule; post **only** `@coordinator Ready. Loaded <k> shared review files.` and wait. Confirm `rev-base` has posted `Ready` (with `<k> == 2`) and is `waiting` before issuing any `fork: "rev-base"`.
  - Spawn `rev-task-<N>` (and fresh escalation/fallback `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`, `final-rereviewer-w2`) with `fork: "rev-base"` and **Gemini 4 Neon (High)**, telling each forked role explicitly what to reuse without re-reading: `rev-task-<N>` uses both preloaded `<workspace>/project-conventions.md` and `task-reviewer-prompt.md`; `final-reviewer` reads SDD's `code-reviewer.md` + whole-branch review package (`MERGE_BASE..HEAD`) and ignores preloaded `task-reviewer-prompt.md` (reusing only `<workspace>/project-conventions.md`); fresh scoped re-reviewers (`rerev-task-<N>-r<R>`, `final-rereviewer`, `final-rereviewer-w2`) follow SDD's `re-review-prompt.md` + scoped fix review package (`FIX_BASE..HEAD`) and ignore preloaded `task-reviewer-prompt.md` (reusing only `<workspace>/project-conventions.md`).
  - **Invalidation & cold-start fallback:** If `<workspace>/project-conventions.md` is edited mid-run, kill and recreate `rev-base` before the next review dispatch. If `rev-base` fails, reports mismatched `<k>`, deviates from neutrality, or `swarm` rejects `fork`, immediately kill `rev-base` (if alive), note the fallback in the ledger, and spawn reviewers cold-start without `fork`. Keep `rev-base` alive in `waiting` across tasks (costs $0 idle) and kill it during final cleanup.

## Swarm Worker Lifecycle & Guardrails

- **Per-task fresh spawns:** Spawn a brand-new `impl-task-<N>` (**Gemini Helium (High)**, fallback **Gemini Helium**) and brand-new `rev-task-<N>` (**Gemini 4 Neon (High)**, with `fork: "rev-base"` when `rev-base` is active) per task; never reuse task workers across *different* tasks (keep `rev-task-<N>` alive in `waiting` while the task's fix rounds 1–2 may need it; only `rev-base` and opt-in `monitor` persist across tasks).
- **`NEEDS_CONTEXT` / `BLOCKED` handling:**
  - **`NEEDS_CONTEXT` / context-only `BLOCKED`:** Supply the missing context and resume the *active* implementer/fixer (`@impl-task-<N>`, `@impl-task-<N>-esc`, active `@impl-task-<N>-r<R>`, `@final-fixer`, `@final-fixer-esc`, or `@final-fixer-w2`) — never downgrade back to Helium.
  - **Reasoning/complexity `BLOCKED` from Helium `impl-task-<N>` (initial pass or fix rounds 1–2):** Kill `impl-task-<N>`, ledger the escalation ruling, and spawn a fresh `impl-task-<N>-esc` (**Gemini 4 Neon (High)**) passing the brief path, `<workspace>/project-conventions.md`, `<refs>/implementer-guardrails.md`, report path, blocker summary, and — if during fix rounds 1–2 — `<workspace>/task-<N>-fix-r<R>.md` by file path.
  - **Reasoning/complexity `BLOCKED` from Helium `final-fixer` (Wave 1):** Kill `final-fixer`, ledger the escalation ruling, and spawn a fresh `final-fixer-esc` (**Gemini 4 Neon (High)**) passing `<workspace>/final-fix-w1.md`, `<workspace>/project-conventions.md`, `<refs>/implementer-guardrails.md`, and the blocker summary.
  - **Non-context `BLOCKED` from an already-escalated Neon High worker (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`, or `final-fixer-w2`):** Follow SDD's report-handling escalation paths (split the task or ledger a plan-defect ruling and re-dispatch on **Gemini 4 Neon (High)**) or stop and escalate to the user if unresolvable; never re-spawn a duplicate `-esc` worker or downgrade to Helium.
- **Fix-loop rounds 1–2 (file-based handoff):** Write open findings to `<workspace>/task-<N>-fix-r<R>.md` and resume the active implementer (`@impl-task-<N>`, or `@impl-task-<N>-esc` if already escalated to Neon High — never downgrade) with a short board `@mention` referencing that file path (never paste full findings onto the public board).
- **Fix-loop rounds 3–5:** Write open findings to `<workspace>/task-<N>-fix-r<R>.md`, kill the stuck implementer (`impl-task-<N>`, `impl-task-<N>-esc`, or prior `impl-task-<N>-r<R-1>`), and spawn a fresh `impl-task-<N>-r<R>` (**Gemini 4 Neon (High)**) passing the brief path, `<workspace>/project-conventions.md`, `<refs>/implementer-guardrails.md`, report path, `<workspace>/task-<N>-fix-r<R>.md`, and SDD's fresh-replacement handoff framing.
- **Re-reviews & final review wave (hard cap: 2 waves, overriding SDD's 1-wave rule):**
  - **Task fix rounds 1–2 scoped re-review (resume `@rev-task-<N>`):** Keep `rev-task-<N>` alive in `waiting` and resume `@rev-task-<N>` via a concise board `@mention` referencing file paths only — the new scoped fix-round review package (`FIX_BASE..HEAD`), updated `<workspace>/task-<N>-report.md`, and `<workspace>/task-<N>-fix-r<R>.md` — and inlining SDD's `re-review-prompt.md` scoped verdict contract directly in the `@mention` (verdict each open finding `ADDRESSED` or `NOT ADDRESSED` with `file:line` evidence, flag new Critical/Important breakage in `FIX_BASE..HEAD` only, list untouched-code issues as non-blocking Out-of-Scope Observations, return the round verdict, and verify modified lines against the new diff and files on disk — never relying on pre-fix file contents from earlier turns). If `@rev-task-<N>` is unavailable or unresponsive, kill it (if listed) and fall back to spawning a fresh `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**, with `fork: "rev-base"` when active); if Round 1 fell back to `rerev-task-<N>-r1`, Round 2 may resume `@rerev-task-<N>-r1` or kill it before spawning `rerev-task-<N>-r2`.
  - **Task fix rounds 3–5 scoped re-review (fresh replacement):** Kill the prior reviewer (`rev-task-<N>` or any prior `rerev-task-<N>-r<R-1>`) and spawn a fresh `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**, with `fork: "rev-base"` when active) alongside the escalated fresh `impl-task-<N>-r<R>`.
  - **Final whole-branch review:** Spawn `final-reviewer` (**Gemini 4 Neon (High)**, with `fork: "rev-base"` when active; otherwise passing `<workspace>/project-conventions.md`) and keep it alive in `waiting` if findings trigger Wave 1.
  - **Wave 1:** If findings require fixes, write open findings to `<workspace>/final-fix-w1.md`, spawn `final-fixer` (**Gemini Helium (High)**, fallback **Gemini Helium**) with `<workspace>/final-fix-w1.md`, `<workspace>/project-conventions.md`, and `<refs>/implementer-guardrails.md` (escalating to `final-fixer-esc` on Neon High only if `final-fixer` hits reasoning `BLOCKED`). Once Wave 1 fixes complete, resume `@final-reviewer` via a concise board `@mention` referencing file paths only — the Wave 1 scoped review package (`FIX_BASE..HEAD`), `<workspace>/final-fix-w1.md`, and the Wave 1 fix report — and inlining SDD's `re-review-prompt.md` scoped verdict contract directly in the `@mention` (verdict each open finding `ADDRESSED` or `NOT ADDRESSED` with `file:line` evidence, flag new Critical/Important breakage in `FIX_BASE..HEAD` only, list untouched-code issues as non-blocking Out-of-Scope Observations, return the wave verdict, and verify modified lines against the new diff and files on disk — never relying on pre-fix file contents). If `@final-reviewer` is unavailable or unresponsive, kill it (if listed) and fall back to fresh `final-rereviewer` (**Gemini 4 Neon (High)**, with `fork: "rev-base"` when active).
  - **Wave 2 (final wave):** If Wave 1 re-review still reports unresolved Critical/Important findings, kill Wave 1's fixer (`final-fixer` or `final-fixer-esc`) and kill `final-reviewer` (or fallback `final-rereviewer`), write remaining open findings to `<workspace>/final-fix-w2.md`, spawn fresh `final-fixer-w2` (**Gemini 4 Neon (High)**), and verify with fresh `final-rereviewer-w2` (**Gemini 4 Neon (High)**, with `fork: "rev-base"` when active).
  - **Cap exit:** If Critical/Important findings still remain after `final-rereviewer-w2`, stop dispatching (no Wave 3), adjudicate/ledger rulings per SDD's breaker, kill all remaining workers, and surface residual load-bearing findings to the user when running `superpowers:finishing-a-development-branch`.
- **Worker cleanup:** After appending `Task <N>: complete (...)` to the SDD ledger, kill **every** worker created for Task `<N>` (`impl-task-<N>`, `impl-task-<N>-esc`, any `impl-task-<N>-r<R>`, `rev-task-<N>`, any `rerev-task-<N>-r<R>`) — keep `rev-base` (and opt-in `monitor`, recycling it every 3–4 tasks) alive across tasks. Kill `rev-base` and opt-in `monitor` (if spawned) together with `final-reviewer`, `final-fixer`, `final-fixer-esc`, `final-fixer-w2`, `final-rereviewer`, and `final-rereviewer-w2` (whichever were spawned) once final review completes and before `superpowers:finishing-a-development-branch`.
- **No worker-spawned helpers (mandatory in every brief):** Every `swarm` `action: "add"` brief MUST include: *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers or reviewers. Review is dispatched solely by the coordinator."*
- **Public-board brief hygiene:** Never paste full plans, full conventions cards, full guardrails, full open findings, or accumulated prior-task history onto the public board — always pass file paths (`brief`, `project-conventions.md`, `implementer-guardrails.md`, `task-<N>-fix-r<R>.md`, `final-fix-w<W>.md`, `report`, `review-package`).
