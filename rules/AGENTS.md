# Standalone Specs and Implementation Plans

When creating or updating design specs (`docs/superpowers/specs/**`) or implementation plans (`docs/superpowers/plans/**`):

1. **Zero chat-history or external local-path dependency:** Write every spec and plan so a fresh session with zero conversation history can execute end-to-end. Never depend on local paths outside the repository (e.g., personal Downloads or Desktop folders); extract and inline all concrete values, contracts, states, and decisions directly into the document.
2. **Explicit cross-task contracts:** Lock exact file paths, exported signatures/types, interfaces, and test assertions in each task's `Interfaces` and steps so tasks never guess what neighboring tasks chose.
3. **Project-native verification gates:** Every task must specify concrete, runnable verification commands matching the active repository's tooling (tests, typecheck, lint, build) and enforce any repo-local rules or guardrails (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, etc.).
