---
name: review-fix-plan
description: >-
  Manual slash command only (never auto-invoke). Iterative plan review,
  independent triage Evidence Gate, and auto-fix loop via swarm backed by the
  cross-platform Node helper `scripts/plan-ops.mjs` (4-lens fresh parallel
  review on Iteration 1; selectively resuming live failed or fixer-impacted
  lenses on Iterations 2–3 with the read-only plan diff for same-conversation
  KV cache reuse on compact non-escalated diffs, resetting to fresh cold-start
  reviewers on Iteration 4+, after Neon High escalation, or on large/repeating
  diffs) until zero post-triage Critical/Important issues
  remain. Pins Gemini 4 Neon (High) for reviewers and escalated fixers, Gemini
  Helium (High) for triage and plan fixers, and Gemini Helium (Low, else Gemini
  Helium) for an opt-in stall monitor (disabled by default; coordinator pairs
  swarm_wait with a single per-phase schedule safety timer).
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
2. **Session hygiene guard (before Setup or any `swarm` call):** If invoked inside a session with substantial prior history and `$ARGUMENTS` omits `--in-place`, pause before calling `swarm`: warn in 1–2 lines about coordinator context carry-over and the first-`swarm add` prefix cache miss, and ask whether to proceed in-place or run `/compact` / a fresh session with `/dev-kit:review-fix-plan <target-plan-path>`.
3. Resolve **absolute paths** to this skill's helper and references (never paste them onto the board):
   - `<scripts>/plan-ops.mjs` ([scripts/plan-ops.mjs](scripts/plan-ops.mjs))
   - `<refs>/reviewer-rubric.md` ([references/reviewer-rubric.md](references/reviewer-rubric.md))
   - `<refs>/triage-protocol.md` ([references/triage-protocol.md](references/triage-protocol.md))
   - `<refs>/fixer-protocol.md` ([references/fixer-protocol.md](references/fixer-protocol.md))
4. **Lean batched Setup (before the first `swarm add`):** First `swarm add` injects board tools on next wakeup (rebuilding prefix once), so on Turn 1 read **only** `SKILL.md` — **never** preload full plan/spec bodies, `repo-index.txt`, repo rules, or `<refs>/*.md` into the coordinator. In one Setup turn, run:
   ```text
   node "<scripts>/plan-ops.mjs" setup "<target-plan>" "<scratch>"
   ```
   (pass `--spec "<spec-path>"` only to override auto-detection). It creates `<appDataDir>/brain/<conversation-id>/scratch/review-fix-plan/`, snapshots `<scratch>/iter-1-plan-before.md`, auto-detects linked specs (relative and in-repo `file:///` links), discovers **repo-local** rules/skills (excluding global `<user_rules>`) split into `REPO_RULES_REFERENCED` (always-active rules + plan/spec-referenced `SKILL.md` entrypoints matched by slug or frontmatter/`AGENTS.md` domain tokens) vs `REPO_RULES_OTHER` (plus `REPO_RULES`), writes neutral `<scratch>/repo-index.txt` (2-pass `Exists | Lines | Bytes | Path`, `.tsx`/`.jsx`-safe, resolving unique basename-only mentions, 1-hop relative JS/TS imports, and root/subproject manifests, condensing multi-line signatures, TS type/interface field names, and Python CLI flags/constants while prioritizing plan/spec-mentioned symbols within a fair per-file public symbol budget skipping Python `def _*`, plus Plan & Spec Line Maps), and prints `PLAN_*`, `SPEC_*`, `REPO_INDEX_*`, `HEAD`, `PLAN_SHA256`, `GIT_STATUS_*`. Read plan lines ~1–35 in parallel only if needed for metadata/focus.

## Swarm Activation & Strict Model Pinning

