# Swarm Inter-Agent Cache Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add quality-preserving **Gemini 4 Neon (High)** cache reuse to `/dev-kit:review-fix-plan` (neutral `ctx-i<N>` context primer + parallel lens `fork`) and `/dev-kit:swarm-sdd` (resumed `@rev-task-<N>` on fix rounds 1–2 and `@final-reviewer` on Wave 1, with fresh cold-start reviewers on escalation rounds 3–5 and Wave 2), sync `README.md`, and bump `plugin.json` to `1.18.0`.

**Architecture:** Both optimizations preserve strict fresh-eyes isolation and existing model pinning. In `review-fix-plan`, a read-only zero-commentary `ctx-i<N>` worker loads the shared Iteration `N` static corpus once whenever `active_lenses.length >= 2`, then all active lenses fork it in parallel (`fork: "ctx-i<N>"`) and `ctx-i<N>` is killed with them at the end of Step 1. In `swarm-sdd`, the already-live `rev-task-<N>` and `final-reviewer` workers are resumed for initial scoped re-reviews (rounds 1–2 / Wave 1) with mandatory fresh-diff disk verification, then killed and replaced by cold-start `rerev-task-<N>-r<R>` / `final-rereviewer-w2` on escalation rounds (rounds 3–5 / Wave 2).

**Tech Stack:** Antigravity CLI (`agy`) plugin manifest (`plugin.json`), Markdown skill & reference definitions (`skills/*`), Node.js validator (`scripts/validate-devkit.mjs`), Windows PowerShell verification commands.

**Spec:** `docs/superpowers/specs/2026-12-21-swarm-cache-optimization-design.md`

## Global Constraints

- Manual-only invocation (`disable-model-invocation: true`) remains unchanged in both `skills/review-fix-plan/SKILL.md` and `skills/swarm-sdd/SKILL.md`.
- Mandatory `swarm` tool dispatch (`title`, `models`, `add`, `kill`); never fall back to `invoke_subagent`.
- Every `swarm` `action: "add"` call must explicitly pass `model` and `workspace: "inherit"`.
- Strict model pinning remains unchanged:
  - `monitor` → **Gemini Helium (Low if available, else Gemini Helium)**
  - `ctx-i<N>`, `rev-i<N>-lens-a..d`, `fixer-i<N>-esc`, `rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`, `final-rereviewer-w2`, `impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`, `final-fixer-w2` → **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**)
  - `triage-i<N>`, `fixer-i<N>`, `impl-task-<N>`, `final-fixer` → **Gemini Helium (High if available, else Gemini Helium)**
- No worker-spawned helpers rule, file-based handoffs, and clean public-board hygiene remain mandatory on every worker (including `ctx-i<N>`).
- Never `fork: "coordinator"`, never fork across different models, never fork `fixer-i<N>` from `triage-i<N>`, never reuse/fork reviewers across `review-fix-plan` iterations, and never reuse/fork implementers across `swarm-sdd` tasks.
- Only touch `skills/review-fix-plan/SKILL.md`, `skills/review-fix-plan/references/reviewer-rubric.md`, `skills/swarm-sdd/SKILL.md`, `README.md`, and `plugin.json` (do not modify `rules/AGENTS.md` or `scripts/validate-devkit.mjs`).
- Verification gates: both `node scripts/validate-devkit.mjs` and `agy plugin validate --strict .` must exit `0`.

## Consolidated Contract Map

