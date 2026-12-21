# Dev Kit (`dev-kit`)

Personal [Antigravity CLI (`agy`)](https://antigravity.google) workflow plugin providing manual plan review-fix loops, Swarm SDD execution, and always-on standalone planning rules.

## What's Included

- **`skills/review-fix-plan`** (`/dev-kit:review-fix-plan`) — Manual-only slash command that runs an iterative plan review-and-fix loop via an Antigravity Swarm (running a 4-lens parallel fresh review on Iteration 1, retiring lenses that pass post-triage (`0 Critical / 0 Important`), and on Iteration 2+ selectively rerunning only failed lenses plus retired lenses whose scope a fix touched via `Touched Lens Scopes`, alongside an independent triage & Evidence Gate adjudicator (`triage-i<N>`)), pinning **Gemini 4 Neon (High)** for reviewers, the triage adjudicator, and plan fixers, and **Gemini 4 Neon (Low)** (falling back to **Gemini 4 Neon**) for the dedicated stall `monitor` worker (built-in `swarm_monitor`), with file-based scratch handoffs to keep the board clean and fresh-eyes isolated until the plan is ready for `/dev-kit:swarm-sdd`.
- **`skills/swarm-sdd`** (`/dev-kit:swarm-sdd`) — Manual-only slash command that executes a verified implementation plan using an Antigravity Swarm (Subagent-Driven Development), pinning **Gemini Helium (High)** (falling back to **Gemini Helium**) for initial task implementers and fix rounds 1–2—backed by a coordinator-authored Project Conventions Card, read-before-edit grounding, and a pre-report quality gate—while pinning **Gemini 4 Neon (High)** for all reviewers, `final-fixer`, and escalated implementers (reasoning `BLOCKED` and fix rounds 3–5), alongside a dedicated stall `monitor` worker (built-in `swarm_monitor`) pinned to **Gemini Helium (Low)** (falling back to **Gemini Helium**).
- **`rules/AGENTS.md`** — Always-on plugin rules enforcing standalone design specs/implementation plans (pre-flight repo recon before drafting, contract-first drafting, zero chat-history or external local-path dependencies, explicit cross-task contracts, and project-native verification gates), live verification of external package versions, compatibility, and APIs before making claims or architectural trade-offs, O(1) flat CSS selector priority (avoiding `:is()`, `:where()`, and deep DOM walks, reserving `:has()` only for cases with no clean O(1) alternative), CSS logical properties for multi-directional layouts (preferring flow-relative `*-inline`/`*-block`/`*-start`/`*-end` properties and splitting multi-value physical shorthands, while allowing uniform single-value shorthands and intrinsically physical media sizing), minimizing regex usage as a last resort (preferring built-in string operations and proper parsers, and evaluating runtime efficiency, backtracking safety, and readability before using regex), progressive DOM enhancement with graceful degradation (guarding only minimal core elements, handling optional/feature-grouped elements locally, and cleaning up pre-rendered pending states on early bailout), avoiding pass-through/daisy-chained re-exports across internal modules (importing directly from canonical source modules and treating public-entrypoint re-exports as a last resort only when direct imports are not viable), preferring simple, evidence-based code (choosing straightforward direct solutions over premature abstractions or redundant boilerplate, grounding every API/symbol/behavior assumption in verified files or docs with zero fabrication, and confirming simplifications via call-site checks and real test/typecheck/build output), readable code formatting with purposeful comments (blank-line separation between declarations and control-flow/return blocks, spacing between distinct/multi-line JSX siblings and consecutive `{...}` blocks in `.tsx`/`.jsx`, scannable structure, and concise *why*-focused comments), and presenting proposed code edits for review in lightweight per-file `diff` blocks (file path label above each fenced `diff` block with 2–3 surrounding context lines and `-`/`+` markers, omitting `---`/`+++`/`@@` boilerplate and Before/After duplicates, while reserving normal code blocks for brand-new files and standalone examples).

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

You can also run `/dev-kit:review-fix-plan` without arguments to target the current or most recently discussed plan path. Clean lenses retire after passing post-triage (`0 Critical / 0 Important`) and only re-run if a fix touches their scope. Reviewers, the triage adjudicator, and fixers are pinned to **Gemini 4 Neon (High)**, while the stall `monitor` uses **Gemini 4 Neon (Low)** (falling back to **Gemini 4 Neon**). Once the plan passes, it outputs the ready-to-run `/dev-kit:swarm-sdd <plan-path>` command for execution in a fresh session.

### Execute a Plan with Swarm SDD

```text
/dev-kit:swarm-sdd docs/superpowers/plans/2026-01-01-feature-plan.md
```

`/dev-kit:swarm-sdd` coordinates native Antigravity Swarm workers to implement and verify each task in sequence/parallel according to the plan, pinning **Gemini Helium (High)** (falling back to **Gemini Helium**) for initial task implementers and fix rounds 1–2 with a coordinator-authored Project Conventions Card, read-before-edit grounding, and a Pre-Report Gate, while pinning **Gemini 4 Neon (High)** for all reviewers, `final-fixer`, and fast escalated implementers (reasoning `BLOCKED` and fix rounds 3–5), alongside a dedicated stall `monitor` worker (built-in `swarm_monitor`) pinned to **Gemini Helium (Low)** (falling back to **Gemini Helium**).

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
```

## License

[MIT](./LICENSE)
