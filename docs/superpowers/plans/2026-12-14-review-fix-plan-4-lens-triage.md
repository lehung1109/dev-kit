# 4-Lens Per-Iteration `review-fix-plan` with Independent Triage Worker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `dev-kit`'s `/dev-kit:review-fix-plan` skill so every iteration runs 4 parallel orthogonal lens reviewers (`rev-i<N>-lens-{a,b,c,d}`, Gemini 4 Carbon) followed by an independent disk-verifying triage worker (`triage-i<N>`, Gemini 4 Carbon) before the Stop Condition, with synchronized `README.md` docs and `plugin.json` version `1.8.0`.

**Architecture:** Replace the split Iteration 1 (3-lens) vs Iteration 2+ (single-reviewer) workflow in `skills/review-fix-plan/SKILL.md` with one uniform per-iteration loop: 4 parallel read-only Carbon lenses → fast-path skip if raw `Critical == 0 && Important == 0`, else 1 Carbon `triage-i<N>` Evidence Gate worker → Stop Condition on post-triage counts → 1 Neon `fixer-i<N>` when `Critical > 0 || Important > 0`. Keep all skill instructions self-contained in `skills/review-fix-plan/SKILL.md`, then update `README.md` and `plugin.json`.

**Tech Stack:** Antigravity CLI (`agy`) plugin manifest (`plugin.json`), Markdown skill definition (`skills/review-fix-plan/SKILL.md`), Swarm orchestration contract, Windows PowerShell verification commands.

**Spec:** `docs/superpowers/specs/2026-12-14-review-fix-plan-4-lens-triage-design.md`

## Global Constraints

- Manual-only invocation (`disable-model-invocation: true`) remains unchanged in `skills/review-fix-plan/SKILL.md` frontmatter.
- Mandatory `swarm` tool dispatch (`title`, `models`, `add`, `kill`); never fall back to `invoke_subagent`.
- Every `swarm` `action: "add"` call must explicitly pass `model` and `workspace: "inherit"`.
- Strict model pinning:
  - `monitor` → **Gemini 4 Neon (Low if available, else Gemini 4 Neon)**
  - `rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d` → **Gemini 4 Carbon**
  - `triage-i<N>` → **Gemini 4 Carbon**
  - `fixer-i<N>` → **Gemini 4 Neon**
- All roster names strictly valid (`<= 24` chars, lowercase `a-z0-9-_`).
- Every worker brief includes the mandatory no-worker-spawned-helpers rule, file-based scratch handoff, and 1-line board completion notice format; reviewers and `triage-i<N>` are strictly read-only on the repository and ignore prior board posts.
- Zero hardcoded machine-local paths anywhere in repository files.
- Plugin validation gate: `agy plugin validate --strict .` exits `0` with `Validation passed`.
- Only touch `skills/review-fix-plan/SKILL.md`, `README.md`, and `plugin.json` (do not modify `skills/swarm-sdd/SKILL.md` or `rules/AGENTS.md`).

## Consolidated Contract Map

