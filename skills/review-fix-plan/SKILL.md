---
name: review-fix-plan
description: >-
  Manual slash command only (never auto-invoke). Run an iterative 4-lens review,
  independent triage Evidence Gate, and auto-fix loop on an implementation plan
  (or spec) via the swarm tool until zero post-triage Critical and Important
  issues remain, with strictly pinned worker models: Gemini 4 Neon (High) for
  every plan reviewer, triage adjudicator, and plan fixer, and Gemini 4 Neon
  (Low, or Gemini 4 Neon) for the stall monitor, keeping the document standalone
  with zero chat-history
  dependency.
disable-model-invocation: true
---

# Iterative Plan Review & Auto-Fix Loop (Swarm)

## User Input

```text
$ARGUMENTS
```

If `$ARGUMENTS` is provided, use any file path specified as the target document and apply any additional focus instructions or max-iteration override (without weakening manual-only invocation, strict model pinning, the Evidence Gate, or fresh-eyes isolation).

## Target Resolution

1. Identify the target plan (and its referenced spec, if linked in the plan header):
   - Use the path from `$ARGUMENTS` if given.
   - Otherwise, use the active plan file from the current session (e.g., under `docs/superpowers/plans/`).
   - If no target plan is identifiable, ask the user which file to review before starting the swarm.
