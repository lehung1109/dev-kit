---
trigger: always_on
description: Repo-only maintainer guidelines for dev-kit (not distributed to consumer projects).
---

# Dev Kit Repository Guidelines

Rules in `.agents/rules/dev-kit-repo.md` apply **only** when working inside the `dev-kit` repository itself. Do **not** add `dev-kit`-only contributor rules to `rules/AGENTS.md` (which is distributed globally to every consumer project where the plugin is installed).

## Keep `dev-kit` Strictly Project-Agnostic

`dev-kit` skills (`skills/**`), bundled helper scripts (`scripts/**`, `skills/*/scripts/**`), references (`skills/*/references/**`), and global rules (`rules/AGENTS.md`) are shared across **many unrelated repositories and tech stacks**.

1. **No project-specific logic, paths, filenames, or domain terms:** Never add rules, heuristics, hardcoded basenames/extensions, examples, or guardrails tailored to a single consumer project (e.g., specific repo directory layouts, domain-specific asset/media pipelines, proprietary CLI scripts, or framework-specific component traps) into `skills/`, `rules/AGENTS.md`, or helper scripts.
2. **Generalize before adding:** When telemetry from a real project run uncovers an improvement, extract only the **universal, stack-agnostic pattern** (e.g., general swarm scheduling, KV-cache hygiene, diff chunking, parallel disjoint-task coordination, or generic verification flow). If a rule or heuristic is specific to one project's domain or toolchain, it belongs in **that consumer repo's** own `AGENTS.md`, `.agents/rules/`, `.agents/skills/`, or runtime `<workspace>/project-conventions.md` — never in `dev-kit`.
3. **Parameterize via repo-local discovery, never hardcode:** When a helper script needs project-aware behavior (such as generated-file filtering or gate commands), rely on standard cross-ecosystem conventions, CLI flags, or repo-local manifests/configs discovered at runtime.

## Architecture Decisions & Verification

- Review [docs/DESIGN_DECISIONS.md](../../docs/DESIGN_DECISIONS.md) before proposing swarm or skill optimizations so rejected approaches are not reintroduced.
- Before finishing any edit to this repository, run:
  - `agy plugin validate --strict .`
  - `node scripts/validate-devkit.mjs`
  - `node --test scripts/sdd-ops.test.mjs scripts/plan-ops.test.mjs`
