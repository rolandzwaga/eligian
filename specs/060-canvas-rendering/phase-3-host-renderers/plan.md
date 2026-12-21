# Implementation Plan: canvas rendering, Phase 3: host renderers

**Branch**: `chore/eligius-4.4.0` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/060-canvas-rendering/phase-3-host-renderers/spec.md` (reviewed, clarified 2026-12-20: Q1–Q6), roadmap §2 (knowledge budgets), §3 (D5, D7) and §4 phase 3, the Eligius hand-off `../eligius/specs/008-webgl-support/eligian-handoff.md` (H3, H4(a), H4(b), H4 lint, H5, H10, "Tests worth having" 1–3, 6, 7).

Every claim about existing code below was checked on 2026-12-20 with typegraph (`ts_module_exports`, `ts_type_info`) or with Grep / Read, and is cited as `file:line`. Paths are relative to `packages/<pkg>/src/` unless they start with `packages/`, `examples/`, `node_modules/` or the repo root. Eligius runtime behaviour is cited from the installed bundle (eligius **4.4.1**): `node_modules/eligius/dist/engine-factory-021f1589.mjs` shortened to `ef.mjs`, `dist/locale-manager-7a5b3126.d.mts` to `lm.d.mts`, `dist/lint.mjs` to `lint.mjs`. `../eligius/src` was not imported.

## Summary

Phase 3 adds one grammar rule (`renderer Name` in `extensions`) and threads the declared names through every consumer that already exists for host operations, controllers and functions. Almost everything is an edit of an existing function; the new code is one validator module, one pure library walker and the tests.

1. **Grammar**: `HostRenderer` in `HostDeclaration`; `'renderer'` in `ActionName` and `Identifier`; `pnpm langium:generate` (FR-001, FR-002). Formatter, TextMate (FR-003).
2. **Language**: `hostRenderers` / `findHostRenderer` / `HostModule.renderers` (FR-004); `RendererValidator` (H4(a) in programs, FR-005; library actions a program reaches, FR-027); `ExtensionsValidator` keyed by name with `host-name-clash` (FR-006, FR-007); renderer and projection-target completion (FR-008, FR-029); renderer hover (FR-009); projection-target warning (FR-029).
3. **Lint**: `customRenderers` passed, `E320` into `LINT_RULES_CHECKED_BY_ELIGIAN` (FR-010–FR-012).
4. **Runtimes**: `HostRegistrations.renderers` (smoke, FR-013, FR-015), the bundle entry's `renderers` map (bundle and `eligian dev`, FR-014, FR-016), the preview's registrations and stand-in renderer (FR-017–FR-019).
5. **MCP**: `eligian_project`, the brief adoption and tree (version 2, question H4), the two canvas overlays to `constrained` with a first-paragraph card, the renderer contract, three diagnostic overlays, `E320` out of the knowledge (FR-020–FR-025, FR-028).
6. **Existing program texts** that attach a `CanvasController` gain a `renderer` declaration (FR-026).

Ten plan-stage findings (C-1 to C-5, C-11, C-13 to C-16) need spec amendments A-1 to A-9 **before tasks.md** (gate section); the other findings are plan readings that change no FR / SC text.

## Technical context

**Language/Version**: TypeScript 7 (`tsc` = tsgo), ES2020 lib (no `Array#at`, no `AggregateError`), Node ≥ 20.
**Primary dependencies**: Langium 4.4.2 (`AstUtils`, `CstUtils`, `GrammarUtils`, `UriUtils`, `WorkspaceCache`), Effect v4 (the MCP adoption only), `eligius@4.4.1` (`eligius/lint`, `eligius/runtime`), esbuild (host module, unchanged), jsdom (smoke, bundle tests), Vitest, Biome. No new dependency.
**Storage**: none new. Two committed golden files for the bundle entry, one for the controller cards (Test plan).
**Testing**: Vitest per package; language helpers `createTestContext()` / `createTestContextWithMockFS()`, `getErrors()`, `getWarnings()` (`__tests__/test-helpers.ts`); smoke through `compileFile` + `smokeConfig` (`cli/src/__tests__/smoke-canvas.spec.ts:1-80` model); bundle in its own jsdom window (`cli/src/__tests__/bundler/bundle-runs.spec.ts:70-109` model).
**Target platform**: Windows and Linux (CI is Linux). CLI (Node), VS Code extension host and webview, `eligian dev` page.
**Effect**: no Effect code changes. No compiler Effect code is touched (`hostModuleOf` is plain, and the IR already carries `host`: `compiler/ast-transformer.ts:329-333`). `CodeFacts.renderers` is filled in the plain function `astFacts(program: Program, file: string, root: string): CodeFacts` (`cli/src/mcp/brief/adopt.ts:163`; the `host` spread is at `:227-229`). `readCodeFacts` (`:240`, `(file, root, requestId) => Effect<CodeFacts, ToolError, CompilerLock>`; `ts_module_exports`) stays unchanged: it already calls `astFacts` through `withLoadedDocuments` under `CompilerLock` (`:254-260`). `pnpm effect:check:cli` (MCP group gate) and `pnpm effect:check` (final gates) still run as regression checks (0 / 0 expected).
**Constraints**: no stdout write outside MCP frames; no new import in `eligian mcp`'s static graph beyond workspace source already in it; `packages/language` coverage (lines 79.8 / functions 80 / branches 69.9) must not drop; the AGENTS.md block (6 bytes left) is untouched (no new chunk).

## Constitution check

| Principle | Status |
|---|---|
| I Simplicity first | One grammar rule; one new validator module (`renderer-validator.ts`) and one pure walker (`utils/library-renderers.ts`); everything else edits existing functions (`hostModuleOf`, `checkExtensionsImport`, `parameterTargetItemsAt`, `buildControllerHover`, `lintCompiledConfig`, `registrationsOf`, `generateEntryPoint`, `hostRegistrations` / `stubRegistrations`, `prepareHost`, `controllerCard`, the brief tree). No new DI service, no new MCP tool, no new chunk. |
| II / V / XX / XXV Testing, TDD | Each FR has a failing-first case (Test plan); `specs/TESTING_GUIDE.md` templates; library cases in their own spec file (workspace contamination). Goldens recorded before the change they guard (SC-012, SC-026). |
| III / XVII Effect | No Effect code changes (the adoption edit is in the plain `astFacts`, `adopt.ts:163`); `pnpm effect:check` in the gates as a regression check. |
| IV Clear errors | `unknown-renderer`, `renderer-not-literal`, `host-name-clash` name the value, the declared set, the declaration to add and a did-you-mean. |
| VI / VII Immutability | Walkers return new frozen arrays; validators read the AST only. |
| IX Grammar | One rule, two keyword-tolerant additions, comment updated; `generated/` only through `pnpm langium:generate`. |
| XI Biome | `pnpm check` after each group. Fixture `.ts` / `.js` files are outside Biome's scope (`fixtures/` excluded, AGENTS.md). |
| XII No premature docs | No LANGUAGE_SPEC, README or example change (phase 5, spec non-goals). Knowledge changes are the ones FR-023–FR-025 require. |
| XIV Windows paths | No new path handling except the library path in a message, through `UriUtils.relative` (forward slashes). Goldens read with `\r\n` → `\n`. |
| XV Eligius research | `../eligius/src` not read for code; behaviour from `dist`. |
| XXII Sed safety | Edits by string match only. |

No violations; no complexity tracking.

## Corrections and plan-level readings (found while planning)

