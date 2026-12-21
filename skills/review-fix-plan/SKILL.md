---
name: review-fix-plan
description: >-
  Manual slash command only (never auto-invoke). Iterative plan review,
  independent triage Evidence Gate, and auto-fix loop via swarm (4-lens fresh
  review on Iteration 1; selectively rerunning failed or fixer-impacted lenses
  on Iteration 2+) until zero post-triage Critical/Important issues remain.
  Pins Gemini 4 Neon (High) for reviewers and escalated fixers, Gemini Helium
  (High) for triage and plan fixers, and Gemini Helium (Low, else Gemini
  Helium) for the stall monitor.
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
3. Create a per-run scratch directory outside the repo (`<appDataDir>/brain/<conversation-id>/scratch/review-fix-plan/`) so full payloads stay off the swarm board.

> **Session hygiene:** Run `/dev-kit:swarm-sdd` in a **separate fresh session** afterward so SDD starts with zero chat history and a clean board.

## Swarm Activation & Strict Model Pinning

- **Mandatory `swarm` tool:** Call `swarm` (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for any role.
- **Startup:**
  1. Set a title via `swarm` `action: "title"` (e.g., `Plan review: <plan-basename>`).
  2. Load/update `swarm_pane` if available.
  3. Call `swarm` `action: "models"` (`all: true` if needed) once before the first `add` to confirm accepted names for **Gemini 4 Neon (High)** (fallback: **Gemini 4 Neon**), **Gemini Helium (High)**, and **Gemini Helium (Low)** (fallback: **Gemini Helium**).
  4. If `swarm_monitor` is available, spawn `monitor` (`workspace: "inherit"`, **Gemini Helium (Low)** if listed, else **Gemini Helium**). Its brief must require loading/following `swarm_monitor` (watch stalls, unanswered `@mentions`, unread coordinator posts; no review/triage/fix work; no helpers).

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Stall monitor | `monitor` | **Gemini Helium (Low if available, else Gemini Helium)** |
| Active parallel lens reviewers (all 4 on Iteration 1; failed + touched on Iteration 2+) | `rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d` | **Gemini 4 Neon (High)** |
| Triage & Evidence Gate adjudicator (when raw Critical + Important > 0) | `triage-i<N>` | **Gemini Helium (High if available, else Gemini Helium)** |
| Iteration plan fixer (initial pass) | `fixer-i<N>` | **Gemini Helium (High if available, else Gemini Helium)** |
| Iteration plan fixer escalation (when coordinator rejects an unchanged-plan FP claim) | `fixer-i<N>-esc` | **Gemini 4 Neon (High)** |

- **Non-negotiable rules:**
  - Always pass `model` and `workspace: "inherit"` explicitly on every `swarm` `action: "add"` (never `share`/`branch`, which isolate edits and delete on `kill`).
  - If effort-tier variants are not listed separately by `swarm` `action: "models"`, map **Gemini 4 Neon (High)** → **Gemini 4 Neon** and **Gemini Helium (Low)** / **Gemini Helium (High)** → **Gemini Helium** while still passing `model` explicitly.
  - Never downgrade reviewers or `fixer-i<N>-esc` below **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**), and never downgrade `triage-i<N>` or `fixer-i<N>` below **Gemini Helium (High)** (fallback **Gemini Helium** — never use `Medium` or `Low` for non-monitor workers).
  - **No worker-spawned helpers (include in every brief):** *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers, reviewers, triage workers, or fixers. All workers are dispatched solely by the coordinator."*
  - **Board hygiene & scratch handoff (include in every brief):** Never post full findings, diffs, or recaps on the board. Reviewers and `triage-i<N>` MUST be read-only on the repo and ignore all prior board posts. Exact 1-line completion notices:
    - Lens reviewer (`<scratch>/iter-<N>-lens-<x>.md`): `@coordinator Done. Report: <report-path> | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n>`
    - `triage-i<N>` (reads active lens reports for Iteration `N` (1–4 files), writes `<scratch>/iter-<N>-merged-findings.md`): `@coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>`
    - `fixer-i<N>` / `fixer-i<N>-esc` (edits only target plan + authorized docs; writes fix log, newly skipped FPs, and 4-row `Touched Lens Scopes` table to `<scratch>/iter-<N>-fix-report.md`): `@coordinator Done. Fix report: <fix-report-path> | Fixed: <x>, Skipped false positives: <y>`

