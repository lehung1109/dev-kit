# Design: Selective Lens Rerun in `review-fix-plan`

**Date:** 2026-12-21  
**Target Repository:** `dev-kit` (`skills/review-fix-plan/SKILL.md`, `README.md`, `plugin.json`)  
**Change Size:** Small change

## 1. Intent & Why

Stop `/dev-kit:review-fix-plan` from needlessly re-spawning clean reviewer lenses on Iteration 2+ while preserving regression protection when a fix touches a previously passing lens's domain and keeping the independent read-only Evidence Gate (`triage-i<N>`) intact.

Previously, after Iteration 1 ran all 4 lenses (`A, B, C, D`), every subsequent iteration unconditionally re-spawned all 4 fresh reviewers even when some lenses had already reported zero actionable errors. Re-running a clean lens whose territory was untouched wastes workers and latency without adding signal.

## 2. Goals, Non-Goals & Anti-Goals

- **Goals:**
  - Run all 4 lenses (`A, B, C, D`) on Iteration 1, then retire any active lens that passes post-triage (`0 Critical / 0 Important`).
  - On Iteration `N+1`, spawn only lenses that still failed post-triage in Iteration `N` plus any retired lens whose scope `fixer-i<N>` actually touched.
  - Keep `triage-i<N>` as the independent read-only Evidence Gate (generalized to accept `1..4` active lens reports instead of hardcoding 4).
  - Preserve strict model pinning (**Gemini 4 Neon (High)** for reviewers, `triage-i<N>`, and `fixer-i<N>`; **Gemini 4 Neon (Low, else Gemini 4 Neon)** for `monitor`), `workspace: "inherit"`, no-worker-spawned-helpers, scratch-file handoffs, and 1-line public board notices.
  - Sync `README.md` and bump `plugin.json` from `1.14.0` to `1.15.0`, passing `agy plugin validate --strict .`.
- **Non-Goals:**
  - Skipping `triage-i<N>` when only 1 active lens reports raw `Critical`/`Important` findings (preserves the Evidence Gate invariant).
  - Changing `/dev-kit:swarm-sdd`, `rules/AGENTS.md`, or the 4 lens definitions/rubrics themselves.
  - Parallelizing plan fixers or introducing external `references/` files.
- **Anti-Goals:**
  - Silently missing a regression caused by `fixer-i<N>` editing a retired lens's scope (e.g., changing a path/command in Lens A's domain while fixing a Lens B contract bug).
  - Allowing a malformed `triage-i<N>` report or `fixer-i<N>` fix report to accidentally retire all lenses or skip a touched lens.

## 3. Constraints

- Manual-only invocation (`disable-model-invocation: true`), native `swarm` tool dispatch only (never `invoke_subagent`), `workspace: "inherit"` on every worker.
- Keep `skills/review-fix-plan/SKILL.md` self-contained and concise.
- Pass `agy plugin validate --strict .` in repository root.

## 4. Approaches Considered

1. **Approach A — Fixer-declared `Touched Lens Scopes` table + keep `triage-i<N>` (Picked):**
   - *How:* `fixer-i<N>` appends a compact 4-row `Touched Lens Scopes` table (`TOUCHED` / `UNTOUCHED` + concrete edit citation) to `<scratch>/iter-<N>-fix-report.md` (which the coordinator already reads in Step 3) against a fixed Lens A–D trigger table. `triage-i<N>` stays enabled whenever raw `Critical + Important > 0`, generalized to `1..4` active lens reports.
   - *Trade-off:* Eliminates redundant reviewer spawns with zero extra hops, preserves the read-only Evidence Gate, and keeps coordinator context lean. Minor risk of fixer misjudging blast radius is mitigated by explicit trigger criteria, conservative fallback on missing/malformed rows, and coordinator sanity-check.
2. **Approach B — Coordinator-only diff classification (no change to `fixer-i<N>` output):**
   - *Trade-off:* Doesn't rely on `fixer-i<N>` judging its own edit impact, but pushes full plan diffs into coordinator context every round and ties wake-up accuracy to whatever model runs the coordinator.
3. **Approach C — Approach A + skip `triage-i<N>` when only 1 active lens reports errors:**
   - *Trade-off:* Saves 1 extra worker hop on single-lens late rounds, but merges editor and Evidence Gate into `fixer-i<N>`, weakening the read-only Evidence Gate invariant and risking unnecessary edits for stylistic/false-positive findings.

**Selection:** User picked **Approach A**.

## 5. Decided Design & Cross-Cutting Contracts

### 5.1 Active vs. Retired Lens State Machine

