---
name: review-fix-plan
description: >-
  Manual slash command only (never auto-invoke). Iterative plan review,
  independent triage Evidence Gate, and auto-fix loop via swarm (4-lens fresh
  parallel review on Iteration 1; selectively resuming live failed or
  fixer-impacted lenses on Iteration 2 with the read-only plan diff for
  same-conversation KV cache reuse, resetting to fresh cold-start reviewers on
  Iteration 3+ or after Neon High escalation) until zero post-triage
  Critical/Important issues remain. Pins Gemini 4 Neon (High) for reviewers and
  escalated fixers, Gemini Helium (High) for triage and plan fixers, and Gemini
  Helium (Low, else Gemini Helium) for an opt-in stall monitor (disabled by
  default; coordinator pairs swarm_wait with a cancelling schedule safety
  timer).
disable-model-invocation: true
---

# Iterative Plan Review & Auto-Fix Loop (Swarm)

## User Input

```text
$ARGUMENTS
```

Use any file path in `$ARGUMENTS` as the target document and apply any focus instructions or max-iteration override (never weakening manual-only invocation, strict model pinning, the Evidence Gate, or fresh-eyes isolation).

## Target Resolution

1. Identify the target plan (and linked spec, if any): use `$ARGUMENTS`, else the active session plan (e.g., `docs/superpowers/plans/`). If unclear, ask before starting.
2. **Session hygiene guard (before Setup or any `swarm` call):** If invoked inside an existing conversation with substantial prior history (e.g., brainstorming, planning, or prior review/swarm turns) and `$ARGUMENTS` omits `--in-place`, pause before calling `swarm`: warn in 1–2 lines about coordinator context carry-over and the prefix cache miss on the first `swarm add`, and ask whether to proceed in-place or run `/compact` / a fresh session with `/dev-kit:review-fix-plan <target-plan-path>`. Otherwise proceed immediately.
3. Note active **repo-local** rules/skills on disk (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `.github/*instructions*.md`, `.agents/rules/*.md`, `.github/instructions/*.md`, plus top-level `<skill-dir>/SKILL.md` entrypoints at depth 2 under `.agents/skills/` and `.github/skills/` — never recursively dump deep reference subtrees) by path, **excluding** globally injected plugin rules (e.g., `dev-kit/rules/AGENTS.md`) already present in `<user_rules>`.
4. Resolve **absolute paths** to this skill's reference files so workers read them directly without board pastes:
   - `<refs>/reviewer-rubric.md` ([references/reviewer-rubric.md](references/reviewer-rubric.md))
   - `<refs>/triage-protocol.md` ([references/triage-protocol.md](references/triage-protocol.md))
   - `<refs>/fixer-protocol.md` ([references/fixer-protocol.md](references/fixer-protocol.md))
