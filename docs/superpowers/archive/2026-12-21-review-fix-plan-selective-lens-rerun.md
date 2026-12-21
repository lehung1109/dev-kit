# Selective Lens Rerun in `review-fix-plan` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Update `/dev-kit:review-fix-plan` so Iteration 1 runs all 4 orthogonal lenses (`A, B, C, D`) and Iteration 2+ selectively reruns only lenses with remaining post-triage `Critical`/`Important` findings plus retired lenses whose scope `fixer-i<N>` touched, keeping `triage-i<N>` intact as the read-only Evidence Gate, with synchronized `README.md` and `plugin.json` version `1.15.0`.

**Architecture:** Track `active_lenses` and `retired_lenses` across iterations in `skills/review-fix-plan/SKILL.md`. Generalize Step 1 and Step 1.5 (`triage-i<N>` + fast-path disk check) to operate on the `1..4` active lenses of each round, requiring canonical source-lens tags on `Verified Findings`. Add a 4-row `Touched Lens Scopes` trigger table to `fixer-i<N>`'s fix-report contract so the coordinator deterministically computes `next_active = failed_active_lenses ∪ touched_retired_lenses` before looping back to Step 1.

**Tech Stack:** Antigravity CLI (`agy`) plugin manifest (`plugin.json`), Markdown skill definition (`skills/review-fix-plan/SKILL.md`), Swarm orchestration contract, Windows PowerShell verification commands.

**Spec:** `docs/superpowers/specs/2026-12-21-review-fix-plan-selective-lens-rerun-design.md`

## Global Constraints

- Manual-only invocation (`disable-model-invocation: true`) remains unchanged in `skills/review-fix-plan/SKILL.md` frontmatter.
- Mandatory `swarm` tool dispatch (`title`, `models`, `add`, `kill`); never fall back to `invoke_subagent`.
- Every `swarm` `action: "add"` call must explicitly pass `model` and `workspace: "inherit"`.
- Strict model pinning remains unchanged from current `skills/review-fix-plan/SKILL.md`:
  - `monitor` → **Gemini 4 Neon (Low if available, else Gemini 4 Neon)**
  - `rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d` → **Gemini 4 Neon (High)**
  - `triage-i<N>` → **Gemini 4 Neon (High)**
  - `fixer-i<N>` → **Gemini 4 Neon (High)**
- Every worker brief includes the mandatory no-worker-spawned-helpers rule, file-based scratch handoff, and 1-line board completion notice format; reviewers and `triage-i<N>` stay strictly read-only on the repository and ignore prior board posts.
- Keep `triage-i<N>` enabled whenever raw `Critical + Important > 0`, even when only 1 active lens ran (do not skip the Evidence Gate).
- Only touch `skills/review-fix-plan/SKILL.md`, `README.md`, and `plugin.json` (do not modify `skills/swarm-sdd/SKILL.md` or `rules/AGENTS.md`).
- Plugin validation gate: `agy plugin validate --strict .` exits `0` with `Validation passed`.

## Consolidated Contract Map

| Contract | Exact Value |
|---|---|
| Initial lens state (before Iteration 1) | `active_lenses = [A, B, C, D]`, `retired_lenses = []` |
| Clean/retirement criterion | Post-triage `Critical == 0` AND `Important == 0` for findings citing that lens in `Verified Findings` (including dropped FP / demoted-to-`Medium`, or fast-path raw `0/0`) |
| Multi-lens & missing-source fallback | Multi-lens verified `Critical`/`Important` keeps ALL cited active lenses active; any verified `Critical`/`Important` missing a valid source lens tag keeps ALL Iteration `N` `active_lenses` active |
| Active-lens fast-path check | Checks notices and scratch files ONLY for Iteration `N`'s `active_lenses` (retired lenses have no `iter-<N>-lens-<x>.md`) |
| `triage-i<N>` input & source tags | Receives ONLY Iteration `N`'s active lens report paths (`1..4` files); every item in `Verified Findings` MUST cite canonical source lens tag(s) (`Lens A`, `Lens B`, `Lens C`, `Lens D`) |
| Fix report wake-up table | `Touched Lens Scopes` in `<scratch>/iter-<N>-fix-report.md`: 4 rows (`Lens`, `Status`: `TOUCHED` \| `UNTOUCHED`, `Evidence / Reason`) |
| Next-round active set | `next_active = failed_active_lenses ∪ touched_retired_lenses` (missing/malformed retired row → treat as `TOUCHED`; coordinator sanity-check may also add a triggered retired lens) |
| Step 1 heading | `### Step 1: Independent Fresh Active-Lens Review (Gemini 4 Neon (High))` |
| Iteration Log fields | `Active`, `Retired`, `Woken` (with short reason), raw active-lens breakdown, post-triage counts, fixes applied, rejected false positives |
| Target plugin version | `1.15.0` (bumped from `1.14.0`) |