- **C-1 SC-013's projected point is off the canvas under jsdom.** jsdom has no layout, so `canvas.clientWidth` / `clientHeight` are 0 and `CanvasController` measures `cssWidth = canvas.clientWidth` (`ef.mjs:9505-9506`). Its projection target then marks every point outside `[0, cssWidth] × [0, cssHeight]` not visible: `if (!(out.x >= 0 && out.x <= size.cssWidth) || !(out.y >= 0 && out.y <= size.cssHeight)) out.visible = false;` (`ef.mjs:9289`). `PinnedLabelController._place` then hides the label and writes no transform (`if (!point.visible) { this._setVisible(element, false); return; }`, `ef.mjs:11015-11018`). SC-013's renderer writes `out.x = 10; out.y = 20`, so `#pin` would stay `visibility: hidden` and the assertions (`translate(`, `visible === true`) fail. With `out.x = 0; out.y = 0` the point lies on the 0 × 0 box, stays visible, and the first placement writes `translate(0px, 0px) translate(-50%, -50%)` (`_x` starts at `NaN`, `ef.mjs:10862`, so the first write always happens, `:11021-11025`). Also: `render` is never called under jsdom, because `_handleFrame` returns early for `size.cssWidth === 0` (`ef.mjs:9235`); no SC asserts `render` calls, and the fixtures must not depend on them. **Amendment A-1.**
- **C-2 `hostControllers` / `hostFunctions` are not exported from the package root.** FR-004 says `hostRenderers` is "exported from the package root like the others (`compiler/index.ts:171-172` exports `HostModule` and `hostModuleOf`)". The root exports `controllerMetadata`, `HostModule`, `hostModuleOf`, `hostOperations`, `isKnownController` (`compiler/index.ts:169-175`); `hostControllers` and `hostFunctions` are exported from `@eligian/language/mcp` (`language/src/mcp.ts:16`; `ts_module_exports`), and that is where `mcp/tools/project.ts:37-46` imports them from. **Amendment A-2**: `hostRenderers` joins `mcp.ts:16`; `HostModule.renderers` reaches the root through the type.
- **C-3 SC-010's lint control needs a `getControllerInstance`.** `lintCanvasRenderer` runs only when the list's `controller` variable is `"CanvasController"`, and that variable is set from a preceding `getControllerInstance`'s `systemName` (`lint.mjs:4587-4591`); a lone `addControllerToElement` with `systemName: 'CanvasController'` in its data never reaches `E320`. The compiler emits the pair (`compiler/__tests__/frame-parameters-positional.spec.ts:101-107`: `getControllerInstance { systemName }` then `addControllerToElement { renderer, … }`). **Amendment A-4** states the configuration's two operations.
- **C-4 FR-029's warning and an open target set.** Phase 1's `checkParameterTarget` gives no warning when the set is open (a non-literal `CanvasController` / `LottieController` `target`, or any host controller call, which may register targets itself: `frame-parameter-validator.ts:244`, `utils/parameter-targets.ts:71-84`). FR-029 says "a string-literal `target` that no `CanvasController` of the program declares gets the … warning" with no open-set exception. A `CanvasController` whose `target` is a variable may well declare the name, and a host controller can register an `IProjectionTarget` with the parameter registry (`lm.d.mts:2736-2749`); warning there contradicts the warning's own rationale ("A host may register the target itself"). Also, the existing message says "not declared by a CanvasController or LottieController", wrong for FR-029, where Lottie targets do not count. **Amendment A-3**: the projection set is open on a non-literal `CanvasController` `target` or a host controller call, and the message names `CanvasController` only.
- **C-5 Brief count tests outside `brief-tree.spec.ts`.** FR-022 / SC-019 name the counts of `brief-tree.spec.ts`. Adding H4 also changes: `brief-engine.spec.ts:243-254` ("counts of the empty brief": `waiting: 49` → `50`, `counted` 63 → 64; H4 waits on H1), `brief-values.spec.ts:24-…` (`CANONICAL`, "one valid canonical value per FR-006 id (all 63)", gains `['H4', '<text>']`), and `mcp-knowledge.spec.ts:420-429` ("brief-questions lists every template question", `toHaveLength(63)` → `64`; the next line already compares with `TREE.length`). **Amendment A-5** lists them in FR-022 / SC-019.
- **C-6 SC-027's "phase 1 assertions … updated" finds none.** The phase 1 assertions about `PinnedLabelController`'s `target` are `label-id-completion.spec.ts:143-149` (no `parameter target` item at `addController("PinnedLabelController", "|")`) and `utils/__tests__/parameter-targets.spec.ts:79-…` ("PinnedLabelController never declares"). The first program has no `CanvasController` (`programWith`, `:88-101`), so FR-029 offers nothing there and the assertion stays true; the second is about declaring, which FR-029 does not change. No phase 1 `expect(` changes; recorded so compliance does not look for one.
- **C-7 SC-012's lines are indented.** `generateEntryPoint` pushes every importer line with two extra spaces (`lines.push(\`  ${line}\`)`, `bundler/runtime-bundler.ts:232`), so the entry contains `    renderers: {` and `      "Globe": host.renderers?.["Globe"],`. The test checks `split('\n').map(l => l.trim())` contains the SC's three strings. No amendment (SC says "the lines", which the trimmed lines are).
- **C-8 Registration group of FR-027.** `LibraryImport` checks live in the imports group (`eligian-validator.ts:131-137`, `v.imports`), and the registry rule is one group per node type (`:95-101`). The library check is registered there, as `v.imports.checkLibraryRenderers` forwarding to `RendererValidator` (module 5), not in the operation-call group.
- **C-9 Preview test harnesses.** `media/__tests__/preview-messages.spec.ts:79` mocks `class EligiusResourceImporter {}` (records nothing), and `src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts`'s `vscode` mock has no `workspace.isTrusted` and its `FileWatcher` mock (`:169-172`) has no `unwatch` (called by `prepareHost` on a second compile with a host, `PreviewPanel.ts:724-727`). SC-016 (a) / (b) need: the importer mock pushes its constructor argument to `h.registrations`; the `vscode` mock gains `get isTrusted() { return h.trusted ?? true }`; the `FileWatcher` mock gains `unwatch(): void {}`; `showWarningMessage` records its text. Harness edits, not assertion edits.
- **C-10 `mcp-render.spec.ts` "is the 15 curated rules".** FR-011 removes `'E320'` from the list (`mcp-render.spec.ts:139-157`); the test title becomes "is the 14 curated rules". A consequence of FR-011, no amendment.
- **C-11 `unknown-parameter-target`'s overlay.** `curriculum/diagnostics/unknown-parameter-target.md` (87 body words) describes `setParameter` / `animateParameter` only: its Cause reads "the first argument of `setParameter` / `animateParameter` names no target that a `CanvasController` or `LottieController` in the program … declares". FR-029 makes the code also fire at `PinnedLabelController`'s `target`, where Lottie targets do not count, so the overlay would contradict the validator. One sentence is added (≤ 120 words, the T041 bound of `mcp-knowledge.spec.ts:853-855`). No FR covered the edit, so compliance had nothing to check it against. **Amendment A-9.**
- **C-12 Golden reproducibility.** SC-012 and SC-026 compare against goldens recorded before the change. The recording script and the test must use the **same** inputs, so the inputs live in importable helpers (`bundler/config-fixtures.ts` for the entry; the card inputs are `CONTROLLERS` plus a fixed synthetic overlay per status, as `mcp-render.spec.ts:87-104` already does). The recording scripts run once from the scratchpad with `pnpm -C packages/cli exec tsx`; they are not committed.
- **C-13 SC-013's renderer has no `setParameter`, so its `animateParameter` fails.** `CanvasController._createProjectionTarget` registers `parameterNames: hasSetParameter ? renderer.parameterNames : []`, where `hasSetParameter = typeof renderer.setParameter === "function"` (`ef.mjs:9263`, `:9275`). Its doc says "a renderer without `setParameter` has no parameters, so every write fails" (`ef.mjs:8863-8864`). On every write `ParameterRegistry._write` calls `getParameterProblem`. For an empty list that returns "Parameter target 'dots' has no parameters." (`ef.mjs:16504-16507`), and `_write` then logs `console.error('ParameterRegistry: … The animated parameter was removed.')` (`ef.mjs:16441-16444`). Smoke turns every `console.error` into a `smoke-console-error` error (`smoke/smoke-runner.ts:482-488`). SC-013's `at 0s..2s [ animateParameter("dots", "spin", 0, 1) ]` would therefore fail all three runs (in-process, `determinism: true`, real-entry `cli.js smoke` exit 0), even with FR-015 built correctly. The fixture renderer declares `parameterNames = ['spin']` (a class field is fine; Eligius' shape check is about the methods) and a prototype method `setParameter(name, value) {}`. The "no target registered yet" `console.warn` (`ef.mjs:16433-16437`, which smoke would report as `smoke-console-warn`, `smoke-runner.ts:490-504`) does not fire. The init actions are awaited before the timeline starts (`await action.start()`, `ef.mjs:13727-13733`). `addControllerToElement` merges the value its `attach` promise resolves with into the operation data, so it waits for that promise (its description, `ef.mjs:5600-5603`). `CanvasController.attach` registers the target after `await renderer.setup(…)` (`ef.mjs:9122`, `:9144`). SC-013's `problems: []` measures this too. A-1's `(0, 0)` point stays. **Amendment A-6.**
- **C-14 More brief tests pin tree version 1.** Besides C-5's counts, `TREE_VERSION = 2` breaks:
  - (a) `brief-engine.spec.ts`'s `tree versions (FR-018)` block (`:1850-1902`). `COMPLETE` is `withBasis(brief(...COMPLETE_ANSWERS))` (`:158`), and `brief()` writes `treeVersion: TREE_VERSION` (`:83-85`). So `expect(COMPLETE.treeVersion).toBe(1)` (`:1852`, `:1888`), `expect(confirmed.treeVersion).toBe(1)` (`:1880`) and `recordedTreeVersion(TREE_V2, confirmed, SIGNED, 2)).toBe(1)` (`:1895`) fail.
  - (b) `__fixtures__/mcp/brief/tree-v2.ts` defines "version 2" as `TREE` plus `P6` with `since: 2` (`:7-24`). After this phase the real `TREE` already is version 2 and has H4 with `since: 2`, so `TREE_V2` no longer models a newer tree.
  - (c) `mcp-brief-adopt.spec.ts:536` expects `/^- tree: 1\n- scope: adopt$/m`, while the brief tool writes the version `recordedTreeVersion(TREE, whole, mainFacts, TREE_VERSION)` returns (`mcp/tools/brief.ts:1937-1940`), which is the current version for a new, unconfirmed adopted brief (`brief-file.ts:973` writes `- tree: ${brief.treeVersion}`).

  Not affected:
  - `brief-file.spec.ts`, `brief-gate.spec.ts` and `brief-signature.spec.ts` build their briefs with an explicit `treeVersion: 1` (e.g. `brief-file.spec.ts:287`, `brief-gate.spec.ts:414`, `brief-signature.spec.ts:504`), and the `__fixtures__/mcp/brief/*.md` inputs keep `- tree: 1`.
  - `brief-tool-tree-version.spec.ts` mocks the tree module with a hard-coded `TREE_VERSION: 2` and its own `P6` (`:13-35`). It stays valid: a `- tree: 1` file is still older than the mocked tree, P6 is open for it, and H4 is not applicable without a `canvas` row.

  **Amendment A-5** (extended).
- **C-15 The host-module addition does not ask H4.** `scopedTree` clones the questions of `SCOPE_IDS[scope.addition]` (`mcp/brief/scoped.ts:274-283`). `SCOPE_IDS['host-module']` is `['H1', 'H2', 'H3']` (`:69`; doc `:10`: "a host module: H1 (not `none`), H2, H3"), and `brief-scoped.spec.ts:471` asserts exactly that list. With H4 added only to `TREE`, the `add-to-presentation` addition "a host module", the flow by which an author adds a renderer to an approved presentation, gets H1 `canvas` and no follow-up. Roadmap item 6 asks that branch H "asks about renderers". H4's `needs` / `reads` (`H1`) lie inside the scope, so the clone keeps them. **Amendment A-7.**
- **C-16 SC-014's window has no container.** SC-014 builds its JSDOM "following the file's `servedActions` pattern". That helper uses `new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', …)` (`dev-server.spec.ts:309`), a page with no container and no layout. The engine throws `Container selector not found: ${containerSelector}` when the container is missing (`ef.mjs:13701-13703`), so `EligiusBundled.ready` rejects whether or not FR-014 / FR-016 work. The container and layout come from the bundle's `index.html` (`generateContainerElement`, `bundler/html-generator.ts:104`, placed in the body at `:118`). The dev server serves that page at `/` (`dev/dev-server.ts:343-357`) with its client script added (`withClient`, `:356`). `bundle-runs.spec.ts:83-88` loads that HTML with the `<script>` tags removed for this reason. **Amendment A-8.**
- **C-17 SC-002's named-import case needs a real directory.** `import renderer from "./a.html"` is read from disk relative to the source file, so it cannot compile from a bare source. Phase 2's equivalent case writes `a.html` and `styles.css` to a temp dir and compiles with `{ sourceUri }` (`keyword-identifiers.spec.ts:155-177`, comment "The HTML import is read from disk relative to the source file"). The test splits that case out of the `it.each` and follows that pattern. SC-002's text ("validates with 0 errors and compiles") already fits, so this is a plan reading.

## Spec amendments required before tasks.md (gate)

The build stage's compliance check reads FR / SC text verbatim, so the plan stage amends spec.md first, each recorded in spec.md's "Review notes" with its C-number.

- **A-1 (SC-013; C-1).** In SC-013's first bullet, "`project(anchor, out)` that writes a fixed visible point (`out.x = 10; out.y = 20; out.visible = true`, returns `true`)" becomes "`project(anchor, out)` that writes the point `(0, 0)` (`out.x = 0; out.y = 0; out.visible = true`, returns `true`): under jsdom the canvas measures 0 × 0 CSS pixels (`canvas.clientWidth`, `ef.mjs:9505-9506`), and the controller's projection target reports a point outside that box not visible (`ef.mjs:9289`), so `(0, 0)` is the one point that stays visible; `render` is never called under jsdom (`ef.mjs:9235`), so nothing asserts on it". The expected style stays `translate(` (it is `translate(0px, 0px) translate(-50%, -50%)`).
- **A-2 (FR-004; C-2).** "`hostRenderers` and `HostModule.renderers` are exported from the package root like the others (`compiler/index.ts:171-172` exports `HostModule` and `hostModuleOf`)" becomes "`hostRenderers` is exported from `@eligian/language/mcp` beside `hostControllers` and `hostFunctions` (`language/src/mcp.ts:16`), and `HostModule.renderers` reaches every consumer through the `HostModule` type the root already exports (`compiler/index.ts:171`)". The "New components" row "Renderer lookups" reads "(`hostRenderers` exported from `@eligian/language/mcp`)".
- **A-3 (FR-029, SC-027; C-4).** FR-029's warning bullet gains: "No warning when the program's projection-target set is open: a `CanvasController` whose `target` is not a string literal, or a call that attaches a host controller (a host controller may register a projection target itself), the open rule of phase 1's `declaredParameterTargets` (`utils/parameter-targets.ts:71-84`) restricted to `CanvasController`. The message names `CanvasController` only: \"Projection target '<t>' is not declared by a CanvasController in this program (declared: …).\" followed by the did-you-mean and the host sentence." SC-027 gains: "with `addController("CanvasController", "Globe", t)` for a constant `t`, or a host controller attached in the program, `"scen"` gives 0 warnings".
- **A-4 (SC-010; C-3).** "a configuration (built in the test, not compiled) with `addControllerToElement` `{ systemName: 'CanvasController', renderer: 'Glob' }`" becomes "a configuration (built in the test, not compiled) whose list holds `getControllerInstance` `{ systemName: 'CanvasController' }` followed by `addControllerToElement` `{ renderer: 'Glob' }` (the pair the compiler emits; the lint takes the controller name from the `getControllerInstance`, `lint.mjs:4587-4591`)".
- **A-5 (FR-022, SC-019; C-5).** FR-022's last bullet becomes "the tree has 64 questions (H has 4); the counts and the `since` test of `brief-tree.spec.ts` (`:147-148`, `:175`, `:235-239`, `:328`), the empty-brief counts of `brief-engine.spec.ts` (`:243-254`: `waiting` 50, 64 counted instances), the canonical values of `brief-values.spec.ts` (`CANONICAL`, one H4 value) and the `brief-questions` line count of `mcp-knowledge.spec.ts` (`:429`, 64) are updated". SC-019 gains the same three files. Extended by C-14, FR-022 also gains "the tree-version tests stop assuming that the current version is 1". Concretely:
  - `__fixtures__/mcp/brief/tree-v2.ts`'s `P6` gets `since: TREE_VERSION + 1`, so `TREE_V2` stays the tree after the current one;
  - the `tree versions (FR-018)` block of `brief-engine.spec.ts` (`:1850-1902`) builds its version-1 briefs with an explicit `treeVersion: 1` (a local `{ treeVersion: 1, answers }` helper and `withBasis(…)` of `COMPLETE_ANSWERS`, replacing `COMPLETE` and the two `brief(...COMPLETE.answers, a('P6', …))` calls at `:1877`, `:1898`), and passes `TREE_VERSION + 1` as the current version to `recordedTreeVersion` (`:1889-1900`); the "records the current version" expectations (`:1889`, `:1890`, `:1897`, `:1900`) become `TREE_VERSION + 1`, and the "keeps version 1" expectations (`:1852`, `:1880`, `:1888`, `:1895`) stay `1`;
  - `mcp-brief-adopt.spec.ts:536` expects `` new RegExp(`^- tree: ${TREE_VERSION}\\n- scope: adopt$`, 'm') `` (`TREE_VERSION` is already imported there: the file uses it at `:279`).

  SC-019 lists these as expected assertion edits; `brief-tool-tree-version.spec.ts` needs none (C-14).
- **A-6 (SC-013; C-13).** In SC-013's first bullet, after the `project` clause, add: "the renderer also declares `parameterNames = ['spin']` and a prototype method `setParameter(name, value) {}`: a renderer without `setParameter` registers a target with no parameters (`ef.mjs:9275`), and every `animateParameter` write to it is logged with `console.error` (`ef.mjs:16441-16444`, `:16504-16507`), which smoke reports as `smoke-console-error`". A-1's `(0, 0)` point is kept.
- **A-7 (FR-022, SC-019; C-15).** FR-022 gains a bullet: "the host-module addition's scoped tree asks H4 too: `SCOPE_IDS['host-module']` (`mcp/brief/scoped.ts:69`) becomes `['H1', 'H2', 'H3', 'H4']`, and its doc comment (`:10`) reads 'a host module: H1 (not `none`), H2, H3, H4'". SC-019 gains: "in `brief-scoped.spec.ts` the `host-module` scoped tree's ids are `['H1', 'H2', 'H3', 'H4']` (the expectation at `:471` updated). With H1 answered `[{ need: 'canvas', detail: 'Globe' }]`, H4 is `open`. With H1 answered `[{ need: 'analytics', detail: 'Plausible' }]`, H4 is `not-applicable`."
- **A-8 (SC-014; C-16).** SC-014's window clause "Following the file's `servedActions` pattern (`dev-server.spec.ts:308-327`: a `JSDOM` with …)" becomes "a `JSDOM` built from the served page, `(await get(project.server!.url)).body` with its `<script>` tags removed (as `bundle-runs.spec.ts:83-88` does: the page carries the container and layout, `bundler/html-generator.ts:104`, `:118`, and an empty page makes the engine throw `Container selector not found`, `ef.mjs:13701-13703`; removing the scripts also drops the dev client that `withClient` adds, `dev/dev-server.ts:356`), with `servedActions`' options (`runScripts: 'outside-only'`, `pretendToBeVisual: true`, `url`), `stubMissingBrowserApis`, then `dom.window.eval` of the served `bundle.js`". The rest of SC-014 (`installCanvasContexts`, virtual console, `DOMContentLoaded`, `ready`, the three assertions) is unchanged.
- **A-9 (FR-029, SC-027; C-11).** FR-029 gains a bullet: "**Knowledge:** `cli/src/mcp/knowledge/curriculum/diagnostics/unknown-parameter-target.md` says that the code is also given at `PinnedLabelController`'s `target` when no `CanvasController` of the program declares it (the body stays ≤ 120 words)". SC-027 gains: "`grep -c PinnedLabelController packages/cli/src/mcp/knowledge/curriculum/diagnostics/unknown-parameter-target.md` ≥ 1, and the overlay's body (after the front matter) is ≤ 120 words".

## Project structure

### Documentation (this phase)

```text
specs/060-canvas-rendering/phase-3-host-renderers/
├── spec.md          # amended by A-1 to A-9 before tasks.md
├── plan.md          # this file
├── tasks.md         # next stage
└── compliance.md    # build stage (SC-016 (c) may stay `pending user`)
```

### Source code (touched or new)

```text
packages/language/
├── src/eligian.langium                                        # edit: HostRenderer, HostDeclaration, ActionName, Identifier, comments
├── src/generated/{ast,grammar}.ts                              # regenerated, never hand-edited
├── syntaxes/eligian.tmLanguage.json                            # edit: renderer in the declaration pattern (:127)
├── src/lsp/format-rules.ts                                     # edit: 'renderer' in SPACED_KEYWORDS (:45)
├── src/compiler/operations/host-operations.ts                  # edit: hostRenderers, findHostRenderer, HostModule.renderers
├── src/mcp.ts                                                  # edit: export hostRenderers (A-2)
├── src/compiler/eligius-lint.ts                                # edit: customRenderers, ['W111', 'E320']
├── src/utils/parameter-targets.ts                              # edit: declaring-controller parameter (FR-029)
├── src/utils/library-renderers.ts                              # NEW: libraryRendererUses (FR-027)
├── src/eligian-scope-provider.ts                               # edit: getDeclaredProjectionTargets, getLibraryRendererUses (+ caches)
├── src/validators/operation-call/renderer-validator.ts         # NEW: RendererValidator (FR-005, FR-027)
├── src/validators/operation-call/frame-parameter-validator.ts  # edit: checkProjectionTarget (FR-029)
├── src/validators/operation-call-validator.ts                  # edit: forwarders
├── src/validators/import-validator.ts                          # edit: checkLibraryRenderers forwarder (C-8)
├── src/validators/extensions-validator.ts                      # edit: name-keyed seen, host-name-clash, renderer kind, param guard
├── src/validators/codes.ts                                     # edit: three codes
├── src/eligian-validator.ts                                    # edit: register three checks
├── src/completion/argument-value-completion.ts                 # edit: rendererItemsAt, projection targets, detail parameter
├── src/eligian-completion-provider.ts                          # edit: merge renderer items (:150-159)
├── src/hover/hover-builders.ts                                 # edit: CanvasController argument-1 branch
└── src/**/__tests__/                                           # new + edited specs (Test plan)

packages/cli/
├── src/dev/host-module.ts                                      # edit: HostRegistrations.renderers, registrationsOf
├── src/bundler/runtime-bundler.ts                              # edit: guarded renderers map
├── src/mcp/tools/project.ts                                    # edit: host.renderers
├── src/mcp/brief/adopt.ts                                      # edit: CodeFacts.renderers (in astFacts), H1 rows
├── src/mcp/brief/tree.ts                                       # edit: TREE_VERSION 2, H1 canvas, H4, optional since
├── src/mcp/brief/scoped.ts                                     # edit: SCOPE_IDS['host-module'] gains H4 (A-7)
├── src/mcp/knowledge/render.ts                                 # edit: controllerCard first-paragraph rule
├── src/mcp/knowledge/lint-rules.ts                             # edit: E320 out
├── src/mcp/knowledge/curriculum/controllers/{CanvasController,PinnedLabelController}.md   # rewrite
├── src/mcp/knowledge/curriculum/host-modules-contract.md       # edit: Renderers section
├── src/mcp/knowledge/curriculum/diagnostics/{unknown-renderer,renderer-not-literal,host-name-clash}.md  # NEW
├── src/mcp/knowledge/curriculum/diagnostics/unknown-parameter-target.md  # edit: one sentence (A-9)
├── src/mcp/knowledge/curriculum/diagnostics/eligius-E320.md    # DELETE
└── src/__tests__/                                              # new + edited specs, fixtures (Test plan)

packages/extension/
├── media/host-registrations.ts                                 # edit: renderers, stand-in renderer
└── src/extension/preview/PreviewPanel.ts                       # edit: payload renderers, notice text
```

`media/preview.ts` needs no edit (FR-019: `hostRegistrations(host)` → `new EligiusResourceImporter(registrations)`, `media/preview.ts:136-137`). `packages/extension/syntaxes/` is a build copy (spec FR-003) and is not edited.

## Module design

### 1. Grammar: `language/src/eligian.langium` (FR-001, FR-002)

Verified today: `HostDeclaration: HostOperation | HostController | HostFunction;` (`:178-179`), `HostFunction: 'function' name=ActionName;` (`:187-188`), the `ExtensionsImport` doc comment (`:158-174`), `ActionName returns string: ID | 'play' | … | 'function' | 'init';` (`:503-505`), `Identifier returns string: ID | 'array' | … | 'function' | 'init';` (`:1011-1020`), `FeatureName returns string: Identifier | 'action' | …` (`:1028-1032`).

```langium
HostDeclaration:
    HostOperation | HostController | HostFunction | HostRenderer;

/** A host renderer (spec 060 phase 3, H3): a class exported under `renderers`; no DSL parameters (its configuration is rendererOptions). */
HostRenderer:
    'renderer' name=ActionName;
```

`| 'renderer'` is appended to `ActionName` and to `Identifier` (so `FeatureName` too); the comment above `Identifier` lists `renderer` among the contextual keywords; the `ExtensionsImport` comment shows `renderer Globe` and names the `renderers` export. No LL conflict: inside `extensions { }` every alternative starts with its own keyword; elsewhere `renderer` is read through `ActionName` / `Identifier`. Langium gives keyword tokens a longer-alt to `ID`, so `rendererOptions` stays one `ID` (the same as `initialize` for `init` in phase 2).

Generated (`pnpm langium:generate`): `interface HostRenderer { $type: 'HostRenderer'; $container: ExtensionsImport; name: string }`, `isHostRenderer`, `HostDeclaration` widened. `RESERVED_KEYWORDS` (both sets) and `NAME_RULES` are unchanged (spec FR-002, D-2).

### 2. Formatter and TextMate (FR-003)

- `lsp/format-rules.ts:45`: `'renderer'` added to `SPACED_KEYWORDS` (next to `'operation'`, `'controller'`, `'function'`); the loop at `:282-283` applies it.
- `packages/language/syntaxes/eligian.tmLanguage.json:127`: `(?:operation|controller|function|init|renderer)`; the `(?!\\s*\\()` guard keeps `renderer()` unscoped.
- Keyword completion: no code (spec FR-003; `filterKeyword`, `eligian-completion-provider.ts:99-105`, keeps the `HostRenderer` keyword because `HostRenderer` is not in `NAME_RULES`; inside a name position the `ActionName` alternative is dropped).

### 3. Host lookups: `language/src/compiler/operations/host-operations.ts` (FR-004)

Existing (verified, `ts_module_exports`): `extensionsImportOf(context: AstNode | undefined): ExtensionsImport | undefined` (`:31`), `hostControllers(context): HostController[]` (`:44`), `hostFunctions(context): HostFunction[]` (`:48`), `findHostController(name: string, context: AstNode | undefined): HostController | undefined` (`:99`), `interface HostModule { readonly path; readonly operations; readonly controllers; readonly functions }` (`:107-113`), `hostModuleOf(program: Program): HostModule | undefined` (`:115-126`).

```ts
export function hostRenderers(context: AstNode | undefined): HostRenderer[];
//   (extensionsImportOf(context)?.declarations ?? []).filter(isHostRenderer)

/** The host renderer called `name` in the program of `context`. */
export function findHostRenderer(name: string, context: AstNode | undefined): HostRenderer | undefined;

export interface HostModule {
  readonly path: string;
  readonly operations: readonly string[];
  readonly controllers: readonly string[];
  readonly functions: readonly string[];
  readonly renderers: readonly string[];   // NEW
}
// hostModuleOf: renderers: names(isHostRenderer)
```

The file's doc comment (`:1-8`) names renderers. `language/src/mcp.ts:16` becomes `export { hostControllers, hostFunctions, hostRenderers } from './compiler/operations/host-operations.js';` (A-2). `hostSignature`'s `WeakMap` (`:70`) is not touched (renderers have no signature). The IR's `host` (`ast-transformer.ts:329-333`) and `compile-file.ts:336-339` (`{ ...declared, path }`) carry `renderers` with no edit. Every object literal typed `HostModule` in tests gains `renderers: []` (the spec's four sites; `pnpm typecheck:tests` finds any other).

