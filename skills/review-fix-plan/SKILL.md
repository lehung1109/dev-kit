---
name: review-fix-plan
description: >-
  Manual slash command only (never auto-invoke). Run an iterative review and
  auto-fix loop on an implementation plan (or spec) until zero Critical and
  Important issues remain, fixing all severities whenever a fix pass runs and
  keeping the document standalone with zero chat-history dependency.
disable-model-invocation: true
---

# Iterative Plan Review & Auto-Fix Loop

## User Input

```text
$ARGUMENTS
```

If `$ARGUMENTS` is provided, use any file path specified as the target document and apply any additional focus instructions or max-iteration override.

## Target Resolution

1. Identify the target plan (and its referenced spec, if linked in the plan header):
   - Use the path from `$ARGUMENTS` if given.
   - Otherwise, use the active plan file from the current session (e.g., under `docs/superpowers/plans/`).
   - If no target plan is identifiable, ask the user which file to review before starting the loop.
2. Enforce the standalone-plans rule already loaded globally by the `dev-kit` plugin throughout the cycle, and read any repo-local planning or project rules present in the active target repository (`.agents/rules/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`).

## Loop Rules (Strict)

Repeat up to **10 iterations** (unless overridden in `$ARGUMENTS`):

### Step 1: Independent Fresh Review

Run every review with **zero reliance on prior chat history**:

- **Iteration 1 — Parallel Multi-Lens Review (3 orthogonal reviewers in parallel):**
  - Dispatch **3 fresh read-only reviewer subagents** (`TypeName: "research"`) simultaneously, each focused on one orthogonal lens so distinct classes of defects are caught in a single round rather than trickling across sequential passes:
    1. **Lens A — Codebase & Tooling Truth:** Verify every referenced file path, line range, symbol, import/module resolution rule, compiler/manifest/test-runner config, CLI script, and verification command against the actual repository on disk.
    2. **Lens B — Spec Coverage & Cross-Task Contracts:** Verify 100% coverage of the linked spec (if present), internal alignment between any top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`), exact schemas/types/signatures/CLI flags/test assertions, and task dependency ordering.
    3. **Lens C — Guardrails, Edge Cases & Standalone Executability:** Verify compliance with all active repository rules and skills (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`), zero chat-history or external local-path dependency, absence of vague placeholders, realistic edge/failure cases, and backward compatibility with existing tests and contracts.
  - Pass each reviewer **only**:
    1. The target plan path (and its linked spec path, if any).
    2. Any explicit user focus constraints from `$ARGUMENTS`.
    3. Its assigned lens scope, the Review Rubric, and the Severity Definitions below.
  - After all 3 reviewers return, **merge and deduplicate** overlapping findings into a single unified list (keeping the highest reported severity when two lenses report the same issue) before evaluating the Stop Condition.
  - If subagents are unavailable, run Lenses A, B, and C sequentially as 3 separate fresh-eyes passes from disk before editing.
- **Iteration 2+ — Single Fresh Verification Review:**
  - Dispatch **1 fresh read-only reviewer subagent** (`TypeName: "research"`) covering the full Review Rubric to verify all fixes from the previous round and catch any regressions or remaining issues. Never reuse an earlier reviewer subagent across iterations, and **never** include conversational recap or unwritten context from this chat in the reviewer's prompt.
  - Pass the reviewer **only**:
    1. The target plan path (and its linked spec path, if any).
    2. Any explicit user focus constraints from `$ARGUMENTS`.
    3. The Review Rubric & Severity Definitions below.
  - If subagents are unavailable, re-read the target file and referenced codebase files strictly from disk with fresh eyes, treating anything not written in the document or repo as missing.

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
  - Proceed to **Final Output**.
- **If `Critical > 0` OR `Important > 0`:**
  - Proceed to **Step 3 (Fix All)**.

### Step 3: Auto-Fix ALL Reported Issues

Whenever a fix pass is triggered by at least one `Critical` or `Important` issue:

1. **Fix every valid finding in that pass — `Critical`, `Important`, `Medium`, AND `Minor`.** Do not defer `Medium` or `Minor` items once editing has started.
2. Verify any questionable finding against the actual codebase before changing the plan. Skip a finding **only** if it is a verified false positive, and note the evidence in your iteration log.
3. **Preserve standalone completeness on every edit:**
   - Inline concrete measurements, types, signatures, file paths, and behavioral decisions directly into the plan.
   - Never leave delta-style phrasing ("updated per review", "as discussed", "fixed above") or depend on anything only present in chat history.
   - Keep cross-task contracts and verification commands synchronized if fixing one task affects another.
4. Loop back to **Step 1** with a brand-new fresh reviewer.

### Safety Stop & Anti-Oscillation

- If `Critical` or `Important` issues remain after iteration 10, or if the same issue reappears / oscillates across 2 consecutive iterations, **stop** and present the exact unresolved conflict or trade-off to the user rather than looping indefinitely.

## Final Output

Provide a concise summary containing:

1. **Final Status:** `PASSED` (0 Critical, 0 Important) or `STOPPED` (max iterations / oscillation).
2. **Iteration Log:** Table or bullet list showing each round's counts (`Critical / Important / Medium / Minor`, noting the merged 3-lens parallel breakdown on Iteration 1), key fixes applied, and any rejected false positives.
3. **Accepted Remaining Notes:** Brief list of any remaining `Medium` / `Minor` items from the final passing review (if any).
4. **Updated File:** Clickable link to the reviewed plan file.
