---
name: review-fix-plan
description: >-
  Manual slash command only (never auto-invoke). Run an iterative review and
  auto-fix loop on an implementation plan (or spec) via the swarm tool until
  zero Critical and Important issues remain, with strictly pinned worker models:
  Gemini 4 Carbon for every plan reviewer, and Gemini 4 Neon for every plan
  fixer and stall monitor, keeping the document standalone with zero
  chat-history dependency.
disable-model-invocation: true
---

# Iterative Plan Review & Auto-Fix Loop (Swarm)

## User Input

```text
$ARGUMENTS
```

If `$ARGUMENTS` is provided, use any file path specified as the target document and apply any additional focus instructions or max-iteration override (without weakening manual-only invocation, strict model pinning, or fresh-eyes isolation).

## Target Resolution

1. Identify the target plan (and its referenced spec, if linked in the plan header):
   - Use the path from `$ARGUMENTS` if given.
   - Otherwise, use the active plan file from the current session (e.g., under `docs/superpowers/plans/`).
   - If no target plan is identifiable, ask the user which file to review before starting the swarm.
2. Enforce the standalone-plans rule already loaded globally by the `dev-kit` plugin throughout the cycle, and note any repo-local planning or project rules present in the active target repository (`.agents/rules/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`).
3. Prepare a per-run scratch directory outside the repository (e.g., `<appDataDir>/brain/<conversation-id>/scratch/review-fix-plan/`) for all reviewer reports, merged findings, and fixer reports so full review payloads stay off the shared swarm board.

> **Session hygiene note:** If you intend to execute the approved plan afterward with `/dev-kit:swarm-sdd`, run `/dev-kit:swarm-sdd` in a **separate fresh session** so SDD starts with zero chat history and a clean swarm board.

## Swarm Activation & Strict Model Pinning