### 4. Projection targets: `language/src/utils/parameter-targets.ts` + scope provider (FR-029, A-3)

Existing: `declaredParameterTargets(root: ActionScopeRoot, resolveLibrary: LibraryResolver): DeclaredTargets` (`:43-97`), `DECLARING = new Set(TARGET_DECLARING_CONTROLLERS)` (`:36`), `interface DeclaredTargets { readonly names; readonly open }` (`:29-34`); `EligianScopeProvider.getDeclaredParameterTargets(node: AstNode): DeclaredTargets` (`eligian-scope-provider.ts:172-184`) memoised in a `WorkspaceCache<string, DeclaredTargets>` (`:80`, `:86`).

`DeclaredTargets` keeps its shape (its tests compare with `toEqual({ names, open })`, `utils/__tests__/parameter-targets.spec.ts:75`, `:84`, `:103`, `:117`, `:145`). The walk takes the declaring set as a third parameter:

```ts
export function declaredParameterTargets(
  root: ActionScopeRoot,
  resolveLibrary: LibraryResolver,
  declaring: ReadonlySet<string> = DECLARING     // NEW, default = today's behaviour
): DeclaredTargets;

/** The controllers whose target a PinnedLabelController may name (FR-029). */
export const PROJECTION_DECLARING: ReadonlySet<string> = new Set(['CanvasController']);
```

