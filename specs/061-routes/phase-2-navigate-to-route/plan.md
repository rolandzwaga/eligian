# Implementation Plan: routes and deep links, Phase 2: navigating to a route

**Branch**: `chore/eligius-4.5.0` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/061-routes/phase-2-navigate-to-route/spec.md` (reviewed, clarified 2026-12-21: Q1-Q5), roadmap §1, §3 (D1-D3), §4 phase 2, §5, §6; the phase 1 artifacts (`specs/061-routes/phase-1-routes-in-dsl/`); the Eligius hand-off `../eligius/specs/009-routing/eligian-handoff.md` (H4, H5 step 3).

Every claim about existing code below was checked on 2026-12-21 with typegraph (`ts_module_exports`, `ts_references`) or with Grep / Read, and is cited as `file:line`. Paths are relative to `packages/language/src/` unless they start with `packages/`, `examples/`, `node_modules/` or the repo root. Eligius behaviour is cited from the installed package (eligius **4.5.0**): `node_modules/eligius/dist/lint.mjs` (shortened `lint.mjs`), `node_modules/eligius/dist/locale-manager-c96817a0.d.mts` (shortened `lm.d.mts`). Langium is **4.4.2** (`packages/language/package.json:58`), read from `node_modules/.pnpm/langium@4.4.2/node_modules/langium/lib/` (shortened `langium/lib`). `../eligius/src` was not imported.

## Summary

Phase 2 adds one grammar alternative and threads it through consumers that exist for the other interaction verbs; the checks reuse phase 1's route functions and the existing library walk; one new module mirrors Eligius' automatic-list walk.

1. **Grammar** (`eligian.langium`): `verb='navigate' 'to' 'route' routeName=STRING` in `InteractionStatement`; `to` contextual in `Identifier` and `ActionName`. `pnpm langium:generate`.
2. **Compiler**: `routeActionName(name)` = `__route__<name>` and `buildRouteAction(name, location)` in `navigate-operations.ts`; the `InteractionStatement` case of `operation-transformer.ts` and the synthetic-action loop of `ast-transformer.ts` branch on `routeName`. No new Effect error, no new service.
3. **Checks**: `RouteValidator` gains the route-name check for the verb and for `navigateToRoute(…)` (literal or string constant, FR-010/011/028 a), the library check from every importing program (FR-028 b), the automatic-list warning (FR-029, new `utils/automatic-lists.ts`) and the NavigationController warning (FR-030). `E330` and `W331` join `LINT_RULES_CHECKED_BY_ELIGIAN`.
4. **Cross-document plumbing**: `EligianDocumentBuilder` revalidates the libraries a changed program imports (C-4); `checkFiles` reports the importer-driven diagnostics of the libraries a checked program loads (C-3).
5. **IDE**: completion of route names (verb string, `navigateToRoute` argument 0) and the `to route "…"` item after `navigate `; hover through phase 1's `buildRouteHover`; formatter and TextMate keyword `to`.
6. **MCP knowledge**: NavigationController `recommended` with a routes probe (new probe asset `probe-locales.json`); `navigateToRoute`, `map-controllers`, `map-events-and-interactions`, `map-program-and-config` rewritten; three overlays added, two deleted; `configFragment` shows `routes`.

Seven spec texts need an amendment before tasks.md (A-1 to A-7, gate section).

## Technical context

**Language/Version**: TypeScript 7 (`tsc` = tsgo), ES2020 lib (no `Array#at`), Node ≥ 20.
**Primary dependencies**: Langium 4.4.2 (grammar, `AstUtils`, `CstUtils`, `GrammarUtils`, `DefaultDocumentBuilder`), Effect v4 (compiler), `eligius@4.5.0` (`EngineFactory`, `EligiusResourceImporter` in the real-engine test; `lintConfiguration` from `eligius/lint` in the parity test). No new dependency.
**Storage**: none. New probe asset `packages/cli/src/mcp/knowledge/curriculum/probe-assets/probe-locales.json`.
**Testing**: Vitest per package; language helpers `createTestContext()`, `createTestContextWithMockFS()`, `setupDocuments(ctx, docs)`, `getErrors()`, `getWarnings()`, `DiagnosticSeverity`, `hoverContentsText` (`__tests__/test-helpers.ts:337`, `:431`, `:650`, `:496`, `:513`, `:248`, `:1031`); compiler through `compileWithMap(source, options)` (`compiler/pipeline.ts:265`) and `transformAST → typeCheck → optimize → emitJSON` (`compiler/__tests__/interactions-engine.spec.ts:38-45`); CLI in-process `runCheck` (`packages/cli/src/check/check-command.ts:63`) and spawned bin (`packages/cli/src/__tests__/check-renderers.spec.ts:11`, `:24-27`).
**Target platform**: Windows and Linux (CI Linux). Language server, compiler and CLI in Node; the real-engine test in jsdom (vitest's jsdom environment defaults to `pretendToBeVisual: true`, so `requestAnimationFrame` ticks: `vitest/dist/chunks/index.C7Nn66Gy.js:1407`).
**Effect**: edits inside existing `Effect.gen` bodies only (`transformAST`, `transformOperationStatement`); no new Effect function, no new error type. `pnpm effect:check:language` must report 0/0/0. No CLI Effect code changes (`check.ts` is in the language package, inside `Effect.promise`).
**Constraints**: no stdout writes from the language package (`eligian mcp` loads the validators and compiler); no module-level state and no new cache (spec "Concurrency"); coverage of `packages/language` (79.8 / 80 / 69.9 / 79) and `packages/cli` (77.1 / 77.6 / 64.5 / 76.6) not lowered.

## Constitution check

| Principle | Status |
|---|---|
| I Simplicity first | One grammar alternative; two pure functions in `navigate-operations.ts`; checks in the existing `RouteValidator`; one new walk module and one new completion module. No new DI service, LSP request, MCP tool or cache. |
| II / V / XX / XXV Testing, TDD | Every FR / SC has a failing-first spec (Test plan); `createTestContext()` in `beforeAll`; library tests on `createTestContextWithMockFS()` with unique URIs per test. |
| III / XVII Effect | No throw in the pipeline; the route form produces no new failure; `pnpm effect:check:language` in the gates. |
| IV Clear errors | Messages name the route, the program (libraries), the rule and the fix (module 5). |
| VI / VII Immutability | Pure functions over the AST; maps built per call. |
| IX Grammar | One alternative plus a contextual keyword; `generated/` only through `pnpm langium:generate`. |
| XI Biome | `pnpm check` after each task group. |
| XII No premature docs | No LANGUAGE_SPEC, README or CHANGELOG change (phase 4); only knowledge this phase makes false (FR-024, A-4). |
| XIV Windows paths | No new path logic beyond `URI.fsPath` / `path.relative` matching that `withCompiledChecks` already uses (`check-command.ts:136-141`). |
| XV Eligius research | Behaviour from `dist/`; `findAutomaticLists` re-implemented over the AST (it is not exported: `lint.mjs:5311` exports only `findFlowControlProblems, lintConfiguration`). |
| XXII Sed safety | Edits by string match only. |

No violations; no complexity tracking.

## Corrections and plan-level readings (found while planning)

- **C-1 A test the spec does not list asserts the 16 curated rules.** `packages/cli/src/__tests__/mcp-render.spec.ts:190-209` ("is the 16 curated rules") expects `ELIGIUS_LINT_RULES` to contain `E330` and `W331`. FR-015 / FR-016 remove both, so this test becomes "is the 14 curated rules". **Amendment A-1.**
- **C-2 "Reached" is the compiler's set, which includes imported actions that are never called.** FR-028 b says "an action it imports and calls … (the set FR-007 generates from)". The two halves differ: `resolveActionScopes` enqueues every program-callable action, called or not (`compiler/transformers/library-imports.ts:225-231`), and only then follows calls (`:268-275`); FR-007's loop reads `actionsToEmit` (`compiler/ast-transformer.ts:211-214`). A program that imports `go` and never calls it still emits `go` with its `navigateToRoute("x")`, which Eligius' E330 used to flag and nothing would flag after FR-015. **Plan:** reached = the set the compiler emits (imported actions, plus transitive callees). SC-003's "a second program importing the library but not calling the action" is built as a program that imports only another action of that library. **Amendment A-2.**
- **C-3 `eligian check <program>` never validates the program's libraries.** `validateFiles` validates only `files` (`compiler/pipeline/check.ts:263-286`), and `compile` validates only the main document (`compiler/pipeline/parser.ts:274-276`). SC-005's "reports one `route-unknown` located at the library's path and exits 1" therefore needs a change: module 7.
- **C-4 Langium does not revalidate a library when a program that imports it changes.** `shouldRelink` relinks documents with link errors or references into the changed URIs (`langium/lib/workspace/document-builder.js:190-197`); a library holds no reference into its importers, and `EligianDocumentBuilder.shouldRelink` only follows imports downwards (`eligian-document-builder.ts:98-133`). FR-028's "the libraries it imports are validated again so the diagnostic follows the edit" needs a change: module 6.
- **C-5 Parity with `W331` needs three rules FR-029 does not state.** From `lint.mjs:2213-2309`: (a) init **end** operations are a root too (`ownReason`, `case "init"`, `:2229`); (b) a request reaches the called action's `startOperations` after `startAction` and its `endOperations` after `endAction` (`findRequests` / `findRunKey`, `:2283-2309`), so an endable action called from an end context (Eligian emits `endAction` there, `compiler/transformers/operation-transformer.ts:331-332`) contributes its end block; (c) a broadcast reaches event actions with the same `eventName` **and** `eventTopic` (`:2263`, `:2270-2281`). **Plan:** module 4 implements all three; SC-013's parity test would fail without them. **Amendment A-3** writes them into FR-029 so compliance checks them.
- **C-6 A sentence the spec does not list becomes false.** `packages/cli/src/mcp/origin-rules.ts:60`: the `interaction` origin rule says "a generated action that broadcasts the verb (navigate, play, pause, seek, run, …)"; `__route__<name>` runs `navigateToRoute` and broadcasts nothing (FR-007). `eligian_compile` `explain: true` prints this rule for every route action. **Plan:** "a generated action that broadcasts the engine request (navigate, play, pause, seek, …) or, for `navigate to route`, runs `navigateToRoute`; `run` names your own action". **Amendment A-4.**
- **C-7 `addController(@c)` already has an error.** `LabelParameterValidator.checkControllerCall` reports `invalid_controller_name_type` on any first argument that is not a `StringLiteral` (`validators/operation-call/label-parameter-validator.ts:68-79`). SC-014's `addController(@c)` case therefore has that error as well; the test counts `navigation-controller-without-routes` only (SC-014 asks for "one", not "only one diagnostic"). No amendment.
- **C-8 `getNavigateStatements` has no caller.** `grep -rn getNavigateStatements packages/*/src` finds only its definition (`utils/program-helpers.ts:174`); it is not re-exported from `index.ts` or `mcp.ts`. **Plan:** removed (FR-009 allows it).
- **C-9 `interactionActionName` is public API of `@eligian/language/mcp`.** It is re-exported at `mcp.ts:30-33` and called by the eval asserts (`packages/cli/src/mcp/evals/assert.ts:634`, `:641`, `:647`). **Plan:** its signature stays; the route form gets its own `routeActionName` (FR-005's "plan's choice, one derivation"), and `interactionActionName` is never called for it.
- **C-10 The `to route` item in a library.** `navigateTargetCompletions` returns `undefined` for a non-program document (`lsp/timeline-symbols.ts:131-132`, `programOf` `:38`), so in a library Langium's default completion runs and offers the keyword `to` after `navigate ` (the `'to'` keyword of `InteractionStatement` is not in a `NAME_RULES` rule, `eligian-completion-provider.ts:61-66`, `:103-109`). **Plan:** the `to route "…"` snippet item is added where the timeline list is built (programs); libraries keep the default keyword. FR-013's "every program" is met.
- **C-11 Line drift (citations only).** `buildInteractionOperations` is declared at `compiler/transformers/navigate-operations.ts:271` (typegraph's index reports `:270`, its doc comment), `resolveInteractionPosition` at `:213`. Everything else in the spec's "Existing components" was found where it says.
- **C-12 Grammar ambiguity is logged to `console.log` while parsing, not to `console.warn` while the parser is built.** Langium builds the parser with `new LLStarLookaheadStrategy({ logging: config.skipValidations ? () => { } : undefined, incomplete })` (`langium/lib/parser/langium-parser.js:606-610`), and `skipValidations` is `services.LanguageMetaData.mode === 'production'` (`:28`, `:36-40`, overriding the `skipValidations: true` default at `:592`); Eligian's mode is `'development'` (`generated/module.ts:14`), so `logging` is `undefined`. chevrotain-allstar then falls back to `this.logging = options?.logging ?? ((message) => console.log(message))` (`node_modules/.pnpm/chevrotain-allstar@0.5.0_chevrotain@13.2.0/node_modules/chevrotain-allstar/lib/all-star-lookahead.js:60`). That logger is called only from `reportLookaheadAmbiguity` (`:374-389`, message `Ambiguous Alternatives Detected: … inside <Rule> Rule, …`, `:390-400`), reached from `computeLookaheadTarget` inside `adaptivePredict` (`:308`, `:351-369`), i.e. while input is parsed, only for an input that reaches the ambiguous decision, and only the first time a DFA state is computed. SC-001's `console.warn` spy and SC-012's `/ambigu/i` grep of `pnpm langium:generate` (the generator runs no ALL(*) prediction) would therefore never see an ambiguity in the new `navigate` / `to` alternatives. In `eligian mcp` such a line is rerouted to stderr by the stdio guard (`packages/cli/src/mcp/stdio.ts:36-58`), so it would not corrupt the protocol, but nothing would detect it. **Plan:** the measurement of FR-004 is a `console.log` + `console.warn` spy over every SC-001 / SC-002 parse (Test plan, first row); SC-012's grep stays as a secondary check. **Amendment A-5.**
- **C-13 The `navigateToRoute` probe form.** FR-024's parenthetical names two warning-free forms ("an event action on `timeline-complete`, or the card shows the verb form"). The knowledge base calls a `timeline-complete` handler the wrong way to react to one button (`packages/cli/src/mcp/knowledge/curriculum/decisions.md:38`), and that event carries no argument, so with two timelines it fires when either ends (`map-event-actions.md:99`). The existing probe's `on click "#box" run goToAppendix()` (`operations/navigateToRoute.md:15-20`) is a third warning-free form: FR-029 skips `InteractionStatement` subtrees, so no automatic list reaches the action. `compileProbe` (`packages/cli/scripts/generate-knowledge.ts:231-245`) throws only when `compileWithMap` fails, so a warning in the probe would pass the generator silently. **Plan:** keep the click `run` form, test it (Test plan, row "FR-024 (probe)"). **Amendment A-7.**
- **C-14 The library message of FR-028.** FR-028 asks for a message "that names the importing program (`imported by <file>`) and, when it differs, the missing name". Libraries hold only imports and actions (`eligian.langium:66-67`), but an action body may declare a local `const` (`:412`), so a library argument can be `@r`. **Reading:** "the missing name" is always the first quoted name (`Unknown route '<name>'`); "when it differs" means the argument's source text is a constant reference rather than the name, and is rendered as ` (the value of @r)`, the same clause as in a program. The exact text is in module 5. **Amendment A-6** puts the text and the SC-003 regex into the spec.

## Spec amendments required before tasks.md (gate)

The build stage's compliance check reads the FR / SC text verbatim, so spec.md is amended before tasks.md is generated, each recorded in spec.md's "Review notes" with its C-number.

- **A-1 (FR-015, FR-016, SC-011; C-1).** FR-015's list of updated tests gains: "`packages/cli/src/__tests__/mcp-render.spec.ts:190-209` ('is the 16 curated rules') becomes 'is the 14 curated rules', without `E330` and `W331`". SC-011 gains: "`mcp-render.spec.ts` asserts `ELIGIUS_LINT_RULES` equals the 14 rules `E001 E101 E111 E120 E130 E131 E140 E141 E160 E310 W110 W150 W151 W160`".
- **A-2 (FR-028, SC-003; C-2).** FR-028 b: "every route-form interaction and each `navigateToRoute` literal in a library action that the program reaches (an action it imports and calls, and the library actions those call, transitively, the set FR-007 generates from)" becomes "… that the program reaches (an action it imports, called or not, since the compiler emits every imported action (`library-imports.ts:225-231`), and the library actions those call, transitively: the set FR-007 generates from)". "A library action no program reaches is not checked" stays. SC-003's library bullet: "a second program importing the library but not calling the action, or declaring `x`, adds nothing" becomes "a second program that imports only another action of the library, or that declares `x`, adds nothing"; and "an action the program calls only through another library action is checked (transitive)" stays.
- **A-3 (FR-029, SC-013; C-5).** FR-029's roots: "(3) the `init` blocks" becomes "(3) the `init` blocks, start and end"; the follow rule "(a) the actions they call" gains "an endable action contributes its start block when called from a start block and its end block when called from an end block (Eligian emits `endAction` there; a bare call of an endable action in a timeline event, sequence item or stagger reaches both), a literal `requestAction("<name>")` followed by `startAction` / `endAction` likewise"; "(b) the event actions on events they broadcast with a literal name" gains "and the same topic (`eventTopic` literal, or none on both sides)". SC-013 gains three fixtures (positive): a `navigateToRoute` in an `init` end block; in the end block of an endable action called from an event's end block; in an event action `on event "e" topic "t"` reached by `broadcastEvent([], "e", "t")`; and one negative: the same event action when the broadcast has no topic. All four join the parity set.
- **A-4 (FR-024, SC-011; C-6).** FR-024 gains the bullet: "`packages/cli/src/mcp/origin-rules.ts:60`, the `interaction` rule, names `navigate to route` as running `navigateToRoute` (no broadcast)". SC-011 gains: "`origin-rules.ts`'s `interaction` rule contains `navigateToRoute`".
- **A-5 (FR-004, SC-001, SC-012; C-12).** FR-004's measurement "SC-012 (no `/ambigu/i` line in the `pnpm langium:generate` output) and SC-001 (no Chevrotain `Ambiguous` warning on `console.warn` while parsing)" becomes "SC-001: chevrotain-allstar reports an ambiguity through `console.log` while an input is parsed (`all-star-lookahead.js:60`, `:374-389`; Langium passes no logger in development mode, `langium-parser.js:28`, `:606-610`), so spies on `console.log` and `console.warn` installed before the first parse of the file record no call whose arguments match `/ambigu/i` after every SC-001 and SC-002 input has been parsed; SC-012's grep of the generator output is a secondary check". SC-001's last sentence becomes: "`vi.spyOn(console, 'log')` and `vi.spyOn(console, 'warn')`, installed at module top, before the first parse in the file; after every input above, the three invalid forms and the SC-002 inputs that use `to` as a name (`to()` as a call, `action to`, `const to`) have been parsed, no call of either spy has an argument matching `/ambigu/i`; a precondition asserts `LanguageMetaData.mode === 'development'` (otherwise Langium installs a no-op logger)". SC-012's "so no line matches `/ambigu/i`, FR-004" gains "(secondary: the generator does not run ALL(*) prediction; SC-001 measures FR-004)".
- **A-6 (FR-028, SC-003; C-14).** FR-028 b's "with a message that names the importing program (`imported by <file>`) and, when it differs, the missing name" becomes "with the message `Unknown route '<name>'` (+ ` (the value of @<const>)` when the argument is a constant reference) ` (this library is imported by <files>, where no route has that name).` followed by the did-you-mean or no-route sentence of FR-010, `<files>` being the workspace-relative paths of the importing programs in which the name is unknown, comma-separated, sorted". SC-003's library bullet "message containing the program's file name" becomes "message matching `/^Unknown route 'x' \(this library is imported by [^)]*main\.eligian, where no route has that name\)\. Did you mean: 'y'\?$/`" (the program's file is `main.eligian` in the fixture, its only route `y`).
- **A-7 (FR-024; C-13).** FR-024's parenthetical "(the call sits in an event action on `timeline-complete`, or the card shows the verb form)" becomes "(the call sits in an action started by an interaction, `on click "<sel>" run <action>()`, which no automatic list reaches (FR-029 skips interaction subtrees); in an event action on `timeline-complete`; or the card shows the verb form)", and FR-024 gains: "a test validates the probe and finds no `route-navigation-reruns` and no `route-unknown` (`compileProbe` fails only on errors)".

## Project structure

### Documentation (this phase)

```text
specs/061-routes/phase-2-navigate-to-route/
├── spec.md          # amended by A-1 to A-7 before tasks.md
├── plan.md          # this file
├── tasks.md         # next stage
└── compliance.md    # build stage
```

### Source code (touched or new)

```text
packages/language/src/
├── eligian.langium                                   # edit: InteractionStatement route form + comment; 'to' in ActionName, Identifier (+ comment)
├── generated/{ast,grammar}.ts                        # regenerated, never hand-edited
├── compiler/transformers/navigate-operations.ts      # edit: routeActionName, buildRouteAction, labelTimeline guard, module doc
├── compiler/transformers/operation-transformer.ts    # edit: InteractionStatement case, route branch
├── compiler/ast-transformer.ts                       # edit: synthetic-action loop, route branch
├── compiler/eligius-lint.ts                          # edit: LINT_RULES_CHECKED_BY_ELIGIAN + doc comment
├── compiler/pipeline/check.ts                        # edit: importer-driven library diagnostics (C-3)
├── utils/program-helpers.ts                          # edit: remove getNavigateStatements (C-8)
├── utils/automatic-lists.ts                          # NEW: automaticNavigations (FR-029)
├── validators/route-references.ts                    # NEW: route-name argument, constant strings, reached actions, importing programs, messages
├── validators/route-validator.ts                     # edit: five new checks
├── validators/codes.ts                               # edit: three codes
├── eligian-validator.ts                              # edit: registrations
├── eligian-document-builder.ts                       # edit: revalidate the libraries of changed programs (C-4)
├── completion/route-name-completion.ts               # NEW: routeNameCompletions
├── lsp/timeline-symbols.ts                           # edit: the `to route "…"` item in navigateTargetCompletions
├── eligian-completion-provider.ts                    # edit: wire routeNameCompletions
├── eligian-hover-provider.ts                         # edit: route-reference hover branch
├── lsp/format-rules.ts                               # edit: 'to' in SPACED_KEYWORDS
└── __tests__/, compiler/__tests__/, lsp/__tests__/   # new + edited specs (Test plan)

packages/language/syntaxes/eligian.tmLanguage.json    # edit: 'to' keyword (not before '('); the extension's copy is a gitignored build output

packages/extension/
└── src/language/__tests__/eligius-lint.spec.ts       # edit: no W331 / E330 from lintDocument

packages/cli/
├── src/mcp/config-fragment.ts                        # edit: routes in the fragment (FR-022)
├── src/mcp/brief/adopt.ts                            # edit: actionOf / interactionText route form (FR-009)
├── src/mcp/origin-rules.ts                           # edit: interaction rule (A-4)
├── src/mcp/knowledge/lint-rules.ts                   # edit: drop E330, W331
├── src/mcp/knowledge/curriculum/controllers/NavigationController.md   # rewrite (FR-020)
├── src/mcp/knowledge/curriculum/operations/navigateToRoute.md        # rewrite (FR-024)
├── src/mcp/knowledge/curriculum/map-controllers.md                    # edit (FR-021)
├── src/mcp/knowledge/curriculum/map-events-and-interactions.md        # edit (FR-024)
├── src/mcp/knowledge/curriculum/map-program-and-config.md             # edit (FR-024)
├── src/mcp/knowledge/curriculum/diagnostics/{route-unknown,route-navigation-reruns,navigation-controller-without-routes}.md  # NEW
├── src/mcp/knowledge/curriculum/diagnostics/eligius-{E330,W331}.md    # DELETED
├── src/mcp/knowledge/curriculum/probe-assets/probe-locales.json       # NEW
└── src/__tests__/{mcp-knowledge,mcp-render,config-fragment,mcp-brief-adopt,check-routes}.spec.ts  # edits
```

## Module design

### 1. Grammar: `eligian.langium` (FR-001-FR-004, FR-019)

Today (verified): `InteractionStatement: 'on' ('key' keys=STRING ('in' selector=STRING)? | event=DomEventName selector=STRING) ( verb='navigate' target=STRING ('at' position=TimeExpression)? | verb=('play' | 'pause' | 'toggle' | 'stop') | verb='seek' position=TimeExpression | verb='run' call=OperationCall );` (`:550-556`), its comment (`:524-548`); `ActionName` (`:511-514`) and `Identifier` (`:1055-1065`) both end in `| 'route' | 'label' | 'unlisted';`; `OperationCall: operationName=[ActionDefinition:ActionName] '(' …` (`:588-589`), so a call `to()` resolves once `to` is in `ActionName`. Generated today: `InteractionStatement { verb: 'navigate' | 'pause' | 'play' | 'run' | 'seek' | 'stop' | 'toggle'; target?: string; position?: TimeExpression; … }` (`generated/ast.ts:899-909`).

Changes:

```langium
InteractionStatement:
    'on' ('key' keys=STRING ('in' selector=STRING)? | event=DomEventName selector=STRING) (
        verb='navigate' 'to' 'route' routeName=STRING
      | verb='navigate' target=STRING ('at' position=TimeExpression)?
      | verb=('play' | 'pause' | 'toggle' | 'stop')
      | verb='seek' position=TimeExpression
      | verb='run' call=OperationCall
    );
```

After `navigate` the next token is `to` (a keyword token now) or a `STRING`: one-token lookahead (FR-004). `'to'` is appended to both `ActionName` and `Identifier` (after `'unlisted'`), and the `Identifier` comment that lists the contextual keywords gains `to`. Generated result: `routeName?: string` on `InteractionStatement`, `verb` unchanged (still `'navigate'`). The comment above `InteractionStatement` gains two example lines and one paragraph (FR-019, SC-010 greps it):

```text
 *   on click "#next" navigate to route "chapter-2"        go to a declared route
 * ...
 * `navigate "<timeline>"` switches timelines and always starts the target; the
 * engine replaces the current history entry (no Back entry). `navigate to route
 * "<name>"` goes to a declared route on any timeline, keeps the play state and
 * pushes a history entry, so Back returns (Eligius navigateToRoute).
```

`library to` stops parsing (raw `ID`, `:67`), as `library route` did in phase 1 (spec "Edge cases"). `RESERVED_KEYWORDS` (`type-system-typir/types/typir-types.ts:27`, `validators/validation-constants.ts:18`) unchanged.

### 2. Compiler: `compiler/transformers/navigate-operations.ts` (FR-005, FR-007, FR-009)

Reused (verified, `ts_module_exports`): `interactionListener(statement: InteractionStatement, program?: Program): InteractionListener | undefined` (`:90`); `buildInteractionOperations(listener: InteractionListener, actionName: string, sourceLocation: SourceLocation, actionOperationData?: Record<string, JsonValue>): OperationConfigIR[]` (`:271`); `labelTimeline(statement: InteractionStatement): Timeline | undefined` (`:202`); `resolveInteractionPosition: (statement) => Effect<number, TransformError>` (`:213`).

New exports:

```ts
/** The synthetic action of `navigate to route "<name>"` (FR-005): `__route__<name>`. */
export function routeActionName(routeName: string): string {
  return `__route__${routeName}`;
}

/** The synthetic action that navigates to a route: one `navigateToRoute` start operation (FR-007). */
export function buildRouteAction(routeName: string, sourceLocation: SourceLocation): EndableActionIR {
  return {
    id: crypto.randomUUID(),
    name: routeActionName(routeName),
    startOperations: [
      {
        id: crypto.randomUUID(),
        systemName: 'navigateToRoute',
        operationData: { routeName },
        sourceLocation,
        origin: 'interaction',
      },
    ],
    endOperations: [],
    sourceLocation,
  };
}
```

`labelTimeline` (`:202-207`): its `statement.target === undefined` guard already returns `undefined` for the route form (FR-009, no edit); its doc line gains "the route form has no labels". The module doc (`:1-27`) gains the route form in item 2 ("`navigateToRoute` for `navigate to route`, no broadcast"). `interactionActionName` is unchanged (C-9).

### 3. Compiler: call site and generator (FR-006-FR-009)

`compiler/transformers/operation-transformer.ts:402-417`, the `InteractionStatement` case, after `listenerOf` (`:409`, which keeps the `on key` outside-a-timeline `TransformError`, `:482-497`):

```ts
if (interaction.routeName !== undefined) {
  return buildInteractionOperations(listener, routeActionName(interaction.routeName), location);
}
```

placed before `resolveInteractionPosition` (`:414`), so no position is resolved.

`compiler/ast-transformer.ts:216-235`, the loop over `interactions`: at the top of the loop body, after the `run` skip (`:217`):

```ts
if (interaction.routeName !== undefined) {
  const name = routeActionName(interaction.routeName);
  if (seenInteractionActions.has(name)) continue;
  seenInteractionActions.add(name);
  actions.push(buildRouteAction(interaction.routeName, getSourceLocation(interaction)));
  continue;
}
```

The set of interactions is unchanged: the program's plus those of the library actions in `actionsToEmit` (`:211-214`), so library route interactions are generated too (FR-007). The first one wins the dedupe in the iteration order of `getInteractionStatements(program)` (`AstUtils.streamAllContents`, document order, `utils/program-helpers.ts:169-171`), which is SC-004's "first … in source order". A program without route-form interactions takes no new branch (FR-008). The comment above the loop (`:201-209`) gains the route form. `getNavigateStatements` is removed (C-8).

The map needs no change: `buildEligianMap` records every action's operations with their `origin` (SC-004 reads `[['navigateToRoute', 'interaction']]`).

### 4. Automatic lists: `utils/automatic-lists.ts` (NEW; FR-029, A-3)

A re-implementation over the AST of `findAutomaticLists` (`lint.mjs:2251-2266`), so `route-navigation-reruns` sits on the source of every call `W331` would report. Pure, no state.

```ts
import type { AstNode } from 'langium';
import type { ActionDefinition, OperationCall, Program } from '../generated/ast.js';

/** Resolves an action called by name from the document of `context` (local, imported, alias-aware). */
export type ActionLookup = (name: string, context: AstNode) => ActionDefinition | undefined;

/** The engine events whose event actions re-run on seeks and deep links (Eligius `EVENT_REASONS`, lint.mjs:2213-2218). */
export const RERUN_EVENTS: ReadonlyMap<string, string>;  // name → short reason

/**
 * Every `navigateToRoute` call the engine would run on its own (on a seek, a deep link, at
 * init), with the reason of the root its walk started from. Reached library calls included.
 */
export function automaticNavigations(
  program: Program,
  lookup: ActionLookup
): ReadonlyMap<OperationCall, string>;
```

Lists are `(owner, block)` pairs: a block is an `OperationStatement[]` plus its context (`start` | `end`). Roots (reason per root):

| Root | Block(s) | Context |
|---|---|---|
| `TimedEvent` with a bare call / `for` / `if` (`action`) | the action | start; a bare call of an endable action also end |
| `InlineEndableAction` | `startOperations` / `endOperations` | start / end |
| `SequenceBlock` | `prelude` / `postlude`; each `SequenceItem` `startOps` / `endOps` and its `actionCall` | start / end; the call both (endable) |
| `StaggerBlock` | `startOps` / `endOps`, `actionCall` | start / end; the call both (endable) |
| `TimelineLifecycle` | `operations` | `enter` start, `leave` end |
| `InitBlock` | `startOperations` / `endOperations` | start / end (A-3) |
| `EventActionDefinition` with `eventName` in `RERUN_EVENTS` | `operations` | start |

The context rule mirrors the compiler's `isEndOperation` (`operation-transformer.ts:331-332`; end lists: `timeline-transformer.ts:281-287`, `:357`, `:370-374`, `:651`, `:850`; `init-transformer.ts:44-50`; `action-transformer.ts:67-77`).

Walk (a queue of `(list, context)`, visited per `(ActionDefinition | EventActionDefinition | root block, context)`): stream the block's statements with `AstUtils.streamAst`, **skipping `InteractionStatement` subtrees** (an interaction's synthetic action, and the action of `run`, are started by a listener, not by `requestAction`: spec FR-029); for every `OperationCall`:

- name `navigateToRoute` (`getOperationCallName`, `utils/operation-call-utils.ts:20`): record it with the root's reason (first reason wins);
- a call that `lookup` resolves to an action: enqueue the callee's block: `RegularActionDefinition.operations`, or for an `EndableActionDefinition` `startOperations` in a start context and `endOperations` in an end context (nested blocks of the callee take the callee's context);
- `requestAction` with a literal (or string constant) `systemName` followed in the same statement list by `startAction` / `endAction`: like a call, start / end;
- `broadcastEvent` with a literal (or string constant) `eventName` and a literal `eventTopic` or none: enqueue the program's event actions (`getEventActions`, `utils/program-helpers.ts:154`) whose `eventName` and `eventTopic` are equal (`undefined` ≡ absent). Argument positions come from the operation's signature, not fixed indices (`getOperationSignature('broadcastEvent', call)?.parameters` names `eventArgs`, `eventName`, `eventTopic`, read from `compiler/operations/registry.generated.ts`), so the walk follows the operation mapper.

`lookup` is the scope provider's `findCallableAction(name, node)` (`eligian-scope-provider.ts:244`), the resolution "shared with the operation-call validators so resolution, validation and the compiler agree" (`:166-174`), so library actions resolve in their own library's scope as in `resolveActionScopes` (`library-imports.ts:268-275`). Cycles stop at the visited set. Events `timeline-complete` / `timeline-restart` are not roots (`lint.mjs:2209-2211`).

### 5. Checks: `validators/route-references.ts` (NEW) and `validators/route-validator.ts` (FR-010-FR-012, FR-015-FR-017, FR-028-FR-030)

`route-references.ts`, pure helpers:

```ts
import type { AstNode, LangiumDocument } from 'langium';
import type { ActionDefinition, Expression, InteractionStatement, Library, OperationCall, Program } from '../generated/ast.js';

/** A route name in the source: the verb's string or `navigateToRoute`'s first argument. */
export interface RouteReference {
  readonly node: InteractionStatement | Expression;
  readonly property?: 'routeName';
  /** The name, or undefined when it is not known at compile time (a parameter, a chain). */
  readonly name: string | undefined;
  /** `@r` when the name came from a constant (FR-028 a), for the message. */
  readonly constant?: string;
}

/** The route reference of an interaction (route form) or a `navigateToRoute` call; undefined otherwise. */
export function routeReferenceOf(node: InteractionStatement | OperationCall): RouteReference | undefined;

/** The string an expression folds to with the compiler's evaluator; undefined for a runtime value or another type. */
export function constantString(expression: Expression | undefined): string | undefined;

/** Every route reference under `root` (an action, a program). */
export function routeReferencesIn(root: AstNode): RouteReference[];

/** The actions the compiler emits for `program` (C-2): its callable actions and, transitively, their callees. */
export function reachedActions(program: Program, scope: EligianScopeProvider): ReadonlySet<ActionDefinition>;

/** The programs of the workspace whose reached actions include one of `library`'s, by URI. */
export function importingPrograms(library: Library, documents: LangiumDocuments, scope: EligianScopeProvider): Program[];

export function unknownRouteMessage(name: string, routes: readonly string[], context?: { constant?: string; importers?: readonly string[] }): string;

/** The codes a library gets only from its importing programs (module 7). */
export const IMPORTER_DRIVEN_CODES: ReadonlySet<string>; // route-unknown, route-navigation-reruns
```

- `constantString`: `evaluateExpression(expression, constantsReferencedBy(expression))` (`compiler/expression-evaluator.ts`), a string result only, so a constant expression (`const r = @p + "2"`) gives the value the compiler inlines. `constantsReferencedBy` moves there from `validators/expression-validator.ts`; `buildConstantMap` (`compiler/constant-folder.ts:51`) also reads HTML imports from disk and is therefore not called from a validator. `routeReferenceOf` uses it for a constant reference only (FR-011: no other expression is checked).
- `reachedActions`: `scope.getCallableActions(program)` (`eligian-scope-provider.ts:175`, cached per URI in a `WorkspaceCache`, `:79`, `:181-186`), then for each action the calls in its body resolved with `scope.findCallableAction(getOperationCallName(call), call)`, as `resolveActionScopes` does (`library-imports.ts:225-231`, `:268-275`) and `libraryRendererUses` (`utils/library-renderers.ts:70-95`).
- `importingPrograms`: every document of `LangiumDocuments.all` whose root `isProgram` and whose `reachedActions` contain an action of `library`'s document, sorted by URI (deterministic messages).
- `unknownRouteMessage` (C-14, A-6), assembled from these parts in order:
  1. `Unknown route '<name>'`: the missing name, always (the evaluated value for a constant);
  2. ` (the value of @<const>)` only when the argument is a constant reference (`context.constant`), the "when it differs" clause of FR-028;
  3. in a library only (`context.importers`, the workspace-relative paths of the importing programs in which the name is unknown, sorted, comma-separated): ` (this library is imported by <files>, where no route has that name)`;
  4. `.` then ` Did you mean: 'a', 'b'?` from `findSimilar(query, candidates, maxSuggestions = 3, maxDistance = 3): string[]` (`compiler/utils/string-similarity.ts:28`) over `routes` (in a library: the union of those programs' route names, sorted); or, when `routes` is empty, ` The program declares no route. Declare one in a timeline body: route "<name>" at <time>` (FR-010, Q5); nothing when `routes` is non-empty and `findSimilar` returns none.

  Examples: program `Unknown route 'chapter2'. Did you mean: 'chapter-2'?`; constant `Unknown route 'nope' (the value of @r). The program declares no route. …`; library `Unknown route 'x' (this library is imported by main.eligian, where no route has that name). Did you mean: 'y'?`. The program file is named once, the library never (the diagnostic sits in the library).

`RouteValidator` (`validators/route-validator.ts:35`; `constructor(services: EligianServices, labels: LabelParameterValidator)`, `:36-41`; `BaseValidator.getProgram(node)` / `getLibrary(node)`, `validators/base-validator.ts:26`, `:34`) gains:

| Method | Registered on | Does |
|---|---|---|
| `checkRouteReference(node: InteractionStatement \| OperationCall, accept)` | `InteractionStatement`, `OperationCall` | In a program document only (`getProgram`): `routeReferenceOf(node)`; skip when absent or `name === undefined`; `route-unknown` error on `{ node, property }` when the name is not in `programRoutes(program).map(r => r.name)` (`compiler/transformers/route-times.ts:31`) (FR-010, FR-011, FR-028 a) |
| `checkNavigationController(call: OperationCall, accept)` | `OperationCall` | In a program: `addController` whose first argument's `constantString` is `NavigationController` and `programRoutes(program)` is empty → `navigation-controller-without-routes` warning on the argument (FR-030) |
| `checkAutomaticNavigations(program: Program, accept)` | `Program` | `automaticNavigations(program, lookup)`; for each call in the program's own document: `route-navigation-reruns` warning on the call (FR-029) |
| `checkLibraryRoutes(library: Library, accept)` | `Library` | For each of `importingPrograms(library, …)`: the route references in the reached actions of this library's document checked against that program's routes, and `automaticNavigations(program, …)` restricted to this document. One diagnostic per node: `route-unknown` naming every importing program in which the name is unknown; `route-navigation-reruns` naming every program whose walk reaches the call (FR-028 b, FR-029) |

`lookup` and `scope` are `this.services.references.ScopeProvider as EligianScopeProvider` (the cast used by `renderer-validator.ts:100`). Severity: `error` for `route-unknown`, `warning` for the other two. The re-run message: "navigateToRoute in <reason> runs again on every seek and deep link and overrides where the user navigated. Navigate from a click (on click "<sel>" navigate to route "<name>") or from an event action on timeline-complete." No result is cached (spec "Concurrency"); a library check re-walks its importers on each validation.

`eligian-validator.ts:292-297`, the route registrations, become:

```ts
const routeChecks: ValidationChecks<EligianAstType> = {
  RouteDeclaration: [v.route.checkRouteName, v.route.checkRouteLabelKey],
  Program: [v.route.checkProgramRoutes, v.route.checkAutomaticNavigations],
  Library: v.route.checkLibraryRoutes,
  InteractionStatement: v.route.checkRouteReference,
  OperationCall: [v.route.checkRouteReference, v.route.checkNavigationController],
};
```

`NavigateValidator.checkNavigateTarget` needs no edit: it returns on `node.target === undefined` (`navigate-validator.ts:44`), which holds for the route form.

Codes (`validators/codes.ts`, after the phase 1 block `:169-175`): `// Validator codes added in spec 061 phase 2` with `'route-unknown': 'validator'`, `'route-navigation-reruns': 'validator'`, `'navigation-controller-without-routes': 'validator'`; the same three in `NEW_CODES` (`__tests__/diagnostic-code-registry.spec.ts:41`, after `'route-home-not-at-start'`, `:114`).

Lint (`compiler/eligius-lint.ts:28`): `LINT_RULES_CHECKED_BY_ELIGIAN = ['W111', 'E320', 'E330', 'W331']`; its doc comment (`:22-27`) and the module comment (`:8-14`) name the two rules. `lintCompiledConfig` (`:49-71`) is unchanged: it already filters by that list (`:63`).

### 6. Library revalidation: `eligian-document-builder.ts` (FR-028, C-4)

Two additions to `EligianDocumentBuilder` (`:54`):

1. `shouldRelink` (`:98-102`) also returns true for a **library** document when a changed URI is a Program that, before the change, imported it (directly or through other libraries), or a changed URI has no document any more (deleted). At that point Langium has reset the changed documents to `Changed` but kept their parse result (`resetToState`, `langium/lib/workspace/document-builder.js:207-235`, never clears `parseResult`), so the old imports are readable; this covers a program that drops an import or a route. The existing `importsChangedLibrary(document, changedUris)` (`:105-133`) is generalised to `importsAny(document, uris)` and called both ways.
2. `buildDocuments` (`:67-89`), after the loop over `loadedLibraries`: when `options.validation` is on, the libraries that the **new** ASTs of the Programs in `documents` import (transitively, via `getLibraryImportsOf` + `resolveLibraryPath`, as `:113-129`) and that are not in `documents` and are `Validated` are reset to `DocumentState.IndexedReferences` (diagnostics only, `document-builder.js:225-227`) and built with `super.buildDocuments(libraries, options, cancelToken)`. This covers a program that adds an import. Only Programs seed it, so a library build does not cascade.

Both honour the cancellation token. The compiler and `eligian check` build with `validation: false` (`compiler/pipeline/parser.ts:181`, `:240`; `check.ts:218`, `:240`) and are unaffected.

### 7. `eligian check`: importer-driven library diagnostics (`compiler/pipeline/check.ts`, FR-028, SC-005, C-3)

`validateFiles` (`check.ts:263-286`) gains, after the loop over `files`: for each document of `loaded.documents` whose root `isLibrary` and whose path is not in `files`, `DocumentValidator.validateDocument(document)`, keep the diagnostics whose code is in `IMPORTER_DRIVEN_CODES` (module 5), and when any remain add a result under `document.uri.fsPath`. `checkFiles` (`:91-123`) returns `[...files, ...libraryFiles].map(…)`; the compile loop skips the library entries (`validated` holds only programs). A library passed in `files` is validated as today (all its diagnostics). A program whose libraries have no such diagnostic gets the same results as today (no extra entry), so existing JSON outputs and `eligian_check` results are unchanged.

`withCompiledChecks` (`packages/cli/src/check/check-command.ts:131-180`) already merges lint findings into a library's result by `path.relative(...) === ''` (`:136-141`; library URIs have a lower-case drive on Windows), so a library entry from `checkFiles` and a lint finding in it share one result. Exit code: `runCheck` sums every result (`:84-88`), so a library `route-unknown` exits 1.

### 8. Completion: `completion/route-name-completion.ts` (NEW) + `lsp/timeline-symbols.ts` (FR-013, Q5, C-10)

```ts
/**
 * Route names at the cursor (FR-013): inside `navigate to route "|"` (with or without the
 * opening quote) and at argument 0 of `navigateToRoute(|)` / `navigateToRoute("|")`.
 * Undefined elsewhere, in a library, and in a program without routes.
 */
export function routeNameCompletions(document: LangiumDocument, offset: number): CompletionItem[] | undefined;
```

- Verb: the line before the cursor (from the last `\n`, as `timeline-symbols.ts:134`) matches `/\bnavigate\s+to\s+route\s+(?:"([^"]*))?$/`; the replace range is built as in `navigateTargetCompletions` (`:137-145`).
- Call: `findActiveCall(document, offset)` (`lsp/eligian-signature-help-provider.ts:26`) with `getOperationCallName(call) === 'navigateToRoute'` and `activeParameter === 0`; `endsInOpenString(text.slice(argumentStart, offset))` (`utils/string-utils.ts:100`) decides quoted vs unquoted insert (as `argumentValueCompletions`, `completion/argument-value-completion.ts:41-58`).
- Items, in `programRoutes(program)` order: `label` the name, `kind: Reference`, `detail: "<timeline> · <formatSeconds(position)>"` with `resolveRouteTime(route, resolveTimelineTimes(timeline))` once per timeline (`route-times.ts:60`, `time-resolver.ts:127`, `time-schedule.ts:41`; "position unknown" when undefined), `sortText` by index, `textEdit` with the quoted name.

`navigateTargetCompletions` (`timeline-symbols.ts:127-156`) appends one item: `label: 'to route "…"'`, `kind: Keyword`, `insertTextFormat: Snippet`, `textEdit.newText: 'to route "$1"'`, `command: { title: 'Suggest', command: 'editor.action.triggerSuggest' }`, sorted after the timelines; in every program, routes or not (Q5). After `navigate to ` Langium's default completion offers the keyword `route` (it is the only next token; the `InteractionStatement` keyword is outside `NAME_RULES`).

`eligian-completion-provider.ts` `getCompletion` (`:139`, the timeline names at `:144-151`): `routeNameCompletions` is called first (before the timeline names), returning `{ items, isIncomplete: false }` when defined.

### 9. Hover: `eligian-hover-provider.ts` (FR-014)

A branch after 2.4b (`:170-178`) and before the operation-call branch (`:214`): the route name under the cursor is the `routeName` property node of an `InteractionStatement` (`GrammarUtils.findNodeForProperty(statement.$cstNode, 'routeName') === cstNode`) or a `StringLiteral` that is argument 0 of a `navigateToRoute` call (FR-014 names only the literal; a `VariableReference` argument keeps the existing variable hover, no route branch) (`$container` an `OperationCall`, `$containerProperty === 'args'`, `$containerIndex === 0`). With the program (`AstUtils.getContainerOfType(node, isProgram)`) and the route `programRoutes(program).find(r => r.name === name)`, return `buildRouteHover(route, program)` (`hover/route-hover.ts:19`). An unknown name, or a library, falls through to the operation hover.

### 10. Formatter and TextMate (FR-025, FR-026)

`lsp/format-rules.ts:48-96`: `'to'` inserted in `SPACED_KEYWORDS` (alphabetical, between `'timeline'` and `'toggle'`). Keyword tokens inside datatype rules are not spaced (`inDatatypeRule`, `:124-129`, used at `:168`), so `{ to: 1 }` and `$scope.to` are untouched.

`packages/language/syntaxes/eligian.tmLanguage.json:111`: the event-verb pattern `(?:play|pause|toggle|stop|seek|run|key)` gains `to`, keeping its `(?!\\s*\\()` guard, so `to("x")` keeps the function scope.

### 11. Brief adoption: `packages/cli/src/mcp/brief/adopt.ts` (FR-009)

`Interaction` is `ReturnType<typeof navigatesTo>[number]`, i.e. the generated `InteractionStatement` (`adopt.ts:67`, `lsp/timeline-symbols.ts:75`), so `routeName` is available after generation. `actionOf` (`:128-139`) and `interactionText` (`:142-151`): `s.verb === 'navigate' && s.routeName !== undefined` → `navigate to route ${quoted(s.routeName)}`. The navigation row guard `s.target !== undefined` (`:182`) already excludes the route form.

### 12. MCP knowledge (FR-012, FR-019-FR-024, A-4)

- `packages/cli/src/mcp/knowledge/lint-rules.ts:7-24`: `'E330'` and `'W331'` removed; doc comment names `W111, E320, E330, W331`.
- `config-fragment.ts:80-96`: `...(config.routes && config.routes.length > 0 ? { routes: config.routes } : {})` after `initActions` (FR-022).
- `origin-rules.ts:60`: the `interaction` rule text of A-4.
- Curriculum, each card ≤ 120 words (`mcp-knowledge.spec.ts`): the three diagnostic overlays (`code:` frontmatter, cause and fix, the format of `diagnostics/route-home-not-at-start.md`); `eligius-E330.md` and `eligius-W331.md` deleted; `NavigationController.md` (status `recommended`, card, probe below, "Instead", "Pitfalls"); `navigateToRoute.md` (card per FR-019, containing `navigate "`, `navigate to route`, `Back`, `replace` and `play state` or `starts`, SC-010; the probe keeps `on click "#box" run goToAppendix()` (C-13, A-7: FR-029 skips interaction subtrees, so no automatic list reaches `goToAppendix`) and declares `route "start" at 0s` and `route "appendix" at 1s`, so it compiles without `route-unknown` or `route-navigation-reruns`, which a test checks because `compileProbe` fails only on errors; the line above the probe, "This program declares no route named `appendix`, so `eligian check` reports `eligius-E330`" (`:8`), is replaced; "Instead" states the FR-019 difference; Pitfalls name `route-navigation-reruns` instead of `eligius-W331` (`:39`). After the rewrite no curriculum file contains `eligius-E330` or `eligius-W331`: today only this card (`:3`, `:8`, `:39`) and the two deleted overlays do); `map-controllers.md:89-98`; `map-events-and-interactions.md` (`:22-27` table row, `:30-32` sentence, `:74` rule); `map-program-and-config.md:41`.

NavigationController probe (compiles in `probe-assets/`, `generate-knowledge.ts:232`):

```eligian probe
languages {
  * "en-US" "English"
}
styles "./probe.css"
layout "./probe-layout.html"
locales "./probe-locales.json"

timeline "Menu" in "#stage" using raf {
  route "intro" at 0s
  route "chapter-2" at 2s label "Chapter 2"
  route "chapter-3" at 4s label key "menu.chapter3"
  route "credits" at 6s unlisted
  on enter [
    selectElement("#panel")
    addController("NavigationController")
  ]
  on leave [
    with "#panel" { removeControllerFromElement("NavigationController") }
  ]
  at 0s..6s [ with "#box" { addClass("active") } ] [ with "#box" { removeClass("active") } ]
}
```

`probe-locales.json`: `{ "en-US": { "menu": { "chapter3": "Chapter 3" } } }` (the tour's nested format, `examples/eligian-tour/locales.json`). The implementer may adjust the event lines so the probe has no error; the routes and the controller lines are fixed. Its compiled block shows `"routes"` with `"label"`, `"translationKey"` and `"menu": false` (FR-022, SC-011).

Word budget: `controllers` is 4636 words (`packages/cli/dist/docs/index.json`, read 2026-12-21); NavigationController's description is ~308 words (`packages/cli/src/__tests__/__fixtures__/controller-cards.golden.json`, the `none` entry), the new probe and its compiled block well under 200: ≈ 5150 ≤ 6000 (FR-023). `FIRST_PARAGRAPH_ONLY` (`render.ts:106-109`) only if the measured chunk exceeds the cap.

## Data and generation

| Artifact | Input | Generator | Output | Drift check |
|---|---|---|---|---|
| Langium AST / grammar | `packages/language/src/eligian.langium` | `pnpm langium:generate` | `packages/language/src/generated/{ast,grammar,module}.ts` | `sha1sum` idempotence (SC-012); SC-012's `/ambigu/i` grep of the generator output is secondary only (the generator runs no ALL(*) prediction, C-12): grammar ambiguity is measured by SC-001's `console.log` / `console.warn` spies while parsing (A-5) |
| MCP docs (cards, probes, diagnostics catalogue) | `curriculum/**`, `probe-assets/**`, `DIAGNOSTIC_CODES` | `pnpm -C packages/cli generate:knowledge` (every CLI build) | `packages/cli/dist/docs` (not committed) | `mcp-knowledge.spec.ts` (overlays per code, controller statuses, word caps, probes compile) |
| Config baseline | the corpus | not regenerated | `compiler/__tests__/__fixtures__/configs-before/**` | must still match (FR-008) |

No new generated artifact. Fixtures (new):

- `packages/language/src/compiler/__tests__/__fixtures__/route-navigation/` (SC-004, SC-005): `main.eligian` (routes `intro` on raf `Main`, `appendix` on raf `Appendix`; two `on click … navigate to route "appendix"` in both `on enter`s; `on key "Home" navigate to route "intro"`) and `routes.css` (the ids the selectors use).
- `packages/cli/src/__tests__/__fixtures__/route-checks/` (SC-005 bin cases): `reruns.eligian` (a timeline event calling `navigateToRoute("intro")`), `typo.eligian` (`on click "#a" navigate to route "chapter2"`), `library/main.eligian` + `library/lib.eligian` (a library action calling `navigateToRoute("nope")`), a shared `checks.css`.
- Parity fixtures (SC-013) are written to a temp dir by the spec (one program, and a library where needed).

## Test plan

| FR / SC | Spec file | describe / it | Assertion strategy |
|---|---|---|---|
| FR-001-FR-004, SC-001 | `packages/language/src/__tests__/navigate-to-route.spec.ts` (NEW) | `describe('navigate to route: parsing')`: `it.each` over the three valid forms, `it('navigate "<timeline>" is unchanged')`, `it.each` over the three invalid forms, `it.each` over the SC-002 inputs that use `to` as a name (`to()` as a call, `action to() [ … ]`, `const to = 1` used as `@to`), and last `it('no ambiguity is logged (FR-004, C-12)')` | `const logSpy = vi.spyOn(console, 'log')` and `const warnSpy = vi.spyOn(console, 'warn')` at module top, before the first parse in the file (chevrotain-allstar logs an ambiguity through `console.log` from `adaptivePredict` while an input is parsed, `all-star-lookahead.js:60`, `:308-389`; Langium passes no logger in development mode, `langium-parser.js:28`, `:606-610`), not restored until `afterAll`; `parseResult.parserErrors.length`; `statement.routeName` / `target`; each error message has no `\n`. The last `it` runs after every valid, invalid and `to`-as-name input above (including `navigate to route "x"`, `navigate "Hub" at 2s`) has been parsed, and asserts: precondition `services.LanguageMetaData.mode === 'development'` (in `production` Langium installs a no-op logger, `langium-parser.js:608`, and the assertion would be vacuous); `[...logSpy.mock.calls, ...warnSpy.mock.calls].filter(args => args.some(a => /ambigu/i.test(String(a))))` `toEqual([])`. Sequential order is the vitest default within a file (no `.concurrent`) |
| FR-003, SC-002 | `packages/language/src/__tests__/keyword-identifiers.spec.ts` | `describe('to as a name')`: the eight SC-002 cases; the existing `RESERVED_KEYWORDS` test | 0 errors (0 parser errors for the import); unchanged value lists |
| FR-019, SC-010 (grammar) | `navigate-to-route.spec.ts` | `it('the InteractionStatement comment documents both histories')` | read `eligian.langium` via `fileURLToPath(new URL('../eligian.langium', import.meta.url))`, take the `/** … */` block directly before `InteractionStatement:`; `toContain('navigate to route')`, `toContain('replace')`, `toMatch(/push|Back/)`, `toMatch(/starts|play state/)` |
| FR-010-FR-012, FR-028, SC-003 | `navigate-to-route.spec.ts` | `describe('route-unknown')`: one `it` per SC-003 bullet (programs); `describe('route-unknown in libraries')` on `createTestContextWithMockFS()` + `setupDocuments` (unique `file:///route-lib-<n>/` dirs per test): alone, matching program, mismatching program, second program (A-2 form), transitive, and one `it` per revalidation path of module 6: `it('a program edit revalidates the library')` (the import stays; declare `x` → 0, and the reverse), `it('a program that removes its import clears the library diagnostic')` (path 1, old AST in `shouldRelink`), `it('a program that adds the import gives the library its route-unknown')` (path 3, new AST in `buildDocuments`), `it('deleting the importing program clears the library diagnostic')` (path 2, deleted URI in `shouldRelink`) | codes via `d.code ?? d.data?.code`; ranges compared with `GrammarUtils.findNodeForProperty(…, 'routeName').range` / the argument's `$cstNode.range`; message regexes (`Did you mean: 'chapter-2'`, `route "<name>" at <time>`, `nope` and `(the value of @r)`); the library message matches A-6's `/^Unknown route 'x' \(this library is imported by [^)]*main\.eligian, where no route has that name\)\. Did you mean: 'y'\?$/`. Every revalidation case changes the mock FS, calls `DocumentBuilder.update(changed, deleted)` only, and then reads `libraryDocument.diagnostics` **without** a manual `validateDocument` (module 6): edit, the program rewritten, `update([programUri], [])`; removal, the program (declaring only `y`, the library showing one `route-unknown` first) rewritten without `import { go } from './lib.eligian'`, `update([programUri], [])` → no `route-unknown` in the library; addition, a program declaring only `y` and not importing the library (the library at 0 first), rewritten with the import and a call of `go`, `update([programUri], [])` → exactly one `route-unknown` in the library; deletion, the importing program (library at one `route-unknown` first) removed from the mock FS, `update([], [programUri])` → no `route-unknown` in the library. Each case asserts its precondition before the update, so it fails if the path is broken rather than passing on a stale state |
| FR-005-FR-009, SC-004 | `packages/language/src/compiler/__tests__/route-navigation.spec.ts` (NEW) | `it('one __route__ action per route name')`, `it('listeners reference it')`, `it('no request-timeline-uri')`, `it('the map: origin and first source line')`, `it('navigate "<timeline>" is unchanged (FR-018)')` | `compileWithMap(source, { sourceUri })` on the fixture; actions filtered by name, ids stripped, `toEqual([{ systemName: 'navigateToRoute', operationData: { routeName } }])` via a projection; `addControllerToElement` data after `getControllerInstance`; a full walk of every operation list asserting no `eventName: 'request-timeline-uri'`; map action `start.map(o => [o.systemName, o.origin])`, `location.line` vs the fixture's line of the first `navigate to route "appendix"`; FR-018 case: a `broadcastEvent` with `eventArgs` `["Chapter", 2]` |
| FR-008 | `compiler/__tests__/origin.spec.ts` "config baseline" and `interactions-engine.spec.ts` | unchanged | committed JSON matches; the existing engine test passes |
| FR-009 (brief) | `packages/cli/src/__tests__/mcp-brief-adopt.spec.ts` | `it('a route key interaction reads as navigate to route')` | `readCodeFacts` (`adopt.ts:245`) on a temp program: `keys` row `action === 'navigate to route "intro"'`; `navigation` has no row for it |
| FR-015-FR-017, SC-005 (language) | `packages/language/src/compiler/__tests__/eligius-lint.spec.ts` | `it('the route-navigation program lints clean')`, `it('E330 and W331 are left to the validator')`; the two `LINT_RULES_CHECKED_BY_ELIGIAN` assertions (`:102`, `:194`) updated | `lintCompiledConfig(config, map)` `toEqual([])`; on configs built with `parseHelper` + `transformAST` (no validation) for `navigateToRoute(@r)` / a timeline-event call: `lintConfiguration` directly has the rule, `lintCompiledConfig` has neither |
| SC-005 (CLI) | `packages/cli/src/__tests__/check-routes.spec.ts` | `describe('eligian check: navigating to routes (phase 2)')`: `it('a navigation in a timeline event warns route-navigation-reruns and exits 0')`, `it('a typo is one route-unknown, no eligius-E330')`, `it('a library typo is reported at the library and exits 1')` | `spawnSync(process.execPath, [CLI, 'check', file, '--format', 'json'])` (the `check-renderers.spec.ts:24-27` pattern; lint is the bin's default); `result.status`; JSON `files[].diagnostics[].code`; line of the call. The `typo.eligian` case's "no `eligius-E330`" cannot detect an FR-015 failure on its own: `withCompiledChecks` skips the lint for a program with an error (`packages/cli/src/check/check-command.ts:144`). The library case is the one where the lint really runs on an unknown route (the program is clean, the error sits in the library), so it asserts: `status === 1`; a `files` entry whose `file` ends with `lib.eligian`; exactly one diagnostic with code `route-unknown` across all `files[]` entries (in that entry); no diagnostic in any `files[]` entry whose code starts with `eligius-E330`; and, as a precondition that the lint ran, the `main.eligian` entry has no error-severity diagnostic |
| SC-005 (extension) | `packages/extension/src/language/__tests__/eligius-lint.spec.ts` | `it('W331 and E330 do not come from the lint')` | `lintDocument(services, document)` (`packages/extension/src/language/eligius-lint.ts:28`) is called on the **importing program**, never on the library: it returns `{ files: [] }` without linting for a non-Program root or a document with any error-severity diagnostic (`:35-41`). Two programs: one with a timeline event calling `navigateToRoute("intro")` (W331), one importing a library action that calls `navigateToRoute("nope")` (E330). Preconditions per program: `document.diagnostics` has no `severity === 1` entry (the fixture's CSS / layout files exist in the test workspace, or the program imports none); `lintConfiguration` from `eligius/lint` run directly on `tryCompileProgramWithMap(root, document.uri.fsPath)`'s config reports `W331` resp. `E330` (as the language-side row does). Assertion: the findings of `lintDocument` have no `eligius-W331` / `eligius-E330` code |
| FR-027, SC-006 | `packages/language/src/compiler/__tests__/routes-engine.spec.ts` (NEW, `// @vitest-environment jsdom`) | `test('navigate to route pushes history; seeks and playback replace; Back returns')` | the SC-006 program compiled through `transformAST → typeCheck → optimize → emitJSON`; `new EngineFactory(new EligiusResourceImporter(), window, { routeHistory: true })` (`lm.d.mts:1891`); `await engine.init()`, `h0 = history.length`; steps 1-6 exactly as SC-006, every `vi.waitFor(…, { timeout: 3000 })`; `engine.currentRoute?.name` (`lm.d.mts:1977`), `engine.currentTimelineUri` (`:1960`), `location.hash`, `history.length`; each `on enter` listener removed in `on leave` (the knowledge rule, `map-events-and-interactions.md:76-78`) so a return to `Main` does not double a listener; `afterEach` / `finally` `await engine.destroy()` |
| FR-013, SC-007 | `packages/language/src/__tests__/navigate-to-route-completion.spec.ts` (NEW) | one `it` per SC-007 sentence, plus `it('isolation between two programs')` | `routeNameCompletions` / the provider's `getCompletion` called directly (as `route-completion.spec.ts`): labels in order, `detail` `toContain(timeline)` and `formatSeconds(position)`, `textEdit.newText` quoted; the `to route` item by `textEdit.newText.startsWith('to route')` in a program with and without routes; `expectCompletion` for `route` after `navigate to `; two documents in one workspace for isolation |
| FR-014, SC-008 | `packages/language/src/__tests__/hover-provider.spec.ts` | `describe('route reference hover (spec 061 phase 2)')`: verb, call, operation name, unknown | `hoverContentsText(...)` `toContain('#/chapter-2')`, `'5s'`, the timeline name; the operation-name hover contains the operation heading; unknown `not.toContain('#/')` |
| FR-025, SC-009 | `packages/language/src/lsp/__tests__/formatter.spec.ts`; `packages/language/src/__tests__/textmate-grammar.spec.ts` | `it('navigate to route spacing, idempotent')`; `it('to and route are keywords after navigate; to( is a call')` | exact text, format twice equal; `scopeOf(…)` as the `init()` case (`textmate-grammar.spec.ts:150-151`); `pnpm run fmt:examples` in the gates |
| FR-029, A-3, SC-013 | `packages/language/src/__tests__/route-navigation-reruns.spec.ts` (NEW) | `describe('route-navigation-reruns')`: `it.each(POSITIVE)`, `it.each(NEGATIVE)`, `it('two paths, one warning')`, `it('library call reported in the library')`; `describe('parity with eligius/lint W331')`: `it.each([...POSITIVE, ...NEGATIVE])` | validator side: `createTestContext` / mock FS, warning count, `range.start.line + 1` = the call's line, `severity === DiagnosticSeverity.Warning`; parity: each fixture written to a temp dir, `checkFiles([file])` (`compiler/pipeline/check.ts:91`, real FS, libraries included through module 7) for the `route-navigation-reruns` lines, `compileWithMap` + `lintConfiguration(config, {})` from `eligius/lint` + `locateConfigPath(map, config, finding.path)` (`compiler/eligian-map.ts:343`) for the `W331` lines (`file` + `line` pairs); set equality per fixture; a precondition `expect(errors).toEqual([])` per fixture |
| FR-030, SC-014 | `packages/language/src/__tests__/navigation-controller-routes.spec.ts` (NEW) | the six SC-014 cases | count of `navigation-controller-without-routes` only (C-7); range of argument 0; the probe source read from `NavigationController.md` (fence `eligian probe`) validated with no such warning |
| FR-012, SC-003 / SC-011 (registry) | `diagnostic-code-registry.spec.ts`, `packages/cli/src/__tests__/mcp-knowledge.spec.ts` | `NEW_CODES` +3; the lint-rule test (`:329-336`) expects `['W111', 'E320', 'E330', 'W331']` and asserts `eligius-E330.md`, `eligius-W331.md` absent; the controller test (`:1310`) `NavigationController: 'recommended'`, plus `it('the NavigationController section shows its routes')` | registry spec green; generated `controllers.md` section contains `STATUS: recommended`, a compiled block with `"routes"`, `"label"`, `"translationKey"`, `"menu": false`; `entry('controllers').words ≤ 6000`; overlays ≤ 120 words; `missing-overlays.json` `[]` |
| A-1 | `packages/cli/src/__tests__/mcp-render.spec.ts:190` | `test('is the 14 curated rules')` | exact list |
| FR-022 | `packages/cli/src/__tests__/config-fragment.spec.ts` | `it('routes appear only when the config has some')` | `'routes' in configFragment(noRoutes)` false; deep-equal routes otherwise |
| FR-024, A-4 | gate commands + `mcp-knowledge.spec.ts` | `it('no curriculum file names eligius-E330 or eligius-W331')` | the FR-024 / SC-011 `grep`s; `grep -rnE "eligius-(E330\|W331)" packages/cli/src/mcp/knowledge/curriculum` exits 1 (FR-024's "No curriculum file may name `eligius-E330` or `eligius-W331`"; today `operations/navigateToRoute.md:3`, `:8`, `:39` and the two overlays match); the same as a durable spec assertion: every `.md` under `curriculum/` (recursive `fs.readdirSync`) `not.toMatch(/eligius-(E330\|W331)/)`, which the existing catalogue checks (`mcp-knowledge.spec.ts:300-320`, `:905-921`, overlay files against codes) do not cover because they do not scan prose; `grep -c "navigate to route" …map-events-and-interactions.md` ≥ 2; `__route__` in both map files; `origin-rules.ts` contains `navigateToRoute` |
| FR-019, SC-010 (overlay) | `packages/cli/src/__tests__/mcp-knowledge.spec.ts` | `it('the navigateToRoute overlay states both histories')` | read `packages/cli/src/mcp/knowledge/curriculum/operations/navigateToRoute.md` (frontmatter `card` and body); `toContain('navigate "')`, `toContain('navigate to route')`, `toContain('Back')`, `toContain('replace')`, `toMatch(/play state\|starts/)` |
| FR-024 (probe), A-7 | `packages/language/src/__tests__/route-navigation-reruns.spec.ts` | `it('the navigateToRoute card probe has no route warning')` | read the ```` ```eligian probe ```` fence of `packages/cli/src/mcp/knowledge/curriculum/operations/navigateToRoute.md` (the same fence regex as `generate-knowledge.ts`'s `PROBE_OPEN` / `FENCE_CLOSE`, `:246-247`; exactly one probe asserted), validate it with `createTestContext()`; precondition: the source contains `navigateToRoute(` and `route "appendix"`; no diagnostic with code `route-navigation-reruns` and none with `route-unknown` (asset diagnostics for `probe.css` / `probe-layout.html` are not counted; the generator's own compile in `generate:knowledge` covers errors) |

Coverage: the new modules (`automatic-lists.ts`, `route-references.ts`, `route-name-completion.ts`) and the new branches each have a dedicated case above: the three builder paths of module 6 (removal and deletion through `shouldRelink`, addition through `buildDocuments`) by the removal, deletion and addition cases of `describe('route-unknown in libraries')`, with the edit case on top; the library entries of `checkFiles` by the SC-005 CLI library case and the SC-013 parity fixtures with a library; the adopt route text by the `mcp-brief-adopt.spec.ts` case; `pnpm -C packages/language test:coverage:ci` and `pnpm -C packages/cli test:coverage:ci` on the last group.

## Build integration

- **package.json scripts**: none added. **esbuild.mjs** (cli, extension): no change; no new runtime dependency (`package-bin.spec.ts` unaffected). The new probe asset is read by `generate-knowledge.ts` at build time from `src/`; nothing is copied into `dist` beyond the generated docs.
- **Exports**: no `exports` map or `files` change. `routeActionName` / `buildRouteAction` stay internal to the language package (no `mcp.ts` re-export: the evals do not use the verb until phase 4).
- **CHANGELOG / README / LANGUAGE_SPEC**: none in this phase (spec "Non-goals").
- **Gates** (SC-012), per task group and in full on the last: `pnpm langium:generate` with the idempotence check and SC-012's ambiguity grep as a secondary check (after the grammar group; FR-004 is measured by SC-001's parse-time spy, C-12); `pnpm build`; `pnpm typecheck`; `pnpm typecheck:tests`; `pnpm check` (0/0); scoped `pnpm exec vitest run <files>` from the package directory (jsdom specs need the package config, `specs/TESTING_GUIDE.md` "Issue 5"); `pnpm effect:check:language` after the compiler group, `pnpm effect:check` on the last; `pnpm run ci`; `pnpm test`; `pnpm -C packages/cli generate:knowledge`; `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm run smoke:examples:determinism` (after the grammar / formatter groups and on the last); `pnpm -C packages/language test:coverage:ci`, `pnpm -C packages/cli test:coverage:ci`.

Suggested task groups: **G1** grammar + generate + keywords + formatter + TextMate (FR-001-FR-004, FR-025, FR-026, A-5); **G2** compiler + adopt + `getNavigateStatements` (FR-005-FR-009, FR-018); **G3** references + validator + walk + builder + check + codes + lint lists (FR-010-FR-017, FR-028-FR-030, A-6); **G4** completion + hover (FR-013, FR-014); **G5** knowledge + fragment + origin rule + probe asset (FR-019-FR-024, A-1, A-4, A-7); **G6** real-engine test + full gates + coverage (FR-027).

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Keyword growth** (`to`): existing programs that use it as a name | `to` in `Identifier` and `ActionName` (FR-003); SC-002 regression cases; a grep of the corpus found `to` only in comments and a string (spec "Edge cases"); `check:examples` after G1; the `mcp-solutions-*` and starter specs run in `pnpm test` |
| **Parity drift** between module 4 and Eligius' walk | SC-013's parity test runs `lintConfiguration` itself on every fixture; A-3 writes the three hidden rules into FR-029; a future Eligius change shows up as a parity failure on upgrade |
| **Langium singleton / concurrency** (`eligian mcp` and `eligian check` share one service instance) | No module-level state and no new cache; every check is a function of the current ASTs; SC-007's two-document isolation case; library tests use unique URIs per test (the `createTestContext` workspace is shared within a file) |
| **Stale `WorkspaceCache` in the compiler pipeline** (the scope provider's caches evict on `update()` only, `langium/lib/utils/caching.js:179-183`, and the pipeline only calls `build()`) | Pre-existing; the new code adds no cache. It reads `getCallableActions` through the same cache the operation-call validators already use, so it is no less fresh than they are |
| **Language-server cost** of cross-document checks (each library validation re-walks every importing program; each program edit revalidates its libraries) | O(programs × reached actions) per library validation, no file I/O; relink only for libraries a changed program imports (module 6); the lint already recompiles each program 200 ms after validation (`packages/extension/src/language/eligius-lint.ts:25`) |
| **Revalidation misses** (an import added or removed in one edit) | Module 6 covers removal (old AST in `shouldRelink`), deletion (deleted URI in `shouldRelink`) and addition (new AST after the build); `navigate-to-route.spec.ts` has one case per path (removed import, deleted program, added import), each asserting its precondition before `DocumentBuilder.update`, plus SC-003's edit case |
| **jsdom history** (`history.back()` is asynchronous; one URL owner per window) | `vi.waitFor` with 3000 ms on every step; the engine is created with `routeHistory: true` once per test and destroyed in `finally`; no other test in the file creates an engine on the same window |
| **stdout pollution** | No `console.*` in new code; the real-engine test tolerates Eligius `console` warnings and asserts nothing on stdout. A grammar ambiguity would print on `console.log` at parse time (C-12): SC-001's spy fails on it, and in `eligian mcp` the stdio guard reroutes `console.*` to stderr (`packages/cli/src/mcp/stdio.ts:36-58`) |
| **Startup time** | No new dependency; the walk runs only in validation |
| **Windows paths** | Library results keyed by `document.uri.fsPath` and matched by `path.relative` (`check-command.ts:136-141`); fixtures through `fileURLToPath`; messages use forward-slash relative paths (`UriUtils.relative`, as `utils/library-renderers.ts:105-111`) |
| **Coverage thresholds** (language and CLI) | Every new module and branch has a case in the Test plan; both `test:coverage:ci` runs on G6 |
| **Knowledge caps** (`controllers` ≤ 6000; `map-events-and-interactions` ≤ 1500, 960 today) | Measured budget in module 12; `FIRST_PARAGRAPH_ONLY` as the documented fallback; the map file gains about 60 words |
| **Config baseline** (`origin.spec.ts`) | A diff means a program without the route verb changed: a defect in module 3, not a baseline to regenerate |

## Review notes

- Review round 1 (2026-12-21): all nine issues applied, none rejected, no threshold relaxed.
  - Ambiguity measurement (major): C-12 and A-5. The spy covers `console.log` and `console.warn`, is installed at module top, and asserts after every SC-001 / SC-002 parse, with a `mode === 'development'` precondition. Checked against `langium-parser.js:28`, `:36-40`, `:592`, `:606-610`, `generated/module.ts:14` and `all-star-lookahead.js:60`, `:374-400`. SC-012's grep is kept as a secondary check.
  - Module 6 coverage (major): the removal, addition and deletion cases are in the Test plan, each with a precondition. The Coverage sentence and the Risks row are corrected. Langium's `update` deletes documents before `shouldRelink` runs (`document-builder.js:80-84`, `:101-104`), so the deletion path cannot read the old imports and module 6 relinks libraries on any deletion, as it already said.
  - SC-010 overlay (major): new `mcp-knowledge.spec.ts` row.
  - `eligius-E330` / `eligius-W331` in prose (minor): grep plus a durable spec assertion.
  - navigateToRoute probe (minor): the click `run` form is kept and FR-024 is amended (A-7, C-13) rather than switching to `timeline-complete`, because the knowledge base calls that handler the wrong tool for a button (`decisions.md:38`, `map-event-actions.md:99`). A test validates the probe for both route codes.
  - SC-005 extension / CLI rows (minor): `lintDocument` runs on the importing program, with preconditions that it is clean and that `lintConfiguration` reports the rule. The CLI library case asserts that no `eligius-E330` and exactly one `route-unknown` appear across all entries.
  - Module 9 `VariableReference` hover (minor): dropped. FR-014 names only the literal.
  - Library message (minor): fixed template in module 5. C-14 states how "the missing name" is rendered, and A-6 puts the text and the exact SC-003 regex into the spec.
