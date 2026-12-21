# Tasks: canvas rendering, Phase 3: host renderers

**Input**: `specs/060-canvas-rendering/phase-3-host-renderers/spec.md` (FR-001 to FR-029, SC-001 to SC-027, readings R-1 to R-5, differences D-1 to D-7, Clarifications Q1 to Q6) and `plan.md` (corrections C-1 to C-17, amendments A-1 to A-9, Module design §1 to §17, "Test plan", "Data and generation", "Build integration", risks, open questions); roadmap §2 (knowledge budgets), §3 (D5, D7) and §4 "Phase 3: host renderers".
**Branch**: `chore/eligius-4.4.0` (HEAD `42f9de1`). Nothing in this list commits; the user commits.

## How to read this list

- Tasks `T001` … are grouped into ordered **groups**. A group starts only when the previous group's gate is green. **The gate of every group:** `pnpm typecheck`, `pnpm check` (Biome autofix, 0 errors / 0 warnings), `pnpm run ci`, the scoped vitest run of every spec the group created or edited, plus `pnpm effect:check:language` for a group touching `packages/language/src/` and `pnpm effect:check:cli` for a group touching `packages/cli/src/` (0 errors / 0 warnings each). This phase changes **no Effect code** (plan "Technical context": the adoption edit is in the plain `astFacts`, `cli/mcp/brief/adopt.ts:163`); the effect checks are regression guards.
- **[P]** marks a task that creates only NEW files, disjoint from every other task of its group; the [P] tasks of a group run in parallel. A task without [P] runs alone, in the listed order. Every task that edits an existing or shared file (`eligian.langium`, `codes.ts`, `eligian-validator.ts`, `operation-call-validator.ts`, `eligian-scope-provider.ts`, `argument-value-completion.ts`, `host-operations.ts`, `mcp.ts`, an existing spec, `spec.md`, `CHANGELOG.md`) is unmarked.
- Every code task follows the repo order: **write the failing test first and run it red → implement → `pnpm check` clean → the verify command green**. "Run red" means: run the named command and see the new cases fail for the stated reason (not a syntax error in the test). A test that pins existing behaviour (a regression test) is marked "passes before the change"; it is still written first.
- Paths: Bash takes `/f/projects/eligius/eligian/...`; every other file tool takes `F:\projects\eligius\eligian\...`. Commands run from the repo root in Bash. `lang/` = `packages/language/src/`, `cli/` = `packages/cli/src/`, `ext/` = `packages/extension/`.
- **Generated code**: `lang/generated/{ast,grammar}.ts` change only through `pnpm langium:generate` (T004), never by hand. `registry.generated.ts` and `controllers.generated.ts` are untouched (phase 0 put both canvas controllers in; `lang/completion/metadata/controllers.generated.ts:301` `getController`).
- **Built outputs.** The CLI and the extension consume `@eligian/language` from its build output, so run `pnpm -C packages/language build` before any CLI or extension spec that depends on a language change. `mcp-knowledge.spec.ts` reads `packages/cli/dist/docs` (it throws "run pnpm -C packages/cli build" otherwise, `cli/__tests__/mcp-knowledge.spec.ts:1425`): run `pnpm -C packages/cli build` first (it runs `generate:knowledge`, `packages/cli/package.json:48`, whose probe compile throws on any compile error, `packages/cli/scripts/generate-knowledge.ts:231-243`). `pnpm run check:examples` / `fmt:examples` / `smoke:examples` and every `spawnSync` of `packages/cli/bin/cli.js` need `pnpm build` first.
- **Language tests**: read `specs/TESTING_GUIDE.md` once before the first test. `createTestContext()` / `createTestContextWithMockFS()` in `beforeAll` (`lang/__tests__/test-helpers.ts:337`, `:431`), `getErrors(document)` / `getWarnings(document)` (`:496`, `:513`), `setupCSSRegistry` (`:549`), `setupDocuments` (`:650`), `hoverContentsText` (`:1031`). A diagnostic's code is in `code` or `data.code`: read it as `d.code ?? (d.data as { code?: string } | undefined)?.code` (the `codeOf` helper of `lang/__tests__/canvas-controller-placement.spec.ts:35-36`). Validators name codes through `diagnosticCode('<code>')` (`lang/validators/codes.ts:212`), never a bare string (`diagnostic-code-registry.spec.ts` scans for it). Library documents go in spec files of their own (AGENTS.md "Testing": workspace contamination).
- **Every program text that attaches a `CanvasController` declares its renderer from T011 on** (FR-005, FR-026): `extensions "./host.ts" { renderer <Name> }` (any relative `.ts` path; `extensions` paths are not read at compile time: no existence check exists, `lang/validators/extensions-validator.ts:39-55` checks the path's shape and extension only, and the compiler only records it, `lang/compiler/ast-transformer.ts:329-333`).
- The repo `lib` is ES2020: no `Array#at`, no `Object.hasOwn`, no `AggregateError`. No `console.*` / `process.stdout` / `process.stderr` in any new `packages/language` or `packages/cli/src` module (they join `eligian mcp`'s static graph; stdout is protocol frames only).
- **Frozen in this phase**: `lang/generated/` by hand; `RESERVED_KEYWORDS` in `lang/validators/validation-constants.ts` and `lang/type-system-typir/types/typir-types.ts`, and `NAME_RULES` (FR-002, D-2); the AGENTS.md block of `cli/mcp/instructions.ts` (no new chunk: 6 bytes left, roadmap §2); the `controllers` chunk cap 6000 (`cli/__tests__/mcp-knowledge.spec.ts:266`) and `BODY_WORD_CAP = 6000` (`cli/mcp/tools/docs.ts:37`) (FR-028); the goldens of T002 / T003 once written (never regenerated); `lang/validators/operation-call/canvas-placement-validator.ts` (D7 is done, spec "Non-goals"); `SmokeOptions.registrations` stays test-only (`cli/smoke/smoke-runner.ts:132-137`); LANGUAGE_SPEC, README, `examples/` and the tour (phase 5, spec "Non-goals").
- **Spec amendments first.** plan.md "Spec amendments required before tasks.md (gate)" requires A-1 to A-9 in spec.md before any build task; spec.md does not have them yet (no `A-1` in its "Review notes", `spec.md:424-427`). T001 applies them. This list is written for the plan's recommendations on its two open questions: A-3 as written (open question 2), and one CHANGELOG entry (open question 1, T029).
- **Where this list departs from plan.md's wording** (each checked this session):
  1. The entry-point golden inputs live in a NEW file `cli/__tests__/bundler/entry-point-golden-inputs.ts` instead of `config-fixtures.ts`, so T002 touches only new files. They are still built with `buildConfig` (`cli/__tests__/bundler/config-fixtures.ts:73`), as SC-012 says. `buildConfig` numbers ids from a module-level counter (`config-fixtures.ts:48-52`), so the golden config is a module-level constant built once at import, never inside a function or a test.
  2. TextMate: `renderer()` is scoped `entity.name.function.eligian`, not `undefined`. Plan "Test plan" FR-003 row says `undefined`, but the phase 2 precedent `scopeOf('init()', 'init')` is `toBe('entity.name.function.eligian')` (`lang/__tests__/textmate-grammar.spec.ts:148-151`). SC-003 only requires that `renderer()` is not scoped as a keyword.
  3. SC-014's dev-server case follows `describe('eligian dev init failures (spec 060 FR-022)')` (`cli/__tests__/dev-server.spec.ts:1132-1185`: `fs.cpSync` of a fixture dir, `startDevServer(entry, { port: 0, debounceMs: 50, log })`, a local `get`). The served page is built per A-8.
  4. The `CanvasController.md` overlay probe gets its `renderer Globe` declaration in T011, together with FR-005. Its probe attaches `"Globe"` with no declaration today (`cli/mcp/knowledge/curriculum/controllers/CanvasController.md:23-33`), so `pnpm -C packages/cli build` would fail from FR-005 on. The overlay is rewritten in T027.
  5. `lang/__tests__/frame-parameter-validation.spec.ts` is in FR-026's list, but it has no program text that attaches a `CanvasController`: its only match is the doc comment at `:6`. T011 leaves it unchanged unless the grep there finds one.

### Reused code (verified this session; cite, do not rebuild)

Verified 2026-12-20 by Read / Grep on the working tree (`42f9de1` + the untracked phase directory). Eligius is `4.4.1` (`node_modules/eligius/package.json`); `ef.mjs` = `node_modules/eligius/dist/engine-factory-021f1589.mjs`, `lm.d.mts` = `node_modules/eligius/dist/locale-manager-7a5b3126.d.mts`.

| What | Where |
| --- | --- |
| `ExtensionsImport: 'extensions' path=STRING '{' (declarations += HostDeclaration)* '}'` `:176`; `HostDeclaration:` `:178`; `HostController:` `:184`; `HostFunction:` `:187`; `ActionName returns string:` `:503-505` (`… \| 'function' \| 'init';`); `Identifier returns string:` `:1011-1020` (same tail); `FeatureName returns string:` `:1028` | `lang/eligian.langium` |
| `SPACED_KEYWORDS` (module-private) `:45`, applied in the loop at `:282` | `lang/lsp/format-rules.ts` |
| TextMate declaration-keyword pattern `(?<![\\w.])(?:operation\|controller\|function\|init)(?![\\w])(?!\\s*\\()` (the only tracked copy) | `packages/language/syntaxes/eligian.tmLanguage.json:127` |
| `extensionsImportOf` `:31`, `extensionsImportOfProgram` `:36`, `hostOperations` `:40`, `hostControllers` `:44`, `hostFunctions` `:48`, `findHostController` `:99`, `interface HostModule { path; operations; controllers; functions }` `:107-113`, `hostModuleOf` `:115-126` (`names(kind)` helper) | `lang/compiler/operations/host-operations.ts` |
| `export { hostControllers, hostFunctions } from './compiler/operations/host-operations.js';` | `lang/mcp.ts:16` |
| root re-exports `type HostModule`, `hostModuleOf`, `hostOperations`, `isKnownController` | `lang/compiler/index.ts:171-174` |
| `checkExtensionsImport`: `seen` keyed `${kind}:${name}` `:56-64`, kind ternary (fallback `'function'`) `:59-63`, `duplicate_host_declaration` `:66-71`, `host_operation_builtin` `:73-83`, `host_controller_builtin` `:84-93`, parameter guard `if (!isHostFunction(declaration))` `:95-107` | `lang/validators/extensions-validator.ts` |
| `isBuiltInOperation(name: string): boolean` | `lang/compiler/operations/index.ts:109` |
| `getController(name: string): ControllerMetadata \| undefined` | `lang/completion/metadata/controllers.generated.ts:301` |
| `SOURCES` `:20`; block `// Validator codes added in spec 060 phase 2` `:153-155` (`'canvas-controller-in-timeline': 'validator',` `:155`); `diagnosticCode` `:212` | `lang/validators/codes.ts` |
| `NEW_CODES` `:41`; `// spec 060 phase 2` `:96`, `'canvas-controller-in-timeline',` `:98`; baseline test `:291` | `lang/__tests__/diagnostic-code-registry.spec.ts` |
| `registerValidationChecks`: `importChecks.LibraryImport` `:132-138`; `operationCallChecks.OperationCall` `:167-184` (`checkParameterTarget` `:180`, `checkCanvasControllerPlacement` `:183`) | `lang/eligian-validator.ts` |
| `OperationCallValidator` collaborators `:26-33`, constructor `:34-45`, forwarders (`checkParameterTarget` `:104-106`, `checkCanvasControllerPlacement` `:109-111`) | `lang/validators/operation-call-validator.ts` |
| `class ImportValidator extends BaseValidator` `:19`, `checkImportFileExists` `:101` (`import_file_not_found` `:126`), `checkImportedActionsExist` `:220` | `lang/validators/import-validator.ts` |
| `checkParameterTarget` (library guard `:240`, open-set check, did-you-mean, accept at `args` index 0 with `unknown-parameter-target`) `:235-262` | `lang/validators/operation-call/frame-parameter-validator.ts` |
| `protected getProgram(node: AstNode): Program \| undefined` | `lang/validators/base-validator.ts:26` |
| `findSimilar(query, candidates, maxSuggestions = 3, maxDistance = 3): string[]` | `lang/compiler/utils/string-similarity.ts:28` |
| `getOperationCallName(call: OperationCall): string` | `lang/utils/operation-call-utils.ts:20` |
| `TARGET_DECLARING_CONTROLLERS = ['CanvasController', 'LottieController'] as const` `:24`; `TARGET_ARGUMENT_INDEX = 2` `:27`; `DeclaredTargets { names; open }` `:29-34`; private `DECLARING` `:36`; `declaredParameterTargets(root, resolveLibrary)` `:43-97` (`DECLARING.has(controller.value)` `:71`, host controller → `open` `:80-83`) | `lang/utils/parameter-targets.ts` |
| `LibraryResolver` `:43`, `getActionScopeRoot` `:59`, `getLibraryImportsOf` `:67`, `getCallableActions` `:133`, `findCallableAction` `:146` | `lang/utils/action-scope.ts` |
| `parameterTargetsCache: WorkspaceCache<string, DeclaredTargets>` `:80`, built `:86`; `getDeclaredParameterTargets(node)` `:172-184`; private `resolveLibrary: LibraryResolver` `:195` | `lang/eligian-scope-provider.ts` |
| `UriUtils.relative(from, to): string` | `packages/language/node_modules/langium/lib/utils/uri-utils.d.ts:15` |
| `argumentValueCompletions` `:36`; `parameterTargetItemsAt(document, offset, services)` `:62-80` (`activeParameter !== 0` → `[]`); `parameterTargetItems(names, inString)` `:86-101` (`detail: 'parameter target'`, `!`-prefixed `sortText`) | `lang/completion/argument-value-completion.ts` |
| merge of `parameterTargetItemsAt` ahead of Langium's defaults | `lang/eligian-completion-provider.ts:149-159` |
| `findActiveCall` | `lang/lsp/eligian-signature-help-provider.ts:26` |
| `endsInOpenString(fragment: string): boolean` | `lang/utils/string-utils.ts:100` |
| `buildControllerHover(node, document, labelRegistry)` `:187`; `paramIndex === 0` `:214`, `paramIndex === 1` (LabelController only) `:246-250` | `lang/hover/hover-builders.ts` |
| hover provider calls `buildControllerHover` | `lang/eligian-hover-provider.ts:190` |
| `LINT_RULES_CHECKED_BY_ELIGIAN = ['W111']` `:23`; `lintCompiledConfig(config, map, host?)` `:37-56` (`customOperations` / `customControllers` / `customFunctions` `:42-45`) | `lang/compiler/eligius-lint.ts` |
| lint test helper `lint(source, host?)` (`transformAST` → `typeCheck` → `optimize` → `emitJSON`, `buildEligianMap(ir)`; **no validation**) `:18-29`; host literal `:60` | `lang/compiler/__tests__/eligius-lint.spec.ts` |
| `hostModuleOf` expectation literal (gains `renderers`) | `lang/compiler/__tests__/host-modules.spec.ts:159-164` |
| `describe('init as a name')` (`test.each` `:130-153`, named import on a temp dir `:155-177`); helpers `program` `:41-45`, `parseOk` `:47-52`, `compiled` `:54-58` | `lang/__tests__/keyword-identifiers.spec.ts` |
| `test('init is a keyword before [ but not before (')` | `lang/__tests__/textmate-grammar.spec.ts:148-152` |
| `test('init block: …')` (uses `formatSource`) | `lang/lsp/__tests__/formatter.spec.ts:186-199` |
| `describe('init keyword (spec 060 phase 2)')` (`completion({ text, index, assert })`, keyword items by `CompletionItemKind.Keyword` + label) | `lang/__tests__/completion.spec.ts:372-…` |
| `describe('init keyword hover (spec 060 phase 2)')` with `hoverAt(code, offset)` | `lang/__tests__/hover-provider.spec.ts:425-450` |
| completion harness `prepare` / `completeAt` (`ctx.parse(text, { documentUri })`, `CompletionProvider.getCompletion`), `inTimeline`, `atEndOfFile`, `insertedText` | `lang/__tests__/constant-list-completion.spec.ts:36-78` |
| library harness `setup(body, libraries)` (own dir per case, `setupDocuments`) `:43-55`; cache revalidation (`ctx.mockFs!.writeFile`, `DocumentBuilder.update`, `DocumentValidator.validateDocument`) `:121-139` | `lang/__tests__/frame-parameter-validation.spec.ts` |
| code-action request pattern `ctx.services.Eligian.lsp.CodeActionProvider!.getCodeActions(document, { … })` | `lang/lsp/__tests__/timeline-symbols.spec.ts:145` |
| placement spec: `CANVAS` (renderer `"R"`) `:41`, `program(body, before)` `:44-45`, structural assertions (`initStart(document)`), `formatSource(...).changed === false` `:200` | `lang/__tests__/canvas-controller-placement.spec.ts` |
| `interface HostRegistrations { operations; controllers; functions }` `:14-18`; `registrationsOf(module, host)` with `pick(kind, names)` `:50-72` | `cli/dev/host-module.ts` |
| `shorthand` `:134-135`; `generateEntryPoint(config, allOperations, host?)` `:162`; `hostOperations` / `hostControllers` / `hostFunctions` locals `:168-170`; `hostEntries` / `map(kind, builtIn, hostNames)` `:212-222` (no host names → `  ${kind}: ${shorthand(builtIn)},` `:215`); importer list `:226-231`, lines pushed with two more spaces `:232` | `cli/bundler/runtime-bundler.ts` |
| `buildConfig(input: LooseConfigInput): IEngineConfiguration` `:73`; module counter `idCounter` / `nextId` `:48-52` | `cli/__tests__/bundler/config-fixtures.ts` |
| `SmokeListener.step` `:101`; `SmokeOptions.host` `:108`; test-only `registrations` `:132-137`; `smokeConfig(config, map, options)` `:158`; `smoke-host-export-missing` report `:238-244`; `RESOURCE_KINDS` `:423`; `mergeRegistrations` `:436`; `wrapHostOperations` `:543` | `cli/smoke/smoke-runner.ts` |
| `ElementSnapshot { text; style; visible; … }` `:71-80`; `ScenarioStepResult` `:87`; `Scenario` schema (`{ wait }`, `{ snapshot }` steps) `:23-24`, `:64-68` | `cli/smoke/scenario.ts` |
| `installCanvasContexts(window)` | `cli/smoke/canvas-contexts.ts:156` |
| `smokeWindow` `:20`, `loadEligius` `:40`, `stubMissingBrowserApis(window)` `:71` | `cli/smoke/dom-environment.ts` |
| `TEARDOWN_MESSAGE` `:9`, `isTeardownReport` `:12` | `cli/smoke/teardown.ts` |
| smoke model: temp dir, `compileFile`, `smokeConfig(config, map, { sourceDir, registrations })`, renderer class with prototype methods | `cli/__tests__/smoke-canvas.spec.ts:1-80` |
| `compileFile` result `host?: HostModule` (absolute path) | `cli/compile-file.ts:68`, `:336-339` |
| bundle-runs model: `createBundle`, `index.html` minus `<script>` tags, `JSDOM` `runScripts: 'outside-only'`, `VirtualConsole`, `stubMissingBrowserApis`, `dom.window.eval(bundle)`, `DOMContentLoaded`, `await EligiusBundled.ready` | `cli/__tests__/bundler/bundle-runs.spec.ts:44-110` |
| `describe('eligian dev init failures (spec 060 FR-022)')`: fixture `cpSync`, `startDevServer`, local `get` | `cli/__tests__/dev-server.spec.ts:1132-1185` |
| `servedActions` (empty page: no container; options `runScripts`, `pretendToBeVisual`, `url`) | `cli/__tests__/dev-server.spec.ts:307-327` |
| host-module spec: `describe('host modules in the CLI')` `:44`; literals `:70`, `:129`; "a declared name the module does not export is reported" `:110` | `cli/__tests__/host-module.spec.ts` |
| host fixture typing model (`import type { … } from 'eligius'`) | `cli/__tests__/__fixtures__/frame-parameters/host/host.ts` |
| `HostPayload` `:10-20`; `hostRegistrations(host, load?)` with `pick` `:26-52` (missing → throw `:47-49`); `stubRegistrations(host)` with `skipped(name)` `:55-86` | `ext/media/host-registrations.ts` |
| `hostRegistrations(host)` → `new EligiusResourceImporter(registrations)` | `ext/media/preview.ts:136-137` |
| `HOST` literal `:8-13`; `describe('host registrations')` `:22` | `ext/media/__tests__/host-registrations.spec.ts` |
| fake eligius `h` `:18-…`; `class EligiusResourceImporter {}` `:79` | `ext/media/__tests__/preview-messages.spec.ts` |
| `untrustedHostNoticeShown` `:120`; `prepareHost` `:722-761` (payload `:733-738`, notice `:739-746`, `fileWatcher.unwatch` `:725-727`) | `ext/src/extension/preview/PreviewPanel.ts` |
| lifecycle harness: local `CompileResult` `:26-31`, `h` `:47-52`, `vscode` mock `:54-156` (`showWarningMessage` `:131`, `workspace` `:134-147`, no `isTrusted`), `CompilationService` mock `:158-166`, `FileWatcher` mock `:168-173` (no `unwatch`), `okResult` `:186`, `openPanel` `:192` | `ext/src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts` |
| `host` schema `:163-167`; `hostControllers` / `hostFunctions` import from `@eligian/language/mcp` `:36-46`; output `host` `:484-488` | `cli/mcp/tools/project.ts` |
| `CodeFacts.host?` `:48`; `astFacts(program, file, root)` `:163` (host spread `:227-229`); `readCodeFacts` `:240`; `factAnswers(facts, round)` `:299` (H1 `:328-337`) | `cli/mcp/brief/adopt.ts` |
| `TREE_VERSION = 1` `:9`; `TEXT` `:256`; `pick` `:269`; `h1Lists` `:169`; `interface Definition` `:294-306`; H1 `:723-738` (`pick('need', 'analytics', 'charts', 'form-input', 'external-data', 'gestures', 'other')` `:730`); H2 `:739-747`; H3 `:748-756`; `TREE` (doc "The 63 template questions" `:842`, `since: 1` `:857`) `:843-859` | `cli/mcp/brief/tree.ts` |
| `evaluate` `:584`, `recordedTreeVersion` `:598` | `cli/mcp/brief/engine.ts` |
| doc "a host module: H1 (not `none`), H2, H3." `:10`; `'host-module': ['H1', 'H2', 'H3'],` `:69` | `cli/mcp/brief/scoped.ts` |
| `P6` with `since: 2`, `TREE_V2` | `cli/__tests__/__fixtures__/mcp/brief/tree-v2.ts:1-24` |
| `confirmBriefFixture` `:62`, `briefStateOf` `:116` | `cli/mcp/evals/brief-fixture.ts` |
| brief counts: `brief-tree.spec.ts:147-148`, `:175`, `:235-239`, `:328`; `brief-engine.spec.ts:243-254`, `tree versions (FR-018)` `:1850-1902`; `brief-values.spec.ts:24-25` (`CANONICAL`, H3 `:161`, order test `:197`); `brief-scoped.spec.ts:468-483`; `mcp-brief-adopt.spec.ts:536` (`TREE_VERSION` imported `:29`) | `cli/__tests__/` |
| `controllerCard(metadata, overlay?)` (description dropped for `do-not-use` `:126`) | `cli/mcp/knowledge/render.ts:100-128` |
| `ELIGIUS_LINT_RULES` (has `'E320'` `:18`) | `cli/mcp/knowledge/lint-rules.ts:7-23` |
| `'names every grammar keyword'` `:209`; cards / chunks cap `:260-268`; lint drift `:328-334` (`toEqual(['W111'])` `:332`); `brief-questions` `toHaveLength(63)` `:429`; `no code lacks an overlay` `:804`; `overlay bodies and cards ≤ 120 words` `:1256`; `host-modules-contract` ≤ 1500 `:1153`; `11 controller overlays` status table `:1163-1215` | `cli/__tests__/mcp-knowledge.spec.ts` |
| `test('is the 15 curated rules')` `:139-157`; controller card loop with `{ status, card: \`Overlay card of ${name}.\` }` `:86-104` | `cli/__tests__/mcp-render.spec.ts` |
| `generateKnowledge({ outDir })` in `beforeAll` | `cli/__tests__/mcp-docs.spec.ts:56-61` |
| `compileProbe` (throws on a compile error) `:231-243`; controllers section `## <Name>` + card fence + overlay body `:744-752`; `PROBE_ASSETS` `:87` | `packages/cli/scripts/generate-knowledge.ts` |
| probe layout: `#stage > #title, #panel > #box, #next` | `cli/mcp/knowledge/curriculum/probe-assets/probe-layout.html` |
| overlay format (front matter `code:`, one `**Cause:** … **Fix:** …` paragraph) | `cli/mcp/knowledge/curriculum/diagnostics/canvas-controller-in-timeline.md` |
| `IRenderer` / `TRendererClass` / `IEligiusResourceRegistrations.renderers` | `lm.d.mts:2100-2175`, `:2650-2725` |
| jsdom: `cssWidth = canvas.clientWidth` `ef.mjs:9505-9506`; off-box point not visible `:9289`; renderer without `setParameter` has no parameters `:9263`, `:9275`; `console.error` on a write to it `:16441-16444`, `:16504-16507`; `Container selector not found` `:13701-13703` | `ef.mjs` (plan C-1, C-13, C-16) |

---

## Group 1 — Spec amendments (sequential)

- [ ] **T001 Apply plan amendments A-1 to A-9 to spec.md (plan "Spec amendments required before tasks.md (gate)").**
  - Edit `specs/060-canvas-rendering/phase-3-host-renderers/spec.md` only, by string match. Copy each amendment's replacement text **verbatim** from plan.md's section "Spec amendments required before tasks.md (gate)" (`plan.md:78-95`):
    - **A-1** (SC-013, plan C-1): in SC-013's first bullet (`spec.md:290`) replace the clause "`project(anchor, out)` that writes a fixed visible point (`out.x = 10; out.y = 20; out.visible = true`, returns `true`)" with A-1's `(0, 0)` text.
    - **A-6** (SC-013, plan C-13): in the same bullet, right after the A-1 clause, insert A-6's `parameterNames = ['spin']` / `setParameter(name, value) {}` sentence.
    - **A-2** (FR-004, plan C-2): in FR-004 (`spec.md:132`) replace "`hostRenderers` and `HostModule.renderers` are exported from the package root like the others (`compiler/index.ts:171-172` exports `HostModule` and `hostModuleOf`)" with A-2's text. In "New components", the row "Renderer lookups" (`spec.md:392`) gets "(`hostRenderers` exported from `@eligian/language/mcp`)" in place of "(exported from the package root)".
    - **A-3** (FR-029, SC-027, plan C-4): FR-029's warning bullet (`spec.md:222`) gains A-3's open-set sentence and the message text; SC-027 (`spec.md:313`) gains A-3's open-set case.
    - **A-9** (FR-029, SC-027, plan C-11): FR-029 gains A-9's **Knowledge** bullet; SC-027 gains A-9's grep and word-count sentence.
    - **A-4** (SC-010, plan C-3): in SC-010's second bullet (`spec.md:274`) replace "a configuration (built in the test, not compiled) with `addControllerToElement` `{ systemName: 'CanvasController', renderer: 'Glob' }`" with A-4's text (`getControllerInstance` then `addControllerToElement`, `lint.mjs:4587-4591`).
    - **A-5** (FR-022, SC-019, plans C-5 and C-14): FR-022's last bullet (`spec.md:200`) becomes A-5's text, including its three sub-bullets (`tree-v2.ts`, the `tree versions (FR-018)` block, `mcp-brief-adopt.spec.ts:536`). SC-019 (`spec.md:308`) gains the same files and the "expected assertion edits" sentence.
    - **A-7** (FR-022, SC-019, plan C-15): FR-022 gains A-7's `SCOPE_IDS['host-module']` bullet; SC-019 gains A-7's `brief-scoped.spec.ts` sentence.
    - **A-8** (SC-014, plan C-16): in SC-014 (`spec.md:297`) replace "Following the file's `servedActions` pattern (`dev-server.spec.ts:308-327`: a `JSDOM` with `runScripts: 'outside-only'`, `pretendToBeVisual: true`, `stubMissingBrowserApis`, then `dom.window.eval` of the served `bundle.js`)" with A-8's text. Keep the rest of SC-014.
  - "Review notes" (`spec.md:424-427`) gains one bullet per amendment, each with the one-sentence reason from its plan correction: "A-1 (plan C-1)", "A-2 (plan C-2)", "A-3 (plan C-4)", "A-4 (plan C-3)", "A-5 (plan C-5, C-14)", "A-6 (plan C-13)", "A-7 (plan C-15)", "A-8 (plan C-16)", "A-9 (plan C-11)". The header `**Status**` (`spec.md:6`) becomes "Draft (plan stage; amendments A-1 to A-9 applied)".
  - Verify (all from the repo root, `S=specs/060-canvas-rendering/phase-3-host-renderers/spec.md`):
    - `grep -c "out.x = 10" $S` = 0;
    - `grep -c "out.x = 0; out.y = 0" $S` ≥ 1;
    - `grep -c "parameterNames = \['spin'\]" $S` ≥ 1;
    - `grep -c "@eligian/language/mcp" $S` ≥ 2;
    - `grep -c "lint.mjs:4587-4591" $S` ≥ 1;
    - `grep -c "TREE_VERSION + 1" $S` ≥ 2;
    - `grep -c "'H1', 'H2', 'H3', 'H4'" $S` ≥ 2;
    - `grep -c "Container selector not found" $S` ≥ 1;
    - `grep -c "unknown-parameter-target.md" $S` ≥ 2;
    - `grep -c "Projection target '<t>' is not declared by a CanvasController" $S` ≥ 1;
    - `grep -cE "A-[1-9] \(plan C-" $S` = 9.

## Group 2 — Goldens, recorded before any code change (parallel)

Both goldens pin today's output. They must exist before T017 (FR-014) and T026 (FR-028) change the code, and they are never regenerated afterwards (SC-012, SC-026; plan C-12, "Risks": "Goldens recorded after the change"). The recording scripts live in the session scratchpad and are not committed.

- [ ] **T002 [P] Entry-point goldens (SC-012 "byte-identical entry"; plan "Data and generation").**
  - Create `cli/__tests__/bundler/entry-point-golden-inputs.ts`:
    ```ts
    /**
     * Spec 060 phase 3 (SC-012): the fixed inputs of the entry-point goldens. Built once at
     * module load: buildConfig numbers ids from a module counter (config-fixtures.ts), so the
     * config must never be rebuilt inside a function or a test.
     */
    import type { IEngineConfiguration } from 'eligius';
    import { buildConfig } from './config-fixtures.js';

    export const ENTRY_POINT_GOLDEN_CONFIG: IEngineConfiguration = buildConfig({
      containerSelector: '#stage',
      initActions: [
        {
          name: 'init',
          startOperations: [
            { systemName: 'selectElement', operationData: { selector: '#stage' } },
            { systemName: 'getControllerInstance', operationData: { systemName: 'NavigationController' } },
            { systemName: 'addControllerToElement' },
          ],
        },
      ],
      actions: [],
      timelines: [
        {
          uri: 'main',
          type: 'animation',
          selector: '#stage',
          timelineActions: [
            {
              startTime: 0,
              endTime: 1,
              startOperations: [
                { systemName: 'selectElement', operationData: { selector: '#stage' } },
                { systemName: 'addClass', operationData: { className: 'on' } },
                { systemName: 'track', operationData: { eventName: 'x' } },
              ],
            },
          ],
        },
      ],
    });

    export const ENTRY_POINT_GOLDEN_OPERATIONS: string[] = [
      'selectElement', 'getControllerInstance', 'addControllerToElement', 'addClass', 'track',
    ];

    /** One host operation, controller and function; no renderers key (the tests add `renderers: []`). */
    export const ENTRY_POINT_GOLDEN_HOST = {
      path: './host.ts',
      operations: ['track'],
      controllers: ['Confetti'],
      functions: ['formatPrice'],
    };
    ```
    Leave `ENTRY_POINT_GOLDEN_HOST` without a type annotation (it must stay assignable to `HostModule` before T007 and is spread with `renderers: []` after it).
  - Recording script (scratchpad, not committed): `C:\Users\scab\AppData\Local\Temp\claude\s\619235740530\scratchpad\record-entry-goldens.mts`. It dynamically imports, through `pathToFileURL(...).href`, `F:/projects/eligius/eligian/packages/cli/src/bundler/runtime-bundler.ts` and `.../src/__tests__/bundler/entry-point-golden-inputs.ts`. It then writes, creating the directory, exactly these two strings:
    - `F:/projects/eligius/eligian/packages/cli/src/__tests__/bundler/__fixtures__/entry-point/no-host.golden.js` = `generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS)`;
    - `…/host-without-renderers.golden.js` = `generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS, ENTRY_POINT_GOLDEN_HOST)`.

    Write with `fs.writeFileSync(file, text)`: no added newline, no reformatting. Run it with `pnpm -C packages/cli exec tsx <script path>`.
  - Sanity: run the script a second time and confirm `git status --porcelain packages/cli/src/__tests__/bundler/__fixtures__` still lists the two files with unchanged content (`git diff --no-index` of a copy shows nothing). `host-without-renderers.golden.js` contains `import * as host from "./host.ts";` and `"track": host.operations?.["track"],`. Neither contains `renderers`.
  - Verify: `pnpm -C packages/cli exec vitest run src/__tests__/bundler/runtime-bundler.spec.ts` green (no code changed); `pnpm typecheck:tests` green.

- [ ] **T003 [P] Controller-card golden (SC-026 "byte-identical to a golden … recorded before the change").**
  - Recording script (scratchpad, not committed): `C:\Users\scab\AppData\Local\Temp\claude\s\619235740530\scratchpad\record-controller-cards.mts`. Through `pathToFileURL`, it imports `F:/projects/eligius/eligian/packages/language/src/mcp.ts` (`CONTROLLERS`) and `F:/projects/eligius/eligian/packages/cli/src/mcp/knowledge/render.ts` (`controllerCard`). For every controller of `CONTROLLERS` **except** `CanvasController` and `PinnedLabelController`, it builds `{ none: controllerCard(c), recommended: …, constrained: …, 'do-not-use': … }`. Each status card is `controllerCard(c, { status, card: \`Overlay card of ${c.name}.\` })`, the exact overlay shape of `cli/__tests__/mcp-render.spec.ts:94-96`. Keys are in `CONTROLLERS` order. The script writes `JSON.stringify(result, null, 2) + '\n'` to `F:/projects/eligius/eligian/packages/cli/src/__tests__/__fixtures__/controller-cards.golden.json`. Run it with `pnpm -C packages/cli exec tsx <script path>`.
  - Sanity: the JSON has 9 keys; `CanvasController` and `PinnedLabelController` are absent; every value has the four status keys. If `pnpm check` reformats the file, that is whitespace only; the test parses it.
  - Verify: `node -e "const g=require('./packages/cli/src/__tests__/__fixtures__/controller-cards.golden.json');console.log(Object.keys(g).length)"` prints `9`.

## Group 3 — Grammar and editor support (sequential)

- [ ] **T004 The `HostRenderer` rule; `renderer` as a name (FR-001, FR-002; SC-001, SC-002; plan §1).**
  - Failing tests first:
    - Create `lang/__tests__/host-renderers.spec.ts` with `describe('renderer declaration')` (`createTestContext()` in `beforeAll`), `it('parses alone and among the other kinds')` (SC-001). For each of `extensions "./h.ts" { renderer Globe }` and `extensions "./h.ts" { operation a() controller B() function c renderer Globe }`, followed by `\ntimeline "t" in "#s" using raf { at 0s..1s [ selectElement("#s") ] }`, `ctx.parse(source)` gives `parseResult.lexerErrors` and `parserErrors` of length 0. The `ExtensionsImport` (`AstUtils.streamAst(root).find(isExtensionsImport)`) has `declarations.map(d => d.$type)` equal to `['HostRenderer']` and `['HostOperation', 'HostController', 'HostFunction', 'HostRenderer']`, and the `HostRenderer` (found with `isHostRenderer` from `../generated/ast.js`) has `name === 'Globe'`.
    - In `lang/__tests__/keyword-identifiers.spec.ts` add `describe('renderer as a name')` right after `describe('init as a name')` (`:129-178`), with the same helpers (`program`, `parseOk`, `compiled`):
      - `test.each` with `[name, source]` rows:
        - `['action renderer called from a timeline', \`styles "./styles.css"\n    action renderer [ selectElement("#a") ]\n    timeline "t" in "#root" using raf { at 0s..1s renderer() }\`]`;
        - `['a parameter', program('action f(renderer) [ selectElement(renderer) ]')]`;
        - `['a const', program('const renderer = 1\naction f [ selectElement("#a") setOperationData({"v": @renderer}) ]')]`;
        - `['a for item', program('action f [ for (renderer in [1, 2]) { selectElement("#a") setOperationData({"v": @@renderer}) } ]')]`;
        - `['an object key', program('action f [ selectElement("#a") setOperationData({ renderer: 1 }) ]')]`;
        - `['a rendererOptions key', program('action f [ selectElement("#a") setOperationData({ rendererOptions: { renderer: 1 } }) ]')]`;
        - `['a chain segment', program('action f [ selectElement("#a") log($operationdata.renderer) ]')]`.

        Body: `const result = await compiled(source); expect(result.config).toBeDefined();` (as `:150-153`).
      - `test('a named import validates and compiles')`, a copy of `:155-177` with `renderer` for `init`: temp prefix `eligian-renderer-import-`, HTML `<p>renderer import</p>`, `toMatchObject({ $type: 'NamedImport', name: 'renderer' })`, `JSON.stringify(config.actions)` contains `<p>renderer import</p>` (plan C-17).
    - Run red: `pnpm -C packages/language exec vitest run src/__tests__/host-renderers.spec.ts src/__tests__/keyword-identifiers.spec.ts`. `host-renderers.spec.ts` fails because `isHostRenderer` does not exist. The `renderer as a name` cases **pass before the change**: `renderer` is a plain `ID` today. They are the regression guard.
  - Implement in `lang/eligian.langium` (plan §1):
    - `HostDeclaration:` (`:178-179`) becomes `HostOperation | HostController | HostFunction | HostRenderer;`;
    - after `HostFunction` (`:187-188`), add:
      ```
      /** A host renderer (spec 060 phase 3, H3): a class exported under `renderers`; no DSL parameters (its configuration is rendererOptions). */
      HostRenderer:
          'renderer' name=ActionName;
      ```
    - append `| 'renderer'` to `ActionName` (`:505`) and to `Identifier` (`:1020`);
    - in the comment above `Identifier`, name `renderer` among the contextual keywords;
    - in the `ExtensionsImport` doc comment (`:158-174`), show `renderer Globe` and name the `renderers` export.

    Then run `pnpm langium:generate` (it regenerates `lang/generated/ast.ts` and `grammar.ts`; never edit them). `RESERVED_KEYWORDS` ×2 and `NAME_RULES` are not touched (FR-002, D-2).
  - Verify: the red command green; `pnpm -C packages/language exec vitest run src/compiler/__tests__` green; `git status --porcelain packages/language/src/generated` lists `ast.ts` and `grammar.ts`; `grep -n "isHostRenderer" packages/language/src/generated/ast.ts` finds the guard.

- [ ] **T005 Formatter, TextMate and keyword completion of `renderer` (FR-003, SC-003; plan §2).**
  - Failing tests first:
    - `lang/lsp/__tests__/formatter.spec.ts`, after `test('init block: idempotent')` (`:193-199`):
      - `test('renderer declaration: one space')`: `(await formatSource('extensions "./h.ts" {\n  renderer    Globe\n}')).text` `toBe('extensions "./h.ts" {\n  renderer Globe\n}')`;
      - `test('renderer declaration: idempotent')`: `formatSource` of that output gives `changed === false` and the same text.
    - `lang/__tests__/textmate-grammar.spec.ts`, after `:148-152`, `test('renderer is a keyword before a name but not before (')`: `expect(scopeOf('renderer Globe', 'renderer')).toBe('storage.type.declaration.eligian')` and `expect(scopeOf('renderer()', 'renderer')).toBe('entity.name.function.eligian')`. The last assertion follows the `init()` precedent at `:151`; see deviation 2 in "How to read this list". The existing `describe('every keyword in eligian.langium is scoped')` also fails for `renderer` after T004.
    - `lang/__tests__/completion.spec.ts`: add `describe('renderer keyword (spec 060 phase 3)')` after `describe('init keyword (spec 060 phase 2)')` (`:372-…`), with the same `completion({ text, index, assert })` harness and a `rendererKeywordItems` filter (`CompletionItemKind.Keyword` and `label === 'renderer'`):
      - `it('offered in an extensions block')`: text `extensions "./h.ts" {\n  <|>\n}\ntimeline "t" in "#stage" using raf {\n  at 0s..1s [ selectElement("#a") ]\n}` → 1 item;
      - `it('not at an action name')`: text `action <|>` → 0 items.

      This case **passes before the change** (T004 added the keyword; `filterKeyword`, `lang/eligian-completion-provider.ts:99-105`, drops only `NAME_RULES` keywords). If it fails, the fix belongs in T004's grammar, not in `NAME_RULES`: record it under "Defects found".
    - Run red: `pnpm -C packages/language exec vitest run src/lsp/__tests__/formatter.spec.ts src/__tests__/textmate-grammar.spec.ts src/__tests__/completion.spec.ts`.
  - Implement:
    - `lang/lsp/format-rules.ts`: `'renderer'` in `SPACED_KEYWORDS` (`:45-…`, alphabetical position);
    - `packages/language/syntaxes/eligian.tmLanguage.json:127`: `(?:operation|controller|function|init|renderer)`; the guard `(?!\\s*\\()` stays.

    `packages/extension/syntaxes/` is a build copy (`packages/extension/package.json:303`) and is not edited.
  - Verify: the red command green.

- [ ] **T006 Keyword-growth and cheatsheet checks (roadmap §6; SC-002's last sentence; SC-003's last bullet).**
  - Run `pnpm build`, then:
    - `pnpm run check:examples` exits 0;
    - `pnpm run fmt:examples` exits 0;
    - `pnpm -C packages/language exec vitest run src/lsp/__tests__/formatter.spec.ts` is green (every language fixture still formats stably);
    - `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "names every grammar keyword"` is green (the generated `syntax-cheatsheet` lists `renderer`);
    - `grep -rnw renderer --include=*.eligian examples packages` finds no DSL name use (spec "Edge cases").

    A failure here is a grammar defect of T004: fix it there and record it under "Defects found".
  - Verify: all of the above exit 0.

## Group 4 — Lookups and lint (sequential)

- [ ] **T007 `hostRenderers`, `findHostRenderer`, `HostModule.renderers` (FR-004 as amended by A-2; SC-007; plan §3).**
  - Failing tests first, in `lang/compiler/__tests__/host-modules.spec.ts` (reuse the file's parse helper; read `:140-165` for it). The source is `extensions "./h.ts" { operation a() renderer Globe renderer Moon }\ntimeline "t" in "#s" using raf { at 0s..1s [ selectElement("#s") ] }`:
    - `it('hostModuleOf lists renderers')`: `hostModuleOf(program)` `toEqual({ path: './h.ts', operations: ['a'], controllers: [], functions: [], renderers: ['Globe', 'Moon'] })`;
    - `it('hostRenderers and findHostRenderer')`: `hostRenderers(program).map(r => r.name)` `toEqual(['Globe', 'Moon'])`, `findHostRenderer('Moon', program)?.name === 'Moon'`, and `findHostRenderer('Sun', program)` is `undefined`;
    - `it('the IR carries renderers')`: `(await Effect.runPromise(transformAST(program))).host` `toEqual` the same object.

    The existing expectation at `:159-164` gains `renderers: []`. Run red: `pnpm -C packages/language exec vitest run src/compiler/__tests__/host-modules.spec.ts` (`hostRenderers` is not exported).
  - Implement in `lang/compiler/operations/host-operations.ts` (plan §3):
    - `export function hostRenderers(context: AstNode | undefined): HostRenderer[]` = `(extensionsImportOf(context)?.declarations ?? []).filter(isHostRenderer)`, beside `hostFunctions` (`:48`);
    - `export function findHostRenderer(name: string, context: AstNode | undefined): HostRenderer | undefined`, beside `findHostController` (`:99`);
    - `readonly renderers: readonly string[]` in `HostModule` (`:107-113`), and `renderers: names(isHostRenderer)` in `hostModuleOf` (`:115-126`);
    - the file doc comment (`:1-8`) names renderers.

    `lang/mcp.ts:16` becomes `export { hostControllers, hostFunctions, hostRenderers } from './compiler/operations/host-operations.js';` (A-2). `hostSignature`'s `WeakMap` is not touched.
  - Every object literal typed `HostModule` gains `renderers` (FR-004):
    - `cli/__tests__/host-module.spec.ts:70` and `:129` (`renderers: []`);
    - `lang/compiler/__tests__/eligius-lint.spec.ts:60` (`renderers: []`).

    Then `pnpm -C packages/language build && pnpm typecheck && pnpm typecheck:tests` lists any other site: fix each by adding `renderers: []` (a test literal) or by spreading the declared host (a source site). Record any source site under "Defects found".
  - Verify: the red command green; `pnpm -C packages/language build`; `pnpm typecheck`; `pnpm typecheck:tests`; `pnpm -C packages/cli exec vitest run src/__tests__/host-module.spec.ts` green.

- [ ] **T008 Lint: `customRenderers`, `E320` left to the validator, `E320` out of the knowledge (FR-010, FR-011, FR-012; SC-010 as amended by A-4; plan §11, D-6).**
  - Failing tests first:
    - In `lang/compiler/__tests__/eligius-lint.spec.ts`, inside `describe('lintCompiledConfig (eligius/lint)')`:
      - `test('LINT_RULES_CHECKED_BY_ELIGIAN')`: `expect(LINT_RULES_CHECKED_BY_ELIGIAN).toEqual(['W111', 'E320'])`.
      - `test('E320 is left to the validator')` (A-4). Compile a trivial program with the file's pipeline (`:18-29`, which runs no validator) to get a valid `config` and its `map`. Build the test configuration from it: `{ ...config, initActions: [{ id: 'canvas-init', name: 'canvas', startOperations: [{ id: 'op-1', systemName: 'selectElement', operationData: { selector: '#stage' } }, { id: 'op-2', systemName: 'getControllerInstance', operationData: { systemName: 'CanvasController' } }, { id: 'op-3', systemName: 'addControllerToElement', operationData: { renderer: 'Glob' } }], endOperations: [] }] }` (cast to `IEngineConfiguration` as needed). Then:
        - the control `lintConfiguration(testConfig, { customRenderers: ['Globe'] }).filter(f => f.code === 'E320')` has length 1 (`import { lintConfiguration } from 'eligius/lint'`);
        - `lintCompiledConfig(testConfig, map, { path: './host.ts', operations: [], controllers: [], functions: [], renderers: ['Globe'] }).filter(f => f.rule === 'E320')` has length 0.
      - `test('a renderer used as an operation: E001')`: the same construction with a start operation `{ id: 'op-9', systemName: 'Globe' }` and `host.renderers = ['Globe']`. Exactly 1 finding has `rule === 'E001'`, and its `message` contains `is a renderer, not an operation`.
    - In `cli/__tests__/mcp-knowledge.spec.ts:332`, `toEqual(['W111'])` becomes `toEqual(['W111', 'E320'])`; the test title at `:328` reads "… minus LINT_RULES_CHECKED_BY_ELIGIAN". After the `fs.existsSync` imports it uses, add the assertion `expect(fs.existsSync(path.join(OVERLAYS_DIR, 'eligius-E320.md'))).toBe(false)` (`OVERLAYS_DIR` is the file's diagnostics overlay dir constant, used at `:808-810`).
    - In `cli/__tests__/mcp-render.spec.ts:139-157` the title becomes `'is the 14 curated rules'` and `'E320',` leaves the list (plan C-10).
    - Run red: `pnpm -C packages/language exec vitest run src/compiler/__tests__/eligius-lint.spec.ts`.
  - Implement:
    - `lang/compiler/eligius-lint.ts`: `LINT_RULES_CHECKED_BY_ELIGIAN: readonly string[] = ['W111', 'E320'];` (`:23`), with its comment naming D5 and FR-005 / FR-027 (the validator reports an undeclared renderer at its source); add `customRenderers: host?.renderers ?? [],` after `customFunctions` (`:45`). The two callers (`cli/check/lint.ts:17`, `ext/src/language/eligius-lint.ts:49`) are not edited (FR-012).
    - `cli/mcp/knowledge/lint-rules.ts`: drop `'E320',` (`:18`); the comment names `LINT_RULES_CHECKED_BY_ELIGIAN` (W111, E320) instead of "(W111)".
    - Delete `cli/mcp/knowledge/curriculum/diagnostics/eligius-E320.md` (`rm`; do not stage).
  - Verify: the red command green; `pnpm -C packages/language build && pnpm -C packages/cli build`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-render.spec.ts src/__tests__/mcp-knowledge.spec.ts` green (the whole file: the overlay, diagnostics and ranking checks must still pass with `E320` gone); `grep -rn "eligius-E320\|'E320'" packages/cli/src packages/language/src --include=*.ts --include=*.md` finds only `eligius-lint.ts`, `eligius-lint.spec.ts` and `mcp-knowledge.spec.ts`.

## Group 5 — Validators (sequential; all touch `eligian-validator.ts`, `host-renderers.spec.ts` or the validators)

- [ ] **T009 The three codes and their overlays (FR-025; SC-022; plan §17 "Codes", "Diagnostics").**
  - Failing test first: in `lang/__tests__/diagnostic-code-registry.spec.ts`, after `'canvas-controller-in-timeline',` (`:98`), add `// spec 060 phase 3`, `'unknown-renderer',`, `'renderer-not-literal',`, `'host-name-clash',`. Run red: `pnpm -C packages/language exec vitest run src/__tests__/diagnostic-code-registry.spec.ts` (the baseline-plus-new-codes test at `:291` fails: three missing).
  - Implement: in `lang/validators/codes.ts`, after `'canvas-controller-in-timeline': 'validator',` (`:155`), add a blank line, `// Validator codes added in spec 060 phase 3`, `'unknown-renderer': 'validator',`, `'renderer-not-literal': 'validator',`, `'host-name-clash': 'validator',`.
  - Overlays: three NEW files in `cli/mcp/knowledge/curriculum/diagnostics/`, in the format of `canvas-controller-in-timeline.md` (front matter `code: <code>`, one paragraph `**Cause:** … **Fix:** …`, body ≤ 120 words, `mcp-knowledge.spec.ts:1256`):
    - `unknown-renderer.md`:
      - Cause: an error. The renderer argument of `addController("CanvasController", …)` (the first after the controller name) names no `renderer` declared in the program's `extensions` import, or is `""`. It is also given on a program's library import entry when an imported library action, or an action it calls, attaches such a `CanvasController`. At runtime the attach would fail with "could not retrieve renderer".
      - Fix: correct the name (the message suggests one), or declare it (`extensions "./host.ts" { renderer Globe }`) and export it from the module (`export const renderers = { Globe }`).
    - `renderer-not-literal.md`:
      - Cause: an error. The renderer argument of a `CanvasController` is not a string literal (a constant, a parameter, an expression), so it can be neither checked against the declarations nor registered in the bundle.
      - Fix: write the declared name as a literal. A library action that receives the renderer as a parameter should attach the canvas in the program instead.
    - `host-name-clash.md`:
      - Cause: an error. Two declarations of different kinds in one `extensions` import share a name, or a renderer is named like an Eligius operation or controller (`CanvasController` and `PinnedLabelController` included). Eligius keeps one namespace for operations, controllers, functions and renderers and rejects the registration, even with `override`.
      - Fix: rename one declaration and its export in the host module.
  - Verify: `pnpm -C packages/language exec vitest run src/__tests__/diagnostic-code-registry.spec.ts` green; `pnpm -C packages/language build && pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "no code lacks an overlay|overlay bodies and cards"` green.

- [ ] **T010 H4(b) one namespace, H10 (FR-006, FR-007; SC-005, SC-006; plan §7).**
  - Failing tests first, in `lang/__tests__/host-renderers.spec.ts`. Use a helper `validate(decls)` that runs `ctx.parseAndValidate(\`extensions "./h.ts" { ${decls} }\ntimeline "t" in "#s" using raf { at 0s..1s [ selectElement("#s") ] }\`)`, asserts 0 lexer / parser errors, and returns the document. `byCode(doc, code)` filters `getErrors(doc)` by `codeOf` (the placement spec's helper shape). Without a `styles` import, selectors are not CSS-checked; if a "0 errors" case shows an unrelated error, fix the program text, not the assertion.
    - `describe('one namespace')`:
      - `it.each` over SC-005's eleven blocks: `renderer selectElement`, `renderer CanvasController`, `renderer PinnedLabelController`, `renderer LabelController`, `operation track() renderer track`, `controller Pulse() renderer Pulse`, `function fmt renderer fmt`, `renderer Pulse controller Pulse()`, `operation x() controller x()`, `operation x() function x`, `controller x() function x`. Each gives exactly 1 `host-name-clash`, and the error range starts at the **last** occurrence of the name in the block (`doc.textDocument.offsetAt(e.range.start) === source.lastIndexOf(<name>)`).
      - Messages: for `operation track() renderer track`, `"'track' is already declared as a host operation: names are unique across operations, controllers, functions and renderers"`; for `renderer selectElement`, `"'selectElement' is an Eligius operation: a renderer needs another name"`; for `renderer CanvasController`, `"'CanvasController' is an Eligius controller: a renderer needs another name"` (`toBe`).
      - `it.each([['operation x() operation x()', "Duplicate host operation 'x'"], ['renderer Globe renderer Globe', "Duplicate host renderer 'Globe'"]])('same kind: duplicate only')`: exactly 1 `duplicate_host_declaration` with that message, and 0 `host-name-clash`.
      - `it('different names: clean')`: `function Globe renderer Globe2` → `getErrors(doc)` empty.
      - `it('renderer alone: no exception')`: `await expect(validate('renderer Globe')).resolves.toBeDefined()` and `getErrors` empty.
      - `it('parameter duplicates still checked')`: `operation a(x, x) controller B(y, y) renderer Globe` → exactly 2 `duplicate_host_parameter`.
    - `describe('H10')`: `it.each(['controller CanvasController()', 'controller PinnedLabelController(target)'])('%s')` → exactly 1 `host_controller_builtin` each (passes before the change, FR-007).
    - Run red: `pnpm -C packages/language exec vitest run src/__tests__/host-renderers.spec.ts`. The clash cases fail; the renderer-only case crashes on `declaration.parameters` or reads the renderer as a function.
  - Implement in `lang/validators/extensions-validator.ts` (`:56-108`, plan §7). Use `type HostKind = 'operation' | 'controller' | 'function' | 'renderer'` and a `kindOf` with `isHostRenderer`. `seen` becomes `Map<string, HostKind>` keyed by **name**. In the loop:
    - same kind → the existing `duplicate_host_declaration` with `` `Duplicate host ${kind} '${name}'` ``;
    - another kind → `host-name-clash` with FR-006's cross-kind message;
    - otherwise `seen.set`;
    - the built-in checks for operations and controllers stay unchanged;
    - for a renderer with no earlier entry: `isBuiltInOperation(name)` → `host-name-clash` "'<name>' is an Eligius operation: a renderer needs another name", else `getController(name)` → "'<name>' is an Eligius controller: a renderer needs another name";
    - the parameter guard becomes `if (isHostOperation(declaration) || isHostController(declaration))`.

    Every report goes on `{ node: declaration, property: 'name', data: { code: diagnosticCode(…) } }`. The class doc comment names renderers and the one-namespace rule.
  - SC-005's repository check: `grep -rn -A6 "^extensions\|extensions \"" examples packages/language/src/starters/starters.ts packages/*/src/**/__fixtures__ --include=*.eligian --include=*.ts` and read every `extensions` block found. None may hold one name under two kinds. Record the command and its result in the task notes for compliance.
  - Verify: the red command green; `pnpm -C packages/language exec vitest run src/__tests__ -t "host_operation_builtin|host_controller_builtin|extensions"` green (the existing builtin cases still pass).

- [ ] **T011 H4(a) in programs, `RendererValidator.checkCanvasRenderer`; existing program texts declare their renderers (FR-005, FR-026; SC-004 program cases, SC-023; plan §5, deviation 4).**
  - Failing tests first, in `lang/__tests__/host-renderers.spec.ts`, `describe('CanvasController renderer')`. Programs: `extensions "./h.ts" { renderer Globe }` (formatted as the formatter lays it out, T005) + a timeline whose `at 0s..1s [ selectElement("#s") <call> ]` holds the call, unless the case names another placement. Codes via `codeOf`:
    - `it('declared: no error')`: `addController("CanvasController", "Globe")` → `getErrors` empty.
    - `it('misspelt: unknown-renderer with did-you-mean')`: `"Glob"`. Exactly 1 `unknown-renderer`; `doc.textDocument.getText(e.range) === '"Glob"'`; the message contains `Did you mean: Globe?`.
    - `it('empty literal')`: `""` → exactly 1 `unknown-renderer`.
    - `it('no extensions import: shows the declaration')`: no `extensions` line and `"Globe"` → exactly 1 `unknown-renderer` whose message contains `renderer Globe`.
    - `it.each([['const', 'const r = "Globe"\n', 'r'], ['action parameter', …]])('not a literal: %s')`. The const case is program-level `const r = "Globe"` with the call `addController("CanvasController", r)`. The parameter case is `action a(r) [ selectElement("#s") addController("CanvasController", r) ]` called as `a("Globe")`. Each gives exactly 1 `renderer-not-literal`, whose message is FR-005's text.
    - `it('LottieController is never checked')`: `addController("LottieController", "./a.json")` and `addController("LottieController", "./a.json", "Glob")` → 0 `unknown-renderer`, 0 `renderer-not-literal`.
    - `it('a library on its own')`: `ctx.parse('library lib\naction a [ selectElement("#s") addController("CanvasController", "Anything") ]', { documentUri: 'file:///host-renderers/lib-1.eligian', validation: true })` → 0 `unknown-renderer` in `document.diagnostics`. The same with `action a(r) [ selectElement("#s") addController("CanvasController", r) ]` (URI `lib-2`) → exactly 1 `renderer-not-literal`.
    - `it.each(['init', 'at', 'on enter', 'action body'])('checked in %s')`: the `"Glob"` call placed in `init [ … ]`, an `at` start list, `on enter [ … ]`, and an action body `action f [ … ]` called from an `at` block. Each gives exactly 1 `unknown-renderer`.
    - `it('no quick fix')`: the code actions over the `"Glob"` diagnostic, requested as in `lang/lsp/__tests__/timeline-symbols.spec.ts:145` with `context: { diagnostics: [thatDiagnostic] }`, contain no action whose `title` matches `/renderer|Change to/i` (Q6).
    - Run red: `pnpm -C packages/language exec vitest run src/__tests__/host-renderers.spec.ts`.
  - Implement:
    - NEW `lang/validators/operation-call/renderer-validator.ts` (plan §5):
      - `export function canvasRendererArgument(call: OperationCall): Expression | undefined`: `getOperationCallName(call) === 'addController'`, `isStringLiteral(call.args[0])`, `call.args[0].value === 'CanvasController'` → `call.args[1]`.
      - `export class RendererValidator extends BaseValidator` with `checkCanvasRenderer(operation, accept)`. No argument → return (left to `checkControllerCall`). Not a `StringLiteral` → `renderer-not-literal` at `{ node: operation, property: 'args', index: 1 }`, also in libraries. A literal in a library (`!this.getProgram(operation)`) → return. Otherwise, a non-empty name that `hostRenderers(operation)` declares → return; else `unknown-renderer` at the same position.
      - The message comes from a module function `unknownRendererMessage(name, declared, modulePath, where?)` that `checkLibraryRenderers` reuses in T012. It names the literal (or says the name is empty), lists the declared renderers or says none is declared and shows `extensions "<modulePath ?? './host.ts'>" { renderer <name> }`, and appends `Did you mean: <findSimilar(name, declared).join(', ')>?` when there are suggestions.
      - No code action (Q6).
    - `lang/validators/operation-call-validator.ts`: a `private readonly renderers: RendererValidator` (constructed in `:34-45`) and the forwarder `checkCanvasRenderer(operation, accept)`.
    - `lang/eligian-validator.ts`: `v.operationCall.checkCanvasRenderer, // spec 060 phase 3 FR-005` after `checkCanvasControllerPlacement` (`:183`).
  - FR-026 program texts. Each gains an `extensions "./h.ts" { renderer <Name> }` declaration for every renderer name it attaches, in formatter layout; **no `expect(` line changes**:
    - `lang/__tests__/canvas-controller-placement.spec.ts`: renderer `R`. Put the declaration in the `program()` helper (`:44-45`) and in every source written without it (`grep -n "CanvasController" <file>`). The `formatSource(...).changed === false` assertion (`:200`) requires the declaration in the formatter's layout.
    - `lang/__tests__/constant-list-completion.spec.ts:205` (`Globe`).
    - `lang/utils/__tests__/parameter-targets.spec.ts:68`, `:197` (`Globe`).
    - `lang/compiler/__tests__/frame-parameters-positional.spec.ts:110-112` (`Globe`).
    - `cli/__tests__/smoke-canvas.spec.ts`: `CANVAS_PROGRAM` (`Test2D`) and any other program in the file (`grep -n "CanvasController" <file>`, two calls today). The test-only `registrations` stay the way the renderer reaches the engine (FR-015). `smokeConfig` is called without `host`, so the module is not loaded.
    - `cli/mcp/knowledge/curriculum/controllers/CanvasController.md`: its probe (`:23-33`) gains `extensions "./host.ts" {\n  renderer Globe\n}` after the `layout` line (deviation 4).
    - `lang/__tests__/frame-parameter-validation.spec.ts`: `grep -n 'addController("CanvasController"' <file>` finds nothing today (deviation 5). Edit only if it finds a call.
    - Then run `grep -rln 'CanvasController' packages --include=*.spec.ts --include=*.eligian --include=*.md | grep -v node_modules | grep -v /dist/` and check every program text in the result.
  - Verify:
    - the red command green;
    - `pnpm -C packages/language exec vitest run src/__tests__/canvas-controller-placement.spec.ts src/__tests__/constant-list-completion.spec.ts src/utils/__tests__/parameter-targets.spec.ts src/compiler/__tests__/frame-parameters-positional.spec.ts src/__tests__/frame-parameter-validation.spec.ts` green;
    - `pnpm -C packages/language build && pnpm -C packages/cli build` (the probe compiles) and `pnpm -C packages/cli exec vitest run src/__tests__/smoke-canvas.spec.ts` green;
    - SC-023: `git diff -U0 -- <the FR-026 spec files> | grep -E "^-.*expect\("` prints nothing.

- [ ] **T012 H4(a) for libraries: `libraryRendererUses`, `checkLibraryRenderers` (FR-027; SC-025 language half, SC-004's library code-action case; plan §5, §6, C-8).**
  - Failing tests first:
    - NEW `lang/__tests__/host-renderers-library.spec.ts` (its own file: library documents share the workspace). `createTestContextWithMockFS()` in `beforeAll`, and a `setup(body, libraries)` helper copied from `frame-parameter-validation.spec.ts:43-55` with directory prefix `file:///host-renderers-lib-<n>`. `unknownRenderers(doc)` filters `getErrors(doc)` by code `unknown-renderer`. `LIB` is `library lib` with `action a [ selectElement("#s") addController("CanvasController", "Glob") ]`, `action ok [ … "Globe" ]` and `action unused [ … "Moon" ]`, formatted one statement per line. `HOST` is `extensions "./h.ts" { renderer Globe }` in formatter layout. `describe('library renderers from the importing program')`:
      - `it('misspelt in an imported action')`: `HOST` + `import { a } from "./lib.eligian"` + a timeline calling `a()`. Exactly 1 `unknown-renderer`; `program.textDocument.getText(e.range) === 'a'`; the message contains `Glob`, `'a'` and `Did you mean: Globe?`.
      - `it('declared: clean')`: `import { ok } …` → 0.
      - `it('an unreached action is not checked')`: `import { ok } …` gives no error naming `Moon`. `import { ok, unused } …` gives exactly 1, on the `unused` entry (range text `unused`), whose message contains `Moon`.
      - `it('reached through a second import entry')`: `import { ok, a } …` → exactly 1, range text `a`.
      - `it('transitive: on the outer entry')`: `inner.eligian` = `library inner` with `action deep [ selectElement("#s") addController("CanvasController", "Glob") ]`; `lib.eligian` imports `deep` and defines `action b [ deep() ]`; the program imports `b`. Exactly 1, range text `b`, message contains `deep` and `Glob`.
      - `it('no extensions import')`: `import { ok } …` without `HOST` → exactly 1, message contains `renderer Globe`.
      - `it('non-literal: only the library reports it')`: `action c(r) [ selectElement("#s") addController("CanvasController", r) ]` imported. The program has 0 `unknown-renderer` and 0 `renderer-not-literal`; the library document's `getErrors` has exactly 1 `renderer-not-literal`.
      - `it('import cycle terminates')`: `lib1.eligian` and `lib2.eligian` import each other, and `lib1` has `a` with `"Glob"`. The program importing `a` validates (the test completes) with exactly 1.
      - `it('one diagnostic per entry and name')`: an imported `a` that calls `deep()` twice → exactly 1 on `a`. A second case: two private callees that both use `"Glob"` → exactly 1.
      - `it('empty literal in a library action')`: `"" ` in the imported action → exactly 1.
      - `it('unresolved library contributes nothing')`: `import { a } from "./missing.eligian"` → 0 `unknown-renderer` and exactly 1 `import_file_not_found` (`lang/validators/import-validator.ts:126`).
      - `it('a library edit revalidates the program')`: start misspelt (1). Then `ctx.mockFs!.writeFile(libUri, <LIB with "Globe" in a>)`, `await ctx.services.shared.workspace.DocumentBuilder.update([URI.parse(libUri)], [])`, `program.diagnostics = await ctx.services.Eligian.validation.DocumentValidator.validateDocument(program)` → 0 (the pattern of `frame-parameter-validation.spec.ts:121-139`).
      - `it('no quick fix')`: the code actions over the program's `unknown-renderer` (the misspelt case) contain no title matching `/renderer|Change to/i`.
    - `describe('libraryRendererUses')`, through the public scope-provider method `(ctx.services.Eligian.references.ScopeProvider as EligianScopeProvider).getLibraryRendererUses(program.parseResult.value)`, mapped to `[u.entry.action.$refText, u.action.name, u.renderer, u.libraryPath]`:
      - `it('alias entries')`: `import { a as x } …` → `[['a', 'a', 'Glob', './lib.eligian']]`. If `$refText` holds the alias form, assert what the `ActionImport` grammar stores and note it.
      - `it('private callee inside the library')`: `private action deep [ … "Glob" ]` with `action a [ deep() ]` → `[['a', 'deep', 'Glob', './lib.eligian']]`.
    - Run red: `pnpm -C packages/language exec vitest run src/__tests__/host-renderers-library.spec.ts`.
  - Implement:
    - NEW `lang/utils/library-renderers.ts` (plan §6): `export interface LibraryRendererUse { libraryImport; entry; action; libraryPath; renderer }` and `export function libraryRendererUses(program: Program, resolveLibrary: LibraryResolver): readonly LibraryRendererUse[]`. The algorithm is plan §6's:
      - for each `getLibraryImportsOf(program)` with a `path`, resolve the library; for each `entry`, the public action named `entry.action.$refText` (the lookup rule of `resolveActionImport`, `lang/utils/action-scope.ts:85-101`);
      - a work list per entry with `visited: Set<ActionDefinition>`. For each action, `callables = getCallableActions(getActionScopeRoot(action)!, resolveLibrary)`. For each `OperationCall` of `AstUtils.streamAllContents(action)`: a `StringLiteral` from `canvasRendererArgument` is a use; else `findCallableAction(getOperationCallName(call), callables)` pushes its action;
      - `libraryPath = './' + UriUtils.relative(UriUtils.dirname(programUri), AstUtils.getDocument(action).uri)` unless it already starts with `.`;
      - the result is frozen. Pure; no module state; no output.
    - `lang/eligian-scope-provider.ts`: `private readonly libraryRenderersCache: WorkspaceCache<string, readonly LibraryRendererUse[]>`, built beside `:86`, and `public getLibraryRendererUses(program: Program): readonly LibraryRendererUse[]`, keyed by the program URI, the shape of `getDeclaredParameterTargets` (`:172-184`) with `libraryRendererUses(program, this.resolveLibrary)`.
    - `lang/validators/operation-call/renderer-validator.ts`: `checkLibraryRenderers(node: LibraryImport, accept)`. It acts only when `node.$container` is a `Program`. It takes the scope provider's uses with `u.libraryImport === node`; `declared = hostRenderers(program).map(r => r.name)`. For each use whose renderer is `""` or not declared, it reports one `unknown-renderer` on `{ node: use.entry }`, deduplicated by entry + name, with the message `unknownRendererMessage(name, declared, extensionsImportOf(program)?.path, \` in action '${use.action.name}' (${use.libraryPath})\`)`.
    - `lang/validators/import-validator.ts`: a `private readonly renderers = new RendererValidator(services)` (add a constructor that calls `super(services)` if the class has none; check `BaseValidator`'s constructor) and the forwarder `checkLibraryRenderers`. `lang/eligian-validator.ts`: `v.imports.checkLibraryRenderers, // spec 060 FR-027` at the end of `importChecks.LibraryImport` (`:132-138`, plan C-8).
  - Verify: the red command green; `pnpm -C packages/language exec vitest run src/__tests__/host-renderers.spec.ts src/__tests__/frame-parameter-validation.spec.ts src/__tests__/librar` green (the last argument is vitest's file-name filter: every `src/__tests__/librar*` spec); `pnpm effect:check:language` 0/0.

## Group 6 — IDE: completion, pinned label target, hover (sequential; T013 and T014 both edit `argument-value-completion.ts`)

- [ ] **T013 Renderer-name completion (FR-008; SC-008; plan §8).**
  - Failing test first: NEW `lang/__tests__/renderer-completion.spec.ts`, with the harness of `constant-list-completion.spec.ts:36-78` copied: `prepare` / `completeAt` / `insertedText`, URIs `file:///test/renderer-completion-<n>.eligian`. `DECL` is `extensions "./h.ts" { renderer Moon renderer Globe }` in formatter layout; `inInit(call)` is `${DECL}\ninit [\n  selectElement("#stage")\n  ${call}\n]\ntimeline "t" in "#stage" using raf {\n  at 0s..1s [ selectElement("#stage") ]\n}`; `atEnd(call)` is `${DECL}\ninit [\n  selectElement("#stage")\n  ${call}|` (the end of the file):
    - `it('quoted names at argument 1')`: `inInit('addController("CanvasController", |)')`. `items[0].label === 'Globe'`, `items[1].label === 'Moon'`, both `detail === 'renderer'`, and `insertedText(items[0]) === '"Globe"'`.
    - `it('inside a string')`: `addController("CanvasController", "|")` → the same two labels first, `insertedText === 'Globe'`.
    - `it('unterminated string at the end of the file')`: `atEnd('addController("CanvasController", "G')` → the same two unquoted items.
    - `it.each([['argument 2', 'addController("CanvasController", "Globe", |)'], ['LottieController', 'addController("LottieController", |)']])('none at %s')`: no item with `detail === 'renderer'`.
    - `it('no renderer declared')`: `inInit` without `DECL` → no `detail === 'renderer'` item.

    Run red: `pnpm -C packages/language exec vitest run src/__tests__/renderer-completion.spec.ts`.
  - Implement in `lang/completion/argument-value-completion.ts`:
    - `parameterTargetItems(names, inString, detail = 'parameter target')` (`:86-101`, the new optional third parameter feeds `detail`);
    - `export function rendererItemsAt(document: LangiumDocument, offset: number): CompletionItem[]`: `findActiveCall(document, offset)` with `activeParameter === 1`, `getOperationCallName(call) === 'addController'`, `args[0]` a `StringLiteral` equal to `'CanvasController'`; `names = hostRenderers(active.call).map(r => r.name)`; `[]` when empty; else `parameterTargetItems(names, endsInOpenString(text.slice(active.argumentStart, offset)), 'renderer')`.

    In `lang/eligian-completion-provider.ts:149-159`: `const targets = [...parameterTargetItemsAt(document, offset, this.services), ...rendererItemsAt(document, offset)];` (the two positions are disjoint). If `resolveStringLiteralCompletion` or `argumentValueCompletions` returns non-null first at these positions (`:140-147`), the test shows it: route the case through them and record it under "Defects found".
  - Verify: the red command green; `pnpm -C packages/language exec vitest run src/__tests__/constant-list-completion.spec.ts src/__tests__/frame-parameter-validation.spec.ts src/__tests__/completion.spec.ts` green.

- [ ] **T014 `PinnedLabelController`'s `target`: completion and warning (FR-029 as amended by A-3, A-9; SC-027; plan §4, §9, C-6).**
  - Failing tests first: NEW `lang/__tests__/pinned-label-target.spec.ts`. Completion uses T013's harness; the warning uses `createTestContextWithMockFS()` and a `setup` helper as in `frame-parameter-validation.spec.ts:43-55` (dir prefix `file:///pinned-target-<n>`). `CANVAS` is `extensions "./h.ts" { renderer Globe }` (formatter layout) plus `init [ selectElement("#stage") addController("CanvasController", "Globe", "scene") ]`. `targetWarnings(doc)` filters `getWarnings` by code `unknown-parameter-target`.
    - `describe('completion')`:
      - `it('CanvasController targets')`: at `addController("PinnedLabelController", |)` in a timeline `at` block → the first item has `label === 'scene'`, `detail === 'parameter target'` and `insertText === '"scene"'`;
      - `it('inside a string')`: `"|"` → `insertText === 'scene'`;
      - `it('not Lottie targets')`: with an added `selectElement("#stage") addController("LottieController", "./a.json", "anim")` → no item labelled `anim`;
      - `it('none declared')`: without the `CanvasController` → no `detail === 'parameter target'` item.
    - `describe('warning')`, with `addController("PinnedLabelController", <t>, [0, 0, 0])` after a `selectElement("#stage")`:
      - `it('declared: none')`: `"scene"` → 0;
      - `it('misspelt: did-you-mean')`: `"scen"` → exactly 1. `program.textDocument.getText(w.range) === '"scen"'`; the message contains `Did you mean: scene?` and `CanvasController`, and not `LottieController`;
      - `it('declared only by a LottieController')`: `"anim"` with the Lottie call and no Canvas `anim` → exactly 1;
      - `it('non-literal target: none')`: `const t = "x"` and `addController("PinnedLabelController", t, [0, 0, 0])` → 0;
      - `it.each([['constant CanvasController target', …], ['host controller', …]])('open set (%s): none')`. The first: `addController("CanvasController", "Globe", t)` with a program `const t = "scene"`, and `"scen"` → 0. The second: `extensions … { renderer Globe controller Pulse() }` with `selectElement("#stage") addController("Pulse")` attached, and `"scen"` → 0;
      - `it('a library on its own: none')`: `library lib` with an action holding the misspelt pinned call → 0 in the library document.
    - Run red: `pnpm -C packages/language exec vitest run src/__tests__/pinned-label-target.spec.ts`.
  - Implement:
    - `lang/utils/parameter-targets.ts`: `declaredParameterTargets(root, resolveLibrary, declaring: ReadonlySet<string> = DECLARING)`, replacing `DECLARING.has(controller.value)` (`:71`) with `declaring.has(controller.value)`, and `export const PROJECTION_DECLARING: ReadonlySet<string> = new Set(['CanvasController']);`. The host-controller and non-literal rules (`:76-84`) stay: that is A-3's open set. `DeclaredTargets` keeps its shape.
    - `lang/eligian-scope-provider.ts`: `private readonly projectionTargetsCache: WorkspaceCache<string, DeclaredTargets>` and `public getDeclaredProjectionTargets(node: AstNode): DeclaredTargets`, the body of `getDeclaredParameterTargets` (`:172-184`) with `declaredParameterTargets(root, this.resolveLibrary, PROJECTION_DECLARING)`.
    - `lang/validators/operation-call/frame-parameter-validator.ts`: `checkProjectionTarget(operation, accept)` (plan §9). It acts on `addController` with `args[0]` the literal `'PinnedLabelController'`, `args[1]` a `StringLiteral`, and `this.getProgram(operation)` set. `targets = scopeProvider.getDeclaredProjectionTargets(operation)`; `targets.open || names.includes(value)` → return. Otherwise a warning `unknown-parameter-target` at `{ node: operation, property: 'args', index: 1 }` with A-3's message: "Projection target '<t>' is not declared by a CanvasController in this program (declared: …)." / "(none is declared).", then the `findSimilar` did-you-mean, then the host sentence of `:254`.
    - `lang/validators/operation-call-validator.ts`: forwarder `checkProjectionTarget`. `lang/eligian-validator.ts`: `v.operationCall.checkProjectionTarget, // spec 060 phase 3 FR-029` right after `checkParameterTarget` (`:180`).
    - `lang/completion/argument-value-completion.ts` `parameterTargetItemsAt` (`:62-80`): keep the `activeParameter === 0` branch. Add a branch for `activeParameter === 1`, `addController`, `args[0]` the literal `'PinnedLabelController'`: `names = scopeProvider.getDeclaredProjectionTargets(active.call).names`, then the same `parameterTargetItems(names, inString)`.
    - `cli/mcp/knowledge/curriculum/diagnostics/unknown-parameter-target.md` (A-9): add "It is also given for `PinnedLabelController`'s `target` that no `CanvasController` declares." The body stays ≤ 120 words.
  - Regression: run every spec that uses `PinnedLabelController`: `pnpm -C packages/language exec vitest run src/__tests__/controller-validation.spec.ts src/__tests__/frame-parameter-validation.spec.ts src/__tests__/label-id-completion.spec.ts src/lsp/__tests__/signature-help-and-inlay-hints.spec.ts src/utils/__tests__/parameter-targets.spec.ts src/compiler/__tests__/frame-parameters-positional.spec.ts`. No `expect(` changes (plan C-6, SC-027). If a case that asserts "no warnings" now fails on the new warning, add a declaring `CanvasController` (and its `renderer` declaration) to that **program text** and record it under "Defects found".
  - Verify:
    - the red command green, and the regression command green;
    - `grep -c PinnedLabelController packages/cli/src/mcp/knowledge/curriculum/diagnostics/unknown-parameter-target.md` ≥ 1;
    - `pnpm -C packages/language build && pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "overlay bodies and cards"` green.

- [ ] **T015 Renderer hover (FR-009; SC-009; plan §10).**
  - Failing tests first: in `lang/__tests__/hover-provider.spec.ts` add `describe('renderer hover (spec 060 phase 3)')` after `describe('init keyword hover (spec 060 phase 2)')` (`:425-…`), with the same `hoverAt` shape. Make it return `undefined` when there is no hover, instead of `expect(hover).toBeDefined()`. The code is `extensions "./host.ts" { renderer Globe }` (formatter layout) + `init [ selectElement("#stage") addController("CanvasController", "Globe") ]` + a timeline:
    - `it('declared')`: hover inside `"Globe"` → the text contains `Globe`, `./host.ts`, `setup`, `render` and `dispose`;
    - `it('undeclared: no renderer hover')`: with `"Glob"` → `undefined`, or a text without `Host renderer`;
    - `it('controller name keeps its hover')`: hover inside `"CanvasController"` → defined, and the text contains `CanvasController`.

    Run red: `pnpm -C packages/language exec vitest run src/__tests__/hover-provider.spec.ts`.
  - Implement in `lang/hover/hover-builders.ts` `buildControllerHover` (`:187`), in the `paramIndex === 1` branch (`:246-…`): `controllerName === 'CanvasController'` → `const renderer = findHostRenderer(stringValue, operationCall); if (!renderer) return undefined;`. Otherwise build markdown with the file's builder: heading 3 with `renderer.name`; `` `Host renderer from \`${extensionsImportOf(operationCall)?.path ?? '?'}\`` ``; and the one-sentence contract constant from plan §10, "A class exported under `renderers` in the host module, with prototype methods `setup(context)`, `render(frame)` and `dispose()`; it is configured by `rendererOptions`, which reaches `setup` as `context.options`."
  - Verify: the red command green; `pnpm -C packages/language exec vitest run src/__tests__/hover-provider.spec.ts src/__tests__/label*.spec.ts` green.

## Group 7 — CLI runtimes (sequential)

Start the group with `pnpm -C packages/language build` (the CLI consumes the language build).

- [ ] **T016 `HostRegistrations.renderers` (FR-013, FR-015; SC-011; plan §12).**
  - Failing tests first, in `cli/__tests__/host-module.spec.ts` inside `describe('host modules in the CLI')` (`:44`):
    - `it('registrationsOf picks renderers')`: `class G {}`; `registrationsOf({ renderers: { Globe: G as never } }, { path: './h.ts', operations: [], controllers: [], functions: [], renderers: ['Globe'] })` → `registrations.renderers` `toEqual({ Globe: G })` and `missing` `toEqual([])`.
    - `it('a missing renderer export')`: `renderers: ['Globe', 'Moon']` with only `Globe` exported → `missing` `toEqual(['renderers.Moon'])`.
    - `it('smoke reports a missing renderer export')`: copy the structure of `it('a declared name the module does not export is reported')` (`:110-…`). Use a temp program declaring `renderer Moon` and attaching nothing (or attaching it in `init`), and a host module that exports `renderers = {}`. `compileFile` then `smokeConfig(config, map, { host, sourceDir })` gives exactly 1 problem with code `smoke-host-export-missing`, whose message ends with `does not export renderers.Moon`.

    Run red: `pnpm -C packages/cli exec vitest run src/__tests__/host-module.spec.ts`.
  - Implement in `cli/dev/host-module.ts`: `renderers: Record<string, never>` in `HostRegistrations` (`:14-18`); `pick`'s kind union gains `'renderers'`; `renderers: pick('renderers', host.renderers)` in `registrationsOf` (`:65-69`); the doc comments (`:1-6`, `:49`) name renderers. `smoke-runner.ts` needs no edit: `mergeRegistrations` already merges `renderers` (`RESOURCE_KINDS` `:423`), and `wrapHostOperations` spreads the other kinds (`:543`). If `pnpm typecheck` disagrees, adjust only the type and record it.
  - Verify: the red command green; `pnpm -C packages/cli exec vitest run src/__tests__/smoke-canvas.spec.ts src/__tests__/host-module.spec.ts` green; `pnpm effect:check:cli` 0/0.

- [ ] **T017 The bundle entry's `renderers` map (FR-014; SC-012 unit and golden parts; plan §13, C-7).**
  - Failing tests first, in `cli/__tests__/bundler/runtime-bundler.spec.ts`, `describe('renderers (spec 060 phase 3)')`, importing T002's inputs. `trimmed(entry)` is `entry.split('\n').map(l => l.trim())`:
    - `it('every declared renderer in createImporter')`: `generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS, { ...ENTRY_POINT_GOLDEN_HOST, renderers: ['Globe', 'Moon'] })`. `trimmed` contains `'renderers: {'`, `'"Globe": host.renderers?.["Globe"],'` and `'"Moon": host.renderers?.["Moon"],'`, and the `renderers: {` line comes after the `functions` line.
    - `it('canvas controllers from eligius/runtime, no LabelController')`: a `buildConfig` config whose init action has `getControllerInstance { systemName: 'CanvasController' }` + `addControllerToElement { renderer: 'Globe', target: 'g' }` and `getControllerInstance { systemName: 'PinnedLabelController' }` + `addControllerToElement { target: 'g', anchor: [0, 0, 0] }`. The `// Controllers` import line contains `CanvasController` and `PinnedLabelController` and not `LabelController,` (match with `/\bLabelController\b/` on a line with `PinnedLabelController` removed).
    - `it('no renderers: no key')`: `{ ...ENTRY_POINT_GOLDEN_HOST, renderers: [] }` → no trimmed line starts with `renderers:`.
    - `it.each([['no-host', undefined], ['host-without-renderers', { ...ENTRY_POINT_GOLDEN_HOST, renderers: [] }]])('entry equals the golden: %s')`: `generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS, host)` `toBe(readFileSync(path.join(__dirname, '__fixtures__', 'entry-point', \`${name}.golden.js\`), 'utf8').replace(/\r\n/g, '\n'))`. Use the file's `fileURLToPath(import.meta.url)` dirname if `__dirname` is not available.

    Run red: `pnpm -C packages/cli exec vitest run src/__tests__/bundler/runtime-bundler.spec.ts` (the first case fails; the goldens and the no-key case pass before the change, which is the point).
  - Implement in `cli/bundler/runtime-bundler.ts` `generateEntryPoint`: `const hostRenderers = host?.renderers ?? [];` beside `:168-170`, and in the importer list (`:226-231`), after `...map('functions', [], hostFunctions),`, add `...(hostRenderers.length > 0 ? map('renderers', [], hostRenderers) : []),` with plan §13's comment (every declared renderer; no key without one, so the entry is byte-identical). Nothing else changes; the controller imports already come from `extractUsedSystemEntries` (D-5).
  - Verify: the red command green, the golden cases included; `git status --porcelain packages/cli/src/__tests__/bundler/__fixtures__/entry-point` shows the two goldens unchanged since T002.

- [ ] **T018 The renderers fixture; a bundle and a `dev` build run it (FR-014, FR-016; SC-012 "runs", SC-014 as amended by A-8; plan C-16, deviation 3).**
  - Create the fixture dir `cli/__tests__/__fixtures__/renderers/`:
    - `layout.html`: `<div id="stage"></div>`;
    - `styles.css`: `#stage { width: 400px; height: 300px; }`;
    - `host.ts`:
      ```ts
      import type { IRendererContext } from 'eligius';

      const counters = globalThis as unknown as Record<string, number | undefined>;

      /** A 2D renderer that counts its setups on the window it runs in. */
      class Dots {
        contextType = '2d' as const;
        setup(_context: IRendererContext): void {
          counters.__dotsSetup = (counters.__dotsSetup ?? 0) + 1;
        }
        render(): void {}
        dispose(): void {}
      }

      export const renderers = { Dots };
      ```
    - `main.eligian` (formatter layout; `node packages/cli/bin/cli.js fmt --check` on it after the build):
      ```
      layout "./layout.html"
      styles "./styles.css"

      extensions "./host.ts" {
        renderer Dots
      }

      init [
        selectElement("#stage")
        addController("CanvasController", "Dots", "dots")
      ]

      timeline "main" in "#stage" using raf {
        at 0s..1s [
          selectElement("#stage")
        ]
      }
      ```
  - Failing tests first:
    - `cli/__tests__/bundler/bundle-runs.spec.ts`: a new `describe('a declared 2D renderer runs in the bundle (spec 060 phase 3)')`. `beforeAll`: `fs.cpSync` the fixture into a `mkdtempSync` dir; `createBundle(path.join(dir, 'main.eligian'), { outputDir, force: true })` as at `:58-66`; read `bundle.js` and `index.html`. `afterAll`: `rmSync`. Then `it('runs the renderer')`, the JSDOM of `:80-92` built from `index.html` minus `<script>` tags:
      - `stubMissingBrowserApis(window)`, then `installCanvasContexts(window)` (import from `../../smoke/canvas-contexts.js`), before `dom.window.eval(bundle)`;
      - dispatch `DOMContentLoaded` and `await (window as …).EligiusBundled.ready`;
      - assert `(window as unknown as { __dotsSetup?: number }).__dotsSetup === 1`, `window.document.querySelectorAll('#stage > canvas.eligius-canvas').length === 1`, and the collected virtual-console errors `toEqual([])`;
      - `await engine.destroy()` and `dom.window.close()` in `finally`. Timeout 30000.
    - `cli/__tests__/dev-server.spec.ts`: a new `describe('eligian dev runs a declared renderer (spec 060 phase 3)')`, modelled on `:1132-1185`:
      - `beforeAll`: `fs.cpSync` the `renderers` fixture into a temp dir, then `server = await startDevServer(entry, { port: 0, debounceMs: 50, log: line => lines.push(line) })` with the local `get(url)` helper. `afterAll`: `server.close()` and `rmSync`.
      - `it('the dev bundle runs a declared renderer')` (A-8): `page = (await get(server.url)).replace(/<script[\s\S]*?<\/script>/g, '')`. Build `new JSDOM(page, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole })` with a `VirtualConsole` that collects `error` and `jsdomError`. Then `stubMissingBrowserApis`, `installCanvasContexts`, and `dom.window.eval(await get(\`${server.url}bundle.js\`))`. Dispatch `DOMContentLoaded`, `await EligiusBundled.ready`, and assert `__dotsSetup === 1`, exactly one `#stage > canvas.eligius-canvas`, and no collected error. Destroy the engine and close the window in `finally`.
    - Run red: `pnpm -C packages/cli exec vitest run src/__tests__/bundler/bundle-runs.spec.ts src/__tests__/dev-server.spec.ts -t "renderer"`. Without T017 the bundle has no `renderers` map, so `ready` rejects ("could not retrieve renderer"). If T017 is already green, the cases may pass at once; that is expected (FR-016 needs no dev code).
  - Implement: nothing beyond T016 / T017 is expected (FR-016). If the dev build does not register the renderer, fix it in `cli/dev/` and record it under "Defects found".
  - Verify: the red command green; `pnpm typecheck:tests` (the fixture `host.ts` is type-checked by `packages/cli/tsconfig.test.json`); then `pnpm build` (Group 8 spawns the built CLI).

## Group 8 — CLI end-to-end specs (parallel; both create only new files)

Precondition: the `pnpm build` at the end of T018 ran after the last source change. Neither task rebuilds.

- [ ] **T019 [P] Smoke runs a canvas and a pinned label through the host module (FR-015; SC-013 as amended by A-1, A-6; plan C-1, C-13).**
  - Create the fixture dir `cli/__tests__/__fixtures__/renderers-smoke/`:
    - `layout.html`: `<div id="stage"><div id="pin">pin</div><div id="setup-count">0</div></div>`;
    - `styles.css`: `#stage { position: relative; width: 400px; height: 300px; }\n#pin {}\n#setup-count {}\n`;
    - `host.ts`: a 2D renderer `Dots`. Type its members after `IRenderer` in `lm.d.mts:2650-2725` (`IRendererContext`, the `project` `out` type); keep the methods on the prototype:
      - `contextType = '2d' as const`; `parameterNames = ['spin']` (A-6);
      - a module-level `let live = 0`;
      - `setup(context)` stores the context, does `live += 1`, and writes `String(live)` into `context.canvas.ownerDocument.getElementById('setup-count')` (not a global `document`: plan "Risks", jsdom globals);
      - `dispose()` does `live -= 1` and writes again;
      - `render() {}`;
      - `setParameter(_name, _value) {}` (A-6: without it every `animateParameter` write logs `console.error`, `ef.mjs:9275`, `:16441-16444`);
      - `project(_anchor, out) { out.x = 0; out.y = 0; out.visible = true; return true; }` (A-1: under jsdom the canvas is 0 × 0, `ef.mjs:9505-9506`, `:9289`);
      - `export const renderers = { Dots };`.
    - `main.eligian` (formatter layout):
      ```
      layout "./layout.html"
      styles "./styles.css"

      extensions "./host.ts" {
        renderer Dots
      }

      init [
        selectElement("#stage")
        addController("CanvasController", "Dots", "dots")
        selectElement("#pin")
        addController("PinnedLabelController", "dots", [0, 0, 0])
      ]

      timeline "main" in "#stage" using raf {
        at 0s..2s [
          animateParameter("dots", "spin", 0, 1)
        ]
      }
      ```
  - Failing test first: NEW `cli/__tests__/smoke-renderers.spec.ts`. `beforeAll`: `fs.cpSync` the fixture into a `mkdtempSync` dir, then `const { config, map, host } = await compileFile(path.join(dir, 'main.eligian'))`; `afterAll`: `rmSync`.
    - `it('canvas and pinned label through the host module')`: `steps: ScenarioStepResult[]`; `smokeConfig(config, map, { host, sourceDir: dir, scenario: { steps: [{ wait: 200 }, { snapshot: 'placed' }] }, listener: { step: s => steps.push(s) } })` (adjust the scenario literal to the `Scenario` type, `cli/smoke/scenario.ts:64-68`). Then:
      - `result.problems` `toEqual([])`;
      - `const snapshot = steps.find(s => s.label === 'placed')!.snapshot`;
      - `(snapshot['pin'] as ElementSnapshot).style` contains `translate(`, and `(snapshot['pin'] as ElementSnapshot).visible === true`;
      - `(snapshot['setup-count'] as ElementSnapshot).text === '1'`.

      Read `ScenarioStepResult` (`scenario.ts:87`) for the exact field names. **Not** the test-only `registrations`.
    - `it('also with determinism')`: the same `smokeConfig` with `{ host, sourceDir: dir, determinism: true }` → `problems` `toEqual([])`.
    - `it('the real entry: check and smoke exit 0')`: `spawnSync(process.execPath, [path.join(repoRoot, 'packages/cli/bin/cli.js'), 'check', main], { encoding: 'utf8' })` → `status === 0` and stdout has no diagnostic line (no `error` / `warning` with `main.eligian:`). The same with `smoke` → `status === 0`. Lint stays on (no `--no-lint`). Take `repoRoot` the way `package-bin.spec.ts` does.

    Run: `pnpm -C packages/cli exec vitest run src/__tests__/smoke-renderers.spec.ts`. The code is already in (T016); this pins it. A failure is a defect in T016 or the fixture: fix the cause, not the assertion, and record it.
  - Verify: the run green; `pnpm typecheck:tests` green; `node packages/cli/bin/cli.js fmt --check packages/cli/src/__tests__/__fixtures__/renderers-smoke/main.eligian` exits 0.

- [ ] **T020 [P] `eligian check` reports a library renderer at the program import (FR-027 CLI; SC-025's last sentence).**
  - Create the fixture dir `cli/__tests__/__fixtures__/renderers-library/`:
    - `layout.html` `<div id="s"></div>`;
    - `styles.css` `#s {}`;
    - `host.ts` exporting `renderers = { Globe: class { setup() {} render() {} dispose() {} } }`;
    - `lib.eligian`: `library lib` with `action a [ selectElement("#s") addController("CanvasController", "Glob") ]`, formatter layout;
    - `main.eligian`: `layout`, `styles`, `extensions "./host.ts" { renderer Globe }`, `import { a } from "./lib.eligian"`, and `timeline "t" in "#s" using raf { at 0s..1s a() }`, formatter layout.
  - Failing test first: NEW `cli/__tests__/check-renderers.spec.ts`, `it('eligian check reports the library renderer at the program import')`. `spawnSync(process.execPath, [<repoRoot>/packages/cli/bin/cli.js, 'check', <fixture>/main.eligian], { encoding: 'utf8' })` gives:
    - `status !== 0`;
    - stdout contains `unknown-renderer` and `main.eligian:<line>:<col>` of the `a` entry, computed from the fixture text (1-based line; the column of `a` inside `import { a }`; check `eligian check`'s location format in an existing check spec, `grep -rn "main.eligian:" packages/cli/src/__tests__/*check*.spec.ts`);
    - stdout does not contain `eligius-E320`.

    Run: `pnpm -C packages/cli exec vitest run src/__tests__/check-renderers.spec.ts`.
  - Verify: the run green.

## Group 9 — Preview (sequential)

Start the group with `pnpm -C packages/language build`.

- [ ] **T021 `HostPayload.renderers`, picked renderers, the stand-in renderer (FR-017; SC-015; plan §14).**
  - Failing tests first, in `ext/media/__tests__/host-registrations.spec.ts`. The `HOST` literal (`:8-13`) gains `renderers: []`. Inside `describe('host registrations')`:
    - `it('renderers are picked')`: `class Globe {}`, `hostRegistrations({ ...HOST, url: 'x', renderers: ['Globe'] }, async () => ({ operations: …, controllers: …, functions: …, renderers: { Globe } }))` → `.renderers` `toEqual({ Globe })` (supply the module's other exports as the file's existing "declared names" test does, `:27-43`).
    - `it('a missing renderer export rejects')`: `renderers: ['Globe', 'Moon']` with only `Globe` exported → `rejects.toThrow(/renderers\.Moon/)`.
    - `it('untrusted: a stand-in renderer')`: `const Stub = (stubRegistrations({ ...HOST, renderers: ['Globe'] }).renderers as Record<string, new () => { contextType: string; setup(): void }>).Globe`. Assert:
      - `Object.getOwnPropertyNames(Stub.prototype)` contains `setup`, `render` and `dispose`;
      - `new Stub().contextType === 'none'`;
      - with `vi.spyOn(console, 'info')`, `new Stub().setup()` calls it exactly once with a text containing `Globe` and `not trusted`.

    Run red: `pnpm -C packages/extension exec vitest run media/__tests__/host-registrations.spec.ts`.
  - Implement in `ext/media/host-registrations.ts`:
    - `readonly renderers: readonly string[]` in `HostPayload` (`:10-20`);
    - `pick`'s kind union gains `'renderers'`, and `renderers: pick('renderers', host.renderers)` joins the result (`:42-46`);
    - in `stubRegistrations`, `const renderers = Object.fromEntries(host.renderers.map(name => [name, class { contextType = 'none' as const; setup() { skipped(name); } render() {} dispose() {} }]))`, returned with the others (methods on the prototype, `lm.d.mts:2100-2108`; `'none'` creates no context; no `project`);
    - the doc comments (`:1-7`, `:54`) name renderers.
  - Verify: the red command green; `pnpm -C packages/extension exec vitest run media/__tests__` green.

- [ ] **T022 `PreviewPanel` passes renderers and names them in the notice; the webview passes them to the importer (FR-018, FR-019; SC-016 (a), (b); plan §14, C-9).**
  - Failing tests first:
    - (a) `ext/media/__tests__/preview-messages.spec.ts`:
      - harness (C-9): `h` gains `registrations: [] as unknown[]`; the mocked `class EligiusResourceImporter {}` (`:79`) becomes `class EligiusResourceImporter { constructor(registrations: unknown) { h.registrations.push(registrations); } }`; reset `h.registrations.length = 0` where the file resets `h`.
      - `test('a stub host with renderers reaches EligiusResourceImporter')`: send `initialize` with `payload: { config: { id: 'cfg' }, host: { path: './host.ts', stub: true, operations: [], controllers: [], functions: [], renderers: ['Globe'] } }`, wait as the file's other initialize tests do, then the last of `h.registrations` has `renderers.Globe` defined.
    - (b) `ext/src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts`:
      - harness (C-9): the local `CompileResult` (`:26-31`) gains `host?: { path: string; operations: string[]; controllers: string[]; functions: string[]; renderers: string[] }`; `h` gains `trusted: true as boolean` and `warnings: [] as string[]`; the `vscode` mock's `workspace` gains `get isTrusted() { return h.trusted; }`; `window.showWarningMessage` (`:131`) becomes `(text: string) => { h.warnings.push(text); return Promise.resolve(undefined); }`; the `FileWatcher` mock (`:168-173`) gains `unwatch(): void {}`.
      - `describe('host renderers (spec 060 phase 3)')`, `test('untrusted: payload renderers, stub, notice names renderers')`: set `h.trusted = false`, `h.warnings.length = 0` and `(PreviewPanel as unknown as { untrustedHostNoticeShown: boolean }).untrustedHostNoticeShown = false`. Open the panel (`openPanel`, `:192`) and resolve its pending compile with `{ ...okResult({ id: 'cfg' }), host: { path: './host.ts', operations: [], controllers: [], functions: [], renderers: ['Globe'] } }`, waiting the way the existing tests do (`:280-322`). The posted `initialize` message has `payload.host.renderers` `toEqual(['Globe'])` and `payload.host.stub === true`, and `h.warnings.some(w => w.includes('renderers'))` is true. Restore `h.trusted = true` in `finally`.
    - Run red: `pnpm -C packages/extension exec vitest run media/__tests__/preview-messages.spec.ts src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts`.
  - Implement in `ext/src/extension/preview/PreviewPanel.ts` `prepareHost`: the payload (`:733-738`) gains `renderers: host.renderers`; the notice (`:743`) reads "Eligian preview: the workspace is not trusted, so the host code of ${host.path} does not run (its operations, controllers and renderers do nothing). Trust the workspace to run it." `ext/media/preview.ts` is not edited (FR-019: `:136-137` already passes the registrations through).
  - Verify: the red command green; `pnpm -C packages/extension exec vitest run` green; `pnpm typecheck:tests` green.

## Group 10 — MCP: project tool and brief (sequential)

Start the group with `pnpm -C packages/language build`.

- [ ] **T023 `eligian_project` lists renderers (FR-020; SC-017; plan §15).**
  - Failing tests first, in `cli/__tests__/mcp-project.spec.ts`. The expectations at `:130` and `:148` gain `renderers: []`. Add:
    - `it('lists declared renderers')`: a project program with `extensions "./host.ts" { renderer Globe }` (use the file's project helper and its schema-decode check) → `program.host.renderers` `toEqual([{ name: 'Globe', parameters: [] }])`;
    - `it('no renderers: empty list')`: → `renderers` `toEqual([])`.

    Run red: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-project.spec.ts`.
  - Implement in `cli/mcp/tools/project.ts`: import `hostRenderers` from `@eligian/language/mcp` beside `hostControllers` (`:36-46`); the schema's `host` (`:163-167`) gains `renderers: Schema.Array(HostEntry)`; the output (`:484-488`) gains `renderers: hostRenderers(program).map(hostEntry)`. `hostEntry` already maps absent parameters to `[]` (`:429-444`); if its parameter type rejects a `HostRenderer`, widen it and record the change.
  - Verify: the red command green; `pnpm effect:check:cli` 0/0.

- [ ] **T024 The brief adoption reads renderers (FR-021; SC-018; plan §15).**
  - Failing tests first, in `cli/__tests__/mcp-brief-adopt.spec.ts`, with the file's `readCodeFacts` runner (`:98` pattern) and `factAnswers` (`:217` pattern):
    - `it('renderers become a canvas row')`: a program declaring `operation track()` and `renderer Globe`. `facts.host` contains `track` and `Globe`; `facts.renderers` `toEqual(['Globe'])`; `factAnswers(facts, 1).find(a => a.id === 'H1')?.value` `toEqual([{ need: 'canvas', detail: 'Globe' }, { need: 'other', detail: 'track' }])`.
    - `it('no renderer: no renderers key, H1 unchanged')`: `operation track()` and `function fmt`. `'renderers' in facts === false`, and H1 `toEqual([{ need: 'other', detail: 'track, fmt' }])`.

    Run red: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-brief-adopt.spec.ts`.
  - Implement in `cli/mcp/brief/adopt.ts`:
    - `CodeFacts` (`:32-58`) gains `readonly renderers?: readonly string[]` ("H1: the declared renderers; absent when there are none");
    - in the plain `astFacts` (`:163`), the spread at `:227-229` becomes plan §15's (host names include `...host.renderers`; `renderers` only when non-empty);
    - in `factAnswers` (`:299`), H1 (`:328-337`) becomes plan §15's: no `host` → `'none'`; else a `canvas` row first when `renderers` is present, then an `other` row with the non-renderer names, or with `'the extensions block'` when there are no names and no renderers.

    `readCodeFacts` is not edited (no Effect code change).
  - Verify: the red command green; `pnpm effect:check:cli` 0/0.

- [ ] **T025 The brief tree: H1 `canvas`, H4, `TREE_VERSION` 2, the host-module addition (FR-022 as amended by A-5, A-7; SC-019; plan §16, C-5, C-14, C-15; AGENTS.md checklist item 6).**
  - Failing tests first:
    - `cli/__tests__/brief-tree.spec.ts`:
      - `:147-148`: title "has 64 questions in P C S V I D L A H X R W of sizes 5 5 8 6 5 8 5 6 4 5 4 3" and `toBe(64)`;
      - `:175`: `expect(TREE_VERSION).toBe(2)`;
      - `:235-239`: becomes `it('H4 is since 2, every other since 1')`: for each `q`, `q.since ≤ TREE_VERSION` and `q.since === (q.id === 'H4' ? 2 : 1)`;
      - `:328`: "covers all 64 questions", with H4 added to its shape table (`TEXT`);
      - new `it('H4 applies only when H1 lists canvas')`: `H4.appliesWhen` on answer views with a `[{ need: 'canvas', detail: 'Globe' }]` H1 → true, `[{ need: 'analytics', detail: 'x' }]` → false (build the views the way the file's other `appliesWhen` tests do);
      - new `it('H1 offers canvas')`: `validateValue(questionOf(TREE, 'H1'), [{ need: 'canvas', detail: 'Globe' }]).ok === true`.
    - `cli/__tests__/brief-engine.spec.ts`:
      - `:243-254`: the comment says 64; `waiting: 50`; `toHaveLength(64)` (A-5);
      - the `tree versions (FR-018)` block (`:1850-1902`), per A-5: build the version-1 briefs with an explicit `treeVersion: 1` (a local `v1 = (answers) => ({ treeVersion: 1, answers, additions: [] })` and `withBasis(v1(COMPLETE_ANSWERS))` in place of `COMPLETE`, and the same for the `brief(...COMPLETE.answers, a('P6', …))` calls at `:1877`, `:1898`). Pass `TREE_VERSION + 1` as the current version to `recordedTreeVersion` (`:1889-1900`). The "keeps version 1" expectations (`:1852`, `:1880`, `:1888`, `:1895`) stay `1`; the "records the current version" ones (`:1889`, `:1890`, `:1897`, `:1900`) become `TREE_VERSION + 1`;
      - new `describe('tree version 2 (real TREE)')`, `it('a confirmed version-1 brief stays confirmed at version 1')`: with the real `TREE` and a confirmed version-1 brief (`confirmBriefFixture` / `briefStateOf`, `cli/mcp/evals/brief-fixture.ts:62`, `:116`, or a test-built `treeVersion: 1` brief whose H1 has no `canvas` row): `evaluate(TREE, brief, facts).state === 'confirmed'`, H4's instance is not applicable, and `recordedTreeVersion(TREE, brief, facts, TREE_VERSION) === 1`.
    - `cli/__tests__/brief-values.spec.ts`: the comment at `:24` says 64; `CANONICAL` gains `['H4', 'A rotating globe; the timeline drives spin from 0 to 1 over the first four seconds; labels on Amsterdam and Tokyo.']` right after H3 (`:161`; the order test at `:197` compares with `TREE`).
    - `cli/__tests__/brief-scoped.spec.ts:468-483` (A-7): the test is renamed "H1 rejects none; H2, H3, H4 present" and expects `['H1', 'H2', 'H3', 'H4']`. New `it('H4 follows a canvas row')`: `answered(tree, plain, [{ id: 'H1', value: [{ need: 'canvas', detail: 'Globe' }] }])` → `statusIn(tree, brief, 'H4', plain) === 'open'`; with the `analytics` row → `'not-applicable'`.
    - `cli/__tests__/mcp-brief-adopt.spec.ts:536`: `toMatch(new RegExp(\`^- tree: ${TREE_VERSION}\\n- scope: adopt$\`, 'm'))` (A-5).
    - `cli/__tests__/mcp-knowledge.spec.ts:429`: `toHaveLength(64)`.
    - `cli/__tests__/__fixtures__/mcp/brief/tree-v2.ts`: import `TREE_VERSION`; `P6.since` becomes `TREE_VERSION + 1`; the doc comment says "the tree after the current one" (A-5).
    - Run red: `pnpm -C packages/cli exec vitest run src/__tests__/brief-tree.spec.ts src/__tests__/brief-engine.spec.ts src/__tests__/brief-values.spec.ts src/__tests__/brief-scoped.spec.ts src/__tests__/mcp-brief-adopt.spec.ts`.
  - Implement:
    - `cli/mcp/brief/tree.ts` (plan §16):
      - `TREE_VERSION = 2` (`:9`);
      - `Definition` (`:294-306`) gains `readonly since?: number`; `TREE` maps `since: d.since ?? 1` (`:857`); the doc comment says 64 (`:842`);
      - H1 (`:723-738`): `pick('need', 'analytics', 'charts', 'form-input', 'external-data', 'gestures', 'canvas', 'other')`, and `title` / `ask` add "a drawn or 3D scene on a canvas";
      - H4 after H3 (`:748-756`), exactly as plan §16. `tree.ts` stays import-free.
    - `cli/mcp/brief/scoped.ts`: `'host-module': ['H1', 'H2', 'H3', 'H4'],` (`:69`); the doc at `:10` reads "a host module: H1 (not `none`), H2, H3, H4".
    - `brief-tool-tree-version.spec.ts` is not edited (C-14).
  - Verify:
    - the red command green;
    - `pnpm -C packages/cli exec vitest run src/__tests__/brief-tool-tree-version.spec.ts src/__tests__/brief-file.spec.ts src/__tests__/brief-gate.spec.ts src/__tests__/brief-signature.spec.ts` green, all unedited;
    - `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "brief-questions"` green;
    - `pnpm effect:check:cli` 0/0.

## Group 11 — Knowledge (sequential)

- [ ] **T026 `controllerCard`: the first paragraph for the two canvas controllers (FR-028; SC-026 card part; plan §17).**
  - Failing tests first, in `cli/__tests__/mcp-render.spec.ts`, `describe('controllers')`:
    - `test('canvas cards: first paragraph only')`: for `CanvasController` and `PinnedLabelController` (`CONTROLLERS.find`), with `card = controllerCard(c, { status: 'constrained', card: 'x.' })` and `[first, ...rest] = c.description.split(/\n\s*\n/)`: `card` contains `first`, and for every later paragraph `p` with `p.trim()` non-empty, `card` does not contain `p.trim()`.
    - `test('other cards equal the golden')`: `JSON.parse(readFileSync(<cli/__tests__/__fixtures__/controller-cards.golden.json>))`. For each key `name` and status `s` in it: `controllerCard(c)` for `none` and `controllerCard(c, { status: s, card: \`Overlay card of ${name}.\` })` otherwise, `toBe` the golden string. The key set equals every controller name except the two canvas ones.

    Run red: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-render.spec.ts` (the canvas test fails; the golden test passes before the change and must still pass after).
  - Implement in `cli/mcp/knowledge/render.ts` (`:100-128`): `const FIRST_PARAGRAPH_ONLY: ReadonlySet<string> = new Set(['CanvasController', 'PinnedLabelController']);` with a doc comment (FR-028: only these two, to keep the 6000-word `controllers` chunk). Then `const description = FIRST_PARAGRAPH_ONLY.has(metadata.name) ? metadata.description.split(/\n\s*\n/)[0] : metadata.description;` and use it in `['', description]` (`:126`). Update the function's doc comment.
  - Verify: the red command green.

- [ ] **T027 The canvas controller overlays become `constrained` (FR-023; SC-020, SC-026 chunk parts; plan §17).**
  - Failing tests first:
    - `cli/__tests__/mcp-knowledge.spec.ts` `'11 controller overlays …'` (`:1163-1215`): `CanvasController: 'constrained'`, `PinnedLabelController: 'constrained'`. In the same loop, for these two names, the body matches `/extensions "\.\/host\.ts" \{\s*renderer /` (a `renderer ` inside an `extensions` block).
    - New `it('canvas sections ≤ 600 words without the description')`. Split `read('generated/controllers.md')` at its `## <Name>` headings (as `:1205-1213` do). For `CanvasController` and `PinnedLabelController`, remove from the section every line that is a line of `getController(name)!.description.split(/\n\s*\n/)[0]` (import `getController` / `CONTROLLERS` from `@eligian/language/mcp` as the file does). `wordCount` of the rest is ≤ 600. Also, the `controllers` entry's words in `index.json` are ≤ 6000, and the cap constant at `:266` is unchanged.
    - `cli/__tests__/mcp-docs.spec.ts`: `it('controllers body has STATUS: constrained for both')`. `call({ ids: ['controllers'] })` (the file's call helper) returns the body, not an omission for size. Its `## CanvasController` and `## PinnedLabelController` sections each contain the line `STATUS: constrained`.
    - Run red after `pnpm -C packages/cli build`: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-docs.spec.ts -t "controller"`.
  - Implement (rewrite both files; front matter `controller:`, `status: constrained`, `card:` ≤ 120 words):
    - `cli/mcp/knowledge/curriculum/controllers/CanvasController.md`:
      - card: "Draws a host renderer class on a canvas in the selected element. Needs `renderer Name` in the program's `extensions` import and `export const renderers = { Name }` in the module; attach it in `init`. …";
      - **Call**: the positional order `renderer, target, rendererOptions, maxPixelRatio, renderWhenHidden` (hand-off H2);
      - **Requires**: the declaration and the export, `init` as the place (once per engine; the engine waits for `setup`), a CSS width and height on the element;
      - **Pitfalls**: about 16 live WebGL contexts per browser; `rendererOptions` reaches `setup` as `context.options`; `animateParameter` targets need `parameterNames` / `setParameter` on the renderer;
      - one probe (plan §17): `styles "./probe.css"`, `layout "./probe-layout.html"`, `extensions "./host.ts" {\n  renderer Globe\n}`, `init [ selectElement("#panel") addController("CanvasController", "Globe", "globe", { speed: 2 }) ]`, `timeline "Canvas" in "#stage" using raf { at 0s..4s [ animateParameter("globe", "spin", 0, 1) ] }`, all in formatter layout.
    - `cli/mcp/knowledge/curriculum/controllers/PinnedLabelController.md`:
      - card: pins a DOM label to a point that a `CanvasController`'s renderer projects; needs a declared renderer with `project`;
      - **Call**: `target, anchor, translationKey`;
      - **Requires**: a `CanvasController` with that `target` (the editor completes and checks it), the label a descendant of the canvas element with no positioned element in between, offsets in CSS margins, `project(anchor, out)` on the renderer;
      - **Pitfalls**: a point the renderer reports not visible hides the label;
      - the probe is the CanvasController probe plus `selectElement("#box") addController("PinnedLabelController", "globe", [0, 0, 0])` in `init` (`#box` is inside `#panel` in `probe-layout.html`).

    Keep each section ≤ 600 words without the description, measured by the new test after the build.
  - Verify:
    - `pnpm -C packages/cli build` (both probes compile; `generate-knowledge.ts:231-243` throws otherwise);
    - `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-docs.spec.ts src/__tests__/mcp-render.spec.ts` green;
    - `wc -w` of each canvas section in `packages/cli/dist/docs/generated/controllers.md` is noted in the task notes for compliance.

- [ ] **T028 The renderer contract in `host-modules-contract` (FR-024; SC-021; plan §17).**
  - Edit `cli/mcp/knowledge/curriculum/host-modules-contract.md`:
    - `renderer Globe` in the declaration example block (`:20-26`);
    - `export const renderers = { Globe: class { … } };` in the exports block (`:30-34`), with the sentence "The module exports four objects";
    - a `## Renderers` section before `## Checking it` (`:90`), with the `IRenderer` contract (`lm.d.mts:2650-2725`): constructed with the eventbus; prototype `setup(context)` awaited (may return a Promise; no timeout); `render(frame)` synchronous; `dispose()`; arrow-function fields rejected; optional `contextType` (default `'webgl2'`; `'2d'`; `'none'` for libraries that create their own context), `continuous`, `parameterNames`, `setParameter(name, value)`, `resize(size)`, and `project(anchor, out)` for pinned labels;
    - the call `addController("CanvasController", "Globe", "globe", { … })` in `init`, with `rendererOptions` reaching `setup` as `context.options`;
    - the checks: `unknown-renderer` in `eligian_check`, `renderers` in `eligian_project`, `smoke-host-export-missing` for a missing export, and `eligian_smoke` running a 2D renderer on stand-in contexts.

    The chunk stays ≤ 1500 words (`mcp-knowledge.spec.ts:1153`); the card is unchanged.
  - Verify:
    - `grep -n "renderer Globe" packages/cli/src/mcp/knowledge/curriculum/host-modules-contract.md` and `grep -n "export const renderers" …` each find a line;
    - `awk '/^## Renderers/,/^## Checking it/' … | grep -c -E "setup|render|dispose|contextType|project"` ≥ 5, each word present at least once;
    - `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts` green.

## Group 12 — Integration (sequential)

- [ ] **T029 CHANGELOG `Unreleased` entry (plan open question 1, recommended; phases 1 and 2 wrote theirs in their own phase, `CHANGELOG.md:11-14`).**
  - In `CHANGELOG.md` `## Unreleased`:
    - under `### Added`, after the phase 2 lines (`:12-14`), add one entry. **Host renderers (spec 060 phase 3):** `extensions "./host.ts" { renderer Globe }` declares a renderer class exported under `renderers`. A `CanvasController`'s renderer must be a declared string literal (`unknown-renderer`, `renderer-not-literal`, also checked through library imports), completed and hovered. `PinnedLabelController`'s target completes and checks the program's `CanvasController` targets. Renderers are registered in `eligian compile --bundle`, `eligian dev`, `eligian smoke` and the preview (a stand-in that draws nothing in an untrusted workspace). `eligian_project` lists them, the brief asks about a canvas (tree version 2), and the canvas controllers are `constrained` in `eligian_operations`. `renderer` stays usable as a name.
    - under `### Changed`, add one entry: every name clash between declarations of different kinds in one `extensions` import (and a renderer named like an Eligius operation or controller) is now the error `host-name-clash`, where Eligius rejected it at registration before. A host controller named `CanvasController` or `PinnedLabelController` is `host_controller_builtin`.
    - in the existing Eligius 4.4.0 entry (`:19`), the sentence "They compile, but a `CanvasController` cannot work from Eligian yet: … marks both canvas controllers `do-not-use`." is no longer true. Change it to say that phase 3 added renderer declarations, keeping the rest of the entry.

    No README, LANGUAGE_SPEC, example or AGENTS.md edit: phase 5 owns them (spec "Non-goals"), and roadmap §4 phase 3 lists no AGENTS.md change. Checklist item 6 is T025.
  - Verify: `grep -c "host-name-clash" CHANGELOG.md` ≥ 1; `grep -c "cannot work from Eligian yet" CHANGELOG.md` = 0; `pnpm -C packages/extension run build:prepare` copies it without error (`packages/extension/package.json:303`).

- [ ] **T030 Full gates (SC-024; the phase exit "as phase 1, plus a bundle, a `dev` build, a smoke run and a preview").**
  - Run, from the repo root, each exiting 0:
    - `pnpm build`;
    - `pnpm typecheck` and `pnpm typecheck:tests`;
    - `pnpm check` (0 errors / 0 warnings) and `pnpm run ci`;
    - `pnpm test`;
    - `pnpm effect:check` (0 errors / 0 warnings);
    - `pnpm run check:examples`, `pnpm run fmt:examples` and `pnpm run smoke:examples`;
    - `pnpm test:coverage:ci`: the `packages/language` thresholds (lines 79.8, functions 80, branches 69.9) and the cli ones pass, with no threshold lowered.
  - A coverage shortfall in `packages/language` gets tests for the uncovered branches of T010 to T015's new code (plan "Risks": coverage), not a threshold change.
  - SC-023: `git diff -U0 -- packages/language/src/__tests__/canvas-controller-placement.spec.ts packages/language/src/__tests__/constant-list-completion.spec.ts packages/language/src/utils/__tests__/parameter-targets.spec.ts packages/language/src/compiler/__tests__/frame-parameters-positional.spec.ts packages/cli/src/__tests__/smoke-canvas.spec.ts | grep -E "^-.*expect\("` prints nothing.
  - Goldens untouched: the golden cases of T017 (`runtime-bundler.spec.ts`, "entry equals the golden") and T026 (`mcp-render.spec.ts`, "other cards equal the golden") are green in `pnpm test`, and no task after T002 / T003 wrote to `packages/cli/src/__tests__/bundler/__fixtures__/entry-point/` or `controller-cards.golden.json`.
  - `compliance.md` is written by the build stage's compliance step, not by a task. SC-016 (c) is the one criterion it may record as `pending user`, with the steps of spec SC-016 (c) on the `cli/__tests__/__fixtures__/renderers/` fixture (R-5, Q4).
  - Verify: every command above exits 0; record any failure and its fix under "Defects found".

## Defects found

<!-- Triage notes the gates add during the build stage: task, symptom, cause, fix, and the FR / SC it touches. -->

- Build ruling (T002, 2026-12-20): the root `.gitignore` ignores `*.js`, so the two entry-point goldens were invisible to git. Ruled (a): `.gitignore` gains `!/packages/cli/src/__tests__/bundler/__fixtures__/entry-point/*.golden.js` right after `*.js`; the recorded goldens keep their names and content. T002 is done once `git status --porcelain` lists the `entry-point/` folder (it now does).

- Build ruling (T006, 2026-12-20): T004's `HostRenderer` (no parameters, FR-001) breaks the build at `extensions-validator.ts`'s parameter guard until T010. Ruled (a): the guard change moves into T004 now (`if (isHostOperation(declaration) || isHostController(declaration))`, the unused `isHostFunction` import dropped); `pnpm build` is green and the host-declaration specs pass (5 files, 171 tests). T010 keeps the one-namespace work and re-imports `isHostFunction` if it needs it. Defect: T004/T010 ordering.

- T030 gate (2026-12-21), task T007: `pnpm test` failed in `lang/__tests__/mcp-entry.spec.ts` > "exports exactly the list": `@eligian/language/mcp` now exports `hostRenderers` (FR-004 / A-2, `lang/mcp.ts:16-20`), and the exact-list expectation was not updated. Fix: `'hostRenderers'` added to the sorted list between `'hostFunctions'` and `'interactionActionName'`; no other line changed. FR-004.

- T030 gate (2026-12-21), task T023: `pnpm test` failed in `cli/__tests__/mcp-server.spec.ts` > "tools/list matches the Phase 3 snapshot": `eligian_project`'s output schema gained `host.renderers` (FR-020), and the file snapshot `cli/__tests__/__snapshots__/tools-list-phase3.json.snap` still had the old schema. Fix: that one test was run with `-u` (`vitest run src/__tests__/mcp-server.spec.ts -t "tools/list matches the Phase 3 snapshot" -u`). The snapshot diff (+40 / -1) is only the `renderers` property (`Schema.Array(HostEntry)`, the same shape as `functions`) and `"renderers"` in `host.required`. Nothing else in the tool surface changed. FR-020, SC-017.
