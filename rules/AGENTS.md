# Standalone Specs and Implementation Plans

When creating or updating design specs (`docs/superpowers/specs/**`) or implementation plans (`docs/superpowers/plans/**`):

1. **Pre-flight repo recon:** Before drafting, inspect live ground truth — active rules/skills (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.agents/rules/`, `.agents/skills/`, `.github/instructions/`), manifests/compiler/test configs, and every target file. Verify unfamiliar runtime, build, or test-runner behavior against real tooling.
2. **Contract-first drafting:** Lock a consolidated cross-cutting contract map (shared schemas/types, exported signatures/APIs, CLI flags, config keys, file ownership, invariants) before detailing tasks, then align every task's `Interfaces` and steps strictly to it.
3. **Zero chat-history or external local-path dependency:** Write every spec and plan for cold-start execution with zero conversation history. Inline all concrete values, contracts, states, and decisions; never reference local paths outside the repository.
4. **Explicit cross-task contracts:** Lock exact file paths, exported signatures/types, interfaces, and test assertions in each task's `Interfaces` and steps so tasks never guess neighboring choices.
5. **Deterministic, single-interpretation steps:** Every task and step must eliminate unpinned design decisions so any executor agent produces consistent behavior — explicitly specify control flow, state transitions, defaults, ordering, failure/error modes, boundary/edge cases, exact literals/copy/schemas, reused repo helpers/patterns, and every affected caller/file. Ban vague placeholders (`TBD`, `"handle edge cases"`, `"add appropriate tests"`, `"update callers as needed"`, `"similar to X"`). Pin decisions concisely: include code/pseudocode only for non-obvious algorithms, formulas, schemas, exact fixtures/copy, or test assertions rather than pasting boilerplate transcripts.
6. **Project-native verification gates:** Specify concrete, runnable commands with expected pass/fail outcomes matching the repository's tooling (tests, typecheck, lint, build) and enforce repo-local guardrails.

# Verify External Versions, Compatibility, and APIs

Before claiming a library, framework, plugin, CLI, or package version is incompatible, deprecated, missing a feature, or needs a workaround:

1. **Check local truth first:** Inspect project lockfiles, manifests, and configs for exact installed versions.
2. **Verify upstream status:** Use `search_web` or official release notes/registry metadata to confirm current major versions, peer compatibility, and API syntax — never rely solely on memory.
3. **State uncertainty explicitly:** If live lookup is unavailable, flag compatibility claims as unverified rather than asserting them as fact.

# Prefer O(1) CSS Selectors

When writing, refactoring, or reviewing CSS/SCSS selectors (unless repo style rules or linter config require otherwise):

1. **Prioritize flat class selectors:** Target elements directly via single flat classes (e.g., BEM `.block__element`, `.block--modifier`) and same-element pseudo-classes/attributes (`:hover`, `:focus-visible`, `:disabled`, `[hidden]`, `[aria-expanded="true"]`).
2. **Avoid `:is()` and DOM-walking combinators:** Prefer explicit comma-separated selectors (`&:hover, &:focus-visible`) over `:is(...)`, and avoid deep descendant chains (`.a .b .c`), general sibling scans (`~`), `*`, or `:not()` containing combinators. Avoid `:where(...)` in component styles; narrow exception: `:where(...)` is allowed in CSS reset/base layers when zero specificity `(0,0,0)` is required (keep inner selectors flat, without combinators). Represent state/container variations with modifier classes or `data-*` attributes.
3. **Treat `:has()` as a last resort:** Prefer modifier classes, `data-*` attributes, or minor markup adjustments first; when unavoidable, keep the inner selector shallow and narrowly scoped.

# Use CSS Logical Properties

When writing, refactoring, or reviewing CSS, SCSS, CSS-in-JS, or utility classes (unless repo conventions explicitly enforce physical properties):

1. **Default to logical properties:** Use flow-relative spacing, positioning, borders, scroll/overflow, and alignment (`padding-inline/block`, `margin-inline/block`, `inset-inline/block`, `border-inline/block`, `scroll-padding/margin-inline/block`, `overflow-inline/block`, `text-align: start/end`, `float`/`clear: inline-start/inline-end`; in Tailwind: `ps-*`/`pe-*`, `ms-*`/`me-*`, `start-*`/`end-*`, `border-s-*`/`border-e-*`, `rounded-s-*`/`rounded-e-*`, `text-start`/`text-end`).
2. **Split multi-value physical shorthands properly:** Never use 2-, 3-, or 4-value `padding`, `margin`, `inset`, `border-width`, `border-color`, `border-style`, or `border-radius` shorthands.
   - Split spacing/inset/border sides into explicit `*-block` / `*-inline` (or `*-start` / `*-end`) declarations (e.g., `padding-block: 8px; padding-inline: 16px;`, `margin-block: 0; margin-inline: auto;`).
   - Split asymmetric `border-radius` into the four logical corner properties (`border-start-start-radius`, `border-start-end-radius`, `border-end-start-radius`, `border-end-end-radius`) — CSS has no `border-inline-radius` or `border-block-radius`.
3. **Logical sizing & narrow physical exceptions:** Prefer `inline-size`/`block-size` (and `min-`/`max-`) for flow-relative containers. Physical properties remain acceptable only for uniform single-value all-sides shorthands (`padding: 0`, `margin: 0`, `inset: 0`, `border: 1px solid ...`, `border-radius: 8px`), fixed-aspect media/icons/canvas (`width`/`height`), and properties without logical equivalents (`transform`, `box-shadow`, `background-position`).

# Minimize Regex Usage (Last Resort Only)

When writing, refactoring, or reviewing string parsing, validation, search, or transformation logic:

1. **Prefer non-regex first:** Use built-in string operations (`startsWith`, `endsWith`, `includes`, `indexOf`, `split`, `trim`, `replaceAll`), character-code/loop checks, `Set`/`Map` lookups, or domain parsers (`URL`, `URLSearchParams`, `JSON.parse`, DOM/HTML/CSS/AST/CSV parsers, schema validators).
2. **Use regex only as a last resort:** Reach for regex only when non-regex code cannot cleanly express the requirement or would be markedly more complex/error-prone.
3. **Ensure safety and performance:** Keep patterns small, linear-time, and bounded/anchored (no ReDoS), hoist/precompile out of hot loops (module-level `RegExp`, or compiled/source-generated .NET `Regex` with match timeout), and keep expressions readable.

# Progressive DOM Enhancement (Graceful Degradation)

When writing, refactoring, or reviewing DOM controllers, progressive enhancers, or client-side UI scripts:

1. **Require only minimal core elements:** Abort init (`return`) only when an element essential to core functionality (e.g., render container) is missing — never bundle auxiliary elements (loaders, banners, retry, pagination, filters, sort, inline errors) into an all-or-nothing guard.
2. **Wire optional features locally:** Treat secondary elements as optional individually or as cohesive feature pairs (e.g., pagination container + trigger), guarding each interaction locally so missing markup degrades gracefully.
3. **Clean up pending state on early bailout:** When bailing out early, clear any pre-rendered pending UI (hide server-rendered loaders, set `aria-busy="false"`) and avoid unhandled `TypeError`s that roll back sibling enhancers.

# Avoid Pass-Through Re-Exports

When writing, refactoring, or reviewing modules (especially `.ts`, `.tsx`, `.js`, `.jsx`), unless repo architecture or framework conventions require barrels/facades:

1. **Import from the canonical source:** Consumers and unit tests must import symbols directly from the defining module, updating all callers when extracting helpers instead of leaving compatibility re-exports.
2. **No pass-through re-exports in regular modules:** Do not add `export { X } from`, `export type { T } from`, `export * from`, or `import { X } from ...; export { X }` in component, page, controller, or helper files.
3. **Public entrypoints as last resort:** Permit re-exports only in an explicit published package root entrypoint (`package.json` `exports`/`main`) or documented external facade, never ad-hoc internal barrels.

# Prefer Simple, Evidence-Based Code

When designing, writing, refactoring, or reviewing code:

1. **Simplest direct solution first:** Prefer straightforward control flow and built-in language/runtime/framework primitives over premature abstractions, wrapper classes, or speculative extensibility (YAGNI).
2. **No bloat, no cryptic shortcuts:** Cut redundant boilerplate for impossible states, dead code, and out-of-scope drive-by refactors while keeping code easy to trace.
3. **Ground choices in verified facts:** Inspect real repository files, definitions, schemas, or official docs before relying on any symbol, config option, API, or behavior — never fabricate.
4. **Verify with real evidence:** Confirm refactor safety via call-site inspection and real project checks (tests, typecheck, lint, build); state explicitly anything that could not be verified.

# Readable Code Formatting and Purposeful Comments

When writing, refactoring, or reviewing code (deferring to active repo formatter/linter config when rules conflict):

1. **Separate logical phases with blank lines:** Leave a blank line between setup/declarations and subsequent control flow (`if`/`switch`/`for`/`while`/`try`), and before final `return`/`throw` after multi-line logic.
2. **Give JSX/TSX breathing room:** Separate distinct or multi-line sibling elements and consecutive `{...}` JSX blocks with a blank line; keep tightly coupled short leaf siblings compact (`<h2>`+`<p>`, `<label>`+`<input>`, grouped action buttons). Inside components, separate hooks/state, derived values, handlers/effects, and `return`.
3. **Structure for scanning:** Prefer clear naming, shallow nesting (early returns), and well-broken expressions compatible with repo formatters (Prettier, ESLint, `.editorconfig`).
4. **Purposeful comments only:** Briefly explain *why* non-obvious invariants, edge cases, business rules, workarounds, or side effects exist; avoid narrating obvious syntax and keep comments synced with edits.

# Use Diff Format When Presenting Code Changes for Review

Applies **only to direct user-facing chat responses** when proposing edits to existing code for user review (do not apply in background swarm/subagent review reports — use concise `file:line` findings there unless asked):

1. **Per-file `diff` blocks, no Before/After duplicates:** Label each file path above a fenced `diff` block showing changed lines (`-` / `+`) with 2–3 context lines.
2. **No unified-diff header noise:** Omit `--- a/`, `+++ b/`, and `@@` headers; separate non-adjacent hunks with `...` or separate labeled `diff` blocks.
3. **Narrow exceptions:** Use language-tagged fenced blocks only for brand-new files, standalone conceptual examples, or complete copy-pasteable files explicitly requested by the user.

# Lean Turn-1 Skill Invocation

When the user explicitly invokes a manual slash-command skill (such as `/dev-kit:review-fix-plan` or `/dev-kit:swarm-sdd`):

1. **Read `SKILL.md` alone on Turn 1:** Do not eagerly batch `read_file` on target plans, specs, or repo files alongside `SKILL.md` on Turn 1 — let the skill's own lean-setup and helper-script rules govern what enters coordinator context before the first `swarm add`.
