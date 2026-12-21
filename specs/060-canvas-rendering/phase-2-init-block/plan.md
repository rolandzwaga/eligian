# Implementation Plan: canvas rendering, Phase 2: the `init` block

**Branch**: `chore/eligius-4.4.0` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/060-canvas-rendering/phase-2-init-block/spec.md` (reviewed, clarified 2026-12-20: Q1–Q8), roadmap §3 (D1, D2, D6 + amendment, D7) and §4 phase 2, the Eligius hand-off `../eligius/specs/008-webgl-support/eligian-handoff.md` (H3a, H4(e)).

Every claim about existing code below was checked on 2026-12-20 with typegraph (`ts_module_exports`, `ts_type_info`) or with Grep / Read, and is cited as `file:line`. Paths are relative to `packages/<pkg>/src/` unless they start with `packages/`, `examples/` or the repo root. Eligius runtime behaviour is cited from the installed bundle `node_modules/eligius/dist/engine-factory-021f1589.mjs` (eligius **4.4.1**, `node_modules/eligius/package.json:4`), shortened to `ef.mjs`; `../eligius/src` was read for reference only.

## Summary

Phase 2 adds one grammar rule and threads it through every consumer that already exists for its two models, the `on enter` / `on leave` lifecycle blocks (one scope, two lists, a retagged origin) and the `init-globaldata` init action (an entry of `initActions`, mapped with `kind: 'init'`):

1. **Grammar** (`eligian.langium`): `InitBlock` as a `ProgramElement`; `'init'` in `ActionName` and `Identifier` (FR-001, FR-002). `pnpm langium:generate`.
2. **Compiler**: a new `transformInitBlock` (a sibling of `transformLifecycle`), appended to `initActions` after `init-globaldata`; `'init'` in `OPERATION_ORIGINS` and `ORIGIN_RULES` (FR-007–FR-010, FR-012). No change to the source map or the Eligian map builder.
3. **Validation**: `checkSingleInitBlock` (program group), `checkControlFlowPairingInInit` (action group), the `InitBlock` walk in `OperationDataflow.analyzeDocument`, and the D7 check `checkCanvasControllerPlacement` (operation-call group). The D7 owner walk and D6's existing walk share one extracted helper (FR-003, FR-005, FR-006, FR-011, FR-024).
4. **IDE**: outline, formatter, completion context, hover, TextMate; the *Move to init* quick fix (FR-014–FR-018, FR-025).
5. **Runtime errors**: `locateInitFailure` in `eligian-map.ts`, used by smoke, the preview and `eligian dev` (FR-019–FR-023).
6. **Reach**: two diagnostic overlays, the `map-program-and-config` chunk, LANGUAGE_SPEC, the tour beat, CHANGELOG (FR-026–FR-031). Brief tree unchanged (FR-028).

Two spec texts cannot be met as written (C-1, C-2 below), one SC check cannot be read against the file as written (C-12), and one preview path is outside FR-021's text (C-11). Spec amendments A-1 to A-4 fix them **before tasks.md** (gate section).

## Technical context

**Language/Version**: TypeScript 7 (`tsc` = tsgo), ES2020 lib (no `Array#at`), Node ≥ 20.
**Primary dependencies**: Langium (grammar, `AstUtils`, `CstUtils`, `GrammarAST`), Effect v4 (the compiler), `eligius@4.4.1`, jsdom (smoke), Vitest, Biome. No new dependency.
**Storage**: none new. `eligian dev` keeps writing `.eligian/dev-errors.json` (shape unchanged).
**Testing**: Vitest per package; language helpers `createTestContext()`, `getErrors()`, `getWarnings()` (`__tests__/test-helpers.ts`); compiler tests through `Effect.runPromise(transformAST(...))` / `compile(...)`; smoke through `compileFile` + `smokeConfig` as `cli/src/__tests__/smoke-canvas.spec.ts:1-80` does.
**Target platform**: Windows and Linux (CI is Linux). The CLI (Node), the VS Code extension host and webview (browser), the `eligian dev` page (browser).
**Effect**: `transformInitBlock` is new Effect code (`Effect.gen`, `Effect.fail` with the existing tagged `TransformError`, `errors/compiler-errors.ts:135-141`). `pnpm effect:check:language` must report 0/0. No CLI Effect code changes.
**Constraints**: no stdout write outside MCP frames; `smoke-runner.ts` is in `eligian mcp`'s static graph (phase 1 plan, "Build integration"), so the new smoke module is declarations only. Coverage thresholds of `packages/language` (lines 79.8 / functions 80 / branches 69.9) must not drop.

## Constitution check

| Principle | Status |
|---|---|
| I Simplicity first | One grammar rule, one transformer function, one locator function, one validator class, one quick-fix module, one small smoke helper module. Every other change is an edit of an existing function. No new DI service, no new MCP tool, no new chunk. |
| II / V / XX / XXV Testing, TDD | Every FR has a failing-first spec (Test plan); `specs/TESTING_GUIDE.md` templates; `createTestContext()` in `beforeAll`. The SC-012 golden check runs before and after the grammar change. |
| III / XVII Effect | `transformInitBlock` follows `transformLifecycle` (`compiler/transformers/timeline-transformer.ts:238-284`): `Effect.gen`, `yield*`, `Effect.fail({ _tag: 'TransformError', … })`, no throw. `pnpm effect:check:language` in the gates. |
| IV Clear errors | `duplicate-init-block` and `canvas-controller-in-timeline` name the construct, the reason and the fix (FR-003, FR-024). |
| VI / VII Immutability | The transformer builds new arrays; the retag maps to new objects (as `transformLifecycle` does, `:272-275`). |
| IX Grammar | One rule, two keyword-tolerant additions, the comment updated; `generated/` only through `pnpm langium:generate`. |
| XI Biome | `pnpm check` after each task group. |
| XII No premature docs | LANGUAGE_SPEC gets only the `init` section the roadmap asks for in this phase (item 6); the canvas text stays in phase 5 (FR-027). |
| XIV Windows paths | No new path handling; locations go through `inFile` (`smoke/engine-error-format.ts:58-65`). |
| XV Eligius research | `../eligius/src` read only; behaviour cited from `ef.mjs`. |
| XXII Sed safety | Edits by string match only. |

No violations; no complexity tracking.

## Corrections and plan-level readings (found while planning)

- **C-1 SC-025's first case contradicts FR-025 steps 1 and 5.** SC-025: the event `at 0s..5s [ selectElement("#stage") addController("CanvasController", "R", "t") ] [ removeControllerFromElement("CanvasController") ]` "had no other statement, so it is deleted whole". But it has one: `selectElement("#stage")`. FR-025 step 1 deletes only the `addController` statement and step 4 only the `removeControllerFromElement`, so step 5's "no statement left in either list" never holds and the event stays as `at 0s..5s [ selectElement("#stage") ]`. The same holds for the `with` case: deleting the call leaves `with "#w" { }`, a statement, in the event. Without a rule for the supplying `selectElement` and the emptied `with`, SC-025's first bullet group and its bare-call / `with` cases cannot both be met. **Amendment A-1** (below) adds that rule; module 13 implements it.
- **C-2 An init failure in `eligian dev` arrives as a `console-error`, not an `unhandled-rejection`.** The bundle's entry attaches a handler at once: `window.EligiusBundled.ready = init(container);` then `window.EligiusBundled.ready.catch(console.error);` (`cli/src/bundler/runtime-bundler.ts:266-267`). The rejection is handled, so no `unhandledrejection` event fires; the client's `console.error` wrapper posts it as `{ kind: 'console-error', message }` (`cli/src/dev/client-runtime.ts:63-66`). FR-022 ("reaches the client only as an `unhandled-rejection`", citing `:79-82`) and SC-017 ("No separate `unhandled-rejection` report") name the wrong kind: SC-017 would pass trivially while the page still posts a duplicate `console-error`. **Amendment A-2** fixes the text; module 17 suppresses the `console-error` (and, defensively, an `unhandled-rejection`) for a failure it already posted as `engine-error`.
- **C-3 The preview's map is replaced after `initialize` is posted, not after the webview answered.** `EligiusEngineService.initialize` resolves once the message is posted (`await this.webview.postMessage(command)`, `extension/src/extension/preview/EligiusEngineService.ts:115-124`); `PreviewPanel` then sets `this.eligianMap = result.map` and calls `this.clearRuntimeErrors()` (`PreviewPanel.ts:484-485`). FR-021 relies on "by the time the previous engine's `destroy()` rejects, `PreviewPanel` has already replaced `eligianMap`". That is the usual order but not guaranteed: the webview's answer and the post acknowledgement travel separately. **Plan:** `PreviewPanel` assigns `eligianMap` and clears the runtime diagnostics **before** `await this.engineService.initialize(…)` (the `isStale()` check at `:455` already precedes it). FR-021's order then holds by construction. Effect on existing behaviour: an old-engine `runtimeError` already in flight when the new compile starts is located against the new map instead of being added and then cleared; the webview removes the old engine's listeners first thing in `initializeEngine` (`media/preview.ts:118`), so that window is the in-flight messages only. No SC changes.
- **C-4 The preview posts an init failure as its own message type.** FR-021 asks for "the same shape that `runtimeError` posts …, with no `actionId`" and one notification. Posting `error` plus a second message would need correlation in `PreviewPanel`. **Plan:** the webview posts `{ type: 'initFailure', payload: { message, phase, operationSystemName, operationIndex, operationPath } }` **instead of** `error` when the rejection carries an operation context (an `operationPath` array or an `operationSystemName`), and `error` as today otherwise; `initialized: { success: false }` is posted as today after a start failure. `PreviewPanel` handles `initFailure` in its message switch beside `runtimeError` (`PreviewPanel.ts:660-665`): located → diagnostic + *Go to Source*; unlocated → the generic `Eligian Preview: <message>` notification itself. That meets SC-016's counts (exactly one notification each case) without touching `handleEngineEvent` (`:877-894`).
- **C-5 The D7 warning on a bare call comes with the existing error.** A bare `addController(…)` directly after `at …` is already the error `operation-in-timeline-event` (`validators/operation-call/operation-existence-validator.ts:80-91`, `isDirectTimelineCall` `:118-158`). SC-025's bare-call case says "Afterwards … there are 0 errors", which the fix achieves by deleting the event; before the fix the document has that error **and** the D7 warning. SC-024 does not list the bare call, so no count changes. Recorded so the bare-call test asserts the error before and none after.
- **C-6 A smoke `destroy` failure reports without the walk's context.** `report` spreads the walk's `context` (`{ timeline, time }`) into every problem (`smoke/smoke-runner.ts:169-173`); during the walk's `destroy` step it still holds the last timeline and position. An init end-list failure is not in that timeline. **Plan:** the outer catch sets `context = {}` before it reports an init failure (it is the end of the run, so nothing else reads `context` afterwards).
- **C-7 A mixed `AggregateError` from `destroy()`.** `destroy()` collects the end failures of the active timeline actions, of the init actions and of the controller detaches into one array (`ef.mjs:13897-13913`) and throws `errors[0]` for one or an `AggregateError` for several (`ef.mjs:13940-13941`). FR-020 says "one `smoke-engine-error` per inner error that FR-019 locates" and "an error that FR-019 cannot locate keeps today's `smoke-run-failed`". **Plan reading:** the located inner errors become one `smoke-engine-error` each; if any inner error is unlocated, the run also gets **one** `smoke-run-failed` whose message is the unlocated errors' messages joined by `; `. An inner error whose message is a teardown (`isTeardownReport`, `smoke/teardown.ts:12`) is dropped. SC-015's cases are unaffected (all inner errors located, or none). Both extra branches (the joined `smoke-run-failed` of a mixed aggregate, the dropped teardown inner error) get their own tests (Test plan, SC-015 row: `it('mixed AggregateError')`, `it('a teardown inner error is dropped')`).
- **C-10 `AggregateError` is not in the repo's type environment.** It is ES2021; the root `tsconfig.json:6` sets `"lib": ["ES2020"]` (the CLI and language packages extend it), `packages/extension/tsconfig.json:8` sets `["ES2020", "DOM", "DOM.Iterable"]`, no source file under `packages/` names `AggregateError` today (Grep), and `@types/node` does not declare it (review finding: `pnpm exec tsc` reports `TS2304: Cannot find name 'AggregateError'`). The lib stays ES2020 (AGENTS.md checklist item 1). **Plan:** no `instanceof AggregateError` anywhere; the inner errors are read structurally by `innerErrors(error: unknown): readonly unknown[]` (module 16), duplicated in `media/preview.ts` (module 18) because the webview bundle does not import the CLI. At runtime Node and the browsers still throw real `AggregateError`s (`ef.mjs:13940-13941`); the structural check reads their `errors` array.
- **C-11 The preview's other destroy path.** `destroyEngine` (`media/preview.ts:327-350`) also runs the previous engine's `init` end list: on a compile error (`showError` → `await engineQueue.destroy()`, `media/preview.ts:548`) and on the `destroy` command (`:588`). Its catch posts a plain `{ type: 'error', payload: { message, error } }` (`:338-345`) and leaves `factoryResult` set, so the next `initializeEngine` would call the same `destroy()` again. FR-021's text covers `engine.init()` and the reload's destroy only. **Plan:** `destroyEngine`'s catch calls `postInitFailures('end', error)` too, and the engine is dropped in a `finally` (as on the reload path) so a failed `destroy()` is not retried and its end failure is not posted twice. Located against `PreviewPanel`'s current map: after a compile error that map is still the destroyed engine's (`eligianMap` is assigned only on success, `PreviewPanel.ts:484`), and Q6's `systemName` check applies unchanged. **Amendment A-4** adds the path to FR-021 and a webview case to SC-016.
- **C-12 SC-027's `init [` line is token markup in the file.** `#cf-code-files` writes every token in a `<span class="tok …">` (`examples/eligian-tour/layout.html:427-434`), so the new line is `<span class="tok kw">init</span> [ …` in the source and the literal text `init [` never occurs; a grep for it fails although the page renders `init [`. **Amendment A-3** states the check on the markup and the rendered text; module 19 names both.
- **C-13 `guessSelector` checks the sibling list before the call's own list.** For a start-list call its first branch returns the last `selectElement` literal of the **end** list (`lsp/select-element-fix.ts:51-60`) before it looks at an earlier `selectElement` in the call's own list (`:63-68`). FR-025 step 3 asks for "the selection in force at the call, nearest first", and A-1 needs to know **which** source gave the selector (it deletes the supplying `selectElement`); `guessSelector` returns a string only. **Plan:** module 13 does not call `guessSelector`; it has its own resolver in FR-025's order that returns the source and node. A-1 states the order in step 3.
- **C-8 `locateInitFailure` cannot tell an init end failure from a timeline end failure with the same path.** Both reach `destroy()`'s rejection without an `actionId` (C-7). A timeline action's end operation whose `operationPath` happens to fit an init end list (same system name at the same index) is located in the init block. No information in the error distinguishes them; recorded in Risks.
- **C-9 `eligian check`'s machine-readable quick fix stays `selectElement` only.** `dataOf` surfaces exactly one single-edit fix, `selectElementFix` (`language/src/compiler/pipeline/check.ts:312-326`); *Move to init* is a multi-edit `WorkspaceEdit` and is offered in the editor only (FR-025 asks no more).

