# Design: 4-Lens Per-Iteration `review-fix-plan` with Independent Triage Worker

**Date:** 2026-12-14  
**Target Repository:** `dev-kit` (`skills/review-fix-plan/SKILL.md`, `README.md`, `plugin.json`)  
**Change Size:** Small change

## 1. Intent & Why

Upgrade `/dev-kit:review-fix-plan` so every review iteration — not just Iteration 1 — runs parallel, orthogonal multi-lens review with an independent Evidence Gate before triggering a fix pass.

Previously, Iteration 1 ran 3 lenses (`rev-i1-lens-a/b/c`) while Iteration 2+ collapsed into 1 generalist reviewer (`rev-i<N>`), and Lens C combined two distinct cognitive modes (compliance auditing + cold-start implementer simulation). When `fixer-i1` made substantial edits across contracts or tasks, a single Iteration 2+ reviewer risked attention dilution and missed regressions. Quota is not a constraint for this workflow; maximizing pre-execution plan quality before `/dev-kit:swarm-sdd` is the top priority.

## 2. Goals, Non-Goals & Anti-Goals

- **Goals:**
  - Run **4 orthogonal parallel reviewers** (Lens A–D, all pinned to **Gemini 4 Carbon**) on **every iteration** `1..N`.
  - Add a dedicated **triage & Evidence Gate worker (`triage-i<N>`, Gemini 4 Carbon)** after the 4 lenses finish whenever any raw `Critical` or `Important` finding is reported, keeping coordinator context clean and guaranteeing disk-verified adjudication on Carbon regardless of coordinator model.
  - Prevent severity inflation and cross-lens oscillation while preserving fast convergence to `0 Critical / 0 Important`.
  - Keep `README.md` and `plugin.json` (`1.7.0` → `1.8.0`) synchronized and valid under `agy plugin validate --strict .`.
- **Non-Goals:**
  - Parallelizing plan fixers (remains 1 `fixer-i<N>` per fix pass to avoid conflicting edits to one plan file).
  - Changing `/dev-kit:swarm-sdd` or `rules/AGENTS.md`.
  - Splitting `review-fix-plan` into external `references/` files.
- **Anti-Goals:**
  - Coordinator or triage worker guessing away real defects without concrete disk evidence.
  - Unbounded loops caused by 4 reviewers inflating stylistic `Medium` preferences into `Important` or pulling the same section in opposite directions across rounds.

## 3. Constraints

- Strictly preserve manual-only invocation (`disable-model-invocation: true`), native `swarm` tool dispatch (never `invoke_subagent`), `workspace: "inherit"` on every worker, no-worker-spawned-helpers rule, file-based scratch handoffs, and 1-line public board notices.
- Swarm roster names must remain valid (`<= 24` chars, lowercase `a-z0-9-_`).
- Must pass `agy plugin validate --strict .` in the repository root.

## 4. Approaches Considered

1. **Approach 1 — Coordinator runs Merge & Evidence Gate directly (single-file `SKILL.md`):**
   - *Trade-off:* Zero extra sequential hop per iteration and fewer worker lifecycle transitions, but the coordinator must read all 4 reports every round and Evidence Gate quality depends on whichever model the coordinator runs on.
2. **Approach 2 — Dedicated `triage-i<N>` worker (Gemini 4 Carbon) runs Merge, Conflict Resolution & Evidence Gate (Picked):**
   - *Trade-off:* Adds one sequential worker hop (~30–60s) on iterations with raw `Critical`/`Important` findings, **in exchange for** keeping coordinator context minimal across many rounds and guaranteeing that cross-lens conflict resolution and disk verification always run on Gemini 4 Carbon.
3. **Rejected — Multi-file `references/` split for lens rubrics:**
   - Unnecessary indirection for a ~200-line skill; adds startup reads and diverges from `dev-kit`'s compact single-file skill convention.

**Selection:** User picked **Approach 2**.

## 5. Decided Design & Cross-Cutting Contracts

### 5.1 Strict Model Pinning & Roster Naming (Every Iteration `N`)

| Role | Roster Name Pattern | Required Model | Workspace | Lifecycle |
|---|---|---|---|---|
| Stall monitor | `monitor` | **Gemini 4 Neon (Low if available, else Gemini 4 Neon)** | `inherit` | Persists across iterations; killed at shutdown |
| Parallel lens reviewers (every iteration) | `rev-i<N>-lens-a`, `rev-i<N>-lens-b`, `rev-i<N>-lens-c`, `rev-i<N>-lens-d` | **Gemini 4 Carbon** | `inherit` | Spawned together in Step 1; all 4 killed on completion |
| Triage & Evidence Gate worker (when raw `Critical + Important > 0`) | `triage-i<N>` | **Gemini 4 Carbon** | `inherit` | Spawned after all 4 lenses finish; killed on completion |
| Plan fixer (when post-triage `Critical + Important > 0`) | `fixer-i<N>` | **Gemini 4 Neon** | `inherit` | Spawned in Step 3; killed on completion |

### 5.2 Four Orthogonal Lenses (Every Iteration `N`)

