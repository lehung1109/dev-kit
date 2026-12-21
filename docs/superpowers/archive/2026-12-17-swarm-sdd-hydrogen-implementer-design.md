# Design: Hydrogen Implementer & Monitor with First-Pass Quality Guardrails in `swarm-sdd`

**Date:** 2026-12-17  
**Target Repository:** `dev-kit` (`skills/swarm-sdd/SKILL.md`, `README.md`, `plugin.json`)  
**Change Size:** Small change

## 1. Intent & Why

Update `/dev-kit:swarm-sdd` so **Gemini 4 Hydrogen** handles task implementation (initial pass and early fix rounds) and the stall `monitor` worker instead of **Gemini 4 Neon (High)**, conserving Neon High quota and improving execution speed while preserving Neon High's code quality bar.

Moving implementation to Hydrogen introduces two specific observed failure modes that Neon High rarely exhibits:
1. **Forgetting implicit project rules and conventions:** Hydrogen follows literal prompt instructions closely and tends to overlook unwritten or repo-level conventions (`AGENTS.md`, `.agents/rules/`, neighbor file patterns, lint/formatting expectations) unless explicitly surfaced in its immediate working context.
2. **Lower first-pass accuracy ("không ăn ngay lần đầu"):** Without explicit grounding in neighboring code, a higher thinking tier, and a structured pre-report self-audit, Hydrogen can rush to `DONE` with missed edge cases or style violations that cause extra review-fix cycles.

## 2. Goals, Non-Goals & Anti-Goals

- **Goals:**
  - Pin **Gemini 4 Hydrogen (Low)** (fallback **Gemini 4 Hydrogen**) for the swarm stall `monitor` so lightweight 3-minute cron checks do not consume Neon quota and remain resilient if Neon quota tightens.
  - Pin **Gemini 4 Hydrogen (High)** (fallback **Gemini 4 Hydrogen**) for initial task implementation and fix rounds 1–2 (`impl-task-<N>`).
  - Keep **Gemini 4 Neon (High)** as the mandatory quality gate for all reviewers (`rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`), `final-fixer`, and fast escalation (`impl-task-<N>-esc` on reasoning `BLOCKED`, `impl-task-<N>-r<R>` on fix rounds 3–5).
  - Eliminate implicit-rule blind spots via a coordinator-authored `<workspace>/project-conventions.md` created once during setup and shared with both implementers and reviewers, plus explicit sibling reference file pointers per task.
  - Raise first-pass accuracy via a mandatory **Pre-Report Gate** (spec checklist, conventions diff self-audit, and pristine verification evidence written into `task-N-report.md`).
  - Keep `README.md` and `plugin.json` (`1.11.0` → `1.12.0`) synchronized and passing `agy plugin validate --strict .`.
- **Non-Goals:**
  - Modifying `/dev-kit:review-fix-plan` or `rules/AGENTS.md`.
  - Adding upfront coordinator complexity-routing to send some initial tasks directly to Neon High.
  - Adding a mandatory Pre-Edit Handshake approval round-trip between coordinator and implementer on every task.
  - Splitting `skills/swarm-sdd/SKILL.md` into external `references/` files.
- **Anti-Goals:**
  - Running Hydrogen implementers at the default `medium` thinking tier.
  - Letting Hydrogen silently guess when requirements or repo conventions are ambiguous instead of reporting `NEEDS_CONTEXT` / `BLOCKED`.
  - Allowing Hydrogen to burn 3+ failed fix rounds (and 3+ Neon High re-reviews) before escalating to Neon High.
  - Pasting full convention docs or prior-task summaries onto the public swarm board instead of using file-based handoffs.

## 3. Constraints

- Preserve manual-only invocation (`disable-model-invocation: true`), mandatory native `swarm` tool dispatch (never `invoke_subagent`), `workspace: "inherit"` on every worker, no-worker-spawned-helpers prohibition, SDD continuous execution & ledger bookkeeping, and file-based board hygiene.
- Every swarm roster name must remain valid (`<= 24` chars, lowercase `a-z0-9-_`).
- Must pass `agy plugin validate --strict .` in the repository root.

## 4. Approaches Considered