The body replaces `DECLARING.has(controller.value)` (`:71`) by `declaring.has(…)`; the host-controller and non-literal rules (`:76-84`) stay, which is A-3's open set. Scope provider:

```ts
private readonly projectionTargetsCache: WorkspaceCache<string, DeclaredTargets>;
/** The CanvasController targets of the Program or Library containing `node` (FR-029). */
public getDeclaredProjectionTargets(node: AstNode): DeclaredTargets;
//   same body as getDeclaredParameterTargets with declaredParameterTargets(root, this.resolveLibrary, PROJECTION_DECLARING)
```

### 5. H4(a): `language/src/validators/operation-call/renderer-validator.ts` (NEW; FR-005, FR-027)

Reused, verified: `BaseValidator` with `protected getProgram(node: AstNode): Program | undefined` (`validators/base-validator.ts:26`); `findSimilar(query: string, candidates: Iterable<string>, maxSuggestions?: number, maxDistance?: number): string[]` (`compiler/utils/string-similarity.ts:28`; `ts_type_info`); `getOperationCallName` (`utils/operation-call-utils.ts`); `diagnosticCode<const C extends DiagnosticCode>(code: C): C` (`validators/codes.ts`); `extensionsImportOf`, `hostRenderers` (module 3). The accept shape of `checkParameterTarget` (`{ node: operation, property: 'args', index, data: { code } }`, `frame-parameter-validator.ts:252-261`).

```ts
/** `addController("CanvasController", <renderer>, …)`: the renderer literal at call argument 1, or undefined. */
export function canvasRendererArgument(call: OperationCall): Expression | undefined;
//   getOperationCallName(call) === 'addController' && isStringLiteral(call.args[0])
//   && call.args[0].value === 'CanvasController' ? call.args[1] : undefined

export class RendererValidator extends BaseValidator {
  /** FR-005: string literal (renderer-not-literal), declared in a program (unknown-renderer). */
  checkCanvasRenderer(operation: OperationCall, accept: ValidationAcceptor): void;
  /** FR-027: the CanvasController literals of the library actions a program reaches. */
  checkLibraryRenderers(node: LibraryImport, accept: ValidationAcceptor): void;
}
```

`checkCanvasRenderer`: `const arg = canvasRendererArgument(operation); if (!arg) return;` (no argument: left to `checkControllerCall`, `operation-call-validator.ts:80-82`). Not a `StringLiteral` → `renderer-not-literal` at `args[1]` (programs and libraries). A literal in a library (`!this.getProgram(operation)`) → return. Else `const declared = hostRenderers(operation).map(r => r.name)`; `declared.includes(arg.value) && arg.value !== ''` → return; otherwise `unknown-renderer` at `args[1]` with `unknownRendererMessage(arg.value, declared, extensionsImportOf(operation)?.path)`:

```ts
// shared by both checks
function unknownRendererMessage(name: string, declared: readonly string[], modulePath: string | undefined, where?: string): string;
// "Unknown renderer 'Glob'<where>: the extensions import declares 'Globe'. Did you mean: Globe?"
// "Unknown renderer 'Globe'<where>: no renderer is declared; declare it in the extensions import (extensions "./host.ts" { renderer Globe })."
// "" → "The renderer name is empty: …" + the same declared / declaration text
```

`modulePath` defaults to `./host.ts` in the declaration hint. LottieController (and every other controller) never reaches the check (it keys on argument 0). Placement does not matter (init, `at`, `on enter`, action body all checked).