2. Enforce the standalone-plans rule already loaded globally by the `dev-kit` plugin throughout the cycle, and note any repo-local rules or skills present in the active target repository (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`, plugin-layout `rules/` and `skills/` when reviewing a plugin repo, and globally loaded plugin rules).
3. Prepare a per-run scratch directory outside the repository (e.g., `<appDataDir>/brain/<conversation-id>/scratch/review-fix-plan/`) for all lens reports, merged triage findings, and fixer reports so full review payloads stay off the shared swarm board.

> **Session hygiene note:** If you intend to execute the approved plan afterward with `/dev-kit:swarm-sdd`, run `/dev-kit:swarm-sdd` in a **separate fresh session** so SDD starts with zero chat history and a clean swarm board.

## Swarm Activation & Strict Model Pinning

- **Mandatory Swarm tool:** This skill explicitly instructs you to call the `swarm` tool (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for reviewers, the triage adjudicator, fixers, or the stall monitor.
- **Swarm startup:**
  1. Set a short descriptive swarm title with `swarm` `action: "title"` (e.g., `Plan review: <plan-basename>`).
  2. If `swarm_pane` is available, load and update it for coordinator UI visibility without pausing or weakening loop rules.
  3. Call `swarm` `action: "models"` (with `all: true` if needed) once before the first `add` to verify the exact accepted model identifiers/display names for **Gemini 4 Neon (High)** (falling back to **Gemini 4 Neon** if effort-tier variants are not listed separately) and **Gemini 4 Neon (Low)**.
  4. If `swarm_monitor` is available, spawn a dedicated stall `monitor` worker (`name: "monitor"`, `workspace: "inherit"`, pinned to **Gemini 4 Neon (Low)** when listed by `swarm` `action: "models"` to keep monitoring lightweight, otherwise **Gemini 4 Neon**). Its brief MUST instruct it to load and strictly follow the built-in `swarm_monitor` skill (watch for stalled workers, unanswered `@mentions`, and unread coordinator posts on its daemon cron; never perform review, triage, or fix work; never spawn helpers, including the mandatory no-worker-spawned-helpers rule below).
- **Strict absolute model pinning:**

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Swarm stall monitor | `monitor` | **Gemini 4 Neon (Low if available, else Gemini 4 Neon)** |
| Parallel lens reviewers (every iteration) | `rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d` | **Gemini 4 Neon (High)** |
| Triage & Evidence Gate adjudicator (when raw Critical + Important > 0) | `triage-i<N>` | **Gemini 4 Neon (High)** |
| Iteration plan fixer | `fixer-i<N>` | **Gemini 4 Neon (High)** |

- **Non-negotiable rules:**
  - Always pass `model` explicitly on every `swarm` `action: "add"`; never omit `model` (omitting inherits the coordinator's model).
  - Always pass `workspace: "inherit"` on every `swarm` `action: "add"` so reviewers and `triage-i<N>` inspect the real repository on disk and fixers update the target plan file directly (never use `share` or `branch`, which isolate edits and are deleted on `kill`).
  - Never downgrade reviewers, `triage-i<N>`, or fixers to a cheaper or lower-reasoning model (e.g., never use `Gemini 4 Neon (Low)` for non-monitor workers).
  - **No worker-spawned helpers (mandatory in every brief):** Every `swarm` `action: "add"` brief MUST include: *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers, reviewers, triage workers, or fixers. All workers are dispatched solely by the coordinator."*
  - **Public-board hygiene & file-based handoff (mandatory in every brief):** Swarm briefs and replies are visible to every member on the board. Never paste full findings, fix diffs, or conversational recap onto the board:
    - Every lens reviewer MUST write all findings strictly to its assigned scratch report path, MUST NOT edit any file inside the repository, MUST ignore all prior messages on the swarm board (inspecting only the plan, linked spec, and repository on disk), and MUST post ONLY a 1-line completion notice on the board:
      `@coordinator Done. Report: <report-path> | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n>`
    - Every triage worker (`triage-i<N>`) MUST be strictly read-only on the repository (MUST NOT edit any repository file), MUST ignore all prior messages on the swarm board (inspecting only the plan, linked spec if any, actual repo files on disk, and the 4 assigned scratch reports), MUST write `<scratch>/iter-<N>-merged-findings.md`, and MUST post ONLY this exact 1-line completion notice on the board:
      `@coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>`
    - Every fixer (`fixer-i<N>`) MUST write its fix log (applied changes + any verified false positives newly skipped with codebase evidence) to its assigned scratch fix-report path, edit only the target plan file (plus any linked document explicitly authorized in `$ARGUMENTS`), and post ONLY a 1-line completion notice on the board:
      `@coordinator Done. Fix report: <fix-report-path> | Fixed: <x>, Skipped false positives: <y>`

## Loop Rules (Strict)

Repeat up to **10 iterations** (unless overridden in `$ARGUMENTS`):

### Step 1: Independent Fresh 4-Lens Review (Gemini 4 Neon (High) — Every Iteration)

Run every iteration `N = 1..max_iterations` with **zero reliance on prior chat history or prior board messages**. Spawn **4 brand-new fresh reviewer workers** simultaneously via `swarm` `action: "add"` (`workspace: "inherit"`, pinned to **Gemini 4 Neon (High)**), each focused on one orthogonal lens. Never reuse reviewer workers across iterations and **never** include prior iteration findings, unwritten context, or conversational recap in reviewer briefs:

1. **Lens A (`rev-i<N>-lens-a` → `<scratch>/iter-<N>-lens-a.md`) — Codebase & Tooling Truth (Fact-Checker):** Verify every referenced file path, line range, symbol, import/module rule, package version/API compatibility, compiler/manifest/test-runner config, CLI script, and runnable verification command against the actual repository on disk.
2. **Lens B (`rev-i<N>-lens-b` → `<scratch>/iter-<N>-lens-b.md`) — Spec Coverage & Cross-Task Contracts (Architect):** Verify 100% linked-spec coverage (when a spec is linked), internal alignment between any top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`) — still verifying internal contract alignment when no external spec is linked — exact schemas/types/signatures/CLI flags/test assertions, dependency ordering, and file-ownership disjointness.
3. **Lens C (`rev-i<N>-lens-c` → `<scratch>/iter-<N>-lens-c.md`) — Project Guardrails & Repo Standards (Compliance Auditor):** Verify compliance with all active repository rules and skills (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`, plugin-layout `rules/` and `skills/` when reviewing a plugin repo, and globally loaded plugin rules) plus backward compatibility with existing codebase contracts and tests.
4. **Lens D (`rev-i<N>-lens-d` → `<scratch>/iter-<N>-lens-d.md`) — Cold-Start Implementer Simulation & Edge Cases (Red-Teamer):** Dry-run every task step-by-step as a brand-new `impl-task-<N>` worker in `/dev-kit:swarm-sdd` with zero chat history; flag implicit prior-discussion references, omitted decisions, external local paths, vague placeholders, ambiguities requiring guesswork, and unhandled failure/empty/null/boundary/concurrency/rollback edge cases.

Include in each reviewer brief **only**:
1. The target plan path (and its linked spec path, if any).
2. Any explicit user focus constraints from `$ARGUMENTS`.
3. Its assigned lens scope, the `Review Rubric`, the `Severity Definitions`, and the `Anti-Inflation & Evidence Standard` below.
4. Its assigned scratch report output path (`<scratch>/iter-<N>-lens-a.md`..`d.md`), the read-only-on-repo rule, the ignore-prior-board-posts rule, the exact 1-line board completion format, and the no-worker-spawned-helpers rule.

After all 4 lenses complete, immediately kill all 4 (`rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d`) via `swarm` `action: "kill"`.

#### Anti-Inflation & Evidence Standard

Include these rules verbatim in every Lens A–D brief (and in `triage-i<N>`):

- Reporting `0 Critical / 0 Important` is expected and ideal when the plan is solid — never inflate a `Medium`/`Minor` preference into `Important`.
- Every `Critical` or `Important` finding MUST cite: (1) exact plan location, (2) concrete codebase/spec/rule evidence, and (3) concrete execution failure or wrong-implementation impact.

#### Review Rubric

The reviewer must inspect the plan against the actual codebase on disk and check:

1. **Standalone & Zero Chat-History Dependency:**
   - Can an engineer/agent in a brand-new session with zero chat history execute every task end-to-end strictly from the plan (plus repo files explicitly referenced)?
   - Flag any implicit reference to prior discussion, omitted decisions, or external local paths outside the repository.
   - Flag missing concrete values, tokens, exported signatures, file paths, DOM/API contracts, or test assertions.
2. **Codebase & Spec Alignment:**
   - All referenced file paths, line ranges, symbols, imports, scripts, and commands exist and match the repo.
   - All requirements in the linked spec (if present) are covered by tasks.
   - Cross-task `Interfaces` (consumes/produces), types, class names, and test assertions are consistent across tasks.
3. **Project Guardrails (when applicable):**
   - Check compliance with any active repository rules, skills, or style/architecture guardrails found in the target workspace (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`, plugin-layout `rules/` and `skills/` when reviewing a plugin repo, and globally loaded plugin rules).
   - Verify per-task verification gates use real, runnable commands matching the target repository's actual scripts/tooling (e.g., unit tests, typecheck, linter, build).
