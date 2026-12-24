# Standalone Specs and Implementation Plans

For design specs (`docs/superpowers/specs/**`) and implementation plans (`docs/superpowers/plans/**`):

1. **Pre-flight recon:** Inspect live ground truth first — active rules/skills (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.agents/rules/`, `.agents/skills/`, `.github/instructions/`), manifests/configs, and every target file; verify unfamiliar runtime, build, or test behavior against real tooling.
2. **Contract-first:** Lock a consolidated contract map (schemas/types, exported signatures/APIs, CLI flags, config keys, file ownership, invariants) before detailing tasks, then align every task's `Interfaces`, exact file paths, and test assertions strictly to it.
3. **Cold-start self-contained:** Inline all concrete values, contracts, states, and decisions for zero-history execution; never reference local paths outside the repository.
4. **Deterministic steps:** Pin every design decision so any executor produces identical behavior — specify control flow, state transitions, defaults, ordering, error/edge cases, exact literals/copy/schemas, reused helpers, and every affected caller/file. Ban vague placeholders (`TBD`, `"handle edge cases"`, `"add appropriate tests"`, `"update callers as needed"`, `"similar to X"`). Include code/pseudocode only for non-obvious algorithms, formulas, schemas, fixtures/copy, or assertions — not boilerplate.
5. **Verification gates:** Specify concrete runnable commands with expected pass/fail outcomes matching repo tooling (tests, typecheck, lint, build) and repo-local guardrails.

# Verify External Versions, Compatibility, and APIs

Before claiming a library, framework, plugin, CLI, or package is incompatible, deprecated, missing a feature, or needs a workaround:

1. **Check local truth:** Inspect project lockfiles, manifests, and configs for exact installed versions.
2. **Verify upstream:** Confirm current versions, peer compatibility, and API syntax via `search_web` or official docs/registries — never rely on memory alone.
3. **Flag uncertainty:** If live lookup is unavailable, state compatibility claims as unverified.

# Prefer O(1) CSS Selectors

For CSS/SCSS selectors (unless repo style rules or linter config require otherwise):

1. **Flat classes first:** Target elements directly with single flat classes (e.g., BEM `.block__element`, `.block--modifier`) and same-element pseudo-classes/attributes (`:hover`, `:focus-visible`, `:disabled`, `[hidden]`, `[aria-expanded="true"]`).
2. **Avoid `:is()` and DOM walks:** Use explicit comma-separated selectors over `:is(...)`, and avoid deep descendant chains (`.a .b .c`), general sibling scans (`~`), `*`, or `:not()` with combinators. Avoid `:where(...)` in components (allowed only in CSS reset/base layers with flat inner selectors for zero specificity). Represent state/container variants with modifier classes or `data-*` attributes.
3. **`:has()` as last resort:** Prefer modifier classes, `data-*` attributes, or small markup changes; when unavoidable, keep inner selectors shallow and narrowly scoped.

# Use CSS Logical Properties

For CSS, SCSS, CSS-in-JS, or utility classes (unless repo conventions enforce physical properties):

1. **Flow-relative defaults:** Prefer `*-inline`/`*-block` and `*-start`/`*-end` for spacing, positioning, borders, scroll/overflow, sizing (`inline-size`/`block-size`), alignment (`text-align: start/end`), and float/clear (Tailwind: `ps-*`/`pe-*`, `ms-*`/`me-*`, `start-*`/`end-*`, `border-s-*`/`border-e-*`, `rounded-s-*`/`rounded-e-*`, `text-start`/`text-end`).
2. **Split multi-value physical shorthands:** Never use 2-, 3-, or 4-value `padding`, `margin`, `inset`, `border-*`, or `border-radius` shorthands. Split sides into `*-block`/`*-inline` (or `*-start`/`*-end`), and split asymmetric `border-radius` into the four logical corner properties (`border-start-start-radius`, `border-start-end-radius`, `border-end-start-radius`, `border-end-end-radius` — `border-inline/block-radius` does not exist).
3. **Allowed physical exceptions:** Uniform single-value all-sides shorthands (`padding: 0`, `border: 1px solid ...`, `border-radius: 8px`), fixed-aspect media/icons/canvas (`width`/`height`), and properties without logical equivalents (`transform`, `box-shadow`, `background-position`).

# Minimize Regex Usage (Last Resort Only)

For string parsing, validation, search, or transformation:

1. **Non-regex first:** Prefer built-in string methods (`startsWith`, `endsWith`, `includes`, `indexOf`, `split`, `trim`, `replaceAll`), char-code/loop checks, `Set`/`Map` lookups, or dedicated parsers (`URL`, `URLSearchParams`, `JSON.parse`, DOM/AST/CSV/schema parsers).
2. **Last resort only:** Use regex only when non-regex code would be markedly more complex or error-prone.
3. **Safe and fast:** Keep patterns small, readable, linear-time, and bounded/anchored (no ReDoS); hoist/precompile out of hot loops (module-level `RegExp`, or compiled/source-generated .NET `Regex` with match timeout).

# Progressive DOM Enhancement (Graceful Degradation)

For DOM controllers, progressive enhancers, or client-side UI scripts:

1. **Minimal core guard:** Abort init (`return`) only when an essential core element (e.g., render container) is missing — never bundle auxiliary UI (loaders, banners, pagination, filters, retry, inline errors) into an all-or-nothing guard.
2. **Wire optionals locally:** Guard secondary elements individually or as cohesive feature pairs so missing markup degrades gracefully.
3. **Clean up on early bailout:** Clear pre-rendered pending UI (hide server loaders, set `aria-busy="false"`) and avoid unhandled `TypeError`s that break sibling enhancers.

# Avoid Pass-Through Re-Exports

For modules (especially `.ts`, `.tsx`, `.js`, `.jsx`), unless repo architecture or framework conventions require barrels/facades:

1. **Import from the canonical source:** Consumers and tests must import directly from the defining module; update callers when extracting helpers instead of leaving compatibility re-exports.
2. **No pass-through re-exports:** Do not add `export { X } from`, `export type { T } from`, `export * from`, or `import { X } ...; export { X }` in regular modules.
3. **Public entrypoints only:** Permit re-exports only in an explicit published package root entrypoint (`package.json` `exports`/`main`) or documented external facade.

# Keep It Simple (KISS) and Evidence-Based Code

When designing, writing, refactoring, or reviewing code:

1. **Simplest direct solution (KISS & YAGNI):** Prefer boring, straightforward control flow and built-in primitives over cleverness, extra indirection (wrappers, factories, config flags for a single caller), premature abstractions, or speculative extensibility. Wait for real duplication before abstracting.
2. **Simple, not sloppy:** Cut dead code, impossible-state boilerplate, and out-of-scope refactors — never drop real error/boundary handling or trade clarity for cryptic shortcuts.
3. **Ground in verified facts:** Inspect real repo files, definitions, schemas, or official docs before relying on any symbol, config, API, or behavior — never fabricate.
4. **Verify with real evidence:** Confirm safety via call-site checks and real project gates (tests, typecheck, lint, build); state explicitly anything not verified.

# Explicit, Self-Documenting Naming

When naming functions, parameters, types, variables, and fields (deferring to existing repo conventions or external API contracts):

1. **State the subject clearly:** Standalone functions, parameters, and variables must clarify *what* entity or role they represent — e.g., `updateRecord(recordId)` or `closeSession(sessionId)` over vague `update(id)`, `handle(data)`, or `process(item)`. Omit redundant qualifiers when an enclosing type or receiver already supplies the context (e.g., `session.close()`, `record.id`).
2. **Avoid cryptic abbreviations:** Spell out identifiers (`config`, `response`, `error`, `value`, `index`, `previous`, `callback`) instead of ad-hoc truncations (`cfg`, `res`, `err`, `val`, `idx`, `prev`, `cb`) or unexplained single-letter names (`d`, `e`, `v`, `x`), including in short callbacks.
3. **Make units and booleans explicit:** Encode units or semantics on ambiguous primitives (`timeoutMs`, `maxBytes`, `delaySeconds`) and clear predicates on booleans (`isEnabled`, `hasAccess`, `shouldRetry`).
4. **Pragmatic exceptions:** Standard industry acronyms (`id`, `url`, `api`, `http`, `json`, `min`, `max`, `ms`), pure numeric loop counters (`i`, `j`) or math coordinates (`x`, `y`), and existing repo conventions or external API contracts outside the edit scope.

# Readable Code Formatting and Purposeful Comments

When writing or refactoring code (deferring to active repo formatter/linter configs on conflicts):

1. **Separate logical phases:** Add a blank line between setup/declarations and control flow (`if`/`switch`/`for`/`while`/`try`), and before final `return`/`throw` after multi-line logic.
2. **JSX/TSX breathing room:** Separate distinct or multi-line sibling elements and consecutive `{...}` blocks with a blank line; keep tightly coupled short leaf siblings compact (`<h2>`+`<p>`, `<label>`+`<input>`, grouped actions). Separate hooks/state, derived values, handlers/effects, and `return`.
3. **Structure for scanning:** Prefer shallow nesting (early returns) and formatter-friendly line breaks.
4. **Purposeful comments only:** Briefly explain *why* non-obvious invariants, edge cases, business rules, workarounds, or side effects exist; avoid narrating syntax and keep comments synced with edits.

# Use Diff Format When Presenting Code Changes for Review

Applies **only to direct user-facing chat responses** proposing edits to existing code (not background swarm/subagent reports — use concise `file:line` findings there unless asked):

1. **Per-file `diff` blocks:** Label each file path above a fenced `diff` block (`-`/`+` with 2–3 context lines); no Before/After duplicates.
2. **No header noise:** Omit `--- a/`, `+++ b/`, and `@@` headers; separate non-adjacent hunks with `...` or separate labeled blocks.
3. **Exceptions:** Use language-tagged blocks only for new files, standalone conceptual examples, or complete files explicitly requested.

# Lean Turn-1 Skill Invocation

When the user explicitly invokes a manual slash-command skill (e.g., `/dev-kit:review-fix-plan`, `/dev-kit:swarm-sdd`):

1. **Read `SKILL.md` alone on Turn 1:** Do not eagerly batch `read_file` on target plans, specs, or repo files alongside `SKILL.md` on Turn 1 — let the skill's own setup rules govern what enters coordinator context before the first `swarm add`.
