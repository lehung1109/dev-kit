# Dev Kit (`dev-kit`)

Personal [Antigravity CLI (`agy`)](https://antigravity.google) workflow plugin providing manual plan review-fix loops, Swarm SDD execution, and always-on standalone planning rules.

## What's Included

- **`skills/review-fix-plan`** (`/dev-kit:review-fix-plan`) — Manual-only slash command that runs an iterative plan review-and-fix loop via an Antigravity Swarm (running a 4-lens parallel fresh review on Iteration 1, retiring lenses that pass post-triage (`0 Critical / 0 Important`), and on Iteration 2+ selectively rerunning only failed lenses plus retired lenses whose scope a fix touched via `Touched Lens Scopes`, alongside an independent triage & Evidence Gate adjudicator (`triage-i<N>`)), pinning **Gemini 4 Neon (High)** (falling back to **Gemini 4 Neon**) for reviewers and escalated fixers (`fixer-i<N>-esc`), **Gemini Helium (High)** (falling back to **Gemini Helium**) for `triage-i<N>` (with coordinator spot-check on dropped/demoted findings) and plan fixers (`fixer-i<N>`), and **Gemini Helium (Low)** (falling back to **Gemini Helium**) for the dedicated stall `monitor` worker (built-in `swarm_monitor`), with file-based scratch handoffs to keep the board clean and fresh-eyes isolated until the plan is ready for `/dev-kit:swarm-sdd`.
- **`skills/swarm-sdd`** (`/dev-kit:swarm-sdd`) — Manual-only slash command that executes a verified implementation plan using an Antigravity Swarm (Subagent-Driven Development), pinning **Gemini Helium (High)** (falling back to **Gemini Helium**) for initial task implementers, fix rounds 1–2, and `final-fixer`—backed by a coordinator-authored Project Conventions Card, read-before-edit grounding, and a pre-report quality gate—while pinning **Gemini 4 Neon (High)** for all reviewers and escalated implementers/fixers (reasoning `BLOCKED`, task fix rounds 3–5, and final-fix wave 2+), alongside a dedicated stall `monitor` worker (built-in `swarm_monitor`) pinned to **Gemini Helium (Low)** (falling back to **Gemini Helium**).
- **`rules/AGENTS.md`** — Always-on plugin rules enforcing:
  - **Standalone specs & plans:** Pre-flight repo recon, contract-first drafting, zero chat-history or external local-path dependencies, explicit cross-task contracts, and project-native verification gates.
  - **Live external version & API verification:** Checking local lockfiles/manifests and upstream status before making compatibility or deprecation claims.
  - **O(1) flat CSS selectors:** Direct flat classes (e.g., BEM) over `:is()`, `:where()`, and deep DOM walks, keeping `:has()` as a last resort (unless repo-local rules or linter config require otherwise).
  - **CSS logical properties:** Flow-relative `*-inline` / `*-block` / `*-start` / `*-end` properties and split logical shorthands over multi-value physical shorthands (allowing uniform single-value shorthands and intrinsically physical media sizing, unless repo-local rules enforce physical properties).
  - **Minimal regex usage:** Built-in string methods and dedicated parsers first; linear-time, bounded, precompiled patterns only as a last resort.
  - **Progressive DOM enhancement:** Guarding only minimal core elements, wiring optional features locally, and cleaning up pending UI states on early bailout.
  - **Direct canonical imports:** Avoiding pass-through or daisy-chained re-exports across internal modules, treating public-entrypoint re-exports as a last resort (unless repo architecture or framework conventions require barrels/facades).
  - **Simple, evidence-based code:** Direct solutions over premature abstractions, zero fabricated APIs/symbols, and verification via call-site checks and real test/typecheck/lint/build output.
  - **Readable formatting & purposeful comments:** Blank-line separation between logical phases and distinct/multi-line JSX siblings, shallow nesting aligned with repo tooling, and concise *why*-focused comments.
  - **Clean `diff` presentation for reviews:** Per-file labeled `diff` blocks with 2–3 context lines and no `---`/`+++`/`@@` boilerplate or Before/After duplicates.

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

You can also run `/dev-kit:review-fix-plan` without arguments to target the current or most recently discussed plan path. Clean lenses retire after passing post-triage (`0 Critical / 0 Important`) and only re-run if a fix touches their scope. Reviewers and escalated fixers (`fixer-i<N>-esc`) are pinned to **Gemini 4 Neon (High)**, the triage adjudicator (`triage-i<N>`) and plan fixers (`fixer-i<N>`) use **Gemini Helium (High)** (falling back to **Gemini Helium**), and the stall `monitor` uses **Gemini Helium (Low)** (falling back to **Gemini Helium**). Once the plan passes, it outputs the ready-to-run `/dev-kit:swarm-sdd <plan-path>` command for execution in a fresh session.

### Execute a Plan with Swarm SDD

```text
/dev-kit:swarm-sdd docs/superpowers/plans/2026-01-01-feature-plan.md
```

`/dev-kit:swarm-sdd` coordinates native Antigravity Swarm workers to implement and verify each task in sequence/parallel according to the plan, pinning **Gemini Helium (High)** (falling back to **Gemini Helium**) for initial task implementers, fix rounds 1–2, and `final-fixer` with a coordinator-authored Project Conventions Card, read-before-edit grounding, and a Pre-Report Gate, while pinning **Gemini 4 Neon (High)** for all reviewers and fast escalated implementers/fixers (reasoning `BLOCKED`, task fix rounds 3–5, and final-fix wave 2+), alongside a dedicated stall `monitor` worker (built-in `swarm_monitor`) pinned to **Gemini Helium (Low)** (falling back to **Gemini Helium**).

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