- Initialize before Iteration 1: `active_lenses = [A, B, C, D]`, `retired_lenses = []`.
- **Clean/Retirement Criterion (User Decision):** An active lens `L` is retired at the end of Iteration `N` when it has **0 post-triage `Critical` and 0 post-triage `Important`** findings in `Verified Findings` (including when `triage-i<N>` dropped or demoted its findings to `Medium`, or when the raw `0/0` fast-path passed). `Medium`/`Minor` notes alone do **not** keep a lens active.
- **Selective Re-Invocation (User Decision):** On Iteration `N+1`, spawn only:
  `next_active = failed_active_lenses ∪ touched_retired_lenses`
- **Multi-lens & missing-source fallback (my call):**
  - If a verified `Critical`/`Important` finding cites multiple source lenses (e.g., `Lens A, Lens B`), all cited active lenses stay active.
  - If a verified `Critical`/`Important` finding omits a valid source lens tag, keep **all** Iteration `N` `active_lenses` active (never allow `next_active` to become empty while `Critical + Important > 0`).

### 5.2 Step 1 & Step 1.5 Generalization (`1..4` Active Lenses)

- **Step 1:** Spawn brand-new cold-start reviewers only for `active_lenses` (never reuse workers across iterations, never spawn retired lenses). Kill all spawned reviewers upon completion.
- **Step 1.5 fast-path:** Validate notices and scratch files on disk **only** for `active_lenses` of Iteration `N` (retired lenses have no `iter-<N>-lens-<x>.md` file).
- **Step 1.5 `triage-i<N>`:** Spawn whenever the fast-path does not pass, passing only the `active_lenses` scratch report paths (`1..4` files). Every item in `Verified Findings` must include explicit canonical source lens tag(s) (`Lens A` / `Lens B` / `Lens C` / `Lens D`) so the coordinator can update `active_lenses` and `retired_lenses` without reading raw lens reports.

### 5.3 Fixer `Touched Lens Scopes` Contract (`<scratch>/iter-<N>-fix-report.md`)

`fixer-i<N>` must end `<scratch>/iter-<N>-fix-report.md` with a 4-row `Touched Lens Scopes` table (`Lens`, `Status`: `TOUCHED` | `UNTOUCHED`, `Evidence / Reason`) evaluated against these triggers:

| Lens | Mark `TOUCHED` when edits added, removed, or changed... |
|---|---|
| **Lens A** (Codebase & Tooling Truth) | Any file path, line range, symbol/export name, import path, package version/API claim, config/manifest key, CLI script, or runnable verification command |
| **Lens B** (Spec Coverage & Cross-Task Contracts) | Any requirement/spec mapping, top-level contract map, task `Interfaces` (`Consumes`/`Produces`), schema/type/signature/CLI flag/test assertion, task dependency ordering, or file ownership |
| **Lens C** (Project Guardrails & Repo Standards) | Any code snippet, CSS/DOM/regex/module-export/re-export/formatting pattern, repo-rule reference, backward-compatibility contract, or guardrail-checked verification gate |
| **Lens D** (Cold-Start Simulation & Edge Cases) | Any task/step addition, split, or reorder, execution logic/control-flow/error-handling/rollback change, new config/decision value, or wording that could introduce implementer ambiguity |

- Pure wording polish, typo fixes, formatting tidy-up, or clarifying an already-locked value without touching any trigger above → `UNTOUCHED`.
- **Conservative wake-up fallback (my call):** If `Touched Lens Scopes` is missing, malformed, or omits a retired lens row, treat the missing/ambiguous retired lens as `TOUCHED`. Coordinator may also add a retired lens to `touched_retired_lenses` if its Step 3 plan sanity check clearly sees a trigger hit.

### 5.4 Reporting, Docs & Version

- **Iteration Log (my call):** Record per round which lenses ran (`Active`), which stayed retired (`Retired`), and which retired lenses woke up (`Woken`) with short reason, alongside raw active-lens breakdown, post-triage counts, fixes applied, and rejected false positives.
- **Accepted Remaining Notes:** Still sourced from the final passing iteration's `Verified Findings` (or active lens scratch files on fast-path `0/0`).
- **Docs & Version (my call):** Update `skills/review-fix-plan/SKILL.md` frontmatter description and `README.md` summaries; bump `plugin.json` `"version"` from `"1.14.0"` to `"1.15.0"`.

## 6. Left to the Builder

- Exact prose wording/layout inside `skills/review-fix-plan/SKILL.md` and `README.md`.
- Running `agy plugin validate --strict .` and checking `git diff` after implementation.