| Contract | Exact Value |
|---|---|
| Lens A roster & scratch path | `rev-i<N>-lens-a` → `<scratch>/iter-<N>-lens-a.md` (Codebase & Tooling Truth) |
| Lens B roster & scratch path | `rev-i<N>-lens-b` → `<scratch>/iter-<N>-lens-b.md` (Spec Coverage & Cross-Task Contracts) |
| Lens C roster & scratch path | `rev-i<N>-lens-c` → `<scratch>/iter-<N>-lens-c.md` (Project Guardrails & Repo Standards) |
| Lens D roster & scratch path | `rev-i<N>-lens-d` → `<scratch>/iter-<N>-lens-d.md` (Cold-Start Implementer Simulation & Edge Cases) |
| Reviewer 1-line board notice | `@coordinator Done. Report: <report-path> \| Critical: <c>, Important: <i>, Medium: <m>, Minor: <n>` |
| Triage roster & scratch path | `triage-i<N>` → `<scratch>/iter-<N>-merged-findings.md` |
| Triage report required sections | `Verified Findings`, `Cross-Lens Conflict Resolutions`, `Demoted Findings`, `Dropped False Positives` |
| Triage section & count semantics | Demoted `Critical`/`Important` → `Medium` items stay in `Verified Findings` at `Medium` severity (counted in `Medium: <m>`) AND are logged with rationale in `Demoted Findings` (counted in `Demoted: <d>`). Dropped false positives appear ONLY in `Dropped False Positives` with disk evidence (counted ONLY in `Dropped FP: <fp>`, excluded from `Verified Findings` and `<c>`/`<i>`/`<m>`/`<n>`). |
| Triage 1-line board notice | `@coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md \| Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> \| Demoted: <d>, Dropped FP: <fp>` |
| Fixer roster & scratch path | `fixer-i<N>` → `<scratch>/iter-<N>-fix-report.md` |
| Fixer input & skip semantics | Fixes every item in `Verified Findings` (`Critical`, `Important`, `Medium`, `Minor`, including demoted-to-`Medium` items); follows `Cross-Lens Conflict Resolutions`; treats `Dropped False Positives` as read-only audit history; counts in `Skipped false positives: <y>` ONLY items from `Verified Findings` newly rejected by `fixer-i<N>` with disk evidence. |
| Fixer 1-line board notice | `@coordinator Done. Fix report: <fix-report-path> \| Fixed: <x>, Skipped false positives: <y>` |
| Step headings in `SKILL.md` | `### Step 1: Independent Fresh 4-Lens Review (Gemini 4 Carbon — Every Iteration)` · `### Step 1.5: Independent Triage & Evidence Gate (Gemini 4 Carbon)` · `### Step 2: Evaluate Stop Condition` · `### Step 3: Auto-Fix ALL Verified Findings (Gemini 4 Neon)` |
| Default max iterations | `10` (overridable via `$ARGUMENTS`) |
| Target plugin version | `1.8.0` (bumped from `1.7.0`) |

> **Table escaping note:** The `\|` escape inside the table above is Markdown table syntax only. All non-table text in `skills/review-fix-plan/SKILL.md` and all actual swarm board completion notices MUST use literal unescaped `|` characters.

## Review Focus

1. **All 4 lenses already report `Critical: 0, Important: 0` on iteration `N`:** Coordinator confirms all 4 lens scratch files exist on disk and contain zero `Critical`/`Important` findings, then takes the fast-path skip (without spawning `triage-i<N>`), summarizes accepted `Medium`/`Minor` notes from the 4 lens reports, and stops immediately (`PASSED`). If any notice is malformed, any file is missing, or any scratch file contains a `Critical`/`Important` finding, coordinator falls back to spawning `triage-i<N>`. (Pinned in Task 1 Step 1 & Step 2 verification.)
2. **All raw `Critical`/`Important` findings are demoted or dropped by `triage-i<N>` (post-triage `Critical == 0 && Important == 0`):** Coordinator reads `<scratch>/iter-<N>-merged-findings.md`, evaluates `Step 2: Evaluate Stop Condition` strictly on post-triage counts, stops `PASSED` without spawning `fixer-i<N>`, and populates `Accepted Remaining Notes` (from `Verified Findings`, excluding `Dropped False Positives`) and `Dropped False Positives` in Final Output. (Pinned in Task 1 Step 1 & Step 2 verification.)
3. **Two lenses recommend contradictory edits to the same plan section:** `triage-i<N>` must verify against disk/spec and emit a single non-contradictory directive under `Cross-Lens Conflict Resolutions` so `fixer-i<N>` never receives conflicting instructions. (Pinned in Task 1 Step 1 & Step 2 verification.)
4. **Cross-lens oscillation across 2 consecutive iterations (e.g., Lens C pushes change X in iter `N`, Lens D pushes opposite change Y in iter `N+1`):** After killing `triage-i<N>`, coordinator reads `<scratch>/iter-<N>-merged-findings.md` and compares it against iteration `N-1` *before* spawning `fixer-i<N>`; on detected oscillation, coordinator halts the loop, cleans up all workers including `monitor`, and escalates the trade-off to the user even when different lenses raise the opposing findings. (Pinned in Task 1 Step 1 & Step 2 verification.)
5. **Plan with no linked spec or `$ARGUMENTS` max-iteration override:** Loop honors max-iteration override without weakening manual-only invocation, strict model pinning, the Evidence Gate, or fresh-eyes isolation, and Lens B still verifies internal contract alignment when no external spec is linked. (Pinned in Task 1 Step 1 & Step 2 verification.)