1. **Approach A — Project Conventions Card + `Hydrogen (High)` + Pre-Report Gate + Fast Neon Escalation *(Picked)*:**
   - Coordinator extracts repo rules/patterns/commands once into `<workspace>/project-conventions.md`; every Hydrogen `(High)` implementer reads that card + coordinator-named sibling files before editing and completes a Pre-Report Gate before reporting `DONE`; Neon High reviews everything and escalates in on reasoning `BLOCKED`, fix rounds 3–5, and `final-fixer`; `monitor` runs on `Hydrogen (Low)`.
   - *Trade-off:* Adds one small setup step before Task 1 (reused across all tasks) with zero extra coordinator round-trips per task, directly targeting both Hydrogen failure modes while keeping `swarm-sdd` fast and predictable.
2. **Approach B — Pre-Edit Handshake + `Hydrogen (Extra / xhigh)`:**
   - Adds a mandatory pre-edit checklist approval round-trip with the coordinator before Hydrogen writes any code on every task, using `xhigh` thinking and escalating at rounds 4–5.
   - *Trade-off:* Maximizes first-pass alignment on tricky tasks, but adds an extra turn of latency to every task (including trivial ones) and slower/higher-token `xhigh` runs.
3. **Approach C — Minimal Model Swap + Generic Brief Reminder:**
   - Swaps the model table only and adds a generic prompt line telling Hydrogen to inspect repo rules and neighboring files on its own.
   - *Trade-off:* Smallest skill diff, but leaves implicit-rule discovery entirely to Hydrogen and risks repeating the exact failure mode in repos with scattered conventions.

**Selection:** User picked **Approach A** and requested moving `monitor` to Hydrogen as well.

## 5. Decided Design & Cross-Cutting Contracts

### 5.1 Strict Model Pinning & Roster Naming

At swarm startup, call `swarm` `action: "models"` (with `all: true` if needed) once before the first `add` to verify exact accepted model names for **Gemini 4 Hydrogen (Low)**, **Gemini 4 Hydrogen (High)**, and **Gemini 4 Neon (High)** (with fallbacks **Gemini 4 Hydrogen** and **Gemini 4 Neon** only if effort-tier variants are not listed separately).

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Swarm stall monitor | `monitor` | **Gemini 4 Hydrogen (Low if available, else Gemini 4 Hydrogen)** |
| Task implementer (initial & fix rounds 1–2 resume) | `impl-task-<N>` | **Gemini 4 Hydrogen (High if available, else Gemini 4 Hydrogen)** |
| Task implementer (immediate `BLOCKED` reasoning escalation) | `impl-task-<N>-esc` | **Gemini 4 Neon (High)** |
| Task implementer (fresh replacement, fix rounds 3–5) | `impl-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final-review fix-wave fixer | `final-fixer` | **Gemini 4 Neon (High)** |
| Task reviewer | `rev-task-<N>` | **Gemini 4 Neon (High)** |
| Task scoped re-reviewer (fix rounds) | `rerev-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final whole-branch reviewer | `final-reviewer` | **Gemini 4 Neon (High)** |
| Final-review scoped re-reviewer | `final-rereviewer` | **Gemini 4 Neon (High)** |

- Always pass `model` explicitly on every `swarm` `action: "add"` (never omit `model`).
- Never use SDD's complexity-based model tiers, never downgrade implementers below **Gemini 4 Hydrogen (High)**, and never downgrade reviewers, `final-fixer`, or escalated implementers (`-esc`, `-r<R>`) below **Gemini 4 Neon (High)**.

### 5.2 Project Conventions Card (`<workspace>/project-conventions.md`)

- During SDD Setup (after resolving `<workspace>` and before dispatching Task 1), the coordinator inspects the target repo once and writes a concise (~30–60 lines) `<workspace>/project-conventions.md` (reusing it if already present on resume).
- Contents must be concrete and actionable, distilled from live repo ground truth:
  1. **Active rules & instructions:** Hard requirements from `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/rules/`, `.github/instructions/`, relevant `.agents/skills/`, and active global/plugin rules applicable to the repo.
  2. **Implicit codebase conventions:** Naming, module/file layout, import/export boundaries, error handling, styling/CSS conventions, and test patterns observed in the repo's existing code and configs (`.editorconfig`, linter/formatter, compiler config).
  3. **Project-native verification commands:** Exact runnable commands for focused tests, full suite, typecheck, lint, and build.
  4. **Common traps ("Do NOT"):** High-signal pitfalls that would trigger review findings if overlooked.