- **Mandatory `swarm` tool:** Call `swarm` (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for any role.
- **Startup:**
  1. Set a title via `swarm` `action: "title"` (e.g., `Plan review: <plan-basename>`), load/update `swarm_pane` if available, and call `swarm` `action: "models"` (`all: true` if needed) once before the first `add` to confirm accepted names for **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**), **Gemini Helium (High)**, and (when opt-in monitor is requested) **Gemini Helium (Low)** (fallback **Gemini Helium**).
  2. **Opt-in stall monitor (disabled by default):** Do **not** spawn `monitor` by default — pair coordinator `swarm_wait` with **one** 6–8 min `schedule(TimerCondition: "never")` timer per dispatch phase (killed once when all `K` workers finish, never re-armed on partial `[Message]` or `Stop hook` wakeups) and check `swarm status` + `read_board` only if it fires. Spawn `monitor` (`workspace: "inherit"`, **Gemini Helium (Low)** else **Gemini Helium**) **only** when requested in `$ARGUMENTS` (e.g., `--monitor`) and `swarm_monitor` is available; its brief must follow `swarm_monitor`, **never alert a `working` worker** (nudge only `waiting`/`stopped` workers with unanswered `@mentions`/unread posts; no review/triage/fix work; no helpers), and coordinator recycles (`kill` + respawn) `monitor` every 3 iterations.

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Stall monitor (opt-in via `$ARGUMENTS`) | `monitor` | **Gemini Helium (Low)** (fallback **Gemini Helium**) |
| Active lens reviewers (Iter 1 fresh; Iter 2–3 resume live failed/woken lenses diff-first when compact & unescalated; Iter 4+ or post-esc fresh) | `rev-i1-lens-a..d` (fresh resets: `rev-i<N>-lens-<x>`) | **Gemini 4 Neon (High)** |
| Triage & Evidence Gate adjudicator | `triage-i<N>` | **Gemini Helium (High)** (fallback **Gemini Helium**) |
| Iteration plan fixer (initial pass) | `fixer-i<N>` | **Gemini Helium (High)** (fallback **Gemini Helium**) |
| Escalated fixer (rejected `Critical`/`Important` FP, or persistence after 1 Helium attempt) | `fixer-i<N>-esc` | **Gemini 4 Neon (High)** |

