---
name: swarm-sdd
description: >-
  Manual slash command only (never auto-invoke). Execute an implementation plan
  via the swarm tool following superpowers:subagent-driven-development with
  strictly pinned worker models: Gemini 4 Neon for every implementer and fixer,
  and Gemini 4 Carbon for every task reviewer, scoped re-reviewer, and final
  whole-branch reviewer.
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
   - Apply the Swarm & Model-Pinning overrides below wherever SDD mentions subagent dispatch or model selection.

## Swarm Activation & Strict Model Pinning

- **Mandatory Swarm tool:** This skill explicitly instructs you to call the `swarm` tool (`title`, `models`, `add`, `kill`) directly as coordinator. **Never** fall back to `invoke_subagent` for implementers, fixers, or reviewers.
- **Swarm startup:**
  1. Set a short descriptive swarm title with `swarm` `action: "title"`.
  2. If `swarm_pane` is available, load and update it for coordinator UI visibility without pausing or weakening SDD's continuous-execution and ledger rules.
  3. Call `swarm` `action: "models"` (with `all: true` if needed) once before the first `add` to verify the exact accepted model identifiers/display names for **Gemini 4 Neon** and **Gemini 4 Carbon**.
- **Strict absolute model pinning:** This table overrides SDD's `Model Selection` section AND `references/fix-loop.md` rounds 4–5 model escalation without exception:

| Role | Roster Name Pattern | Required Model |
|------|---------------------|----------------|
| Task implementer (initial & rounds 1–3 resume) | `impl-task-<N>` | **Gemini 4 Neon** |
| Task implementer (fresh replacement, rounds 4–5) | `impl-task-<N>-r<R>` | **Gemini 4 Neon** |
| Final-review fix-wave fixer | `final-fixer` | **Gemini 4 Neon** |
| Task reviewer | `rev-task-<N>` | **Gemini 4 Carbon** |
| Task scoped re-reviewer (fix rounds) | `rerev-task-<N>-r<R>` | **Gemini 4 Carbon** |
| Final whole-branch reviewer | `final-reviewer` | **Gemini 4 Carbon** |
| Final-review scoped re-reviewer | `final-rereviewer` | **Gemini 4 Carbon** |

- **Non-negotiable rules:**
  - Always pass `model` explicitly on every `swarm` `action: "add"`; never omit `model` (omitting inherits the coordinator's model).
  - Never use SDD's complexity-based model tiers, never downgrade scoped re-reviews to a cheaper model, and never escalate fix-loop rounds 4–5 implementers to Gemini 4 Carbon. Rounds 4–5 still spawn a **fresh** replacement implementer for fresh eyes, pinned to **Gemini 4 Neon**.

## Swarm Worker Lifecycle & Guardrails

- **Workspace mode:** Always pass `workspace: "inherit"` on every `swarm` `action: "add"`. SDD runs tasks sequentially in the active worktree; never use `share` or `branch` (which isolate commits and are deleted when killed).
- **Per-task fresh spawns & fix-loop mapping:**
  - Spawn a brand-new `impl-task-<N>` (Gemini 4 Neon) and brand-new `rev-task-<N>` (Gemini 4 Carbon) for each task; never reuse workers across tasks.
  - Fix-loop rounds 1–3: resume the existing `impl-task-<N>` by posting the open findings verbatim on the swarm board mentioning `@impl-task-<N>`.
  - Fix-loop rounds 4–5: call `swarm` `action: "kill"` on the stuck implementer, then spawn a fresh `impl-task-<N>-r<R>` pinned to **Gemini 4 Neon** with the brief path, report path, open findings, and SDD's round 4–5 handoff framing.
  - Every fix-loop re-review spawns a fresh `rerev-task-<N>-r<R>` pinned to **Gemini 4 Carbon**.
- **Final review wave:** Spawn `final-reviewer` (Gemini 4 Carbon). If findings require fixes, spawn a single `final-fixer` (Gemini 4 Neon) for the full findings list, then a single `final-rereviewer` (Gemini 4 Carbon).
- **Worker cleanup:** After appending `Task <N>: complete (...)` to the SDD ledger, call `swarm` `action: "kill"` on every worker created for Task `<N>`. Kill `final-reviewer`, `final-fixer`, and `final-rereviewer` once final review is clean and before running `superpowers:finishing-a-development-branch`.
- **No worker-spawned helpers (mandatory in every brief):** Every `swarm` `action: "add"` brief MUST include: *"Do NOT call `swarm` (`add`) or `invoke_subagent` to spawn helpers or reviewers. Review is dispatched solely by the coordinator."*
- **Public-board brief hygiene:** Swarm briefs are visible to every member on the board. Follow SDD's file-based handoff — pass the task brief path, report path, and review-package path, and never paste full plans or accumulated prior-task history into briefs.