---

### Task 1: Upgrade `skills/review-fix-plan/SKILL.md` to 4 Parallel Lenses Per Iteration + `triage-i<N>` Evidence Gate

**Files:**
- Modify: `skills/review-fix-plan/SKILL.md`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-12-14-review-fix-plan-4-lens-triage-design.md` (all roster names, model pins, lens definitions, triage rules, board formats, and fast-path / anti-oscillation contracts).
- Produces: Self-contained `skills/review-fix-plan/SKILL.md` defining the uniform 4-lens + `triage-i<N>` + `fixer-i<N>` Swarm loop that Task 2 summarizes in `README.md`.

- [ ] **Step 1: Update `skills/review-fix-plan/SKILL.md` with the uniform 4-lens + `triage-i<N>` specification**

Apply these exact structural changes in `skills/review-fix-plan/SKILL.md`:

1. **YAML frontmatter (`description`), `## User Input` (line 21), and `## Target Resolution` (line 29):**
   - Update YAML `description` to state that Gemini 4 Carbon is pinned for every plan reviewer and triage adjudicator, and Gemini 4 Neon is pinned for every plan fixer and stall monitor; keep `name: review-fix-plan` and `disable-model-invocation: true`.
   - Update `## User Input` (line 21) so the parenthetical guard reads: `(without weakening manual-only invocation, strict model pinning, the Evidence Gate, or fresh-eyes isolation)`.
   - Update `## Target Resolution` item 2 (line 29) to use the unified repository rule/skill discovery list: `.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`, plugin-layout `rules/` and `skills/` (when reviewing a plugin repo), and globally loaded plugin rules.
2. **Swarm Activation & Strict Model Pinning (lines 34–60):**
   - Update `Mandatory Swarm tool` (line 36) to read: "**Never** fall back to `invoke_subagent` for reviewers, the triage adjudicator, fixers, or the stall monitor."
   - Update `monitor` brief instruction in `Swarm startup` item 4 (line 41): `never perform review, triage, or fix work`.
   - Replace the two reviewer rows in the model pinning table (`Iteration 1 parallel lens reviewers` and `Iteration 2+ fresh verification reviewer`) with:
     - `Parallel lens reviewers (every iteration)` | `rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d` | **Gemini 4 Carbon**
     - `Triage & Evidence Gate adjudicator (when raw Critical + Important > 0)` | `triage-i<N>` | **Gemini 4 Carbon**
   - Update `Non-negotiable rules`:
     - Replace line 54 (`Never downgrade Iteration 2+ verification reviewers...`) with: never downgrade reviewers or `triage-i<N>` to a cheaper model, and never swap reviewer/triage/fixer models.
     - Update the mandatory `No worker-spawned helpers` clause (line 55) to include triage workers: *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers, reviewers, triage workers, or fixers. All workers are dispatched solely by the coordinator."*
     - Add `triage-i<N>` to the `Public-board hygiene & file-based handoff` bullets: strictly read-only on the repository, ignores all prior board messages (inspecting only the plan, linked spec if any, actual repo files on disk, and the 4 assigned scratch reports), writes `<scratch>/iter-<N>-merged-findings.md`, and posts ONLY the exact unescaped 1-line completion notice:
       ```text
       @coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>
       ```
