# Swarm SDD Hydrogen Implementer & Guardrails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Update `/dev-kit:swarm-sdd` to pin Gemini 4 Hydrogen for the stall `monitor` (`Low`) and task implementers (`High`, initial + fix rounds 1–2) while preserving Gemini 4 Neon (High) code quality through a coordinator-authored Project Conventions Card, mandatory First-Pass Guardrails, and fast Neon High escalation, and synchronize `README.md` and `plugin.json`.

**Architecture:** All behavioral changes live in the single-file skill `skills/swarm-sdd/SKILL.md` (preserving `dev-kit`'s compact single-file skill convention and delegating core SDD mechanics to `superpowers:subagent-driven-development`). Setup adds one reusable `<workspace>/project-conventions.md` artifact shared by implementers and reviewers; task dispatches enforce Read-Before-Edit Grounding and a Pre-Report Gate; fix-loop and `BLOCKED` overrides escalate to fresh Gemini 4 Neon (High) workers without burning 3+ Hydrogen fix rounds.

**Tech Stack:** Antigravity CLI (`agy`) plugin manifest (`plugin.json`), Markdown skill definitions (`skills/swarm-sdd/SKILL.md`), `agy plugin validate --strict .`.

**Spec:** `docs/superpowers/specs/2026-12-17-swarm-sdd-hydrogen-implementer-design.md`

## Global Constraints

- Manual-only invocation (`disable-model-invocation: true`) MUST remain intact in `skills/swarm-sdd/SKILL.md`.
- Mandatory native `swarm` tool dispatch (`title`, `models`, `add`, `kill`) MUST remain intact; never fall back to `invoke_subagent`.
- Every `swarm` `action: "add"` call MUST pass `workspace: "inherit"` and an explicit `model` parameter (never omit `model`).
- Every swarm roster name MUST be valid (`<= 24` chars, lowercase `a-z0-9-_`): `monitor`, `impl-task-<N>`, `impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer`, `rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`.
- Never use SDD's complexity-based model tiers; never downgrade implementers below **Gemini 4 Hydrogen (High)** (fallback **Gemini 4 Hydrogen**) or reviewers / `final-fixer` / escalated implementers below **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**).
- Retain the mandatory no-worker-spawned-helpers directive in every `swarm` `action: "add"` brief and file-based public-board handoff hygiene (never paste full plans, full conventions cards, or accumulated prior-task history onto the board).
- Do NOT modify `skills/review-fix-plan/SKILL.md` or `rules/AGENTS.md`.
- Repository root MUST pass `agy plugin validate --strict .` with exit code `0`.

## Consolidated Cross-Cutting Contract Map

- **Model Pinning Table (authoritative across `skills/swarm-sdd/SKILL.md` and `README.md`):**
  - `monitor` → **Gemini 4 Hydrogen (Low if available, else Gemini 4 Hydrogen)**
  - `impl-task-<N>` (initial & fix rounds 1–2 resume) → **Gemini 4 Hydrogen (High if available, else Gemini 4 Hydrogen)**
  - `impl-task-<N>-esc` (immediate `BLOCKED` reasoning escalation) → **Gemini 4 Neon (High)**
  - `impl-task-<N>-r<R>` (fresh replacement, fix rounds 3–5) → **Gemini 4 Neon (High)**
  - `final-fixer` → **Gemini 4 Neon (High)**
  - `rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer` → **Gemini 4 Neon (High)**
- **Workspace Artifact:** `<workspace>/project-conventions.md` (created once by coordinator during Setup, ~30–60 lines, reused on resume if present, deleted automatically with `<workspace>` at SDD finish).
- **Plugin Version:** `plugin.json` `"version"` bumped from `"1.11.0"` to `"1.12.0"`.

## Review Focus

- **Effort-tier variants absent in `swarm` `action: "models"`:** Fallback rules must explicitly map `Gemini 4 Hydrogen (Low)` / `(High)` → `Gemini 4 Hydrogen` and `Gemini 4 Neon (High)` → `Gemini 4 Neon` while still passing `model` explicitly (pinned in Task 1).
- **Resuming an interrupted SDD workspace:** Setup must reuse an existing `<workspace>/project-conventions.md` when resuming from `<workspace>/progress.md` and only generate it if missing (pinned in Task 1).
- **Task already escalated to `impl-task-<N>-esc` entering fix rounds:** Rounds 1–2 resume `@impl-task-<N>-esc` (Neon High) and rounds 3–5 spawn fresh `impl-task-<N>-r<R>` (Neon High); never downgrade back to Hydrogen (pinned in Task 1).
- **Orphaned escalated workers on task completion:** Per-task cleanup must kill every worker spawned for Task `<N>` including `-esc` and `-r<R>` variants while keeping `monitor` alive across tasks (pinned in Task 1).
- **Greenfield task with no sibling files in target directory:** Read-Before-Edit Grounding must specify naming the closest analogous repo file/test pattern or noting explicitly when no sibling exists so Hydrogen does not stall (pinned in Task 1).

---

### Task 1: Update `skills/swarm-sdd/SKILL.md` for Hydrogen Implementers, Monitor, and Quality Guardrails

**Files:**
- Modify: `skills/swarm-sdd/SKILL.md`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-12-17-swarm-sdd-hydrogen-implementer-design.md`, `superpowers:subagent-driven-development` (`SKILL.md`, `references/fix-loop.md`, `references/handling-reports.md`, `references/final-review.md`, `references/resuming.md`, `implementer-prompt.md`, `task-reviewer-prompt.md`).
- Produces: Updated `skills/swarm-sdd/SKILL.md` contract consumed by `README.md` (Task 2) and validated by `agy plugin validate --strict .`.

- [ ] **Step 1: Inspect current `skills/swarm-sdd/SKILL.md` before editing**

Read `skills/swarm-sdd/SKILL.md` in full to confirm exact line structure and existing headings (`User Input`, `Target Plan & SDD Delegation`, `Swarm Activation & Strict Model Pinning`, `Swarm Worker Lifecycle & Guardrails`).

- [ ] **Step 2: Update YAML frontmatter in `skills/swarm-sdd/SKILL.md`**

Update the `description` field while keeping `name: swarm-sdd` and `disable-model-invocation: true` unchanged. The description must state:
- Manual slash command only (never auto-invoke).
- Executes an implementation plan via the `swarm` tool following `superpowers:subagent-driven-development`.
- Strictly pinned worker models: **Gemini 4 Hydrogen (High)** for initial task implementers and fix rounds 1–2 (with coordinator-authored project conventions and first-pass guardrails), **Gemini 4 Neon (High)** for all reviewers, `final-fixer`, and escalated implementers (reasoning `BLOCKED` and fix rounds 3–5), and **Gemini 4 Hydrogen (Low, or Gemini 4 Hydrogen)** for the stall `monitor`.

- [ ] **Step 3: Update `Swarm Activation & Strict Model Pinning` in `skills/swarm-sdd/SKILL.md`**

Apply these exact changes to the startup sequence, pinning table, and non-negotiable rules:
1. **Startup step 3 (`swarm` `action: "models"`):** Verify exact accepted model identifiers/display names for **Gemini 4 Hydrogen (Low)**, **Gemini 4 Hydrogen (High)** (falling back to **Gemini 4 Hydrogen** if effort-tier variants are not listed separately), and **Gemini 4 Neon (High)** (falling back to **Gemini 4 Neon** if effort-tier variants are not listed separately).
2. **Startup step 4 (`monitor`):** Pin `monitor` (`name: "monitor"`, `workspace: "inherit"`) to **Gemini 4 Hydrogen (Low)** when listed, else **Gemini 4 Hydrogen**, preserving the `swarm_monitor` skill mandate and no-worker-spawned-helpers rule.
3. **Strict model pinning table:** Replace the table with all 9 rows from the Consolidated Cross-Cutting Contract Map (`monitor`, `impl-task-<N>`, `impl-task-<N>-esc`, `impl-task-<N>-r<R>`, `final-fixer`, `rev-task-<N>`, `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`), explicitly overriding SDD's `Model Selection` section, `references/handling-reports.md` escalation model choice, and `references/fix-loop.md` rounds 3–5 escalation cadence.
4. **Non-negotiable rules:** State that `model` must always be passed explicitly on every `swarm` `action: "add"`, SDD complexity-based tiers are disabled, implementers must never be downgraded below **Gemini 4 Hydrogen (High)** (no default `medium` or `Low` for implementers), and reviewers / `final-fixer` / escalated implementers (`-esc`, `-r<R>`) must never be downgraded below **Gemini 4 Neon (High)**.

- [ ] **Step 4: Add `Project Conventions Card & First-Pass Quality Guardrails` section to `skills/swarm-sdd/SKILL.md`**

Add a dedicated section right after `Swarm Activation & Strict Model Pinning` (or integrated cleanly before `Swarm Worker Lifecycle & Guardrails`) that specifies:
1. **Project Conventions Card (`<workspace>/project-conventions.md`):**
   - Created **once** by the coordinator during SDD Setup (after resolving `<workspace>` and before Task 1). When resuming an existing workspace (`<workspace>/progress.md` exists), reuse `<workspace>/project-conventions.md` if already present and create it only if missing.
   - Compact (~30–60 lines) distilled from live repo ground truth:
     - Active rule/instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/rules/`, `.github/instructions/`, relevant `.agents/skills/`, and active global/plugin code rules).
     - Implicit codebase conventions observed in target areas and configs (naming, file/module layout, import/export boundaries, error handling, styling/CSS conventions, test patterns, `.editorconfig`/linter/formatter/compiler settings).
     - Exact project-native verification commands (focused tests, full suite, typecheck, lint, build).
     - High-signal "Do NOT" traps that would trigger review findings if overlooked.
   - Pass `<workspace>/project-conventions.md` by file path in **every** implementer dispatch AND **every** task reviewer / final reviewer dispatch (never paste its body onto the public board). It is removed automatically when `<workspace>` is deleted at finish.