5. **Lean batched Setup (before the first `swarm add`):** Because the first `swarm add` injects board tools on the next wakeup (rebuilding the prompt prefix once), keep Setup minimal. In one turn, run a single command that creates `<appDataDir>/brain/<conversation-id>/scratch/review-fix-plan/`, snapshots `<target-plan>` to `<scratch>/iter-1-plan-before.md`, lists existing **repo-local** rule paths and top-level skill `SKILL.md` entrypoints (guarding optional directories like `.github` with `if (Test-Path ...)` so missing paths never return exit code `1`), prints **exact line counts AND byte sizes** (`PlanLines`, `PlanBytes`, plus auto-detecting any linked spec path in the plan's first ~35 lines to print `SpecLines` and `SpecBytes` in the same command — use `(Get-Content <f>).Count` and `(Get-Item <f>).Length`, never `Measure-Object -Line`), generates a strictly neutral, fact-only `<scratch>/repo-index.txt` (extracting repo-relative file paths mentioned in `<target-plan>` and writing only `Exists | Lines | Path` plus `^export ` / `^(?:async )?def ` / `^class ` symbol lines for existing target code files, capped at `<= 150` lines, printing only `RepoIndexLines=<N> RepoIndexBytes=<B>` to stdout — never its body), and captures the Iteration 1 baseline (`git status --porcelain`, `git rev-parse HEAD`, target plan SHA-256); read only plan lines ~1–35 in parallel if needed to confirm metadata/focus. **Do NOT** preload full plan/spec bodies, `<scratch>/repo-index.txt`, repo rule files, or `<refs>/*.md` into the coordinator.

## Swarm Activation & Strict Model Pinning

- **Mandatory `swarm` tool:** Call `swarm` (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for any role.
- **Startup:**
  1. Set a title via `swarm` `action: "title"` (e.g., `Plan review: <plan-basename>`), load/update `swarm_pane` if available, and call `swarm` `action: "models"` (`all: true` if needed) once before the first `add` to confirm accepted names for **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**), **Gemini Helium (High)**, and (when opt-in monitor is requested) **Gemini Helium (Low)** (fallback **Gemini Helium**).
  2. **Opt-in stall monitor (disabled by default):** Do **not** spawn `monitor` by default — pair coordinator `swarm_wait` with a cancelling 6–8 min `schedule(TimerCondition: "any")` timer and check `swarm status` + `read_board` only if it fires. Spawn `monitor` (`workspace: "inherit"`, **Gemini Helium (Low)** else **Gemini Helium**) **only** when requested in `$ARGUMENTS` (e.g., `--monitor`) and `swarm_monitor` is available; its brief must follow `swarm_monitor`, **never alert a `working` worker** (nudge only `waiting`/`stopped` workers with unanswered `@mentions`/unread posts; no review/triage/fix work; no helpers), and coordinator recycles (`kill` + respawn) `monitor` every 3 iterations.

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Stall monitor (opt-in via `$ARGUMENTS`) | `monitor` | **Gemini Helium (Low)** (fallback **Gemini Helium**) |
| Active lens reviewers (Iter 1 fresh; Iter 2 resumes live failed/woken lenses diff-first; Iter 3+ or post-esc fresh) | `rev-i1-lens-a..d` (fresh resets: `rev-i<N>-lens-<x>`) | **Gemini 4 Neon (High)** |
| Triage & Evidence Gate adjudicator | `triage-i<N>` | **Gemini Helium (High)** (fallback **Gemini Helium**) |
| Iteration plan fixer (initial pass) | `fixer-i<N>` | **Gemini Helium (High)** (fallback **Gemini Helium**) |
| Escalated fixer (rejected `Critical`/`Important` FP, or persistence after 1 Helium attempt) | `fixer-i<N>-esc` | **Gemini 4 Neon (High)** |

- **Non-negotiable rules:**
  - Always pass `model` and `workspace: "inherit"` explicitly on every `swarm` `action: "add"` (never `share`/`branch`, which isolate edits and delete on `kill`). Map effort-tier variants only if omitted by `swarm models`: **Gemini 4 Neon (High)** → **Gemini 4 Neon**; **Gemini Helium (Low)**/**Gemini Helium (High)** → **Gemini Helium**.
  - Never downgrade reviewers/`fixer-i<N>-esc` below **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**), or `triage-i<N>`/`fixer-i<N>` below **Gemini Helium (High)** (fallback **Gemini Helium** — never `Medium`/`Low` for non-monitors).
  - **Isolation & resume discipline:** Never `fork` across conversations (per-conversation system prompts break cross-conversation KV cache reuse). Same-conversation resume is allowed **only** for live `waiting` Iter 1 lenses (`@rev-i1-lens-<x>`) on Iter 2 with `<scratch>/iter-1-plan.diff` and updated plan path (never prior findings/triage/fix recaps) when `!last_iter_escalated`, `HEAD` matches Iter 1, and `iter-1-plan.diff <= 400 lines`. Reset fresh on `N >= 3`, after `fixer-i<N-1>-esc`, if `HEAD` changed, if `iter-1-plan.diff > 400 lines`, or if unavailable/unresponsive. Never reuse `triage-i<N>`, `fixer-i<N>`, or `fixer-i<N>-esc`.
  - **Turn-1 mandatory brief rules (in EVERY `swarm` `action: "add"` brief — reviewers, triage, AND fixers):** Include these 2 lines directly in every brief (before the worker reads any protocol/rubric file on Turn 1):
    1. *"Do NOT call `read_board` on startup (your full assignment is here)."*
    2. *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers, reviewers, triage workers, or fixers. All workers are dispatched solely by the coordinator."*
  - **Board & coordinator hygiene:** Never paste rubrics, protocols, report templates, findings, diffs, or recaps onto the board — pass absolute paths with `(<N> lines, <KB> KB)` for plan/spec/diff files (workers batch parallel `read_file` chunks on Turn 1 if `> 800 lines` or `> 44 KB`). Workers batch `write_file(<scratch-report>)` + 1-line `post_message` + `swarm_wait` in the same final turn. Batch independent turn-boundary calls (`kill`, baseline check, report reads), but **never batch `read_board` + `swarm_wait` in the same turn** when waiting for multiple workers (mid-turn posts advance the read cursor and deadlock `swarm_wait`): on partial wakeups (`H - dispatch_seq < K`), **always park directly** via `swarm_wait(since: H, mentions_only: true)` without calling `read_board` until `H >= dispatch_seq + K`, a safety-timer fire, or a `Stop hook` wakeup. Pair coordinator `swarm_wait` with a cancelling `schedule(DurationSeconds: 360, TimerCondition: "any", Prompt: "6-minute safety wakeup: check swarm status and board.")` timer; **`Stop hook` wakeups do NOT cancel an active `schedule(TimerCondition: "any")` timer** — after a `Stop hook` wakeup, re-park via `swarm_wait` without re-calling `schedule` (re-arm only after a `[Message]` arrival or timer fire). Park directly via `swarm_wait` without mid-loop user text turns (1 short line max on the first `swarm add` turn before board tools activate); never poll background `run_command` tasks; skip final `swarm status` once all `kill` calls return `{"status":"killed"}`.

## Loop Rules (Strict)

Repeat up to **10 iterations** (unless overridden in `$ARGUMENTS`). Initialize before Iteration 1: `active_lenses = [A, B, C, D]`, `retired_lenses = []`, `neon_attempted_issues = []`, `live_lenses = {}`, `last_iter_escalated = false`.

### Step 1: Independent Active-Lens Review (Gemini 4 Neon (High))

1. **Baseline snapshot:** Reuse the `git status --porcelain`, `git rev-parse HEAD`, target plan SHA-256, and `iter-1-plan-before.md` captured in Target Resolution #5 (on Iter 2+, captured in Step 3's post-fix command) to catch unintended repo mutations by read-only workers and confirm `HEAD` is unchanged on Iter 2.
2. **Dispatch active lens reviewers simultaneously:**
   - **Iteration 1 (4 fresh cold-start lenses):** Spawn `rev-i1-lens-a`..`d` simultaneously (`workspace: "inherit"`, **Gemini 4 Neon (High)**, cold-start, no `fork`, no prior findings/recap) writing to `<scratch>/iter-1-lens-a.md`..`d.md`.
   - **Per-lens rule scoping:** Pass target plan + linked spec (if any) + `<scratch>/repo-index.txt` (when non-empty) with exact line counts and byte sizes (`<N> lines, <KB> KB`) + `<refs>/reviewer-rubric.md` ("read this first") + `$ARGUMENTS` focus + assigned lens/scratch path + read-only/ignore-board + the 2 Turn-1 mandatory brief rules to all active lenses (do not re-type static rubric rules in briefs). Pass **only plan-relevant repo-local** rule/skill `SKILL.md` paths from Target Resolution #3 (never global `<user_rules>` or unrelated skill reference trees) to **Lens C**; concise commit/tooling instructions (if present) to **Lens A** & **Lens D**; **Lens B** receives only plan, spec, `repo-index.txt`, and rubric.
   - **Iteration 2 (diff-first resume when eligible):** Kill any live `rev-i1-lens-*` in `retired_lenses`. If `!last_iter_escalated`, `HEAD` matches Iter 1, `iter-1-plan.diff <= 400 lines`, and live `waiting` `rev-i1-lens-<x>` is responsive, resume `@rev-i1-lens-<x>` via concise `@mention` (resumed lenses batch `read_board(since: H - 1)` + `read_file(<scratch>/iter-1-plan.diff)` on wakeup per `reviewer-rubric.md`) passing **only**:
     1. `<scratch>/iter-1-plan.diff` (`<N> lines, <KB> KB`; **read first**, chunked if `> 800 lines` / `> 44 KB`; cite `plan:line` directly from `<line>|+` / `<line>| ` annotations without lookup turns) + updated plan path (`<N> lines, <KB> KB`; targeted `StartLine`/`EndLine` windows only if a hunk lacks context — never full `1-EOF` or prior findings/triage/fix reports).
     2. Confirmation `HEAD` is unchanged ("verify every modified/impacted section in `iter-1-plan.diff` and check for regressions in your lens scope; do not re-read unchanged repo source files or re-run baseline commands already verified on this `HEAD`").
     3. Output `<scratch>/iter-2-lens-<x>.md`, read-only/ignore-board/no-helpers rules, and 1-line completion notice (`post_message` + `swarm_wait` in same turn).
   - **Fresh-eyes reset / fallback:** On `N >= 3`, `last_iter_escalated`, `HEAD` changed, `iter-1-plan.diff > 400 lines`, or unavailable/unresponsive worker, kill stale `rev-*-lens-<x>` and spawn fresh `rev-i<N>-lens-<x>` (**Gemini 4 Neon (High)**, never spawning `retired_lenses`) with `<scratch>/iter-<N-1>-plan.diff` plus the standard cold-start brief.
3. **Lifecycle & baseline check:** Verify `git status --porcelain` and target plan hash still match baseline (revert unintended mutations and note violation). Keep `rev-i1-lens-a..d` in `waiting` ($0 idle) after Iter 1 until Step 2/3 decides Iter 2 needs (or kill immediately on fast-path `0/0`). On `N >= 2`, kill all active reviewers immediately after Step 1.

### Step 1.5: Independent Triage & Evidence Gate (Gemini Helium (High))

1. **Fast-path skip (with disk fallback):**
   - Inspect 1-line notices for `active_lenses` of Iteration `N` (retired lenses have no `iter-<N>-lens-<x>.md`).
   - If all active notices report `Critical: 0` AND `Important: 0`, verify on disk that every active lens scratch file exists and truly contains zero `Critical`/`Important` findings:
     - When all active notices **also** report `Medium: 0` AND `Minor: 0`, verify file existence and canonical zero-finding lines (`- **Severity Summary:** Critical: 0, Important: 0, Medium: 0, Minor: 0` + `None.` under `## Findings`) inside the same `git status` baseline check command (no need to `read_file` all 4 reports when there are no `Accepted Remaining Notes` to extract).
     - When any active notice reports `Medium > 0` or `Minor > 0`, batch `read_file` on those reports in that same turn alongside `git status` (or print only `Severity Summary` + `## Medium`/`## Minor`/`## Findings`, skipping `Resolution Verification`, so stdout never truncates) to verify `0/0` and capture `Accepted Remaining Notes` in 1 turn.
   - If verified: skip `triage-i<N>`, log `triage skipped (fast-path 0/0)`, kill any live `rev-*-lens-*` workers, and proceed to **Step 2**.
   - If any notice is malformed, any active file is missing, or any file actually contains `Critical`/`Important`, fall back to spawning `triage-i<N>`.
2. **Spawn `triage-i<N>`:**
   - Whenever the fast path does not apply (even when only 1 active lens ran), do **not** read raw active lens files in the coordinator; use only their 1-line notices for the raw breakdown (noting retired lenses).
   - Spawn fresh `triage-i<N>` (`workspace: "inherit"`, **Gemini Helium (High)**, fallback **Gemini Helium**) with **only**: (1) target plan + linked spec (if any), (2) `$ARGUMENTS` focus constraints, (3) active lens scratch paths for Iteration `N` (1–4 files) + output `<scratch>/iter-<N>-merged-findings.md`, (4) resolved absolute paths `<refs>/reviewer-rubric.md` and `<refs>/triage-protocol.md` ("read both first"), and (5) read-only/ignore-board rules and the no-worker-spawned-helpers rule.
3. **Kill, verify clean tree & spot-check merged output:**
   - Kill `triage-i<N>` immediately upon completion and verify `git status --porcelain` + target plan hash still match the pre-Step-1 baseline.
   - Read `<scratch>/iter-<N>-merged-findings.md` (still skipping raw lens files). Whenever `triage-i<N>` dropped or demoted a `Critical`/`Important` finding (especially if doing so retires a lens or yields post-triage `0/0`), spot-check its cited disk evidence/rationale against disk; if unsubstantiated, restore that finding to its original severity in `Verified Findings` (updating `<scratch>/iter-<N>-merged-findings.md` and counts before Step 2).

### Step 2: Evaluate Stop Condition & Escalation Routing

Update lens state from `<scratch>/iter-<N>-merged-findings.md` (or disk-verified fast-path `0/0`):

- For each `L` in Iteration `N`'s `active_lenses`: if `L` has **0 post-triage `Critical` and 0 post-triage `Important`** findings in `Verified Findings` (including dropped FP, demoted-to-`Medium`, or fast-path `0/0`), move `L` to `retired_lenses` (`Medium`/`Minor` alone do not keep a lens active). Otherwise add `L` to `failed_active_lenses` (for multi-lens findings, keep **all** cited active lenses).
- **Missing-source fallback:** If any verified `Critical`/`Important` finding omits a valid `Lens A`–`Lens D` tag, keep **all** Iteration `N` `active_lenses` in `failed_active_lenses` (never let active set become empty while `Critical + Important > 0`).

Evaluate strictly on **post-triage** `Critical`/`Important` counts:

- **If `Critical == 0` AND `Important == 0`:** STOP immediately (`PASSED`) without spawning a fixer (log `fixer skipped (post-triage 0/0)` if triage ran). Remaining `Medium`/`Minor` notes are acceptable; proceed to **Swarm Shutdown & Final Output**.
- **If `Critical > 0` OR `Important > 0`:**
  - When `N == 1`, set `escalate_direct = false` and proceed to **Step 3**.
  - When `N >= 2`, compare `<scratch>/iter-<N>-merged-findings.md` against all prior `<scratch>/iter-<1..N-1>-merged-findings.md` reports *before* spawning a fixer:
    - **Immediate `STOPPED` (true oscillation or post-Neon persistence):** Halt and escalate to the user if the same section is pulled in conflicting directions across iterations (including after a retired lens wakes up, even by different lenses), **or** if any repeating issue was already attempted by a prior Neon High `fixer-i<K>-esc` (`neon_attempted_issues`).
    - **Direct Neon High escalation (single-attempt Helium persistence):** If a non-conflicting issue simply persists after a single **Gemini Helium (High)** `fixer-i<N-1>` attempt and is *not* in `neon_attempted_issues`, record it in `neon_attempted_issues`, set `escalate_direct = true`, and go to **Step 3** (dispatching `fixer-i<N>-esc` directly once instead of re-running Helium).
    - Otherwise set `escalate_direct = false` and go to **Step 3**.

### Step 3: Auto-Fix ALL Verified Findings

1. **Reuse pre-fix snapshot & dispatch fixer:**
   - Reuse `<scratch>/iter-<N>-plan-before.md` from Setup (`N == 1`) or the prior post-fix command (`N >= 2`), copying only if missing (no standalone `Copy-Item` turn; works even for untracked/gitignored plans).
   - **Normal (`!escalate_direct`):** Spawn fresh `fixer-i<N>` (**Gemini Helium (High)**) with target plan (+ linked spec), `$ARGUMENTS` focus, `<scratch>/iter-<N>-merged-findings.md`, output `<scratch>/iter-<N>-fix-report.md`, `<refs>/fixer-protocol.md` ("read this first"), and no-helpers rule.
   - **Direct Neon High (`escalate_direct`):** Skip Helium and spawn fresh `fixer-i<N>-esc` (**Gemini 4 Neon (High)**) with the same inputs plus `<scratch>/iter-<N-1>-fix-report.md`, writing to `<scratch>/iter-<N>-fix-esc-report.md`.
2. **Generate diff (inline when compact), verify FP claims & route next round:**
   - In **one** turn with `read_board`, killing the fixer (or ready to kill), and reading the fix report, run one command that: (a) writes a compact line-numbered `<scratch>/iter-<N>-plan.diff` via `git -c core.autocrlf=false diff --no-index -U1 -- <scratch>/iter-<N>-plan-before.md <target-plan>` (exit `1` = diff exists), prefixing hunk lines with updated-plan line numbers (`<line>|+...`, `<line>| ...`, `-|-...` from each `@@ ... +<start>` header), (b) checks `git status --porcelain` + updated plan SHA-256 + exact line counts **and byte sizes** of `<target-plan>` and `<scratch>/iter-<N>-plan.diff` (`(Get-Content <f>).Count` and `(Get-Item <f>).Length`, never `Measure-Object -Line`), (c) snapshots the updated plan to `<scratch>/iter-<N+1>-plan-before.md`, (d) prints `<scratch>/iter-<N>-plan.diff` only if `diffLines <= 180` **and** `diffBytes <= 12000` (else prints `git -c core.autocrlf=false diff --no-index --stat` + exact line/byte counts), and (e) ends with `exit 0` so `git diff --no-index`'s normal exit code `1` never surfaces as a false failure.
   - Sanity-check edits (standalone completeness, skipped-FP claims, `Touched Lens Scopes`) from the fix report + diff (skip `read_file` on a non-inlined diff when `Skipped false positives == 0` AND `retired_lenses` is empty, since all lenses already re-audit 100% of it on Neon High); read updated plan windows only if `Skipped false positives > 0` or a hunk needs context.
   - **Verify every fixer-skipped `Critical`/`Important` FP claim (regardless of `Fixed` count):** Verify cited disk evidence immediately. If rejected on `fixer-i<N>`, kill `fixer-i<N>`, record issue(s) in `neon_attempted_issues`, escalate to fresh `fixer-i<N>-esc` (**Gemini 4 Neon (High)**) with the current plan, merged findings, `iter-<N>-fix-report.md`, rejected-FP details, and `<refs>/fixer-protocol.md` → `<scratch>/iter-<N>-fix-esc-report.md`, then regenerate `iter-<N>-plan.diff` (still vs `iter-<N>-plan-before.md`) and re-evaluate (if `-esc` still rejects without valid evidence, keep in `failed_active_lenses`; never spawn a duplicate `-esc`). If confirmed, move to `Dropped False Positives` and recompute `failed_active_lenses` (retiring lenses with `0` remaining `Critical + Important`).
   - Set `last_iter_escalated = true` if `fixer-i<N>-esc` ran, else `false`. Take the **union** of `TOUCHED` lenses if both `fixer-i<N>` and `fixer-i<N>-esc` ran.
   - **Early `PASSED` exit:** If `failed_active_lenses` is empty AND all 4 lens scopes are `UNTOUCHED` (or `Fixed: 0`), kill active fixer + live reviewers and **STOP (`PASSED`)** (`fixer verified 0/0`).
   - Build `touched_retired_lenses` (any retired lens marked `TOUCHED`, missing/malformed, or hit in sanity check), remove from `retired_lenses`, log as `Woken` (with reason), set `active_lenses = failed_active_lenses ∪ touched_retired_lenses`, and kill `fixer-i<N>`/`fixer-i<N>-esc` plus any live `rev-i1-lens-*` not in `active_lenses` (or all live `rev-i1-lens-*` if `last_iter_escalated` or `N + 1 >= 3`; keep opt-in `monitor` alive and recycle every 3 iterations).
3. Loop back to **Step 1** for `active_lenses`.

### Safety Stop & Anti-Oscillation

Default cap: **10 iterations** (overridable via `$ARGUMENTS`). Stop, kill all workers (including any live reviewers and opt-in `monitor` if spawned), and escalate if post-triage `Critical`/`Important` remain after max iterations, **or** if Step 2 detects true directional oscillation (the same section pulled in conflicting directions across iterations, including after a retired lens wakes up — even by different lenses) **or** a repeating issue still unresolved *after* a **Gemini 4 Neon (High)** `fixer-i<K>-esc` attempt.

## Swarm Shutdown & Final Output

1. Kill opt-in `monitor` (if spawned) and any remaining live worker so zero active workers remain (no extra `swarm status` call needed once all `kill` responses confirm `{"status":"killed"}`).
2. Output a concise summary with:
   - **Final Status:** `PASSED` (post-triage `0/0`, or fixer-verified `0/0`) or `STOPPED` (max iterations / oscillation / post-Neon persistence).
   - **Iteration Log:** Per round — `Active`, `Retired`, `Woken` (with reason), reviewer mode (`fresh` vs `resumed` on Iteration 2 with plan diff), raw active-lens breakdown, post-triage counts (`Critical / Important / Medium / Minor`, `Demoted`, `Dropped FP`, or `triage skipped (fast-path 0/0)`), fixes applied (noting whether Helium `fixer-i<N>` or Neon High `fixer-i<N>-esc` ran, or `fixer skipped (post-triage 0/0)`), and rejected FPs with evidence.
   - **Accepted Remaining Notes:** Remaining `Medium`/`Minor` items from the final passing round — sourced from disk-verified active lens scratch reports on fast-path `0/0`, or strictly from `Verified Findings` (excluding `Dropped False Positives` and any newly fixer-rejected FPs) in `<scratch>/iter-<N>-merged-findings.md` on post-triage `0/0` or fixer-verified `0/0`.
   - **Dropped False Positives:** Items dropped by `triage-i<N>` (confirmed by coordinator spot-check) or newly rejected by `fixer-i<N>` / `fixer-i<N>-esc` with disk evidence (if any).
   - **Updated File:** Clickable link to the target plan.
   - **Next Step (`PASSED` only):** Suggest a **new independent session** (zero chat history, clean board) running:
     ```text
     /dev-kit:swarm-sdd <target-plan-path>
     ```