## Spec amendments required before tasks.md (gate)

The build stage's compliance check reads the FR / SC text verbatim, so the plan stage amends spec.md before tasks.md is generated, each recorded in spec.md's "Review notes" with its C-number.

- **A-1 (FR-025 steps 1, 3 and 5, SC-025; C-1, C-13).** Step 3's source list becomes an explicit order (C-13): "`<sel>` is the selection in force at the call, nearest first: the enclosing `with` selector, else the nearest earlier `selectElement` literal in the call's own list, else a `selectElement` literal in its sibling list (the literal `guessSelector` would take there, `lsp/select-element-fix.ts:49-75`), else the event's `target "<sel>"`, else `""` to fill in. These sources are checked in this order; `guessSelector` checks the sibling list first and has no `with` or `target` branch, so the fix has its own resolver." Add to FR-025 after step 1:
  > 1a. When `<sel>` came from an earlier `selectElement` literal in the call's own list (step 3's second source) and the moved call is the only statement after that `selectElement` in the list, the fix deletes that `selectElement` too. When the call is the only statement of a `with` body, the fix deletes the `with` statement instead of the call. Step 4 deletes, with the `removeControllerFromElement("CanvasController")`, a `selectElement` literal directly before it in the end list when nothing else follows it.

  and in step 5 read "after the deletions of steps 1, 1a and 4". SC-025's existing text then holds as written; its "Event keeps a statement" case still holds (`addClass("x")` follows `selectElement("#a")`, so step 1a does not apply). SC-025 gains one selector-source bullet: "`at 0s..5s [ selectElement("#stage") addController("CanvasController", "R") ] [ selectElement("#other") removeControllerFromElement("CanvasController") ]` gives `selectElement("#stage")` then `addController("CanvasController", "R")` (the call's own list before the sibling list), and the event is deleted whole."
- **A-3 (SC-027 tour check; C-12).** SC-027's "`examples/eligian-tour/layout.html` has an `init [` line inside `<pre id="cf-code-files">`" becomes "`examples/eligian-tour/layout.html` has, inside `<pre id="cf-code-files">`, one line in the sample's token markup that starts `<span class="tok kw">init</span> [` (its rendered text starts `init [`): `grep -n '<span class="tok kw">init</span> \[' examples/eligian-tour/layout.html` finds exactly one line, between the `<pre id="cf-code-files"` line and the next `</pre>`". FR-030 is unchanged (it asks for "one `init [ … ]` line", which the rendered text is).
- **A-4 (FR-021, SC-016; C-11).** FR-021 gains a sub-bullet after "End failure of the previous engine": "**Destroy without a reload:** a rejected `destroy()` in `destroyEngine` (`media/preview.ts:327-350`; run on a compile error, `:548`, and on the `destroy` command, `:588`) is posted the same way, with phase `end`, instead of today's plain `error` message (`:338-345`); the engine is dropped also when `destroy()` rejects, so the next `initialize` does not destroy it again." SC-016 webview side gains "(c) on a `destroy` command, the fake engine's `destroy()` rejects with such an Error: the posted payload has `phase: 'end'` and its operation context, no `error` message is posted, and a following `initialize` does not call the rejected `destroy()` again (`h.destroyCalls` grows by 1, not 2)."
- **A-2 (FR-022, SC-017 page side; C-2).** FR-022: replace "posts no separate `unhandled-rejection` for the same rejection" by "posts no separate `console-error` or `unhandled-rejection` for the same rejection", and "Today an init rejection … reaches the client only as an `unhandled-rejection` with a message (`dev/client-runtime.ts:79-82`)" by "Today an init rejection is caught by the bundle's `ready.catch(console.error)` (`bundler/runtime-bundler.ts:266-267`) and reaches the dev server only as a `console-error` with its message (`dev/client-runtime.ts:63-66`)". SC-017 page side: "No separate `unhandled-rejection` report is posted for the same rejection" becomes "No `console-error` or `unhandled-rejection` report is posted for the same rejection, also when the test then calls `console.error(error)` with the rejected error, as the bundle does".

## Project structure

### Documentation (this phase)

```text
specs/060-canvas-rendering/phase-2-init-block/
├── spec.md          # amended by A-1 to A-4 before tasks.md
├── plan.md          # this file
├── tasks.md         # next stage
└── compliance.md    # build stage
```

### Source code (touched or new)

```text
packages/language/src/
├── eligian.langium                                       # edit: InitBlock, ProgramElement, ActionName, Identifier (+ comment)
├── generated/{ast,grammar}.ts                            # regenerated (pnpm langium:generate), never hand-edited
├── utils/program-helpers.ts                              # edit: getInitBlocks, DUPLICATE_INIT_BLOCK_MESSAGE
├── utils/operation-list-owner.ts                         # NEW: the owner walk shared by D6 and D7
├── compiler/transformers/init-transformer.ts             # NEW: transformInitBlock
├── compiler/ast-transformer.ts                           # edit: call it after the event actions
├── compiler/types/operation-origin.ts                    # edit: 'init'
├── compiler/eligian-map.ts                               # edit: locateInitFailure, InitFailureInfo (+ shared byName helper)
├── compiler/index.ts                                     # edit: export them
├── dataflow/operation-dataflow.ts                        # edit: InitBlock walk in analyzeDocument
├── validators/program/duplicate-validator.ts             # edit: checkSingleInitBlock
├── validators/program-validator.ts                       # edit: delegate
├── validators/action-validator.ts                        # edit: checkControlFlowPairingInInit
├── validators/operation-call/frame-parameter-validator.ts   # edit: use operationListOwner (no behaviour change)
├── validators/operation-call/canvas-placement-validator.ts  # NEW: checkCanvasControllerPlacement (D7)
├── validators/operation-call-validator.ts                # edit: delegate
├── validators/codes.ts                                   # edit: two codes
├── eligian-validator.ts                                  # edit: register three checks
├── lsp/eligian-document-symbol-provider.ts               # edit: init symbol
├── lsp/format-rules.ts                                   # edit: InitBlock in the block list
├── completion/context.ts                                 # edit: InitBlock is an operation list
├── eligian-hover-provider.ts                             # edit: init keyword hover
├── lsp/move-to-init-fix.ts                               # NEW: Move to init
├── eligian-code-action-provider.ts                       # edit: call it
├── compiler/__tests__/__fixtures__/origins/init-block.eligian  # NEW: origin `init` fixture (SC-009)
└── __tests__/, compiler/__tests__/, lsp/__tests__/       # new + edited specs (Test plan)

packages/cli/src/
├── mcp/origin-rules.ts                                   # edit: ORIGIN_RULES.init
├── smoke/init-failure.ts                                 # NEW: InitPhaseFailure, initPhase, innerErrors, initFailureProblems
├── smoke/smoke-runner.ts                                 # edit: wrap init/destroy steps, outer catch
├── smoke/scenario.ts, smoke/determinism.ts               # edit: wrap their init/destroy steps
├── dev/client-runtime.ts                                 # edit: init failure as engine-error (A-2)
├── dev/runtime-reports.ts                                # edit: actionId optional
├── dev/dev-server.ts                                     # edit: locate by actionId or as init failure
├── mcp/knowledge/curriculum/map-program-and-config.md    # edit: row, run paragraph, probe, rule
├── mcp/knowledge/curriculum/diagnostics/{duplicate-init-block,canvas-controller-in-timeline}.md  # NEW
└── __tests__/                                            # smoke-init-block.spec.ts (NEW) + edits

packages/extension/
├── syntaxes/eligian.tmLanguage.json                      # edit: init
├── media/preview.ts                                      # edit: destroy try/catch, destroyEngine catch, innerErrors, initFailure message
└── src/extension/preview/PreviewPanel.ts                 # edit: initFailure handler, map order (C-3)

LANGUAGE_SPEC.md, CHANGELOG.md                            # edit
examples/eligian-tour/{tour.eligian,layout.html}          # edit: beat 1 of Files & Imports
packages/cli/src/__tests__/runtime-reports.spec.ts         # edit: the 'engine-error without actionId' case moves to the accepted cases (SC-017)
```

