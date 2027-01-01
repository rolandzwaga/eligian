# Feature Specification: canvas rendering, Phase 2: the `init` block

**Feature**: spec 060 (frame parameters, canvas renderers, pinned labels and shaders), Phase 2 of `specs/060-canvas-rendering/roadmap.md` §4
**Branch**: `chore/eligius-4.4.0` (phase 0 is `69b789d`, phase 1 `1c12d95`)
**Created**: 2026-12-20
**Status**: Draft (plan stage; amendments A-1 to A-4 applied)
**Input**: roadmap §4 "Phase 2: the `init` block (D1, D2)", the goal in §1, phase 0 in §2, the binding decisions D1, D2, D6 (with its amendment) and D7 in §3, the tests in §5 and the risks in §6; the Eligius hand-off `../eligius/specs/008-webgl-support/eligian-handoff.md`, sections H3a, H4(e) and H8 and "Things to keep in mind"; the phase 1 spec's hand-over to phase 2 (`phase-1-operations-controllers/spec.md`, "Non-goals", Phase 2 bullet). The hand-off's line numbers into Eligian date from 2026-12-20 and were checked again. Every claim about existing code below was checked on 2026-12-20 with typegraph (`ts_module_exports`, `ts_navigate_to`) or with Grep and Read, and is cited as `file:line`. Eligius behaviour is cited from the installed package (`node_modules/eligius/dist/engine-factory-021f1589.mjs`, eligius **4.4.1** in the working tree, see "Differences") and from `../eligius/src` and `../eligius/README.md`, which are read as references and never imported.

## Overview

Eligius runs the start operations of its `initActions` once, inside `engine.init()`, and their end operations once, when the engine is destroyed (`../eligius/README.md:187-190`). A canvas belongs there: `engine.init()` then waits for the renderer's `setup`, and the canvas and its context live as long as the engine (`../eligius/README.md:845-853`). Today an Eligian program cannot put its own operations into `initActions`. The compiler emits only `init-globaldata`, the `setData` of program-level variables (`packages/language/src/compiler/ast-transformer.ts:136-175`).

Phase 2 adds a program-level block (D1, D2):

```eligian
init [
  selectElement("#stage")
  addClass("ready")
] [
  selectElement("#stage")
  removeClass("ready")
]
```

The block compiles to one more init action, named `init`, after `init-globaldata`. The first list holds the start operations. The second list is optional and holds the end operations, which run when the engine is destroyed. Both lists are compiled with the rules of an action body. The phase also covers:

- the IDE: outline, formatter, keyword completion, hover and TextMate;
- runtime errors in an init operation, located at their source in smoke, the preview and `eligian dev`;
- D7: a warning for a `CanvasController` attached in a timeline event (`at`, `sequence`, `stagger`; not `on enter` / `on leave`), with a *Move to init* quick fix that is offered only when the call can move verbatim (D7 lands in this phase, not in phase 3);
- reach: LANGUAGE_SPEC, the `eligian_docs` knowledge, the tour and CHANGELOG.

Exit (roadmap §4 phase 2): "as phase 1, plus init-action tests in the compiler and smoke (an `init` block's `selectElement` + `addClass` is visible at position 0 and survives a loop)". "As phase 1" means `pnpm run ci`, `pnpm test`, the example gates and `effect:check` are green (roadmap §4 phase 1, "Exit").

## Scope and non-goals

**In scope** (roadmap §4 phase 2, items 1–6, quoted):
1. "**Grammar**: `InitBlock: 'init' '[' start operations ']' ('[' end operations ']')?` (D2) at program level, at most one per program (validator); `init` stays usable as an identifier (keyword-as-identifier lists, `RESERVED_KEYWORDS` ×2, `NAME_RULES`, parser regression test). Not allowed in `library` files."
2. "**Transformer**: one init action named `init`, after `init-globaldata`, with the first list as start operations and the optional second list as end operations (run on engine destroy; check in Eligius which teardown order applies to controllers attached in the start list), compiled with the same rules as an action body (action calls, `with`, `for`, `if`, erased parameters). `origin: 'init'` for `explain`."
3. "**IDE**: outline entry, formatter rule, completion of the keyword at program level, hover, the TextMate grammar."
4. "**Map and errors**: `eligian-map.ts` already maps `initActions`; check that a runtime error in an init operation is located (preview, smoke, dev)."
5. "**D7**: the `CanvasController`-in-a-timeline warning and the *Move to init* quick fix (or in phase 3, once renderers exist)." Decided: this phase, not phase 3 (FR-024, FR-025).
6. "**Reach**: LANGUAGE_SPEC section, the brief tree (an `init` question only if it changes what the agent asks; else none), `eligian_docs` chunk, the tour's *Files & Imports* chapter or the keyword list."
- From the phase 1 hand-over (binding): "the phase 2 spec must add an SC asserting one `animate-parameter-placement` error for `animateParameter` inside `init [ … ]` and one inside its end list `init [ … ] [ … ]` (D2)". This is SC-005.
- From §5: "parser keywords (P2 …)".
- From §6: "Keyword growth (`init`, …): … run `check:examples` on the tour after each grammar change."

