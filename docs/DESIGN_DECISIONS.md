# Dev Kit Architecture Decisions & Rejected Optimizations

This document records core design principles and optimization ideas that were evaluated against production Antigravity Swarm telemetry and **explicitly rejected**. Do not violate these principles or re-propose rejected optimizations in future reviews, specs, or refactors.

## Core Design Principles

### 1. Keep `dev-kit` Strictly Project-Agnostic (Multi-Project Portability)
- **Decision:** Every skill (`skills/**`), reference guardrail, helper script, and global rule (`rules/AGENTS.md`) in `dev-kit` must remain generic and reusable across diverse projects and tech stacks. Never hardcode single-project directories, filenames, domain workflows, or project-specific traps into `dev-kit`.
- **Rationale:** `dev-kit` is installed globally across many repositories. Project-specific optimizations bloat context and create noise or false assumptions in unrelated codebases. Distill telemetry findings into universal orchestration/verification patterns in `dev-kit`, and keep domain-specific rules inside each consumer repository's own `AGENTS.md`, `.agents/skills/`, or runtime `<workspace>/project-conventions.md`.

## Rejected Optimizations (Do Not Re-Propose)

### 1. Do NOT default or auto-switch Swarm Coordinators to Gemini Helium (High)
- **Decision:** Keep the Swarm Coordinator on the user's chosen session model. Never auto-switch or downgrade the coordinator model by default during startup.
- **Rationale:** Switching the coordinator away from the user's selected model is undesirable for orchestration reliability and user control. Coordinator model choice remains strictly the user's own session setting.

### 2. Do NOT use cross-conversation `fork` / `rev-base` primers for KV-cache sharing
- **Decision:** Keep all cold-start workers strictly un-forked (never pass `fork: "<base>"` on `swarm add`).
- **Rationale:** Empirical Antigravity Swarm runs proved that cross-conversation `fork` provides **no KV-cache sharing benefit** across forked conversations (forked workers do not reuse the parent's KV cache). Rely exclusively on **same-conversation diff-first resume** (within the same live worker conversation across Iterations 2–3 in `review-fix-plan` or fix rounds 1–2 / Wave 1 in `swarm-sdd`) for real KV-cache reuse.