> **Table escaping note:** The `\|` escape inside the table above is Markdown table syntax only. All non-table text and actual board notices use literal unescaped `|`.

## Review Focus

1. **Iteration `N >= 2` with only 1–2 active lenses passing raw `0/0`:** Fast-path disk check inspects ONLY the `active_lenses` scratch files for Iteration `N` and does NOT fail because retired lenses lack `iter-<N>-lens-<x>.md` files. (Pinned in Task 1 Step 1 & Step 2 verification.)
2. **A single lens reports 1 `Important` finding that `triage-i<N>` drops as FP or demotes to `Medium`:** Because the clean criterion is post-triage `Critical == 0 && Important == 0`, that lens retires (or loop stops `PASSED` if no other active lens has `Critical`/`Important`). (Pinned in Task 1 Step 1 & Step 2 verification.)
3. **Merged finding cites multiple lenses (e.g., `Lens A, Lens B`) or omits source lens tags:** Multi-lens finding keeps all cited active lenses active; omitted/malformed source tag keeps ALL Iteration `N` `active_lenses` active so `next_active` can never collapse to empty while `Critical + Important > 0`. (Pinned in Task 1 Step 1 & Step 2 verification.)
4. **Missing, malformed, or incomplete `Touched Lens Scopes` table in `<scratch>/iter-<N>-fix-report.md`:** Any missing/ambiguous retired lens row defaults conservatively to `TOUCHED` (wakes up on Iteration `N+1`), preventing silent regression skips. (Pinned in Task 1 Step 1 & Step 2 verification.)
5. **Single-lens Iteration `N >= 2` reports raw `Critical > 0` or `Important > 0`:** `triage-i<N>` still spawns (reading that 1 active lens report) to preserve the independent read-only Evidence Gate before `fixer-i<N>` edits the plan. (Pinned in Task 1 Step 1 & Step 2 verification.)

---

### Task 1: Update `skills/review-fix-plan/SKILL.md` for Selective Lens Rerun

**Files:**
- Modify: `skills/review-fix-plan/SKILL.md`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-12-21-review-fix-plan-selective-lens-rerun-design.md` (all state-machine rules, source-lens requirements, trigger table, and fallback rules).
- Produces: Updated self-contained `skills/review-fix-plan/SKILL.md` that Task 2 summarizes in `README.md`.

- [ ] **Step 1: Apply selective lens rerun updates in `skills/review-fix-plan/SKILL.md`**

Update these exact sections while keeping model pinning (**Gemini 4 Neon (High)** for reviewers/triage/fixer; **Gemini 4 Neon (Low, else Gemini 4 Neon)** for `monitor`), `workspace: "inherit"`, no-worker-spawned-helpers, and board hygiene unchanged:

1. **YAML frontmatter `description`:** Reflect running a 4-lens initial review with selective rerun of failed or fixer-impacted lenses, independent triage Evidence Gate, and auto-fix loop.
2. **Swarm table & public-board hygiene:**
   - Update reviewer row label from `Parallel lens reviewers (every iteration)` to `Active parallel lens reviewers (all 4 on Iteration 1; failed + touched on Iteration 2+)`.
   - Update `triage-i<N>` hygiene bullet from `the 4 assigned scratch reports` to `the active lens scratch reports for Iteration N (1–4 files)`.
   - Update `fixer-i<N>` hygiene bullet to note it also records the `Touched Lens Scopes` table in `<scratch>/iter-<N>-fix-report.md`.
3. **`## Loop Rules (Strict)` + Step 1:**
   - Initialize `active_lenses = [A, B, C, D]` and `retired_lenses = []` before Iteration 1.
   - Rename heading to `### Step 1: Independent Fresh Active-Lens Review (Gemini 4 Neon (High))`.
   - State explicitly: spawn brand-new cold-start reviewers **only** for `active_lenses` of Iteration `N` (all 4 on Iteration 1; `next_active` from Step 3 on Iteration 2+). Never reuse reviewer workers across iterations and never spawn retired lenses. Kill all spawned reviewers for Iteration `N` immediately after completion.