## Loop Rules (Strict)

Repeat up to **10 iterations** (unless overridden in `$ARGUMENTS`). Initialize before Iteration 1: `active_lenses = [A, B, C, D]`, `retired_lenses = []`.

### Step 1: Independent Fresh Active-Lens Review (Gemini 4 Neon (High))

Spawn **brand-new cold-start reviewers** simultaneously via `swarm` `action: "add"` (`workspace: "inherit"`, **Gemini 4 Neon (High)**) **only** for `active_lenses` (all 4 on Iteration 1; `next_active` from Step 3 on Iteration 2+). Never reuse reviewers, never spawn `retired_lenses`, and never include prior findings or chat recap:

1. **Lens A (`rev-i<N>-lens-a` → `<scratch>/iter-<N>-lens-a.md`) — Codebase & Tooling Truth:** Verify file paths, line ranges, symbols, imports, package versions/APIs, configs/manifests, CLI scripts, and runnable verification commands against disk.
2. **Lens B (`rev-i<N>-lens-b` → `<scratch>/iter-<N>-lens-b.md`) — Spec Coverage & Cross-Task Contracts:** Verify 100% linked-spec coverage (if linked), alignment between top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`) even without an external spec, schemas/types/signatures/CLI flags/test assertions, dependency order, and file-ownership disjointness.
3. **Lens C (`rev-i<N>-lens-c` → `<scratch>/iter-<N>-lens-c.md`) — Project Guardrails & Repo Standards:** Verify compliance with all active repo rules/skills noted in Target Resolution #2 plus backward compatibility with existing contracts and tests.
4. **Lens D (`rev-i<N>-lens-d` → `<scratch>/iter-<N>-lens-d.md`) — Cold-Start Simulation & Edge Cases:** Dry-run every task as a fresh `impl-task-<N>` worker with zero chat history; flag implicit references, omitted decisions, external local paths, vague placeholders, ambiguities, and unhandled failure/empty/null/boundary/concurrency/rollback edge cases.

Each reviewer brief contains **only**: (1) target plan + linked spec path (if any), (2) `$ARGUMENTS` focus constraints, (3) assigned lens scope + `Anti-Inflation & Evidence Standard` + `Review Rubric` + `Severity Definitions`, and (4) assigned scratch path, read-only/ignore-board rules, 1-line completion notice, and no-worker-spawned-helpers rule.

Kill all spawned active reviewers immediately upon completion via `swarm` `action: "kill"`.

#### Anti-Inflation & Evidence Standard

Include verbatim in every Lens A–D and `triage-i<N>` brief:

- Reporting `0 Critical / 0 Important` is expected and ideal when the plan is solid — never inflate a `Medium`/`Minor` preference into `Important`.
- Every `Critical` or `Important` finding MUST cite: (1) exact plan location, (2) concrete codebase/spec/rule evidence, and (3) concrete execution failure or wrong-implementation impact.

#### Review Rubric

Inspect the plan against the actual repo on disk:

1. **Standalone & Zero Chat-History Dependency:** Executable cold-start from plan + referenced repo files only; no prior-discussion references, omitted decisions, external local paths, or missing concrete values/tokens/signatures/paths/assertions.
2. **Codebase & Spec Alignment:** Referenced paths, lines, symbols, imports, scripts, and commands match disk; linked spec requirements covered; cross-task `Interfaces`, types, and assertions consistent.
3. **Project Guardrails:** Complies with all active repo/plugin rules and skills noted in Target Resolution #2; per-task verification gates use real runnable commands.
4. **Actionability & Verification:** No vague placeholders ("TBD", "handle edge cases", "add appropriate tests"); every task has runnable commands and expected outcomes.

#### Severity Definitions

- **Critical:** Blocks execution, contradicts codebase/spec, breaks build/tests/guardrails, breaks cross-task contracts, or requires chat history.
- **Important:** Significant ambiguity, gap, inconsistency, missing gate, or hidden external/chat dependency risking wrong implementation.
- **Medium:** Non-blocking clarity, structure, or completeness improvement.
- **Minor:** Small polish, wording, formatting, or tidy-up.

### Step 1.5: Independent Triage & Evidence Gate (Gemini Helium (High))

1. **Fast-path skip (with disk fallback):**
   - Inspect 1-line notices for `active_lenses` of Iteration `N` (retired lenses have no `iter-<N>-lens-<x>.md`).
   - If all active notices report `Critical: 0` AND `Important: 0`, verify on disk that every active lens scratch file exists and truly contains zero `Critical`/`Important` findings.
   - If verified: skip `triage-i<N>`, log `triage skipped (fast-path 0/0)`, keep those active scratch files solely for `Accepted Remaining Notes`, and proceed to **Step 2**.
   - If any notice is malformed, any active file is missing, or any file actually contains `Critical`/`Important`, fall back to spawning `triage-i<N>`.
2. **Spawn `triage-i<N>`:**
   - Whenever the fast path does not apply (even when only 1 active lens ran), do **not** read raw active lens files in the coordinator; use only their 1-line notices for the raw breakdown (noting retired lenses).
   - Spawn fresh `triage-i<N>` (`workspace: "inherit"`, **Gemini Helium (High)**, fallback **Gemini Helium**) with **only**: (1) target plan + linked spec (if any), (2) `$ARGUMENTS` focus constraints, (3) active lens scratch paths for Iteration `N` (1–4 files) + output `<scratch>/iter-<N>-merged-findings.md`, (4) `Severity Definitions`, `Anti-Inflation & Evidence Standard`, and triage rules below, and (5) read-only/ignore-board rules, no-worker-spawned-helpers rule, and 1-line notice format.
   - **Mandatory triage actions:**
     1. **Deduplicate & merge** overlapping findings (highest verified severity) and **tag every `Verified Findings` item with its canonical source lens(es)** (`Lens A`, `Lens B`, `Lens C`, `Lens D`) — listing all contributing active lenses when merged.
     2. **Resolve contradictions** against disk/spec into one unambiguous directive in `Cross-Lens Conflict Resolutions`.
     3. **Strict Evidence Gate** on every `Critical`/`Important` finding:
        - **Drop as verified false positive** *only* on contradicting disk evidence (cite file:line or command). Place **only** in `Dropped False Positives` (`Dropped FP: <fp>`); exclude from `Verified Findings` and `<c>`/`<i>`/`<m>`/`<n>`.
        - **Demote to `Medium`** *only* for stylistic preferences or missing concrete failure mode (with rationale). Keep in `Verified Findings` at `Medium` (`Medium: <m>`) **and** log in `Demoted Findings` (`Demoted: <d>`).
        - **Conservative default:** keep original severity when uncertain.
     4. Write `<scratch>/iter-<N>-merged-findings.md` with sections `Verified Findings`, `Cross-Lens Conflict Resolutions`, `Demoted Findings`, `Dropped False Positives`, and post ONLY the exact 1-line notice.
3. **Kill, read & spot-check merged output:** Kill `triage-i<N>` immediately, then read `<scratch>/iter-<N>-merged-findings.md` (still skipping raw lens files). Whenever `triage-i<N>` dropped or demoted a `Critical`/`Important` finding (especially if doing so retires a lens or yields post-triage `0/0`), spot-check its cited disk evidence/rationale against disk; if unsubstantiated, restore that finding to its original severity in `Verified Findings` (updating `<scratch>/iter-<N>-merged-findings.md` and counts before Step 2).

### Step 2: Evaluate Stop Condition

Update lens state from `<scratch>/iter-<N>-merged-findings.md` (or disk-verified fast-path `0/0`):

- For each `L` in Iteration `N`'s `active_lenses`: if `L` has **0 post-triage `Critical` and 0 post-triage `Important`** findings in `Verified Findings` (including dropped FP, demoted-to-`Medium`, or fast-path `0/0`), move `L` to `retired_lenses` (`Medium`/`Minor` alone do not keep a lens active). Otherwise add `L` to `failed_active_lenses` (for multi-lens findings, keep **all** cited active lenses).
- **Missing-source fallback:** If any verified `Critical`/`Important` finding omits a valid `Lens A`–`Lens D` tag, keep **all** Iteration `N` `active_lenses` in `failed_active_lenses` (never let active set become empty while `Critical + Important > 0`).

Evaluate strictly on **post-triage** `Critical`/`Important` counts:

- **If `Critical == 0` AND `Important == 0`:** STOP immediately (`PASSED`) without spawning `fixer-i<N>` (log `fixer skipped (post-triage 0/0)` if triage ran). Remaining `Medium`/`Minor` notes are acceptable; proceed to **Swarm Shutdown & Final Output**.
- **If `Critical > 0` OR `Important > 0`:** When `N >= 2`, run the anti-oscillation check comparing `<scratch>/iter-<N>-merged-findings.md` against all prior `<scratch>/iter-<1..N-1>-merged-findings.md` reports *before* spawning `fixer-i<N>`. If oscillating, halt and escalate immediately; else go to **Step 3**.

### Step 3: Auto-Fix ALL Verified Findings (Gemini Helium (High))

1. Spawn fresh `fixer-i<N>` (`workspace: "inherit"`, **Gemini Helium (High)**, fallback **Gemini Helium**) with: target plan (+ linked spec if any), `$ARGUMENTS` focus constraints, input `<scratch>/iter-<N>-merged-findings.md`, output `<scratch>/iter-<N>-fix-report.md`, the no-worker-spawned-helpers rule, and instructions:
   1. **Read before editing & fix every item in `Verified Findings`** (`Critical`, `Important`, `Medium`, `Minor`, including demoted-to-`Medium` items): inspect the full target plan and any referenced repo files on disk before applying edits, and do not defer items.
   2. Follow `Cross-Lens Conflict Resolutions`; treat `Dropped False Positives` as read-only audit history (never apply or count them in skipped FPs).
   3. Skip an item from `Verified Findings` **only** on concrete disk evidence of a false positive missed by triage; log evidence and count **only** those newly rejected items in `Skipped false positives: <y>`.
   4. **Preserve standalone completeness:** inline concrete values/types/signatures/paths/decisions; no delta phrasing ("updated per review", "as discussed"); keep cross-task contracts and verify commands synced.
   5. **Append a 4-row `Touched Lens Scopes` table** (`Lens`, `Status`: `TOUCHED` | `UNTOUCHED`, `Evidence / Reason`) at the end of `<scratch>/iter-<N>-fix-report.md`:

      | Lens | Mark `TOUCHED` when edits added, removed, or changed... |
      | --- | --- |
      | **Lens A** (Codebase & Tooling Truth) | File path, line range, symbol/export, import, package version/API claim, config/manifest key, CLI script, or verification command |
      | **Lens B** (Spec Coverage & Cross-Task Contracts) | Spec mapping, contract map, task `Interfaces` (`Consumes`/`Produces`), schema/type/signature/CLI flag/test assertion, dependency order, or file ownership |
      | **Lens C** (Project Guardrails & Repo Standards) | Code snippet, CSS/DOM/regex/export/re-export/formatting pattern, repo-rule reference, backward-compat contract, or guardrail-checked gate |
      | **Lens D** (Cold-Start Simulation & Edge Cases) | Task/step add/split/reorder, logic/control-flow/error/rollback change, new config/decision value, or wording that could create ambiguity |

      Pure wording polish, typos, formatting tidy-up, or clarifying an already-locked value → `UNTOUCHED`.
   6. Edit only the target plan (unless `$ARGUMENTS` authorizes linked docs), write `<scratch>/iter-<N>-fix-report.md`, and post only the 1-line completion notice.
2. After `fixer-i<N>` completes:
   - Read `<scratch>/iter-<N>-fix-report.md` and sanity-check the updated plan (standalone completeness, skipped-FP claims, `Touched Lens Scopes`).
   - **Unchanged-plan FP exit or Neon escalation:** If `fixer-i<N>` made zero plan edits (`Fixed: 0`) because it rejected every remaining `Critical`/`Important` item as a false positive:
     - If your disk sanity check **confirms** that evidence, kill `fixer-i<N>` and **STOP immediately (`PASSED`)** (recording those items in `Dropped False Positives` and logging `fixer verified 0/0 (all remaining Critical/Important rejected as FP)`) instead of re-running cold-start reviewers on an unchanged plan.
     - If your disk sanity check **rejects** any of those `Critical`/`Important` FP claims, kill `fixer-i<N>` and escalate to a fresh `fixer-i<N>-esc` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, fallback **Gemini 4 Neon**) with the same inputs plus the rejected-FP details, then evaluate its `<scratch>/iter-<N>-fix-report.md` (applying the `PASSED` exit if `fixer-i<N>-esc` also confirms `Fixed: 0` with valid disk evidence, else continuing below).
   - Build `touched_retired_lenses`: every lens in `retired_lenses` marked `TOUCHED`, **or** whose row is missing/malformed, **or** clearly hit during plan sanity check. Remove them from `retired_lenses` and record them as `Woken` (with short reason) for Iteration `N+1`.
   - Set `next_active = failed_active_lenses ∪ touched_retired_lenses`, assign `active_lenses = next_active`, and immediately kill `fixer-i<N>` (and `fixer-i<N>-esc` if spawned; keep `monitor` alive).
3. Loop back to **Step 1** for `active_lenses`.

### Safety Stop & Anti-Oscillation

Default cap: **10 iterations** (overridable via `$ARGUMENTS`). Stop, kill all workers (including `monitor`), and escalate if post-triage `Critical`/`Important` remain after max iterations, **or** if comparing `<scratch>/iter-<N>-merged-findings.md` against any prior iteration (`<scratch>/iter-<1..N-1>-merged-findings.md`) before `fixer-i<N>` shows the same issue reappearing or the same section pulled in conflicting directions across iterations (including after a retired lens wakes up) — even by different lenses.

## Swarm Shutdown & Final Output

1. Kill `monitor` and any remaining worker so zero active workers remain.
2. Output a concise summary with:
   - **Final Status:** `PASSED` (post-triage `0/0`, or fixer-verified `0/0` on unchanged plan) or `STOPPED` (max iterations / oscillation).
   - **Iteration Log:** Per round — `Active`, `Retired`, `Woken` (with reason), raw active-lens breakdown, post-triage counts (`Critical / Important / Medium / Minor`, `Demoted`, `Dropped FP`, or `triage skipped (fast-path 0/0)`), fixes applied (or `fixer skipped (post-triage 0/0)`), and rejected FPs with evidence.
   - **Accepted Remaining Notes:** Remaining `Medium`/`Minor` items from the final passing round — sourced from disk-verified active lens scratch reports on fast-path `0/0`, or strictly from `Verified Findings` (excluding `Dropped False Positives` and any newly fixer-rejected FPs) in `<scratch>/iter-<N>-merged-findings.md` on post-triage `0/0` or fixer-verified `0/0`.
   - **Dropped False Positives:** Items dropped by `triage-i<N>` (confirmed by coordinator spot-check) or newly rejected by `fixer-i<N>` / `fixer-i<N>-esc` with disk evidence (if any).
   - **Updated File:** Clickable link to the target plan.
   - **Next Step (`PASSED` only):** Suggest a **new independent session** (zero chat history, clean board) running:
     ```text
     /dev-kit:swarm-sdd <target-plan-path>
     ```
