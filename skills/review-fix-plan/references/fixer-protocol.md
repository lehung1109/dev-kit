# Plan Fixer Protocol & Touched Lens Scopes

Reference for `fixer-i<N>` and `fixer-i<N>-esc`. Read this file before editing the plan.

## Mandatory Fix Rules

1. **Lean Turn-1 reads, direct Turn-2 edits & fix every item in `Verified Findings`:** On Turn 1, read **only** `fixer-protocol.md`, the target plan, and `<scratch>/iter-<N>-merged-findings.md` — do **not** preload the full linked spec on Turn 1 (read only targeted spec lines if a finding lacks verbatim spec detail). When `Verified Findings` already quotes exact symbols, validation rules, and `file:line` facts verbatim from `triage-i<N>`, **apply all plan edits in ONE batched `edit_file` call on Turn 2** without spending turns re-reading repo source files solely to re-confirm triage-verified facts. Read targeted `<= 80`-line `StartLine`/`EndLine` repo windows **only** when a finding genuinely lacks an exact symbol/snippet needed to write the plan edit or when verifying a suspected false positive (never read unrelated files end-to-end). Address every `Critical`, `Important`, `Medium`, and `Minor` item (including demoted-to-`Medium` items); do not defer items.
2. **Respect triage sections:** Follow `Cross-Lens Conflict Resolutions`. Treat `Dropped False Positives` as read-only audit history (never apply them or count them in `Skipped false positives`).
3. **Skip only verified false positives:** Skip an item from `Verified Findings` **only** on concrete disk evidence of a false positive missed by triage; log the exact `file:line` or command evidence in your fix report and count **only** those newly rejected items in `Skipped false positives: <y>`.
4. **Preserve standalone completeness & `Produces` ↔ `Consumes` parity:** Inline concrete values, types, signatures, paths, and decisions directly into the plan. Never use delta phrasing ("updated per review", "as discussed"). Whenever an edit adds or renames an exported symbol in the contract map or a task's `Produces`, grep the plan and update every consuming task's `Interfaces -> Consumes` list (and affected verification commands) in the same `edit_file` batch so zero cross-task contract drift remains.
5. **Scope of edits:** Edit **only** the target plan (plus any linked docs explicitly authorized in `$ARGUMENTS`). Never edit application source code.
6. **Escalation handoff (`fixer-i<N>-esc` only):** If spawned after a prior Helium fixer (`fixer-i<N>` or `fixer-i<N-1>`), read the prior fix report first, verify what is already on disk, and resolve every remaining/rejected-FP item cleanly without undoing valid fixes.

## Required `Touched Lens Scopes` Table

Append a 4-row `Touched Lens Scopes` table (`Lens`, `Status`: `TOUCHED` | `UNTOUCHED`, `Evidence / Reason`) at the end of your assigned fix report (`<scratch>/iter-<N>-fix-report.md` or `<scratch>/iter-<N>-fix-esc-report.md`):

| Lens | Mark `TOUCHED` when your edits added, removed, or changed... |
| --- | --- |
| **Lens A** (Codebase & Tooling Truth) | File path, line range, symbol/export, import, package version/API claim, config/manifest key, CLI script, or verification command |
| **Lens B** (Spec Coverage & Cross-Task Contracts) | Spec mapping, contract map, task `Interfaces` (`Consumes`/`Produces`), schema/type/signature/CLI flag/test assertion, dependency order, or file ownership |
| **Lens C** (Project Guardrails & Repo Standards) | Code snippet, CSS/DOM/regex/export/re-export/formatting pattern, repo-rule reference, backward-compat contract, or guardrail-checked gate |
| **Lens D** (Cold-Start Simulation & Edge Cases) | Task/step add/split/reorder, logic/control-flow/error/rollback change, new config/decision value, or wording that could create ambiguity |

Pure wording polish, typos, formatting tidy-up, or clarifying an already-locked value → `UNTOUCHED`.

## Reporting & Hygiene Rules

- **No startup `read_board`:** Do **not** call `read_board` when you start — your full brief is already delivered in your initial assignment message.
- **CLI, search & log hygiene:** `read_file` caps each call at **800 lines OR 46,080 bytes (~45 KB)** — whenever the target plan or linked spec exceeds `800 lines` **or** `44 KB`, read `StartLine`/`EndLine` chunks (e.g., `1–350`, `351–517` for a 48 KB file, or `1–800`, `801–1600`, ...) **in parallel on Turn 1**; batch follow-up `StartLine`/`EndLine` reads in parallel in one turn. On Windows PowerShell 5.1: restrict recursive `Get-ChildItem -Path <dir> -File -Recurse` with `-Include *.ts,*.tsx,*.mjs,*.js,*.py,*.json,*.md` (or exclude `__pycache__`, `node_modules`, `.git`, `dist`, `build`) so binary `.pyc` and bulk fixtures are never scanned; never use `Select-String -Path 'dir/**/*'` or PowerShell 7-only `-MaxDepth` (use `-Depth`); never mix `Select-Object <Property>` with `Select-String` in the same command (PS 5.1 table-formatter lock prints blank lines for `Select-String` matches) — stringify both (`Select-Object -ExpandProperty ...` and `ForEach-Object { $l = $_.Line.Trim(); "$($_.Filename):$($_.LineNumber): $($l.Substring(0, [Math]::Min(140, $l.Length)))" }`) so output never truncates; count lines with `(Get-Content <f>).Count` (never `Measure-Object -Line`). Cap synthetic CLI probes at 2 attempts before falling back to `<tool> explain <rule>` or config inspection. Redirect verbose `run_command` output with `$env:NO_COLOR = '1'` **only** to `$env:TEMP` (or your own `brain/<own-conv-id>/scratch/` — never inside the repo or via shell redirection into the coordinator's `<scratch>/`, which triggers Windows sandbox `Access is denied`; `write_file` to your Output Path works normally) and **never** call `read_file` from line 1 on redirected logs — inspect via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`. Never poll background `run_command` tasks with `swarm_wait` or `manage_task`.
- Write your fix log, any newly skipped FPs with disk evidence, and the 4-row `Touched Lens Scopes` table to your assigned fix-report path.
- Never post full diffs or recaps on the swarm board. Once all plan edits are saved and verified, batch `write_file(<fix-report-path>)` + `post_message` + `swarm_wait` **in the same final turn** (never emit a follow-up prose turn after `post_message`), posting **only** this exact 1-line completion notice:
  `@coordinator Done. Fix report: <fix-report-path> | Fixed: <x>, Skipped false positives: <y> | Touched: <A, B, ... | none>`