*(Note: Keep the coordinator on the user's chosen session model — do not auto-switch or downgrade the coordinator model during startup.)*

- **Non-negotiable rules:**
  - Always pass `model` and `workspace: "inherit"` explicitly on every `swarm` `action: "add"` (never `share`/`branch`). Map effort tiers only if omitted by `swarm models`: **Gemini 4 Neon (High)** → **Gemini 4 Neon**; **Gemini Helium (Low)**/**Gemini Helium (High)** → **Gemini Helium**. Never downgrade reviewers/`fixer-i<N>-esc` below **Gemini 4 Neon (High)** or `triage-i<N>`/`fixer-i<N>` below **Gemini Helium (High)** (never `Medium`/`Low` for non-monitors).
  - **Isolation & resume discipline:** Never `fork` across conversations (cross-conversation `fork` provides no KV-cache sharing benefit). Same-conversation diff-first resume is allowed **only** for live `waiting` `rev-i1-lens-<x>` on **Iter 2** (`iter-1-plan.diff <= 400 lines`) and **Iter 3** (`iter-2-plan.diff <= 200 lines`, no repeating/oscillating issue) when `!last_iter_escalated` and `HEAD_OVERLAPS_SCOPE=false` (verified via `plan-ops.mjs diff/baseline --since-head <iter1_head>` — unchanged `HEAD`, or `HEAD` changed strictly on disjoint files outside `repo-index.txt`, always-active repo rules, target plan/spec, and build/config manifests), passing only `<scratch>/iter-<N-1>-plan.diff` + updated plan path (never prior findings/triage/fix recaps). Reset fresh on `N >= 4`, after `fixer-i<N-1>-esc`, `HEAD_OVERLAPS_SCOPE=true`, diff over cap, repeating issue, or unresponsive worker. Never reuse `triage-i<N>`, `fixer-i<N>`, or `fixer-i<N>-esc`.
  - **Turn-1 mandatory brief rules (in EVERY `swarm` `action: "add"` brief):** Include verbatim before protocol/rubric reads:
    1. *"Do NOT call `read_board` on startup (your full assignment is here)."*
    2. *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers, reviewers, triage workers, or fixers. All workers are dispatched solely by the coordinator."*
  - **Board & coordinator hygiene:** Never paste rubrics, protocols, templates, findings, diffs, or recaps onto the board — pass absolute paths with `(<N> lines, <KB> KB)` (parallel Turn-1 `read_file` chunks if `> 800 lines` or `> 44 KB`) and instruct workers to copy the exact output path verbatim (never retyping conversation UUIDs). Workers batch `write_file` + 1-line `post_message` + `swarm_wait(mentions_only: true, ...)` in their final turn. Batch independent turn-boundary calls (`kill`, baseline, reads), but **never batch `read_board` + `swarm_wait` in the same turn** while waiting for multiple workers: on partial wakeups (`H - dispatch_seq < K`), park directly via `swarm_wait(since: H, mentions_only: true)` without `read_board` until `H >= dispatch_seq + K`, safety timer, or `Stop hook`. Arm **one** `schedule(DurationSeconds: 360, TimerCondition: "never", Prompt: "6-minute safety wakeup: check swarm status and board.")` timer per dispatch phase (alongside `swarm add` / wakeup `post_message`); on partial `[Message]` or `Stop hook` wakeups re-park via `swarm_wait` **without** re-calling `schedule`, and batch `manage_task(Action: "kill", TaskId: <timer_id>)` once all `K` workers complete (alongside `read_board` + `plan-ops.mjs`). Avoid mid-loop user prose turns (1 short line max on the first `swarm add` turn); never poll background `run_command` tasks; skip final `swarm status` once all `kill` calls return `{"status":"killed"}`.

## Loop Rules (Strict)

Repeat up to **10 iterations** (unless overridden in `$ARGUMENTS`). Initialize before Iteration 1: `active_lenses = [A, B, C, D]`, `retired_lenses = []`, `neon_attempted_issues = []`, `live_lenses = {}`, `last_iter_escalated = false`.

### Step 1: Independent Active-Lens Review (Gemini 4 Neon (High))

1. **Baseline snapshot:** Reuse `HEAD`, `PLAN_SHA256`, `GIT_STATUS_*`, and `iter-<N>-plan-before.md` from Setup (`N == 1`) or Step 3's `plan-ops.mjs diff` (`N >= 2`).
2. **Dispatch active lens reviewers simultaneously:**
   - **Iter 1 (4 fresh cold-start lenses):** Spawn `rev-i1-lens-a`..`d` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, cold-start, no `fork`) → `<scratch>/iter-1-lens-a.md`..`d.md`.
   - **Per-lens rule scoping:** Pass plan + linked spec (if any) + `<scratch>/repo-index.txt` with `(<N> lines, <KB> KB)` + `<refs>/reviewer-rubric.md` ("read first") + `$ARGUMENTS` focus + assigned lens/verbatim output path + read-only + the 2 Turn-1 mandatory brief rules (never re-type static rubric rules). Pass **only `REPO_RULES_REFERENCED`** (never preload `REPO_RULES_OTHER` or `<user_rules>`) to **Lens C**, plus a 1-line names-only `Other repo skills (do not preload unless directly implicated): ...` note if `REPO_RULES_OTHER` is non-empty; concise commit/tooling docs to **Lens A/D**; **Lens B** gets plan, spec, `repo-index.txt`, and rubric only.
   - **Iter 2–3 (diff-first resume via 1 consolidated `post_message` when eligible per Isolation & resume discipline):** Kill retired `rev-i1-lens-*` and post **ONE `post_message`** naming all active lenses (`@rev-i1-lens-a @rev-i1-lens-b ...`) — eliminating duplicate posts and cursor skew — passing only:
     1. `<scratch>/iter-<N-1>-plan.diff` (`<L> lines, <KB> KB`; read first; cite `plan:line` from `<line>|+`/`<line>| `) + updated plan path (`<P> lines, <KB> KB`; targeted windows only if a hunk lacks context — never `1-EOF` or prior findings/triage/fix reports).
     2. `HEAD` status confirmation (`HEAD` unchanged, or `<iter1_head> → <HEAD>` verified `HEAD_OVERLAPS_SCOPE=false` touching only `<HEAD_CHANGED_FILES>` — audit diff/regressions in lens scope; do not re-read unchanged repo files or re-run verified baseline commands; **only Lens A verifies newly added/modified CLI flags or `scripts/*` internals — Lenses B/C/D must NOT open `scripts/*` internals**).
     3. Verbatim `<scratch>/iter-<N>-lens-<x>.md` pattern, read-only/no-helpers, and final-turn `write_file` + 1-line `post_message` + `swarm_wait(mentions_only: true, ...)`.
   - **Fresh-eyes reset / fallback:** Kill stale `rev-*-lens-<x>` and spawn fresh `rev-i<N>-lens-<x>` (**Gemini 4 Neon (High)**, never retired lenses) with the cold-start brief and refreshed `<scratch>/repo-index.txt` (`<REPO_INDEX_LINES> lines, <REPO_INDEX_BYTES> B`). Pass `<scratch>/iter-<N-1>-plan.diff` **only** when `DIFF_COMPACT_FOR_FRESH_RESET=true` (`<= 200 lines` and `<= 20 KB`); when `false`, **omit** the diff file path (fresh reviewers already read 100% of the updated plan) and pass only a 1-line `Recently edited sections: <DIFF_CHANGED_HEADINGS>` note from `plan-ops.mjs diff`. When `HEAD_OVERLAPS_SCOPE=false` against Iter 1's verified baseline, include a 1-line **Verified Baseline Summary** in fresh `rev-i<N>-lens-a`'s brief (*"Baseline gates already verified PASS on `HEAD <iter1_head>` (`HEAD_OVERLAPS_SCOPE=false`): `<summary>` — skip unchanged full-repo suites unless recent edits add/modify a test, config, or CLI command"*).
3. **Lifecycle & baseline check:** Run `node "<scripts>/plan-ops.mjs" baseline "<target-plan>" "<scratch>" --iter <N> --lenses <active-comma-list> --since-head <iter1_head> --expect-sha <iter_plan_sha>` (add `--check-fastpath` when all active notices report `Critical: 0, Important: 0`) to verify clean tree/hash (`PLAN_SHA_MATCHES=true`, reverting unintended writes) and `HEAD_OVERLAPS_SCOPE`. Keep live `rev-i1-lens-*` `waiting` (\$0 idle) after Iter 1 and resumed Iter 2 until Step 2/3 routes the next round; kill immediately on fast-path `0/0`, after `N >= 3` completion, or on fresh reset.

### Step 1.5: Independent Triage & Evidence Gate (Gemini Helium (High))

1. **Fast-path skip (with disk fallback):** If all active notices report `Critical: 0` AND `Important: 0`, verify on disk via `plan-ops.mjs baseline ... --check-fastpath` (prints `FASTPATH_NOTES_START..END` for `Medium`/`Minor` notes so clean lens files need not be read). If `FASTPATH_0_0=true`, skip `triage-i<N>`, log `triage skipped (fast-path 0/0)`, kill live reviewers, and go to **Step 2**; else spawn `triage-i<N>`.
2. **Spawn `triage-i<N>`:** Do **not** read raw lens reports in coordinator (use 1-line notices for raw breakdown). Spawn fresh `triage-i<N>` (`workspace: "inherit"`, **Gemini Helium (High)**, fallback **Gemini Helium**) with: (1) plan + refreshed `<scratch>/repo-index.txt` with `(<N> lines, <KB> KB)` + linked spec (if any; **on `N >= 2`**, pass the linked spec as **optional on-demand** — *"read targeted spec lines ONLY if an active lens report cites a spec mismatch; do NOT preload the full spec on Turn 1"* — and **on `N >= 2` diff-scoped rounds with `<= 4` total active findings**, also pass `<scratch>/iter-<N-1>-plan.diff` and instruct `triage-i<N>` to read `iter-<N-1>-plan.diff` + lens reports + `repo-index.txt` on Turn 1 and targeted plan/spec windows on Turn 2 instead of preloading full plan/spec), (2) `$ARGUMENTS` focus, (3) active lens paths + verbatim output `<scratch>/iter-<N>-merged-findings.md`, (4) `<refs>/reviewer-rubric.md` & `<refs>/triage-protocol.md` ("read both first"), and (5) read-only + 2 Turn-1 mandatory brief rules.
3. **Verify clean tree, spot-check & defer kill by 1 turn:** Batch `plan-ops.mjs baseline ... --merged "<scratch>/iter-<N>-merged-findings.md"`, `read_board`, and reading `<scratch>/iter-<N>-merged-findings.md`. Confirm `MERGED_EXISTS=true` before killing (if `false`, `@mention` live `triage-i<N>` with the verbatim path to write it); once confirmed, batch `kill triage-i<N>` into the next turn (alongside fixer dispatch or shutdown, 0 extra turns). Spot-check any dropped/demoted `Critical`/`Important` claim on disk; restore unsubstantiated drops/demotions in `<scratch>/iter-<N>-merged-findings.md` before Step 2.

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
   - Reuse `<scratch>/iter-<N>-plan-before.md` from `plan-ops.mjs setup` (`N == 1`) or `plan-ops.mjs diff` (`N >= 2`), copying only if missing (no standalone `Copy-Item` turn; works even for untracked/gitignored plans).
   - **Normal (`!escalate_direct`):** Spawn fresh `fixer-i<N>` (**Gemini Helium (High)**) with target plan (`<N> lines, <KB> KB`), optional on-demand linked spec path (*"read targeted lines ONLY if a finding lacks verbatim spec detail — do NOT preload full spec on Turn 1"*), `$ARGUMENTS` focus, `<scratch>/iter-<N>-merged-findings.md` (`<N> lines, <KB> KB`), output `<scratch>/iter-<N>-fix-report.md`, `<refs>/fixer-protocol.md` ("read this first"), direct Turn-2 batched edit guidance when triage already quoted verbatim symbols/rules, and no-helpers rule.
   - **Direct Neon High (`escalate_direct`):** Skip Helium and spawn fresh `fixer-i<N>-esc` (**Gemini 4 Neon (High)**) with the same inputs plus `<scratch>/iter-<N-1>-fix-report.md`, writing to `<scratch>/iter-<N>-fix-esc-report.md`.
2. **Generate diff (inline when compact), verify report & FP claims, and route next round:**
   - In **one** turn with `read_board` and reading the fix report (do **not** `kill` the fixer in this turn yet — confirm `FIX_REPORT_EXISTS=true` first so a typo-path `write_file` failure can be recovered immediately via `@mention`), run:
     ```text
     node "<scripts>/plan-ops.mjs" diff "<target-plan>" "<scratch>" --iter <N> --fix-report "<scratch>/iter-<N>-fix-report.md" --since-head <iter1_head>
     ```
     (pass `-esc-report.md` when verifying `fixer-i<N>-esc`). This writes target-line-numbered `<scratch>/iter-<N>-plan.diff` (`-U1`, CRLF-clean, `<line>|+`/`<line>| `/`-|`), snapshots the updated plan to `<scratch>/iter-<N+1>-plan-before.md`, automatically refreshes `<scratch>/repo-index.txt` (updated Plan Line Map + newly referenced files/symbols), prints `HEAD`, `HEAD_CHANGED`, `HEAD_CHANGED_FILES`, `HEAD_OVERLAPS_SCOPE`, `PLAN_SHA256`, `PLAN_*`, `DIFF_*`, `DIFF_COMPACT_FOR_FRESH_RESET`, `DIFF_CHANGED_HEADINGS`, `REPO_INDEX_*`, `REPO_INDEX_REFRESHED=true`, `FIX_REPORT_EXISTS`/`LINES`/`BYTES`, `GIT_STATUS_*`, and inlines `DIFF_BODY_START..END` when `DIFF_LINES <= 180` AND `DIFF_BYTES <= 12000` (else `DIFF_STAT_START..END`), always exiting `0`. If `FIX_REPORT_EXISTS=false`, `@mention` the live fixer with the exact verbatim output path to write the missing report before proceeding.
   - Sanity-check edits (standalone completeness, skipped-FP claims, `Touched Lens Scopes`) from the fix report + diff (skip `read_file` on a non-inlined diff when `Skipped false positives == 0` AND `retired_lenses` is empty, since all lenses already re-audit 100% of it on Neon High); read updated plan windows only if `Skipped false positives > 0` or a hunk needs context.
   - **Verify every fixer-skipped `Critical`/`Important` FP claim (regardless of `Fixed` count):** Verify cited disk evidence immediately. If rejected on `fixer-i<N>`, kill `fixer-i<N>`, record issue(s) in `neon_attempted_issues`, escalate to fresh `fixer-i<N>-esc` (**Gemini 4 Neon (High)**) with the current plan, merged findings, `iter-<N>-fix-report.md`, rejected-FP details, and `<refs>/fixer-protocol.md` → `<scratch>/iter-<N>-fix-esc-report.md`, then regenerate `iter-<N>-plan.diff` (still vs `iter-<N>-plan-before.md`) and re-evaluate (if `-esc` still rejects without valid evidence, keep in `failed_active_lenses`; never spawn a duplicate `-esc`). If confirmed, move to `Dropped False Positives` and recompute `failed_active_lenses` (retiring lenses with `0` remaining `Critical + Important`).
   - Set `last_iter_escalated = true` if `fixer-i<N>-esc` ran, else `false`. Take the **union** of `TOUCHED` lenses if both `fixer-i<N>` and `fixer-i<N>-esc` ran.
   - **Early `PASSED` exit:** If `failed_active_lenses` is empty AND all 4 lens scopes are `UNTOUCHED` (or `Fixed: 0`), kill active fixer + live reviewers and **STOP (`PASSED`)** (`fixer verified 0/0`).
   - Build `touched_retired_lenses` (any retired lens marked `TOUCHED`, missing/malformed, or hit in sanity check), remove from `retired_lenses`, log as `Woken` (with reason), set `active_lenses = failed_active_lenses ∪ touched_retired_lenses`, and batch `kill` of `fixer-i<N>`/`fixer-i<N>-esc` plus any live `rev-i1-lens-*` not in `active_lenses` (or all live `rev-i1-lens-*` if the next iteration triggers fresh reset: `last_iter_escalated`, `N + 1 >= 4`, `HEAD_OVERLAPS_SCOPE=true`, diff over resume cap, or repeating issue; keep opt-in `monitor` alive and recycle every 3 iterations) into the Step 1 dispatch turn.
3. Loop back to **Step 1** for `active_lenses`.

### Safety Stop & Anti-Oscillation

Default cap: **10 iterations** (overridable via `$ARGUMENTS`). Stop, kill all workers (including live reviewers and opt-in `monitor`), and escalate if `Critical`/`Important` remain after max iterations or if Step 2 triggers `STOPPED` (directional oscillation or post-Neon persistence).

## Swarm Shutdown & Final Output

1. Kill opt-in `monitor` (if spawned) and any remaining live worker so zero active workers remain (no extra `swarm status` call needed once all `kill` responses confirm `{"status":"killed"}`).
2. Output a concise summary with:
   - **Final Status:** `PASSED` (post-triage `0/0`, or fixer-verified `0/0`) or `STOPPED` (max iterations / oscillation / post-Neon persistence).
   - **Iteration Log:** Per round — `Active`, `Retired`, `Woken` (with reason), reviewer mode (`fresh` vs `resumed` on Iterations 2–3 with plan diff), raw active-lens breakdown, post-triage counts (`Critical / Important / Medium / Minor`, `Demoted`, `Dropped FP`, or `triage skipped (fast-path 0/0)`), fixes applied (noting whether Helium `fixer-i<N>` or Neon High `fixer-i<N>-esc` ran, or `fixer skipped (post-triage 0/0)`), and rejected FPs with evidence.
   - **Accepted Remaining Notes:** Remaining `Medium`/`Minor` items from the final passing round — sourced from disk-verified active lens scratch reports on fast-path `0/0`, or strictly from `Verified Findings` (excluding `Dropped False Positives` and any newly fixer-rejected FPs) in `<scratch>/iter-<N>-merged-findings.md` on post-triage `0/0` or fixer-verified `0/0`.
   - **Dropped False Positives:** Items dropped by `triage-i<N>` (confirmed by coordinator spot-check) or newly rejected by `fixer-i<N>` / `fixer-i<N>-esc` with disk evidence (if any).
   - **Updated File:** Clickable link to the target plan.
   - **Next Step (`PASSED` only):** Suggest a **new independent session** (zero chat history, clean board) running:
     ```text
     /dev-kit:swarm-sdd <target-plan-path>
     ```
