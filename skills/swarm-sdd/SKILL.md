---
name: swarm-sdd
description: >-
  Manual slash command only (never auto-invoke). Execute an implementation plan
  via the swarm tool following superpowers:subagent-driven-development with
  strictly pinned worker models: Gemini Helium (High) for initial task
  implementers, fix rounds 1–2, and final-fixer (with coordinator-authored
  project conventions and first-pass guardrails), Gemini 4 Neon (High) for all
  reviewers and escalated implementers/fixers (reasoning BLOCKED, task fix
  rounds 3–5, and final-fix wave 2+), and Gemini Helium (Low, or Gemini Helium)
  for the stall monitor.
disable-model-invocation: true
---

# Swarm Subagent-Driven Development

## User Input

```text
$ARGUMENTS
```

If `$ARGUMENTS` is provided, treat any file path as the target implementation plan and apply any additional focus notes alongside the rules below (without weakening manual-only invocation or strict model pinning).

## Target Plan & SDD Delegation

1. **Resolve the target plan:**
   - Use the file path from `$ARGUMENTS` if given.
   - Otherwise, use the active plan file from the current session (e.g., under `docs/superpowers/plans/`).
   - If no target plan is identifiable, ask the user which plan file to execute before starting the swarm.
2. **Delegate the full workflow to `superpowers:subagent-driven-development`:**
   - Read and follow `superpowers:subagent-driven-development` (`SKILL.md` and its required references: `references/preflight.md`, `references/fix-loop.md`, `references/final-review.md`, `references/handling-reports.md`, `references/cannot-verify.md`, `references/resuming.md`, and prompt templates).
   - Keep all SDD mechanics intact: isolated worktree verification, SDD workspace & progress ledger, preflight conflict scan, per-task brief and review-package scripts, continuous execution without pausing between tasks, ledgered rulings, final whole-branch review, workspace cleanup, and `superpowers:finishing-a-development-branch`.
   - Apply the Setup (`<workspace>/project-conventions.md`), First-Pass Quality Guardrails, Swarm & Model-Pinning, and `references/handling-reports.md` escalation overrides below wherever SDD mentions setup, subagent dispatch, report handling, or model selection.

## Swarm Activation & Strict Model Pinning

- **Mandatory Swarm tool:** This skill explicitly instructs you to call the `swarm` tool (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for implementers, fixers, reviewers, or the stall monitor.
- **Swarm startup:**
  1. Set a short descriptive swarm title with `swarm` `action: "title"`.
  2. If `swarm_pane` is available, load and update it for coordinator UI visibility without pausing or weakening SDD's continuous-execution and ledger rules.
  3. Call `swarm` `action: "models"` (with `all: true` if needed) once before the first `add` to verify the exact accepted model identifiers/display names for **Gemini Helium (Low)**, **Gemini Helium (High)** (falling back to **Gemini Helium** if effort-tier variants are not listed separately), and **Gemini 4 Neon (High)** (falling back to **Gemini 4 Neon** if effort-tier variants are not listed separately).
  4. If `swarm_monitor` is available, spawn a dedicated stall `monitor` worker (`name: "monitor"`, `workspace: "inherit"`, pinned to **Gemini Helium (Low)** when listed by `swarm` `action: "models"` to keep monitoring lightweight, otherwise **Gemini Helium**). Its brief MUST instruct it to load and strictly follow the built-in `swarm_monitor` skill (watch for stalled workers, unanswered `@mentions`, and unread coordinator posts on its daemon cron; never perform implementation or review task work; never spawn helpers, including the mandatory no-worker-spawned-helpers rule below).
- **Strict absolute model pinning:** This table overrides SDD's `Model Selection` section, `references/handling-reports.md` escalation model choice, and `references/fix-loop.md`'s rounds 4–5 escalation cadence (moving fresh **Gemini 4 Neon (High)** escalation earlier to fix rounds 3–5) without exception:

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Swarm stall monitor | `monitor` | **Gemini Helium (Low if available, else Gemini Helium)** |
| Task implementer (initial & fix rounds 1–2 resume) | `impl-task-<N>` | **Gemini Helium (High if available, else Gemini Helium)** |
| Task implementer (immediate `BLOCKED` reasoning escalation) | `impl-task-<N>-esc` | **Gemini 4 Neon (High)** |
| Task implementer (fresh replacement, fix rounds 3–5) | `impl-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final-review fix-wave fixer (initial pass) | `final-fixer` | **Gemini Helium (High if available, else Gemini Helium)** |
| Final-review fixer escalation (`BLOCKED` or fix wave 2+) | `final-fixer-esc` | **Gemini 4 Neon (High)** |
| Task reviewer | `rev-task-<N>` | **Gemini 4 Neon (High)** |
| Task scoped re-reviewer (fix rounds) | `rerev-task-<N>-r<R>` | **Gemini 4 Neon (High)** |
| Final whole-branch reviewer | `final-reviewer` | **Gemini 4 Neon (High)** |
| Final-review scoped re-reviewer | `final-rereviewer`, `final-rereviewer-w<W>` | **Gemini 4 Neon (High)** |

- **Non-negotiable rules:**
  - Always pass `model` explicitly on every `swarm` `action: "add"` (including when using a fallback identifier); never omit `model` (omitting inherits the coordinator's model).
  - If effort-tier variants are not listed separately by `swarm` `action: "models"`, map **Gemini Helium (Low)** / **Gemini Helium (High)** → **Gemini Helium** and **Gemini 4 Neon (High)** → **Gemini 4 Neon** while still passing `model` explicitly.
  - Never use SDD's complexity-based model tiers. Never downgrade implementers or `final-fixer` below **Gemini Helium (High)** (fallback **Gemini Helium** — never use `Medium` or `Low` for implementers or fixers), and never downgrade reviewers or escalated implementers/fixers (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`) below **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**).