3. **`### Step 1: Independent Fresh 4-Lens Review (Gemini 4 Carbon — Every Iteration)` (replacing lines 66–88; retaining lines 90–117):**
   - Use the exact heading `### Step 1: Independent Fresh 4-Lens Review (Gemini 4 Carbon — Every Iteration)` and remove the Iteration 1 vs Iteration 2+ split entirely. Every iteration `N = 1..max_iterations` spawns 4 brand-new fresh reviewers simultaneously (`rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d`, `workspace: "inherit"`, pinned to **Gemini 4 Carbon**). Never reuse workers across iterations and never include prior iteration findings or conversational recap in reviewer briefs.
   - Define the 4 orthogonal lenses verbatim from the spec:
     - **Lens A (`rev-i<N>-lens-a` → `<scratch>/iter-<N>-lens-a.md`) — Codebase & Tooling Truth (Fact-Checker):** file paths, line ranges, symbols, import/module rules, package versions/API compatibility, compiler/manifest/test-runner configs, CLI scripts, and runnable verification commands against disk.
     - **Lens B (`rev-i<N>-lens-b` → `<scratch>/iter-<N>-lens-b.md`) — Spec Coverage & Cross-Task Contracts (Architect):** 100% linked-spec coverage (when a spec is linked), alignment between top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`), exact schemas/types/signatures/CLI flags/test assertions, dependency ordering, and file-ownership disjointness.
     - **Lens C (`rev-i<N>-lens-c` → `<scratch>/iter-<N>-lens-c.md`) — Project Guardrails & Repo Standards (Compliance Auditor):** compliance with all active repo rules/skills using the unified discovery list (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`, plugin-layout `rules/` and `skills/` when reviewing a plugin repo, and globally loaded plugin rules) plus backward compatibility with existing codebase contracts and tests.
     - **Lens D (`rev-i<N>-lens-d` → `<scratch>/iter-<N>-lens-d.md`) — Cold-Start Implementer Simulation & Edge Cases (Red-Teamer):** dry-run every task as a brand-new `impl-task-<N>` worker in `/dev-kit:swarm-sdd` with zero chat history; flag implicit prior-discussion references, omitted decisions, external local paths, vague placeholders, ambiguities requiring guesswork, and unhandled failure/empty/null/boundary/concurrency/rollback edge cases.
   - Retain the 4-item reviewer brief input checklist (target plan + linked spec if any; `$ARGUMENTS` focus constraints; assigned lens scope + `Review Rubric` + `Severity Definitions` + `Anti-Inflation & Evidence Standard`; assigned scratch output path + read-only-on-repo rule + ignore-prior-board-posts rule + unescaped 1-line board completion format + updated no-worker-spawned-helpers rule).
   - Add an explicit **Anti-Inflation & Evidence Standard** subsection (mandatory in every Lens A–D brief):
     - Reporting `0 Critical / 0 Important` is expected and ideal when the plan is solid; never inflate `Medium`/`Minor` preferences into `Important`.
     - Every `Critical` or `Important` finding MUST cite: (1) exact plan location, (2) concrete codebase/spec/rule evidence, and (3) concrete execution failure or wrong-implementation impact.
   - Retain `#### Review Rubric` (lines 90–108) and `#### Severity Definitions` (lines 109–117) intact, updating `Review Rubric` item #3 to match the unified rule/skill discovery list (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`, plugin-layout `rules/` and `skills/` when reviewing a plugin repo, and globally loaded plugin rules).
   - After all 4 lenses complete, immediately kill all 4 (`rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d`) via `swarm` `action: "kill"`.
