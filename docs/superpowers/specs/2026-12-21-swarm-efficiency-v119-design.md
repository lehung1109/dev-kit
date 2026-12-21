# Design: Production-Telemetry Swarm Efficiency Hardening (`v1.19.0`)

**Date:** 2026-12-21  
**Target Repository:** `dev-kit` (`skills/review-fix-plan/SKILL.md`, `skills/review-fix-plan/references/reviewer-rubric.md`, `skills/swarm-sdd/SKILL.md`, `skills/swarm-sdd/references/implementer-guardrails.md`, `README.md`, `plugin.json`)  
**Change Size:** Small-to-medium enhancement (P1–P5)

## 1. Evidence & Why

Production telemetry from a 2-hour, 9-task `/dev-kit:swarm-sdd` run (`9b697aca-90e8-4883-acde-a9806a75b4f1`, 21 agents, 603 pure-SDD turns) showed:
- `rev-task-9` resume (v1.18.0) worked at **97.2% KV cache hit** (`305,132` cached vs `8,798` uncached, 9s / 3 turns) and `gemini-4-neon-high` retained KV cache across gaps up to **1,009s (~16.8 min)**, whereas `gemini-helium-low` missed 39/39 times at ≥124s and `gemini-helium-high` expired by 166s.
- Five avoidable waste sources accounted for a large share of token burn without improving quality:
  1. **P1 (`monitor`):** `gemini-helium-low` woke every ~178s (> TTL), missed cache 100% (39/39), grew O(N²) from 14k→75k, burned **1.94M uncached tokens (31.8% of the entire session)**, and fired 2/3 false stall alerts against actively `working` workers.
  2. **P2 (Worker polling & context bloat):** `impl-task-9` called `swarm_wait` 11 times to poll background terminal commands (triggering 4 cache misses = 437k uncached tokens) and posted an unaddressed interim update; `impl-task-7` read 83 full files, bloating context to 448k (15.02M cached tokens).
  3. **P3 (Coordinator upfront preload & turn fragmentation):** Coordinator preloaded 8 SDD reference files at Setup (110k context carried across 99 turns = 14.37M cached Neon High tokens) and split mechanical `kill`/`ledger`/`task-brief` actions across separate turns.
  4. **P4 (Cold-start Neon High reviewer prefixes):** Every `rev-task-1..9` and `final-reviewer` paid ~14.9k uncached Turn 1 + conventions/rubric reads, despite Neon High retaining cache for >16 minutes across tasks.
  5. **P5 (Oversized tasks entering execution):** Tasks bundling dozens of files caused 50–70 implementer turns and 450k context bloat.

## 2. Decided Design (P1–P5, Zero Quality Regression)

- **P1 — Opt-in `monitor` & coordinator bounded waits (both skills):**
  - Do **not** spawn `monitor` by default. Coordinator uses bounded `swarm_wait` stretches (5–8 min) and checks `swarm` `action: "status"` + `read_board` on timeout.
  - Spawn `monitor` (**Gemini Helium (Low if available, else Gemini Helium)**) **only** when explicitly requested via `$ARGUMENTS` (e.g., `monitor` / `--monitor`). When opted in: never alert `working` workers (only `waiting`/`stopped` with unanswered `@mentions`/unread coordinator posts), and recycle `monitor` (kill + respawn) every 3–4 tasks (`swarm-sdd`) or every 3 iterations (`review-fix-plan`) to prevent O(N²) context growth.
- **P2 — Worker execution & context hygiene (`implementer-guardrails.md`, `reviewer-rubric.md`):**
  - Ban `swarm_wait` polling loops for background `run_command` tasks (use `WaitMsBeforeAsync: 10000` + `NotificationTimeoutSeconds` and wait for automatic notifications).
  - Ban unaddressed interim board posts; call `post_message` + `swarm_wait` only when reporting an explicit status addressed to `@coordinator`.
  - Use targeted searches / `StartLine`–`EndLine` reads on large files and redirect verbose test/lint output to a log file, inspecting failures/tail only.
- **P3 — Lean Coordinator: lazy-load references & batched transitions (both skills):**
  - In `swarm-sdd`: read only Setup-needed SDD references upfront (`SKILL.md`, `branch-guard.md`, `preflight.md`, `resuming.md` only if resuming); lazy-load `handling-reports.md`, `fix-loop.md`, `cannot-verify.md`, `batching.md`, and `final-review.md` only when triggered.
  - In both skills: batch independent turn-boundary bookkeeping calls (`kill` + ledger/baseline check + next brief/step update) in one turn.
- **P4 — Neutral `rev-base` (`Gemini 4 Neon (High)`) primer + `fork` in `swarm-sdd`:**
  - When a plan has `>= 2` tasks, spawn read-only zero-commentary `rev-base` (**Gemini 4 Neon (High)**, fallback **Gemini 4 Neon**) once during Setup right after `<workspace>/project-conventions.md` exists, loading only `<workspace>/project-conventions.md` and SDD's `task-reviewer-prompt.md` (strictly zero repo code, diffs, briefs, or commentary; posts `@coordinator Ready. Loaded <k> shared review files.` and waits; coordinator verifies `<k>` matches).
  - Fork `rev-task-<N>`, escalation/fallback `rerev-task-<N>-r<R>`, `final-reviewer`, `final-rereviewer`, and `final-rereviewer-w2` via `fork: "rev-base"` (same model: **Gemini 4 Neon (High)**). Never fork implementers/fixers, `monitor`, or `coordinator` from `rev-base`; never fork across models or from prior task reviewers.
  - Invalidate (kill & recreate) `rev-base` if `<workspace>/project-conventions.md` changes mid-run; automatic cold-start fallback if `rev-base` fails, reports mismatched `<k>`, deviates from neutrality, or `swarm` rejects `fork`. Kill `rev-base` at final cleanup.
  - Intentionally do **not** add Helium `impl-base` (empirical Helium TTL < 166s).
- **P5 — Task-sizing / context-bloat guardrail (`reviewer-rubric.md`, Lens D):**
  - Flag as `Important` any single plan task bundling >12–15 non-mechanical, independently verifiable files or unrelated subsystems without splitting (explicitly exempting uniform mechanical batch edits governed by SDD's `batching.md`).

## 3. Version & Validation

- Sync `README.md` and bump `plugin.json` from `1.18.0` to `1.19.0`.
- Pass `node scripts/validate-devkit.mjs`, `agy plugin validate --strict .`, fresh whole-branch review, push `origin/main`, and reinstall + verify live installed plugin.