## Project Conventions Card & First-Pass Quality Guardrails

- **Project Conventions Card (`<workspace>/project-conventions.md`):**
  - Created **once** by the coordinator during SDD Setup (after resolving `<workspace>` and before dispatching Task 1). When resuming an existing workspace (`<workspace>/progress.md` exists), reuse `<workspace>/project-conventions.md` if already present and create it only if missing.
  - Keep it compact (~30–60 lines) and concrete, distilled from live repository ground truth:
    - **Active rules & instructions:** Hard requirements from `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/rules/`, `.github/instructions/`, relevant `.agents/skills/`, plugin-layout `rules/` and `skills/` when targeting a plugin repo, and active global/plugin code rules.
    - **Implicit codebase conventions:** Naming, file/module layout, import/export boundaries, error handling, styling/CSS conventions, test patterns, and `.editorconfig`/linter/formatter/compiler settings observed in target areas and configs.
    - **Project-native verification commands:** Exact runnable commands for focused tests, full suite, typecheck, lint, and build.
    - **Common traps ("Do NOT"):** High-signal pitfalls that would trigger review findings if overlooked.
  - Pass `<workspace>/project-conventions.md` by file path in **every** implementer/fixer dispatch (`impl-task-<N>`, `impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer`, `final-fixer-esc`) AND **every** reviewer dispatch (`rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`, `final-rereviewer-w<W>`) — never paste its body onto the public board. It lives inside `<workspace>` and is deleted automatically when `<workspace>` is removed at finish.
- **Mandatory Implementer Brief Guardrails:** Include these directives in every `impl-task-<N>`, `impl-task-<N>-esc`, and `impl-task-<N>-r<R>` dispatch alongside SDD's `implementer-prompt.md` contract (and include the applicable guardrails — read-before-edit grounding on affected files, conventions self-audit, verification evidence, and strict no-guessing escalation — in every `final-fixer` and `final-fixer-esc` brief):
  - **Read-Before-Edit Grounding:** Before editing any file, read (a) `<workspace>/project-conventions.md`, (b) the task brief, and (c) 1–2 canonical sibling/neighbor reference files named by the coordinator in the dispatch (for greenfield areas with no sibling file in the target directory, name the closest analogous module/test file or explicitly state that none exists so the worker does not stall). Mirror local patterns instead of inventing new ones.
  - **Mandatory Pre-Report Gate (evidence logged in `task-N-report.md`):** Before committing and reporting `DONE`, execute and record:
    1. *Spec Checklist:* line-by-line confirmation of every requirement and edge case from the task brief (`file:line` or verified behavior).
    2. *Conventions Self-Audit:* explicit audit of own `git diff` against `<workspace>/project-conventions.md`, fixing any violation before commit.
    3. *Verification Evidence:* exact commands run and pristine output for focused tests, relevant suite, and repo lint/typecheck/build gates defined in `<workspace>/project-conventions.md`.
  - **Strict No-Guessing Escalation:** If any requirement, cross-task contract, or repo convention is ambiguous or exceeds confidence, stop immediately and return `NEEDS_CONTEXT` or `BLOCKED` with concrete specifics rather than guessing.

## Swarm Worker Lifecycle & Guardrails

