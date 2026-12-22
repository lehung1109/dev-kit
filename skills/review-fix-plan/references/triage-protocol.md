# Triage & Evidence Gate Protocol

Reference for `triage-i<N>`. Read this file and `reviewer-rubric.md` (for Severity Definitions and the Anti-Inflation & Evidence Standard) before triaging.

## Mandatory Triage Actions

Read all active lens scratch reports passed for Iteration `N` (1–4 files) plus `<scratch>/repo-index.txt` (when provided — includes file line counts, exports, and the **Plan & Spec Line Maps** for instant line citations) in parallel on Turn 1. Independently verify **every `Critical` and `Important` finding**, every cross-lens conflict, and every suspected false positive directly against the target plan, linked spec (if any), and repository on disk. **Do NOT re-read repository files for uncontested `Medium`/`Minor` items** that already cite concrete `file:line` evidence sufficient to write an unambiguous `Required Fix` — restrict disk reads strictly to `Critical`/`Important` findings, cross-lens conflicts, and suspected false positives. Run live repo CLI commands **only** to adjudicate contested claims, conflicting fixes, or suspected false positives — do not re-run uncontested baseline commands (e.g., full-repo lint/test) already cited with exact output by Lens A, and cap any synthetic CLI probe at 2 attempts before falling back to config/rule inspection:

1. **Deduplicate & merge** overlapping findings at their highest verified severity, and **tag every `Verified Findings` item with its canonical source lens(es)** (`Lens A`, `Lens B`, `Lens C`, `Lens D`) — listing all contributing active lenses when merged.
2. **Resolve contradictions** against disk/spec into one unambiguous directive in `Cross-Lens Conflict Resolutions`.
3. **Strict Evidence Gate** on every `Critical`/`Important` finding:
   - **Drop as verified false positive** *only* on contradicting disk evidence (cite exact `file:line` or command output). Place **only** in `Dropped False Positives` (`Dropped FP: <fp>`); exclude from `Verified Findings` and from `<c>`/`<i>`/`<m>`/`<n>`.
   - **Demote to `Medium`** *only* for stylistic preferences or missing concrete failure mode (with explicit rationale). Keep in `Verified Findings` at `Medium` (`Medium: <m>`) **and** log in `Demoted Findings` (`Demoted: <d>`).
   - **Conservative default:** Keep the original severity whenever uncertain.

## Required Output Format

Write `<scratch>/iter-<N>-merged-findings.md` with these exact top-level sections:

1. `Verified Findings` (each item tagged with `Lens A`–`Lens D`, severity, exact plan location, evidence, and a **fix-ready `Required Fix`** that quotes verbatim any concrete symbol, valid enum/role token, constant, prop signature, or regex you verified on disk so `fixer-i<N>` can edit without redundant repo re-reads or guesswork)
2. `Cross-Lens Conflict Resolutions`
3. `Demoted Findings`
4. `Dropped False Positives`

## Reporting & Hygiene Rules

- You are strictly **read-only** on the repository. Never edit repo files, never create files inside the repo, and ignore all prior swarm board posts.
- **No startup `read_board`:** Do **not** call `read_board` when you start — your full brief is already delivered in your initial assignment message.
- **Context, search & log hygiene:** `read_file` caps each call at **800 lines OR 46,080 bytes (~45 KB)** — whenever the target plan or linked spec exceeds `800 lines` **or** `44 KB`, read `StartLine`/`EndLine` chunks (e.g., `1–350`, `351–517` for a 48 KB file, or `1–800`, `801–1600`, ...) **in parallel on Turn 1**. Read only targeted `<= 80`-line `StartLine`/`EndLine` windows on `> 200`-line repo files and batch follow-up reads in parallel in one turn; use `<scratch>/repo-index.txt`'s Plan & Spec Line Maps first instead of grepping the plan/spec for headings, and when any narrow `Select-String` lookup is still needed, batch them into **one** `run_command` alongside Turn 2 disk checks with `Select-Object -First 60` and `<= 8` focused terms per pattern (never spend sequential turns running one `Select-String` per turn or catch-all 15-term patterns that truncate at 6 KB). On Windows PowerShell 5.1: restrict recursive `Get-ChildItem -Path <dir> -File -Recurse` with `-Include *.ts,*.tsx,*.mjs,*.js,*.py,*.json,*.md` (or exclude `__pycache__`, `node_modules`, `.git`, `dist`, `build`) so binary `.pyc` and bulk fixtures are never scanned; never use `Select-String -Path 'dir/**/*'` or PowerShell 7-only `-MaxDepth` (use `-Depth`); never mix `Select-Object <Property>` with `Select-String` in the same command (PS 5.1 table-formatter lock prints blank lines for `Select-String` matches) — stringify both (`Select-Object -ExpandProperty ...` and `ForEach-Object { $l = $_.Line.Trim(); "$($_.Filename):$($_.LineNumber): $($l.Substring(0, [Math]::Min(140, $l.Length)))" }`) so output stays compact and never truncates; count lines with `(Get-Content <f>).Count` (never `Measure-Object -Line`). Redirect verbose `run_command` output with `$env:NO_COLOR = '1'` **only** to `$env:TEMP` (or your own `brain/<own-conv-id>/scratch/` — never inside the repo or via shell redirection into the coordinator's `<scratch>/`, which triggers Windows sandbox `Access is denied`; `write_file` to your Output Path works normally) and **never** call `read_file` from line 1 on redirected logs — inspect via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`. Never poll background `run_command` tasks with `swarm_wait` or `manage_task`.
- Once adjudication is complete, batch `write_file(<scratch>/iter-<N>-merged-findings.md)` + `post_message` + `swarm_wait` **in the same final turn** (never emit a follow-up prose turn after `post_message`), posting **only** this exact 1-line completion notice on the swarm board:
  `@coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>`