4. **`### Step 1.5: Independent Triage & Evidence Gate (Gemini 4 Carbon)` (new section between Step 1 and Step 2):**
   - Use the exact heading `### Step 1.5: Independent Triage & Evidence Gate (Gemini 4 Carbon)`.
   - **Fast-path skip with disk sanity-check fallback:** Inspect the 4 lens 1-line completion notices. If all 4 notices report `Critical: 0` AND `Important: 0`, verify on disk that all 4 lens scratch files (`<scratch>/iter-<N>-lens-a.md`..`d.md`) exist and actually contain zero `Critical` and zero `Important` findings. Only when that disk check passes, skip `triage-i<N>` and jump directly to `PASSED` (using those 4 scratch files solely to list any accepted `Medium`/`Minor` notes in Final Output). If any notice is malformed, any lens scratch file is missing, or any scratch file contains a `Critical`/`Important` finding despite its 1-line notice, do **not** take the fast path — fall back to spawning `triage-i<N>`.
   - Otherwise, do **not** read the 4 raw lens scratch files in the coordinator (use only their 1-line board notices to record the per-round raw `A/B/C/D` breakdown). Spawn a cold-start `triage-i<N>` worker (`workspace: "inherit"`, pinned to **Gemini 4 Carbon**) whose brief includes **only**:
     1. Target plan path (and linked spec path, if any).
     2. Any explicit user focus constraints from `$ARGUMENTS`.
     3. The 4 lens scratch report paths (`<scratch>/iter-<N>-lens-a.md`, `<scratch>/iter-<N>-lens-b.md`, `<scratch>/iter-<N>-lens-c.md`, `<scratch>/iter-<N>-lens-d.md`) and output path `<scratch>/iter-<N>-merged-findings.md`.
     4. The Severity Definitions, the Anti-Inflation & Evidence Standard, and all 4 mandatory triage actions + exact section/count semantics below.
     5. The read-only-on-repo rule (must not edit any repository file), the ignore-prior-board-posts rule (inspect only the plan, linked spec, actual repo files on disk, and the 4 assigned scratch reports), the updated no-worker-spawned-helpers rule, and the exact unescaped 1-line board completion notice format below.
   - Specify all 4 mandatory triage actions and exact section/count semantics:
     1. Deduplicate & merge overlapping findings across Lenses A–D (track source lenses, keep highest verified severity).
     2. Resolve cross-lens contradictions against disk/spec into one clear, unambiguous directive in `Cross-Lens Conflict Resolutions`.
     3. Apply the **Strict Evidence Gate** to every `Critical` and `Important` finding:
        - **Drop as verified false positive** *only* when direct disk inspection contradicts the claim (cite file:line or command evidence). Place dropped items **only** under `Dropped False Positives`, count them **only** in `Dropped FP: <fp>`, and exclude them from `Verified Findings` and from `<c>`/`<i>`/`<m>`/`<n>`.
        - **Demote to `Medium`** *only* when it is a stylistic preference or omits a concrete failure mode/contradiction (record rationale). Keep every demoted item in `Verified Findings` at `Medium` severity (counted in `Medium: <m>`) **and** log it with rationale in `Demoted Findings` (counted in `Demoted: <d>`).
        - **Conservative default:** keep original `Critical`/`Important` severity whenever uncertain or ambiguous.
     4. Write `<scratch>/iter-<N>-merged-findings.md` with the 4 required sections (`Verified Findings`, `Cross-Lens Conflict Resolutions`, `Demoted Findings`, `Dropped False Positives`) and post ONLY this exact unescaped 1-line completion notice on the board:
        ```text
        @coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>
        ```
   - Immediately call `swarm` `action: "kill"` on `triage-i<N>` upon completion, then have the coordinator read `<scratch>/iter-<N>-merged-findings.md` (still skipping the 4 raw lens files) so the coordinator has post-triage findings for Step 2, 2-iteration anti-oscillation checks, and Final Output.
5. **`### Step 2: Evaluate Stop Condition` (updating lines 118–128):**
   - Keep the exact heading `### Step 2: Evaluate Stop Condition` and keep `Proceed to **Step 3 (Fix All)**`.
   - Evaluate strictly on the **post-triage** `Critical` and `Important` counts from `<scratch>/iter-<N>-merged-findings.md` (or disk-verified raw `0/0` fast-path counts).
   - If post-triage `Critical == 0` AND `Important == 0` (including when `triage-i<N>` demoted/dropped all raw `Critical`/`Important` items), **STOP immediately (`PASSED`)** without spawning `fixer-i<N>`, and use `<scratch>/iter-<N>-merged-findings.md` to populate `Accepted Remaining Notes` (post-triage `Medium`/`Minor` items from `Verified Findings`, excluding `Dropped False Positives`) and `Dropped False Positives` in Final Output.
   - If post-triage `Critical > 0` OR `Important > 0`, first run the 2-iteration anti-oscillation check by comparing `<scratch>/iter-<N>-merged-findings.md` against `<scratch>/iter-<N-1>-merged-findings.md` (when `N >= 2`); if oscillation is detected, halt and escalate immediately without spawning `fixer-i<N>`. Otherwise proceed to **Step 3 (Fix All)**.
6. **`### Step 3: Auto-Fix ALL Verified Findings (Gemini 4 Neon)` (updating lines 129–151):**
   - Use the exact heading `### Step 3: Auto-Fix ALL Verified Findings (Gemini 4 Neon)`.
   - Remove the old coordinator step that manually writes `<scratch>/iter-<N>-merged-findings.md`; `fixer-i<N>` consumes `<scratch>/iter-<N>-merged-findings.md` directly from `triage-i<N>`.
   - Specify exact fixer input/skip semantics in `fixer-i<N>`'s brief: fix every finding under `Verified Findings` (all `Critical`, `Important`, `Medium`, and `Minor` items — including items demoted to `Medium` by triage); follow `Cross-Lens Conflict Resolutions` without oscillation; treat `Dropped False Positives` strictly as read-only audit history; skip an actionable item from `Verified Findings` only if `fixer-i<N>` itself discovers concrete disk evidence of a false positive missed by triage, and count **only** those newly rejected items in `Skipped false positives: <y>`.
   - Preserve standalone-completeness editing rules, updated no-worker-spawned-helpers rule, post-fix sanity check, immediate `swarm` `action: "kill"` on `fixer-i<N>`, and loop back to **Step 1** spawning 4 fresh reviewers (`rev-i<N+1>-lens-a`, `rev-i<N+1>-lens-b`, `rev-i<N+1>-lens-c`, `rev-i<N+1>-lens-d`).