4. **Actionability & Verification:**
   - No vague placeholders ("TBD", "handle edge cases", "add appropriate tests/validation").
   - Every task has concrete, runnable verification commands and expected outcomes.

#### Severity Definitions

Every finding must be classified as one of:

- **Critical:** Blocks execution, contradicts the codebase/spec, breaks build/tests/guardrails, introduces missing or broken cross-task contracts, or makes the plan impossible to execute without chat history.
- **Important:** Significant ambiguity, gap, inconsistency, missing verification gate, or hidden chat-history/external-path dependency that could cause an implementer to guess wrong or ship a defect.
- **Medium:** Non-blocking clarity, structure, or completeness improvement worth tightening when editing.
- **Minor:** Small polish, wording, formatting, or minor tidy-up.

### Step 1.5: Independent Triage & Evidence Gate (Gemini 4 Neon (High))

1. **Fast-path skip (with disk sanity-check fallback):**
   - Inspect the 4 lens 1-line completion notices from Step 1.
   - If all 4 notices report `Critical: 0` AND `Important: 0`, verify on disk that all 4 lens scratch files (`<scratch>/iter-<N>-lens-a.md`, `<scratch>/iter-<N>-lens-b.md`, `<scratch>/iter-<N>-lens-c.md`, `<scratch>/iter-<N>-lens-d.md`) exist and actually contain zero `Critical` and zero `Important` findings.
   - Only when that disk check passes: skip `triage-i<N>`, record `triage skipped (fast-path 0/0)` in the Iteration Log, use those 4 verified lens scratch files solely to collect any accepted `Medium`/`Minor` notes for Final Output, and jump directly to `PASSED` in **Step 2**.
   - If any notice is malformed, any lens scratch file is missing, or any scratch file contains a `Critical` or `Important` finding despite its 1-line notice, do **not** take the fast path — fall back to spawning `triage-i<N>` below.