2. **Mandatory Implementer Brief Guardrails (for every `impl-task-<N>`, `-esc`, and `-r<R>` dispatch):**
   - **Read-Before-Edit Grounding:** Before editing any file, read (a) `<workspace>/project-conventions.md`, (b) the task brief, and (c) 1–2 canonical sibling/neighbor reference files named by the coordinator in the dispatch (for greenfield areas with no sibling file, name the closest analogous module/test file or explicitly state that none exists so the worker does not stall). Mirror local patterns instead of inventing new ones.
   - **Mandatory Pre-Report Gate (evidence logged in `task-N-report.md`):** Before committing and reporting `DONE`, record:
     1. *Spec Checklist:* line-by-line confirmation of every requirement and edge case from the task brief (`file:line` or verified behavior).
     2. *Conventions Self-Audit:* explicit audit of own `git diff` against `<workspace>/project-conventions.md`, fixing any violation before commit.
     3. *Verification Evidence:* exact commands run and pristine output for focused tests, relevant suite, and repo lint/typecheck/build gates defined in `<workspace>/project-conventions.md`.
   - **Strict No-Guessing Escalation:** If any requirement, cross-task contract, or repo convention is ambiguous or exceeds confidence, stop immediately and return `NEEDS_CONTEXT` or `BLOCKED` with concrete specifics rather than guessing.