7. **`### Safety Stop & Anti-Oscillation` & `## Swarm Shutdown & Final Output` (updating lines 153–169):**
   - Keep default max `10` iterations (overridable via `$ARGUMENTS`).
   - Stop, kill all workers including `monitor`, and escalate to the user if `Critical`/`Important` remain after max iterations OR if (based on coordinator comparison of `<scratch>/iter-<N>-merged-findings.md` against iteration `N-1` before spawning `fixer-i<N>`) the same issue reappears or the same plan section is pulled in conflicting directions across 2 consecutive iterations — even when reported by different lenses.
   - Update **Iteration Log** format to show per-round raw 4-lens breakdown (`A/B/C/D`), post-triage counts (`Critical / Important / Medium / Minor`, `Demoted`, `Dropped FP`), key fixes applied by `fixer-i<N>`, and any rejected false positives with evidence (noting `triage skipped (fast-path 0/0)` when the fast path triggers, and `fixer skipped (post-triage 0/0)` when post-triage passes without a fix round).
   - Update **Accepted Remaining Notes** and add **Dropped False Positives** reporting in Final Output:
     - When stopped on fast-path `0/0` (`triage skipped (fast-path 0/0)`), source `Accepted Remaining Notes` from the 4 verified lens scratch reports.
     - When stopped on post-triage `0/0` (`fixer skipped (post-triage 0/0)`), source `Accepted Remaining Notes` strictly from `Verified Findings` (`Medium`/`Minor` items only, excluding `Dropped False Positives`) in `<scratch>/iter-<N>-merged-findings.md`, and list `Dropped False Positives` with evidence separately.

- [ ] **Step 2: Run plugin validation and contract checks on `skills/review-fix-plan/SKILL.md`**

Run from the repository root (active worktree root):

```powershell
agy plugin validate --strict .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$text = Get-Content -Raw -Encoding UTF8 'skills/review-fix-plan/SKILL.md'
$required = @(
  'disable-model-invocation: true',
  'rev-i<N>-lens-a',
  'rev-i<N>-lens-b',
  'rev-i<N>-lens-c',
  'rev-i<N>-lens-d',
  '<scratch>/iter-<N>-lens-a.md',
  '<scratch>/iter-<N>-lens-b.md',
  '<scratch>/iter-<N>-lens-c.md',
  '<scratch>/iter-<N>-lens-d.md',
  'triage-i<N>',
  '<scratch>/iter-<N>-merged-findings.md',
  'fixer-i<N>',
  '### Step 1: Independent Fresh 4-Lens Review (Gemini 4 Carbon — Every Iteration)',
  '### Step 1.5: Independent Triage & Evidence Gate (Gemini 4 Carbon)',
  '### Step 2: Evaluate Stop Condition',
  '### Step 3: Auto-Fix ALL Verified Findings (Gemini 4 Neon)',
  '#### Review Rubric',
  '#### Severity Definitions',
  'Verified Findings',
  'Cross-Lens Conflict Resolutions',
  'Demoted Findings',
  'Dropped False Positives',
  '@coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>',
  'Evidence Gate',
  'post-triage',
  'different lenses',
  '0 Critical / 0 Important'
)
$missing = @($required | Where-Object { -not $text.Contains($_) })
$stale = @(
  'rev-i1-lens-',
  'iter-1-lens-',
  'Iteration 2+',
  'Iteration 2+ — Single Fresh',
  'Iteration 2+ fresh verification',
  '3-lens',
  '3 orthogonal',
  'all 3 reviewers',
  '`rev-i<N>`',
  '`rev-i<N+1>`',
  '<scratch>/iter-<N>.md',
  'Write the unified deduplicated findings list'
) | Where-Object { $text.Contains($_) }
$stale = @($stale)
if ($missing.Count -gt 0 -or $stale.Count -gt 0) {
  Write-Error "Missing: $($missing -join ', ') | Stale: $($stale -join ', ')"
  exit 1
}
Write-Host 'SKILL.md contract check PASSED'
```

