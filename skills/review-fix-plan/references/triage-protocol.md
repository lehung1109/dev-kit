# Triage & Evidence Gate Protocol

Reference for `triage-i<N>`. Read this file and `reviewer-rubric.md` (for Severity Definitions and the Anti-Inflation & Evidence Standard) before triaging.

## Mandatory Triage Actions

Read all active lens scratch reports passed for Iteration `N` (1–4 files) and verify contested claims directly against the target plan, linked spec (if any), and repository on disk. Run live repo CLI commands **only** to adjudicate contested claims, conflicting fixes, or suspected false positives — do not re-run uncontested baseline commands (e.g., full-repo lint/test) already cited with exact output by Lens A, and cap any synthetic CLI probe at 2 attempts before falling back to config/rule inspection:

1. **Deduplicate & merge** overlapping findings at their highest verified severity, and **tag every `Verified Findings` item with its canonical source lens(es)** (`Lens A`, `Lens B`, `Lens C`, `Lens D`) — listing all contributing active lenses when merged.
2. **Resolve contradictions** against disk/spec into one unambiguous directive in `Cross-Lens Conflict Resolutions`.
3. **Strict Evidence Gate** on every `Critical`/`Important` finding:
   - **Drop as verified false positive** *only* on contradicting disk evidence (cite exact `file:line` or command output). Place **only** in `Dropped False Positives` (`Dropped FP: <fp>`); exclude from `Verified Findings` and from `<c>`/`<i>`/`<m>`/`<n>`.
   - **Demote to `Medium`** *only* for stylistic preferences or missing concrete failure mode (with explicit rationale). Keep in `Verified Findings` at `Medium` (`Medium: <m>`) **and** log in `Demoted Findings` (`Demoted: <d>`).
   - **Conservative default:** Keep the original severity whenever uncertain.

## Required Output Format

Write `<scratch>/iter-<N>-merged-findings.md` with these exact top-level sections:

1. `Verified Findings` (each item tagged with `Lens A`–`Lens D`, severity, exact plan location, evidence, and required fix)
2. `Cross-Lens Conflict Resolutions`
3. `Demoted Findings`
4. `Dropped False Positives`

## Reporting & Hygiene Rules

- You are strictly **read-only** on the repository. Never edit repo files, never create files inside the repo, and ignore all prior swarm board posts.
- **No startup `read_board`:** Do **not** call `read_board` when you start — your full brief is already delivered in your initial assignment message.
- **Context, search & log hygiene:** When the target plan or linked spec exceeds 800 lines, read chunks (`1–800`, `801–1600`, ...) in parallel on Turn 1. Read only targeted `StartLine`/`EndLine` windows on large (>300-line) repo files and batch follow-up reads in parallel in one turn; on Windows PowerShell 5.1, search recursively via `Get-ChildItem -Path <dir> -File -Recurse | Select-String -Pattern ... | Select-Object -First 40` (never `Select-String -Path 'dir/**/*'`; exclude bulk data/fixture files when grepping UI copy) and count lines with `(Get-Content <f>).Count` (never `Measure-Object -Line`). Redirect verbose command output with `$env:NO_COLOR = '1'` to `<scratch>/` and **never** call `read_file` from line 1 on redirected logs — inspect via `Get-Content <log> -Tail 60` or `Select-String -Path <log> -Pattern 'FAIL|ERROR|Error|SyntaxError' -Context 2,4 | Select-Object -Last 40`. Never poll background `run_command` tasks with `swarm_wait` or `manage_task`.
- Once adjudication is complete, batch `write_file(<scratch>/iter-<N>-merged-findings.md)` + `post_message` + `swarm_wait` **in the same final turn** (never emit a follow-up prose turn after `post_message`), posting **only** this exact 1-line completion notice on the swarm board:
  `@coordinator Done. Merged: <scratch>/iter-<N>-merged-findings.md | Critical: <c>, Important: <i>, Medium: <m>, Minor: <n> | Demoted: <d>, Dropped FP: <fp>`