- [ ] **Step 5: Update `Swarm Worker Lifecycle & Guardrails` in `skills/swarm-sdd/SKILL.md`**

Update the lifecycle bullet points to match the spec and Review Focus edge cases:
- **Per-task fresh spawns:** Spawn a brand-new `impl-task-<N>` (**Gemini 4 Hydrogen (High)**) and brand-new `rev-task-<N>` (**Gemini 4 Neon (High)**) per task; never reuse task workers across tasks.
- **`NEEDS_CONTEXT` / `BLOCKED` handling:** For `NEEDS_CONTEXT` or context-only `BLOCKED`, supply the missing context and resume `@impl-task-<N>`. For reasoning/complexity/architectural `BLOCKED`, call `swarm` `action: "kill"` on `impl-task-<N>`, record the escalation ruling in the SDD ledger, and spawn a fresh `impl-task-<N>-esc` pinned to **Gemini 4 Neon (High)** carrying the brief path, `<workspace>/project-conventions.md`, report path, and blocker summary.
- **Fix-loop rounds 1–2:** Resume the active implementer (`@impl-task-<N>`, or `@impl-task-<N>-esc` if already escalated to Neon High — never downgrade back to Hydrogen) by posting the open findings verbatim on the swarm board.
- **Fix-loop rounds 3–5:** Call `swarm` `action: "kill"` on the stuck implementer (`impl-task-<N>`, `impl-task-<N>-esc`, or prior `impl-task-<N>-r<R-1>`), then spawn a fresh `impl-task-<N>-r<R>` pinned to **Gemini 4 Neon (High)** carrying the brief path, `<workspace>/project-conventions.md`, report path, open findings, and SDD's fresh-replacement handoff framing.
- **Re-reviews & final review wave:** Fresh `rerev-task-<N>-r<R>` (**Gemini 4 Neon (High)**) per round; `final-reviewer`, `final-fixer`, and `final-rereviewer` all pinned to **Gemini 4 Neon (High)**.
- **Worker cleanup:** After appending `Task <N>: complete (...)` to the SDD ledger, call `swarm` `action: "kill"` on **every** worker created for Task `<N>` (including `impl-task-<N>`, `impl-task-<N>-esc`, any `impl-task-<N>-r<R>`, `rev-task-<N>`, and any `rerev-task-<N>-r<R>`), keeping `monitor` alive across tasks until final review is clean.
- **Public-board brief hygiene & No worker-spawned helpers:** Keep both mandatory rules intact, noting that `<workspace>/project-conventions.md` is passed by path alongside brief/report/review-package paths.

- [ ] **Step 6: Verify `skills/swarm-sdd/SKILL.md` against validation and checklist**

Run: `agy plugin validate --strict .`
Expected: Exit code `0` and output containing `✔ Validation passed`.