- **Mandatory Swarm tool:** This skill explicitly instructs you to call the `swarm` tool (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for reviewers, fixers, or the stall monitor.
- **Swarm startup:**
  1. Set a short descriptive swarm title with `swarm` `action: "title"` (e.g., `Plan review: <plan-basename>`).
  2. If `swarm_pane` is available, load and update it for coordinator UI visibility without pausing or weakening loop rules.
  3. Call `swarm` `action: "models"` (with `all: true` if needed) once before the first `add` to verify the exact accepted model identifiers/display names for **Gemini 4 Carbon** and **Gemini 4 Neon** (including **Gemini 4 Neon (Low)** if listed).
  4. If `swarm_monitor` is available, spawn a dedicated stall `monitor` worker (`name: "monitor"`, `workspace: "inherit"`, pinned to **Gemini 4 Neon** — preferring `Gemini 4 Neon (Low)` when listed by `swarm` `action: "models"` to keep monitoring lightweight, otherwise `Gemini 4 Neon`). Its brief MUST instruct it to load and strictly follow the built-in `swarm_monitor` skill (watch for stalled workers, unanswered `@mentions`, and unread coordinator posts on its daemon cron; never perform review or fix work; never spawn helpers, including the mandatory no-worker-spawned-helpers rule below).
- **Strict absolute model pinning:**

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Swarm stall monitor | `monitor` | **Gemini 4 Neon (Low if available, else Gemini 4 Neon)** |
| Iteration 1 parallel lens reviewers | `rev-i1-lens-a`, `rev-i1-lens-b`, `rev-i1-lens-c` | **Gemini 4 Carbon** |
| Iteration 2+ fresh verification reviewer | `rev-i<N>` | **Gemini 4 Carbon** |
| Iteration plan fixer | `fixer-i<N>` | **Gemini 4 Neon** |

- **Non-negotiable rules:**
  - Always pass `model` explicitly on every `swarm` `action: "add"`; never omit `model` (omitting inherits the coordinator's model).
  - Always pass `workspace: "inherit"` on every `swarm` `action: "add"` so reviewers inspect the real repository on disk and fixers update the target plan file directly (never use `share` or `branch`, which isolate edits and are deleted on `kill`).
  - Never downgrade Iteration 2+ verification reviewers to a cheaper model, and never swap reviewer/fixer models.
  - **No worker-spawned helpers (mandatory in every brief):** Every `swarm` `action: "add"` brief MUST include: *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers, reviewers, or fixers. All workers are dispatched solely by the coordinator."*
  - **Public-board hygiene & file-based handoff (mandatory in every brief):** Swarm briefs and replies are visible to every member on the board. Never paste full findings, fix diffs, or conversational recap onto the board:
    - Every reviewer MUST write all findings strictly to its assigned scratch report path, MUST NOT edit any file inside the repository, MUST ignore all prior messages on the swarm board (inspecting only the plan, linked spec, and repository on disk), and MUST post ONLY a 1-line completion notice on the board:
      `@coordinator Done. Report: <report-path> | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n>`
    - Every fixer MUST write its fix log (applied changes + any verified false positives skipped with codebase evidence) to its assigned scratch fix-report path, edit only the target plan file (plus any linked document explicitly authorized in `$ARGUMENTS`), and post ONLY a 1-line completion notice on the board:
      `@coordinator Done. Fix report: <fix-report-path> | Fixed: <x>, Skipped false positives: <y>`

## Loop Rules (Strict)

Repeat up to **10 iterations** (unless overridden in `$ARGUMENTS`):

### Step 1: Independent Fresh Review (Gemini 4 Carbon)

Run every review with **zero reliance on prior chat history or prior board messages**:

- **Iteration 1 — Parallel Multi-Lens Review (3 orthogonal reviewers in parallel):**
  - Spawn **3 fresh reviewer workers** simultaneously via `swarm` `action: "add"` (`workspace: "inherit"`, pinned to **Gemini 4 Carbon**), each focused on one orthogonal lens so distinct classes of defects are caught in a single round rather than trickling across sequential passes:
    1. **`rev-i1-lens-a` — Lens A (Codebase & Tooling Truth):** Verify every referenced file path, line range, symbol, import/module resolution rule, compiler/manifest/test-runner config, CLI script, and verification command against the actual repository on disk. Output path: `<scratch>/iter-1-lens-a.md`.
    2. **`rev-i1-lens-b` — Lens B (Spec Coverage & Cross-Task Contracts):** Verify 100% coverage of the linked spec (if present), internal alignment between any top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`), exact schemas/types/signatures/CLI flags/test assertions, and task dependency ordering. Output path: `<scratch>/iter-1-lens-b.md`.
    3. **`rev-i1-lens-c` — Lens C (Guardrails, Edge Cases & Standalone Executability):** Verify compliance with all active repository rules and skills (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`), zero chat-history or external local-path dependency, absence of vague placeholders, realistic edge/failure cases, and backward compatibility with existing tests and contracts. Output path: `<scratch>/iter-1-lens-c.md`.
  - Include in each reviewer brief **only**:
    1. The target plan path (and its linked spec path, if any).
    2. Any explicit user focus constraints from `$ARGUMENTS`.
    3. Its assigned lens scope, the Review Rubric, and the Severity Definitions below.
    4. Its assigned scratch report output path, the read-only-on-repo rule, the ignore-prior-board-posts rule, the 1-line board completion format, and the no-worker-spawned-helpers rule.
  - After all 3 reviewers complete, read their 3 scratch report files, **kill all 3 reviewers** (`rev-i1-lens-a`, `rev-i1-lens-b`, `rev-i1-lens-c`) via `swarm` `action: "kill"`, and **merge and deduplicate** overlapping findings into a single unified list (keeping the highest reported severity when two lenses report the same issue) before evaluating the Stop Condition.
- **Iteration 2+ — Single Fresh Verification Review:**
  - Spawn **1 brand-new reviewer worker** `rev-i<N>` via `swarm` `action: "add"` (`workspace: "inherit"`, pinned to **Gemini 4 Carbon**) covering the full Review Rubric to verify all fixes from the previous round and catch any regressions or remaining issues. Never reuse an earlier reviewer worker across iterations, and **never** include conversational recap, prior iteration findings, or unwritten context in the brief.
  - Include in the brief **only**:
    1. The target plan path (and its linked spec path, if any).
    2. Any explicit user focus constraints from `$ARGUMENTS`.
    3. The Review Rubric & Severity Definitions below.
    4. Its assigned scratch report output path (`<scratch>/iter-<N>.md`), the read-only-on-repo rule, the ignore-prior-board-posts rule, the 1-line board completion format, and the no-worker-spawned-helpers rule.
  - After `rev-i<N>` completes, read `<scratch>/iter-<N>.md` and immediately call `swarm` `action: "kill"` on `rev-i<N>` before proceeding.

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
   - Check compliance with any active repository rules, skills, or style/architecture guardrails found in the target workspace (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`).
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

### Step 2: Evaluate Stop Condition

Count valid findings from the current iteration:

- **If `Critical == 0` AND `Important == 0`:**
  - **STOP the loop immediately.**
  - Remaining `Medium` and `Minor` issues alone are **acceptable** — do **not** run another fix pass or another review pass.
  - Proceed to **Swarm Shutdown & Final Output**.
- **If `Critical > 0` OR `Important > 0`:**
  - Proceed to **Step 3 (Fix All)**.

### Step 3: Auto-Fix ALL Reported Issues (Gemini 4 Neon)

Whenever a fix pass is triggered by at least one `Critical` or `Important` issue:

1. Write the unified deduplicated findings list for iteration `<N>` to `<scratch>/iter-<N>-merged-findings.md`.
2. Spawn a brand-new fixer worker `fixer-i<N>` via `swarm` `action: "add"` (`workspace: "inherit"`, pinned to **Gemini 4 Neon**). Pass in its brief:
   - Target plan path (and linked spec path, if any).
   - Any explicit user focus constraints from `$ARGUMENTS`.
   - Input findings file path: `<scratch>/iter-<N>-merged-findings.md`.
   - Output fix-report path: `<scratch>/iter-<N>-fix-report.md`.
   - Mandatory fixer instructions:
     1. **Fix every valid finding in that pass — `Critical`, `Important`, `Medium`, AND `Minor`.** Do not defer `Medium` or `Minor` items once editing has started.
     2. Verify any questionable finding against the actual codebase on disk before changing the plan. Skip a finding **only** if it is a verified false positive, and record concrete codebase evidence in `<scratch>/iter-<N>-fix-report.md`.
     3. **Preserve standalone completeness on every edit:**
        - Inline concrete measurements, types, signatures, file paths, and behavioral decisions directly into the plan.
        - Never leave delta-style phrasing ("updated per review", "as discussed", "fixed above") or depend on anything only present in chat history.
        - Keep cross-task contracts and verification commands synchronized if fixing one task affects another.
     4. Edit only the target plan file (never edit source code or unrelated files unless explicitly requested in `$ARGUMENTS`), write `<scratch>/iter-<N>-fix-report.md`, and post only the 1-line completion notice on the board.
     5. Include the no-worker-spawned-helpers rule.
3. After `fixer-i<N>` completes:
   - Read `<scratch>/iter-<N>-fix-report.md` and sanity-check the updated plan file on disk (verifying standalone completeness and any skipped false-positive claims).
   - Immediately call `swarm` `action: "kill"` on `fixer-i<N>` (keep `monitor` alive across iterations).
4. Loop back to **Step 1** with a brand-new fresh reviewer `rev-i<N+1>`.

### Safety Stop & Anti-Oscillation

- If `Critical` or `Important` issues remain after iteration 10, or if the same issue reappears / oscillates across 2 consecutive iterations, **stop**, clean up all active swarm workers (including `monitor`), and present the exact unresolved conflict or trade-off to the user rather than looping indefinitely.

## Swarm Shutdown & Final Output

1. **Worker cleanup:** Before presenting the final summary, call `swarm` `action: "kill"` on `monitor` and any remaining worker so zero active workers are left running.
2. Provide a concise summary containing:
   - **Final Status:** `PASSED` (0 Critical, 0 Important) or `STOPPED` (max iterations / oscillation).
   - **Iteration Log:** Table or bullet list showing each round's counts (`Critical / Important / Medium / Minor`, noting the merged 3-lens parallel breakdown on Iteration 1), key fixes applied by `fixer-i<N>`, and any rejected false positives with evidence.
   - **Accepted Remaining Notes:** Brief list of any remaining `Medium` / `Minor` items from the final passing review (if any).
   - **Updated File:** Clickable link to the reviewed plan file.
   - **Next Step (when `PASSED`):** Suggest opening a **new independent session** (zero chat history, clean swarm board) and running the exact copy-pasteable command with the resolved plan path:
     ```text
     /dev-kit:swarm-sdd <target-plan-path>
     ```
     (Omit this command when `Final Status` is `STOPPED` so unresolved issues are addressed before execution.)