4. **`### Step 1.5: Independent Triage & Evidence Gate (Gemini 4 Neon (High))`:**
   - Fast-path skip checks notices and scratch files **only** for Iteration `N`'s `active_lenses` (retired lenses have no `iter-<N>-lens-<x>.md`).
   - `triage-i<N>` still spawns whenever the fast-path does not pass (even if only 1 active lens ran), passing **only** the `active_lenses` scratch report paths (`1..4` files).
   - Require every item in `Verified Findings` to include canonical source lens tag(s) (`Lens A`, `Lens B`, `Lens C`, `Lens D`) — listing all contributing lenses when merged — so the coordinator can update `active_lenses` and `retired_lenses` without reading raw lens reports.
   - Update coordinator raw breakdown note to record active lenses only (noting retired lenses).
5. **`### Step 2: Evaluate Stop Condition`:**
   - Update lens state from `<scratch>/iter-<N>-merged-findings.md` (or fast-path `0/0` result):
     - Retire any active lens with 0 post-triage `Critical` and 0 post-triage `Important` findings in `Verified Findings` (including dropped FP / demoted-to-`Medium`, or fast-path `0/0`). `Medium`/`Minor` notes alone do not keep a lens active.
     - Keep every active lens cited by a post-triage `Critical` or `Important` finding in `failed_active_lenses` (all cited active lenses for multi-lens findings).
     - Safety fallback: if any verified `Critical` or `Important` finding lacks a valid source lens tag, keep **all** Iteration `N` `active_lenses` in `failed_active_lenses` (never allow an empty active set while `Critical + Important > 0`).
   - Keep existing stop condition (`PASSED` when post-triage `Critical == 0 && Important == 0`) and anti-oscillation check before Step 3.
   - On fast-path `PASSED`, note `Accepted Remaining Notes` are sourced from Iteration `N`'s disk-verified active lens scratch reports.
6. **`### Step 3: Auto-Fix ALL Verified Findings (Gemini 4 Neon (High))`:**
   - Add mandatory fixer instruction to end `<scratch>/iter-<N>-fix-report.md` with a 4-row `Touched Lens Scopes` table (`Lens`, `Status`: `TOUCHED` | `UNTOUCHED`, `Evidence / Reason`) using the exact Lens A–D trigger table from the spec (and pure wording/typo/formatting polish → `UNTOUCHED`).
   - After reading `<scratch>/iter-<N>-fix-report.md` and sanity-checking the updated plan file, compute:
     `next_active = failed_active_lenses ∪ touched_retired_lenses`
     where any retired lens marked `TOUCHED`, missing/malformed in `Touched Lens Scopes`, or clearly hit during the coordinator's plan sanity check is moved back from `retired_lenses` into `next_active`.
   - Loop back to **Step 1** spawning fresh reviewers **only** for `next_active`.
7. **`## Swarm Shutdown & Final Output`:**
   - Update Iteration Log to include `Active`, `Retired`, and `Woken` (with short reason) alongside raw active-lens breakdown, post-triage counts, fixes applied, and rejected false positives.
   - Update `Accepted Remaining Notes` fast-path wording to reference "the disk-verified active lens scratch reports".

- [ ] **Step 2: Validate plugin and run contract checks on `skills/review-fix-plan/SKILL.md`**

Run from repository root:

```powershell
agy plugin validate --strict .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$text = Get-Content -Raw -Encoding UTF8 'skills/review-fix-plan/SKILL.md'
$required = @(
  'disable-model-invocation: true',
  '### Step 1: Independent Fresh Active-Lens Review (Gemini 4 Neon (High))',
  'active_lenses',
  'retired_lenses',
  'failed_active_lenses',
  'touched_retired_lenses',
  'next_active',
  'Touched Lens Scopes',
  'TOUCHED',
  'UNTOUCHED',
  '1–4 files',
  'Lens A',
  'Lens B',
  'Lens C',
  'Lens D',
  'missing/malformed',
  'Woken',
  'Retired'
)
$missing = @($required | Where-Object { -not $text.Contains($_) })
$stale = @(
  '### Step 1: Independent Fresh 4-Lens Review (Gemini 4 Neon (High) — Every Iteration)',
  'the 4 assigned scratch reports',
  'spawning 4 brand-new fresh reviewers (`rev-i<N+1>-lens-a`',
  'Parallel lens reviewers (every iteration)'
) | Where-Object { $text.Contains($_) }
$stale = @($stale)
if ($missing.Count -gt 0 -or $stale.Count -gt 0) {
  Write-Error "Missing: $($missing -join ', ') | Stale: $($stale -join ', ')"
  exit 1
}
Write-Host 'SKILL.md selective-rerun contract check PASSED'
```