## Module design

### 1. Grammar: `language/src/eligian.langium` (FR-001, FR-002, FR-004)

Today (verified): `ProgramElement: EventActionDefinition | ActionDefinition | Timeline | VariableDeclaration;` (`:78-79`); `ActionName returns string: ID | 'play' | … | 'function';` (`:493-495`); `Identifier returns string: ID | 'array' | … | 'function';` (`:1000-1009`), whose comment lists the reserved keywords and the sync rule (`:979-999`); `Library: 'library' name=ID (imports += LibraryImport)* (actions += ActionDefinition)*;` (`:66-67`); `InlineEndableAction` uses the same `startOperations` / `endOperations` shape (`:731-733`).

Changes:

```langium
ProgramElement:
    EventActionDefinition | ActionDefinition | Timeline | VariableDeclaration | InitBlock;

/** (doc comment: runs once at engine.init(); the optional end list once at destroy(); D1, D2) */
InitBlock:
    'init' '[' (startOperations += OperationStatement)* ']'
    ('[' (endOperations += OperationStatement)* ']')?;
```

`'init'` is appended to `ActionName` and to `Identifier`; the `Identifier` comment names `init` among the contextual keywords. No LL conflict: every other `ProgramStatement` alternative starts with a different keyword (`on`, `action` / `endable` / `private`, `timeline`, `const`, the import keywords), and inside operation lists `init` is read through `ActionName` (an `OperationCall` name), because `InitBlock` is not an `OperationStatement`. `Library` is unchanged, so `init [` in a library is a syntax error (FR-004). `library init` stays a syntax error as today (`name=ID`, spec Edge cases). The keyword lexes with Langium's keyword-before-ID rule, so `initialize` stays an `ID`.

Generated (by `pnpm langium:generate`): `interface InitBlock { $type: 'InitBlock'; $container: Program; startOperations: OperationStatement[]; endOperations: OperationStatement[] }`, `isInitBlock`, `ProgramElement` widened, and the `InitBlock.$type` / property-name constants that `frame-parameter-validator.ts:56-71` uses for the other owners.

Unchanged by design (FR-002, D-1): both `RESERVED_KEYWORDS` sets (`validators/validation-constants.ts:18-35`, doc comment `:10-17`; `type-system-typir/types/typir-types.ts`); `NAME_RULES` in the completion provider (`eligian-completion-provider.ts:56-61`) and in the parser error provider (`eligian-parser-error-provider.ts:27`), which derives its name keywords from the rules themselves (`:59-66`), so `init` becomes "a name" in its messages with no edit.

### 2. Program helpers: `language/src/utils/program-helpers.ts` (FR-003, FR-007)

Reused: `getElements(program: Program): ProgramElement[]` (`:51`, `program.statements.filter(isProgramElement)`), which now includes `InitBlock` through the widened `ProgramElement`.

```ts
/** Every `init` block of a program, in source order (at most one is valid, FR-003). */
export function getInitBlocks(program: Program): InitBlock[];   // getElements(program).filter(isInitBlock)

/** FR-003: shared by the validator and the transformer, like duplicateLifecycleMessage. */
export const DUPLICATE_INIT_BLOCK_MESSAGE =
  "A program has at most one 'init' block; merge the operations into the first one";
```

### 3. Compiler: `language/src/compiler/transformers/init-transformer.ts` (NEW; FR-003, FR-007–FR-010)

Reused, verified signatures:
- `transformOperationStatement: (stmt: OperationStatement, scope?: ScopeContext, isEndOperation?: boolean, program?: Program, allActions?: ActionDefinition[]) => Effect<OperationConfigIR[], TransformError>` (`compiler/transformers/operation-transformer.ts:171`; `ts_type_info`).
- `createEmptyScope(programConstants?: ConstantMap): ScopeContext` (`compiler/transformers/scope.ts:65`; `ts_type_info`).
- `getSourceLocation(node: any): SourceLocation` (`compiler/transformers/source-location.ts:43`).
- `type EndableActionIR = { id; name; startOperations: ReadonlyArray<OperationConfigIR>; endOperations: ReadonlyArray<OperationConfigIR>; sourceLocation: SourceLocation }` (`compiler/types/eligius-ir.ts:153-159`).
- `type ConstantMap` (`compiler/types/constant-folding.ts`, imported as `timeline-transformer.ts:30` does).
- The model, `transformLifecycle` (`timeline-transformer.ts:238-284`): one scope for both lists (`:257`), start with `isEndOperation = false` (`:259-263`), end with `true` (`:264-269`), retag `'source'` only (`:272-275`).

```ts
/**
 * The program's `init [ start ] [ end ]` block (spec 060 phase 2, D1, D2) as one
 * init action named `init`. Undefined when the program has none; a second block
 * fails like a duplicate lifecycle block (FR-003).
 */
export const transformInitBlock = (
  program: Program,
  allActions: ActionDefinition[],
  programConstants: ConstantMap
): Effect.Effect<EndableActionIR | undefined, TransformError> =>
  Effect.gen(function* () {
    const [block, duplicate] = getInitBlocks(program);
    if (duplicate) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidAction' as const,          // TransformErrorKind, errors/compiler-errors.ts:117-124
        message: DUPLICATE_INIT_BLOCK_MESSAGE,
        location: getSourceLocation(duplicate),
      });
    }
    if (!block) return undefined;
    const scope = createEmptyScope(programConstants);   // shared by both lists (FR-007)
    const start: OperationConfigIR[] = [];
    for (const statement of block.startOperations)
      start.push(...(yield* transformOperationStatement(statement, scope, false, program, allActions)));
    const end: OperationConfigIR[] = [];
    for (const statement of block.endOperations)
      end.push(...(yield* transformOperationStatement(statement, scope, true, program, allActions)));
    const retag = (op: OperationConfigIR): OperationConfigIR =>
      op.origin === 'source' ? { ...op, origin: 'init' } : op;
    return {
      id: crypto.randomUUID(),
      name: 'init',
      startOperations: start.map(retag),
      endOperations: end.map(retag),
      sourceLocation: getSourceLocation(block),
    };
  });
```

The signature differs from the spec's sketch (`transformInitBlock(block, …)`) only in taking the program and finding the block itself, so the duplicate check lives in one place; spec "New components" leaves the file and form to the plan. No module-level state (spec Edge cases, concurrency).

**`compiler/ast-transformer.ts`** (`transformAST`, `:93`): after the event-action loop (`:236-245`) and before the timelines, `const initBlock = yield* transformInitBlock(program, programScope, constantMap); if (initBlock) initActions.push(initBlock);`. `programScope` is `ResolvedActionScopes.programScope: ActionDefinition[]` (`compiler/transformers/library-imports.ts:63-68`, returned at `ast-transformer.ts:182`). `initActions` already holds `init-globaldata` when there are runtime globals (`:138-175`), so the order is `['init-globaldata', 'init']` (FR-007). `stripSourceLocation` (`:270`), `buildSourceMap` (`:277-283`, records every init action and operation, `transformers/config-builder.ts:401-415`) and `buildEligianMap` (`add('init', config.initActions, …)`, `eligian-map.ts:92`) take it unchanged (FR-010). Interactions inside the block get their synthetic actions through `getInteractionStatements(program)` (`utils/program-helpers.ts:138-140`, used at `ast-transformer.ts:207`) with no change (FR-008). Programs without a block take the old path exactly (FR-012).

**`compiler/types/operation-origin.ts`** (`:7-24`): `'init'` appended to `OPERATION_ORIGINS` (after `'init-globaldata'`). `OperationOrigin` widens; `ORIGIN_RULES` (`Readonly<Record<OperationOrigin, OriginRule>>`, `cli/src/mcp/origin-rules.ts:14`) then fails `tsc` until module 15 adds the rule, which is the intended drift guard.

### 4. Validation: duplicate block and control-flow pairing (FR-003, FR-005)

- **`validators/program/duplicate-validator.ts`**, model `checkDuplicateTimelines` (`:27-37`):

  ```ts
  checkSingleInitBlock(program: Program, accept: ValidationAcceptor): void {
    for (const block of getInitBlocks(program).slice(1))
      accept('error', DUPLICATE_INIT_BLOCK_MESSAGE, {
        node: block, keyword: 'init',
        data: { code: diagnosticCode('duplicate-init-block') },
      });
  }
  ```

  `ProgramValidator.checkSingleInitBlock` delegates (`validators/program-validator.ts:36-54` pattern); registered in `programChecks.Program` (`eligian-validator.ts:106-121`). `diagnosticCode<const C extends DiagnosticCode>(code: C): C` (`validators/codes.ts:201`) needs the code in `SOURCES` first (module 15).
- **`validators/action-validator.ts`**, beside `checkControlFlowPairingInLifecycle(block: TimelineLifecycle, accept)` (`:314-316`, which calls `this.validateControlFlowPairingForOps(block.operations, block, 'operations', accept)`):

  ```ts
  checkControlFlowPairingInInit(block: InitBlock, accept: ValidationAcceptor): void {
    this.validateControlFlowPairingForOps(block.startOperations, block, 'startOperations', accept);
    this.validateControlFlowPairingForOps(block.endOperations, block, 'endOperations', accept);
  }
  ```

  Registered in `actionChecks` as `InitBlock: v.action.checkControlFlowPairingInInit` next to `TimelineLifecycle` (`eligian-validator.ts:208`). "Each AST node type belongs to exactly one group" (`eligian-validator.ts:95-101`): `InitBlock` belongs to the action group only.
- **FR-006 (D6)** needs no code: `InitBlock.startOperations` / `.endOperations` are not rows of `PLACEMENT_BY_OWNER` (`validators/operation-call/frame-parameter-validator.ts:56-71`), so `animateParameterPlacement` returns `'other'` and the check reports `animate-parameter-placement` (`:221-226`). SC-005 pins it, and module 6's refactor keeps it.
- **End-list const scoping** (FR-001) needs no code: `START_LIST_OF_END_LIST` maps by property name (`eligian-scope-provider.ts:490-493`, `validators/expression-validator.ts:73-76`, used at `:129-136`), and `getPrecedingDeclarations` reads `parent[startProperty]` generically (`eligian-scope-provider.ts:452-480`). On the compiler side `transformInitBlock` uses **one** scope for both lists (module 3), so a start-list `const` folds in the end list (FR-007). "No code" is not "no test": `compiler/__tests__/init-block.spec.ts` pins both halves (Test plan, `it('end list sees start-list consts')`), so a per-list scope or a `START_LIST_OF_END_LIST` that misses `InitBlock` fails it.

### 5. Dataflow: `language/src/dataflow/operation-dataflow.ts` (FR-011)

`analyzeDocument(root: Program | Library): DataflowDiagnostic[]` (`:160`) walks program statements at `:190-206`; the lifecycle blocks use `this.walk(block.operations, new OperationDataTracker(), entryContext('', block.kind === 'leave', report))` (`:196-202`), with `entryContext(owner: string, endBlock: boolean, report)` (`:648-654`). New branch in the same loop:

```ts
} else if (isInitBlock(statement)) {
  // spec 060 FR-011: the two lists of one init action, each from empty operation data
  this.walk(statement.startOperations, new OperationDataTracker(), entryContext('', false, report));
  this.walk(statement.endOperations, new OperationDataTracker(), entryContext('', true, report));
}
```

The compiler runs the same analysis after transformation (`ast-transformer.ts:290-304`), so `init [ addClass("x") ]` fails the compile with a `ValidationError` at the call; `selectElementFix` (`lsp/select-element-fix.ts:102`) applies unchanged (the call is not a `TimedEvent.action`, so it takes the *Insert selectElement* branch, `:136-143`).