- **Lens A (`rev-i<N>-lens-a` → `<scratch>/iter-<N>-lens-a.md`) — Codebase & Tooling Truth (Fact-Checker):** Verify every referenced file path, line range, symbol, import/module rule, package version/API compatibility, compiler/manifest/test-runner config, CLI script, and runnable verification command against the live repo on disk.
- **Lens B (`rev-i<N>-lens-b` → `<scratch>/iter-<N>-lens-b.md`) — Spec Coverage & Cross-Task Contracts (Architect):** Verify 100% linked-spec coverage, alignment between any top-level contract map and every task's `Interfaces` (`Consumes`/`Produces`), exact schemas/types/signatures/CLI flags/test assertions, dependency order, and file-ownership disjointness.
- **Lens C (`rev-i<N>-lens-c` → `<scratch>/iter-<N>-lens-c.md`) — Project Guardrails & Repo Standards (Compliance Auditor):** Verify compliance with all active repository rules/skills (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/instructions/`, and globally loaded plugin rules) plus backward compatibility with existing codebase contracts and tests.
- **Lens D (`rev-i<N>-lens-d` → `<scratch>/iter-<N>-lens-d.md`) — Cold-Start Implementer Simulation & Edge Cases (Red-Teamer):** Act as a brand-new `impl-task-<N>` worker in `/dev-kit:swarm-sdd` with zero chat history and dry-run every task step-by-step: catch implicit prior-discussion references, omitted decisions, external local paths, vague placeholders, ambiguities requiring guesswork, and unhandled failure/empty/null/boundary/concurrency/rollback edge cases.

**Anti-Inflation Standard (mandatory in every Lens A–D brief):**
- Explicitly state that reporting `0 Critical / 0 Important` is expected and ideal when the plan is solid — never inflate a `Medium`/`Minor` preference into `Important`.
- Every `Critical` or `Important` finding must cite: (1) exact plan location, (2) concrete codebase/spec/rule evidence, and (3) concrete failure mode or wrong-implementation impact.

### 5.3 Independent Triage & Evidence Gate (`triage-i<N>`)

- **Fast-path skip (builder/designer call):** If all 4 lens completion notices already report `Critical: 0, Important: 0`, skip `triage-i<N>` and proceed straight to `PASSED` (reading the 4 scratch files only to summarize accepted `Medium`/`Minor` notes).
- Otherwise, spawn `triage-i<N>` (Gemini 4 Carbon, `workspace: "inherit"`, read-only on repo, ignore prior board posts) with inputs: target plan path, linked spec path (if any), `$ARGUMENTS` focus constraints, the 4 lens report paths `<scratch>/iter-<N>-lens-{a,b,c,d}.md`, and output path `<scratch>/iter-<N>-merged-findings.md`.
- `triage-i<N>` must:
  1. Deduplicate and merge overlapping findings across Lenses A–D (tracking source lenses, retaining highest verified severity).
  2. Resolve any contradictory recommendations between lenses against the spec/codebase into one unambiguous directive.
  3. Apply the **Strict Evidence Gate** to every `Critical` and `Important` finding:
     - **Drop as verified false positive** *only* when direct disk inspection contradicts the finding (record concrete file:line/command evidence).
     - **Demote to `Medium`** *only* when the finding is a stylistic preference or omits a concrete failure mode/contradiction (record rationale).
     - **Conservative default:** When uncertain or ambiguous, retain the original `Critical`/`Important` severity for `fixer-i<N>`.
  4. Write `<scratch>/iter-<N>-merged-findings.md` with four sections: `Verified Findings`, `Cross-Lens Conflict Resolutions`, `Demoted Findings`, and `Dropped False Positives`.
  5. Post ONLY a 1-line completion notice:
     `@coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>`
- Coordinator kills `triage-i<N>` immediately and evaluates Step 2 Stop Condition strictly on the post-triage `Critical` and `Important` counts.

### 5.4 Fixer, Anti-Oscillation & Reporting (Sensible Defaults)

- **Fixer (`fixer-i<N>`, Gemini 4 Neon):** Unchanged core mandate — fixes **all** verified findings (`Critical`, `Important`, `Medium`, `Minor`) in `<scratch>/iter-<N>-merged-findings.md`, writes `<scratch>/iter-<N>-fix-report.md`, and may skip an item only if it finds disk-verified false-positive evidence missed by triage.
- **Max iterations & Anti-Oscillation (my call):** Keep default cap at **10 iterations** (overridable via `$ARGUMENTS`), and expand oscillation detection to stop if the same issue reappears *or* the same plan section is pulled in conflicting directions across 2 consecutive iterations — even when reported by different lenses.
- **Final Output Iteration Log:** Record per-round raw 4-lens breakdown, post-triage counts (`Demoted` / `Dropped FP`), fixes applied, and rejected false positives with evidence.
- **Version & Docs (my call):** Sync `README.md` description and bump `plugin.json` `"version"` from `"1.7.0"` to `"1.8.0"`.

## 6. Left to the Builder

- Exact wording and formatting of `skills/review-fix-plan/SKILL.md` (keeping it clear, concise, and self-contained).
- Exact summary sentence wording in `README.md`.
- Running `agy plugin validate --strict .` and verifying clean git diff before finishing.