| Contract | Exact Value |
|---|---|
| `review-fix-plan` primer roster name & model | `ctx-i<N>` — **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**), `workspace: "inherit"` |
| `ctx-i<N>` activation threshold | Spawn **only** when `active_lenses.length >= 2`; when `active_lenses.length == 1`, skip `ctx-i<N>` and spawn that single lens cold-start without `fork` |
| `ctx-i<N>` shared corpus | Target plan, linked spec (if any), `<refs>/reviewer-rubric.md`, and concrete on-disk active repo rules/skills files from Target Resolution #2 |
| `ctx-i<N>` 1-line completion notice | `@coordinator Ready. Loaded <k> shared files for Iteration <N>.` |
| Forked lens spawn contract | Simultaneous `swarm` `action: "add"` with `fork: "ctx-i<N>"`, `workspace: "inherit"`, and exact same **Gemini 4 Neon (High)** model |
| `ctx-i<N>` cleanup & fallback | Kill `ctx-i<N>` together with all active `rev-i<N>-lens-*` upon Step 1 completion, then run pre-Step-1 baseline check; if `ctx-i<N>` fails/deviates or `fork` fails, kill `ctx-i<N>`, verify baseline, and fall back to cold-start `rev-i<N>-lens-*` (log in Iteration Log) |
| `swarm-sdd` per-task reviewer cadence | Initial review: fresh `rev-task-<N>` (Neon High); fix rounds 1–2: resume `@rev-task-<N>` (fallback: fresh `rerev-task-<N>-r<R>`); fix rounds 3–5: kill `rev-task-<N>` / prior `rerev-task-<N>-r<R-1>` and spawn fresh `rerev-task-<N>-r<R>` (Neon High) |
| `swarm-sdd` final-review cadence | Initial review: fresh `final-reviewer` (Neon High); Wave 1 scoped re-review: resume `@final-reviewer` (fallback: fresh `final-rereviewer`); Wave 2 scoped re-review: kill `final-reviewer` (or fallback `final-rereviewer`) and spawn fresh `final-rereviewer-w2` (Neon High); hard cap = 2 waves |
| Resumed reviewer freshness rule | Must read the new `FIX_BASE..HEAD` review package + updated report/findings paths and verify modified lines on disk — never rely on pre-fix file contents from earlier turns |
| Target plugin version | `1.18.0` (bumped from `1.17.0`) |

## Review Focus

1. **Single active lens on Iteration `N >= 2` (`active_lenses.length == 1`):** `review-fix-plan` must skip `ctx-i<N>` and spawn that single reviewer cold-start directly so no extra hop is wasted. (Pinned in Task 1 Steps 1–2.)
2. **`ctx-i<N>` failure, commentary leak, repo write, or unsupported `fork`:** Coordinator kills `ctx-i<N>`, verifies/reverts working tree against the pre-Step-1 baseline, and cleanly falls back to cold-start `rev-i<N>-lens-*` without stalling, noting the fallback in the Iteration Log. (Pinned in Task 1 Steps 1–2.)
3. **Cross-role or cross-iteration fork leakage in `review-fix-plan`:** `triage-i<N>`, `fixer-i<N>`, `fixer-i<N>-esc`, and Iteration `N+1` workers must never fork `ctx-i<N>` or each other; `ctx-i<N>` is killed at the end of Step 1. (Pinned in Task 1 Steps 1–2.)
4. **Stale context or unavailable reviewer on resumed `swarm-sdd` re-review (rounds 1–2 / Wave 1):** Board `@mention` passes only file paths (`FIX_BASE..HEAD` review package, updated report, findings file), explicitly requires re-reading modified lines on disk instead of trusting pre-fix turns, and falls back to fresh `rerev-task-<N>-r<R>` / `final-rereviewer` if the live reviewer is unavailable. (Pinned in Task 2 Steps 1–2.)
5. **Stuck-loop reviewer fixation (rounds 3–5 / Wave 2):** `swarm-sdd` must kill `rev-task-<N>` before round 3 and `final-reviewer` before Wave 2, spawning fresh cold-start `rerev-task-<N>-r<R>` and `final-rereviewer-w2` so both implementer/fixer and reviewer reset with fresh eyes. (Pinned in Task 2 Steps 1–2.)

---

### Task 1: Add Neutral Context Primer (`ctx-i<N>`) & Parallel Lens Fork to `review-fix-plan`

