# Plan Reviewer Rubric & Lens Scopes

Reference for `rev-i<N>-lens-a` through `rev-i<N>-lens-d` (and `triage-i<N>` for severity & anti-inflation criteria). Read this file before inspecting the plan (if already preloaded via a `ctx-i<N>` fork, use the preloaded content directly without re-reading).

## Lens Scopes

Inspect **only** your assigned lens against the target plan, linked spec (if any), and actual repository on disk:

- **Lens A — Codebase & Tooling Truth:** Verify file paths, line ranges, symbols, imports, package versions/APIs, configs/manifests, CLI scripts, and runnable verification commands against disk.
- **Lens B — Spec Coverage & Cross-Task Contracts:** Verify 100% linked-spec coverage (if linked), alignment between the top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`) even without an external spec, schemas/types/signatures/CLI flags/test assertions, dependency order, and file-ownership disjointness.
- **Lens C — Project Guardrails & Repo Standards:** Verify compliance with all active repo rules/skills noted in the brief plus backward compatibility with existing contracts and tests.
- **Lens D — Cold-Start Simulation & Edge Cases:** Dry-run every task as a fresh `impl-task-<N>` worker with zero chat history; flag implicit references, omitted decisions, external local paths, vague placeholders, ambiguities, unhandled failure/empty/null/boundary/concurrency/rollback edge cases, and **oversized tasks** bundling >12–15 non-mechanical, independently verifiable files or unrelated subsystems without splitting (exempting uniform mechanical batch edits already governed by SDD's `batching.md`).

## Anti-Inflation & Evidence Standard

Applies to every Lens A–D reviewer and `triage-i<N>`:

- Reporting `0 Critical / 0 Important` is expected and ideal when the plan is solid — never inflate a `Medium`/`Minor` preference into `Important`.
- Every `Critical` or `Important` finding MUST cite:
  1. Exact plan location (section/task/line).
  2. Concrete codebase, spec, or rule evidence verified on disk.
  3. Concrete execution failure or wrong-implementation impact.

## Review Rubric

Inspect the plan against the actual repository on disk:

1. **Standalone & Zero Chat-History Dependency:** Executable cold-start from plan + referenced repo files only; no prior-discussion references, omitted decisions, external local paths, or missing concrete values/tokens/signatures/paths/assertions.
2. **Codebase & Spec Alignment:** Referenced paths, lines, symbols, imports, scripts, and commands match disk; linked spec requirements covered; cross-task `Interfaces`, types, and assertions consistent.
3. **Project Guardrails:** Complies with all active repo/plugin rules and skills noted in the brief; per-task verification gates use real runnable commands.
4. **Actionability, Sizing & Verification:** No vague placeholders ("TBD", "handle edge cases", "add appropriate tests"); tasks stay right-sized (flag as `Important` when a single task bundles >12–15 non-mechanical, independently verifiable files or unrelated subsystems without splitting, exempting uniform mechanical batch edits governed by SDD's `batching.md`); every task has runnable commands and expected outcomes.

## Severity Definitions

- **Critical:** Blocks execution, contradicts codebase/spec, breaks build/tests/guardrails, breaks cross-task contracts, or requires chat history.
- **Important:** Significant ambiguity, gap, inconsistency, missing gate, hidden external/chat dependency risking wrong implementation, or oversized task scope (>12–15 non-mechanical, independently verifiable files or unrelated subsystems without splitting).
- **Medium:** Non-blocking clarity, structure, or completeness improvement.
- **Minor:** Small polish, wording, formatting, or tidy-up.

## Reporting & Hygiene Rules

- You are strictly **read-only** on the repository. Never edit repo files, never create files inside the repo, and ignore all prior swarm board posts.
- Keep verification context lean: use targeted searches and `StartLine`/`EndLine` ranges on large repository files rather than reading entire unrelated files, and inspect failures/tail only for verbose command output. Never use `swarm_wait` to poll background commands.
- Write your full findings report **only** to your assigned scratch file (`<scratch>/iter-<N>-lens-<x>.md`) using concise `file:line` references (no lengthy diff blocks).
- Post **only** this exact 1-line completion notice on the swarm board:
  `@coordinator Done. Report: <report-path> | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n>`