- Pass `<workspace>/project-conventions.md` by file path into **every** implementer dispatch AND **every** task reviewer / final reviewer dispatch so implementers and reviewers evaluate against the exact same conventions without pasting rules onto the public board. The file lives inside `<workspace>` and is cleaned up automatically when `<workspace>` is deleted at finish.

### 5.3 Hydrogen First-Pass Quality Guardrails (Mandatory in Implementer Dispatches)

Every implementer brief (including initial `impl-task-<N>` and escalated replacements) MUST include the following directives alongside SDD's `implementer-prompt.md` contract:

1. **Read-Before-Edit Grounding:** Before modifying any file, read (a) `<workspace>/project-conventions.md`, (b) the task brief, and (c) 1–2 canonical sibling/neighbor reference files in the target area (named explicitly by the coordinator in the dispatch whenever the task touches an existing area). Match existing local patterns instead of inventing new ones.
2. **Mandatory Pre-Report Gate (logged in `task-N-report.md`):** Before committing and reporting `DONE`, execute and record:
   - **Spec Checklist:** Confirm every requirement and edge case from the task brief (`file:line` or verified behavior).
   - **Conventions Self-Audit:** Inspect `git diff` against `<workspace>/project-conventions.md` and fix any violation before committing.
   - **Verification Evidence:** Run focused tests, relevant suite, and repo lint/typecheck/build gates from `project-conventions.md`, logging exact commands and pristine output.
3. **Strict No-Guessing Escalation:** When a requirement, cross-task contract, or repo convention is ambiguous or exceeds confidence, stop immediately and return `NEEDS_CONTEXT` or `BLOCKED` with concrete details rather than guessing.
4. **No Worker-Spawned Helpers:** Keep the existing mandatory rule forbidding `swarm` (`add`) and `invoke_subagent` calls from workers.

### 5.4 Fast Escalation & Fix-Loop Lifecycle

- **`NEEDS_CONTEXT` / context-only `BLOCKED`:** Supply the missing context and resume `@impl-task-<N>` (Hydrogen High).
- **Reasoning/complexity `BLOCKED` *(my call: roster name `impl-task-<N>-esc`)*:** Kill `impl-task-<N>`, record the escalation ruling in the SDD ledger, and spawn a fresh `impl-task-<N>-esc` pinned to **Gemini 4 Neon (High)** with the brief path, `<workspace>/project-conventions.md`, report path, and blocker summary.
- **Fix rounds 1–2:** Resume the active implementer (`@impl-task-<N>`, or `@impl-task-<N>-esc` if already escalated) by posting open findings verbatim on the board.
- **Fix rounds 3–5:** Kill the stuck implementer and spawn a fresh `impl-task-<N>-r<R>` pinned to **Gemini 4 Neon (High)** with the brief path, `<workspace>/project-conventions.md`, report path, open findings, and SDD's fresh-replacement handoff framing.
- **Re-reviews & final wave:** Every `rerev-task-<N>-r<R>`, `final-reviewer`, `final-fixer`, and `final-rereviewer` runs on **Gemini 4 Neon (High)**.
- **Cleanup:** Kill every worker created for Task `<N>` (including any `-esc` or `-r<R>` workers) after logging task completion; keep `monitor` alive across tasks and kill it together with final-review workers after final review is clean.

### 5.5 Docs & Version Sync *(my call)*

- Update `skills/swarm-sdd/SKILL.md` frontmatter `description` and instructions.
- Update `README.md` (`What's Included` and `Execute a Plan with Swarm SDD`).
- Bump `plugin.json` `"version"` from `"1.11.0"` to `"1.12.0"`.

## 6. Left to the Builder

- Exact concise prose and section structure in `skills/swarm-sdd/SKILL.md` and `README.md`.
- Running `agy plugin validate --strict .` and confirming a clean diff before completion.
