# Dev Kit (`dev-kit`)

Personal [Antigravity CLI (`agy`)](https://antigravity.google) workflow plugin providing manual plan review-fix loops, Swarm SDD execution, and always-on engineering rules.

## What's Included

- **`skills/review-fix-plan`** (`/dev-kit:review-fix-plan`) — Manual-only slash command that runs an iterative plan review-and-fix loop via an Antigravity Swarm (session-hygiene guard against heavy brainstorming/planning contexts unless `--in-place` is passed; lean single-turn coordinator setup snapshotting `iter-1-plan-before.md`, listing top-level repo-local rule/skill entrypoints without recursive reference dumps, generating a strictly neutral fact-only `<scratch>/repo-index.txt` with target-file existence, line counts, and top-level symbols, and computing exact plan/spec/diff/index line counts **and byte sizes** for parallel Turn-1 chunked `read_file` whenever `> 800 lines` or `> 44 KB`; 4-lens parallel fresh cold-start review on Iteration 1 with strict positive/negative per-lens boundaries, repo-local-only rule scoping excluding already-injected `<user_rules>`, explicit Lens A CLI-flag/codebase-truth ownership with mandatory `$env:TEMP` test/bundler log redirection, Search-before-Read + targeted `<= 80`-line batched windows on `> 200`-line files across all lenses (capped at 2–3 discovery turns before single-pass synthesis to prevent high-context drip-feeding), PowerShell 5.1-safe search/formatting, targeted-path recursion (avoiding `node_modules` scans), and here-string Python JSON inspection, ≤2 synthetic CLI probe retries, Turn-1 mandatory `read_board`/no-helpers brief rules, canonical `- **Severity Summary:**` + `None.` report headers for 1-command fast-path `0/0` verification, same-turn `write_file`+`post_message`+`swarm_wait` parking, and Lens D task-sizing checks; selectively resuming live failed or fixer-impacted Iteration 1 reviewers on Iteration 2 with same-turn `read_board(since: H - 1)` + `read_file(<scratch>/iter-1-plan.diff)` wakeups and compact `-U1` target-line-numbered `iter-1-plan.diff` reads (`<line>|+`/`<line>| `) for same-conversation KV cache reuse without extra round-trips or line-lookup turns, resetting to fresh cold-start reviewers on Iteration 3+, after Neon High escalation, or when `iter-1-plan.diff > 400 lines`; independent `triage-i<N>` Evidence Gate verifying every `Critical`/`Important`/conflict with batched compact `Select-String` lookups and fix-ready `Required Fix` directives quoting exact disk-verified tokens/symbols; scoped fixer reads enforcing `Produces` ↔ `Consumes` parity, avoiding redundant re-reads of triage-quoted facts, and reporting `| Touched:` on its 1-line completion post; CRLF-clean, byte-bounded inline post-fix diff output with conditional coordinator diff skip when all lenses remain active and `Skipped FP == 0`, `Stop hook`-safe `schedule(TimerCondition: "any")` + `swarm_wait` safety timers, and direct partial-wakeup parking without same-turn `read_board`+`swarm_wait` races). Pins **Gemini 4 Neon (High)** (fallback **Gemini 4 Neon**) for reviewers and escalated fixers (`fixer-i<N>-esc`, triggered on any rejected `Critical`/`Important` FP claim regardless of `Fixed` count or on single-attempt Helium persistence), **Gemini Helium (High)** (fallback **Gemini Helium**) for `triage-i<N>` and initial plan fixers (`fixer-i<N>`), and **Gemini Helium (Low)** (fallback **Gemini Helium**) for an opt-in stall `monitor` worker (disabled by default; coordinator pairs `swarm_wait` with a cancelling `schedule` safety timer).
- **`skills/swarm-sdd`** (`/dev-kit:swarm-sdd`) — Manual-only slash command that executes a verified implementation plan using an Antigravity Swarm (session-hygiene guard unless `--in-place` is passed; delegating to `superpowers:subagent-driven-development` with the bundled cross-platform Node helper `scripts/sdd-ops.mjs` for zero-bash setup with auto-detected root + referenced nested-directory `CONFIG_FILES`/`IS_WORKTREE`/`DIRTY_FILES`, binary-safe `FILE_LINES`, exact `PLAN_LINES`/`PLAN_BYTES`/`PLAN_CHUNKS`, section-indexed linked Design Spec metadata `SPEC_PATH`/`SPEC_CHUNKS`/`SPEC_SECTIONS` safely resolving relative `../` spec links without non-spec `.md` fallbacks, brief extraction with lines, bytes & optional `BRIEF_<N>_CHUNKS`, target-line-numbered `review-package` diffs with adaptive unified context `-U5`/`-U3` (`--context N` optional) supporting `--allow-empty` and exact `LINES`/`BYTES`/`DIFF_CHUNKS`/`COMMIT_LIST`/`TOUCHED_FILE_LINES`/`CONTEXT_LINES`, and single-turn `commit-package` for scoped coordinator-owned commits on Windows Sandbox; lean coordinator setup reading ONLY `SKILL.md` first without preloading guardrails, generic prompt templates, or full specs upfront, keeping `sdd-ops.mjs setup` decoupled from mutating `git commit`, inlined `fix-loop`/`cannot-verify` rules, batched coordinator-only subagent tool handling with pixel-only fresh visual QA re-checks, coordinator-owned elevated host commands & adaptive `.git/index.lock` commits, pre-QA/pre-render final-review ordering, 1-turn batched transitions skipping redundant clean-`DONE` report reads, verbatim review-to-fix copies, and same-session `progress.md` re-reads, `Stop hook`-safe `schedule(TimerCondition: "any")` + `swarm_wait` safety timers, file-based reviewer reports (`task-<N>-review-r<R>.md` / `final-review-w<W>.md`) with `<= 15`-line board summaries, Turn-1 mandatory `read_board`/no-helpers brief rules, and per-skill `references/*.md` including both `implementer-guardrails.md` and `reviewer-guardrails.md`), pinning **Gemini Helium (High)** (fallback **Gemini Helium**) for initial task implementers, fix rounds 1–2, and Wave 1 `final-fixer`—backed by a compact repo-specific Project Conventions Card (omitting duplicated global `<user_rules>`, documenting available CLI/runtime tools and sandbox/elevated commands, splitting **Per-Task Fast Gates** from fast-first **Final-Wave Full Gates**, and scoping `Common Traps` to elements + descendants), read-before-edit grounding with section-scoped linked spec windows, single-call `<= 450`-line neighbor reads, generous `±30`-line fix-round windows read before multi-edit batches, execution/context hygiene (no startup `read_board`, clean `read_board(since: H - 1)` resume wakeups, parallel Turn-1 precomputed byte-safe chunked reads, Search-before-Read via `git grep` first to avoid PowerShell `node_modules` walks + batched discovery on `> 450`-line files, fast-first chained fail-fast gates, unambiguous partial-file typecheck counts, no `swarm_wait`/`manage_task` terminal polling, PowerShell 5.1-safe formatting & `$env:NO_COLOR='1'` tail/search-only log inspection, fail-fast git commits / elevated-prompt fail-fast handoffs, ≤2 synthetic CLI probe retries, same-turn `write_file`+`post_message`+`swarm_wait` parking), and an initial+fix-round Pre-Report Gate with geometric and element+descendant DOM-probe self-checks—while pinning **Gemini 4 Neon (High)** for all reviewers (fresh cold-start per task/final review with no cross-conversation `fork`, parallel Turn-1 precomputed byte-safe `DIFF_CHUNKS`/`PLAN_CHUNKS`/`SPEC_CHUNKS` reads, section-scoped linked spec reads on per-task reviews, direct `file:line` citations from adaptive `-U5`/`-U3` line-numbered diffs, single-call `<= 450`-line reads, 1-line structured script summaries instead of dumping `> 300`-line JSON fixtures verbatim, `git grep`-first Search-before-Read on unknown/`> 450`-line outside-diff files, cross-task boundary focus on final reviews without re-reading full diffed files or verified passing test suites, cross-task integration defect escalation as `Important` before downstream QA/render, `$env:TEMP` log redirects to keep per-task and final reviews fast and preserve live KV caches, file-based full verdicts with `<= 15`-line board handoffs, verified-HEAD and docs-only finish gate deduplication, diff-first resume of `@rev-task-<N>` on fix rounds 1–2 and `@final-reviewer` on Wave 1 with clean `read_board(since: H - 1)` wakeups for same-conversation KV cache reuse, and resetting to fresh cold-start reviewers on rounds 3–5 and Wave 2) plus escalated implementers/fixers (reasoning `BLOCKED`, task fix rounds 3–5, and a hard-capped 2-wave final review via `final-fixer-w2` / `final-rereviewer-w2`), with an opt-in stall `monitor` worker pinned to **Gemini Helium (Low)** (fallback **Gemini Helium**, disabled by default).
- **`rules/AGENTS.md`** — Always-on plugin rules enforcing:
  - **Standalone specs & plans:** Pre-flight repo recon, contract-first drafting, zero chat-history or external local-path dependencies, explicit cross-task contracts, and project-native verification gates.
  - **Live external version & API verification:** Checking local lockfiles/manifests and upstream status before making compatibility or deprecation claims.
  - **O(1) flat CSS selectors:** Direct flat classes (e.g., BEM) over `:is()` and deep DOM walks, allowing `:where()` only in zero-specificity CSS reset/base layers, and keeping `:has()` as a last resort (unless repo-local rules or linter config require otherwise).
  - **CSS logical properties:** Flow-relative `*-inline` / `*-block` / `*-start` / `*-end` properties, split logical shorthands, and the four logical corner properties (`border-*-radius`) for asymmetric `border-radius` (allowing uniform single-value shorthands and intrinsically physical media sizing, unless repo-local rules enforce physical properties).
  - **Minimal regex usage:** Built-in string methods and dedicated parsers first; linear-time, bounded, precompiled patterns only as a last resort.
  - **Progressive DOM enhancement:** Guarding only minimal core elements, wiring optional features locally, and cleaning up pending UI states on early bailout.
  - **Direct canonical imports:** Avoiding pass-through or daisy-chained re-exports across internal modules, treating public-entrypoint re-exports as a last resort (unless repo architecture or framework conventions require barrels/facades).
  - **Simple, evidence-based code:** Direct solutions over premature abstractions, zero fabricated APIs/symbols, and verification via call-site checks and real test/typecheck/lint/build output.
  - **Readable formatting & purposeful comments:** Blank-line separation between logical phases and distinct/multi-line JSX siblings, shallow nesting aligned with repo tooling, and concise *why*-focused comments.
  - **Clean `diff` presentation for reviews (direct chat only):** Per-file labeled `diff` blocks with 2–3 context lines and no `---`/`+++`/`@@` boilerplate or Before/After duplicates in direct user-facing responses (keeping background swarm/subagent reports to concise `file:line` findings).

## Prerequisites

- **Antigravity CLI (`agy`)** installed and configured.
- **`superpowers` plugin** installed in Antigravity CLI (required by `/dev-kit:swarm-sdd`).

## Installation & Management

### Install

```bash
agy plugin install https://github.com/lehung1109/dev-kit
```

### Update

Antigravity CLI does not have a separate `agy plugin update` subcommand. To update to the latest version, re-run the install command:

```bash
agy plugin install https://github.com/lehung1109/dev-kit
```

### Verify

```bash
agy plugin list
```

### Uninstall

```bash
agy plugin uninstall dev-kit
```

## Usage

Both bundled skills are **manual-only slash commands** — they will not trigger automatically and must be invoked explicitly.

### Review and Fix an Implementation Plan

```text
/dev-kit:review-fix-plan docs/superpowers/plans/2026-01-01-feature-plan.md
```

You can also run `/dev-kit:review-fix-plan` without arguments to target the current or most recently discussed plan path (running in a fresh session or after `/compact` is recommended to keep coordinator context lean). Clean lenses retire after passing post-triage (`0 Critical / 0 Important`) and only re-run if a fix touches their scope; Iteration 2 selectively resumes live failed/woken Iteration 1 reviewers with the read-only plan diff (`iter-1-plan.diff`) for same-conversation KV cache reuse (resetting to fresh cold-start reviewers on Iteration 3+ or after Neon High escalation). Reviewers and escalated fixers (`fixer-i<N>-esc`) are pinned to **Gemini 4 Neon (High)**, the triage adjudicator (`triage-i<N>`) and plan fixers (`fixer-i<N>`) use **Gemini Helium (High)** (falling back to **Gemini Helium**), and the stall `monitor` is opt-in via `$ARGUMENTS` using **Gemini Helium (Low)** (falling back to **Gemini Helium**; disabled by default so the coordinator uses bounded `swarm_wait` checks). Once the plan passes, it outputs the ready-to-run `/dev-kit:swarm-sdd <plan-path>` command for execution in a fresh session.

### Execute a Plan with Swarm SDD

```text
/dev-kit:swarm-sdd docs/superpowers/plans/2026-01-01-feature-plan.md
```

`/dev-kit:swarm-sdd` coordinates native Antigravity Swarm workers to implement and verify each task according to the plan, lazy-loading SDD references and batching coordinator transitions, pinning **Gemini Helium (High)** (falling back to **Gemini Helium**) for initial task implementers, fix rounds 1–2, and Wave 1 `final-fixer` with a coordinator-authored Project Conventions Card (splitting Per-Task Fast Gates vs Final-Wave Full Gates), read-before-edit grounding, execution/context hygiene, and a Pre-Report Gate, while pinning **Gemini 4 Neon (High)** for all reviewers (fresh cold-start per task/final review with no cross-conversation `fork`, resuming `@rev-task-<N>` on fix rounds 1–2 and `@final-reviewer` on Wave 1 for same-conversation KV cache reuse, and resetting to fresh cold-start reviewers on escalation rounds 3–5 and Wave 2) plus fast escalated implementers/fixers (reasoning `BLOCKED`, task fix rounds 3–5, and Wave 2 `final-fixer-w2`, capped at 2 final-review waves). The stall `monitor` is opt-in via `$ARGUMENTS` (**Gemini Helium (Low)**, falling back to **Gemini Helium**; disabled by default).

## Adding MCP Servers (Future Extension)

To bundle Model Context Protocol (MCP) servers with this plugin later, add an `mcp_config.json` file at the repository root using Antigravity's `mcpServers` schema:

```json
{
  "mcpServers": {
    "local-stdio-server": {
      "command": "npx",
      "args": ["-y", "@example/mcp-server"],
      "env": {
        "LOG_LEVEL": "info"
      }
    },
    "remote-http-server": {
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${EXAMPLE_API_TOKEN}"
      }
    }
  }
}
```

### Supported Transport Keys

- **Stdio (local process):** `command` (required), `args` (optional array), and `env` (optional key-value map).
- **Streamable HTTP (remote endpoint):** `url` (required; legacy `serverUrl` is also accepted) and `headers` (optional key-value map).
  - Never use `httpUrl`.
  - Never combine remote URL keys (`url` / `serverUrl` / `headers`) with Stdio keys (`command` / `args` / `env`) in the same server entry.

### Security & Validation

- **Never commit hardcoded API keys, secrets, or tokens** into this public repository. Use environment variable placeholders or machine-local configuration instead.
- After adding or editing `mcp_config.json` (or any plugin file), validate the plugin strictly before committing:

```bash
agy plugin validate --strict .
node scripts/validate-devkit.mjs
node --test scripts/sdd-ops.test.mjs
```

## License

[MIT](./LICENSE)