`checkLibraryRenderers(node)`: only for a `LibraryImport` whose container is a `Program` (a library's own imports are checked from its programs); `const scope = this.services.references.ScopeProvider as EligianScopeProvider; const uses = scope.getLibraryRendererUses(program).filter(u => u.libraryImport === node);` then per use whose name is not declared (or is `""`), one `unknown-renderer` on `use.entry` (the `ActionImport` node), deduplicated by `entry` + name, message `unknownRendererMessage(name, declared, path, \` in action '${use.action.name}' (${use.libraryPath})\`)`. Non-literal library renderers are not collected (module 6), so they are never repeated here.

No code action is registered (Q6, SC-004). Registration (C-8): `OperationCallValidator` gains `private readonly renderers = new RendererValidator(services)` and `checkCanvasRenderer(op, accept) { this.renderers.checkCanvasRenderer(op, accept); }` (pattern `operation-call-validator.ts:24-46`, `:120-123`), registered in `operationCallChecks.OperationCall` after `checkCanvasControllerPlacement` (`eligian-validator.ts:168-184`). `ImportValidator` gains the same collaborator and `checkLibraryRenderers`, registered in `importChecks.LibraryImport` (`eligian-validator.ts:131-137`). Stateless; two instances are harmless.

### 6. Library walker: `language/src/utils/library-renderers.ts` (NEW; FR-027)

Reused, verified (`utils/action-scope.ts`): `type LibraryResolver = (fromUri: URI, importPath: string) => Library | undefined` (`:43`), `getActionScopeRoot(node: AstNode): ActionScopeRoot | undefined` (`:59`), `getLibraryImportsOf(root: ActionScopeRoot): LibraryImport[]` (`:67`), `getCallableActions(root: ActionScopeRoot, resolveLibrary: LibraryResolver): CallableAction[]` (`:133`), `findCallableAction(name: string, callables: readonly CallableAction[]): CallableAction | undefined` (`:147`). `UriUtils.relative(from: URI | string, to: URI | string): string` (langium `lib/utils/uri-utils.d.ts:15`) and `UriUtils.dirname` (vscode-uri `Utils`, re-exported).

```ts
export interface LibraryRendererUse {
  /** The program's import statement and the entry the action is reached through. */
  readonly libraryImport: LibraryImport;
  readonly entry: ActionImport;
  /** The library action that attaches the CanvasController. */
  readonly action: ActionDefinition;
  /** That action's library, relative to the program, forward slashes ("./inner.eligian"). */
  readonly libraryPath: string;
  /** The literal renderer name. */
  readonly renderer: string;
}

/**
 * The CanvasController renderer literals of every library action `program` reaches:
 * the actions its library imports name, and every action those call, resolved as a
 * call inside a library resolves (getCallableActions of the action's own root), through
 * any depth. Pure: reads the ASTs only. Cycles terminate (visited actions); an unresolved
 * library or action contributes nothing.
 */
export function libraryRendererUses(
  program: Program,
  resolveLibrary: LibraryResolver
): readonly LibraryRendererUse[];
```

Algorithm: for each `libraryImport` of `getLibraryImportsOf(program)` with a `path`, `library = resolveLibrary(programUri, path)`; for each `entry` of `libraryImport.actions`, the public action named `entry.action.$refText` (the lookup rule of `resolveActionImport`, `action-scope.ts:85-101`: by name, not `private`); then a work list of actions with a per-entry `visited: Set<ActionDefinition>`. For each action, `callables = getCallableActions(getActionScopeRoot(action)!, resolveLibrary)`; for each `OperationCall` in `AstUtils.streamAllContents(action)`: `canvasRendererArgument(call)` (module 5) that is a `StringLiteral` → a use; otherwise `findCallableAction(getOperationCallName(call), callables)` → push its action. `libraryPath = './' + UriUtils.relative(UriUtils.dirname(programUri), AstUtils.getDocument(action).uri)` unless it already starts with `.`. Result frozen.

Scope provider (beside `getDeclaredParameterTargets`, `eligian-scope-provider.ts:168-184`):

```ts
private readonly libraryRenderersCache: WorkspaceCache<string, readonly LibraryRendererUse[]>;
public getLibraryRendererUses(program: Program): readonly LibraryRendererUse[];
//   keyed by the program URI; libraryRendererUses(program, this.resolveLibrary)
```

`WorkspaceCache` (the reason is the one recorded at `:65-80`: any document change clears it, so a library edit revalidates its importers with fresh results; `eligian-document-builder.ts:113`, `:149` relink them).

### 7. H4(b) / H10: `language/src/validators/extensions-validator.ts` (FR-006, FR-007)

Today (`:56-108`): `seen` keyed `${kind}:${name}` (`:64`), kind ternary with `'function'` as the fallback (`:59-63`), `host_operation_builtin` (`:73-83`), `host_controller_builtin` (`:84-93`), parameters under `if (!isHostFunction(declaration))` (`:95-107`). New loop:

```ts
type HostKind = 'operation' | 'controller' | 'function' | 'renderer';
const kindOf = (d: HostDeclaration): HostKind =>
  isHostOperation(d) ? 'operation' : isHostController(d) ? 'controller'
  : isHostRenderer(d) ? 'renderer' : 'function';

const seen = new Map<string, HostKind>();         // by name (Q5)
for (const declaration of node.declarations) {
  if (!declaration.name) continue;
  const kind = kindOf(declaration);
  const earlier = seen.get(declaration.name);
  if (earlier === kind) → 'duplicate_host_declaration', `Duplicate host ${kind} '${name}'`
  else if (earlier !== undefined) → 'host-name-clash',
    `'${name}' is already declared as a host ${earlier}: names are unique across operations, controllers, functions and renderers`
  else seen.set(declaration.name, kind);
  if (kind === 'operation' && isBuiltInOperation(name)) → host_operation_builtin (unchanged)
  if (kind === 'controller' && getController(name)) → host_controller_builtin (unchanged; H10 via the metadata, FR-007)
  if (kind === 'renderer' && earlier === undefined) {
    if (isBuiltInOperation(name)) → 'host-name-clash', `'${name}' is an Eligius operation: a renderer needs another name`
    else if (getController(name)) → 'host-name-clash', `'${name}' is an Eligius controller: a renderer needs another name`
  }
  if (isHostOperation(declaration) || isHostController(declaration)) { …parameter duplicates, unchanged… }
}
```

All on `{ node: declaration, property: 'name' }`. A renderer gets at most one `host-name-clash` (the cross-kind one wins over the built-in one), so SC-005's "exactly 1" holds for every listed block. `isBuiltInOperation(name: string): boolean` (`compiler/operations/index.ts:109`) and `getController(name: string): ControllerMetadata | undefined` (`completion/metadata/controllers.generated.ts:301`, has both canvas controllers at `:31`, `:220`). The class doc comment names renderers and the one-namespace rule.

### 8. Completion: `language/src/completion/argument-value-completion.ts` (FR-008, FR-029)

Reused, verified: `findActiveCall(document, offset): { call: OperationCall; activeParameter: number; argumentStart: number } | undefined` (`lsp/eligian-signature-help-provider.ts:26-50`, `activeParameter` counts the call's own commas, so the renderer is 1), `endsInOpenString(fragment: string): boolean` (`utils/string-utils.ts:100`), `parameterTargetItems(names: readonly string[], inString: boolean): CompletionItem[]` (`:86-101`), `parameterTargetItemsAt(document, offset, services): CompletionItem[]` (`:62-80`). The provider merges `parameterTargetItemsAt` ahead of Langium's defaults (`eligian-completion-provider.ts:150-159`), after `resolveStringLiteralCompletion` (returns `null` at these positions: argument 0 only for controller names, label-id parameters only, `controller-completion-handler.ts:29-80`) and `argumentValueCompletions` (returns `null` for `addController`, `:44`).

```ts
export function parameterTargetItems(
  names: readonly string[], inString: boolean, detail = 'parameter target'   // NEW optional detail
): CompletionItem[];

/** FR-008: declared renderer names at argument 1 of addController("CanvasController", …). */
export function rendererItemsAt(document: LangiumDocument, offset: number): CompletionItem[];
//   active?.activeParameter === 1, canvas call (args[0] literal 'CanvasController'),
//   names = hostRenderers(active.call).map(r => r.name) → parameterTargetItems(names, inString, 'renderer')
```

`parameterTargetItemsAt` gains the FR-029 branch: `activeParameter === 1`, `addController` with literal `'PinnedLabelController'` → `scopeProvider.getDeclaredProjectionTargets(active.call).names` (module 4). Provider: `const targets = [...parameterTargetItemsAt(…), ...rendererItemsAt(document, offset)];` (the two positions are disjoint). Items are unique and sorted (`parameterTargetItems` already does it), with the `!`-prefixed `sortText`.

### 9. Projection-target warning: `frame-parameter-validator.ts` (FR-029, A-3)

```ts
/** FR-029: PinnedLabelController's target (call argument 1) names a CanvasController target. */
checkProjectionTarget(operation: OperationCall, accept: ValidationAcceptor): void;
```

`getOperationCallName === 'addController'`, `args[0]` literal `'PinnedLabelController'`, `args[1]` a `StringLiteral` (else return), `this.getProgram(operation)` (else return, the library guard of `:240`); `targets = scopeProvider.getDeclaredProjectionTargets(operation)`; `targets.open || names.includes(value)` → return; else a warning `unknown-parameter-target` at `{ node: operation, property: 'args', index: 1 }` with A-3's message and `findSimilar` did-you-mean (the body of `:246-261` with "CanvasController" only). Forwarder `OperationCallValidator.checkProjectionTarget`, registered after `checkParameterTarget` in `operationCallChecks`.

### 10. Hover: `language/src/hover/hover-builders.ts` (FR-009)

`buildControllerHover(node: AstNode, document: LangiumDocument, labelRegistry: LabelRegistryService): Hover | undefined` (`:187`) has `paramIndex === 1` handling for `LabelController` only (`:245-272`). New branch in it: `controllerName === 'CanvasController'` → `const renderer = findHostRenderer(stringValue, operationCall); if (!renderer) return undefined;` else markdown: `builder.heading(3, renderer.name).blank()`, `` builder.text(`Host renderer from \`${extensionsImportOf(operationCall)?.path ?? '?'}\``).blank() ``, and `RENDERER_CONTRACT` ("A class exported under `renderers` in the host module, with prototype methods `setup(context)`, `render(frame)` and `dispose()`; it is configured by `rendererOptions`, which reaches `setup` as `context.options`."). Undefined → the provider falls back to `addController`'s operation hover (`eligian-hover-provider.ts:189-204`), which has no "Host renderer" text (SC-009).

### 11. Lint: `language/src/compiler/eligius-lint.ts` (FR-010, FR-011, FR-012)

`lintCompiledConfig(config: IEngineConfiguration, map: EligianMap, host?: HostModule): EligiusLintFinding[]` (`:37-56`): `customRenderers: host?.renderers ?? []` after `customFunctions` (`:45`); `LINT_RULES_CHECKED_BY_ELIGIAN: readonly string[] = ['W111', 'E320']` (`:23`), with the comment naming D5 and FR-005 / FR-027. Effects verified in `lint.mjs`: `createLintImporter` lists `renderers` and answers `getRendererNames` (`:4280`, `:4302`), so a renderer used as an operation `systemName` gets `E001` "'X' is a renderer, not an operation: …" (`describeNonOperation`, `:1488`); `E320` runs only when `context.customRenderers !== void 0` (`:4591`, `lintCanvasRenderer` `:4664-4668`). The two callers pass `host` unchanged (`cli/src/check/lint.ts:17`, `extension/src/language/eligius-lint.ts:49`). Not Effect code.

Knowledge (D-6): `cli/src/mcp/knowledge/lint-rules.ts` drops `'E320'` (14 rules; its comment names the two rules now in `LINT_RULES_CHECKED_BY_ELIGIAN`); `curriculum/diagnostics/eligius-E320.md` is deleted; the drift test `mcp-knowledge.spec.ts:332` expects `['W111', 'E320']`; `mcp-render.spec.ts:139-157` loses `'E320'` (C-10).

### 12. CLI host registrations: `cli/src/dev/host-module.ts` (FR-013, FR-015)

Today: `interface HostRegistrations { operations; controllers; functions }` (`:14-18`), `registrationsOf(module, host): { registrations: HostRegistrations; missing: string[] }` (`:50-72`) with `pick(kind: 'operations' | 'controllers' | 'functions', names)`.

```ts
export interface HostRegistrations {
  operations: Record<string, never>;
  controllers: Record<string, never>;
  functions: Record<string, never>;
  renderers: Record<string, never>;      // NEW
}
// registrationsOf: pick(kind: 'operations' | 'controllers' | 'functions' | 'renderers', …)
//                  renderers: pick('renderers', host.renderers)
```

`missing` gains `renderers.<name>` with no other change; `smokeConfig` already turns each into `smoke-host-export-missing` "the extensions module <path> does not export <name>" (`smoke/smoke-runner.ts:238-244`). `mergeRegistrations` already merges `renderers` (`RESOURCE_KINDS`, `:423-430`; `:436-447`, the test-only map wins); `wrapHostOperations` spreads the other kinds through (`:543-570`, `{ ...registrations, operations }`). The doc comment (`:1-6`) names renderers. Runs in-process (the module is bundled by esbuild to a temp `.mjs` and imported, `:21-47`); nothing on stdout.

### 13. Bundle entry: `cli/src/bundler/runtime-bundler.ts` (FR-014, FR-016)

`generateEntryPoint(config: IEngineConfiguration, allOperations: string[], host?: HostModule): string` (`:162`; `ts_module_exports`). The importer lines come from `map(kind, builtIn, hostNames)` (`:214-222`), which for no host names returns `  ${kind}: ${shorthand(builtIn)},` (`:215`), so the call is guarded:

```ts
const hostRenderers = host?.renderers ?? [];
for (const line of [
  ...map('operations', operations, hostOperations),
  ...map('controllers', controllers, hostControllers),
  `  providers: ${shorthand(providers)},`,
  ...map('functions', [], hostFunctions),
  // spec 060 FR-014: every declared renderer (a renderer name is operation data, so
  // extractUsedSystemEntries cannot see it); no key at all without one, so the entry of a
  // program without renderers is byte-identical to before
  ...(hostRenderers.length > 0 ? map('renderers', [], hostRenderers) : []),
]) lines.push(`  ${line}`);
```

`CanvasController` / `PinnedLabelController` come through `extractUsedSystemEntries` (`:85-130`, `getControllerInstance` in init actions included, `:118-121`) and `import { … } from 'eligius/runtime'` (`:186-195`); `eligius/runtime` exports both (`dist/runtime.d.mts:22`). `eligian dev` builds through the same entry (FR-016); no dev code changes. The host module path is unchanged (`:199`).

### 14. Preview (FR-017, FR-018, FR-019)

- **`packages/extension/media/host-registrations.ts`** (`ts_module_exports`: `HostPayload` `:10`, `hostRegistrations(host: HostPayload | undefined, load?): Promise<IEligiusResourceRegistrations>` `:26`, `stubRegistrations(host: HostPayload): IEligiusResourceRegistrations` `:55`):
  - `HostPayload.renderers: readonly string[]`;
  - `pick` widened to `'renderers'`, `renderers: pick('renderers', host.renderers)` in the result (the thrown "does not export …" message covers it, `:47-49`);
  - `stubRegistrations`: `const renderers = Object.fromEntries(host.renderers.map(name => [name, class { contextType = 'none' as const; setup() { skipped(name); } render() {} dispose() {} }]))`, methods on the prototype (Eligius' shape check, `lm.d.mts:2100-2108`); `'none'` creates no context (`lm.d.mts:2650-2656`); no `project` (a pinned label stays hidden, `ef.mjs:9282`). The doc comments name renderers.
- **`src/extension/preview/PreviewPanel.ts`** `prepareHost` (`:721-760`): payload `renderers: host.renderers` (`:733-738`); the notice (`:743`) reads "…the host code of <path> does not run (its operations, controllers and renderers do nothing). Trust the workspace to run it."
- **`media/preview.ts`**: no edit (`:136-137`).

The webview runs in the browser; the stand-in logs with `console.info` there only.

### 15. MCP: `eligian_project` and the brief adoption (FR-020, FR-021)

- **`cli/src/mcp/tools/project.ts`**: schema `host` (`:163-167`) gains `renderers: Schema.Array(HostEntry)`; output (`:484-488`) gains `renderers: hostRenderers(program).map(hostEntry)`; `hostEntry` maps the absent `parameters` to `[]` (`:429-444`, `(declaration.parameters ?? [])`). Import `hostRenderers` from `@eligian/language/mcp` beside `hostControllers` (`:37-46`).
- **`cli/src/mcp/brief/adopt.ts`**: `CodeFacts` (`:32-58`) gains `readonly renderers?: readonly string[]` ("H1: the declared renderers; absent when there are none"); in the plain function `astFacts(program, file, root): CodeFacts` (`:163`) the spread at `:227-229` becomes

  ```ts
  ...(host === undefined ? {} : {
    host: [...host.operations, ...host.controllers, ...host.functions, ...host.renderers],
    ...(host.renderers.length > 0 ? { renderers: host.renderers } : {}),
  }),
  ```

  and `factAnswers(facts: CodeFacts, round: number): readonly Answer[]` (`:299`) builds H1 (`:328-337`) as: no `host` → `'none'`; otherwise rows `[...(renderers ? [{ need: 'canvas', detail: renderers.join(', ') }] : []), ...(others.length > 0 || !renderers ? [{ need: 'other', detail: others.length > 0 ? others.join(', ') : 'the extensions block' }] : [])]` with `others = host.filter(n => !renderers?.includes(n))`. A program without renderers gets exactly today's value (SC-018).

### 16. Brief tree: `cli/src/mcp/brief/tree.ts` (FR-022, A-5)

- `TREE_VERSION = 2` (`:9`).
- `interface Definition` (`:294-306`) gains `readonly since?: number`; `TREE` (`:842-859`) maps `since: d.since ?? 1`; the comment "The 64 template questions …".
- H1 (`:723-738`): `pick('need', 'analytics', 'charts', 'form-input', 'external-data', 'gestures', 'canvas', 'other')`; `title` / `ask` add "a drawn or 3D scene on a canvas".
- H4 after H3 (`:749-756`):

  ```ts
  {
    id: 'H4',
    title: 'What does the canvas draw, what does the timeline drive (which parameters, over which spans), and which points carry labels?',
    shape: TEXT,
    needs: ['H1'],
    reads: ['H1'],
    appliesWhen: a => h1Lists(a, 'canvas'),       // h1Lists, :169
    when: 'H1 lists canvas',
    docs: ['host-modules-contract'],
    facts: ['eligian_project: the host renderers the project declares'],
    since: 2,
  },
  ```

  W1 needs every other question already (`:848`), H4 included. `recordedTreeVersion` (`engine.ts:598-610`) and `evaluate`'s version gate (`:584-590`) keep a confirmed version-1 brief at version 1 (spec R-3); no engine change. `tree.ts` stays import-free (SC-012 of spec 059).
- **`cli/src/mcp/brief/scoped.ts`** (A-7, C-15): `SCOPE_IDS['host-module']` (`:69`) becomes `['H1', 'H2', 'H3', 'H4']`, and the doc comment (`:10`) reads "a host module: H1 (not `none`), H2, H3, H4". `scopedTree` (`:274-283`) clones H4 like the others, and its `needs` / `reads` (`H1`) are inside the scope. No override: H4 applies when the addition's own H1 lists `canvas`.
- **`__fixtures__/mcp/brief/tree-v2.ts`** (A-5, C-14): `P6`'s `since` becomes `TREE_VERSION + 1` (the doc comment says "the tree after the current one"), so `TREE_V2` still models a newer tree.

### 17. Knowledge (FR-023, FR-024, FR-025, FR-028, FR-029 / A-9)

- **`cli/src/mcp/knowledge/render.ts`** `controllerCard(metadata: ControllerMetadata, overlay?: ControllerOverlay): string` (`:103-126`):

  ```ts
  /** FR-028: only these two controllers' descriptions are cut to their first paragraph. */
  const FIRST_PARAGRAPH_ONLY: ReadonlySet<string> = new Set(['CanvasController', 'PinnedLabelController']);
  const description = FIRST_PARAGRAPH_ONLY.has(metadata.name)
    ? metadata.description.split(/\n\s*\n/)[0]
    : metadata.description;
  …(overlay?.status === 'do-not-use' ? [] : ['', description]),
  ```

  Every other controller's output is unchanged byte for byte (SC-026 golden). The doc comment states the rule and its reason (the 6000-word `controllers` chunk).
- **Overlays** `curriculum/controllers/CanvasController.md`, `PinnedLabelController.md`: front matter `status: constrained`, a `card` ≤ 120 words ("Draws a host renderer class on a canvas in the selected element. Needs `renderer Name` in the program's `extensions` import and `export const renderers = { Name }` in the module; attach it in `init`…"); body sections **Call** (H2 positional order), **Requires** (declaration, export, `init`, a CSS width and height on the element; for pinned labels: a descendant of the CanvasController's element with no positioned element in between, offsets in CSS margins, `project` on the renderer) and **Pitfalls**; one probe each:

  ```eligian
  styles "./probe.css"
  layout "./probe-layout.html"
  extensions "./host.ts" { renderer Globe }

  init [
    selectElement("#panel")
    addController("CanvasController", "Globe", "globe", { speed: 2 })
  ]

  timeline "Canvas" in "#stage" using raf {
    at 0s..4s [ animateParameter("globe", "spin", 0, 1) ]
  }
  ```

  (the pinned one adds `selectElement("#box") addController("PinnedLabelController", "globe", [0, 0, 0])` to `init`, `#box` inside `#panel` in the probe layout if it is not already; the probe compiles through `compileWithMap` in `generate-knowledge.ts:231-243`, which fails the build on any error; `extensions` paths are not resolved at compile time, `ast-transformer.ts:329-333`; the probe asset files are those of `generate-knowledge.ts:86`). Each section ≤ 600 words without the description (FR-023); measured by SC-020's new test after the build.
- **`curriculum/host-modules-contract.md`** (736 file words, 703 chunk words): `renderer Globe` in the declaration block (`:20-26`), `export const renderers = { Globe: class { … } };` in the exports block (`:30-34`), the sentence "The module exports four objects", and a `## Renderers` section before `## Checking it` (`:90`) with the `IRenderer` contract (`lm.d.mts:2650-2725`: constructed with the eventbus; prototype `setup(context)` awaited, no timeout; `render(frame)` synchronous; `dispose()`; arrow-function fields rejected; optional `contextType` default `'webgl2'`, `'2d'`, `'none'`; `continuous`, `parameterNames`, `setParameter(name, value)`, `resize(size)`, `project(anchor, out)`), the call in `init`, `rendererOptions` → `context.options`, and the checks (`unknown-renderer`, `eligian_project`'s `renderers`, `smoke-host-export-missing`, `eligian_smoke` on stand-in 2D contexts). ≤ 1500 words; card unchanged.
- **Diagnostics** `curriculum/diagnostics/{unknown-renderer,renderer-not-literal,host-name-clash}.md`: front matter `code:`, one **Cause** / **Fix** paragraph each (≤ 120 words; format of `diagnostics/canvas-controller-in-timeline.md`). `unknown-parameter-target.md` gains "It is also given for `PinnedLabelController`'s `target` that no `CanvasController` declares." (A-9; 87 + 11 = 98 body words, ≤ 120).
- **Codes**: `validators/codes.ts` `SOURCES` gains `'unknown-renderer'`, `'renderer-not-literal'`, `'host-name-clash'` as `'validator'` (next to `'canvas-controller-in-timeline'`, `:155`); `diagnostic-code-registry.spec.ts` `NEW_CODES` (`:41`) gains them (kebab-case test `:298-303` passes).

No new chunk, so `agentsMdBlock` and its 8192-byte cap are untouched.

## Data and generation

- **Grammar → AST**: `pnpm langium:generate` rewrites `language/src/generated/{ast,grammar}.ts`, committed with the grammar. Drift: `tsc` fails every consumer until regeneration; `textmate-grammar.spec.ts` derives the keyword set from `eligian.langium`; `mcp-knowledge.spec.ts` "names every grammar keyword" (`:209-217`) checks the generated `syntax-cheatsheet`.
- **Knowledge** (`pnpm -C packages/cli build` runs `generate:knowledge`): the two rewritten overlays' probes are compiled and spliced into `dist/docs/generated/controllers.md`; `diagnostics.md` is regenerated from `DIAGNOSTIC_CODES` + `ELIGIUS_LINT_RULES`; `brief-questions.md` from `TREE`. Drift tests are the existing ones plus SC-020's section bound.
- **Goldens** (C-12), recorded once **before** the change they guard, from the scratchpad, never regenerated:
  - `packages/cli/src/__tests__/bundler/__fixtures__/entry-point/no-host.golden.js` and `host-without-renderers.golden.js`: `generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS[, ENTRY_POINT_GOLDEN_HOST])`, the three inputs exported from `bundler/config-fixtures.ts` (`buildConfig(input: LooseConfigInput): IEngineConfiguration`, `:73`); the host declares one operation, one controller and one function. Recorded after FR-004 (type only) and before FR-014; the test passes `{ ...ENTRY_POINT_GOLDEN_HOST, renderers: [] }`.
  - `packages/cli/src/__tests__/__fixtures__/controller-cards.golden.json`: `{ [name]: { none, recommended, constrained, 'do-not-use' } }` for every controller of `CONTROLLERS` except the two canvas ones, each `controllerCard(controller, { status, card: \`Overlay card of ${name}.\` })` (and without an overlay for `none`); recorded before FR-028.
- `registry.generated.ts` and `controllers.generated.ts` are untouched (phase 0 put both canvas controllers in).

## Test plan

Language specs use `createTestContext()` (or `createTestContextWithMockFS()` for libraries) in `beforeAll`, and `getErrors` / `getWarnings` filtered by `data.code`. Every program text that attaches a `CanvasController` declares its renderer.

| FR / SC | Spec file | describe / it | Assertions |
|---|---|---|---|
| FR-001 / SC-001, FR-005 / SC-004, FR-006 / SC-005, FR-007 / SC-006 | `language/src/__tests__/host-renderers.spec.ts` (NEW) | `describe('renderer declaration')`: `it('parses alone and among the other kinds')`; `describe('CanvasController renderer')`: `it('declared: no error')`, `it('misspelt: unknown-renderer with did-you-mean')`, `it('empty literal')`, `it('no extensions import: shows the declaration')`, `it.each(['const', 'action parameter'])('not a literal: %s')`, `it('LottieController is never checked')`, `it('a library on its own')`, `it.each(['init', 'at', 'on enter', 'action body'])('checked in %s')`, `it('no quick fix')`; `describe('one namespace')`: `it.each(<SC-005's eleven blocks>)('host-name-clash: %s')`, `it.each(['operation x() operation x()', 'renderer Globe renderer Globe'])('same kind: duplicate only')`, `it('different names: clean')`, `it('renderer alone: no exception')`, `it('parameter duplicates still checked')`, `it.each(['controller CanvasController()', 'controller PinnedLabelController(target)'])('H10: %s')` | SC-001: `parseResult.lexerErrors` / `parserErrors` empty; `ExtensionsImport.declarations` `$type`s in order, `name === 'Globe'`. SC-004: counts by code; range of the error `toEqual` the CST range of argument 1; `message` `toContain('Did you mean: Globe?')` / `toContain('renderer Globe')`; library through `ctx.parse(…, { documentUri: '…/lib.eligian' })`; code actions from `services.Eligian.lsp.CodeActionProvider.getCodeActions(document, { context: { diagnostics } })` contain no title matching `/renderer|Change to/`. SC-005: exactly one `host-name-clash` on the clashing declaration's `name` range; messages per spec; `await expect(validate(…)).resolves` for the renderer-only block; 2 `duplicate_host_parameter`. SC-006: 1 `host_controller_builtin` each. Existing `host_operation_builtin` / `host_controller_builtin` cases in their current spec run unchanged. A compliance grep over `examples`, `starters.ts` and `packages/**/__fixtures__` for `extensions` blocks with a cross-kind pair (SC-005). |
| FR-027 / SC-025 | `language/src/__tests__/host-renderers-library.spec.ts` (NEW; own file, shared workspace) | `describe('library renderers from the importing program')`: `it('misspelt in an imported action')`, `it('declared: clean')`, `it('an unreached action is not checked')`, `it('reached through a second import entry')`, `it('transitive: on the outer entry')`, `it('no extensions import')`, `it('non-literal: only the library reports it')`, `it('import cycle terminates')`, `it('one diagnostic per entry and name')`, `it('empty literal in a library action')`, `it('unresolved library contributes nothing')`, `it('a library edit revalidates the program')`; `describe('libraryRendererUses')` (pure walker): `it('alias entries')`, `it('private callee inside the library')` | Library docs through the `setup(body, libraries)` pattern of `frame-parameter-validation.spec.ts:44-…` (own directory per case). Counts of `unknown-renderer` in the **program** document; its range equals the `ActionImport` entry's CST range (`a`, `unused`, `b`); messages contain `Glob`, the action name (`a`, `deep`), `Did you mean: Globe?` / `renderer Globe`; the library's own `renderer-not-literal` count 1 and the program's 0. Cycle: `lib1` ↔ `lib2` imports, test completes, expected counts. Dedup: an imported action `a` that calls `deep()` twice, and a second case with two callees that use the same literal `"Glob"`, each give exactly 1 `unknown-renderer` on the `a` entry. Empty literal: `addController("CanvasController", "")` in an imported library action gives exactly 1 `unknown-renderer` on its entry. Unresolved: `import { a } from "./missing.eligian"` gives 0 `unknown-renderer`, while the existing `import_file_not_found` (`validators/import-validator.ts:123-126`) is still reported once. Revalidation: start with the misspelt library (1 `unknown-renderer`), fix it with `ctx.mockFs!.writeFile(libUri, …"Globe"…)`, run `DocumentBuilder.update([URI.parse(libUri)], [])`, and revalidate the program with `DocumentValidator.validateDocument(program)`. The result is 0, which proves `libraryRenderersCache` is cleared (the pattern of `frame-parameter-validation.spec.ts:121-139`). Walker: `libraryRendererUses(program, resolveLibrary)` result `map(u => [u.entry.action.$refText, u.action.name, u.renderer, u.libraryPath])` `toEqual` expected rows. |
| FR-027 / SC-025 (CLI) | `cli/src/__tests__/check-renderers.spec.ts` (NEW) + fixture `cli/src/__tests__/__fixtures__/renderers-library/{main.eligian, lib.eligian, host.ts, layout.html, styles.css}` | `it('eligian check reports the library renderer at the program import')` | `spawnSync(process.execPath, ['packages/cli/bin/cli.js', 'check', <main>], { cwd: repoRoot })` (the real entry; needs a fresh CLI build, as `package-bin.spec.ts` does): `status !== 0`, stdout contains `unknown-renderer` and `main.eligian:<line>:<col>` of the `a` entry, and no `eligius-E320`. |
| FR-002 / SC-002 | `language/src/__tests__/keyword-identifiers.spec.ts` | `describe('renderer as a name')`: `it.each` over six SC-002 sources (all but the named import) plus `{ rendererOptions: 1 }`; `test('import renderer from "./a.html" validates and compiles')` (C-17) | `it.each`: `getErrors(doc)` empty and `Effect.runPromise(compile(src))` resolves. Named import: the pattern of `keyword-identifiers.spec.ts:155-177`. `parseOk(source)` gives no errors and a `NamedImport` with `name: 'renderer'`. A `mkdtempSync` dir holds `a.html` (`<p>renderer import</p>`), `styles.css` and `main.eligian`. `Effect.runPromise(compile(source, { sourceUri }))` gives a config whose `JSON.stringify(config.actions)` contains `<p>renderer import</p>`. `rmSync` in `finally`. `pnpm run check:examples` in the grammar group gate. |
| FR-003 / SC-003 | `language/src/lsp/__tests__/formatter.spec.ts`; `language/src/__tests__/textmate-grammar.spec.ts`; `language/src/__tests__/completion.spec.ts`; `cli/src/__tests__/mcp-knowledge.spec.ts` | `it('renderer declaration: one space')`, `it('idempotent')`; existing keyword test + `it('renderer is a keyword before a name, not before (')`; `describe('renderer keyword')`: `it('offered in an extensions block')`, `it('not at an action name')`; existing "names every grammar keyword" | formatted text `toBe` the SC output, twice; `scopeOf('renderer Globe', 'renderer')` matches `/\.eligian$/`, `scopeOf('renderer()', 'renderer')` undefined; keyword items labelled `renderer`: 1 / 0. |
| FR-004 / SC-007 | `language/src/compiler/__tests__/host-modules.spec.ts` | `it('hostModuleOf lists renderers')`, `it('hostRenderers and findHostRenderer')`, `it('the IR carries renderers')` | `toEqual({ path: './h.ts', operations: ['a'], controllers: [], functions: [], renderers: ['Globe', 'Moon'] })`; names; `findHostRenderer` hit / `undefined`; `transformAST` result `.host` `toEqual` the same. The literal at `:163` gains `renderers`. |
| FR-008 / SC-008 | `language/src/__tests__/renderer-completion.spec.ts` (NEW; harness of `constant-list-completion.spec.ts`) | `it('quoted names at argument 1')`, `it('inside a string')`, `it('unterminated string at the end of the file')`, `it.each(['argument 2', 'LottieController'])('none at %s')`, `it('no renderer declared')` | items with `detail === 'renderer'`: labels `['Globe', 'Moon']`, `insertText` `'"Globe"'` / `'Globe'`, ahead of every other item (index 0, 1); none in the other cases. |
| FR-029 / SC-027 (+ A-3, A-9) | `language/src/__tests__/pinned-label-target.spec.ts` (NEW) | `describe('completion')`: `it('CanvasController targets')`, `it('inside a string')`, `it('not Lottie targets')`, `it('none declared')`; `describe('warning')`: `it('declared: none')`, `it('misspelt: did-you-mean')`, `it('declared only by a LottieController')`, `it('non-literal target: none')`, `it.each(['constant CanvasController target', 'host controller'])('open set (%s): none')`, `it('a library on its own: none')` | items `detail === 'parameter target'`, labels `['scene']`; warnings by code `unknown-parameter-target`: 0 / 1 / 1 / 0 / 0 / 0, range = argument 1, message `toContain('Did you mean: scene?')` and `toContain('CanvasController')` and not `LottieController`. No phase 1 `expect(` changes (C-6). Knowledge (A-9): compliance runs `grep -c PinnedLabelController …/diagnostics/unknown-parameter-target.md` (≥ 1) and a word count of the body (≤ 120). |
| FR-009 / SC-009 | `language/src/__tests__/hover-provider.spec.ts` | `describe('renderer hover')`: `it('declared')`, `it('undeclared: no renderer hover')`, `it('controller name keeps its hover')` | markdown contains `Globe`, `./host.ts`, `setup`, `render`, `dispose`; undefined or no `Host renderer`; `CanvasController` heading at argument 0. |
| FR-010, FR-011 / SC-010 (+ A-4) | `language/src/compiler/__tests__/eligius-lint.spec.ts`; `cli/src/__tests__/mcp-knowledge.spec.ts`; `cli/src/__tests__/mcp-render.spec.ts` | `test('E320 is left to the validator')`, `test('a renderer used as an operation: E001')`, `test('LINT_RULES_CHECKED_BY_ELIGIAN')`; existing drift test; `test('is the 14 curated rules')` | Config via `buildConfig`-style literal: one action with `getControllerInstance { systemName: 'CanvasController' }` + `addControllerToElement { renderer: 'Glob' }`; `lintConfiguration(config, { customRenderers: ['Globe'] }).filter(f => f.code === 'E320')` length 1 (control); `lintCompiledConfig(config, map, host)` has no `rule === 'E320'`; operation `systemName: 'Globe'` → 1 `E001` whose message contains `is a renderer, not an operation`. `fs.existsSync(curriculum/diagnostics/eligius-E320.md) === false`. The `HostModule` literal at `:75` gains `renderers: []`. |
| FR-013 / SC-011 | `cli/src/__tests__/host-module.spec.ts` | `it('registrationsOf picks renderers')`, `it('a missing renderer export')`, `it('smoke reports it')` | `registrations.renderers` `toEqual({ Globe: G })`, `missing` `[]` / `['renderers.Moon']`; `smokeConfig` with `host` on a fixture → exactly 1 `smoke-host-export-missing`, message ends `does not export renderers.Moon`. Literals at `:70`, `:129` gain `renderers`. |
| FR-014 / SC-012 | `cli/src/__tests__/bundler/runtime-bundler.spec.ts` | `describe('renderers (spec 060 phase 3)')`: `it('every declared renderer in createImporter')`, `it('canvas controllers from eligius/runtime, no LabelController')`, `it('no renderers: no key')`, `it.each(['no-host', 'host-without-renderers'])('entry equals the golden: %s')` | trimmed lines contain `renderers: {`, `"Globe": host.renderers?.["Globe"],`, `"Moon": host.renderers?.["Moon"],` (C-7); import line names both controllers, no `LabelController`; no line starting `renderers:`; `toBe(readFileSync(golden).replace(/\r\n/g, '\n'))`. |
| FR-014 / SC-012 (runs) | `cli/src/__tests__/bundler/bundle-runs.spec.ts` + fixture `cli/src/__tests__/__fixtures__/renderers/{main.eligian, host.ts, layout.html, styles.css}` | `it('a declared 2D renderer runs in the bundle')` | `createBundle` on the fixture; jsdom as `:83-108` plus `installCanvasContexts(window)` (`smoke/canvas-contexts.ts:156`); `await ready`; `window.__dotsSetup === 1`; `querySelectorAll('#stage > canvas.eligius-canvas').length === 1`; virtual-console errors `[]`. The fixture `host.ts` is type-checked by `typecheck:tests` (`tsconfig.test.json` includes `src/**/*.ts`): typed with `import type { IRendererContext } from 'eligius'` and writes through `(globalThis as Record<string, unknown>)`, as `__fixtures__/frame-parameters/host/host.ts` does. |
| FR-015 / SC-013 (+ A-1, A-6) | `cli/src/__tests__/smoke-renderers.spec.ts` (NEW) + fixture `cli/src/__tests__/__fixtures__/renderers-smoke/{main.eligian, host.ts, layout.html, styles.css}` | `it('canvas and pinned label through the host module')`, `it('also with determinism')`, `it('the real entry: check and smoke exit 0')` | `smokeConfig(config, map, { host, sourceDir, scenario: { steps: [{ wait: 200 }, { snapshot: 'placed' }] }, listener: { step } })` → `problems` `[]`; `snapshot.pin.style` contains `translate(`, `snapshot.pin.visible === true`, `snapshot['setup-count'].text === '1'`. The renderer writes the count with `context.canvas.ownerDocument.getElementById('setup-count')` (not a global `document`), and `project` writes `(0, 0)` (A-1). The renderer class also has `parameterNames = ['spin']` and a prototype `setParameter(name, value) {}` (A-6, C-13: without it the `animateParameter("dots", "spin", 0, 1)` writes log `console.error`, `ef.mjs:9275`, `:16441-16444`, and smoke reports `smoke-console-error`, `smoke-runner.ts:482-488`). `{ determinism: true }` → `[]` (each determinism path resets the body and runs one engine at a time, `smoke/determinism.ts:102-130`). `spawnSync` of `packages/cli/bin/cli.js check` / `smoke` on `main.eligian`: `status === 0`; `check` stdout has no diagnostic line. |
| FR-016 / SC-014 (+ A-8) | `cli/src/__tests__/dev-server.spec.ts` | `it('the dev bundle runs a declared renderer')` | the file's project helper with the `renderers` fixture copied in. The JSDOM is built from the served page (A-8, C-16): `(await get(project.server!.url)).body.replace(/<script[\s\S]*?<\/script>/g, '')`, as `bundle-runs.spec.ts:83-88` does; not `servedActions`' empty page (`:309`), which has no container (`ef.mjs:13701-13703`). It uses `servedActions`' options (`runScripts: 'outside-only'`, `pretendToBeVisual: true`, `url`), then `stubMissingBrowserApis`, `installCanvasContexts`, and `dom.window.eval` of the served `bundle.js`, a `VirtualConsole` collecting `error` / `jsdomError`, `DOMContentLoaded`, `await EligiusBundled.ready`; `__dotsSetup === 1`, one `#stage > canvas.eligius-canvas`, no collected error. |
| FR-017 / SC-015 | `extension/media/__tests__/host-registrations.spec.ts` | `it('renderers are picked')`, `it('a missing renderer export rejects')`, `it('untrusted: a stand-in renderer')` | `toEqual({ Globe })`; `rejects.toThrow(/renderers\.Moon/)`; `Object.getOwnPropertyNames(Stub.prototype)` contains `setup`, `render`, `dispose`; `new Stub().contextType === 'none'`; a `console.info` spy called once with a text containing `Globe` and `not trusted`. |
| FR-018, FR-019 / SC-016 (a), (b) | `extension/media/__tests__/preview-messages.spec.ts`; `extension/src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts` | `test('a stub host with renderers reaches EligiusResourceImporter')`; `describe('host renderers (spec 060 phase 3)')`: `it('untrusted: payload renderers, stub, notice names renderers')` | (a) harness: the importer mock records its argument (C-9); after `initialize` with `host: { path, stub: true, operations: [], controllers: [], functions: [], renderers: ['Globe'] }`, the last recorded registrations have `renderers.Globe`. (b) harness: `isTrusted` (false), `unwatch`, `showWarningMessage` recorder, `(PreviewPanel as unknown as { untrustedHostNoticeShown: boolean }).untrustedHostNoticeShown = false` in the case; the mocked compile resolves with `host: { path: './host.ts', operations: [], controllers: [], functions: [], renderers: ['Globe'] }`; the posted `initialize` message's `payload.host.renderers` `toEqual(['Globe'])`, `.stub === true`; the recorded warning contains `renderers`. |
| SC-016 (c) | manual, `compliance.md` | | `pending user` with SC-016 (c)'s steps on the `renderers` fixture (trusted: one `canvas.eligius-canvas` in the webview DOM, no error notification; untrusted: the `skipped: the workspace is not trusted` line for `Dots`). |
| FR-020 / SC-017 | `cli/src/__tests__/mcp-project.spec.ts` | `it('lists declared renderers')`, `it('no renderers: empty list')` | `program.host.renderers` `toEqual([{ name: 'Globe', parameters: [] }])` / `[]`; the output decodes with the tool's schema (the file's existing check). Expectations at `:130`, `:148` gain `renderers`. |
| FR-021 / SC-018 | `cli/src/__tests__/mcp-brief-adopt.spec.ts` | `it('renderers become a canvas row')`, `it('no renderer: no renderers key, H1 unchanged')` | `readCodeFacts` through the file's Effect runner (`:98` pattern): `host` contains `track`, `Globe`; `renderers` `['Globe']`; `factAnswers(facts, 1).find(a => a.id === 'H1')?.value` `toEqual([{ need: 'canvas', detail: 'Globe' }, { need: 'other', detail: 'track' }])`; `'renderers' in facts === false` and `[{ need: 'other', detail: 'track, fmt' }]`. |
| FR-022 / SC-019 (+ A-5, A-7) | `cli/src/__tests__/brief-tree.spec.ts`; `brief-engine.spec.ts`; `brief-values.spec.ts`; `mcp-knowledge.spec.ts`; `brief-scoped.spec.ts`; `mcp-brief-adopt.spec.ts`; fixture `__fixtures__/mcp/brief/tree-v2.ts` | updated counts; scoped: `it('H1 rejects none; H2, H3 present')` (`:469-483`) expects ids `['H1', 'H2', 'H3', 'H4']`, and new `it('H4 follows a canvas row')`; `it('H4 is since 2, every other since 1')`, `it('H4 applies only when H1 lists canvas')`, `it('H1 offers canvas')`; engine: `describe('tree version 2 (real TREE)')`: `it('a confirmed version-1 brief stays confirmed at version 1')` | `TREE_VERSION === 2`, `TREE.length === 64`, H sizes `4`; `since` map; `appliesWhen` on answer views with / without a `canvas` row; engine with the real `TREE` and the `brief-fixture.ts` confirmed brief (`confirmBriefFixture` `:62`, `briefStateOf` `:116`): `evaluate(TREE, brief, facts).state === 'confirmed'`, H4's instance not applicable, `recordedTreeVersion(TREE, brief, facts, TREE_VERSION) === 1`. Empty-brief counts `waiting: 50`, 64 counted; `CANONICAL` gains H4; `brief-questions` 64 lines. Scoped (A-7): `scopedTree(HOST, context())` ids `toEqual(['H1', 'H2', 'H3', 'H4'])`. After `answered(tree, plain, [{ id: 'H1', value: [{ need: 'canvas', detail: 'Globe' }] }])`, `statusIn(tree, brief, 'H4', plain)` is `'open'`; with the `analytics` row it is `'not-applicable'`. Expected assertion edits (A-5, C-14), listed so compliance does not flag them: `brief-engine.spec.ts` `tree versions (FR-018)` (`:1850-1902`) builds its briefs with an explicit `treeVersion: 1` and passes `TREE_VERSION + 1` as current. The "keeps 1" expectations (`:1852`, `:1880`, `:1888`, `:1895`) stay `1`, and the "records the current version" ones (`:1889`, `:1890`, `:1897`, `:1900`) become `TREE_VERSION + 1`. `tree-v2.ts`'s `P6.since` becomes `TREE_VERSION + 1`. `mcp-brief-adopt.spec.ts:536` matches `` `- tree: ${TREE_VERSION}` ``. `brief-tool-tree-version.spec.ts` is unchanged. |
| FR-023, FR-028 / SC-020, SC-026 | `cli/src/__tests__/mcp-knowledge.spec.ts`; `mcp-render.spec.ts`; `mcp-docs.spec.ts` | status table; `it('canvas sections ≤ 600 words without the description')`; `test('canvas cards: first paragraph only')`, `test('other cards equal the golden')`; `it('controllers body has STATUS: constrained for both')` | statuses `constrained`; both probes contain `renderer ` in an `extensions` block and `addController("<name>"`; sections split at `/^## /m` of `generated/controllers.md`, minus the words of the description lines (`metadata.description.split(/\n\s*\n/)[0]` lines) ≤ 600; chunk words ≤ 6000 with the cap constant unchanged; card contains the first paragraph of `getController(name).description` and none of the text after the first blank line; other cards `toBe` the golden JSON's strings; `call({ ids: ['controllers'] })` body contains `STATUS: constrained` in both sections and is not omitted. |
| FR-024 / SC-021 | compliance greps + `mcp-knowledge.spec.ts` existing caps | | `grep -n "renderer Globe"`, `grep -n "export const renderers"`; `## Renderers` section names `setup`, `render`, `dispose`, `contextType`, `project`; ≤ 1500 words, card ≤ 120. |
| FR-025 / SC-022 | `language/src/__tests__/diagnostic-code-registry.spec.ts`; `mcp-knowledge.spec.ts` | existing tests | `NEW_CODES` gains the three codes; "no code lacks an overlay" and the diagnostics line check pass with the three overlays and without `eligius-E320`. Needs a fresh `pnpm -C packages/cli build`. |
| FR-026 / SC-023 | the FR-026 spec files | existing tests | program texts gain `extensions "./host.ts" { renderer <Name> }` (the name they already use: `R`, `Globe`, `Test2D`, …); `git diff` on them shows no changed `expect(` line (compliance). `smoke-canvas.spec.ts` keeps its test-only `registrations` (FR-015). |
| SC-024 | gates | | Build integration below. |

## Build integration

- **package.json / exports / files / esbuild**: no change in any package. `@eligian/language/mcp` already exists as an export (`project.ts:46`), so `hostRenderers` needs no exports-map change. `packages/cli/esbuild.mjs` unchanged: all new code is workspace source bundled into `dist/cli.mjs`; no new external (`package-bin.spec.ts` keeps passing).
- **MCP start path**: `renderer-validator.ts` and `library-renderers.ts` join the language bundle the MCP server already loads; declarations only, no top-level work, no `console.*` / `process.std*`.
- **Grammar**: `pnpm langium:generate` first (AGENTS.md checklist item 4), in the same task group as the grammar edit; `pnpm run check:examples` right after it (roadmap §6).
- **CHANGELOG / README / LANGUAGE_SPEC**: none in this phase (spec non-goals: phase 5 owns them). See Open question 1.
- **AGENTS.md checklist item 6**: the brief tree question (H4, `TREE_VERSION` 2) is this phase's (FR-022).
- **Gates** (SC-024): per task group `pnpm typecheck`, scoped vitest (`pnpm -C packages/<pkg> exec vitest run <files>`), `pnpm check`; `pnpm effect:check:cli` after the MCP group (a regression check: no Effect code changes); `pnpm -C packages/cli build` before any knowledge / `bin/cli.js` test. Last group: `pnpm build`, `pnpm typecheck:tests`, `pnpm check`, `pnpm test`, `pnpm run ci`, `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm effect:check`, `pnpm test:coverage:ci`.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Keyword growth**: `renderer` used as a name in an existing program (roadmap §6). | `renderer` in `ActionName` and `Identifier` (FR-002); SC-002's forms plus `rendererOptions`; `grep -rnw renderer --include=*.eligian` finds none today (spec Edge cases); `check:examples` after the grammar group. |
| **`unknown-renderer` breaks existing test programs** (FR-026). | The FR-026 group runs in the same task as FR-005; SC-023's `git diff` check keeps their assertions; `pnpm test` in the gate finds any missed site. |
| **`host-name-clash` newly fails a program** (R-2). | SC-005's grep over examples, starters and fixtures; none found today. |
| **jsdom has no layout** (C-1): projected points off a 0 × 0 canvas, no `render` calls. | A-1's `(0, 0)` point; no assertion on `render`; the setup counter instead. `stubMissingBrowserApis` + `installCanvasContexts` in every jsdom used for a canvas (smoke has both; the bundle tests add them). A bundle window is built from the bundle's `index.html` without scripts, never from an empty page: the engine needs its container (C-16, A-8). |
| **jsdom globals** in smoke: the host module runs in Node with the smoke window's globals installed (`smoke/dom-environment.ts:140-166`). | Fixture renderers reach the DOM through `context.canvas.ownerDocument`; the bundle fixtures use the window (evaluated inside it). |
| **Concurrency on the shared Langium services** (MCP tools, editor + CLI). | Lookups and walkers read the AST only; the two new scope-provider caches are `WorkspaceCache`s keyed by URI (cleared on any change, `eligian-scope-provider.ts:65-80`); completion keeps no state; no module-level state is added (`hostSignature`'s `WeakMap` untouched). |
| **stdout pollution** (`--format ndjson`, MCP frames). | No new output path; new problems go through the existing `report`; the stand-in renderer logs in the webview console only. |
| **Startup time** (`eligian mcp`). | Two small declaration-only modules in the existing language bundle; no new external. |
| **Windows paths.** | `libraryPath` through `UriUtils.relative` (forward slashes); SC-012 goldens compared with `\r\n` normalised; SC-013 / SC-025 compare line and column, not path spelling. |
| **Coverage thresholds (language).** | Each branch has a case: not-literal / undeclared / empty / declared / library guard; walker and library check: alias, private callee, transitive, cycle, unresolved library, unreached action, dedup per entry and name, empty literal, cache revalidation; every clash kind, same-kind duplicate, built-in renderer, parameter guard; completion positions; hover hit / miss; projection open set. `test:coverage:ci` in the last group. |
| **Knowledge budgets** (`controllers` chunk 6000 words, AGENTS.md block). | FR-028's first-paragraph rule and FR-023's 600-word section bound (projected ≤ 5620 words); SC-020 measures both; no new chunk. |
| **Brief compatibility**: a confirmed version-1 brief reopened by H4. | H4's `since: 2` and the existing version gate (`engine.ts:584-610`); SC-019 checks with the real `TREE`. |
| **Goldens recorded after the change** (they would pin the new output). | The recording tasks are first in their groups (tasks.md), with the inputs shared through helpers (C-12). |
| **Preview harness drift** (C-9). | Harness additions only (`isTrusted`, `unwatch`, recorders); the notice flag reset in the case. |

## Suggested task groups (for tasks.md)

1. **Spec amendments** A-1 to A-9 into spec.md (Review notes). Gate before everything else.
2. **Grammar**: `eligian.langium` + `pnpm langium:generate`; formatter, TextMate; SC-001, SC-002, SC-003; `check:examples`.
3. **Lookups and lint** [after 2]: `host-operations.ts`, `mcp.ts` export, every `HostModule` literal in tests; `eligius-lint.ts`; SC-007, SC-010 (language half).
4. **Goldens** [P with 3, before 8 and 11]: record the two entry goldens (needs FR-004's type only) and the controller-card golden from the scratchpad; commit them.
5. **Validators** [after 3]: codes + `NEW_CODES`; `ExtensionsValidator` (FR-006); `RendererValidator.checkCanvasRenderer` + registration; FR-026 program texts in the same group; SC-004, SC-005, SC-006, SC-022 (language half), SC-023.
6. **Library check** [after 5]: `library-renderers.ts`, `getLibraryRendererUses`, `checkLibraryRenderers` + `ImportValidator` registration; SC-025 (language).
7. **IDE** [P with 6]: `rendererItemsAt`, projection targets (`declaredParameterTargets` parameter, `getDeclaredProjectionTargets`, `checkProjectionTarget`), hover; SC-008, SC-009, SC-027.
8. **CLI runtimes** [after 3, 4]: `host-module.ts`, `runtime-bundler.ts`; fixtures; SC-011, SC-012, SC-013, SC-014, SC-025 (CLI).
9. **Preview** [P with 8]: `host-registrations.ts`, `PreviewPanel.ts`, harness edits; SC-015, SC-016 (a), (b).
10. **MCP** [after 3]: `project.ts`, `adopt.ts` (plain `astFacts`; `effect:check:cli` as a regression check), `tree.ts`, `scoped.ts`, the `tree-v2.ts` fixture; SC-017, SC-018, SC-019 (A-5, A-7 files).
11. **Knowledge** [after 4, 5, 10]: `render.ts`, overlays, `host-modules-contract.md`, three diagnostic overlays, `unknown-parameter-target.md`, `lint-rules.ts`, delete `eligius-E320.md`; `pnpm -C packages/cli build`; SC-010 (knowledge half), SC-020, SC-021, SC-022, SC-026.
12. **Final gates**: SC-024, `compliance.md` (SC-016 (c) `pending user`).

## Open questions

1. **CHANGELOG now or in phase 5.** The spec leaves CHANGELOG to phase 5, but this phase adds a keyword and two behaviour changes for existing programs (`host-name-clash` for cross-kind clashes, H10's built-in names). Phase 2 wrote its `Unreleased` lines in its own phase. Recommended: one `Unreleased` line now under `### Changed` (non-blocking; it needs an FR if the user wants it).
2. **A-3's open set for projection targets.** The plan follows phase 1's open rule (a non-literal `CanvasController` target or a host controller call suppresses the warning). The stricter reading, warning whenever no literal `CanvasController` target matches, would warn on programs that work. Recommended: A-3 as written.

## Review notes

- Plan written 2026-12-20 from the reviewed spec. C-1 (jsdom projection), C-2 (export location), C-3 (lint control shape), C-4 (projection open set) and C-5 (brief count tests) need amendments A-1 to A-5 before tasks.md; C-6 to C-12 are plan readings that change no FR / SC text (C-11 got amendment A-9 in the plan review below).
- Plan review 2026-12-20 (eight issues, all accepted, none rejected):
  - **Majors.** (1) SC-013's renderer had no `setParameter`: C-13, A-6, and the fixture gets `parameterNames` and `setParameter`. (2) More tests pin tree version 1: C-14, A-5 extended (FR-018 block, `tree-v2.ts`, `mcp-brief-adopt.spec.ts:536`). (3) The host-module addition did not ask H4: C-15, A-7, `scoped.ts` in module 16. (4) SC-014's empty page had no container: C-16, A-8, the window is built from the served page.
  - **Minors.** (5) SC-002's named import needs a real directory: C-17, a plan reading, the case is split out of the `it.each`. (6) FR-027 clauses had no tests: four cases in `host-renderers-library.spec.ts` (dedup, empty literal, unresolved library, cache revalidation). (7) The C-11 overlay edit had no FR: A-9 under FR-029 / SC-027. (8) The adoption edit was misplaced in `readCodeFacts`: the Technical context, the constitution row and module 15 now place it in the plain `astFacts` (`adopt.ts:163`), so the phase changes no Effect code, and `effect:check` stays as a regression check.
  - No threshold or requirement was relaxed. Re-verified for this revision, in the installed `eligius` dist and the repo:
    - `ef.mjs:8863-8864`, `:9263`, `:9275`, `:16441-16444`, `:16504-16507`, `:13701-13703`, `:13727-13733`;
    - `smoke-runner.ts:482-504`;
    - `dev-server.spec.ts:308-327` and `dev-server.ts:343-357`;
    - `bundle-runs.spec.ts:80-92` and `html-generator.ts:104`, `:118`;
    - `keyword-identifiers.spec.ts:155-177`;
    - `brief-engine.spec.ts:83-85`, `:158`, `:1850-1902`;
    - `tree-v2.ts:1-24`, `mcp-brief-adopt.spec.ts:536`, `brief-tool-tree-version.spec.ts:13-79`;
    - `scoped.ts:10`, `:69`, `:274-283` and `brief-scoped.spec.ts:469-483`;
    - `adopt.ts:163`, `:227-229`, `:240-260`.
