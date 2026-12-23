# Dev Kit Architecture Decisions & Rejected Optimizations

This document records optimization ideas that were evaluated against production Antigravity Swarm telemetry and **explicitly rejected**. Do not re-propose or re-introduce them in future reviews, specs, or refactors.

## Rejected Optimizations (Do Not Re-Propose)

### 1. Do NOT default or auto-switch Swarm Coordinators to Gemini Helium (High)
- **Decision:** Keep the Swarm Coordinator on the user's chosen session model. Never auto-switch or downgrade the coordinator model by default during startup.
- **Rationale:** Switching the coordinator away from the user's selected model is undesirable for orchestration reliability and user control. Coordinator model choice remains strictly the user's own session setting.

### 2. Do NOT use cross-conversation `fork` / `rev-base` primers for KV-cache sharing
- **Decision:** Keep all cold-start workers strictly un-forked (never pass `fork: "<base>"` on `swarm add`).
- **Rationale:** Empirical Antigravity Swarm runs proved that cross-conversation `fork` provides **no KV-cache sharing benefit** across forked conversations (forked workers do not reuse the parent's KV cache). Rely exclusively on **same-conversation diff-first resume** (within the same live worker conversation across Iterations 2–3 in `review-fix-plan` or fix rounds 1–2 / Wave 1 in `swarm-sdd`) for real KV-cache reuse.
