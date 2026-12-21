# Standalone Specs and Implementation Plans

When creating or updating design specs (`docs/superpowers/specs/**`) or implementation plans (`docs/superpowers/plans/**`):

1. **Pre-flight repo recon before drafting:** Before writing the first line of a spec or plan, inspect the repository's live ground truth — active project rules/instructions (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.agents/rules/`, `.github/instructions/`), relevant domain skills (`.agents/skills/`), manifests/compiler/test configs (`package.json`, `tsconfig.json`, `pyproject.toml`, `*.csproj`, etc.), and every existing file the plan will modify or reference. For unfamiliar runtime, build, or test-runner constraints, verify behavior against the real tooling rather than assuming from memory.
2. **Contract-first drafting:** Lock a consolidated cross-cutting contract map (shared schemas/types, exported signatures/APIs, CLI flags, config keys, file ownership, and cross-boundary invariants) before detailing individual tasks, then write each task's `Interfaces` and steps strictly against that contract so earlier and later tasks stay aligned on the first pass.
3. **Zero chat-history or external local-path dependency:** Write every spec and plan so a fresh session with zero conversation history can execute end-to-end. Never depend on local paths outside the repository (e.g., personal Downloads or Desktop folders); extract and inline all concrete values, contracts, states, and decisions directly into the document.
4. **Explicit cross-task contracts:** Lock exact file paths, exported signatures/types, interfaces, and test assertions in each task's `Interfaces` and steps so tasks never guess what neighboring tasks chose.
5. **Project-native verification gates:** Every task must specify concrete, runnable verification commands matching the active repository's tooling (tests, typecheck, lint, build) and enforce any repo-local rules or guardrails (`.agents/rules/`, `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, etc.).

# Verify External Versions, Compatibility, and APIs

Before claiming that an external library, framework, plugin, CLI, or package version is incompatible, deprecated, missing a feature, or requires a workaround — or before recommending an architectural trade-off based on ecosystem version limits:

1. **Check local truth first:** Inspect the project's actual lockfiles/manifests (`package.json`, `*.csproj`, config files) to see the exact major/minor versions already installed.
2. **Verify latest upstream status before rejecting or recommending:** Use `search_web` (or official release notes / registry metadata) to confirm the current latest major version, peer-dependency compatibility, and current API syntax (e.g., removed functions or new entrypoints). Never rely solely on memory of older major versions.
3. **State uncertainty explicitly if offline/unverifiable:** If live lookup is unavailable, explicitly flag the compatibility claim as unverified rather than presenting it as fact or ruling out an option on that basis.

# Prefer O(1) CSS Selectors