Expected: `agy plugin validate --strict .` exits `0` with `✔ Validation passed` (the existing `· plugin.json: no logo` informational note is expected and still exits `0`), and the PowerShell check outputs `SKILL.md contract check PASSED` with zero missing or stale strings.

- [ ] **Step 3: Commit Task 1**

```powershell
git add -- 'skills/review-fix-plan/SKILL.md'
git commit -m 'feat(review-fix-plan): run 4 orthogonal lenses per iteration with triage worker' -- 'skills/review-fix-plan/SKILL.md'
```

---

### Task 2: Synchronize `README.md` and Bump `plugin.json` to `1.8.0`

**Files:**
- Modify: `README.md`
- Modify: `plugin.json`

**Interfaces:**
- Consumes: Finalized 4-lens + `triage-i<N>` + model-pinning behavior from Task 1 (`skills/review-fix-plan/SKILL.md`).
- Produces: Synchronized public documentation (`README.md`) and release version `1.8.0` in `plugin.json`.

- [ ] **Step 1: Update `README.md` lines 7 and 54**

- On line 7 (`skills/review-fix-plan` bullet under `## What's Included`): replace the outdated `(starting with a 3-lens parallel fresh review on Iteration 1, followed by fresh verification rounds)` and reviewer pinning phrasing so it accurately describes running a **4-lens parallel fresh review on every iteration followed by an independent triage & Evidence Gate adjudicator (`triage-i<N>`)**, pinning **Gemini 4 Carbon** for reviewers and the triage adjudicator and **Gemini 4 Neon** for plan fixers and the dedicated stall `monitor` worker.
- On line 54 (under `### Review and Fix an Implementation Plan`): update `Reviewers are pinned to **Gemini 4 Carbon**` to `Reviewers and the triage adjudicator are pinned to **Gemini 4 Carbon**`.
- Leave all other lines in `README.md` (including `skills/swarm-sdd`, `rules/AGENTS.md`, installation commands, and MCP docs) untouched.

- [ ] **Step 2: Bump `plugin.json` version from `"1.7.0"` to `"1.8.0"`**

Edit `"version": "1.7.0"` → `"version": "1.8.0"` in `plugin.json`. Leave all other fields untouched.

- [ ] **Step 3: Run full plugin validation and sync checks**

Run from the repository root (active worktree root):

```powershell
agy plugin validate --strict .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$manifest = Get-Content -Raw -Encoding UTF8 'plugin.json' | ConvertFrom-Json
if ($manifest.version -ne '1.8.0') { Write-Error "Expected version 1.8.0, got $($manifest.version)"; exit 1 }
$readme = Get-Content -Raw -Encoding UTF8 'README.md'
if ($readme.Contains('3-lens') -or $readme.Contains('Iteration 1, followed by fresh verification')) {
  Write-Error 'Stale 3-lens copy still present in README.md'
  exit 1
}
if (-not ($readme.Contains('4-lens') -and $readme.Contains('triage'))) {
  Write-Error 'README.md missing updated 4-lens / triage description'
  exit 1
}
git status --short
Write-Host 'README.md & plugin.json verification PASSED'
```

Expected: `agy plugin validate --strict .` exits `0` with `✔ Validation passed` (the existing `· plugin.json: no logo` informational note is expected and still exits `0`), `README.md & plugin.json verification PASSED`, and `git status --short` shows only `README.md` and `plugin.json` modified (plus the untracked plan file if not yet cleaned/committed).

- [ ] **Step 4: Commit Task 2 and verify clean working tree**

```powershell
git add -- 'README.md' 'plugin.json'
git commit -m 'docs(dev-kit): update README and bump version to 1.8.0 for 4-lens triage loop' -- 'README.md' 'plugin.json'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
git diff --exit-code
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
git status --short
```

Expected: `git commit` succeeds, `git diff --exit-code` exits `0` (clean tracked working tree), and `git status --short` shows no modified tracked files (only untracked design/plan files if not committed).