### 6. Shared owner walk: `language/src/utils/operation-list-owner.ts` (NEW; FR-024, reuse of D6)

The walk inside `animateParameterPlacement` (`frame-parameter-validator.ts:81-101`: climb through `for`, `if` / `else` and `with` while the property is in `NESTING_PROPERTIES = {'body', 'thenOps', 'elseOps'}`, `:74`) is exactly what D7 needs. It moves into a helper; D6 keeps its behaviour (the phase 1 tests in `frame-parameter-validation.spec.ts` guard the refactor).

```ts
/** The nearest operation list holding `node`, looking through for / if / else / with. */
export function operationListOwner(
  node: AstNode
): { readonly owner: AstNode; readonly property: string } | undefined;
```

`animateParameterPlacement` becomes: `const at = operationListOwner(call); if (!at) return 'other';` then its existing `TimelineLifecycle` branch and `PLACEMENT_BY_OWNER` lookup on `${at.owner.$type}.${at.property}`.

### 7. D7 check: `language/src/validators/operation-call/canvas-placement-validator.ts` (NEW; FR-024)

```ts
/** `<owner $type>.<list property>` of the grammar's TimelineEvent owners (eligian.langium:647-648). */
const TIMELINE_EVENT_LISTS: ReadonlySet<string> = new Set([
  `${TimedEvent.$type}.${TimedEvent.action}`,                       // a bare call, or a bare for / if
  `${InlineEndableAction.$type}.${InlineEndableAction.startOperations}`,
  `${InlineEndableAction.$type}.${InlineEndableAction.endOperations}`,
  `${SequenceItem.$type}.${SequenceItem.startOps}`,  `${SequenceItem.$type}.${SequenceItem.endOps}`,
  `${SequenceBlock.$type}.${SequenceBlock.prelude}`, `${SequenceBlock.$type}.${SequenceBlock.postlude}`,
  `${StaggerBlock.$type}.${StaggerBlock.startOps}`,  `${StaggerBlock.$type}.${StaggerBlock.endOps}`,
]);

export function isCanvasControllerInTimelineEvent(call: OperationCall): boolean;

export class CanvasPlacementValidator extends BaseValidator {
  checkCanvasControllerPlacement(operation: OperationCall, accept: ValidationAcceptor): void;
}
```

`InlineEndableAction` occurs only as `TimedEvent.action` (`TimelineAction`, `eligian.langium:662-663`), so its lists are timeline-event lists. `TimelineLifecycle` (on enter / on leave), `InitBlock`, action bodies and event actions are not in the set (FR-024, Q4, R-3). The check: `getOperationCallName(operation) === 'addController'` (`utils/operation-call-utils.ts`), `isStringLiteral(operation.args[0]) && operation.args[0].value === 'CanvasController'`, `isCanvasControllerInTimelineEvent(operation)` → `accept('warning', MESSAGE, { node: operation.args[0], data: { code: diagnosticCode('canvas-controller-in-timeline') } })`. `MESSAGE` (FR-024): "A CanvasController attached by a timeline event is created again on every loop wrap and backward seek, a browser keeps only about 16 live WebGL contexts, and engine.init() waits for a renderer's setup only in init. Move it to the program's `init` block." `OperationCallValidator` gains a `canvasPlacement` collaborator and a forwarding `checkCanvasControllerPlacement` (pattern `validators/operation-call-validator.ts:24-42`, `:96-98`), registered last in `operationCallChecks.OperationCall` (`eligian-validator.ts:156-174`). Stateless; no renderer declaration needed (phase 3).

### 8. Outline: `language/src/lsp/eligian-document-symbol-provider.ts` (FR-014)

`getSymbols(document)` (`:70-84`) dispatches on `root.statements`; new branch `else if (isInitBlock(statement)) symbols.push(...this.initBlock(statement));` in source order. `initBlock` mirrors `lifecycle` (`:102-107`): `symbol(block, 'init', SymbolKind.Event, { detail: eventSummary(block.startOperations), selection: keywordRange })`. `property(node, name)` selects a property's CST; for the keyword the selection is `GrammarUtils.findNodeForKeyword(block.$cstNode, 'init')` (Langium), falling back to the block range.

### 9. Formatter: `language/src/lsp/format-rules.ts` (FR-015)

`formatTopLevel` (`:199-235`) decides the blank line by `block = !commented && (isRegularActionDefinition(statement) || … || isLanguagesBlock(statement))` (`:222-228`); add `|| isInitBlock(statement)`. The lists follow `formatBlocks` (`:241-275`) unchanged: multi-line blocks one entry per line, one-line blocks single spaces, `] [` from `if (open === '[' && index > 0) openRegion.prepend(Formatting.oneSpace())` (`:263-266`), and the header space before `[` (`:268-273`). SC-020's expected output follows from these rules.

### 10. Completion: `language/src/completion/context.ts` (FR-016)

`detectContext(document, position): CursorContext` (`:110`) sets `isInsideAction` for a lifecycle block found by `AstUtils.getContainerOfType(astNode, isTimelineLifecycle)` (`:174`, condition `:185-194`). Add `const initBlock = AstUtils.getContainerOfType(astNode, isInitBlock); const inInit = initBlock !== undefined && !isEventClosedBefore(initBlock, offset);` and `|| inInit` in the condition. `isEventClosedBefore(event: AstNode, offset)` (`:463-473`, same module) returns true when the cursor is past the block's last `]`, so the whitespace after a closed `init [ … ]` stays a top-level position (SC-021: the keyword `init` offered between two top-level statements, also right after an `init` block). The keyword itself needs no code: `filterKeyword` (`eligian-completion-provider.ts:99-105`) drops a keyword only when its grammar rule is in `NAME_RULES`; at the program level the `init` keyword comes from `InitBlock`, inside a list from `ActionName` (dropped).

### 11. Hover: `language/src/eligian-hover-provider.ts` (FR-017)

