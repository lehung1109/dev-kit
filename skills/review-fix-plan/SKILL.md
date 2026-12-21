---
name: review-fix-plan
description: >-
  Manual slash command only (never auto-invoke). Iterative plan review,
  independent triage Evidence Gate, and auto-fix loop via swarm (4-lens fresh
  review on Iteration 1; selectively rerunning failed or fixer-impacted lenses
  on Iteration 2+; sharing a neutral read-only context primer ctx-i<N> forked to
  parallel reviewers when 2+ lenses are active) until zero post-triage
  Critical/Important issues remain. Pins Gemini 4 Neon (High) for ctx-i<N>,
  reviewers, and escalated fixers, Gemini Helium (High) for triage and plan
  fixers, and Gemini Helium (Low, else Gemini Helium) for an opt-in stall
  monitor (disabled by default; coordinator uses bounded swarm_wait checks).
disable-model-invocation: true
---

# Iterative Plan Review & Auto-Fix Loop (Swarm)

## User Input

```text
$ARGUMENTS
```

Use any file path in `$ARGUMENTS` as the target document and apply any focus instructions or max-iteration override (never weakening manual-only invocation, strict model pinning, the Evidence Gate, or fresh-eyes isolation).

## Target Resolution

1. Identify the target plan (and its linked spec, if any): use `$ARGUMENTS`, else the active session plan (e.g., `docs/superpowers/plans/`). If unclear, ask the user before starting the swarm.
2. Note active repo rules/skills (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`, plugin-layout `rules/` and `skills/`, and globally loaded plugin rules).
3. Resolve the **absolute paths** to this skill's three reference files alongside this `SKILL.md` so workers running in any target repo can read them directly without pasting their contents onto the board:
   - `<refs>/reviewer-rubric.md` ([references/reviewer-rubric.md](references/reviewer-rubric.md))
   - `<refs>/triage-protocol.md` ([references/triage-protocol.md](references/triage-protocol.md))
   - `<refs>/fixer-protocol.md` ([references/fixer-protocol.md](references/fixer-protocol.md))
4. Create a per-run scratch directory outside the repo (`<appDataDir>/brain/<conversation-id>/scratch/review-fix-plan/`) so full payloads stay off the swarm board.

> **Session hygiene:** Run `/dev-kit:swarm-sdd` in a **separate fresh session** afterward so SDD starts with zero chat history and a clean board.

## Swarm Activation & Strict Model Pinning

- **Mandatory `swarm` tool:** Call `swarm` (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for any role.
- **Startup:**
  1. Set a title via `swarm` `action: "title"` (e.g., `Plan review: <plan-basename>`).
  2. Load/update `swarm_pane` if available.
  3. Call `swarm` `action: "models"` (`all: true` if needed) once before the first `add` to confirm accepted names for **Gemini 4 Neon (High)** (fallback: **Gemini 4 Neon**), **Gemini Helium (High)**, and (when opt-in monitor is requested) **Gemini Helium (Low)** (fallback: **Gemini Helium**).
  4. **Opt-in stall monitor (disabled by default):** Do **not** spawn `monitor` by default — coordinator uses bounded `swarm_wait` stretches (5–8 min) and checks `swarm` `action: "status"` + `read_board` on timeout. Spawn `monitor` (`workspace: "inherit"`, **Gemini Helium (Low)** if listed, else **Gemini Helium**) **only** when explicitly requested in `$ARGUMENTS` (e.g., `--monitor` / `monitor`) and `swarm_monitor` is available; its brief must follow `swarm_monitor`, **never alert a `working` worker** (nudge only `waiting`/`stopped` workers with unanswered `@mentions` or unread coordinator posts; no review/triage/fix work; no helpers), and coordinator recycles (`kill` + respawn fresh) `monitor` every 3 iterations to prevent O(N²) context bloat.

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Stall monitor (opt-in only via `$ARGUMENTS`) | `monitor` | **Gemini Helium (Low if available, else Gemini Helium)** |
| Neutral context primer (only when `active_lenses.length >= 2`) | `ctx-i<N>` | **Gemini 4 Neon (High)** |
| Active parallel lens reviewers (all 4 on Iteration 1; failed + touched on Iteration 2+) | `rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d` | **Gemini 4 Neon (High)** |
| Triage & Evidence Gate adjudicator (when raw Critical + Important > 0) | `triage-i<N>` | **Gemini Helium (High if available, else Gemini Helium)** |
| Iteration plan fixer (initial pass) | `fixer-i<N>` | **Gemini Helium (High if available, else Gemini Helium)** |
| Iteration plan fixer escalation (rejected `Critical`/`Important` FP claim, or non-conflicting issue persisting after 1 Helium attempt) | `fixer-i<N>-esc` | **Gemini 4 Neon (High)** |

- **Non-negotiable rules:**
  - Always pass `model` and `workspace: "inherit"` explicitly on every `swarm` `action: "add"` (never `share`/`branch`, which isolate edits and delete on `kill`).
  - If effort-tier variants are not listed separately by `swarm` `action: "models"`, map **Gemini 4 Neon (High)** → **Gemini 4 Neon** and **Gemini Helium (Low)** / **Gemini Helium (High)** → **Gemini Helium** while still passing `model` explicitly.
  - Never downgrade `ctx-i<N>`, reviewers, or `fixer-i<N>-esc` below **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**), and never downgrade `triage-i<N>` or `fixer-i<N>` below **Gemini Helium (High)** (fallback **Gemini Helium** — never use `Medium` or `Low` for non-monitor workers).
  - **Strict fork isolation:** Only active `rev-i<N>-lens-*` reviewers within Iteration `N` may `fork: "ctx-i<N>"` (same model: **Gemini 4 Neon (High)**). Never `fork: "coordinator"`, never fork across different models, and never fork `triage-i<N>`, `fixer-i<N>`, `fixer-i<N>-esc`, or any Iteration `N+1` worker from `ctx-i<N>` or each other.
  - **No worker-spawned helpers (include in every brief):** *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers, reviewers, triage workers, or fixers. All workers are dispatched solely by the coordinator."*
  - **Board hygiene, scratch handoff & lean coordinator:** Never paste rubrics, full findings, diffs, or recaps onto the board — pass resolved absolute paths to `<refs>/*.md` and `<scratch>/*.md`. Every worker must post **only** the 1-line completion notice defined in its reference file or brief. Keep coordinator context lean and batch independent turn-boundary bookkeeping calls (e.g., killing completed Step 1/1.5 workers alongside running the baseline `git status --porcelain` + plan hash check and reading `<scratch>/iter-<N>-merged-findings.md` in one turn).

## Loop Rules (Strict)

Repeat up to **10 iterations** (unless overridden in `$ARGUMENTS`). Initialize before Iteration 1: `active_lenses = [A, B, C, D]`, `retired_lenses = []`, `neon_attempted_issues = []`.

### Step 1: Independent Fresh Active-Lens Review (Gemini 4 Neon (High))

1. **Snapshot baseline working tree:** Record `git status --porcelain` and the target plan's hash/mtime before spawning any Step 1 worker (so pre-existing uncommitted files are tolerated while unintended mutations by read-only workers are caught).
2. **Neutral context primer (`ctx-i<N>`, only when `active_lenses.length >= 2`):**
   - When `active_lenses.length >= 2` (all 4 lenses on Iteration 1; 2–4 active lenses on Iteration 2+), spawn `ctx-i<N>` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, fallback **Gemini 4 Neon** — identical to the lens reviewers) to preload the shared static corpus once for Iteration `N` so forked reviewers share an identical same-model conversation prefix.
   - `ctx-i<N>` brief contains **only**: (1) the exact shared static file paths to read in parallel via `read_file` — target plan, linked spec (if any), resolved `<refs>/reviewer-rubric.md`, and concrete on-disk active repo rules/skills files from Target Resolution #2 (skipping already-injected global rules with no repo file to read), (2) strict **read-only & zero-commentary neutrality** ("do NOT review, summarize, interpret, flag issues, create files, edit repo files, or read any other repository source files; ignore all prior board posts"), (3) the no-worker-spawned-helpers rule, and (4) the exact 1-line completion notice: `@coordinator Ready. Loaded <k> shared files for Iteration <N>.`.
   - Wait until `ctx-i<N>` posts its `Ready` notice and is `waiting`, and verify `<k>` matches the dispatched shared-file count (treat a mismatch as a fallback trigger).
   - When `active_lenses.length == 1`, skip `ctx-i<N>` entirely and spawn that single active lens directly cold-start without `fork`.
3. **Spawn active lens reviewers simultaneously:**
   - Spawn **only** `active_lenses` simultaneously via `swarm` `action: "add"` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, fallback **Gemini 4 Neon** — passing `fork: "ctx-i<N>"` when `ctx-i<N>` ran, or cold-start without `fork` when `active_lenses.length == 1`). Never reuse reviewers across iterations, never spawn `retired_lenses`, and never include prior findings or chat recap:
     - `rev-i<N>-lens-a` → `<scratch>/iter-<N>-lens-a.md` (**Lens A**)
     - `rev-i<N>-lens-b` → `<scratch>/iter-<N>-lens-b.md` (**Lens B**)
     - `rev-i<N>-lens-c` → `<scratch>/iter-<N>-lens-c.md` (**Lens C**)
     - `rev-i<N>-lens-d` → `<scratch>/iter-<N>-lens-d.md` (**Lens D**)
   - Each reviewer brief contains **only**: (1) when forked from `ctx-i<N>`, a concise note that the target plan, linked spec (if any), `<refs>/reviewer-rubric.md`, and on-disk active repo rules/skills are already preloaded in its forked context (do **not** re-read unchanged preloaded files unless verifying truncated sections; proceed directly to independent codebase/disk verification for the assigned lens) — or, on cold-start single-lens / fallback spawns, the explicit paths to target plan + linked spec (if any) + active repo rules/skills + `<refs>/reviewer-rubric.md` ("read this first"), (2) `$ARGUMENTS` focus constraints, (3) assigned lens (`Lens A`–`Lens D`), and (4) assigned scratch path, read-only/ignore-board rules, and the no-worker-spawned-helpers rule.
   - **Cold-start fallback:** If `ctx-i<N>` fails, reports a mismatched `<k>` count, deviates from read-only neutrality, or `swarm` rejects `fork`, immediately kill `ctx-i<N>` (if alive) plus any partially spawned `rev-i<N>-lens-*`, verify/revert the working tree against the pre-Step-1 baseline, and spawn the active `rev-i<N>-lens-*` workers cold-start without `fork` (logging the fallback in the Iteration Log).
4. **Cleanup & baseline check:** Kill `ctx-i<N>` (if spawned) together with all spawned active reviewers immediately upon Step 1 completion via `swarm` `action: "kill"`, then verify `git status --porcelain` and the target plan hash still match the pre-Step-1 baseline (if `ctx-i<N>` or any read-only reviewer modified repo files, revert those unintended edits and note the violation before continuing).

### Step 1.5: Independent Triage & Evidence Gate (Gemini Helium (High))

1. **Fast-path skip (with disk fallback):**
   - Inspect 1-line notices for `active_lenses` of Iteration `N` (retired lenses have no `iter-<N>-lens-<x>.md`).
   - If all active notices report `Critical: 0` AND `Important: 0`, verify on disk that every active lens scratch file exists and truly contains zero `Critical`/`Important` findings.
   - If verified: skip `triage-i<N>`, log `triage skipped (fast-path 0/0)`, keep those active scratch files solely for `Accepted Remaining Notes`, and proceed to **Step 2**.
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

1. **Dispatch fixer:**
   - **Normal path (`escalate_direct == false`):** Spawn fresh `fixer-i<N>` (`workspace: "inherit"`, **Gemini Helium (High)**, fallback **Gemini Helium**) with: target plan (+ linked spec if any), `$ARGUMENTS` focus constraints, input `<scratch>/iter-<N>-merged-findings.md`, output `<scratch>/iter-<N>-fix-report.md`, resolved absolute path `<refs>/fixer-protocol.md` ("read this first"), and the no-worker-spawned-helpers rule.
   - **Direct Neon High path (`escalate_direct == true`):** Skip Helium and spawn fresh `fixer-i<N>-esc` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, fallback **Gemini 4 Neon**) with the same inputs plus `<scratch>/iter-<N-1>-fix-report.md` (so Neon High sees what Helium attempted), writing to `<scratch>/iter-<N>-fix-esc-report.md`.
2. **Evaluate fix report, FP claims & Neon escalation:**
   - Read the active fixer's report and sanity-check the updated plan on disk (standalone completeness, skipped-FP claims, `Touched Lens Scopes`).
   - **Verify every fixer-skipped `Critical`/`Important` FP claim (regardless of `Fixed` count):**
     - Whenever `fixer-i<N>` (or `fixer-i<N>-esc`) skips *any* `Critical` or `Important` item as a false positive, verify its cited disk evidence immediately — even when `Fixed > 0` from other edits.
     - If your disk sanity check **rejects** any `Critical`/`Important` FP claim from `fixer-i<N>`, kill `fixer-i<N>`, record the rejected-FP issue(s) in `neon_attempted_issues`, and escalate to a fresh `fixer-i<N>-esc` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, fallback **Gemini 4 Neon**) with the current plan on disk, `<scratch>/iter-<N>-merged-findings.md`, `<scratch>/iter-<N>-fix-report.md`, the rejected-FP details, and `<refs>/fixer-protocol.md`, writing to `<scratch>/iter-<N>-fix-esc-report.md`. Then re-run this evaluation on `<scratch>/iter-<N>-fix-esc-report.md` (if `fixer-i<N>-esc` still rejects a `Critical`/`Important` item without valid disk evidence, keep that item in `failed_active_lenses` rather than spawning a duplicate `-esc`).
     - If your disk sanity check **confirms** a `Critical`/`Important` FP claim, move that item to `Dropped False Positives` and recompute `failed_active_lenses` excluding confirmed FPs (moving any active lens whose remaining post-FP `Critical + Important == 0` to `retired_lenses`).
   - **Compute combined `Touched Lens Scopes`:** If both `fixer-i<N>` and `fixer-i<N>-esc` ran in Iteration `N`, take the **union** of `TOUCHED` lenses across `<scratch>/iter-<N>-fix-report.md` and `<scratch>/iter-<N>-fix-esc-report.md` (so edits made by `fixer-i<N>` before escalation are never lost).
   - **Early `PASSED` exit:** If `failed_active_lenses` is now empty AND every edit made in Iteration `N` (if any) left all 4 lens scopes `UNTOUCHED` (or total `Fixed: 0`), kill the active fixer and **STOP immediately (`PASSED`)** (logging confirmed FPs and `fixer verified 0/0`).
   - Build `touched_retired_lenses`: every lens in `retired_lenses` marked `TOUCHED` in the combined table, **or** whose row is missing/malformed, **or** clearly hit during plan sanity check. Remove them from `retired_lenses` and record them as `Woken` (with short reason) for Iteration `N+1`.
   - Set `next_active = failed_active_lenses ∪ touched_retired_lenses`, assign `active_lenses = next_active`, and immediately kill `fixer-i<N>` and/or `fixer-i<N>-esc` (if opt-in `monitor` is running, keep it alive and recycle it every 3 iterations).
3. Loop back to **Step 1** for `active_lenses`.

### Safety Stop & Anti-Oscillation

Default cap: **10 iterations** (overridable via `$ARGUMENTS`). Stop, kill all workers (including opt-in `monitor` if spawned), and escalate if post-triage `Critical`/`Important` remain after max iterations, **or** if Step 2 detects true directional oscillation (the same section pulled in conflicting directions across iterations, including after a retired lens wakes up — even by different lenses) **or** a repeating issue still unresolved *after* a **Gemini 4 Neon (High)** `fixer-i<K>-esc` attempt.

## Swarm Shutdown & Final Output

1. Kill opt-in `monitor` (if spawned) and any remaining worker so zero active workers remain.
2. Output a concise summary with:
   - **Final Status:** `PASSED` (post-triage `0/0`, or fixer-verified `0/0`) or `STOPPED` (max iterations / oscillation / post-Neon persistence).
   - **Iteration Log:** Per round — `Active`, `Retired`, `Woken` (with reason), any `ctx-i<N>` cold-start fallback (if occurred), raw active-lens breakdown, post-triage counts (`Critical / Important / Medium / Minor`, `Demoted`, `Dropped FP`, or `triage skipped (fast-path 0/0)`), fixes applied (noting whether Helium `fixer-i<N>` or Neon High `fixer-i<N>-esc` ran, or `fixer skipped (post-triage 0/0)`), and rejected FPs with evidence.
   - **Accepted Remaining Notes:** Remaining `Medium`/`Minor` items from the final passing round — sourced from disk-verified active lens scratch reports on fast-path `0/0`, or strictly from `Verified Findings` (excluding `Dropped False Positives` and any newly fixer-rejected FPs) in `<scratch>/iter-<N>-merged-findings.md` on post-triage `0/0` or fixer-verified `0/0`.
   - **Dropped False Positives:** Items dropped by `triage-i<N>` (confirmed by coordinator spot-check) or newly rejected by `fixer-i<N>` / `fixer-i<N>-esc` with disk evidence (if any).
   - **Updated File:** Clickable link to the target plan.
   - **Next Step (`PASSED` only):** Suggest a **new independent session** (zero chat history, clean board) running:
     ```text
     /dev-kit:swarm-sdd <target-plan-path>
     ```
