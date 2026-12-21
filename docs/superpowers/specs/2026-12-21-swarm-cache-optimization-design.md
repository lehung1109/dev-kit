# Design: Quality-Preserving Inter-Agent Cache Reuse in `review-fix-plan` & `swarm-sdd`

**Date:** 2026-12-21  
**Target Repository:** `dev-kit` (`skills/review-fix-plan/SKILL.md`, `skills/review-fix-plan/references/reviewer-rubric.md`, `skills/swarm-sdd/SKILL.md`, `README.md`, `plugin.json`)  
**Change Size:** Small change

## 1. Intent & Why

Reduce redundant **Gemini 4 Neon (High)** prefill tokens and repeated `read_file` turns across swarm agents in both `/dev-kit:review-fix-plan` and `/dev-kit:swarm-sdd` without compromising fresh-eyes isolation, Evidence Gate independence, or review rigor.

Today, both skills cold-start every reviewer worker:
- In `review-fix-plan`, all active parallel lens reviewers (`rev-i<N>-lens-a..d`, up to 4× **Gemini 4 Neon (High)**) independently read the same target plan, linked spec, rubric, and repo rules in divergent tool-call orders, sharing zero conversation prefix.
- In `swarm-sdd`, `rev-task-<N>` and `final-reviewer` (**Gemini 4 Neon (High)**) are kept alive in `waiting` state while fixes run, yet scoped re-reviews spawn brand-new cold-start `rerev-task-<N>-r<R>` and `final-rereviewer` workers that must re-read the entire conventions card, brief, diff context, and findings.

## 2. Goals, Non-Goals & Anti-Goals

- **Goals:**
  - In `review-fix-plan`, introduce a strictly neutral read-only context primer (`ctx-i<N>`, **Gemini 4 Neon (High)**) whenever `active_lenses.length >= 2`, then fork all active lenses in parallel (`fork: "ctx-i<N>"`) so they share an identical same-model conversation prefix for implicit KV cache reuse and skip redundant initial file-read turns.
  - In `swarm-sdd`, resume `@rev-task-<N>` for scoped re-reviews in **fix rounds 1–2** (mirroring `@impl-task-<N>` resume cadence) and resume `@final-reviewer` for **Wave 1** scoped re-review, resetting to fresh cold-start reviewers (`rerev-task-<N>-r<R>` on rounds 3–5, `final-rereviewer-w2` on Wave 2) when escalation triggers.
  - Provide clean automatic cold-start fallbacks if `ctx-i<N>`/`fork` fails or a resumed reviewer is unavailable.
  - Sync `README.md` and bump `plugin.json` from `1.17.0` to `1.18.0`, passing `node scripts/validate-devkit.mjs` and `agy plugin validate --strict .`.
- **Non-Goals:**
  - Adding a long-lived `impl-base` / `rev-base` worker across tasks in `swarm-sdd` (low token ROI relative to lifecycle complexity).
  - Changing strict model pinning, `workspace: "inherit"`, no-worker-spawned-helpers, board hygiene, Evidence Gate (`triage-i<N>`), or SDD's 2-wave final-review cap.
  - Modifying `rules/AGENTS.md` or `scripts/validate-devkit.mjs`.
- **Anti-Goals (Quality Guardrails):**
  - Never `fork: "coordinator"` (leaks orchestration history and prior findings).
  - Never fork across different models (Helium ↔ Neon gives zero KV cache hit and contaminates reasoning style).
  - Never fork `fixer-i<N>` from `triage-i<N>` (leaks dropped false positives and breaks triage/fixer independence).
  - Never reuse or fork reviewers across iterations in `review-fix-plan` (`Iter N` → `Iter N+1`) or implementers across different tasks in `swarm-sdd`.
  - Never allow `ctx-i<N>` to summarize, evaluate, critique, or read repo source files beyond the exact shared static corpus.
  - Never keep resuming the same reviewer on stuck loops (rounds 3–5 or Wave 2).

## 3. Constraints