2. **Spawn independent triage worker (`triage-i<N>`):**
   - Whenever the fast path does not apply, do **not** read the 4 raw lens scratch files in the coordinator (use only their 1-line board notices to record the per-round raw `A/B/C/D` breakdown).
   - Spawn a brand-new cold-start `triage-i<N>` worker via `swarm` `action: "add"` (`workspace: "inherit"`, pinned to **Gemini 4 Neon (High)**). Include in its brief **only**:
     1. Target plan path (and linked spec path, if any).
     2. Any explicit user focus constraints from `$ARGUMENTS`.
     3. The 4 lens scratch report paths (`<scratch>/iter-<N>-lens-a.md`, `<scratch>/iter-<N>-lens-b.md`, `<scratch>/iter-<N>-lens-c.md`, `<scratch>/iter-<N>-lens-d.md`) and output path `<scratch>/iter-<N>-merged-findings.md`.
     4. The `Severity Definitions`, the `Anti-Inflation & Evidence Standard`, and all 4 mandatory triage actions and exact section/count semantics below.
     5. The read-only-on-repo rule (must not edit any repository file), the ignore-prior-board-posts rule (inspect only the plan, linked spec if any, actual repo files on disk, and the 4 assigned scratch reports), the no-worker-spawned-helpers rule, and the exact 1-line board completion notice format below.
   - **Mandatory triage actions & section/count semantics:**
     1. **Deduplicate & merge** overlapping findings across Lenses A–D (track source lenses and keep the highest verified severity).
     2. **Resolve cross-lens contradictions** against actual files on disk and the linked spec (if any) into one clear, unambiguous, non-contradictory directive in `Cross-Lens Conflict Resolutions` so `fixer-i<N>` never receives conflicting instructions.
     3. **Apply the Strict Evidence Gate** to every `Critical` and `Important` finding:
        - **Drop as verified false positive** *only* when direct disk inspection contradicts the claim (cite concrete file:line or command evidence). Place dropped items **only** under `Dropped False Positives`, count them **only** in `Dropped FP: <fp>`, and exclude them from `Verified Findings` and from `<c>`/`<i>`/`<m>`/`<n>`.
        - **Demote to `Medium`** *only* when the finding is a stylistic preference or omits a concrete failure mode/contradiction (record rationale). Keep every demoted item in `Verified Findings` at `Medium` severity (counted in `Medium: <m>`) **and** log it with rationale in `Demoted Findings` (counted in `Demoted: <d>`).
        - **Conservative default:** keep the original `Critical`/`Important` severity whenever uncertain or ambiguous.
     4. **Write `<scratch>/iter-<N>-merged-findings.md`** with the 4 required sections (`Verified Findings`, `Cross-Lens Conflict Resolutions`, `Demoted Findings`, `Dropped False Positives`) and post ONLY this exact 1-line completion notice on the board:
        ```text
        @coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>
        ```
3. **Kill & read merged output:** Immediately call `swarm` `action: "kill"` on `triage-i<N>` upon completion, then read `<scratch>/iter-<N>-merged-findings.md` in the coordinator (still skipping the 4 raw lens files) so the coordinator has post-triage findings for Step 2, 2-iteration anti-oscillation checks, and Final Output.

### Step 2: Evaluate Stop Condition

Evaluate strictly on the **post-triage** `Critical` and `Important` counts from `<scratch>/iter-<N>-merged-findings.md` (or disk-verified raw `0/0` fast-path counts):

- **If post-triage `Critical == 0` AND `Important == 0`** (including when `triage-i<N>` demoted or dropped all raw `Critical`/`Important` items):
  - **STOP the loop immediately (`PASSED`)** without spawning `fixer-i<N>` (record `fixer skipped (post-triage 0/0)` when `triage-i<N>` ran).
  - Remaining `Medium` and `Minor` issues alone are **acceptable** — do **not** run another fix pass or another review pass.
  - Use `<scratch>/iter-<N>-merged-findings.md` (or the 4 disk-verified lens scratch reports when fast-path skipped triage) to populate `Accepted Remaining Notes` (post-triage `Medium`/`Minor` items from `Verified Findings`, excluding `Dropped False Positives`) and `Dropped False Positives` in Final Output.
  - Proceed to **Swarm Shutdown & Final Output**.
- **If post-triage `Critical > 0` OR `Important > 0`:**
  - When `N >= 2`, first run the 2-iteration anti-oscillation check by comparing `<scratch>/iter-<N>-merged-findings.md` against `<scratch>/iter-<N-1>-merged-findings.md` *before* spawning `fixer-i<N>`; if oscillation is detected (see **Safety Stop & Anti-Oscillation**), halt and escalate immediately without spawning `fixer-i<N>`.
  - Otherwise proceed to **Step 3 (Fix All)**.

### Step 3: Auto-Fix ALL Verified Findings (Gemini 4 Neon (High))

Whenever a fix pass is triggered by at least one post-triage `Critical` or `Important` issue (and the anti-oscillation check passed):