**Non-goals: what later phases own** (roadmap §4, quoted):
- **Phase 3**: "`HostRenderer: 'renderer' name=ActionName;`", "`hostRenderers(context)` …; validators H4(a) … H4(b)", "`customRenderers` … `E320`", the CLI, preview and MCP `renderers` reach, "`CanvasController` and `PinnedLabelController` overlays from `do-not-use` to `constrained`". In phase 2 a `CanvasController` in `init` still names a renderer that no `.eligian` program can declare, and its `renderer` argument is not checked. The `CanvasController` and `PinnedLabelController` overlays stay `do-not-use`.
- **Phase 4**: the `shader` asset type, `template:` names (D3), the templates maps and the D4 sidecar.
- **Phase 5**: "LANGUAGE_SPEC 3.2.5 (H8): … the `init` block" (the canvas-oriented section, beyond this phase's own `init` section, FR-026), `examples/canvas-globe/`, the canvas chapter of the tour, the new canvas `eligian_docs` chunks, README, extension snippets and the MCP eval case.
- Roadmap §1 non-goals hold: no frame events in the DSL, no WebGL / three.js / GLSL tooling, no migration for the key erasure (H7).
- **No `init` in `library` files.** The `Library` rule (`packages/language/src/eligian.langium:66-67`) is not changed (FR-004).
- **No change to how `on enter` / `on leave` compile.** Phase 2 does not move lifecycle blocks into init actions.

## User scenarios and testing

### User story 1: an author sets up the stage once (P1)

The author writes `init [ selectElement("#stage") addClass("ready") ]` above a looping timeline. The class is on `#stage` at position 0. It stays there through seeks, loop wraps and timeline switches, because init actions run once, not per timeline pass.

**Independent test**: SC-007, SC-013, SC-014.

**Acceptance scenarios**:
1. **Given** that program, **When** `eligian check` runs, **Then** it reports 0 errors and 0 warnings.
2. **Given** the compiled JSON, **When** it is read, **Then** `initActions` holds one action named `init` with the two operations, after `init-globaldata` when the program has runtime globals.
3. **Given** `eligian smoke` on the program, **When** the scenario of SC-014 runs, **Then** `#stage` has `ready` at position 0 and after a loop wrap, and smoke reports no problem.

### User story 2: an author cleans up on destroy (P2)

`init [ … ] [ selectElement("#stage") removeClass("ready") ]`: the end list starts with nothing selected (FR-011) and runs when the engine is destroyed (the preview reloading, a host calling `destroy()`). It does not run on `stop`, a loop, a seek or a timeline switch.

**Independent test**: SC-013.

### User story 3: an init error points at its source (P2)

A host operation in `init` throws. `eligian smoke`, the preview and `eligian dev` report the error at the failing call's line and column, not as an unlocated run failure.

**Independent test**: SC-015, SC-016, SC-017.

### User story 4: a canvas attached in a timeline is moved to `init` (P3)

`at 0s..60s [ selectElement("#stage") addController("CanvasController", "Globe", "globe") ]` gets a warning that explains why canvases belong in `init`. The quick fix *Move to init* moves the attach, with its selection, into the program's `init` block, and creates the block when the program has none. A call that cannot move verbatim (inside `for` / `if`, or using names local to the event) keeps the warning and gets no fix (FR-025).

**Independent test**: SC-024, SC-025.

## Requirements

### Functional requirements

#### Grammar (roadmap §4 phase 2 item 1, D1, D2)

- **FR-001** The grammar gains the rule

  ```
  InitBlock:
      'init' '[' (startOperations += OperationStatement)* ']'
      ('[' (endOperations += OperationStatement)* ']')?;
  ```

  as a new alternative of `ProgramElement` (`eligian.langium:78-79`, today `EventActionDefinition | ActionDefinition | Timeline | VariableDeclaration`). The second list is optional (D2). Without it, `endOperations` is empty. The property names `startOperations` / `endOperations` are deliberate: the consumers keyed on those property names then apply to the block unchanged. These are the end-block const scoping (`eligian-scope-provider.ts:490-493`), the end-block runtime-const check (`validators/expression-validator.ts:73-76`, `:129`) and the D6 placement map, whose unknown owners are an error (`validators/operation-call/frame-parameter-validator.ts:56-71`, `:100`). `pnpm langium:generate` regenerates `generated/`, which is not edited by hand.
- **FR-002** `init` stays usable as a name. `'init'` is added to the keyword-tolerant rules `ActionName` (`eligian.langium:493-495`) and `Identifier` (`:1000-1009`, so also `FeatureName`, which includes `Identifier`). Then `action init [ … ]`, a call `init()`, a parameter, `const`, `for` item or named import called `init`, an object key `init:` and a chain segment `.init` all keep parsing. The comment above `Identifier` (`:979-999`) is updated. `init` is a **contextual** keyword (it has meaning only at the start of a program statement). So the two `RESERVED_KEYWORDS` sets (`type-system-typir/types/typir-types.ts:26-40`, `validators/validation-constants.ts:18-35`) do **not** gain it. They list reserved keywords only, by their own doc comments (`typir-types.ts:19-25`, `validation-constants.ts:10-17`). `NAME_RULES` (`eligian-completion-provider.ts:56-61`, `eligian-parser-error-provider.ts:27`) holds rule names, not keywords, so it is unchanged too. See "Differences" D-1.
- **FR-003** A program has at most one `init` block. Each block after the first is an error with the new code `duplicate-init-block`, at its `init` keyword, with the message "A program has at most one 'init' block; merge the operations into the first one". The validator is registered in `programChecks` (`eligian-validator.ts:106-121`), after the model of `checkTimelineLifecycle` (`validators/timeline-validator.ts:116-124`). The transformer also fails on a second block with a `TransformError`, as `transformLifecycle` does for duplicate lifecycle blocks (`compiler/transformers/timeline-transformer.ts:245-253`).
- **FR-004** A `library` file cannot hold an `init` block. The `Library` rule (`eligian.langium:66-67`) admits only library imports and action definitions, so `init [ … ]` there is a syntax error. No validator is added. `checkLibraryContent` (`validators/import-validator.ts:36-59`) stays as it is.
- **FR-005** The control-flow pairing check runs on both lists, as in `on enter` / `on leave`: unbalanced raw `when` / `endWhen` / `otherwise` and `forEach` / `endForEach` operation calls in a list and in its nested `if` / `for` bodies are errors with code `control_flow` (`validators/control-flow-pairing.ts:7-16`, `:32-43`). The check is `checkControlFlowPairingInInit`, with the same body as `checkControlFlowPairingInLifecycle` (`validators/action-validator.ts:314-316`), registered for `InitBlock` beside the `TimelineLifecycle` entry (`eligian-validator.ts:208`). `break` / `continue` outside a loop is already reported for any owner (`BreakStatement` / `ContinueStatement` checks, `eligian-validator.ts:187-188`).
- **FR-006** (D6, phase 1 hand-over) `animateParameter` anywhere in an `init` block is the error `animate-parameter-placement`: in the start list, in the end list, and nested in `for` / `if` / `with` inside them. Eligius throws there at runtime ("in an init action, an event action or any other action it throws an error that starts with `animateParameter:`", `../eligius/README.md:710`). The check needs no code change: `InitBlock.startOperations` and `.endOperations` are not keys of `PLACEMENT_BY_OWNER`, so `animateParameterPlacement` returns `'other'` (`frame-parameter-validator.ts:81-101`), and `'other'` reports the error (`:221-226`). SC-005 pins it.

#### Transformer (roadmap §4 phase 2 item 2)

- **FR-007** `transformAST` (`compiler/ast-transformer.ts:93`) emits one init action for the program's `init` block:
  - **Name and position:** `name: 'init'`, appended to `initActions` after `init-globaldata` (`:168-174`) when that exists, else as the only init action.
  - **Operations:** `startOperations` is the start list and `endOperations` the end list, each compiled statement by statement with `transformOperationStatement(stmt, scope, isEndOperation, program, allActions)` (`compiler/transformers/operation-transformer.ts:171-177`). `isEndOperation` is `false` for the start list and `true` for the end list, so a call of an endable action in the end list ends it (`endAction`) and does not restart it.
  - **Scope:** both lists share one scope, `createEmptyScope(constantMap)` (`compiler/transformers/scope.ts:65`), as `transformLifecycle` does (`timeline-transformer.ts:257-270`). Foldable consts of the start list are then visible in the end list, which the scope provider already allows (FR-001).
  - **`allActions`:** the program's callable actions, the `programScope` that `resolveActionScopes` returns (`ast-transformer.ts:182`), as for event actions and timelines (`:236-257`).
  - **Empty block:** a block is emitted even when both of its lists are empty, as `on enter []` is (`timeline-transformer.ts:254-284`).
- **FR-008** The block compiles with the rules of an action body (item 2), with no init-specific code path:
  - Action calls expand to `requestAction` + `startAction`, or `endAction` in the end list.
  - `with`, `for`, `if` / `else`, `break` / `continue`, local `const` and interactions compile as they do in an `on enter` block.
  - An interaction (`on click "#x" play`) inside `init` gets its synthetic broadcast action, because `getInteractionStatements(program)` streams the whole program (`utils/program-helpers.ts:138-140`, used at `ast-transformer.ts:207`).
  - **Erased parameters:** `preserveErasedParameters` returns the operations unchanged when the scope has no action parameters (`compiler/transformers/erased-parameters.ts:81-88`). An `init` block has none, so the save / restore never applies there. That is correct, not a gap: there is no parameter to erase.
- **FR-009** (`origin: 'init'`) `'init'` is added to `OPERATION_ORIGINS` (`compiler/types/operation-origin.ts:7-24`). The block's operations whose origin is `'source'` are retagged `'init'`. Operations with a more specific origin keep it (`call`, `with`, `interaction`, `param-binding`, …). This is the retag `transformLifecycle` applies for `'lifecycle'` (`timeline-transformer.ts:272-275`). `ORIGIN_RULES` (`packages/cli/src/mcp/origin-rules.ts`, typed `Record<OperationOrigin, OriginRule>`) gains an `init` rule of at most 300 characters with `docs: 'map-program-and-config'`, next to `'init-globaldata'` (`:75-78`). The drift test in `mcp-knowledge.spec.ts` covers both.
- **FR-010** Source locations:
  - The init action's `sourceLocation` is the `InitBlock` node, and each operation carries its statement's location.
  - `buildSourceMap` already records every init action and its operations (`compiler/transformers/config-builder.ts:401-415`), and `buildEligianMap` already adds them with `kind: 'init'` (`compiler/eligian-map.ts:36`, `:92`).
  - No change to either is expected. SC-010 pins it.
- **FR-011** Operation-data dependencies (spec 047) cover the block. `OperationDataflow.analyzeDocument` (`dataflow/operation-dataflow.ts:160`) today walks event actions and timelines only (`:190-206`). It also walks the `init` block: the start list from a fresh `OperationDataTracker`, and the end list from a fresh one with `endBlock` true. This is the treatment of an inline `at` block's lists (`:237-239`) and of `on enter` / `on leave` (`:196-202`). So `init [ addClass("x") ]` reports the missing `selectedElement` in the editor, and the compiler, which runs the same analysis (`ast-transformer.ts:290-304`), fails the compile. The existing *Insert selectElement* quick fix (`lsp/select-element-fix.ts:102`) applies to it unchanged.
- **FR-012** Programs without an `init` block compile exactly as before: the same `initActions` (only `init-globaldata`, only when there are runtime globals), and every golden in `transformer-golden.spec.ts` unchanged.
- **FR-013** (Eligius teardown, item 2 "check in Eligius which teardown order applies") The compiled block relies on this behaviour of the installed engine, and a real-engine test pins it (SC-013):
  - **Start:** `engine.init()` awaits each init action's `start()` in configuration order (`node_modules/eligius/dist/engine-factory-021f1589.mjs:13727-13734`; source `../eligius/src/eligius-engine.ts:1309-1317`). So `init-globaldata` runs first, and an attach in the block, a `CanvasController`'s renderer `setup` included, holds `engine.init()` until it settles (`../eligius/README.md:756`, `:849`).
  - **End:** `destroy()` first ends the current timeline's active actions. It then ends the started init actions in **reverse** order (`engine-factory-021f1589.mjs:13907-13910`), which is `init` before `init-globaldata`. Only after that does it detach the controllers still attached inside the container (`:13911-13913`; source comment "After the end operations, so a removeControllerFromElement in them still finds its controller", `eligius-engine.ts:1593-1594`).
  - **Controllers attached in the start list:** an explicit `removeControllerFromElement` in the end list finds them, and one that no end operation removes is detached by `destroy()` anyway, if its element is inside `containerSelector`.
  - **Not on stop:** `stop()`, a loop wrap, a seek and a timeline switch do not run the end list. `_startedInitActions` is touched only by `init` and `destroy` (`eligius-engine.ts:398`, `:1316`, `:1589-1590`).
  - **Failures:** the init actions do not go through `_runActionMethod`. So a failing start operation rejects `engine.init()`, and a failing end operation rejects `destroy()` (an `AggregateError` when several fail). Neither emits the engine `error` event (`eligius-engine.ts:1309-1317`, `:1663-1674`, `:1889-1915`). FR-019–FR-022 depend on this.

#### IDE (roadmap §4 phase 2 item 3)

- **FR-014** Outline: `EligianDocumentSymbolProvider.getSymbols` (`lsp/eligian-document-symbol-provider.ts:70-84`) lists the `init` block in source order among the top-level symbols, as `init`. Its kind is `SymbolKind.Event`, like the lifecycle blocks (`:102-107`). Its detail is `eventSummary` of the start list, the summary the lifecycle blocks get (`:104`). Its selection range is the `init` keyword.
- **FR-015** Formatter: in `formatTopLevel` (`lsp/format-rules.ts:199-235`), an `init` block is a block declaration and gets one blank line before it, like an action or a timeline (`:223-228`). Its `[ … ]` lists follow the existing generic block rules (`formatBlocks`, `:241`): one statement per line when written over several lines, one-line blocks stay on one line, and `] [` between the two lists. `eligian fmt` uses the same rules, so `fmt:examples` stays clean.
- **FR-016** Completion:
  - **The keyword:** at the start of a program statement, the keyword `init` is offered. It comes from the `InitBlock` rule, and `filterKeyword` drops only keywords whose rule is in `NAME_RULES` (`eligian-completion-provider.ts:99-105`). Inside an operation list it is not offered as a keyword.
  - **Inside the lists:** the start and end lists are operation-list contexts. `detectContext` (`completion/context.ts:110`) sets `isInsideAction` for a cursor inside an `InitBlock`, as it does for `TimelineLifecycle` (`:174`, `:185-194`). So operations, actions and controller names are offered there as in `on enter`.
- **FR-017** Hover: hovering the `init` keyword of a block shows a markdown hover. It says that the start list runs once when the engine initialises (`engine.init()` waits for it, also for a canvas renderer's `setup`). It says that the optional end list runs once when the engine is destroyed, not on stop, loop, seek or timeline switch. And it names the compiled init action `init`, after `init-globaldata`. The branch sits in `EligianHoverProvider.getHoverContent` (`eligian-hover-provider.ts:90-226`) before the fallback to `super`.
- **FR-018** TextMate: `init` is scoped as a keyword in `packages/extension/syntaxes/eligian.tmLanguage.json`, in a pattern that does not match it before `(`. That is the guard the interaction verbs use (`:111`), so a call `init()` of an action named `init` is not highlighted as a keyword. `textmate-grammar.spec.ts` derives the keyword set from `eligian.langium` and requires every keyword to be scoped (`:132-145`), so it fails until this is done.

#### Map and errors (roadmap §4 phase 2 item 4)

- **FR-019** A failure in an init action is located. By FR-013 it arrives as a rejected `engine.init()` (start list) or `destroy()` (end list). It is an `Error` carrying `operationSystemName`, `operationIndex` and `operationPath` (`../eligius/src/action/action.ts:301-317`; installed `engine-factory-021f1589.mjs:1181`), but no `actionId`. `locateEngineError(map, error)` (`compiler/eligian-map.ts:175`) needs `error.actionId` (`:179`), so it cannot be used as is. A new exported function in `eligian-map.ts` locates such a failure against the map's actions of kind `'init'`, in the start lists for `init()` and in the end lists for `destroy()`:
  - it follows the `operationPath` with the existing `followOperationPath` (`:244`), so calls are followed;
  - one fitting init action gives an `exact` location;
  - more than one gives the first, plus `alternatives`;
  - none gives `undefined`.

  The result type is the existing `LocatedEngineError` (`:142`).
- **FR-020** Smoke: when the `init` or `destroy` step rejects with an error that FR-019 locates, the runner reports it as `smoke-engine-error` with the source location of the failing operation and the message text `engineErrorText` gives (`smoke/engine-error-format.ts:20`). It does not report the unlocated `smoke-run-failed` (`smoke/smoke-runner.ts:393-398`).
  - **Which engines:** the walk (`:309`, `:324`) and the scenario engine (`scenario.ts:332`, `smoke-runner.ts:352-353`). A failing walk step throws out of the outer `try` (`step`, `:283-287`; catch `:393`), so the scenario engine and the determinism reference engines (`smoke-runner.ts:382-391`, `determinism.ts:107`, `:120`) never start after it. The run then has **exactly one** report for the failure, whatever `scenario` / `determinism` say. The scenario engine runs alone when the walk selects no timeline (`timelines: []`, `smoke-runner.ts:194-198`), and reports a located failure the same way. The determinism reference engines start only after a clean walk, so a deterministic init failure never reaches them.
  - **Several end failures:** an `AggregateError` from `destroy()` gives one `smoke-engine-error` per inner error that FR-019 locates. An action's end list stops at its first failing operation, so one init block contributes at most one inner error (ruling 2026-12-20, T022).
  - **Unlocated:** an error that FR-019 cannot locate keeps today's `smoke-run-failed`, and no `smoke-engine-error` is added for it.
  - **Teardown:** a teardown report (`isTeardownReport`, `smoke/teardown.ts:12`) stays settled as today (`smoke-runner.ts:268-272`).
- **FR-021** Preview: when `await engine.init()` in the webview rejects (`packages/extension/media/preview.ts:141`, caught at `:177-196`), the webview also posts the failure's operation context and its phase (`start`). This is the same shape that `runtimeError` posts for engine `error` events (`:224-246`), with no `actionId`. `PreviewPanel` locates it with FR-019 and reports it like other runtime errors (`reportRuntimeError`, `packages/extension/src/extension/preview/PreviewPanel.ts:753`): an Error diagnostic with source `eligius-runtime` on the failing operation, and the notification with *Go to Source*.
  - **One notification:** a located init failure shows only that *Go to Source* notification and the diagnostic. The generic notification "Eligian Preview: <message>" that the webview's `error` message shows today (`PreviewPanel.ts:890-894`) is suppressed for it. An unlocated failure (FR-019 returns `undefined`) keeps the generic notification and adds no diagnostic.
  - **End failure of the previous engine:** a rejected `destroy()` of the previous engine before a reload (`media/preview.ts:116-121`) is handled the same way, with phase `end`. It must not abort the reload: today `await factoryResult.destroy()` sits in the same `try` as `engine.init()`, so a rejection jumps to the catch (`:177-196`) before `factoryResult` is cleared and before the new engine is created. After FR-021 the end failure is posted, the previous engine is dropped, and the new engine is created and initialised.
  - **Destroy without a reload:** a rejected `destroy()` in `destroyEngine` (`media/preview.ts:327-350`; run on a compile error, `:548`, and on the `destroy` command, `:588`) is posted the same way, with phase `end`, instead of today's plain `error` message (`:338-345`); the engine is dropped also when `destroy()` rejects, so the next `initialize` does not destroy it again.
  - **Which map locates it:** by the time the previous engine's `destroy()` rejects, `PreviewPanel` has already replaced `eligianMap` with the new compile's map and cleared the runtime diagnostics (`PreviewPanel.ts:466`, `:484-485`). A phase `end` failure is located against the **current** map with FR-019. If the located operation's `systemName` differs from the failure's `operationSystemName` (the current map's operation at that path is not the one that failed, because the end list was edited), the failure is reported unlocated: the generic notification only, no diagnostic. Otherwise the diagnostic is added after the clear, so the clear cannot remove it, and the *Go to Source* notification is shown without the generic one.
- **FR-022** `eligian dev`: an init failure reaches the dev server with its operation context and phase `start`. The page side changes: the client runtime posts the rejected `engine.init()`'s `operationSystemName`, `operationIndex` and `operationPath` with the report, not only its message, and posts no separate `console-error` or `unhandled-rejection` for the same rejection. The dev bundle never calls `destroy()` (see "Edge cases"), so there is no end-list failure to report in `eligian dev`. Today an init rejection is caught by the bundle's `ready.catch(console.error)` (`bundler/runtime-bundler.ts:266-267`) and reaches the dev server only as a `console-error` with its message (`dev/client-runtime.ts:63-66`).
  - **Wire kind:** the report is an `engine-error` (no new kind). `actionId` becomes optional in `EngineErrorReport` and in `parseRuntimeReport` and is absent for init failures. `phase` stays required, so an `engine-error` without `phase` is still rejected (`runtime-reports.ts:153-155` today rejects one without `phase` and needs an `actionId`). An `engine-error` report that carries an `actionId` behaves as before.
  - **Server side:** the dev server locates it with FR-019 and prints and records it like any `engine-error` report: printed with its location, and written to `.eligian/dev-errors.json` (`dev/dev-server.ts:460`, `dev/runtime-reports.ts:153-165`) with kind `engine-error` and `action: "init"` (`"init-globaldata"` when FR-019 locates it there). `DevErrorKind` (`:12-19`) gains no member, and `verification-ladder.md` and the README text on `dev-errors.json` stay unchanged. This matches smoke's `smoke-engine-error` for the same failure (FR-020).
- **FR-023** A selector miss in an init `selectElement` is already located: `selectorLocation` searches `config.initActions` (`smoke/engine-error-format.ts:68-89`). A test pins it (SC-015). No code change.

#### D7 (roadmap §4 phase 2 item 5)

- **FR-024** `addController("CanvasController", …)` gets the warning `canvas-controller-in-timeline` when its nearest enclosing operation list belongs to a **timeline event**. Authority: D7's own wording, "`CanvasController` attached in a timeline event" (`roadmap.md:53`); the hand-off says "attached in a timeline block" (H4(e), `eligian-handoff.md:104`). The warned owners are exactly those of the grammar's `TimelineEvent` (`eligian.langium:647-648`: `TimedEvent`, `SequenceBlock`, `StaggerBlock`), with their start and end lists, looking through `for` / `if` / `with`. `on enter` / `on leave` are `TimelineLifecycle` blocks, not timeline events, and are **not** warned. They run once per entry or exit of their timeline, not on a loop wrap or a seek, so a per-chapter canvas there stays a legitimate pattern. One diagnostic per call, at the call. Its range is the range of the first argument, the `"CanvasController"` string literal. The message gives the reasons of H4(e) and `../eligius/README.md:847-851`: a canvas attached by a timeline action is recreated on every loop wrap and backward seek, a browser keeps only about 16 live WebGL contexts, and `engine.init()` waits for a renderer's `setup` only in init. It ends "Move it to the program's `init` block". Calls in the `init` block, in action bodies, in event actions, in `on enter` and in `on leave` get no warning (see "Readings" R-3). `LottieController` and every other controller never do. The warning keys on the literal controller name, so it needs no renderer declaration.
- **FR-025** Quick fix *Move to init* on `canvas-controller-in-timeline`, added to `EligianCodeActionProvider.getCodeActions` (`eligian-code-action-provider.ts:61-131`) beside `selectElementCodeActions` (`:125`). It is offered only when the call is **movable verbatim**:
  - the call is not inside a `for` or `if` (moving it would change how often it runs); a call inside `with` is movable;
  - its arguments, and the selector it uses (FR-025 step 3), are literals or program-level constants. A loop item, a local `const`, a stagger or sequence item name, an action parameter or any other name local to the event makes the call not movable.

  For a call that is not movable the warning stays and no *Move to init* action is offered for it. For a movable call the fix is one `WorkspaceEdit` on the document:
  1. It deletes the `addController("CanvasController", …)` statement.
  1a. When `<sel>` came from an earlier `selectElement` literal in the call's own list (step 3's second source) and the moved call is the only statement after that `selectElement` in the list, the fix deletes that `selectElement` too. When the call is the only statement of a `with` body, the fix deletes the `with` statement instead of the call. Step 4 deletes, with the `removeControllerFromElement("CanvasController")`, a `selectElement` literal directly before it in the end list when nothing else follows it.
  2. It appends `selectElement(<sel>)` and the `addController` call, with its arguments as written, to the end of the program's `init` start list. Without an `init` block it creates `init [ … ]` as a new top-level statement before the first timeline, with a blank line before and after.
  3. `<sel>` is the selection in force at the call, nearest first: the enclosing `with` selector, else the nearest earlier `selectElement` in the call's own list, else a `selectElement` in its sibling list, else the event's `target "<sel>"`, else `""` to fill in. A `selectElement` counts whatever its argument is: with one that is neither a literal nor a program-level constant the call is not movable (audit 2026-12-30, F007). `lsp/selection.ts` has this order, for *Insert selectElement* too (F144).
  4. When the sibling end list of the same event has exactly one `removeControllerFromElement("CanvasController")`, the fix deletes it too. In `init` the engine's `destroy()` detaches the controller (FR-013).
  5. When, after the deletions of steps 1, 1a and 4, the owning event (or sequence item) has no statement left in either list, the fix deletes the whole event (or item) instead of leaving `at … [ ]` or, for a bare call (`at 0s..5s target "#stage" addController("CanvasController", "R")`, `eligian.langium:656-660`), a syntax error. An event that keeps at least one statement is kept. *(Amended 2027-01-01, audit F009:)* an event that another time counts on also stays, as `at … [ ]`: one with a label, one before a relative time, a sequence or an unanchored stagger, one that makes the timeline as long as it is, and every sequence item.

  After the fix the document has no `canvas-controller-in-timeline` diagnostic for that call.
- **FR-026** New diagnostic codes are registered and documented:
  - **Registry:** `duplicate-init-block` (FR-003), and `canvas-controller-in-timeline` (FR-024), go into `SOURCES` (`validators/codes.ts:20`) as `'validator'` and into `NEW_CODES` (`__tests__/diagnostic-code-registry.spec.ts:41`).
  - **Overlays:** each gets `packages/cli/src/mcp/knowledge/curriculum/diagnostics/<code>.md`, so the `diagnostics.md` line check of `mcp-knowledge.spec.ts:300-318` passes.

#### Reach (roadmap §4 phase 2 item 6)

- **FR-027** `LANGUAGE_SPEC.md`:
  - a new subsection on the `init` block under "3. Program Structure" (syntax, at most one per program, programs only, start at `engine.init()`, end at `destroy()`, compiled to the init action `init` after `init-globaldata`, the rules of an action body, the D6 rule for `animateParameter`);
  - `init` in the keyword table and the category list of 2.4 (`:188-218`) as a contextual keyword;
  - step 2 of "3.4 Execution Model" (`:817-822`) extended by the `init` block.

  The canvas-specific text ("Attaching canvases in init actions") stays in phase 5 (H8).
- **FR-028** Brief tree: no change, and `TREE_VERSION` stays `1` (`packages/cli/src/mcp/brief/tree.ts:9`). See "Readings" R-1.
- **FR-029** `eligian_docs`: the existing chunk `map-program-and-config` (`packages/cli/src/mcp/knowledge/curriculum/map-program-and-config.md`) gets the `init` block in four places (a departure from the letter of roadmap item 6, recorded as D-5):
  - a row in the table "Where each declaration lands" (`:33-47`): `init [ … ] [ … ]` → the init action `init` after `init-globaldata`;
  - a short paragraph on when the two lists run (FR-013);
  - an `eligian probe` block, compiled by the knowledge tests like the chunk's other probes (`:67`);
  - a line in "Rules" (`:103`).

  **No new chunk and no change to the AGENTS.md block:** it has 6 bytes left (roadmap §2, §6), and `agentsMdBlock` lists one line per non-operation chunk (`packages/cli/src/mcp/instructions.ts:194-198`). The chunk's word count (740 today) stays within the knowledge caps checked by `mcp-knowledge.spec.ts`.
- **FR-030** Tour: the tour shows the `init` block in beat 1 of *Files & Imports* (`examples/eligian-tour/tour.eligian:645-652`, the callout "a library may import other libraries; no timelines, consts or assets …"). The callout names `init` as program-only (its text contains `init`), and the code sample `#cf-code-files` in `layout.html` (`:427-434`) gains one `init [ … ]` line in the program half. The beat's 7 s length and the chapter's timing stay as they are. The keyword beat (beat 8) does not change.
- **FR-031** CHANGELOG `Unreleased` gets one line for the `init` block and one for the warning and its quick fix.

### Readings (decided in this spec where the roadmap leaves a detail open)

- **R-1 Brief tree (item 6).** The roadmap's criterion: "an `init` question only if it changes what the agent asks; else none". The interview asks about the presentation (purpose, structure, assets, behaviour; the branches at `brief/tree.ts:15-26`), not about constructs. An `init` block is how the agent builds what the answers ask for: a canvas, a stage set up once. It does not change any question. The host-module branch H, which phase 3 extends with renderers (roadmap §4 phase 3 item 6), is where the canvas question belongs. So none, and AGENTS.md checklist item 6 is met by "no question".
- **R-2 Locating an init failure (item 4).** "check that … is located" turned out to be "is not located today" (D-2). FR-019–FR-022 make it located in all three runtimes, because the roadmap lists all three. Ambiguity between `init-globaldata` (one `setData` at index 0) and the `init` block is possible only when the block's first operation is also a `setData`. It is resolved with `alternatives`, as `locateEngineError` already does (`eligian-map.ts:209-238`).
- **R-3 D7's owners other than the lifecycle blocks (item 5).** D7 says "attached in a timeline event" (`roadmap.md:53`). Action bodies and event actions are not warned about: the same action may be called from `init`, and the call site decides. `on enter` / `on leave` are not warned either (FR-024).
- **R-4 Empty blocks.** `init [ ]` and `init [ ] [ ]` compile to an init action with empty lists and are not diagnosed, as for `on enter [ ]`.
- **R-5 Where the block may stand.** Anywhere among the program statements, after the `languages` block (which the grammar keeps first, `eligian.langium:37-39`). The compiled init action does not depend on its position. The quick fix of FR-025 creates it before the first timeline.

## Success criteria

Every SC names its measurement. "Spec file" means a vitest spec run with `pnpm -C packages/<pkg> exec vitest run <file>`. New spec files are listed in "New components".

- **SC-001** (FR-001) In `packages/language/src/__tests__/init-block.spec.ts`, `init [ selectElement("#a") ] [ removeClass("x") ]` and `init [ selectElement("#a") ]` parse with 0 lexer and 0 parser errors. The AST has one `InitBlock` with `startOperations.length === 1` and `endOperations.length` 1 and 0.
- **SC-002** (FR-002, roadmap §5 "parser keywords (P2)") A `describe('init as a name')` in `packages/language/src/__tests__/keyword-identifiers.spec.ts` covers `action init [ … ]` called from a timeline (`at 0s..1s init()`), `action f(init)`, `const init = 1`, `for (init in [1, 2]) { … }`, `import init from "./a.html"`, `{ init: 1 }` and `$operationdata.init`. Each case validates with 0 errors and compiles. The five event-action fixtures that declare `action init()` and call `at 0s..1s init()` (`packages/language/src/compiler/__tests__/__fixtures__/event-actions/valid/{event-action-with-topics,multiple-event-actions,multiple-parameters,simple-event-action,zero-parameters}.eligian`) keep compiling: the spec files that load them pass unchanged. `pnpm run check:examples` exits 0 (roadmap §6: the tour after the grammar change).
- **SC-003** (FR-003) A program with three `init` blocks gives exactly 2 errors with code `duplicate-init-block`, on the 2nd and 3rd `init` keyword. `transformAST` on it fails with a `TransformError` whose location is the 2nd block. Spec file `init-block.spec.ts`.
- **SC-004** (FR-004) `library lib\n init [ selectElement("#a") ]` gives at least one diagnostic with code `syntax-error`, the first one on the `init` token, and no `InitBlock` node. Spec file `init-block.spec.ts`.
- **SC-005** (FR-006, D6, phase 1 hand-over) `init [ animateParameter("g", "p", 0, 1) ]` gives exactly 1 error with code `animate-parameter-placement`. `init [ selectElement("#a") ] [ animateParameter("g", "p", 0, 1) ]` gives exactly 1 error with code `animate-parameter-placement` (not `animate-parameter-in-end`). The same call inside `for` and `with` in the start list gives exactly 1 such error each. Spec file `init-block.spec.ts` (or `frame-parameter-validator` tests, by the plan's choice).
- **SC-006** (FR-005) In `init-block.spec.ts`:
  - start list: `init [ selectElement("#a") when(true) ]` gives exactly 1 error with code `control_flow`, the same count as `on enter [ selectElement("#a") when(true) ]` in a timeline;
  - end list: `init [ selectElement("#a") ] [ forEach([1]) ]` gives exactly 1 error with code `control_flow`, the same count as `on leave [ forEach([1]) ]` in a timeline.
- **SC-007** (FR-007) In `packages/language/src/compiler/__tests__/init-block.spec.ts`:
  - with a runtime global (a program-level `const` that is not folded), `config.initActions.map(a => a.name)` equals `['init-globaldata', 'init']`;
  - without one, it equals `['init']`;
  - the `init` action's `startOperations.map(o => o.systemName)` equals `['selectElement', 'addClass']` for `init [ selectElement("#stage") addClass("ready") ] [ selectElement("#stage") removeClass("ready") ]`, and its `endOperations` map to `['selectElement', 'removeClass']` (ruling 2026-12-20, T034: the end list starts with nothing selected, FR-011);
  - an empty `init [ ]` gives an action with two empty lists.
- **SC-008** (FR-008) For each of an action call, an endable action call in the end list, `with`, `for`, `if` / `else` and an `on click "#x" play` interaction, the operation `systemName` sequence compiled from the `init` list equals the one compiled from the same statements in an `on enter` / `on leave` block of a reference program. For the endable call in the end list that is `requestAction`, `endAction`. The interaction's synthetic action is present in `config.actions`. Spec file `compiler/__tests__/init-block.spec.ts`.
- **SC-009** (FR-009) The operations of the `init` action written directly in the block have `origin: 'init'` in `sourceMap.origins`, a `with` keeps `'with'`, and an action call keeps `'call'` (`compiler/__tests__/origin.spec.ts`). `OPERATION_ORIGINS` includes `'init'`. The `ORIGIN_RULES` drift test in `packages/cli/src/__tests__/mcp-knowledge.spec.ts` passes, with the new rule at most 300 characters. In the `describe('explain')` block of `packages/cli/src/__tests__/mcp-compile.spec.ts` (`:444`), `eligian_compile` with `explain: true` on a fixture under `__fixtures__/mcp/compile/explain/` holding `init [ selectElement("#stage") addClass("ready") ]` returns the `addClass` operation with `origin: 'init'`, and `explain.rules.init` equals `ORIGIN_RULES.init` (its `rule` text and `docs`).
- **SC-010** (FR-010) `buildEligianMap` of the SC-007 program has exactly one action with `kind: 'init'` and `name: 'init'`, whose `location.line` is the line of the `init` keyword, and whose `start[1].location` is the `addClass` call's line and column (`compiler/__tests__/eligian-map.spec.ts`).
- **SC-011** (FR-011) `init [ addClass("x") ]` gives exactly 1 error with code `missing-dependency` naming `selectedElement` in the editor. The compile fails with a `ValidationError` at the same call. `selectElementFix` returns the edit `Insert selectElement("")` for it. Spec file `init-block.spec.ts`.
- **SC-012** (FR-012) `pnpm -C packages/language exec vitest run src/compiler/__tests__/transformer-golden.spec.ts` passes without `-u`, and `git diff --stat packages/language/src/compiler/__tests__/__snapshots__/transformer-golden.spec.ts.snap` is empty (the goldens are `toMatchSnapshot()` snapshots in that file). `pnpm run check:examples` exits 0.
- **SC-013** (FR-013) In `packages/cli/src/__tests__/smoke-init-block.spec.ts`, on the real engine in the smoke DOM:
  - after `engine.init()` resolves, `#stage` has class `ready`;
  - after `engine.stop()` it still has it;
  - **Recording:** a test-only host operation `record(tag)`, registered through `SmokeOptions.registrations` (`smoke/smoke-runner.ts:132-136`) or the test's engine factory, appends `tag` to an array the test owns. The `init` end list is `[ record("init-end") ]`, and a timeline action `at 0s..5s [ … ] [ record("tl-end") ]` is active when the engine is destroyed;
  - `engine.destroy()` at position 1 s leaves the array equal to `['tl-end', 'init-end']` (timeline action first, then the init end list);
  - on a fresh engine, after `engine.seek(…)`, `engine.switchTimeline(…)` (to a second timeline) and `engine.stop()`, the array contains no `'init-end'`;
  - a test-only controller, registered the same way, is attached in the start list to an element inside `containerSelector`, with no `removeControllerFromElement` in the end list. After `engine.destroy()` its `detach` has been called exactly once.
- **SC-014** (roadmap §4 phase 2 exit, verbatim "an `init` block's `selectElement` + `addClass` is visible at position 0 and survives a loop") `smokeConfig` (`smoke/smoke-runner.ts:157`) runs a fixture with:
  - `layout "./layout.html"`, whose layout has `<div id="stage"></div>` (scenario assertions address layout ids only; an unknown selector is `scenario-selector-not-found`, `smoke/scenario.ts:411-419`);
  - `init [ selectElement("#stage") addClass("ready") ]`;
  - `timeline "t" in "#stage" using raf loop duration 2s { at 0s..1s [ … ] }`.

  Its scenario is one object of the `Scenario` schema (`smoke/scenario.ts:60-65`), `{ "steps": [...], "assertions": [...] }`:
  - `steps`: `[{ "seek": 0 }, { "snapshot": "start" }, { "wait": 1200 }, { "snapshot": "before-wrap" }, { "wait": 1000 }, { "snapshot": "after-wrap" }]`;
  - `assertions`: `{ "after": "start", "selector": "#stage", "hasClass": "ready" }`; the same `hasClass` assertion with `"after": "after-wrap"`; and `{ "after": "before-wrap", "position": { "greaterThan": "after-wrap" } }`, which proves the wrap.

  The margins: `before-wrap` is at about 1.2 s, so it is still before the wrap unless the first interval stalls by 0.8 s or more; `after-wrap` is at about 0.2 s after the wrap, and stays below `before-wrap` unless the second interval stalls by 1.0 s or more (each step adds `SETTLE_MS` plus one frame, `smoke-runner.ts:283-287`). The result has `problems: []` and every assertion passed. The same fixture, run as `smokeConfig(config, map, { determinism: true, scenario })` in `smoke-init-block.spec.ts`, also gives `problems: []`. Spec file `smoke-init-block.spec.ts`.
- **SC-015** (FR-020, FR-023) A fixture's `init` start list calls a host operation `boom()` (declared in `extensions`, its module throwing `Error("boom")`) as its second statement. `smokeConfig` then reports exactly one problem: code `smoke-engine-error`, `location.line` / `.column` equal to the `boom()` call's, and a message containing `boom`. Further cases, each with its expected count:
  - **End list:** the same call in the end list (`init [ ] [ boom() ]`) gives exactly 1 `smoke-engine-error`, at its location, from the `destroy` step.
  - **End list with every engine asked for:** `init [ ] [ boom() ]` with `determinism: true` and a one-step scenario (`{ "steps": [{ "seek": 0 }] }`) gives exactly 1 `smoke-engine-error` in total (the walk's `destroy` fails, so neither the scenario nor the determinism engines start, FR-020).
  - **Start list with a scenario:** the start-list `boom()` with the same one-step scenario gives exactly 1 `smoke-engine-error`, not a second one from the scenario engine.
  - **Scenario engine alone:** the start-list `boom()` with `timelines: []` and the one-step scenario gives exactly 1 `smoke-engine-error`, at the `boom()` call, from the scenario engine.
  - **Several end failures** (ruling 2026-12-20, T022): `init [ ] [ boom() boom2() ]` gives exactly 1 `smoke-engine-error`, at `boom()`, and none at `boom2()`: Eligius stops an action's end list at its first failing operation, and `destroy()` collects at most one error per action (`_endActionsSettled`, `engine-factory-*.mjs`). The `AggregateError` path is covered by the mixed case (an init end failure plus a controller detach failure).
  - **Unlocated:** the start-list `boom()` fixture run with a map that holds no init action (the compiled map with the `kind: 'init'` entries left out of `actions`, `eligian-map.ts:50-55`), so the failure's `operationPath` fits no init action, gives exactly 1 `smoke-run-failed` and 0 `smoke-engine-error`. (A host error cannot preset its own path: Eligius prepends the failing operation to `operationPath`, `../eligius/src/action/action.ts:301-317`.)
  - **Selector miss:** `init [ selectElement("#missing") ]` under `--strict` reports the selector miss at the `selectElement` call's location.

  Spec file `smoke-init-block.spec.ts`.
- **SC-016** (FR-021)
  - **Extension side,** in `packages/extension/src/extension/preview/__tests__/preview-panel-messages.spec.ts`:
    - an init failure message (phase `start`) for the SC-015 program makes `PreviewPanel` create exactly 1 diagnostic in the `eligius-runtime` collection, whose range starts at the start-list `boom()` call, and show exactly 1 notification, the one with *Go to Source*, and 0 generic "Eligian Preview: …" notifications for it;
    - the same message when the map holds no init action (unlocated) creates 0 diagnostics and shows exactly 1 notification, the generic "Eligian Preview: <message>" one;
    - an end failure message (phase `end`) for `init [ ] [ boom() ]`, delivered after a recompile has cleared the runtime diagnostics, creates exactly 1 diagnostic, whose range starts at the end-list `boom()` call, and shows the *Go to Source* notification and no generic one;
    - the same end failure message when the current map's end list holds `addClass("x")` at that path instead of `boom()` (the end list was edited) creates 0 diagnostics and shows exactly 1 notification, the generic one.
  - **Webview side,** in `packages/extension/media/__tests__/preview-messages.spec.ts`, which runs `media/preview.ts` against a mocked `eligius`:
    - (a) the fake engine's `init()` rejects with an Error carrying `operationSystemName: 'boom'`, `operationIndex: 1`, `operationPath: [{ systemName: 'boom', index: 1 }]`: the posted payload has `phase: 'start'` and that `operationSystemName`, `operationIndex` and `operationPath`;
    - (b) on a second `initialize`, the previous fake engine's `destroy()` rejects with such an Error: the posted payload has `phase: 'end'` and its operation context, and the new engine is still created and initialised (`h.initCalls` is 2 after the second `initialize`);
    - (c) on a `destroy` command, the fake engine's `destroy()` rejects with such an Error: the posted payload has `phase: 'end'` and its operation context, no `error` message is posted, and a following `initialize` does not call the rejected `destroy()` again (`h.destroyCalls` grows by 1, not 2).
- **SC-017** (FR-022)
  - **Page side,** in `packages/cli/src/__tests__/dev-client.spec.ts`: the client runtime runs with a fake engine whose `init()` rejects with an Error carrying `operationSystemName: 'boom'`, `operationIndex: 1`, `operationPath: [{ systemName: 'boom', index: 1 }]`. Exactly one report is posted for it; its body has kind `engine-error`, phase `start`, that operation context and no `actionId`, and `parseRuntimeReport` accepts it (not `undefined`). No `console-error` or `unhandled-rejection` report is posted for the same rejection, also when the test then calls `console.error(error)` with the rejected error, as the bundle does.
  - **Parser,** in `runtime-reports.spec.ts`: an `engine-error` body without `actionId` but with `phase` parses; an `engine-error` body without `phase` still gives `undefined`; an `engine-error` body with an `actionId` parses as before. `DevErrorKind` has the same members as before.
  - **Server side,** in `packages/cli/src/__tests__/dev-server.spec.ts` (or `runtime-reports.spec.ts`): an init failure report for the SC-015 program is printed with `<file>:<line>:<column>` of the `boom()` call, and written to `.eligian/dev-errors.json` as an entry of kind `engine-error` with `action: "init"` and that location. A report located in the `init-globaldata` action is written with `action: "init-globaldata"`. `git diff --stat` on `verification-ladder.md` and on the README's `dev-errors.json` text is empty.
- **SC-018** (FR-019) In `compiler/__tests__/eligian-map.spec.ts`, the new locator:
  - for `{ operationSystemName: 'addClass', operationIndex: 1, operationPath: [{ systemName: 'addClass', index: 1 }] }` with phase `start` returns `exact: true` and the `addClass` location;
  - for an `operationPath` through a called action returns the callee's operation and `via: [<action name>]`;
  - for a program with a runtime global and `init [ setData(…) … ]`, the input `{ phase: 'start', operationSystemName: 'setData', operationIndex: 0, operationPath: [{ systemName: 'setData', index: 0 }] }` returns `exact: false`, `location` = the `init-globaldata` action's `setData` operation, and `alternatives.length === 1`, holding the `init` block's `setData`;
  - for the same program with `init [ … ] [ setData(…) ]`, the input `{ phase: 'end', operationSystemName: 'setData', operationIndex: 0, operationPath: [{ systemName: 'setData', index: 0 }] }` returns `exact: true` and the end-list `setData` (the `init-globaldata` action has no end operations, so only `end` lists are searched);
  - for an unknown path returns `undefined`.
- **SC-019** (FR-014) `lsp/__tests__/document-symbols.spec.ts`: a program with `const`, `init`, an action and a timeline lists the symbols in source order, and the `init` symbol has name `init`, kind `SymbolKind.Event`, a detail equal to the start list's `eventSummary`, and a selection range on the keyword.
- **SC-020** (FR-015) `lsp/__tests__/formatter.spec.ts`: `const a = 1\ninit [selectElement("#a")\naddClass("b")]  [removeClass("b")]` formats to `const a = 1\n\ninit [\n  selectElement("#a")\n  addClass("b")\n] [ removeClass("b") ]`. The second format changes nothing, and `pnpm run fmt:examples` exits 0.
- **SC-021** (FR-016) Completion tests:
  - at an empty line between two top-level statements, the items contain exactly one `init` keyword item;
  - inside `init [ | ]`, the items contain `selectElement` and the program's local actions, and no `init` keyword item;
  - inside an action body, no `init` keyword item.
- **SC-022** (FR-017) A hover on the `init` keyword returns markdown that contains `engine.init()`, `destroy` and `init-globaldata`. A hover on an action named `init` at a call site still shows the action's hover. Spec file `hover-provider.spec.ts`.
- **SC-023** (FR-018) `textmate-grammar.spec.ts` passes, with `init` in its extracted keyword set. Tokenising `init [` scopes `init` as a keyword, and tokenising `init()` does not.
- **SC-024** (FR-024) Each `addController("CanvasController", "R")` gives exactly 1 warning `canvas-controller-in-timeline` in:
  - an `at` start list and an `at` end list;
  - a `sequence` item block, `each` and `then`;
  - a `stagger` block;
  - a `for` inside an `at` block.

  It gives 0 in `init`, an action body, an event action, `on enter` and `on leave`. `addController("LottieController", "./a.json")` in an `at` block gives 0. Each warning's range equals the range of the first argument, the `"CanvasController"` literal. Spec file `packages/language/src/__tests__/canvas-controller-placement.spec.ts`.
- **SC-025** (FR-025) Applying *Move to init* to a program without an `init` block, where the call sits in `at 0s..5s [ selectElement("#stage") addController("CanvasController", "R", "t") ] [ removeControllerFromElement("CanvasController") ]`, yields a document that:
  - validates with 0 `canvas-controller-in-timeline` warnings and 0 errors;
  - has an `init` start list of exactly `selectElement("#stage")` and `addController("CanvasController", "R", "t")`;
  - has no `removeControllerFromElement` and no leftover empty event: the event had no other statement, so it is deleted whole (FR-025 step 5);
  - formats to itself under `eligian fmt`.

  With an existing `init` block, the two statements are appended to its start list. The selector sources each give an exact `init` start list (programs without an `init` block):
  - `at 0s..5s [ with "#w" { addController("CanvasController", "R") } ]` gives `selectElement("#w")` then `addController("CanvasController", "R")`;
  - `at 0s..5s target "#t" [ addController("CanvasController", "R") ]` gives `selectElement("#t")` then `addController("CanvasController", "R")`;
  - `at 0s..5s [ addController("CanvasController", "R") ]`, with no selection at all, gives `selectElement("")` then `addController("CanvasController", "R")`.
  - `at 0s..5s [ selectElement("#stage") addController("CanvasController", "R") ] [ selectElement("#other") removeControllerFromElement("CanvasController") ]` gives `selectElement("#stage")` then `addController("CanvasController", "R")` (the call's own list before the sibling list), and the event is deleted whole.

  Movability and event deletion:
  - **Bare call:** `at 0s..5s target "#stage" addController("CanvasController", "R")` gets the fix. Afterwards the document has no `at 0s..5s` event, the `init` start list is `selectElement("#stage")` then the call, there are 0 errors, and the other events of the timeline are unchanged.
  - **Event keeps a statement:** `at 0s..5s [ selectElement("#a") addClass("x") addController("CanvasController", "R") ]` gets the fix, and afterwards the event still holds `selectElement("#a")` and `addClass("x")`.
  - **Program-level constant:** a call whose argument is a program-level `const` (or whose `with` selector is one) gets the fix, and the moved call text is unchanged.
  - **Not movable:** for a call inside a `for`, a call inside an `if`, a call whose argument is a `for` item, a local `const` of the event or a stagger item name, and a call inside `with <local name> { … }`, the `canvas-controller-in-timeline` warning stays and `moveToInitCodeActions` returns no action for it.

  Spec file `canvas-controller-placement.spec.ts`.
- **SC-026** (FR-026, FR-029) `packages/cli/src/__tests__/mcp-knowledge.spec.ts` passes:
  - the `diagnostics.md` line check with the new codes;
  - the probe of `map-program-and-config` with an `init` block compiles clean, and the AGENTS.md block is at most 8192 bytes and has the same chunk lines as before (`agentsMdBlock`, no new chunk, no change to the block).

  `diagnostic-code-registry.spec.ts` passes with the new codes in `NEW_CODES`.
- **SC-027** (FR-027, FR-030, FR-031) `grep -n "init \[" LANGUAGE_SPEC.md` finds the new section. The 2.4 keyword table contains `init`. CHANGELOG `Unreleased` has the line(s) of FR-031. `grep -n "init" examples/eligian-tour/tour.eligian` finds the beat-1 `callout("#cf-cl-files", …)` with `init` in its text, and `examples/eligian-tour/layout.html` has, inside `<pre id="cf-code-files">`, one line in the sample's token markup that starts `<span class="tok kw">init</span> [` (its rendered text starts `init [`): `grep -n '<span class="tok kw">init</span> \[' examples/eligian-tour/layout.html` finds exactly one line, between the `<pre id="cf-code-files"` line and the next `</pre>`; the beat-8 keyword callout and the beat's timing are unchanged. `pnpm run check:examples`, `pnpm run fmt:examples` and `pnpm run smoke:examples` exit 0 with the changed beat.
- **SC-028** (FR-028) `git diff --stat packages/cli/src/mcp/brief/` is empty at the end of the phase, and `TREE_VERSION === 1`.
- **SC-029** (exit, "as phase 1") Each of these exits 0, and `pnpm effect:check` reports 0 errors and 0 warnings:
  - `pnpm build`, `pnpm typecheck:tests`, `pnpm run ci` and `pnpm test`;
  - `pnpm run check:examples`, `pnpm run fmt:examples` and `pnpm run smoke:examples`.

  `pnpm test:coverage:ci` passes the language thresholds (lines 79.8, functions 80, branches 69.9) and the cli ones, with no threshold lowered.

## Edge cases

- **`init` as an existing name.** Today `init` is a plain `ID`. A program with `action init` or a parameter `init` keeps parsing only through FR-002. No example or starter uses `init` as a DSL name; the tour's `init` hits are strings and comments (`tour.eligian:1045`, `:1079-1085`, `:1192-1195`). Five event-action test fixtures do: `grep -rnwE "action init|init\(|const init" --include=*.eligian examples packages` finds `action init() [` and `at 0s..1s init()` in `packages/language/src/compiler/__tests__/__fixtures__/event-actions/valid/{event-action-with-topics,multiple-event-actions,multiple-parameters,simple-event-action,zero-parameters}.eligian` (declarations at line 5 or 8, calls at line 17, 21, 26 or 31). They must keep compiling after the grammar change, and are regression evidence for SC-002. `library init` stays a syntax error, because `Library` takes `name=ID` (`eligian.langium:67`). The same holds today for `library extensions`, so this is no new class of break. It is recorded, not changed.
- **A user action named `init` beside the init action `init`.** No clash. Eligius looks up `requestAction` names among `actions` only: `createActionsLookup` is built from `actions` (and `eventActions` for duplicates), not from `initActions` (`../eligius/src/configuration/configuration-resolver.ts:193-197`, `:509`). In the Eligian map, `locateEngineError` resolves calls through `kind === 'action'` entries only (`eligian-map.ts:181-186`). The MCP config fragments key init actions by name inside `initActions` (`packages/cli/src/mcp/config-fragment.ts:135-136`), apart from `actions`.
- **Stop vs destroy.** `on leave` runs on stop. The `init` end list does not (FR-013). A preview reload destroys the previous engine (`media/preview.ts:116-121`), so the end list runs on every recompile in the preview. That is correct, and FR-021 locates its failures.
- **`eligian dev` never runs the end list.** The dev bundle's entry only creates the engine and runs `engine.init().then(() => engine.start())` (`bundler/runtime-bundler.ts:251-254`); neither `bundler/runtime-bundler.ts` nor `dev/*.ts` calls `destroy()`. A rebuild reloads the page and discards the engine. So the `init` end list does not run in `eligian dev`, and FR-022 covers init (start-list) failures only. Making the dev client destroy the engine (for example on `pagehide`) is out of scope for this phase.
- **A failing `init` aborts the run.** After `engine.init()` rejects, the engine cannot play. Smoke reports the located error and ends the run, as today's `smoke-run-failed` path does. It must not also report `smoke-run-failed` for the same error. The determinism and scenario engines that would hit the same failure are not started once the walk failed (`smoke-runner.ts:304-392` runs them only after the walk).
- **Teardown during `setup`.** A destroy while a `CanvasController` in `init` is still in `setup` rejects `init()` with "CanvasController: detached before renderer setup finished". That stays a teardown (`isTeardownReport`), not a located error (FR-020).
- **Windows and Linux paths.** Locations in reports use `inFile(location, map)` (`smoke/engine-error-format.ts:58-65`) and the map's `source`. No new path handling. SC-015 and SC-017 compare line and column, not path spelling, and run on both platforms in CI (Linux) and locally (Windows).
- **Concurrency on the shared Langium services.** The transformer keeps no module-level state: the constant map is threaded through scopes, and concurrent compilations must not clobber each other (`ast-transformer.ts:98-103`). The init transform is a pure `Effect.gen` over the AST. The new validators are stateless methods on the existing validator classes. The completion change touches `detectContext` only, which reads the AST. The `actionCompletionCache` (`eligian-completion-provider.ts:84`) is a `WorkspaceCache` and is evicted on every document change, so an `init` block added in another document cannot leave stale action items.
- **stdout purity.** No new output on stdout. `eligian mcp` writes only protocol frames. Smoke and dev reports keep their existing writers (stderr / report files).
- **Missing files.** None are new. A host module missing for `boom()` is the existing `smoke-host-export-missing` (`smoke-runner.ts:238-244`).
- **Stale caches.** The regenerated `generated/ast.ts` and `grammar.ts` must be committed with the grammar. The CLI's `dist/docs` is rebuilt by every CLI build (`generate:knowledge`), so the `map-program-and-config` change reaches `eligian_docs` without a manual step.
- **Cold start.** No new import in the CLI entry or `eligian mcp`. `package-bin.spec.ts` and the bundle externals are unchanged.
- **Interactions inside `init`.** `on click "#x" play` in `init` attaches its listener once, for the engine's life. A `seek` there uses `interactionLabelTimes(statement)`, and an `init` block has no timeline of its own, so the `seek` takes plain times only. Labels there fail with the existing "must be a constant time expression" error (`compiler/transformers/navigate-operations.ts:225-255`).
- **`animateParameter` / `setParameter` targets.** A `LottieController` / `CanvasController` with a `target` attached in `init` declares that target for the phase 1 target checks, because `utils/parameter-targets.ts:63` streams all contents of the document.

## Existing components (verified)

| Component | File | What is reused (real exported signature) |
| --- | --- | --- |
| Grammar | `packages/language/src/eligian.langium:37-39`, `:78-79`, `:493-495`, `:1000-1009` | `entry EligianFile: Library \| {infer Program} languages=LanguagesBlock? (statements += ProgramStatement)*`; `ProgramElement`; `ActionName returns string`; `Identifier returns string` |
| AST transform entry | `packages/language/src/compiler/ast-transformer.ts:93` | `transformAST(program: Program, assets?: AssetLoadingResult): Effect<EligiusIR, TransformError, never>`; init-globaldata at `:136-175` |
| Statement transform | `packages/language/src/compiler/transformers/operation-transformer.ts:171` | `transformOperationStatement(stmt: OperationStatement, scope: ScopeContext = createEmptyScope(), isEndOperation = false, program?: Program, allActions?: ActionDefinition[]): Effect<OperationConfigIR[], TransformError>` |
| Scope | `packages/language/src/compiler/transformers/scope.ts:65` | `createEmptyScope(programConstants: ConstantMap = new Map()): ScopeContext` (`inActionBody: false`, `actionParameters: []`) |
| Lifecycle transform (the model) | `packages/language/src/compiler/transformers/timeline-transformer.ts:238-284` | `transformLifecycle` (module-private): duplicates → `TransformError`, one scope, retag `'source'` → `'lifecycle'` |
| Erased parameters | `packages/language/src/compiler/transformers/erased-parameters.ts:81` | `preserveErasedParameters(statement: AstNode, operations: OperationConfigIR[], scope: ScopeContext): OperationConfigIR[]`, a no-op without action parameters |
| Operation origins | `packages/language/src/compiler/types/operation-origin.ts:7-26` | `OPERATION_ORIGINS` (`as const`), `type OperationOrigin` |
| Origin rules | `packages/cli/src/mcp/origin-rules.ts` | `ORIGIN_RULES: Readonly<Record<OperationOrigin, OriginRule>>`, `interface OriginRule { rule; docs }` |
| Source map | `packages/language/src/compiler/transformers/config-builder.ts:401` | `buildSourceMap(rootLocation: SourceLocation, initActions: EndableActionIR[], actions: EndableActionIR[], eventActions: EventActionIR[], timelines: TimelineConfigIR[]): SourceMap` |
| Eligian map | `packages/language/src/compiler/eligian-map.ts:36`, `:61`, `:142`, `:175`, `:244` | `type EligianMapActionKind = 'init' \| 'action' \| 'event' \| 'timeline'`; `buildEligianMap(ir: EligiusIR): EligianMap`; `interface LocatedEngineError`; `locateEngineError(map: EligianMap, error: EngineErrorInfo): LocatedEngineError \| undefined`; private `followOperationPath(phaseOps, path, byName)` (`:244`) |
| Program helpers | `packages/language/src/utils/program-helpers.ts:51`, `:61`, `:81`, `:138` | `getElements(program): ProgramElement[]`; `getTimelines(program): Timeline[]`; `getVariables(program): VariableDeclaration[]`; `getInteractionStatements(root: AstNode): InteractionStatement[]` |
| Dataflow | `packages/language/src/dataflow/operation-dataflow.ts:139`, `:160` | `class OperationDataflow`; `analyzeDocument(root: Program \| Library): DataflowDiagnostic[]` |
| Lifecycle duplicates | `packages/language/src/utils/timeline-lifecycle.ts:12`, `:16`; `validators/timeline-validator.ts:116` | `duplicateLifecycleMessage(kind: string): string`; `lifecycleBlocks(timeline: Timeline)`; `checkTimelineLifecycle(timeline, accept)` |
| Control-flow pairing | `packages/language/src/validators/action-validator.ts:314` | `checkControlFlowPairingInLifecycle(block: TimelineLifecycle, accept: ValidationAcceptor): void` → `validateControlFlowPairingForOps(ops, node, property, accept)` |
| D6 placement | `packages/language/src/validators/operation-call/frame-parameter-validator.ts:48`, `:81`, `:206` | `type AnimateParameterPlacement`; `animateParameterPlacement(call: AstNode): AnimateParameterPlacement`; `checkAnimateParameterPlacement(operation: OperationCall, accept: ValidationAcceptor): void` |
| End-block const scoping | `packages/language/src/eligian-scope-provider.ts:490`; `validators/expression-validator.ts:73`, `:129` | `START_LIST_OF_END_LIST` keyed by `endOperations` / `endOps`; `checkEndBlockConstReference(node: VariableReference, accept)` |
| Validator registration | `packages/language/src/eligian-validator.ts:102`, `:106-121`, `:186-210` | `registerValidationChecks(services: EligianServices)`; `programChecks`, `actionChecks` |
| Diagnostic codes | `packages/language/src/validators/codes.ts:20`, `:186`, `:201` | `SOURCES`; `DIAGNOSTIC_CODES`; `diagnosticCode<const C extends DiagnosticCode>(code: C): C` |
| Outline | `packages/language/src/lsp/eligian-document-symbol-provider.ts:69-84`, `:102-107` | `class EligianDocumentSymbolProvider implements DocumentSymbolProvider`; `getSymbols(document: LangiumDocument): DocumentSymbol[]` |
| Formatter rules | `packages/language/src/lsp/format-rules.ts:180`, `:199`, `:241` | `formatNode(node: AstNode, formatter: NodeFormatter<AstNode>): void`; `formatTopLevel`; `formatBlocks` (private) |
| Completion | `packages/language/src/eligian-completion-provider.ts:56`, `:99-105`; `completion/context.ts:110` | `NAME_RULES`; `filterKeyword(context, keyword)`; `detectContext(document: LangiumDocument, position: Position): CursorContext` |
| Hover | `packages/language/src/eligian-hover-provider.ts:90` | `override async getHoverContent(document, params)` |
| Code actions | `packages/language/src/eligian-code-action-provider.ts:61`; `lsp/select-element-fix.ts:49`, `:102`, `:146` | `getCodeActions(document, params, cancelToken?)`; `guessSelector(call: OperationCall): string`; `selectElementFix(document, diagnostic): SelectElementFix \| undefined`; `selectElementCodeActions(document, diagnostics): CodeAction[]` |
| TextMate grammar and test | `packages/extension/syntaxes/eligian.tmLanguage.json:96-130`; `packages/language/src/__tests__/textmate-grammar.spec.ts:125-145` | keyword patterns; every grammar keyword must be scoped |
| Keyword regression tests | `packages/language/src/__tests__/keyword-identifiers.spec.ts:26` | `describe('Keywords as names')` with `createTestContext()` |
| Smoke runner | `packages/cli/src/smoke/smoke-runner.ts:157` | `smokeConfig(config: IEngineConfiguration, map: EligianMap, options?: SmokeOptions): Promise<SmokeResult>`; engine `error` handler `:246-262`; `step` `:283-287`; catch `:393-398` |
| Smoke error text | `packages/cli/src/smoke/engine-error-format.ts:20`, `:58`, `:68` | `engineErrorText(...)`; `inFile(location, map)`; `selectorLocation(config, map, selector)` (covers `initActions`) |
| Smoke scenario | `packages/cli/src/smoke/scenario.ts:17-60` | `ScenarioStep` (`seek`, `click`, `key`, `navigate`, `wait`, `snapshot`); `Assertion` (`hasClass`, `position: { greaterThan }`, …) |
| Teardown filter | `packages/cli/src/smoke/teardown.ts:12` | `isTeardownReport(message: string): boolean` |
| Bundler | `packages/cli/src/bundler/runtime-bundler.ts:22`, `:85`, `:162` | `extractUsedOperations(config)`, `extractUsedSystemEntries(config)` (both walk `initActions`, `:34-38`, `:116`), `generateEntryPoint(...)` (`engine.init().then(() => engine.start())`, `:254`) |
| Dev reports | `packages/cli/src/dev/runtime-reports.ts:145`; `dev/dev-server.ts:460`; `dev/client-runtime.ts:79-100` | `parseRuntimeReport(body: unknown): RuntimeReport \| undefined`; `locateEngineError` use; page hooks |
| Preview | `packages/extension/media/preview.ts:141`, `:177-196`, `:224-246`; `packages/extension/src/extension/preview/PreviewPanel.ts:653`, `:753` | `await engine.init()`; init catch; `runtimeError` posting; `reportRuntimeError(payload: RuntimeErrorPayload): void` |
| Knowledge chunk | `packages/cli/src/mcp/knowledge/curriculum/map-program-and-config.md` | the table "Where each declaration lands", `eligian probe` blocks, "Rules" |
| AGENTS.md block | `packages/cli/src/mcp/instructions.ts:194` | `agentsMdBlock(index: readonly IndexEntry[]): string` |
| Brief tree | `packages/cli/src/mcp/brief/tree.ts:9` | `TREE_VERSION = 1` (unchanged) |

## New components

| Module | Package | File | Public API sketch |
| --- | --- | --- | --- |
| `InitBlock` grammar rule | language | `packages/language/src/eligian.langium` (+ regenerated `generated/ast.ts`, `grammar.ts`) | `interface InitBlock { $type: 'InitBlock'; startOperations: OperationStatement[]; endOperations: OperationStatement[] }`; `isInitBlock(node): node is InitBlock`; `ProgramElement` widened |
| Program helper | language | `packages/language/src/utils/program-helpers.ts` | `getInitBlocks(program: Program): InitBlock[]` (all blocks, for FR-003 and the transformer) |
| Init transform | language | `packages/language/src/compiler/transformers/init-transformer.ts` (or inside `timeline-transformer.ts` beside `transformLifecycle`, plan's choice) | `transformInitBlock(block: InitBlock, program: Program, allActions: ActionDefinition[], constants: ConstantMap): Effect<EndableActionIR, TransformError>` |
| Origin | language / cli | `operation-origin.ts`; `origin-rules.ts` | `'init'` in `OPERATION_ORIGINS`; `ORIGIN_RULES.init` |
| Duplicate check | language | `packages/language/src/validators/program-validator.ts` (the `v.program` group) | `checkSingleInitBlock(program: Program, accept: ValidationAcceptor): void`; code `duplicate-init-block` |
| Pairing check | language | `validators/action-validator.ts` | `checkControlFlowPairingInInit(block: InitBlock, accept: ValidationAcceptor): void` |
| Dataflow walk | language | `dataflow/operation-dataflow.ts` | the `InitBlock` branch in `analyzeDocument` (no new export) |
| Init failure locator | language | `packages/language/src/compiler/eligian-map.ts` (exported from the package root like `locateEngineError`) | `locateInitFailure(map: EligianMap, failure: { phase: 'start' \| 'end'; operationSystemName?: string; operationIndex?: number; operationPath?: EngineErrorInfo['operationPath'] }): LocatedEngineError \| undefined` |
| Outline / formatter / completion / hover | language | the files in "Existing components" | an `init` symbol; `isInitBlock` in the `block` list; `isInitBlock` in `detectContext`; an `init` hover branch |
| D7 check | language | `packages/language/src/validators/operation-call/canvas-placement-validator.ts` (registered in `operationCallChecks`) | `checkCanvasControllerPlacement(operation: OperationCall, accept: ValidationAcceptor): void`; code `canvas-controller-in-timeline` |
| *Move to init* fix | language | `packages/language/src/lsp/move-to-init-fix.ts` | `moveToInitCodeActions(document: LangiumDocument, diagnostics: readonly Diagnostic[]): CodeAction[]` |
| Smoke init failures | cli | `packages/cli/src/smoke/smoke-runner.ts` | located `smoke-engine-error` for rejected `init` / `destroy` steps (no new export) |
| Dev init failures | cli | `dev/client-runtime.ts`, `dev/runtime-reports.ts`, `dev/dev-server.ts` | an init failure report with phase `start` and operation context (the client posts it from the rejected `engine.init()`) |
| Preview init failures | extension | `media/preview.ts`, `src/extension/preview/PreviewPanel.ts` | the posted failure's operation context; located diagnostic |
| TextMate | extension | `packages/extension/syntaxes/eligian.tmLanguage.json` | `init` scoped as keyword, not before `(` |
| Overlays | cli | `packages/cli/src/mcp/knowledge/curriculum/diagnostics/duplicate-init-block.md`, `canvas-controller-in-timeline.md` | diagnostic docs |
| Tests | all | `packages/language/src/__tests__/init-block.spec.ts`, `packages/language/src/compiler/__tests__/init-block.spec.ts`, `packages/language/src/__tests__/canvas-controller-placement.spec.ts`, `packages/cli/src/__tests__/smoke-init-block.spec.ts`, additions to `keyword-identifiers.spec.ts`, `eligian-map.spec.ts`, `origin.spec.ts`, `document-symbols.spec.ts`, `formatter.spec.ts`, `hover-provider.spec.ts`, `dev-server.spec.ts`, `preview-panel-messages.spec.ts`, `mcp-knowledge.spec.ts`, `diagnostic-code-registry.spec.ts`; fixtures under the matching `__fixtures__/` | — |

## Differences between the roadmap and the code (found while verifying)

- **D-1 `RESERVED_KEYWORDS` ×2.** The roadmap lists them among the lists to keep in sync. Both sets hold the **reserved** keywords only (statement starters and literals), and their doc comments say contextual keywords "are deliberately not listed" (`validators/validation-constants.ts:10-17`; `type-system-typir/types/typir-types.ts:19-25`). `init` is contextual (FR-002), so adding it there would forbid `const init` and break FR-002. They stay unchanged. Only the grammar comment that refers to them is updated. `NAME_RULES` lists rule names, so it picks `init` up through `ActionName` / `Identifier` without a change.
- **D-2 "check that a runtime error in an init operation is located".** It is not located today in any of the three runtimes. Init actions bypass the engine `error` event (FR-013): `engine.init()` / `destroy()` reject instead, without an `actionId`. Smoke reports an unlocated `smoke-run-failed` (`smoke-runner.ts:393-398`). The preview posts only the message (`media/preview.ts:177-187`). `eligian dev` sees an `unhandled-rejection` with a message (`dev/client-runtime.ts:79-82`); corrected by A-2: it arrives as a `console-error`. FR-019–FR-022 close this. The init-globaldata action has the same gap today, and FR-019–FR-022 cover it too.
- **D-3 Hand-off H3a line numbers.** `ast-transformer.ts:136-175` (init-globaldata) and `eligian-map.ts:92` (`add('init', …)`) are still exact.
- **D-4 Eligius version.** The working tree has `eligius` **4.4.1** (`node_modules/eligius/package.json`; roadmap §7 records the 4.4.1 fix of the released-binding warning, bumped 2026-12-20). The init and destroy code cited in FR-013 is the same in 4.4.1's dist and in `../eligius/src`.
- **D-5 The `eligian_docs` chunk (item 6).** Roadmap item 6 names an "`eligian_docs` chunk" for the `init` block, and phase 5's new chunks (canvas, pinned labels, frame parameters, shaders; `roadmap.md:119`) do not include `init`. The decision (Clarifications, Q3) extends the existing chunk `map-program-and-config` instead (FR-029), because the `init` block is a program-level declaration that compiles into `initActions`, which is that chunk's subject (its table "Where each declaration lands" already has the `init-globaldata` row), and because it leaves the AGENTS.md block untouched (6 bytes left, roadmap §2). This departs from the letter of item 6. The rejected alternative, a new chunk with room made first in the AGENTS.md block (`roadmap.md:38`), is not built.

## Clarifications

### Session 2026-12-20

- Q1: Does D7 (the `canvas-controller-in-timeline` warning and *Move to init*) land in phase 2 or phase 3? Decision: phase 2; the warning keys on the literal controller name and the fix uses the `init` block added here. [FR-024, FR-025, FR-026, FR-031, SC-024, SC-025, SC-026]
- Q2: Where does the tour show `init`? Decision: *Files & Imports*, beat 1; the callout names `init` as program-only, `#cf-code-files` gains an `init [ … ]` line, timing unchanged. [FR-030, SC-027]
- Q3: Where does `init` go in the `eligian_docs` knowledge? Decision: extend `map-program-and-config` (a table row, a run paragraph, a probe and a rule); no change to the AGENTS.md block. [FR-029, SC-026]
- Q4: Are `on enter` / `on leave` warned about a `CanvasController`? Decision: no; only the owners of the grammar's `TimelineEvent` (`TimedEvent`, `SequenceBlock`, `StaggerBlock`) are warned. [FR-024, SC-024]
- Q5: What does *Move to init* do with a call it cannot move verbatim? Decision: it is offered only when the call is not inside `for` / `if` and its arguments and selector are literals or program-level constants; when deleting the call leaves the event with no statement at all (bare-call case included) the whole event is deleted; otherwise the warning stays with no fix. [FR-025, SC-025]
- Q6: Which map locates a phase `end` failure of the previous preview engine, and does its diagnostic survive the clear? Decision: locate against the current map; if the located operation's name does not match the failing operation's name, report it unlocated (notification only); otherwise add the diagnostic after the clear. [FR-021, SC-016]
- Q7: Which `kind` does an init failure have in `eligian dev`? Decision: `engine-error` with `actionId` optional in `EngineErrorReport` / `parseRuntimeReport` and absent for init failures; the entry carries `action: "init"` (or `"init-globaldata"`); no new kind, no doc change. [FR-022, SC-017]
- Q8: What happens to the generic preview notification for a located init failure? Decision: only the *Go to Source* notification and the diagnostic are shown; the generic "Eligian Preview: <message>" notification is suppressed; an unlocated failure keeps it. [FR-021, SC-016]

## Review notes

- Every FR traces to a roadmap §4 phase 2 item, a §3 decision, §5, §6 or the phase 1 hand-over, as cited in its text.
- Review round 1 (2026-12-20), all issues applied:
  - Q2 option (c) ("no tour change in phase 2") was removed: roadmap item 6 makes the tour change a deliverable and offers only a choice of place. SC-027 now checks the change for each remaining option.
  - The `eligian_docs` departure is recorded as D-5 and put to the user as Q3; R-3's lifecycle-block reading became Q4, with D7's wording cited in FR-024.
  - FR-022 no longer promises destroy failures in `eligian dev`: the dev bundle never calls `destroy()` (Edge cases).
  - FR-020 now states which smoke engines can see an init failure and the report count. SC-015 has a case per branch. Its unlocated case uses a map without init entries, because Eligius prepends the failing operation to any `operationPath` a host error brings (`../eligius/src/action/action.ts:301-317`), so a host error cannot fake an unfitting path.
  - SC-014's margins: the suggested `wait 800` / `wait 1700` with `loop duration 2s` was not taken. With those waits `after-wrap` stays below `before-wrap` only if the second interval stalls by less than 0.3 s (2 s − 1.7 s), the same margin as before. `wait 1200` / `wait 1000` gives 0.8 s and 1.0 s.
- Plan-stage amendments (2026-12-20), from plan.md "Spec amendments required before tasks.md (gate)":
  - A-1 (plan C-1, C-13): SC-025's first case deletes the event whole, but FR-025 steps 1 and 4 left the supplying `selectElement` (and an emptied `with`) behind, and `guessSelector` checks the sibling list before the call's own list; FR-025 now has step 1a, step 3 states the source order, step 5 counts step 1a, and SC-025 gains the own-list-before-sibling-list bullet.
  - A-2 (plan C-2): an init failure in `eligian dev` arrives as a `console-error`, not an `unhandled-rejection`, because the bundle's `ready.catch(console.error)` (`bundler/runtime-bundler.ts:266-267`) handles the rejection; FR-022 and SC-017 now name `console-error` as well.
  - A-3 (plan C-12): `#cf-code-files` writes every token in a `<span class="tok …">`, so the literal text `init [` never occurs in `layout.html`; SC-027 now checks the token markup line.
  - A-4 (plan C-11): `destroyEngine` (`media/preview.ts:327-350`) also runs the previous engine's `init` end list on a compile error and on the `destroy` command, outside FR-021's text; FR-021 gains a sub-bullet for that path and SC-016 the webview case (c).
- Build ruling (T022, 2026-12-20): SC-015 "Several end failures" assumed both failing operations of one end list report. Eligius' `destroy` collects at most one error per action and an end list stops at its first failing operation (verified in the dist and on the real engine), so `boom-two` gives 1 `smoke-engine-error` at `boom()`. FR-020 and SC-015 amended; the mixed case covers the `AggregateError` path.
- Build rulings (T034, 2026-12-20): (A) SC-007's program and the SC-009 origins fixture ended with a bare `removeClass` in the end list, which FR-011 (a fresh, empty operationData) and the engine (`destroy()` ends init actions with no data) both reject; the end lists now select first (`selectElement("#stage") removeClass("ready")`, fixture `selectElement("#box") removeClass("on")`). (B) T031's required tour text change makes the committed config baseline `configs-before/examples/eligian-tour/tour.eligian.json` stale; it is regenerated alone with `compileForBaseline`, as in commit e9bf79e.