**Files:**
- Modify: `skills/review-fix-plan/SKILL.md`
- Modify: `skills/review-fix-plan/references/reviewer-rubric.md`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-12-21-swarm-cache-optimization-design.md` (Section 5.1) and existing `skills/review-fix-plan/SKILL.md` + `skills/review-fix-plan/references/reviewer-rubric.md`.
- Produces: Updated `skills/review-fix-plan/SKILL.md` and `skills/review-fix-plan/references/reviewer-rubric.md` implementing `ctx-i<N>` + parallel `fork` when `active_lenses.length >= 2` with automatic cold-start fallback; Task 3 summarizes this in `README.md`.

- [ ] **Step 1: Update `skills/review-fix-plan/SKILL.md` and `skills/review-fix-plan/references/reviewer-rubric.md`**

In `skills/review-fix-plan/SKILL.md`:
1. **YAML frontmatter `description`:** Briefly note that multi-lens rounds share a neutral read-only context primer (`ctx-i<N>`) forked to parallel reviewers on **Gemini 4 Neon (High)**.
2. **Roster table (`## Swarm Activation & Strict Model Pinning`):**
   - Add a row for `Neutral context primer (only when active_lenses >= 2)` → `ctx-i<N>` → **Gemini 4 Neon (High)** directly above the active parallel lens reviewers row.
   - In **Non-negotiable rules**, include `ctx-i<N>` in the "never downgrade below **Gemini 4 Neon (High)**" clause, and add an explicit anti-leak fork rule: *never `fork: "coordinator"`, never fork across different models, and never fork `triage-i<N>`, `fixer-i<N>`, `fixer-i<N>-esc`, or Iteration `N+1` workers from `ctx-i<N>`*.
3. **`### Step 1: Independent Fresh Active-Lens Review (Gemini 4 Neon (High))`:**
   - Keep #1 (snapshot baseline `git status --porcelain` and target plan hash/mtime).
   - Add **Context primer (`ctx-i<N>`, only when `active_lenses.length >= 2`):**
     - Spawn `ctx-i<N>` (`workspace: "inherit"`, **Gemini 4 Neon (High)**, fallback **Gemini 4 Neon** — identical to the lens reviewers) with **only** the paths of the shared static corpus for Iteration `N` (target plan, linked spec if any, `<refs>/reviewer-rubric.md`, and concrete on-disk active repo rules/skills files from Target Resolution #2, skipping already-injected global rules with no repo file to read).
     - Mandate strict read-only & zero-commentary neutrality: read those shared files in parallel via `read_file`; do **not** review, summarize, interpret, flag issues, or read any other repo source files; ignore prior board posts; include the no-worker-spawned-helpers rule; post **only** `@coordinator Ready. Loaded <k> shared files for Iteration <N>.` and wait.
     - When `active_lenses.length == 1`, skip `ctx-i<N>` and spawn that single active lens directly cold-start without `fork`.
   - **Spawn active lenses:**
     - When `ctx-i<N>` reports `Ready`, spawn all `active_lenses` simultaneously via `swarm` `action: "add"` with `fork: "ctx-i<N>"`, `workspace: "inherit"`, and the exact same **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**) model.
     - Update the reviewer brief item list so forked lenses are told the shared corpus (target plan, linked spec if any, `<refs>/reviewer-rubric.md`, and on-disk active repo rules) is already preloaded in their forked context (do not re-read unchanged preloaded files unless verifying truncated sections; proceed directly to independent codebase/disk verification for the assigned lens), while single-lens cold-start briefs continue passing all paths explicitly.
     - Add explicit **fallback**: if `ctx-i<N>` fails, deviates from read-only neutrality, or `swarm` rejects `fork`, kill `ctx-i<N>` (if alive), verify/revert the working tree against the pre-Step-1 baseline, and spawn active `rev-i<N>-lens-*` cold-start without `fork` (recording the fallback in the Iteration Log).
   - **Cleanup & baseline check:** Kill `ctx-i<N>` (if spawned) together with all spawned active reviewers immediately upon Step 1 completion, then verify `git status --porcelain` and the target plan hash still match the pre-Step-1 baseline (catching any unintended mutation by `ctx-i<N>` or any lens).
4. **`## Swarm Shutdown & Final Output`:** Mention noting any `ctx-i<N>` cold-start fallback (if it occurred) in the Iteration Log.

In `skills/review-fix-plan/references/reviewer-rubric.md`:
- Update line 3 (`Read this file before inspecting the plan.`) to note that when a lens reviewer is forked from `ctx-i<N>` with this file already preloaded in context, it should use the preloaded content directly without re-reading it.