Run content verification in PowerShell:
```powershell
$text = Get-Content -Raw "skills/swarm-sdd/SKILL.md"
@("disable-model-invocation: true", "Gemini 4 Hydrogen (Low", "Gemini 4 Hydrogen (High", "Gemini 4 Neon (High)", "impl-task-<N>-esc", "project-conventions.md", "rounds 1–2", "rounds 3–5", "Pre-Report Gate", "Do NOT call ``swarm``") | ForEach-Object { if (-not $text.Contains($_)) { throw "Missing: $_" } }
Write-Output "ALL_CHECKS_PASSED"
```
Expected: `ALL_CHECKS_PASSED` with exit code `0`.

- [ ] **Step 7: Commit Task 1**

```powershell
git add -- "skills/swarm-sdd/SKILL.md"; if ($LASTEXITCODE -eq 0) { git commit -m "feat(swarm-sdd): use Hydrogen for implementers and monitor with quality guardrails" -- "skills/swarm-sdd/SKILL.md" }
```

---

### Task 2: Synchronize `README.md` and Bump `plugin.json` to `1.12.0`

**Files:**
- Modify: `README.md`
- Modify: `plugin.json`

**Interfaces:**
- Consumes: Final model-pinning & guardrails contract from `skills/swarm-sdd/SKILL.md` (Task 1).
- Produces: Synchronized user-facing documentation in `README.md` and bumped plugin manifest version `1.12.0` in `plugin.json`.

- [ ] **Step 1: Update `README.md` descriptions for `skills/swarm-sdd`**

Update the two `swarm-sdd` mentions in `README.md` (without touching `review-fix-plan` or `rules/AGENTS.md` descriptions):
1. In `## What's Included` (bullet for `skills/swarm-sdd`): state that `/dev-kit:swarm-sdd` pins **Gemini 4 Hydrogen (High)** (falling back to **Gemini 4 Hydrogen**) for initial task implementers and fix rounds 1–2—backed by a coordinator-authored Project Conventions Card, read-before-edit grounding, and a pre-report quality gate—while pinning **Gemini 4 Neon (High)** for all reviewers, `final-fixer`, and escalated implementers (reasoning `BLOCKED` and fix rounds 3–5), alongside a dedicated stall `monitor` worker (`swarm_monitor`) pinned to **Gemini 4 Hydrogen (Low)** (falling back to **Gemini 4 Hydrogen**).
2. In `### Execute a Plan with Swarm SDD`: update the summary paragraph to match the exact same Hydrogen/Neon model split, Project Conventions Card / Pre-Report Gate guardrails, fast Neon High escalation, and Hydrogen Low `monitor`.

- [ ] **Step 2: Bump `plugin.json` version**

In `plugin.json`, update `"version": "1.11.0"` to `"version": "1.12.0"`. Leave all other fields untouched.

- [ ] **Step 3: Run strict plugin validation and manifest checks**

Run: `agy plugin validate --strict .`
Expected: Exit code `0` and output containing `✔ Validation passed`.

Run manifest & doc consistency check in PowerShell:
```powershell
$pkg = Get-Content -Raw "plugin.json" | ConvertFrom-Json
if ($pkg.version -ne "1.12.0") { throw "Expected version 1.12.0, got $($pkg.version)" }
$readme = Get-Content -Raw "README.md"
@("Gemini 4 Hydrogen (High)", "Gemini 4 Hydrogen (Low)", "Gemini 4 Neon (High)", "Project Conventions Card") | ForEach-Object { if (-not $readme.Contains($_)) { throw "README missing: $_" } }
Write-Output "DOCS_AND_VERSION_OK"
```
Expected: `DOCS_AND_VERSION_OK` with exit code `0`.

- [ ] **Step 4: Commit Task 2**

```powershell
git add -- "README.md" "plugin.json"; if ($LASTEXITCODE -eq 0) { git commit -m "docs(dev-kit): sync README and bump version to 1.12.0 for swarm-sdd Hydrogen update" -- "README.md" "plugin.json" }
```

---

## Final Verification & Local Reinstall

- [ ] Run `agy plugin validate --strict .` from repo root — expect exit code `0` and `✔ Validation passed`.
- [ ] Run `git status --short` — expect clean working tree (note: plan file under `docs/superpowers/plans/` is untracked unless committed; confirm no stray changes to other files).
- [ ] Run `git diff --stat HEAD~2..HEAD` — confirm only `skills/swarm-sdd/SKILL.md`, `README.md`, and `plugin.json` were modified (no accidental edits to `skills/review-fix-plan/SKILL.md` or `rules/AGENTS.md`).
- [ ] After final review passes, push commits to remote (`git push`).
- [ ] Reinstall the plugin locally from GitHub (`agy plugin install https://github.com/lehung1109/dev-kit`) and verify version `1.12.0` is active via `agy plugin list`.