When writing, refactoring, or reviewing CSS/SCSS selectors (unless the target repository's explicit style rules or linter configuration require otherwise):

1. **Prioritize O(1) flat class selectors first:** Target elements directly via single flat classes (e.g., BEM `.block__element`, `.block--modifier`) and same-element pseudo-classes/attributes (`:hover`, `:focus-visible`, `:disabled`, `[hidden]`, `[aria-expanded="true"]`) so browsers resolve matches via direct hash lookup with minimal style invalidation.
2. **Avoid `:is()`, `:where()`, and DOM-walking combinators:** Do not use `:is(...)` or `:where(...)` (write explicit comma-separated selectors such as `&:hover, &:focus-visible` instead), and avoid deep descendant chains (`.a .b .c`), general sibling scans (`~`), universal selectors (`*`), or `:not()` containing combinators. Represent container or state variations with explicit modifier classes or `data-*` attributes whenever you control the markup or script.
3. **Treat `:has()` as a last resort:** Prefer an O(1) modifier class, `data-*` attribute, or minor markup adjustment before reaching for `:has(...)`. Only use `:has(...)` when no clean O(1) alternative exists (e.g., pure-CSS parent styling where markup/JS cannot be changed), and keep the inner selector as shallow and narrowly scoped as possible.

# Use CSS Logical Properties

When writing, refactoring, or reviewing CSS, SCSS, CSS-in-JS, or utility classes (e.g., Tailwind CSS), unless the target repository's established conventions or style rules explicitly enforce physical properties:

1. **Default to logical properties for spacing, positioning, borders, and alignment:** Use flow-relative properties (`padding-inline`, `padding-block`, `padding-inline-start/end`, `margin-inline`, `margin-block`, `inset-inline`, `inset-block`, `border-inline`, `border-block`, `border-start-start-radius`, `scroll-padding-inline/block`, `scroll-margin-inline/block`, `overflow-inline/block`) and logical keywords (`text-align: start/end`, `float`/`clear: inline-start/inline-end`) instead of physical `top`/`right`/`bottom`/`left` equivalents so layouts adapt automatically across LTR, RTL, and vertical writing modes. In utility frameworks like Tailwind CSS, apply the same rule (`ps-*`/`pe-*`, `ms-*`/`me-*`, `start-*`/`end-*`, `border-s-*`/`border-e-*`, `rounded-s-*`/`rounded-e-*`, `text-start`/`text-end` over `pl-*`/`pr-*`/`ml-*`/`mr-*`/`left-*`/`right-*`).
2. **Split multi-value physical shorthands into logical axes:** Never use 2-, 3-, or 4-value `padding`, `margin`, `inset`, `border-width`, `border-color`, `border-style`, or `border-radius` shorthands — they map to physical `top`/`right`/`bottom`/`left` sides and break under RTL or vertical writing modes. Write explicit `*-block` / `*-inline` (or `*-start` / `*-end`) declarations instead (e.g., `padding-block: 8px; padding-inline: 16px;` instead of `padding: 8px 16px;`, and `margin-block: 0; margin-inline: auto;` instead of `margin: 0 auto;`).
3. **Use logical sizing for flow-relative containers and keep physical exceptions narrow:** Prefer `inline-size`/`block-size` (and `min-`/`max-`) for containers and components whose dimensions follow text flow. Physical properties and shorthands remain acceptable only when direction-independent or intrinsically physical: uniform single-value all-sides shorthands (`padding: 0`, `padding: 16px`, `margin: 0`, `inset: 0`, `border: 1px solid ...`, `border-radius: 8px`), fixed-aspect media/icons/canvas (`width`/`height`), and properties without logical equivalents (e.g., `transform`, `box-shadow`, `background-position`).

# Minimize Regex Usage (Last Resort Only)

When writing, refactoring, or reviewing string parsing, validation, search, or transformation logic across any language:

1. **Prefer explicit non-regex alternatives first:** Use built-in string operations (`startsWith`, `endsWith`, `includes`, `indexOf`, `split`, `trim`, `replaceAll`), character-code/loop checks, `Set`/`Map` lookups, or proper domain parsers (`URL`, `URLSearchParams`, `JSON.parse`, DOM/HTML/CSS/AST/CSV parsers, `Date`/schema validators) instead of regular expressions whenever they solve the problem cleanly.
2. **Use regex only when no viable alternative exists:** Treat regex as a last resort — reach for it only when non-regex code cannot cleanly express the requirement or would be significantly more complex and error-prone (for example, structured pattern matching where no dedicated parser exists).
3. **Evaluate efficiency, safety, and readability before using regex:** Whenever regex is truly necessary, explicitly assess its runtime cost and edge cases before adopting it — keep patterns small, linear-time, and bounded/anchored to avoid catastrophic backtracking (ReDoS), hoist/precompile patterns out of hot loops (e.g., module-level `RegExp` or compiled/source-generated .NET `Regex` with a match timeout), and ensure the expression remains readable and maintainable.

# Progressive DOM Enhancement (Graceful Degradation)

When writing, refactoring, or reviewing DOM controllers, progressive enhancers, or client-side UI scripts across any project:

1. **Require only the minimal core elements:** Only abort initialization (`return`) when an element essential to the module's core purpose is missing (e.g., the target container where content must render). Never bundle optional or auxiliary elements (loaders, status banners, retry buttons, pagination/"Show more" controls, filters, sort controls, inline error slots) into a single all-or-nothing guard that disables the entire component when one secondary element is absent.
2. **Handle what exists, skip what doesn't (grouped by feature):** Treat secondary elements as optional individually or as cohesive feature pairs (e.g., wire pagination only when both its container and trigger button exist; wire retry only when the retry button exists). Guard each optional interaction locally where it is used so missing markup degrades gracefully without breaking core behavior.
3. **Avoid silent stuck states on early bailout:** Whenever initialization bails out early due to missing core DOM or invalid configuration, clean up any pre-rendered pending UI state if present (e.g., hide a server-rendered loader and reset `aria-busy="false"`) so users are never stuck on an infinite spinner, and emit diagnostics where appropriate rather than throwing unhandled `TypeError`s that can roll back sibling enhancers.

# Avoid Pass-Through Re-Exports

When writing, refactoring, or reviewing modules (especially `.ts`, `.tsx`, `.js`, `.jsx`), unless the target repository's architecture or framework conventions explicitly require barrel/facade modules:

1. **Import directly from the canonical source module:** Consumers — including unit tests — must import symbols (constants, types, helpers, components) directly from the module that defines them, never through an intermediate component, page, controller, or helper file. When extracting shared code into a helper, update all callers and tests to import from the new helper instead of leaving a pass-through re-export behind for compatibility.
2. **No pass-through or daisy-chained re-exports in regular modules:** Do not add `export { X } from './other'`, `export type { T } from './other'`, `export * from './other'`, or `import { X } from './other'; export { X }` in component, page, controller, or helper files. Every export of a regular module should be defined and owned by that module so the dependency graph stays flat, tree-shakeable, and free of hidden chunk coupling or dead imports.
3. **Treat public-entrypoint re-exports as a last resort:** Re-exports are permitted only in an explicit library/package public entrypoint (e.g., a published package's root `index.ts` declared in `package.json` `exports`/`main`, or a documented public facade required by external consumers) — and even there, skip the re-export whenever callers can import directly from the defining module. Do not introduce ad-hoc barrel files or pass-through exports inside internal application source trees.

# Prefer Simple, Evidence-Based Code

When designing, writing, refactoring, or reviewing code across any language:

1. **Choose the simplest direct solution first:** Prefer straightforward control flow and built-in language, runtime, or framework capabilities over multi-layer abstractions, wrapper classes, helper indirection, or speculative extensibility (YAGNI). Introduce extra layers, abstractions, or configuration hooks only when real repeated usage or a concrete boundary requires them.
2. **Eliminate unnecessary bloat without sacrificing clarity:** Avoid redundant defensive boilerplate for impossible states, ceremonial patterns, dead code, and drive-by refactors outside the task scope. Never trade readability for cryptic one-liners or clever shortcuts — simple means easy to trace, not merely fewer characters.
3. **Ground every choice in verified facts (never fabricate):** Before relying on any codebase symbol, type, schema, config option, library API, or runtime behavior — especially when choosing a simpler approach — inspect the actual repository files, definitions, or official documentation. Never guess or invent APIs, parameters, data shapes, or side effects.
4. **Verify simplifications with real evidence:** Before claiming a simpler implementation or refactor is safe and equivalent, inspect affected call sites and edge cases and confirm behavior with actual project checks (tests, typecheck, lint, build). If a check cannot be run or a behavior cannot be confirmed directly, state what remains unverified instead of asserting success.

# Readable Code Formatting and Purposeful Comments

When writing, refactoring, or reviewing code across any language (including `.tsx` / `.jsx` components), deferring to the repository's active formatter/linter configuration whenever rules conflict:

1. **Separate logical blocks with blank lines:** Leave a blank line between distinct logical phases within a function or block — especially between variable declarations/setup statements and subsequent control-flow statements (`if`/`else`, `switch`, `for`, `while`, `try`/`catch`), as well as before final `return` or `throw` statements when preceded by multi-line logic. Never pack variable declarations tightly against branching or loop blocks.
2. **Give JSX/TSX markup and component bodies breathing room:** In `.tsx`/`.jsx` files, separate distinct or multi-line sibling elements (e.g., `<header>`, `<div>`, `<footer>`, component blocks) and consecutive `{...}` JSX expression blocks (conditional renders, `.map(...)` lists) with a blank line. Keep tightly coupled short leaf siblings compact (e.g., `<h2>` + `<p>`, `<label>` + `<input>`, adjacent action buttons in one group). Inside component bodies, separate logical sections (hooks/state, derived values, handlers/effects, `return`) with blank lines.
3. **Structure code for quick scanning and respect project tooling:** Prefer clear naming, shallow nesting (e.g., early-return guard clauses), and well-broken expressions over cramped one-liners or deeply nested chains. Stay aligned with the repository's active formatter/linter configuration (e.g., Prettier, ESLint, `.editorconfig`) — single blank lines between logical blocks and JSX siblings are preserved cleanly by Prettier.
4. **Write concise, purposeful comments where they add value:** Add brief comments to explain *why* non-obvious logic, invariants, edge cases, business rules, workarounds, or subtle side effects exist, and to signpost complex multi-step sections when helpful. Avoid noisy comments that merely narrate self-evident syntax, and keep existing comments accurate when modifying surrounding code.

# Use Diff Format When Presenting Code Changes for Review

When proposing edits to existing code for user review (before applying changes or when suggesting concrete fixes during code review):

1. **Show per-file `diff` blocks instead of Before/After duplicates:** Label each file path directly above a fenced `diff` code block containing only the changed lines (`-` / `+`) with 2–3 unchanged surrounding context lines around each hunk. Never print separate Before/After duplicate blocks or dump entire unchanged functions/files when a diff expresses the edit cleanly.
2. **Keep hunks clean and boilerplate-free:** Omit `--- a/`, `+++ b/`, and `@@` unified-diff headers to avoid header noise and fabricated line numbers. When proposing multiple non-adjacent edits in the same file, separate hunks with a brief `...` divider or split them into separate labeled `diff` blocks.
3. **Keep exceptions narrow:** Use standard language-tagged fenced code blocks (e.g., `ts`, `css`, `cs`) only for brand-new files with no prior content to diff, standalone conceptual examples not modifying an existing file, or when the user explicitly asks for a complete copy-pasteable file.