- [ ] **Step 2: Validate plugin and run contract checks for Task 1**

Run from repository root:

```powershell
node scripts/validate-devkit.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
agy plugin validate --strict .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$skill = Get-Content -Raw -Encoding UTF8 'skills/review-fix-plan/SKILL.md'
$rubric = Get-Content -Raw -Encoding UTF8 'skills/review-fix-plan/references/reviewer-rubric.md'
$requiredSkill = @(
  'ctx-i<N>',
  'fork: "ctx-i<N>"',
  'active_lenses.length >= 2',
  'active_lenses.length == 1',
  '@coordinator Ready. Loaded <k> shared files for Iteration <N>.',
  'fork: "coordinator"',
  'cold-start',
  'triage-i<N>',
  'fixer-i<N>-esc'
)
$missing = @($requiredSkill | Where-Object { -not $skill.Contains($_) })
if ($missing.Count -gt 0) {
  Write-Error "review-fix-plan SKILL.md missing: $($missing -join ', ')"
  exit 1
}
if (-not $rubric.Contains('ctx-i<N>')) {
  Write-Error 'reviewer-rubric.md missing ctx-i<N> preload note'
  exit 1
}
Write-Host 'Task 1 review-fix-plan contract check PASSED'
```

Expected: `dev-kit validation passed`, `✔ Validation passed`, and `Task 1 review-fix-plan contract check PASSED`.

- [ ] **Step 3: Commit Task 1**

```powershell
git add -- 'skills/review-fix-plan/SKILL.md' 'skills/review-fix-plan/references/reviewer-rubric.md'
git commit -m 'feat(review-fix-plan): add neutral ctx-i<N> primer and parallel lens fork' -- 'skills/review-fix-plan/SKILL.md' 'skills/review-fix-plan/references/reviewer-rubric.md'
```

---

### Task 2: Resume Scoped Reviewers on Rounds 1–2 & Wave 1 in `swarm-sdd`

**Files:**
- Modify: `skills/swarm-sdd/SKILL.md`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-12-21-swarm-cache-optimization-design.md` (Section 5.2) and existing `skills/swarm-sdd/SKILL.md`.
- Produces: Updated `skills/swarm-sdd/SKILL.md` resuming `@rev-task-<N>` (rounds 1–2) and `@final-reviewer` (Wave 1) while resetting to fresh cold-start reviewers on rounds 3–5 and Wave 2; Task 3 summarizes this in `README.md`.

- [ ] **Step 1: Update `skills/swarm-sdd/SKILL.md` for rounds 1–2 & Wave 1 reviewer resume**

Update these exact sections while preserving strict model pinning, `workspace: "inherit"`, Project Conventions Card, Implementer Guardrails, 2-wave final-review hard cap, and no-worker-spawned-helpers:

1. **YAML frontmatter `description`:** Briefly note that reviewers stay pinned to **Gemini 4 Neon (High)** with resumed scoped re-reviews on rounds 1–2 / Wave 1 and fresh cold-start reviewers on escalation rounds 3–5 / Wave 2.
2. **Roster table (`## Swarm Activation & Strict Model Pinning`):**
   - Update `Task reviewer` row to: `Task reviewer (initial & scoped re-review rounds 1–2 resume)` → `rev-task-<N>` → **Gemini 4 Neon (High)**.
   - Update `Task scoped re-reviewer` row to: `Task scoped re-reviewer (fresh replacement, fix rounds 3–5 or rounds 1–2 fallback)` → `rerev-task-<N>-r<R>` → **Gemini 4 Neon (High)**.
   - Update `Final whole-branch reviewer` row to: `Final whole-branch reviewer (initial & Wave 1 scoped re-review resume)` → `final-reviewer` → **Gemini 4 Neon (High)**.
   - Update `Final-review scoped re-reviewer` row to: `Final-review scoped re-reviewer (Wave 2 fresh, or Wave 1 fallback)` → `final-rereviewer-w2` (fallback: `final-rereviewer`) → **Gemini 4 Neon (High)**.
   - Keep **Non-negotiable rules** intact (never downgrade reviewers or escalated workers below **Gemini 4 Neon (High)**, never `fork: "coordinator"` or fork across different models / different tasks).