Expected: `agy plugin validate --strict .` exits `0` with `✔ Validation passed`, and PowerShell prints `SKILL.md selective-rerun contract check PASSED`.

- [ ] **Step 3: Commit Task 1**

```powershell
git add -- 'skills/review-fix-plan/SKILL.md'
git commit -m 'feat(review-fix-plan): selectively rerun only failed or impacted lenses' -- 'skills/review-fix-plan/SKILL.md'
```

---

### Task 2: Sync `README.md` and Bump `plugin.json` to `1.15.0`

**Files:**
- Modify: `README.md`
- Modify: `plugin.json`

**Interfaces:**
- Consumes: Finalized selective-rerun behavior from Task 1 (`skills/review-fix-plan/SKILL.md`).
- Produces: Synchronized `README.md` documentation and release version `1.15.0` in `plugin.json`.

- [ ] **Step 1: Update `README.md` `review-fix-plan` descriptions**

- In `## What's Included` bullet for `skills/review-fix-plan`: replace `running a 4-lens parallel fresh review on every iteration followed by an independent triage & Evidence Gate adjudicator` with copy stating it runs a 4-lens parallel fresh review on Iteration 1, retires lenses that pass post-triage (`0 Critical / 0 Important`), and on Iteration 2+ selectively reruns only failed lenses plus retired lenses whose scope a fix touched (alongside the independent triage & Evidence Gate adjudicator `triage-i<N>`).
- In `### Review and Fix an Implementation Plan`: add one short sentence noting clean lenses retire after passing post-triage and only re-run if a fix touches their scope.
- Leave all unrelated lines untouched.

- [ ] **Step 2: Bump `plugin.json` version from `"1.14.0"` to `"1.15.0"`**

Edit `"version": "1.14.0"` → `"version": "1.15.0"` in `plugin.json`.

- [ ] **Step 3: Run full plugin validation and sync checks**

```powershell
agy plugin validate --strict .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$manifest = Get-Content -Raw -Encoding UTF8 'plugin.json' | ConvertFrom-Json
if ($manifest.version -ne '1.15.0') { Write-Error "Expected version 1.15.0, got $($manifest.version)"; exit 1 }
$readme = Get-Content -Raw -Encoding UTF8 'README.md'
if ($readme.Contains('4-lens parallel fresh review on every iteration')) {
  Write-Error 'Stale every-iteration wording still present in README.md'
  exit 1
}
if (-not ($readme.Contains('selectively') -and $readme.Contains('retire'))) {
  Write-Error 'README.md missing selective lens rerun description'
  exit 1
}
Write-Host 'README.md & plugin.json verification PASSED'
```

Expected: `agy plugin validate --strict .` exits `0` with `✔ Validation passed`, and PowerShell prints `README.md & plugin.json verification PASSED`.

- [ ] **Step 4: Commit Task 2**

```powershell
git add -- 'README.md' 'plugin.json'
git commit -m 'docs(dev-kit): sync README and bump version to 1.15.0 for selective lens rerun' -- 'README.md' 'plugin.json'
```

---

### Task 3: Push to Remote and Reinstall Plugin

**Files:** None (git + CLI synchronization)

- [ ] **Step 1: Push `main` to `origin`**

```powershell
git push origin main
```

Expected: Push succeeds cleanly to `https://github.com/lehung1109/dev-kit.git`.

- [ ] **Step 2: Reinstall `dev-kit` plugin and verify installed version**

```powershell
agy plugin install https://github.com/lehung1109/dev-kit
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
agy plugin list
```

Expected: Install succeeds and `agy plugin list` reports `dev-kit` at version `1.15.0`.