- **Workspace mode:** Always pass `workspace: "inherit"` on every `swarm` `action: "add"`. SDD runs tasks sequentially in the active worktree; never use `share` or `branch` (which isolate commits and are deleted when killed).
- **Per-task fresh spawns:** Spawn a brand-new `impl-task-<N>` (**Gemini Helium (High)**, fallback **Gemini Helium**) and brand-new `rev-task-<N>` (**Gemini 4 Neon (High)**) per task; never reuse task workers across tasks (only the swarm-level `monitor` persists across tasks).
- **`NEEDS_CONTEXT` / `BLOCKED` handling:**
  - **`NEEDS_CONTEXT` / context-only `BLOCKED`:** Supply the missing context and resume the *active* implementer/fixer (`@impl-task-<N>`, `@impl-task-<N>-esc`, active `@impl-task-<N>-r<R>`, `@final-fixer`, or `@final-fixer-esc`) — never downgrade back to Helium.
  - **Reasoning/complexity `BLOCKED` from Helium `impl-task-<N>` (initial pass or fix rounds 1–2):** Call `swarm` `action: "kill"` on `impl-task-<N>`, record the escalation ruling in the SDD ledger, and spawn a fresh `impl-task-<N>-esc` pinned to **Gemini 4 Neon (High)** carrying the brief path, `<workspace>/project-conventions.md`, report path, blocker summary, and — if triggered during fix rounds 1–2 — the open review findings verbatim.
  - **Reasoning/complexity `BLOCKED` from Helium `final-fixer`:** Call `swarm` `action: "kill"` on `final-fixer`, record the escalation ruling in the SDD ledger, and spawn a fresh `final-fixer-esc` pinned to **Gemini 4 Neon (High)** carrying the full open findings list, `<workspace>/project-conventions.md`, and blocker summary.
  - **Non-context `BLOCKED` from an already-escalated Neon High worker (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, or `final-fixer-esc`):** Follow SDD's `references/handling-reports.md` paths 3–4 (split the task or ledger a plan-defect ruling and re-dispatch on **Gemini 4 Neon (High)**) or stop and escalate to the user if unresolvable; never re-spawn a duplicate `-esc` worker or downgrade to Helium.
- **Fix-loop rounds 1–2:** Resume the active implementer (`@impl-task-<N>`, or `@impl-task-<N>-esc` if already escalated to Neon High — never downgrade back to Helium) by posting the open findings verbatim on the swarm board.
- **Fix-loop rounds 3–5:** Call `swarm` `action: "kill"` on the stuck implementer (`impl-task-<N>`, `impl-task-<N>-esc`, or prior `impl-task-<N>-r<R-1>`), then spawn a fresh `impl-task-<N>-r<R>` pinned to **Gemini 4 Neon (High)** carrying the brief path, `<workspace>/project-conventions.md`, report path, open findings, and SDD's fresh-replacement handoff framing.
- **Dirty working tree recovery (`workspace: "inherit"`):** Instruct every replacement worker (`impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer-esc`) to inspect `git status` and `git diff` first and build on or revert any uncommitted partial work left by the killed predecessor before committing.
- **Re-reviews & final review wave:** Spawn a fresh `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**) for every fix-loop re-review. Spawn `final-reviewer` (**Gemini 4 Neon (High)**) for whole-branch review; if findings require fixes, spawn a single `final-fixer` (**Gemini Helium (High)**, fallback **Gemini Helium**) for the full findings list, then a single `final-rereviewer` (**Gemini 4 Neon (High)**). If `final-fixer` hits a reasoning `BLOCKED` or if `final-rereviewer` still reports unresolved findings requiring a second fix wave, kill `final-fixer` (and the completed `final-rereviewer` if wave 2+), escalate to a fresh `final-fixer-esc` (**Gemini 4 Neon (High)**), and verify that wave with a fresh `final-rereviewer-w<W>` (**Gemini 4 Neon (High)**, e.g., `final-rereviewer-w2`). Pass `<workspace>/project-conventions.md` by file path to every `rerev-task-<N>-r<R>`, `final-reviewer`, `final-fixer`, `final-fixer-esc`, `final-rereviewer`, and `final-rereviewer-w<W>` dispatch, and include the applicable quality guardrails (read-before-edit grounding, conventions self-audit, verification evidence, and strict no-guessing escalation) in `final-fixer` and `final-fixer-esc` briefs.
- **Worker cleanup:** After appending `Task <N>: complete (...)` to the SDD ledger, call `swarm` `action: "kill"` on **every** worker created for Task `<N>` (including `impl-task-<N>`, `impl-task-<N>-esc`, any `impl-task-<N>-r<R>`, `rev-task-<N>`, and any `rerev-task-<N>-r<R>`) — keep `monitor` alive across tasks (do **not** kill `monitor` between tasks). Kill `monitor` together with `final-reviewer`, `final-fixer` (if still active), `final-fixer-esc` (if spawned), `final-rereviewer` (if still active), and any `final-rereviewer-w<W>` once final review is clean and before running `superpowers:finishing-a-development-branch`.
- **No worker-spawned helpers (mandatory in every brief):** Every `swarm` `action: "add"` brief MUST include: *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers or reviewers. Review is dispatched solely by the coordinator."*
- **Public-board brief hygiene:** Swarm briefs are visible to every member on the board. Follow SDD's file-based handoff — pass the task brief path, `<workspace>/project-conventions.md` path, report path, and review-package path, and never paste full plans, full conventions cards, or accumulated prior-task history into briefs.