3. **`## Swarm Worker Lifecycle & Guardrails`:**
   - **Per-task fresh spawns:** Keep spawning brand-new `impl-task-<N>` and `rev-task-<N>` per task (never reuse task workers across *different* tasks; keep `rev-task-<N>` in `waiting` while the task's fix rounds 1–2 may need it).
   - **Re-reviews & final review wave (hard cap: 2 waves, overriding SDD's 1-wave rule):**
     - **Task fix rounds 1–2 scoped re-review:** Resume `@rev-task-<N>` via a concise board `@mention` referencing file paths only — the new scoped fix-round review package (`FIX_BASE..HEAD`), updated `<workspace>/task-<N>-report.md`, and `<workspace>/task-<N>-fix-r<R>.md` — instructing it to follow SDD's `re-review-prompt.md` scoped re-review contract and verify modified lines against the new diff/files on disk (never relying on pre-fix file contents from earlier turns). If `@rev-task-<N>` is unavailable/unresponsive, kill it (if listed) and fall back to spawning a fresh `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**).
     - **Task fix rounds 3–5 scoped re-review:** Kill `rev-task-<N>` (on round 3) or prior `rerev-task-<N>-r<R-1>` (on rounds 4–5) and spawn a fresh cold-start `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**) alongside the escalated fresh `impl-task-<N>-r<R>`.
     - **Final whole-branch review:** Spawn fresh `final-reviewer` (**Gemini 4 Neon (High)**, passing `<workspace>/project-conventions.md`) and keep it alive in `waiting` if findings trigger Wave 1.
     - **Wave 1:** After `final-fixer` (or `final-fixer-esc`) finishes Wave 1, resume `@final-reviewer` via a concise board `@mention` referencing file paths only — the Wave 1 scoped review package (`FIX_BASE..HEAD`), `<workspace>/final-fix-w1.md`, and the Wave 1 fix report — following SDD's `re-review-prompt.md` scoped re-review contract and verifying modified lines against the new diff/files on disk (never relying on pre-fix file contents). If `@final-reviewer` is unavailable/unresponsive, kill it (if listed) and fall back to fresh `final-rereviewer` (**Gemini 4 Neon (High)**).
     - **Wave 2 (final wave):** If Wave 1 still leaves unresolved Critical/Important findings, kill Wave 1's fixer (`final-fixer` or `final-fixer-esc`) **and** kill `final-reviewer` (or fallback `final-rereviewer`), write remaining open findings to `<workspace>/final-fix-w2.md`, spawn fresh `final-fixer-w2` (**Gemini 4 Neon (High)**), and verify with fresh cold-start `final-rereviewer-w2` (**Gemini 4 Neon (High)**).
     - Keep **Cap exit** and **Worker cleanup** intact (killing every spawned task worker on task completion and `monitor` + all spawned final-review workers before `superpowers:finishing-a-development-branch`).

- [ ] **Step 2: Validate plugin and run contract checks for Task 2**

Run from repository root:

```powershell
node scripts/validate-devkit.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
agy plugin validate --strict .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$sdd = Get-Content -Raw -Encoding UTF8 'skills/swarm-sdd/SKILL.md'
$requiredSdd = @(
  'scoped re-review rounds 1–2 resume',
  '@rev-task-<N>',
  '@final-reviewer',
  'FIX_BASE..HEAD',
  're-review-prompt.md',
  'pre-fix file contents',
  'rerev-task-<N>-r<R>',
  'final-rereviewer-w2',
  'final-rereviewer'
)
$missing = @($requiredSdd | Where-Object { -not $sdd.Contains($_) })
$stale = @(
  'Spawn a fresh `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**) for every fix-loop re-review.'
) | Where-Object { $sdd.Contains($_) }
$stale = @($stale)
if ($missing.Count -gt 0 -or $stale.Count -gt 0) {
  Write-Error "swarm-sdd SKILL.md Missing: $($missing -join ', ') | Stale: $($stale -join ', ')"
  exit 1
}
Write-Host 'Task 2 swarm-sdd contract check PASSED'
```

Expected: `dev-kit validation passed`, `✔ Validation passed`, and `Task 2 swarm-sdd contract check PASSED`.

- [ ] **Step 3: Commit Task 2**

```powershell
git add -- 'skills/swarm-sdd/SKILL.md'
git commit -m 'feat(swarm-sdd): resume scoped reviewers on rounds 1-2 and final Wave 1' -- 'skills/swarm-sdd/SKILL.md'
```

---

### Task 3: Sync `README.md` and Bump `plugin.json` to `1.18.0`

**Files:**
- Modify: `README.md`
- Modify: `plugin.json`

**Interfaces:**
- Consumes: Finalized cache-reuse behavior from Task 1 (`skills/review-fix-plan/SKILL.md`) and Task 2 (`skills/swarm-sdd/SKILL.md`).
- Produces: Synchronized `README.md` documentation and release version `1.18.0` in `plugin.json`.

- [ ] **Step 1: Update `README.md` and bump `plugin.json` version**

In `README.md`:
- In `## What's Included` and `### Review and Fix an Implementation Plan`, concisely mention the neutral read-only context primer (`ctx-i<N>`) forked to parallel reviewers on multi-lens rounds (`>= 2` active lenses) for shared-prefix reuse on **Gemini 4 Neon (High)**.
- In `## What's Included` and `### Execute a Plan with Swarm SDD`, concisely mention resuming `@rev-task-<N>` (fix rounds 1–2) and `@final-reviewer` (Wave 1) for scoped re-reviews while resetting to fresh cold-start reviewers on escalation rounds 3–5 and Wave 2.
- Leave all unrelated lines untouched.

In `plugin.json`:
- Bump `"version": "1.17.0"` → `"version": "1.18.0"`.

- [ ] **Step 2: Run full plugin validation and sync checks**

Run from repository root:

```powershell
node scripts/validate-devkit.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
agy plugin validate --strict .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$manifest = Get-Content -Raw -Encoding UTF8 'plugin.json' | ConvertFrom-Json
if ($manifest.version -ne '1.18.0') {
  Write-Error "Expected version 1.18.0, got $($manifest.version)"
  exit 1
}
$readme = Get-Content -Raw -Encoding UTF8 'README.md'
if (-not ($readme.Contains('ctx-i<N>') -and $readme.Contains('Wave 1') -and $readme.Contains('rounds 1–2'))) {
  Write-Error 'README.md missing updated cache-reuse summaries'
  exit 1
}
Write-Host 'Task 3 README.md & plugin.json verification PASSED'
```

Expected: `dev-kit validation passed`, `✔ Validation passed`, and `Task 3 README.md & plugin.json verification PASSED`.

- [ ] **Step 3: Commit Task 3**

```powershell
git add -- 'README.md' 'plugin.json'
git commit -m 'docs(dev-kit): sync README and bump version to 1.18.0' -- 'README.md' 'plugin.json'
```

---

### Task 4: Whole-Branch Review, Push to Remote & Live Plugin Reinstall Verification

**Files:** None (verification, git push, and live `agy` plugin reinstall & installed-copy audit)

**Interfaces:**
- Consumes: Committed changes from Tasks 1–3 (`skills/review-fix-plan/SKILL.md`, `skills/review-fix-plan/references/reviewer-rubric.md`, `skills/swarm-sdd/SKILL.md`, `README.md`, `plugin.json` at `1.18.0`).
- Produces: Fresh whole-branch review sign-off, pushed `origin/main`, reinstalled `dev-kit` `1.18.0` in Antigravity CLI, byte-for-byte verified live installed files, and a quantitative token-savings measurement table computed from real repo plans, specs, and git diffs.

- [ ] **Step 1: Run a fresh whole-branch review against the spec and repo rules**

Dispatch a fresh read-only reviewer subagent on the full diff (`git diff 3b8dd3d..HEAD`) against `docs/superpowers/specs/2026-12-21-swarm-cache-optimization-design.md`, `rules/AGENTS.md`, and `superpowers:subagent-driven-development` (`references/fix-loop.md`, `references/final-review.md`) to check for any subtle contradiction, missing fallback, stale reference, or quality-guardrail regression. Fix any Critical/Important finding and re-run `node scripts/validate-devkit.mjs` + `agy plugin validate --strict .` before pushing.

- [ ] **Step 2: Push `main` to `origin`**

Run from repository root:

```powershell
git push origin main
```

Expected: Push succeeds cleanly to `https://github.com/lehung1109/dev-kit.git` (`main`).

- [ ] **Step 3: Reinstall `dev-kit` plugin from GitHub and verify live installation**

Run from repository root:

```powershell
agy plugin install https://github.com/lehung1109/dev-kit
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
agy plugin list
```

Expected: Reinstall succeeds cleanly and `agy plugin list` reports `dev-kit` at version `1.18.0`.

- [ ] **Step 4: Run live installed-plugin validation and byte-for-byte sync check**

Run from repository root:

```powershell
$installed = Join-Path $env:USERPROFILE '.gemini\config\plugins\dev-kit'
agy plugin validate --strict $installed
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$files = @(
  'plugin.json',
  'README.md',
  'skills/review-fix-plan/SKILL.md',
  'skills/review-fix-plan/references/reviewer-rubric.md',
  'skills/swarm-sdd/SKILL.md'
)
foreach ($rel in $files) {
  $repoHash = (Get-FileHash -Algorithm SHA256 -Path $rel).Hash
  $instHash = (Get-FileHash -Algorithm SHA256 -Path (Join-Path $installed $rel)).Hash
  if ($repoHash -ne $instHash) {
    Write-Error "Mismatch between repo and installed plugin for $rel"
    exit 1
  }
}
Write-Host 'Live installed plugin validation & SHA-256 sync check PASSED'
```

Expected: `agy plugin validate --strict` exits `0` with `✔ Validation passed` on the live installed directory, and PowerShell prints `Live installed plugin validation & SHA-256 sync check PASSED`.

- [ ] **Step 5: Run quantitative token-savings measurement on real repo corpus & git diffs**

Run a deterministic Node.js measurement script (stored in the conversation scratch directory so the repo stays clean) against real files and real git diffs from this repository:

1. **`review-fix-plan` (`ctx-i<N>` + parallel `fork`):** Measure exact UTF-8 byte & character counts (and estimated tokens at `~4 chars/token`, explicitly labeled as estimates) of the actual shared static corpus across real plan+spec pairs in this repo (`docs/superpowers/specs/*.md` + `docs/superpowers/plans/*.md` + `docs/superpowers/archive/*` + `skills/review-fix-plan/references/reviewer-rubric.md` + `rules/AGENTS.md`). Compute:
   - Uncached **Gemini 4 Neon (High)** prefill tokens saved per multi-lens round: `(k - 1) × shared_corpus_tokens` for `k = 2, 3, 4` active lenses.
   - Effective billed input-token savings range (at 75% and 90% implicit cache discount) plus redundant `read_file` turns eliminated (`k - 1` turns/round).
   - Threshold check showing whether the shared corpus (plus typical system/tool prompt overhead) clears common implicit-cache minimum token thresholds (1,024 / 2,048 / 4,096 tokens).
2. **`swarm-sdd` (`@rev-task-<N>` rounds 1–2 resume & `@final-reviewer` Wave 1 resume):** Measure exact sizes of real task-sized commits (`git diff -U10 c311f9c~1..c311f9c`, `0eddc54~1..0eddc54`) and a multi-commit feature branch diff (`git diff -U10 ac9f797~1..HEAD`) plus a realistic conventions card (`~50 lines`), task brief, and report. Compute:
   - Uncached **Gemini 4 Neon (High)** prefill tokens avoided per resumed re-review round (rounds 1–2) and Wave 1 final re-review compared to cold-start `rerev-task-<N>-r<R>` / `final-rereviewer`.
   - Effective billed input-token savings range (75%–90% cache discount) and worker spawns eliminated (`1` per resumed round).

Report the exact measured table in the final summary (never fabricating numbers, clearly distinguishing measured bytes/estimated tokens from provider-billed live cache hits).