- Manual-only invocation (`disable-model-invocation: true`), native `swarm` tool only (never `invoke_subagent`), `workspace: "inherit"` on every `swarm` `action: "add"`.
- Maintain all required model strings validated by `scripts/validate-devkit.mjs` (`Gemini 4 Neon (High)`, `Gemini Helium (High)`, `Gemini Helium (Low)`) and zero retired model terms.
- Pass `node scripts/validate-devkit.mjs` and `agy plugin validate --strict .`.

## 4. Approaches Considered

1. **Approach 1 — High-ROI, Zero-Bloat (`ctx-i<N>` fork in `review-fix-plan` + rounds 1–2 / Wave 1 reviewer resume in `swarm-sdd`) (Picked):**
   - *How:* Target the two largest **Gemini 4 Neon (High)** redundant prefill hotspots while keeping zero long-lived base workers and resetting to fresh cold-start reviewers on all escalation rounds.
   - *Trade-off:* Adds 1 lightweight read-only turn (`ctx-i<N>`) before parallel lenses when `active_lenses.length >= 2` (roughly wall-clock neutral because all forked lenses skip their initial read turn), with zero fresh-eyes loss and minimal protocol complexity.
2. **Approach 2 — Full Cache (Approach 1 + persistent `impl-base` worker in `swarm-sdd`):**
   - *Trade-off:* Saves 1 `read_file` turn per task implementer on ~1.2k–1.5k tokens (`project-conventions.md` + `implementer-guardrails.md`), but adds a long-lived base worker to track, invalidate if conventions change, and clean up for small token savings.
3. **Approach 3 — `swarm-sdd` reviewer resume only (no `ctx-i<N>` primer in `review-fix-plan`):**
   - *Trade-off:* Zero extra hop in `review-fix-plan`, but leaves the 4× Neon High plan+spec+rubric cold prefill on Iteration 1 untouched.

**Selection:** User picked **Approach 1**.

## 5. Decided Design & Cross-Cutting Contracts

### 5.1 `review-fix-plan`: Neutral Context Primer (`ctx-i<N>`) & Parallel Lens Fork

- **Activation rule:**
  - When `active_lenses.length >= 2` (all 4 lenses on Iteration 1; 2–4 active lenses on Iteration 2+): spawn `ctx-i<N>` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, fallback **Gemini 4 Neon** — identical to the lens reviewers).
  - When `active_lenses.length == 1`: skip `ctx-i<N>` and spawn the single `rev-i<N>-lens-<x>` cold-start directly without `fork`.
- **Primer contract (`ctx-i<N>`):**
  - Strictly **read-only** on the repo and **strictly neutral** (zero review, zero summary, zero commentary, zero opinions, no reading additional repo source files, ignore prior board posts, no worker-spawned helpers).
  - Reads **only** the exact shared static corpus for Iteration `N` in parallel:
    1. Target plan file
    2. Linked spec file (if any)
    3. Resolved absolute path `<refs>/reviewer-rubric.md`
    4. Concrete on-disk active repo rules/skills files noted in Target Resolution #2 (skipping already-injected global rules without a repo file to read)
  - Posts **only** this exact 1-line notice and waits:
    `@coordinator Ready. Loaded <k> shared files for Iteration <N>.`
- **Forked lens dispatch (`rev-i<N>-lens-a..d`):**
  - Once `ctx-i<N>` reports `Ready`, spawn all `active_lenses` simultaneously via `swarm` `action: "add"` with `fork: "ctx-i<N>"`, `workspace: "inherit"`, and the exact same **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**) model.
  - Each forked brief notes that the shared corpus (plan, linked spec, rubric, active repo rules) is already preloaded in context — proceed directly to independent codebase/disk verification for the assigned lens without re-reading unchanged preloaded files unless verifying truncated sections.
  - Update `skills/review-fix-plan/references/reviewer-rubric.md` with a 1-sentence note that preloaded `ctx-i<N>` content does not need to be re-read.