In `getHoverContent(document, params)` (`:90`), after the CSS branch and before the timeline-header branch (`:131-139`): `if (isInitBlock(cstNode.astNode) && cstNode.text === 'init') return { contents: { kind: MarkupKind.Markdown, value: INIT_HOVER } };`. The leaf of a call `init()` belongs to an `OperationCall`, so an action named `init` keeps its hover (SC-022). `INIT_HOVER` text: the start list runs once when the engine initialises (`engine.init()` waits for it, also for a canvas renderer's `setup`); the optional end list runs once when the engine is destroyed, not on stop, loop, seek or timeline switch; compiled to the init action `init`, after `init-globaldata`.

### 12. TextMate: `packages/extension/syntaxes/eligian.tmLanguage.json` (FR-018)

The declaration pattern that already guards against a following `(` (`:126-128`: `(?<![\w.])(?:operation|controller|function)(?![\w])(?!\s*\()`) gains `init`: `(?:operation|controller|function|init)`. `textmate-grammar.spec.ts` derives its keyword set from the grammar (`:132-145`) and fails until then.

### 13. *Move to init*: `language/src/lsp/move-to-init-fix.ts` (NEW; FR-025, A-1)

Reused, verified signatures:
- **Not** `guessSelector(call: OperationCall): string` (`lsp/select-element-fix.ts:49-75`): it checks the sibling list first (`:51-60`), then an earlier literal in the same list (`:63-68`), then a selector-like action parameter, and returns only a string (C-13). Its literal reading, a `selectElement` call whose first argument is a `StringLiteral` (private `selectorsIn`, `:37-46`), is the rule the resolver below applies. `selectorsIn` returns the quoted strings only, and A-1 needs the `selectElement` **node** it deletes, so the module has a small `selectElementLiterals(statements): OperationCall[]` (same filter, `getOperationCallName(call) === 'selectElement' && isStringLiteral(call.args[0])`, returning the calls); the text is `JSON.stringify(call.args[0].value)` as in `selectorsIn`.
- `selectElementCodeActions(document, diagnostics): CodeAction[]` (`:146-169`) as the shape model (`CodeActionKind.QuickFix`, `edit.changes[uri]`).
- `operationListOwner` (module 6), `isCanvasControllerInTimelineEvent` (module 7), `getInitBlocks` (module 2), `getTimelines(program): Timeline[]` (`utils/program-helpers.ts:61`).

```ts
export interface MoveToInitFix { readonly title: 'Move to init'; readonly edits: readonly TextEdit[] }

/** The edits for one canvas-controller-in-timeline diagnostic; undefined when the call is not movable. */
export function moveToInitFix(document: LangiumDocument, diagnostic: Diagnostic): MoveToInitFix | undefined;

export function moveToInitCodeActions(document: LangiumDocument, diagnostics: readonly Diagnostic[]): CodeAction[];
```

Steps:
1. **Find the call**: the diagnostic code (`diagnostic.code ?? diagnostic.data?.code`, the way `compiler/pipeline/check.ts:333-336` reads it) is `canvas-controller-in-timeline`; the leaf at `range.start` is the `"CanvasController"` literal; its container is the `OperationCall`.
2. **Movable** (FR-025): no `ForStatement` / `IfStatement` between the call and its timeline-event owner; every argument, and the `with` selector when one is used, passes `isMovableExpression`: every node of `AstUtils.streamAst(expr)` is a literal (`StringLiteral`, `NumberLiteral`, `BooleanLiteral`, `NullLiteral`, `TimeValue`), an `ObjectLiteral` / `ObjectProperty` / `ArrayLiteral`, an operator expression, or a `VariableReference` whose `variable.ref` is a `VariableDeclaration` directly in the `Program` (`isProgram(decl.$container)`). A `ParameterReference` (action parameter, loop item, stagger item), a `SystemPropertyReference` (`@@…`), a `PropertyChainReference` (`$…`), an unresolved reference or a local `const` make it not movable.
3. **Selector** (FR-025 step 3 as amended by A-1; C-13): a local resolver, not `guessSelector`:

   ```ts
   type SelectionSource = 'with' | 'own-list' | 'sibling' | 'target' | 'none';
   interface Selection {
     readonly text: string;              // source text to insert: '"#stage"', or '""' for 'none'
     readonly source: SelectionSource;
     readonly node?: AstNode;            // the WithStatement, or the supplying selectElement call
   }
   function selectionAt(call: OperationCall, at: { owner: AstNode; property: string }): Selection;
   ```

   In this order, first hit wins: (1) `with`: the nearest enclosing `WithStatement` between the call and its list owner, text = its selector's CST text, node = the `with`; (2) `own-list`: the **last** `selectElementLiterals` call before the call's statement in the owner's list `at.owner[at.property]` (the call itself, or its enclosing `with`), node = that `selectElement`; (3) `sibling`: the sibling list of the same owner by the pair table `InlineEndableAction.startOperations ↔ endOperations`, `SequenceItem.startOps ↔ endOps`, `StaggerBlock.startOps ↔ endOps`, `SequenceBlock.prelude ↔ postlude`, taking the literal `guessSelector` would take there (the last `selectElement` literal of that list), node = that `selectElement`; (4) `target`: `JSON.stringify(event.target)` when the event is a `TimedEvent` with `target`; (5) `none`: `'""'`. `at` comes from `operationListOwner(call)` (module 6). A-1's deletions are driven by `source` / `node` only: the supplying `selectElement` is deleted only for `source === 'own-list'` (and only when the moved call is the only statement after `node` in the list); an emptied `with` is deleted only for `source === 'with'`; a `sibling` or `target` source deletes nothing of its own (the sibling `selectElement` goes only by step 4's rule).
4. **Deletions**: the call statement (its whole lines when it stands alone on them, else the call plus one adjacent space); A-1's supplying `selectElement` / emptied `with` (step 3's `source` / `node`); the sibling end list's single `removeControllerFromElement("CanvasController")` (and A-1's `selectElement` directly before it when nothing else follows it); when the owning event (`TimedEvent`, `SequenceItem`, `StaggerBlock`) has no statement left in either list, one deletion of the whole event's lines instead of the inner ones (bare call included: `TimedEvent.action === call`; a `StaggerBlock`'s items expression goes with it). For `prelude` / `postlude` the owner is the `SequenceBlock`, which is kept while it has items: when both its `each` and `then` lists are left empty, the `each [ … ]` (`then [ … ]`)? clause is deleted (from the `each` keyword to the last list's `]`), so no `each [ ]` remains; when it has no items either, the whole block is deleted. A stagger block whose list holds a movable call (literal arguments, FR-025 has no stagger exclusion beyond item names) is moved like any other owner; an item-name argument makes it not movable (step 2).
5. **Insertion**: with an `init` block, the two statements are appended to its start list (multi-line list: lines `  <stmt>` before the closing `]`; one-line or empty list: the `[ … ]` replaced by a multi-line list holding the existing statements' texts and the two new ones). Without one, `init [\n  selectElement(<sel>)\n  <call text>\n]\n\n` is inserted at the start of the first timeline's line, or of the comment directly above it (the comment-ownership rule of `formatTopLevel`, `format-rules.ts:217-221`). A multi-line call text is re-indented to two spaces. All edits are disjoint (the insertion point is outside every event).

`EligianCodeActionProvider.getCodeActions` (`eligian-code-action-provider.ts:61-131`) adds `actions.push(...moveToInitCodeActions(document, params.context.diagnostics));` after `selectElementCodeActions` (`:125`). Stateless. Not surfaced by `eligian check` (C-9).

### 14. Locating init failures: `language/src/compiler/eligian-map.ts` (FR-019)

Reused (`ts_module_exports`): `buildEligianMap(ir: EligiusIR): EligianMap` (`:61`), `interface EngineErrorInfo { actionId: string; phase: 'start' | 'end'; operationSystemName?; operationIndex?; operationPath? }` (`:123-133`), `interface EngineErrorCandidate { operation; via }` (`:136-140`), `interface LocatedEngineError { action; operation?; via; exact; location?; alternatives }` (`:142-160`), `locateEngineError(map: EligianMap, error: EngineErrorInfo): LocatedEngineError | undefined` (`:175`), private `followOperationPath(phaseOps, path, byName): EngineErrorCandidate | undefined` (`:244-266`), which checks the system name of every path entry against the map.

```ts
/** An init action's failure: a rejected engine.init() (start) or destroy() (end); no actionId. */
export type InitFailureInfo = Omit<EngineErrorInfo, 'actionId'>;

/**
 * Spec 060 FR-019: the source of a failure of an init action, following its operation path
 * through the start (init) or end (destroy) lists of the map's `kind: 'init'` actions.
 * One fitting action: exact; several: the first (config order), the others as alternatives;
 * none: undefined.
 */
export function locateInitFailure(map: EligianMap, failure: InitFailureInfo): LocatedEngineError | undefined;
```

The `byName` loop of `locateEngineError` (`:181-186`, `kind === 'action'` entries by name) becomes a private `callableActions(map)` used by both. The path is `failure.operationPath`, else (no path, a name and an index) the one-entry path `[{ systemName, index }]`. For each `kind: 'init'` action in `Object.values(map.actions)` (insertion order = config order: `add('init', config.initActions, …)` comes first, `:92`; the ids are UUIDs, not integer-like keys), `followOperationPath(phase === 'end' ? action.end : action.start, path, byName)`; collect the fits. Result: `{ action, operation, via, exact: fits.length === 1, location: operation.location ?? action.location, alternatives: rest }`. SC-018's `setData` ambiguity gives `init-globaldata` first and the `init` block's `setData` as the one alternative. Exported from `compiler/index.ts` beside `locateEngineError` (`:28-39`), so `@eligian/language` re-exports it (`language/src/index.ts:24`).

### 15. Codes, origin rule, knowledge (FR-009, FR-026, FR-029)

- **`validators/codes.ts`** `SOURCES` (`:20-…`): `'duplicate-init-block': 'validator'`, `'canvas-controller-in-timeline': 'validator'`. `__tests__/diagnostic-code-registry.spec.ts` `NEW_CODES` (`:41`) gains both (the registry test at `:288-290` requires baseline + `NEW_CODES` exactly).
- **`cli/src/mcp/origin-rules.ts`**: `init: { rule: 'In the program\'s init block: the init action named init, after init-globaldata; its start list runs once in engine.init(), its end list once in destroy(), not on stop, loop, seek or a timeline switch.', docs: 'map-program-and-config' }` (≤ 300 characters; `interface OriginRule { rule; docs }`, `:9-12`; the drift test `mcp-knowledge.spec.ts:1422-1430` checks keys, docs ids and length).
- **Overlays** `cli/src/mcp/knowledge/curriculum/diagnostics/duplicate-init-block.md` and `canvas-controller-in-timeline.md`, front matter `code:` and one **Cause** / **Fix** paragraph (format of `diagnostics/animate-parameter-placement.md`). The `diagnostics.md` line check (`mcp-knowledge.spec.ts:300-318`) needs them.
- **`map-program-and-config.md`** (FR-029; generated chunk 948 words today, cap 6000 at `mcp-knowledge.spec.ts:266`): a table row `| init [ … ] [ … ] | the init action init, after init-globaldata (initActions) |` in "Where each declaration lands"; a paragraph "The init block" after "Constants are compile-time" (start list once in `engine.init()`, which waits for it; end list once in `destroy()`; not on stop / loop / seek / switch; `animateParameter` is an error there); a second ` ```eligian probe ` block (`layout`, `init [ selectElement("#stage") addClass("ready") ] [ removeClass("ready") ]`, one timeline), whose compiled JSON the generator splices in (`cli/scripts/generate-knowledge.ts:249-268`, `configFragment` emits `initActions` without ids, `cli/src/mcp/config-fragment.ts:95-100`); a "Rules" line ("Set up once in `init`, not in a timeline from 0s: a timeline action runs again on every loop and backward seek"). No new chunk, no change to `agentsMdBlock` (`cli/src/mcp/instructions.ts:194-198`).

### 16. Smoke: `cli/src/smoke/init-failure.ts` (NEW) and the runner (FR-020, FR-023)

Reused: `smokeConfig(config, map, options?)` (`smoke/smoke-runner.ts:157`); `step(what, run)` (`:283-287`: `withTimeout(Promise.resolve(run()).catch(settleTeardown), …)`, `settleTeardown` rethrows non-teardown errors, `:267-271`); the walk's `step('init', () => engine.init())` and `step('destroy', () => engine.destroy())` (`:308-325`); the scenario engine's `step('scenario init', …)` (`smoke/scenario.ts:332`) and `step('scenario destroy', …)` (`smoke-runner.ts:352-353`); the determinism engines' init / destroy (`smoke/determinism.ts:107`, `:120`); the outer catch (`smoke-runner.ts:393-398`); `engineErrorText(error, located, map): string` (`smoke/engine-error-format.ts:20-28`); `inFile(location, map)` (`:58-65`); `isTeardownReport(message): boolean` (`smoke/teardown.ts:12`).

```ts
// smoke/init-failure.ts — declarations only (in eligian mcp's static graph; no jsdom, no output)
export class InitPhaseFailure extends Error {
  readonly _tag = 'InitPhaseFailure';
  constructor(readonly phase: 'start' | 'end', readonly failure: unknown);   // message = the failure's message
}
/** A step body that marks a rejection of engine.init() / destroy() with its phase. */
export function initPhase<T>(phase: 'start' | 'end', run: () => Promise<T>): () => Promise<T>;
/**
 * The inner errors of an aggregate (destroy() throws an AggregateError for several, ef.mjs:13940-13941),
 * else the error itself. Structural (C-10): AggregateError is ES2021 and the repo lib is ES2020.
 */
export function innerErrors(error: unknown): readonly unknown[];
//   error instanceof Error && Array.isArray((error as { errors?: unknown }).errors)
//     ? (error as { errors: unknown[] }).errors : [error]
/** The problems of an init failure (C-6, C-7): located → smoke-engine-error each; the unlocated → one smoke-run-failed. */
export function initFailureProblems(failure: InitPhaseFailure, map: EligianMap): SmokeProblem[];
```

`initPhase` wraps the rejection (`.catch(error => { throw new InitPhaseFailure(phase, error); })`). The message is the inner message, so `settleTeardown`'s `isTeardownReport(describe(error))` (`describe`, `:506-509`) still sees a teardown (spec Edge case "Teardown during setup"). Call sites: `step('init', initPhase('start', () => engine.init()))`, `step('destroy', initPhase('end', () => engine.destroy()))`, and the same at the scenario's and determinism's init / destroy steps; `step`'s signature is unchanged (its type is shared, `determinism.ts:43`, `scenario.ts:217`).

`initFailureProblems`: inner errors = `innerErrors(failure.failure)` (no `instanceof AggregateError`, C-10); teardown messages dropped; each inner error's `operationSystemName`, `operationIndex`, `operationPath` (set by Eligius' `withOperationContext` on the error instance itself, `ef.mjs:1175-1186`) go to `locateInitFailure(map, { phase, … })`; located → `{ code: 'smoke-engine-error', severity: 'error', message: engineErrorText({ message, phase }, located, map), location: inFile(located.location, map) }`; unlocated (C-7) → one `smoke-run-failed`. The outer catch: `if (error instanceof InitPhaseFailure) { context = {}; for (const p of initFailureProblems(error, map)) report(p); } else report(…today…)`. Exactly one report per failure follows from the control flow (spec FR-020): a failing walk step throws out of the outer `try`, so neither the scenario nor the determinism engines start. FR-023 needs no code (`selectorLocation` searches `config.initActions`, `engine-error-format.ts:68-89`).

### 17. `eligian dev` (FR-022, A-2)

- **Page, `cli/src/dev/client-runtime.ts`** (`DEV_CLIENT_SCRIPT`): the hook it pushes on `window.__eligianDevHooks` (`:83-99`) runs before `engine.init()` (`DEV_HOOK_SNIPPET`, `bundler/runtime-bundler.ts:142-148`, emitted at `:253`). It also wraps the instance's `init`:
  ```js
  const init = engine.init.bind(engine);
  engine.init = () => init().catch(error => {
    if (error && typeof error === 'object') reported.add(error);
    post({ kind: 'engine-error', message: describe(error), phase: 'start',
           operationSystemName: error?.operationSystemName, operationIndex: error?.operationIndex,
           operationPath: error?.operationPath, timelineUri: engine.currentTimelineUri, position: engine.position });
    throw error;
  });
  ```
  `reported` is a `WeakSet`; the `console.error` wrapper (`:63-66`) and the `unhandledrejection` listener (`:79-82`) skip posting for an argument / reason in it (they still call through). No `actionId` is posted.
- **`dev/runtime-reports.ts`**: `EngineErrorReport.actionId` becomes `readonly actionId?: string` (`:21-33`); `parseRuntimeReport` (`:145`) reads `actionId: optStr(body.actionId)` instead of `str(…)` (`:157`); the `phase` check (`:153-155`) stays. `DevErrorKind` (`:12-19`) unchanged. The existing parser test contradicts FR-022: `runtime-reports.spec.ts:81-84` lists `'an engine-error without actionId'` (`{ kind: 'engine-error', buildId: 'b1', message: 'x', phase: 'start' }`) among the bodies that `rejects %s`. That row **moves out of the rejected table** and becomes SC-017's accepted case (`it('engine-error without actionId parses')`, `parseRuntimeReport(body)` `toEqual(body)`); the `phase: 'middle'` row (`:85-88`) stays rejected, and a new `'an engine-error without phase'` row joins the rejected table.
- **`dev/dev-server.ts`** `describeReport` (`:452-…`): `const located = report.actionId !== undefined ? locateEngineError(build.map, { actionId: report.actionId, … }) : locateInitFailure(build.map, { phase: report.phase, operationSystemName, operationIndex, operationPath });`. The rest is unchanged: printed with `at <file>:<line>:<column>`, written with `action: located?.action.name ?? report.actionName` (→ `"init"` / `"init-globaldata"`).

The other `actionId` reader in the CLI, `mcp/tools/compile.ts:461`, reads `located.actionId` of a different type and is unaffected (Grep `\.actionId` in `cli/src`).

### 18. Preview (FR-021, C-3, C-4, C-10, C-11)

- **Webview, `packages/extension/media/preview.ts`** `initializeEngine` (`:110-196`):
  - The previous engine's teardown gets its own `try`: `try { await factoryResult.destroy(); } catch (error) { postInitFailures('end', error); } finally { factoryResult = null; engine = null; }`. The factory's `destroy` passes the engine's rejection through (`destroyEngine`, `ef.mjs:17364-17371`). The reload continues (FR-021, SC-016 (b)).
  - The catch of the outer `try` (`:177-196`) calls `postInitFailures('start', error)` instead of posting `error` when the error carries an operation context; it still posts `initialized: { success: false }`.
  - `destroyEngine` (`:327-350`, C-11, A-4): its catch (`:338-345`) calls `postInitFailures('end', error)` instead of posting `error` directly, and `factoryResult = null; engine = null; factory = null;` move into a `finally`, so a rejected `destroy()` drops the engine as the reload path does and the next `initializeEngine` does not call it again; `destroyed` is still posted on success only.
  - A local `innerErrors(error: unknown): unknown[]`, the same structural check as module 16's (C-10; the webview bundle does not import the CLI, so it is duplicated, not shared; extension lib `ES2020` + DOM, `packages/extension/tsconfig.json:8`, has no `AggregateError` either).
  - `postInitFailures(phase, error)`: for each inner error (`innerErrors(error)`), with context → `vscode.postMessage({ type: 'initFailure', payload: { message, phase, operationSystemName, operationIndex, operationPath } })` (the `runtimeError` payload fields, `:224-246`, without `actionId`, `timelineUri`, `position`); without → `{ type: 'error', payload: { message } }` as today.
- **Extension, `src/extension/preview/PreviewPanel.ts`**:
  - C-3: `this.eligianMap = result.map; this.clearRuntimeErrors();` move from after `await this.engineService.initialize(…)` (`:466`, `:484-485`) to before it.
  - `case 'initFailure': this.reportInitFailure(message.payload ?? {}); break;` beside `runtimeError` (`:660-665`).
  - `reportRuntimeError(payload: RuntimeErrorPayload)` (`:753-783`) splits into locating and `private reportLocated(payload, located: LocatedEngineError | undefined)` (the notification + `addRuntimeDiagnostic`, `:767-783`); `reportRuntimeError` calls `locateEngineError` then `reportLocated`.
  - `private reportInitFailure(payload: InitFailurePayload)`: `const located = this.eligianMap ? locateInitFailure(this.eligianMap, payload) : undefined;` if `!located?.location` or `located.operation?.systemName !== payload.operationSystemName` (Q6) → `vscode.window.showErrorMessage(`Eligian Preview: ${payload.message}`)` only; else `reportLocated(payload, located)`. The diagnostic is added after the clear by construction (C-3). `addRuntimeDiagnostic` (`:786-…`) prints no `at …s of '<timeline>'` because the payload has no `position` (`:796-799`).
  - `type InitFailurePayload = Pick<RuntimeErrorPayload, 'message' | 'operationSystemName' | 'operationIndex' | 'operationPath'> & { readonly phase: 'start' | 'end' }` (`RuntimeErrorPayload`, `:41-50`).

### 19. Reach: LANGUAGE_SPEC, tour, CHANGELOG (FR-027, FR-030, FR-031)

- **`LANGUAGE_SPEC.md`**: a subsection "3.5 The `init` Block" before "## 4. Actions" (`:939`), after the existing 3.3 / 3.4 subsections (`:817-938`), with the FR-027 content and an `init [ … ] [ … ]` example (so `grep -n "init \["` finds it); `init` in the 2.4 keyword block (`:192-199`) and under **Declaration keywords** (`:217`) as contextual; step 2 of 3.4 (`:819-822`) extended: "**Init actions** run once at `engine.init()`: the program-level globals (`init-globaldata`), then the `init` block's start list". The TOC (`:74-91`) lists 3.x subsections only for 3.3; it gains `3.5 [The init Block]`.
- **Tour** (`examples/eligian-tour/`): the beat-1 callout of *Files & Imports* (`tour.eligian:650`) becomes "a library may import other libraries; no timelines, consts, init or assets; it cannot be compiled on its own"; `layout.html`'s `#cf-code-files` (`:427-434`) gains one program line after `layout …`, in the sample's token markup (C-12), exactly: `<span class="tok kw">init</span> [ <span class="tok fn">selectElement</span>(<span class="tok str">"#stage"</span>) … ]`. Its rendered text reads `init [ selectElement("#stage") … ]`. The compliance check is A-3's: `grep -n '<span class="tok kw">init</span> \[' examples/eligian-tour/layout.html` returns exactly one line, whose number lies between the `<pre id="cf-code-files"` line and the next `</pre>` (both found with `grep -n`). Timing unchanged.
- **CHANGELOG** `## Unreleased` → `### Added` (`CHANGELOG.md:7-11`): one line for the `init` block (syntax, when the lists run, `init` still usable as a name), one for `canvas-controller-in-timeline` and *Move to init*.

## Data and generation

- **Grammar → generated AST**: `pnpm langium:generate` rewrites `language/src/generated/{ast,grammar}.ts`; they are committed with the grammar (spec Edge cases). Drift: any consumer of `InitBlock` fails `pnpm typecheck` until regeneration; `textmate-grammar.spec.ts` derives keywords from `eligian.langium`.
- **Knowledge**: `pnpm -C packages/cli build` runs `generate:knowledge`, which compiles the new probe and splices its JSON into `dist/docs/generated/map-program-and-config.md`; a broken probe fails the build with the chunk id (`generate-knowledge.ts:231-244`). `diagnostics.md` is regenerated from `DIAGNOSTIC_CODES`; the drift tests are the existing ones (overlay line check, `ORIGIN_RULES` coverage).
- No other generated artifact; `registry.generated.ts` is untouched.

## Test plan

Language specs use `createTestContext()` in `beforeAll` and `getErrors` / `getWarnings` filtered by `data.code` (or `code`). Compiler specs call `Effect.runPromise(compile(source))` / `transformAST(program)` on `ctx.parse` results.

| FR / SC | Spec file | describe / it | Assertions |
|---|---|---|---|
| FR-001 / SC-001, FR-004 / SC-004, FR-003 / SC-003, FR-005 / SC-006, FR-006 / SC-005, FR-011 / SC-011 | `language/src/__tests__/init-block.spec.ts` (NEW) | `describe('init block')`: `it('parses with and without the end list')`, `it('a library cannot hold one')`, `it('three blocks: two duplicate-init-block errors')`, `it('animateParameter in init is an error')` (`it.each`: start list, end list, `for`, `with`), `it('control-flow pairing in both lists')`, `it('a missing selectedElement is reported and fixed')` | SC-001: `document.parseResult.lexerErrors` / `parserErrors` empty, one `InitBlock`, list lengths. SC-004: first diagnostic code `syntax-error` on the `init` token's line/column, `streamAst` has no `InitBlock`. SC-003: exactly 2 `duplicate-init-block`, ranges at the 2nd / 3rd keyword; `Effect.runPromise(Effect.result(transformAST(program)))` is a `Failure` with `_tag: 'TransformError'` and the 2nd block's line. SC-005: exactly 1 `animate-parameter-placement` per case, 0 `animate-parameter-in-end`. SC-006: 1 `control_flow` each, equal to the counts of the `on enter` / `on leave` reference programs. SC-011: 1 `missing-dependency` with `selectedElement` in the message; `compile` rejects with `kind: 'ValidationError'` at the call; `selectElementFix(document, diagnostic)?.title === 'Insert selectElement("")'`. |
| FR-002 / SC-002 | `language/src/__tests__/keyword-identifiers.spec.ts` | new `describe('init as a name')` (beside `describe('Keywords as names')`, `:26`): `it.each` over the seven SC-002 sources | `getErrors(doc)` empty and `Effect.runPromise(compile(src))` resolves for each. The five `event-actions/valid/*.eligian` fixtures are covered by their existing compiler specs, run unchanged in the gate. |
| FR-007, FR-008, FR-012 / SC-007, SC-008, SC-012 | `language/src/compiler/__tests__/init-block.spec.ts` (NEW) | `describe('init action')`: `it('after init-globaldata')`, `it('alone without runtime globals')`, `it('start and end lists')`, `it('empty block')`, `it('end list sees start-list consts')` (FR-001, FR-007); `describe('action-body rules')`: `it.each(['action call', 'endable call in the end list', 'with', 'for', 'if / else', 'interaction'])` | `config.initActions.map(a => a.name)` `toEqual` `['init-globaldata', 'init']` / `['init']`; `systemName` maps; empty lists. End-list consts: `init [ const c = "#a" selectElement(c) ] [ selectElement(c) removeClass("x") ]` (with a `layout` / `styles` that define `#a` and `x`) validates with `getErrors(doc)` empty, and `compile` resolves with the `init` action's `endOperations[0]` (`systemName: 'selectElement'`) having `operationData.selector === '#a'`. SC-008: the init list's `systemName` sequence `toEqual` the one from the same statements in an `on enter` / `on leave` reference program (end-list endable call: `['requestAction', 'endAction']`); the interaction's `__on__…` action is in `config.actions`. SC-012: `transformer-golden.spec.ts` runs unchanged (no `-u`) and `git diff --stat` of its snapshot is empty (compliance). |
| FR-009 / SC-009 | `language/src/compiler/__tests__/origin.spec.ts` + fixture `language/src/compiler/__tests__/__fixtures__/origins/init-block.eligian` (NEW: `styles "./styles.css"`, an action `show(sel) [ selectElement(sel) addClass("on") ]`, `init [ selectElement("#box") addClass("on") with "#a" { addClass("on") } show("#b") ] [ removeClass("on") ]`, one timeline); `cli/src/__tests__/mcp-knowledge.spec.ts` (existing drift test `:1422`); `cli/src/__tests__/mcp-compile.spec.ts` `describe('explain')` (`:444`) + fixture `cli/src/__tests__/__fixtures__/mcp/compile/explain/init-block.eligian` (+ `layout.html`) | `it('init block operations are origin init; with and call keep theirs')`; `it('explain marks init-block operations')`; the existing `it.each(OPERATION_ORIGINS)('origin %s occurs')` (`origin.spec.ts:106`) covers `'init'` through the new fixture: it scans every top-level `origins/*.eligian` (`ORIGIN_FIXTURES`, `:48-51`) and fails as soon as module 3 adds `'init'` unless the fixture is in the same task group | The new `it` reads `origins.get('init-block.eligian')!`'s map as the lifecycle test does (`:114-116`): the `init` action's direct `selectElement` / `addClass` / `removeClass` have origin `init`, the `with` operations `with`, the `show` call's `call`; `sourceMap.origins.get(op.id)` per operation; `OPERATION_ORIGINS` `toContain('init')`; `eligian_compile` with `explain: true` through the in-process MCP client the file already uses: the `addClass` operation has `origin: 'init'` and `explain.rules.init` `toEqual(ORIGIN_RULES.init)`. |
| FR-010 / SC-010, FR-019 / SC-018 | `language/src/compiler/__tests__/eligian-map.spec.ts` | `describe('init block in the map')`: `it('one kind init action named init')`; `describe('locateInitFailure')`: `it('exact for a start path')`, `it('through a called action')`, `it('setData ambiguity: init-globaldata first, one alternative')`, `it('end phase searches end lists only')`, `it('unknown path: undefined')` | `Object.values(map.actions).filter(a => a.kind === 'init' && a.name === 'init')` length 1, `location.line` = keyword line, `start[1].location` line/column of `addClass`; locator results per SC-018 (`exact`, `location`, `via`, `alternatives.length`). |
| FR-014 / SC-019 | `language/src/lsp/__tests__/document-symbols.spec.ts` | `it('lists the init block in source order')` | names in order; the `init` symbol's `kind === SymbolKind.Event`, `detail === eventSummary(block.startOperations)`, `selectionRange` = the keyword's range. |
| FR-015 / SC-020 | `language/src/lsp/__tests__/formatter.spec.ts` | `it('init block: blank line before, lists as blocks')`, `it('idempotent')` | the SC-020 input formats to the SC-020 output (`toBe`); formatting the output again returns it unchanged. `fmt:examples` in the gate. |
| FR-016 / SC-021 | `language/src/__tests__/completion.spec.ts` | `describe('init keyword (spec 060 phase 2)')`: `it('offered between top-level statements')`, `it('offered right after a closed init block')`, `it('inside init [ ]: operations and actions, no keyword')`, `it('inside an action body: no keyword')` | items filtered by `kind === CompletionItemKind.Keyword && label === 'init'`: length 1 / 1 / 0 / 0; inside `init [ | ]` labels contain `selectElement` and the program's local action. |
| FR-017 / SC-022 | `language/src/__tests__/hover-provider.spec.ts` | `it('init keyword hover')`, `it('an action named init keeps its hover')` | markdown contains `engine.init()`, `destroy`, `init-globaldata`; at `init()` the action's hover (its signature text). |
| FR-018 / SC-023 | `language/src/__tests__/textmate-grammar.spec.ts` | existing `describe('every keyword in eligian.langium is scoped')`; new `it('init is a keyword before [ but not before (')` | `scopeOf('init [', 'init')` matches `/\.eligian$/`; `scopeOf('init()', 'init')` is `undefined`. |
| FR-024 / SC-024 | `language/src/__tests__/canvas-controller-placement.spec.ts` (NEW) | `describe('canvas-controller-in-timeline')`: `it.each` warned places (`at` start, `at` end, sequence item start/end, `each`, `then`, stagger start, `for` in `at`), `it.each` unwarned places (`init`, action body, event action, `on enter`, `on leave`), `it('LottieController never')`, `it('bare call: also operation-in-timeline-event (C-5)')` | exactly 1 / 0 warnings with `data.code === 'canvas-controller-in-timeline'`; its range `toEqual` the `"CanvasController"` literal's CST range; message `toContain('init')` and `toMatch(/loop/)`. |
| FR-025 / SC-025 | same file, `describe('Move to init')` | one `it` per SC-025 bullet: `it('creates the init block and deletes the emptied event')`, `it('appends to an existing init block')`, `it.each(['with', 'target', 'no selection'])('selector from %s')`, `it('own list before sibling list')` (A-1's new bullet, C-13), `it('bare call')`, `it('event keeps a statement')`, `it('program-level constant')`, `it.each(['for', 'if', 'for item', 'local const', 'stagger item', 'with <local>'])('not movable: %s')`; owners other than `at` (FR-025 step 5, module 13 step 4): `it('a sequence item is deleted whole, the other items stay')`, `it('an emptied each clause goes, the sequence block and its items stay')`, `it('an emptied stagger block with literal arguments is deleted')` | `moveToInitCodeActions(document, warnings)`; apply the edits with `TextDocument.applyEdits` (vscode-languageserver-textdocument), re-parse with `ctx.parse`, then: 0 `canvas-controller-in-timeline` and 0 errors; the `InitBlock.startOperations` CST texts `toEqual` the expected two; no `removeControllerFromElement`; no `TimedEvent` for `0s..5s`; formatting the result returns it unchanged (the formatter test helper of `formatter.spec.ts`). Own list before sibling: `at 0s..5s [ selectElement("#stage") addController("CanvasController", "R") ] [ selectElement("#other") removeControllerFromElement("CanvasController") ]` → start list texts `['selectElement("#stage")', 'addController("CanvasController", "R")']`, no `#other` left, no `TimedEvent`. Sequence item: `sequence { for 5s [ selectElement("#s") addController("CanvasController", "R") ] for 3s [ addClass("x") ] }` → one `SequenceItem` left, its CST text the `for 3s` item. Each clause: `sequence each [ selectElement("#s") addController("CanvasController", "R") ] { for 5s [ addClass("x") ] }` → the `SequenceBlock` remains with `prelude.length === 0`, its CST text has no `each`, `items.length === 1`. Stagger: `stagger 200ms ["#a", "#b"] for 1s [ selectElement("#s") addController("CanvasController", "R") ]` → no `StaggerBlock` left. Not movable: the warning is present and the result is `[]`. |
| FR-026 / SC-026 | `language/src/__tests__/diagnostic-code-registry.spec.ts`; `cli/src/__tests__/mcp-knowledge.spec.ts` | existing tests | `NEW_CODES` gains both codes; the `diagnostics.md` line check, the new probe (compiled by the generator), the AGENTS.md block ≤ 8192 bytes with its current chunk lines (`agentsMdBlock`). Needs a fresh `pnpm -C packages/cli build`. |
| FR-013 / SC-013, FR-020 / SC-014, SC-015, FR-023 | `cli/src/__tests__/smoke-init-block.spec.ts` (NEW) + `cli/src/__tests__/__fixtures__/init-block/{layout.html, stage.eligian, boom-start.eligian, boom-end.eligian, boom-two.eligian, boom-mixed.eligian, missing.eligian, host.ts}` | `describe('init block on the real engine')` (SC-013): `it('ready after init and after stop')`, `it('destroy runs the timeline end, then the init end list')`, `it('seek, switch and stop never run the end list')`, `it('destroy detaches a controller the end list leaves attached')`; `describe('smoke')`: `it('visible at 0 and after a loop wrap (SC-014)')`, `it('also with determinism')`, `it.each` over the SC-015 cases, `it('mixed AggregateError: located and unlocated inner errors')` (C-7); `describe('initFailureProblems')`: `it('a teardown inner error is dropped')` (C-7), `it('innerErrors reads an aggregate structurally')` (C-10) | SC-013: `compileFile`, then `EngineFactory` / `EligiusResourceImporter` from `await loadEligius()` on `await smokeWindow()` (`smoke/dom-environment.ts`) with a test importer holding `record(tag)` and a test controller (`detach` spy), as `smoke-canvas.spec.ts` builds its renderer; `classList.contains('ready')`; the recorded array `toEqual(['tl-end', 'init-end'])`; no `'init-end'` after seek / switch / stop; `detach` called once. SC-014: `smokeConfig(config, map, { scenario, sourceDir })` → `problems` `[]`, three assertions passed; then `{ determinism: true, scenario }` → `[]`. SC-015: `boom` / `boom2` declared in `extensions "./host.ts" { operation boom() operation boom2() }` and supplied through `SmokeOptions.registrations.operations` (`smoke-runner.ts:132-136`), so no host bundling runs; per case the count of `smoke-engine-error` / `smoke-run-failed` and `location.line` / `.column` of the `boom()` call; the unlocated case passes `{ ...map, actions: Object.fromEntries(Object.entries(map.actions).filter(([, a]) => a.kind !== 'init')) }`; the selector case with `strict: true`. The SC-015 "boom-two" case gets a real `AggregateError` from the real engine (Node throws it, `ef.mjs:13940-13941`); the test only reads `problems`, so it names no `AggregateError` type. Mixed (C-7): `boom-mixed.eligian` declares `extensions "./host.ts" { operation boom() controller Thrower() }` and has `init [ selectElement("#stage") addController("Thrower") ] [ boom() ]`; `registrations` supplies `operations: { boom }` and `controllers: { Thrower }` (`IEligiusResourceRegistrations.controllers`, `eligius/dist/locale-manager-7a5b3126.d.mts:2143-2148`), a class whose `detach` throws `Error('detach failed')` (no operation context); `destroy()` collects the end-list failure and the detach failure into one array (`ef.mjs:13895-13913`) → exactly 1 `smoke-engine-error` at the end-list `boom()` and exactly 1 `smoke-run-failed` whose message contains `detach failed`. Teardown drop (unit, against `boom-end.eligian`'s map): `initFailureProblems(new InitPhaseFailure('end', aggregate), map)` where `aggregate = Object.assign(new Error('2 errors'), { errors: [located, Object.assign(new Error(TEARDOWN_MESSAGE))] })` and `located` is an `Error` with `operationSystemName: 'boom'`, `operationIndex: 0`, `operationPath: [{ systemName: 'boom', index: 0 }]` → exactly 1 problem, `smoke-engine-error`. `innerErrors`: an aggregate built through `globalThis` with a cast (`new (globalThis as unknown as { AggregateError: new (errors: unknown[], message?: string) => Error }).AggregateError([a, b])`) gives `[a, b]`; an `Error` with an `errors` array gives that array; a plain `Error` gives `[error]`; a non-`Error` with `errors` gives `[value]` (test tsconfig lib is ES2020 too, C-10). |
| FR-021 / SC-016 | `extension/src/extension/preview/__tests__/preview-panel-messages.spec.ts`; `extension/media/__tests__/preview-messages.spec.ts` | `describe('PreviewPanel init failures (spec 060)')`: `it('located start failure: one diagnostic, Go to Source only')`, `it('unlocated: the generic notification only')`, `it('end failure after a recompile: located against the current map')`, `it('end failure whose operation changed: generic only')`; webview `describe('init failures')`: `it('(a) start rejection posts initFailure')`, `it('(b) a rejected destroy does not abort the reload')`, `it('(c) a rejected destroy on the destroy command posts initFailure and drops the engine')` (A-4, C-11) | Extension side as the existing `describe('PreviewPanel runtime errors (audit idea #14)')` (`:436-…`) does: the `eligius-runtime` collection's diagnostics for the document (count, `range.start`), `showErrorMessage` calls (texts, with / without `'Go to Source'`). Webview side: the hoisted fake engine (`media/__tests__/preview-messages.spec.ts:18-70`) gains a configurable `init` / `destroy` rejection; (a) the posted `initFailure` payload `toMatchObject({ phase: 'start', operationSystemName: 'boom', operationIndex: 1, operationPath: [{ systemName: 'boom', index: 1 }] })` and no `error` message; (b) a payload with `phase: 'end'`, and `h.initCalls === 2` after the second `initialize`; (c) after one `initialize`, `send({ type: 'destroy' })` with the fake `destroy` rejecting with the operation-context Error: one `initFailure` with `phase: 'end'`, no `error` and no `destroyed` message; a following `initialize` leaves `h.destroyCalls` at its value after the `destroy` command (the dropped engine is not destroyed again) and `h.initCalls === 2`. The rejection is a plain `Error` with fields (the test needs no aggregate). |
| FR-022 / SC-017 (as amended by A-2) | `cli/src/__tests__/dev-client.spec.ts`; `cli/src/__tests__/runtime-reports.spec.ts`; `cli/src/__tests__/dev-server.spec.ts` | `describe('runtime reports')` (`:122`): `it('an init rejection posts one engine-error with its operation context')`; parser: `it('engine-error without actionId parses')` (the existing `'an engine-error without actionId'` row of the `rejects %s` table, `runtime-reports.spec.ts:81-84`, is **removed** from that table: it is exactly this accepted case), `it('engine-error without phase is rejected')` (a new row of the same table; the `phase: 'middle'` row `:85-88` stays); server: `it('an init failure is printed and stored at its source')` | page: the `hookEngine()` fake (`:155-169`) gains `init: () => Promise.reject(err)`; the test calls `engine.init().catch(console.error)` (the bundle's path); `posts()` `toEqual` exactly one report `{ kind: 'engine-error', phase: 'start', message: 'boom', operationSystemName, operationIndex, operationPath, … }` with no `actionId` and no `console-error`; `parseRuntimeReport(posts()[0])` defined. Server: the existing report-posting helper (`:332-345` pattern) with no `actionId`; printed line matches `/<file>:<line>:<column>/` of `boom()`; `dev-errors.json` entry `kind: 'engine-error'`, `action: 'init'`; an `init-globaldata` case `action: 'init-globaldata'`. |
| FR-027, FR-030, FR-031 / SC-027, FR-028 / SC-028 | none (compliance greps, `git diff --stat packages/cli/src/mcp/brief/`) + the example gates | | The tour's `#cf-code-files` line is checked by A-3's markup grep (module 19), not by a grep for the literal `init [`. |
| SC-029 | gates | | Build integration below. |

## Build integration

- **package.json / exports / files**: no change in any package. `packages/cli/esbuild.mjs` unchanged: `smoke/init-failure.ts` is workspace source bundled into `dist/cli.mjs`; no new external (`package-bin.spec.ts` keeps passing). `@eligian/language`'s root re-exports `locateInitFailure` through `compiler/index.ts` (no exports-map change).
- **MCP start path**: `smoke/init-failure.ts` is imported by `smoke-runner.ts`, which is in `eligian mcp`'s static graph. Invariant: declarations only, type-only import of `EligianMap` / `SmokeProblem`, a value import of `locateInitFailure` (`@eligian/language`, already in the graph) and of `engineErrorText` / `inFile` / `isTeardownReport` (already in the graph); no top-level statements other than declarations, no `console.*` / `process.std*`. No ES2021 global is named (no `AggregateError`, C-10), so `tsc -b` under the repo's ES2020 lib accepts the module and `media/preview.ts` alike.
- **Grammar**: `pnpm langium:generate` first (AGENTS.md checklist item 4); the regenerated files in the same task group as the grammar edit.
- **CHANGELOG**: module 19. LANGUAGE_SPEC: module 19. No README or AGENTS.md change (spec Edge cases: the AGENTS.md block is untouched).
- **Gates** (SC-029, AGENTS.md checklist): per task group `pnpm typecheck` and scoped vitest (`pnpm -C packages/language exec vitest run <files>`, `pnpm -C packages/cli exec vitest run <files>`, `pnpm -C packages/extension exec vitest run <files>`), `pnpm check`; `pnpm effect:check:language` after modules 3 and 14; `pnpm run check:examples` right after the grammar group (roadmap §6). Last group: `pnpm build`, `pnpm typecheck:tests`, `pnpm check`, `pnpm test`, `pnpm run ci`, `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm effect:check`, `pnpm test:coverage:ci`.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Keyword growth breaks a program that uses `init` as a name** (roadmap §6). | `init` in `ActionName` and `Identifier` (FR-002); SC-002's seven forms; the five event-action fixtures with `action init()` compile in the gate; `check:examples` on the tour after the grammar group. |
| **The D6 refactor (module 6) changes D6's behaviour.** | Pure extraction; the phase 1 `frame-parameter-validation.spec.ts` cases (every owner row, default-deny) run unchanged in the same group. |
| **A timeline end failure during `destroy()` is located in the init block** (C-8). | Recorded; only when the path fits an init end list exactly. The located report still names the failing operation's name, which a reader can check. |
| **Preview race between the webview's answer and the map replacement** (C-3). | The map is replaced before `initialize` is posted; SC-016's end-failure test delivers the message after a recompile. |
| **Duplicate dev reports** (C-2). | The `WeakSet` of posted init failures; SC-017 (A-2) asserts no `console-error` after `engine.init().catch(console.error)`. |
| **Concurrency on the shared Langium services** (MCP `eligian_check` / `eligian_compile` calls, editor + CLI). | `transformInitBlock` threads the constant map through the scope, no module state; the validators and the quick fix are pure AST reads; `detectContext` reads the AST only; the completion `actionCompletionCache` is a `WorkspaceCache` (`eligian-completion-provider.ts:84`). |
| **jsdom globals** (the shared smoke window). | No new stand-in or prototype patch; the SC-013 test uses `smokeWindow()` as `smoke-canvas.spec.ts` does and resets `document.body` per test. |
| **stdout pollution** (`--format ndjson`, MCP frames). | No new output path; init failures go through `report` (existing writers). `init-failure.ts` writes nothing (Build integration). |
| **Startup time** (`eligian mcp`). | One small declaration-only module joins the static graph; no new external import. |
| **Windows paths.** | Locations come from the map and `inFile`; SC-015 / SC-017 compare line and column, not path spelling; the *Move to init* edits are LSP ranges. |
| **Coverage thresholds (language).** | Every new branch has a case: duplicate blocks, both lists in pairing and dataflow, the shared const scope of the two lists, each D7 owner row and non-owner, every movability rule, each selector source in its order (own list before sibling), each deletion owner (`at` event, sequence item, `each` clause, stagger block), existing / new `init` block, locator exact / alternatives / end / undefined. `test:coverage:ci` in the last group. The CLI and extension branches (mixed aggregate, dropped teardown inner error, `innerErrors`, `destroyEngine`'s catch) have their cases in the SC-015 / SC-016 rows. |
| **An ES2021 global in ES2020 code** (C-10). | `innerErrors` is structural in both places; `pnpm typecheck` in groups 9 and 11 catches a regression. |
| **Formatter idempotence of the quick fix's output.** | The fix writes the formatter's own layout (two-space list, blank line before / after); SC-025 formats the result; multi-line call texts are re-indented. |
| **`map-program-and-config` probe breaks the CLI build.** | The probe is compiled by `generate:knowledge` on every CLI build; a failure names the chunk and probe index. |

## Suggested task groups (for tasks.md)

1. **Spec amendments** A-1 to A-4 into spec.md (Review notes entries). Gate before everything else.
2. **Grammar**: `eligian.langium` + `pnpm langium:generate`; SC-001 / SC-002 / SC-004 tests; `check:examples`.
3. **Codes and overlays** [P with 2 after generation]: two `SOURCES` entries, `NEW_CODES`, two overlay files.
4. **Compiler**: `getInitBlocks` + message; `'init'` origin + `ORIGIN_RULES.init` + the origins fixture `__fixtures__/origins/init-block.eligian` (same group: `origin.spec.ts:106` fails without it); `transformInitBlock` + `ast-transformer.ts`; SC-003 (transformer half), SC-007, SC-008, SC-009, SC-012, the end-list const test; `effect:check:language`.
5. **Validation**: `checkSingleInitBlock`, `checkControlFlowPairingInInit`, dataflow branch; SC-003, SC-005, SC-006, SC-011.
6. **Map locator** [P with 5]: `locateInitFailure` + export; SC-010, SC-018.
7. **IDE** [P with 5–6]: outline, formatter, completion context, hover, TextMate; SC-019–SC-023.
8. **D7**: `operationListOwner` extraction (phase 1 tests green), `CanvasPlacementValidator`, registration; SC-024. Then `move-to-init-fix.ts` + provider hook; SC-025.
9. **Smoke** (after 6): `init-failure.ts` (with `innerErrors`), the six wrapped steps, the outer catch; SC-013, SC-014, SC-015, the C-7 mixed / teardown cases.
10. **Dev** [P with 9]: client hook, `runtime-reports.ts` (+ the `runtime-reports.spec.ts:81-84` row moved to the accepted cases), `dev-server.ts`; SC-017.
11. **Preview** [P with 9–10]: `media/preview.ts` (reload destroy, `destroyEngine`, `innerErrors`), `PreviewPanel.ts`; SC-016 (a)–(c).
12. **Reach**: `map-program-and-config.md`, LANGUAGE_SPEC, tour, CHANGELOG; SC-026, SC-027, SC-028.
13. **Final gates**: SC-029, `compliance.md`.

## Open questions

1. **A-1's rule for the supplying `selectElement`** (C-1): the plan deletes it only when the moved call is the only statement after it in its list, and deletes an emptied `with` with its call. The alternative, leaving SC-025's first case to keep `at 0s..5s [ selectElement("#stage") ]`, would require rewriting SC-025 instead. Recommended: A-1 as written (non-blocking unless the user prefers the SC rewrite).
2. **C-3** moves the preview's map assignment before `initialize`. If the user prefers not to touch that order, FR-021's end-failure case keeps a small race (the answer could be located against the old map and then cleared). Recommended: the move.

## Review notes

- Plan written 2026-12-20 from the reviewed spec. Corrections C-1 (SC-025 vs FR-025 steps 1 and 5) and C-2 (the dev init failure is a `console-error`) need spec amendments A-1 and A-2 before tasks.md; C-3–C-9 are plan readings that change no FR / SC text.
- Plan review round 1 (2026-12-20), all nine issues applied, none rejected:
  - (major) *Move to init* bound the selector through `guessSelector`, which checks the sibling list first: module 13 now has its own resolver `selectionAt` returning `{ text, source, node }` in FR-025's order (`with`, own list, sibling list, `target`, `""`); A-1's deletions are driven by `source` / `node`; A-1 states the order in FR-025 step 3 and adds an SC-025 bullet; new test `it('own list before sibling list')` (C-13).
  - (major) SC-027's `init [` is token markup in `layout.html`: amendment A-3 states the markup grep and the rendered text; module 19 names the exact line and check (C-12).
  - (major) `AggregateError` is not in the ES2020 lib: `innerErrors` is structural in `smoke/init-failure.ts` and duplicated in `media/preview.ts`; the lib stays ES2020; tests build aggregates through `globalThis` or as an `Error` with `errors` (C-10).
  - (minor) `runtime-reports.spec.ts:81-84`'s "engine-error without actionId" row moves from the rejected table to SC-017's accepted case (module 17, Test plan, group 10).
  - (minor) `origin.spec.ts:106` needs an `init` origins fixture: `__fixtures__/origins/init-block.eligian` added to the SC-009 row and task group 4.
  - (minor) Sequence item, `each` clause and stagger deletions now have tests; module 13 step 4 states the emptied `each` / `then` clause is deleted and a literal-argument stagger block is moved and deleted (FR-025 names no stagger exclusion beyond item names, so it is not made non-movable).
  - (minor) C-7's mixed-aggregate and teardown-drop branches have tests (`boom-mixed.eligian` with a throwing host controller; a unit case for the teardown drop).
  - (minor) End-list const visibility (FR-001 / FR-007) has a compiler test.
  - (minor) The preview's `destroyEngine` path (compile error, `destroy` command) now posts located end failures and drops the engine; amendment A-4 adds it to FR-021 and a webview case (c) to SC-016 (C-11).
