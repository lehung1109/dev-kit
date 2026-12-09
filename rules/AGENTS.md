# Standalone Specs and Implementation Plans

When creating or updating design specs (`docs/superpowers/specs/**`) or implementation plans (`docs/superpowers/plans/**`):

1. **Zero chat-history or external local-path dependency:** Write every spec and plan so a fresh session with zero conversation history can execute end-to-end. Never depend on local paths outside the repository (e.g., personal Downloads or Desktop folders); extract and inline all concrete values, contracts, states, and decisions directly into the document.
2. **Explicit cross-task contracts:** Lock exact file paths, exported signatures/types, interfaces, and test assertions in each task's `Interfaces` and steps so tasks never guess what neighboring tasks chose.
3. **Project-native verification gates:** Every task must specify concrete, runnable verification commands matching the active repository's tooling (tests, typecheck, lint, build) and enforce any repo-local rules or guardrails (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, etc.).

# Verify External Versions, Compatibility, and APIs

Before claiming that an external library, framework, plugin, CLI, or package version is incompatible, deprecated, missing a feature, or requires a workaround — or before recommending an architectural trade-off based on ecosystem version limits:

1. **Check local truth first:** Inspect the project's actual lockfiles/manifests (`package.json`, `*.csproj`, config files) to see the exact major/minor versions already installed.
2. **Verify latest upstream status before rejecting or recommending:** Use `search_web` (or official release notes / registry metadata) to confirm the current latest major version, peer-dependency compatibility, and current API syntax (e.g., removed functions or new entrypoints). Never rely solely on memory of older major versions.
3. **State uncertainty explicitly if offline/unverifiable:** If live lookup is unavailable, explicitly flag the compatibility claim as unverified rather than presenting it as fact or ruling out an option on that basis.