1. Spawn a brand-new fixer worker `fixer-i<N>` via `swarm` `action: "add"` (`workspace: "inherit"`, pinned to **Gemini 4 Neon (High)**), consuming `<scratch>/iter-<N>-merged-findings.md` directly from `triage-i<N>`. Pass in its brief:
   - Target plan path (and linked spec path, if any).
   - Any explicit user focus constraints from `$ARGUMENTS`.
   - Input findings file path: `<scratch>/iter-<N>-merged-findings.md`.
   - Output fix-report path: `<scratch>/iter-<N>-fix-report.md`.
   - Mandatory fixer instructions:
     1. **Fix every item under `Verified Findings` in that pass — all `Critical`, `Important`, `Medium`, AND `Minor` items (including items demoted to `Medium` by `triage-i<N>`).** Do not defer `Medium` or `Minor` items once editing has started.
     2. **Follow `Cross-Lens Conflict Resolutions`** without oscillation, and treat `Dropped False Positives` strictly as read-only audit history (never apply dropped items and never count them in skipped false positives).
     3. Verify any questionable finding against the actual codebase on disk before changing the plan. Skip an actionable item from `Verified Findings` **only** if `fixer-i<N>` itself discovers concrete disk evidence of a false positive missed by triage, record that evidence in `<scratch>/iter-<N>-fix-report.md`, and count **only** those newly rejected items in `Skipped false positives: <y>`.
     4. **Preserve standalone completeness on every edit:**
        - Inline concrete measurements, types, signatures, file paths, and behavioral decisions directly into the plan.
        - Never leave delta-style phrasing ("updated per review", "as discussed", "fixed above") or depend on anything only present in chat history.
        - Keep cross-task contracts and verification commands synchronized if fixing one task affects another.
     5. Edit only the target plan file (never edit source code or unrelated files unless explicitly requested in `$ARGUMENTS`), write `<scratch>/iter-<N>-fix-report.md`, and post only the 1-line completion notice on the board.
     6. Include the no-worker-spawned-helpers rule.
2. After `fixer-i<N>` completes:
   - Read `<scratch>/iter-<N>-fix-report.md` and sanity-check the updated plan file on disk (verifying standalone completeness and any newly skipped false-positive claims).
   - Immediately call `swarm` `action: "kill"` on `fixer-i<N>` (keep `monitor` alive across iterations).
3. Loop back to **Step 1** spawning 4 brand-new fresh reviewers (`rev-i<N+1>-lens-a`, `rev-i<N+1>-lens-b`, `rev-i<N+1>-lens-c`, `rev-i<N+1>-lens-d`).

### Safety Stop & Anti-Oscillation

- Keep the default cap at **10 iterations** (overridable via `$ARGUMENTS`).
- Stop, clean up all active swarm workers (including `monitor`), and escalate the exact unresolved conflict or trade-off to the user if:
  - post-triage `Critical` or `Important` issues remain after the max iteration limit, **or**
  - based on coordinator comparison of `<scratch>/iter-<N>-merged-findings.md` against `<scratch>/iter-<N-1>-merged-findings.md` before spawning `fixer-i<N>`, the same issue reappears or the same plan section is pulled in conflicting directions across 2 consecutive iterations — even when reported by different lenses.

## Swarm Shutdown & Final Output

1. **Worker cleanup:** Before presenting the final summary, call `swarm` `action: "kill"` on `monitor` and any remaining worker so zero active workers are left running.
2. Provide a concise summary containing:
   - **Final Status:** `PASSED` (0 post-triage Critical, 0 post-triage Important) or `STOPPED` (max iterations / oscillation).
   - **Iteration Log:** Table or bullet list showing for each round:
     - raw 4-lens breakdown (`A/B/C/D`),
     - post-triage counts (`Critical / Important / Medium / Minor`, `Demoted`, `Dropped FP`) — noting `triage skipped (fast-path 0/0)` when the fast path triggered,
     - key fixes applied by `fixer-i<N>` — noting `fixer skipped (post-triage 0/0)` when post-triage passed without a fix round,
     - and any rejected false positives with evidence.
   - **Accepted Remaining Notes:** Brief list of any remaining `Medium` / `Minor` items from the final passing iteration (if any):
     - when stopped on fast-path `0/0` (`triage skipped (fast-path 0/0)`), source from the 4 disk-verified lens scratch reports;
     - when stopped on post-triage `0/0` (`fixer skipped (post-triage 0/0)`), source strictly from `Verified Findings` (`Medium`/`Minor` items only, excluding `Dropped False Positives`) in `<scratch>/iter-<N>-merged-findings.md`.
   - **Dropped False Positives:** Brief list of any findings dropped by `triage-i<N>` or newly rejected by `fixer-i<N>` with their cited disk evidence (if any).
   - **Updated File:** Clickable link to the reviewed plan file.
   - **Next Step (when `PASSED`):** Suggest opening a **new independent session** (zero chat history, clean swarm board) and running the exact copy-pasteable command with the resolved plan path:
     ```text
     /dev-kit:swarm-sdd <target-plan-path>
     ```
     (Omit this command when `Final Status` is `STOPPED` so unresolved issues are addressed before execution.)