- **Isolation, cleanup & fallback (my call):**
  - Never fork `triage-i<N>`, `fixer-i<N>`, `fixer-i<N>-esc`, or any Iteration `N+1` worker from `ctx-i<N>`.
  - Kill `ctx-i<N>` together with all active `rev-i<N>-lens-*` workers immediately upon Step 1 completion, then run the pre-Step-1 baseline `git status --porcelain` + target plan hash check (catches any unintended write by either `ctx-i<N>` or lenses).
  - **Fallback:** If `ctx-i<N>` fails, deviates from read-only neutrality, or `swarm` rejects `fork`, kill `ctx-i<N>`, verify clean working tree against baseline, and spawn the active `rev-i<N>-lens-*` cold-start without `fork` (log fallback in Iteration Log).

### 5.2 `swarm-sdd`: Scoped Re-Review Resume (Rounds 1–2 & Wave 1) + Fresh Escalation (Rounds 3–5 & Wave 2)

- **Per-task reviewer lifecycle:**
  - **Initial review:** Spawn fresh `rev-task-<N>` (**Gemini 4 Neon (High)**, fallback **Gemini 4 Neon**) and keep it alive in `waiting` while the task is open.
  - **Fix rounds 1–2 scoped re-review:** Resume `@rev-task-<N>` via a concise board `@mention` passing file paths only: the new scoped fix-round review package (`FIX_BASE..HEAD`), updated `<workspace>/task-<N>-report.md`, and `<workspace>/task-<N>-fix-r<R>.md`, instructing it to follow SDD's `re-review-prompt.md` scoped re-review contract and verify modified lines against the new diff/files on disk (never relying on pre-fix file contents from earlier turns).
  - **Fix rounds 3–5 scoped re-review:** Kill `rev-task-<N>` (on round 3) or prior `rerev-task-<N>-r<R-1>` (on rounds 4–5) and spawn a fresh cold-start `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**) alongside the escalated fresh `impl-task-<N>-r<R>`.
  - **Fallback (my call):** If `@rev-task-<N>` is unavailable or unresponsive during rounds 1–2, kill it (if listed) and spawn fresh `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**).
- **Final whole-branch reviewer lifecycle:**
  - **Initial final review:** Spawn fresh `final-reviewer` (**Gemini 4 Neon (High)**) and keep it alive in `waiting` if Wave 1 runs.
  - **Wave 1 scoped re-review:** After Wave 1's `final-fixer` (or `final-fixer-esc`) completes, resume `@final-reviewer` via a concise board `@mention` with the Wave 1 scoped review package (`FIX_BASE..HEAD`), `<workspace>/final-fix-w1.md`, and the Wave 1 fix report, following SDD's `re-review-prompt.md` scoped re-review contract and verifying against the new diff/disk state (fallback to fresh `final-rereviewer` on Neon High if `@final-reviewer` is unavailable).
  - **Wave 2 scoped re-review:** If unresolved Critical/Important findings remain after Wave 1, kill Wave 1's fixer (`final-fixer` or `final-fixer-esc`) and `final-reviewer` (or fallback `final-rereviewer`), spawn fresh `final-fixer-w2` (**Gemini 4 Neon (High)**), and verify with fresh cold-start `final-rereviewer-w2` (**Gemini 4 Neon (High)**). Hard cap remains 2 waves.
- **Roster & cleanup:**
  - Update the `swarm-sdd` roster table and cleanup list to reflect resumed `rev-task-<N>` (rounds 1–2), fresh `rerev-task-<N>-r<R>` (rounds 3–5 / fallback), resumed `final-reviewer` (Wave 1), and fresh `final-rereviewer-w2` (Wave 2, plus fallback `final-rereviewer`).

### 5.3 Documentation & Version

- Update frontmatter descriptions and body sections of `skills/review-fix-plan/SKILL.md` and `skills/swarm-sdd/SKILL.md`, plus `skills/review-fix-plan/references/reviewer-rubric.md` and `README.md`.
- Bump `plugin.json` `"version"` from `"1.17.0"` to `"1.18.0"`.

## 6. Left to the Builder

- Exact prose wording and table formatting in the two `SKILL.md` files, `reviewer-rubric.md`, and `README.md`.
- Running `node scripts/validate-devkit.mjs`, `agy plugin validate --strict .`, and reviewing `git diff` after implementation.
