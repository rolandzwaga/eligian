# Implementation Plan: routes and deep links, Phase 1: routes in the DSL

**Branch**: `chore/eligius-4.5.0` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/061-routes/phase-1-routes-in-dsl/spec.md` (reviewed, clarified 2026-12-21: Q1-Q5), roadmap §1, §3 (D1, D3), §4 phase 1, §5, §6; the Eligius hand-off `../eligius/specs/009-routing/eligian-handoff.md` (H3, H5 step 2).

Every claim about existing code below was checked on 2026-12-21 with typegraph (`ts_module_exports`, `ts_references`) or with Grep / Read, and is cited as `file:line`. Paths are relative to `packages/language/src/` unless they start with `packages/`, `examples/`, `node_modules/` or the repo root. Eligius behaviour is cited from the installed package (eligius **4.5.0**): `node_modules/eligius/dist/configuration-api.d.mts` (types), `node_modules/eligius/dist/lint.mjs` (the lint, shortened `lint.mjs`) and `node_modules/eligius/dist/engine-factory-53259a39.mjs` (shortened `ef.mjs`). `../eligius/src` was not imported.

## Summary

Phase 1 adds one grammar rule and threads it through consumers that already exist for timeline times, label scoping, the source map, the Eligian map, the lint locator, validation, and the IDE. Nothing new is built where a function exists:

1. **Grammar** (`eligian.langium`): `RouteDeclaration` as a third alternative of the `Timeline` body; `route`, `label`, `unlisted` contextual in `ActionName` and `Identifier`. `pnpm langium:generate`.
2. **Times**: one resolver, `resolveRouteTime`, in a new `compiler/transformers/route-times.ts`, composed from `resolveTimelineTimes`, `evaluateTimeAt`, `nextBase`, `roundTime` and a label-span helper extracted from `interactionLabelTimes` (so `navigate … at` and routes build label spans the same way).
3. **Compiler**: `transformRoutes` (Effect, `TransformError`), `config.routes` only when non-empty, `SourceMap.routes`, `EligianMap.routes`, and a `routes[<i>]` branch in `locateConfigPath`.
4. **Validators**: a `RouteValidator` (six new codes, six overlays) that shares the existing `LabelParameterValidator` instance for the locale-key check; `isTimeSlot` learns the route's time slot.
5. **IDE**: outline, formatter keywords, keyword completion (Langium's default, already filtered by `filterKeyword`), locale-key completion, hover, inlay hint, Gantt data + view markers, TextMate; the parser's timeline-body message.
6. **MCP knowledge**: the clauses that say a program cannot declare routes are rewritten (FR-035).

Three spec texts need an amendment before tasks.md (A-1 to A-3, gate section): one diagnostic-count conflict the spec did not see (C-1), one more false knowledge sentence (C-2), and one type that cannot be required as written (C-3).

## Technical context

**Language/Version**: TypeScript 7 (`tsc` = tsgo), ES2020 lib (no `Array#at`), Node ≥ 20.
**Primary dependencies**: Langium (grammar, `AstUtils`, `CstUtils`, `GrammarUtils`), Effect v4 (the compiler), `eligius@4.5.0` (type-only imports: `IPositionRouteConfiguration`, `TRouteConfiguration`, both exported from `'eligius'`, `node_modules/eligius/dist/index.d.mts:1113`), Vitest, Biome. No new dependency.
**Storage**: none. The `--eligian-map` JSON gains an optional `routes` key (map `version` stays `1`).
**Testing**: Vitest per package; language helpers `createTestContext()`, `getErrors()`, `getWarnings()`, `DiagnosticSeverity` (`__tests__/test-helpers.ts:337`, `:496`, `:513`, `:248`); compiler tests through `Effect.runPromise(transformAST(program))` (as `compiler/__tests__/action-scoped-constants.spec.ts:48-49`) and `compile` / `compileWithMap(source, { sourceUri })` (`compiler/pipeline.ts`, exported `compile` and `compileWithMap`, typegraph); `expectCompletion` from `langium/test` (as `__tests__/keyword-identifiers.spec.ts:17`, `:378`); CLI checks in-process through `runCheck(patterns, options)` (`packages/cli/src/check/check-command.ts:63`, as `packages/cli/src/__tests__/check-lint.spec.ts:101`).
**Target platform**: Windows and Linux (CI is Linux). Language server and compiler (Node), the extension's timeline view webview (browser).
**Effect**: `transformRoutes` is new Effect code (`Effect.gen`, `Effect.fail` with the existing tagged `TransformError`, `errors/compiler-errors.ts:135-141`). `pnpm effect:check:language` must report 0/0/0. No CLI Effect code changes.
**Constraints**: no stdout writes from the language package (the CLI's `eligian mcp` loads the compiler and validators); coverage thresholds of `packages/language` (lines 79.8 / functions 80 / branches 69.9) must not drop.

## Constitution check

| Principle | Status |
|---|---|
| I Simplicity first | One grammar rule, one resolver module, one Effect transformer function, one validator class, one hover builder. Everything else is an edit of an existing function. No new DI service, no new LSP request, no new MCP tool. |
| II / V / XX / XXV Testing, TDD | Every FR / SC has a failing-first spec (Test plan); templates from `specs/TESTING_GUIDE.md`; `createTestContext()` in `beforeAll`. The committed config baseline (`compiler/__tests__/origin.spec.ts:160-170`, "compiles to the committed config") already pins FR-011's "programs without routes compile as before". |
| III / XVII Effect | `transformRoutes` follows `resolveNavPosition` (`compiler/transformers/navigate-operations.ts:235-255`): `Effect.gen`, `Effect.fail({ _tag: 'TransformError', … })`, no throw. `pnpm effect:check:language` in the gates. |
| IV Clear errors | Every new message names the route, the rule Eligius applies and the fix (module 6). |
| VI / VII Immutability | The resolver, transformer and map builder build new arrays; no module-level state. |
| IX Grammar | One rule, three keyword-tolerant additions, the contextual-keyword comment updated; `generated/` only through `pnpm langium:generate`. |
| XI Biome | `pnpm check` after each task group. |
| XII No premature docs | No LANGUAGE_SPEC, README or CHANGELOG change (phase 4, spec "Non-goals"); only the knowledge sentences phase 1 makes false (FR-035). |
| XIV Windows paths | No new path handling; fixtures located with `fileURLToPath(new URL(…, import.meta.url))`. |
| XV Eligius research | Behaviour cited from `dist/`; `../eligius/src` not imported. |
| XXII Sed safety | Edits by string match only. |

No violations; no complexity tracking.

## Corrections and plan-level readings (found while planning)

- **C-1 One mistake, two diagnostics, for more cases than FR-010 lists.** FR-010 exempts only a property chain from `route-time-unknown`. Other mistakes inside a route time are already reported by existing checks and also make `evaluateTimeAt` (`compiler/transformers/time-resolver.ts:67-108`) return `undefined`:
  - `@x` naming a non-time constant: `invalid_time_constant` (`validators/timeline-validator.ts:416-424`, once FR-034 makes the route time a time slot), and `timeConstantValue(expr).seconds` is undefined (`time-resolver.ts:80`).
  - `keep.end` of an open range: `event-label-open-end` (`timeline-validator.ts:451-458`), and `span[expr.edge]` is undefined for an open span (`time-resolver.ts:84-86`).
  - `intro.middle`: `invalid_event_edge` (`timeline-validator.ts:443-449`), and `isEventEdge` fails (`time-resolver.ts:86`).
  - an unresolved `@nope` or `nope.end`: the linker's `unresolved-reference`, and the reference has no `ref`.
  Reporting `route-time-unknown` as well breaks FR-026's "one mistake gives one diagnostic". **Plan:** `route-time-unknown` is skipped when the time contains a node that an existing check reports (helper `reportedElsewhere(time)`, module 2). **Amendment A-1.**
- **C-2 A fifth false knowledge sentence.** `packages/cli/src/mcp/knowledge/curriculum/operations/navigateToRoute.md:8-9`: "The call compiles, but the compiled configuration has no `routes`, so the engine has nowhere to go and `eligian check` reports `eligius-E330`". After phase 1 a configuration can have routes; the sentence describes the probe program below it, which declares none. SC-017's grep does not match it. **Plan:** rewritten to "This program declares no route named `appendix`, so `eligian check` reports `eligius-E330`" (the probe is unchanged). **Amendment A-2.**
- **C-3 `EligianMapRoute.position` cannot be required.** `IEngineConfiguration.routes` is `TRouteConfiguration[]`, the union of `IActionRouteConfiguration` (`position?: never`) and `IPositionRouteConfiguration` (`position: number`) (`configuration-api.d.mts`, the interfaces after `IRouteConfigurationBase`, read 2026-12-21), so `route.position` is `number | undefined` where `buildEligianMap(ir)` reads it (`compiler/eligian-map.ts:61`); and maps are read back from JSON, the reason `EligianMapOperation.origin` is optional (`eligian-map.ts:28-32`). **Plan:** `position?: number`, present on every entry Eligian writes (it emits position routes only). **Amendment A-3.**
- **C-4 Line drift in the spec (citations only, no amendment).** `getTimelines` is at `utils/program-helpers.ts:67` (spec: `:61`). Everything else cited in the spec's "Existing components" was found where it says.
- **C-5 The time checks run once per timeline.** The spec's sketch has a per-route `checkRouteTime`. Each check needs `resolveTimelineTimes(timeline)`; per route that is O(routes × events) and a module-level cache would have to survive Langium's relinking of the same AST. **Plan:** `checkRouteName` and `checkRouteLabelKey` run per `RouteDeclaration`; `route-time-unknown`, `route-time-out-of-range`, `route-position-shared`, `route-name-duplicate` and `route-home-not-at-start` run in one `checkProgramRoutes(program)` that resolves each timeline with routes once. Same diagnostics, same nodes and properties as the spec states.
- **C-6 `unlisted` in `SPACED_KEYWORDS`.** FR-028 names `route` and `label`; `unlisted` "gets one space before it". Adding `unlisted` to the list does exactly that (a keyword gets a space before it when the previous token is on its line, and a space after, `formatTokens`, `lsp/format-rules.ts:293-303`), as `play` / `stop` / `pause`, which also end an interaction line, already do (`format-rules.ts:48-92`).
- **C-7 A label after `..` of an open range.** `label` becomes an `Identifier`, so `at 5s.. label("#a", "k")` (an open range calling an action named `label`) reaches the same choice the parser already makes for `play`, `init` and `key` (`eligian.langium:511-513`, `:1038-1046`): `label.end` (an `EventTimeReference`, `:811-812`) or a call. SC-002's cases get this one too (Test plan).

## Spec amendments required before tasks.md (gate)

The build stage's compliance check reads the FR / SC text verbatim, so spec.md is amended before tasks.md is generated, each recorded in spec.md's "Review notes" with its C-number.

- **A-1 (FR-010, FR-026, SC-007; C-1).** FR-010: "unless the time holds a property chain, which `checkPropertyChainInTime` … already reports under FR-034 (bare or inside arithmetic)" becomes "unless an existing check already reports a node inside the time: a property chain (`property_chain_in_time_expression`, under FR-034), a constant that is not a time (`invalid_time_constant`), the `.end` of an open range (`event-label-open-end`), an edge other than `start` / `end` (`invalid_event_edge`) or an unresolved reference (`unresolved-reference`)". SC-007's "One mistake, one diagnostic" bullet gains: "`route "c" at keep.end` with `at 1s.. as keep [ … ]` → exactly one `event-label-open-end` and no `route-time-unknown`; `route "d" at @msg` with `const msg = "hi"` → exactly one `invalid_time_constant` and no `route-time-unknown`; `route "e" at intro.middle` with `at 0s for 2s as intro [ … ]` → exactly one `invalid_event_edge` and no `route-time-unknown`; `route "f" at @nope` with no constant `nope` → its linker error (`unresolved-reference`) and no `route-time-unknown`." Together with SC-003's property chain this covers every branch of `reportedElsewhere` (module 2).
- **A-2 (FR-035, SC-017; C-2).** FR-035's file list gains "`curriculum/operations/navigateToRoute.md:8` ('The call compiles, but the compiled configuration has no `routes`')", rewritten to say the example program declares no route of that name. SC-017 gains: "`grep -n 'has no \`routes\`' packages/cli/src/mcp/knowledge/curriculum/operations/navigateToRoute.md` finds nothing."
- **A-3 (FR-017; C-3).** "`{ name, timelineUri, position, location? }`" becomes "`{ name, timelineUri, position?, location? }` (`position` is optional in the type because `TRouteConfiguration` admits action routes; every entry for a route Eligian emits has it)".

## Project structure

### Documentation (this phase)

```text
specs/061-routes/phase-1-routes-in-dsl/
├── spec.md          # amended by A-1 to A-3 before tasks.md
├── plan.md          # this file
├── tasks.md         # next stage
└── compliance.md    # build stage
```

### Source code (touched or new)

```text
packages/language/src/
├── eligian.langium                                    # edit: RouteDeclaration, Timeline body, ActionName, Identifier (+ comment)
├── generated/{ast,grammar}.ts                         # regenerated (pnpm langium:generate), never hand-edited
├── compiler/transformers/time-resolver.ts             # edit: export labelSpans (extracted)
├── compiler/transformers/navigate-operations.ts       # edit: interactionLabelTimes uses labelSpans
├── compiler/transformers/time-schedule.ts             # edit: export formatSeconds
├── compiler/transformers/route-times.ts               # NEW: resolveRouteTime, routeBase, programRoutes, reportedElsewhere, messages
├── compiler/transformers/route-transformer.ts         # NEW: transformRoutes (Effect)
├── compiler/transformers/config-builder.ts            # edit: buildSourceMap(…, routes), stripRouteSourceLocation
├── compiler/types/eligius-ir.ts                       # edit: RouteIR, SourceMap.routes
├── compiler/ast-transformer.ts                        # edit: call transformRoutes, config.routes, source map
├── compiler/eligian-map.ts                            # edit: EligianMapRoute, EligianMap.routes, buildEligianMap, locateConfigPath
├── compiler/index.ts                                  # edit: export type EligianMapRoute
├── validators/codes.ts                                # edit: six codes
├── validators/route-validator.ts                      # NEW: RouteValidator
├── validators/timeline-validator.ts                   # edit: isTimeSlot (FR-034)
├── validators/operation-call/label-parameter-validator.ts  # edit: public checkTranslationKey, property on reportLabelIDError
├── validators/operation-call-validator.ts             # edit: optional shared LabelParameterValidator
├── eligian-validator.ts                               # edit: construct + register RouteValidator
├── eligian-parser-error-provider.ts                   # edit: timeline-body message (FR-006)
├── lsp/eligian-document-symbol-provider.ts            # edit: route symbols; formatSeconds
├── lsp/eligian-inlay-hint-provider.ts                 # edit: route time hint; formatSeconds
├── lsp/format-rules.ts                                # edit: SPACED_KEYWORDS
├── lsp/timeline-gantt.ts                              # edit: GanttRoute, GanttTimeline.routes
├── hover/route-hover.ts                               # NEW: buildRouteHover
├── eligian-hover-provider.ts                          # edit: route branch
├── completion/controller-completion-handler.ts        # edit: locale keys in `label key "…"`
├── compiler/__tests__/__fixtures__/routes/            # NEW: two-timelines.eligian, routes.css, locales.json
└── __tests__/, compiler/__tests__/, lsp/__tests__/    # new + edited specs (Test plan)

packages/extension/
├── syntaxes/eligian.tmLanguage.json                   # edit: route / label / unlisted
├── media/timeline-view-render.ts                      # edit: axis end, route markers, hub track
├── media/timeline-view.ts                             # edit: click on a route marker
├── src/extension/timeline-view/TimelineViewProvider.ts  # edit: .route marker CSS
└── media/__tests__/timeline-view.spec.ts              # edit: routes: [] on fixtures, new cases

packages/cli/src/
├── mcp/knowledge/curriculum/diagnostics/route-*.md    # NEW ×6 overlays
├── mcp/knowledge/curriculum/controllers/NavigationController.md   # edit (FR-035)
├── mcp/knowledge/curriculum/diagnostics/eligius-E330.md           # edit (FR-035)
├── mcp/knowledge/curriculum/map-controllers.md                    # edit (FR-035)
├── mcp/knowledge/curriculum/operations/navigateToRoute.md         # edit (FR-035, A-2)
└── __tests__/check-routes.spec.ts                     # NEW: runCheck on the fixture and on a home-route file
```

## Module design

### 1. Grammar: `eligian.langium` (FR-001-FR-006)

Today (verified): `Timeline: 'timeline' name=STRING 'in' containerSelector=STRING 'using' provider=TimelineProvider (scrollSelector=STRING)? ('from' source=STRING)? (loop?='loop')? ('duration' duration=TimeExpression)? '{' (lifecycle += TimelineLifecycle | events += TimelineEvent)* '}';` (`:612-615`); `ActionName returns string: ID | 'play' | … | 'key' | 'extensions' | … | 'shader';` (`:511-513`); `Identifier returns string: ID | 'array' | … | 'key' | … | 'shader';` (`:1038-1046`) with the comment that lists contextual and reserved keywords (`:1012-1037`); `FeatureName` includes `Identifier` (`:1055-1059`); `TimeExpression: AdditiveTime;` (`:784`), whose `AdditiveTime` / `MultiplicativeTime` continue only after an operator (`:786-790`); `Library: 'library' name=ID (imports += LibraryImport)* (actions += ActionDefinition)*;` (`:66-67`).

Changes:

```langium
Timeline:
    'timeline' name=STRING 'in' containerSelector=STRING 'using' provider=TimelineProvider
    (scrollSelector=STRING)? ('from' source=STRING)? (loop?='loop')? ('duration' duration=TimeExpression)?
    '{' (lifecycle += TimelineLifecycle | events += TimelineEvent | routes += RouteDeclaration)* '}';

/**
 * Route (spec 061): a named, addressable place on this timeline (an Eligius
 * position route; `#/<name>` with routeHistory). The first route of the
 * program is the home route. At most one menu option:
 *
 *   route "intro" at 0s
 *   route "chapter-2" at opening.end label "Chapter 2"
 *   route "chapter-3" at @ch3 label key "menu.chapter3"
 *   route "credits" at 90s unlisted
 */
RouteDeclaration:
    'route' name=STRING 'at' time=TimeExpression
    ('label' ('key' translationKey=STRING | label=STRING) | unlisted?='unlisted')?;
```

`'route' | 'label' | 'unlisted'` are appended to `ActionName` and `Identifier`; the `Identifier` comment gains "`route`, `label` and `unlisted`, which mean something only in a timeline body (`route "x" at 5s label "…"`)". `RESERVED_KEYWORDS` (`type-system-typir/types/typir-types.ts:27`, `validators/validation-constants.ts:18`) and `NAME_RULES` (`eligian-completion-provider.ts:62-67`) are unchanged (FR-003).

Generated AST (by `pnpm langium:generate`; names fixed here): `interface RouteDeclaration { $type: 'RouteDeclaration'; $container: Timeline; name: string; time: TimeExpression; label?: string; translationKey?: string; unlisted: boolean }`, `isRouteDeclaration`, `Timeline.routes: Array<RouteDeclaration>`. `Library` cannot hold a route (FR-005) because it has no timelines.

Lookahead: after a route time the next token is `label`, `unlisted`, `}` or a body item's first keyword (`at`, `sequence`, `stagger`, `on`, `route`); none continues a `TimeExpression`. `label key "…"` vs `label "…"` is decided by the second token.

### 2. Route times: `compiler/transformers/route-times.ts` (NEW; FR-007-FR-010, FR-013, FR-026, C-1)

Reused (real signatures, typegraph `ts_module_exports`):

- `resolveTimelineTimes(timeline: Timeline, options?: ResolveOptions): ResolvedTimes` (`time-resolver.ts:125`), `ResolvedTimes { events: ReadonlyMap<TimelineEvent, readonly EventSpan[]>; sequenceItems: ReadonlyMap<SequenceItem, TimeSpan>; duration: number | undefined }` (`:49-55`).
- `evaluateTimeAt(expr: TimeExpression | undefined, base: number | undefined, labels?: ReadonlyMap<LabeledEvent, EventSpan>): number | undefined` (`:67`).
- `nextBase(base: number, spans: readonly EventSpan[]): number`, `roundTime(seconds: number): number` (`time-schedule.ts:85`, `:38`).
- `isOpenEvent(event: AstNode | undefined): boolean`, `labeledEvents(timeline: Timeline): LabeledEvent[]`, `isEventEdge`, `timeConstantValue(reference: VariableReference): TimeConstantValue` (`utils/time-constants.ts:168`, `:182`, `:44`).
- `getTimelines(program: Program): Timeline[]` (`utils/program-helpers.ts:67`).

**Extraction (no behaviour change):** `interactionLabelTimes` builds the label spans from a resolved timeline (`navigate-operations.ts:199-211`). That loop moves into `time-resolver.ts`:

```ts
/** The spans of a timeline's labeled events (`at … as x`, labeled sequence items) that resolved. */
export function labelSpans(timeline: Timeline, resolved: ResolvedTimes): Map<LabeledEvent, EventSpan>;
```

and `interactionLabelTimes` becomes `timeline ? labelSpans(timeline, resolveTimelineTimes(timeline)) : new Map()` (a `ReadonlyMap<LabeledEvent, EventSpan>` is assignable to `EventLabelTimes`, `time-transformer.ts:35-38`). The existing navigate / seek specs pin the extraction.

New module API:

```ts
/** Every route of the program in program order: timelines in getTimelines order, then source order (FR-013). */
export function programRoutes(program: Program): readonly RouteDeclaration[];

/**
 * The base a relative literal in the route's time counts from (FR-009): what resolveTimelineTimes'
 * loop holds before the first event that starts after the route in the body. Walks timeline.events
 * with $cstNode.offset < route.$cstNode.offset: an open event leaves it alone, a resolved closed event
 * moves it to nextBase(base ?? 0, spans), an unresolved closed event makes it undefined
 * (the same three branches as time-resolver.ts:136-151).
 */
export function routeBase(route: RouteDeclaration, resolved: ResolvedTimes): number | undefined;

/**
 * The route's position in seconds, rounded with roundTime, or undefined when it is not known at
 * compile time (FR-007-FR-010). `resolved` defaults to resolveTimelineTimes(route.$container);
 * callers that already resolved the timeline pass theirs.
 */
export function resolveRouteTime(
  route: RouteDeclaration,
  resolved?: ResolvedTimes
): number | undefined;
// = time === undefined ? undefined
//   : evaluateTimeAt(route.time, routeBase(route, r), labelSpans(route.$container, r)) → roundTime

/**
 * Whether an existing check already reports a node inside the time (C-1, A-1): a
 * PropertyChainReference; a VariableReference whose timeConstantValue has an error or no ref;
 * an EventTimeReference with !isEventEdge(edge), no ref, or edge 'end' on an open event.
 */
export function reportedElsewhere(time: TimeExpression): boolean;

/** Shared texts: the validator and the TransformError say the same. */
export const routeTimeUnknownMessage: (name: string) => string;
// "The time of route '<name>' is not known at compile time: use times, constants and labels of this timeline"
```

Labels: `labelSpans` holds every label of the timeline that resolved, so a route may name a label declared after it (FR-008), as the timeline header's `duration` does (`time-resolver.ts:155-159`). Pure functions of the AST; no module-level state.

### 3. Compiler (FR-011-FR-016)

**`compiler/types/eligius-ir.ts`**: `export type RouteIR = IPositionRouteConfiguration & { readonly sourceLocation: SourceLocation };`; `SourceMap` (`:78-85`) gains `readonly routes: readonly SourceLocation[]; // config.routes[i] → location (spec 061)`. Required: `buildSourceMap` is its only producer (`ts_references`: `compiler/transformers/config-builder.ts:401`, called once from `ast-transformer.ts:286`); the three hand-written `SourceMap` literals in `compiler/__tests__/emitter.spec.ts`, `optimizer.spec.ts`, `type-checker.spec.ts` (one each, Grep `timelineActions: new Map`) gain `routes: []`.

**`compiler/transformers/route-transformer.ts`** (NEW):

```ts
export const transformRoutes = (
  timelines: readonly Timeline[]
): Effect.Effect<readonly RouteIR[], TransformError> =>
  Effect.gen(function* () {
    const routes: RouteIR[] = [];
    for (const timeline of timelines) {
      if (timeline.routes.length === 0) continue;
      const resolved = resolveTimelineTimes(timeline);
      for (const route of timeline.routes) {
        const position = resolveRouteTime(route, resolved);
        if (position === undefined) {
          return yield* Effect.fail({
            _tag: 'TransformError' as const,
            kind: 'InvalidExpression' as const,
            message: routeTimeUnknownMessage(route.name),
            location: getSourceLocation(route.time ?? route),
          });
        }
        routes.push({
          name: route.name,
          timelineUri: timelineUri(timeline),
          position,
          ...(route.label !== undefined ? { label: route.label } : {}),
          ...(route.translationKey !== undefined ? { translationKey: route.translationKey } : {}),
          ...(route.unlisted ? { menu: false } : {}),
          sourceLocation: getSourceLocation(route),
        });
      }
    }
    return routes;
  });
```

Reused: `timelineUri(timeline: Pick<Timeline, 'name' | 'provider' | 'source'>): string` (`navigate-operations.ts:130-132`), `getSourceLocation(node: any): SourceLocation` (`compiler/transformers/source-location.ts:43`).

**`config-builder.ts`**: `buildSourceMap(rootLocation, initActions, actions, eventActions, timelines, routes: readonly RouteIR[] = [])` (`:401-472`) adds `routes: routes.map(route => route.sourceLocation)` to the returned object; `export function stripRouteSourceLocation({ sourceLocation, ...route }: RouteIR): IPositionRouteConfiguration` beside `stripSourceLocation` (`:478`).

**`ast-transformer.ts`** (`transformAST`, `:95`): after the timeline loop (`:255-263`), `const routeIRs = yield* transformRoutes(timelineNodes);`; `buildSourceMap(…, timelines, routeIRs)` (`:286-292`); in the config literal (`:312-326`) a last line `...(routeIRs.length > 0 ? { routes: routeIRs.map(stripRouteSourceLocation) } : {})`, so without routes the key is absent (FR-011; `locales: assets?.locales` at `:320` shows the undefined-valued alternative this avoids).

**Optimizer / emitter**: unchanged; both spread `...ir.config` (`compiler/optimizer.ts:91-96`, `compiler/emitter.ts:30-33`). A test pins it (FR-015).

### 4. Eligian map and locator: `compiler/eligian-map.ts` (FR-017-FR-019)

```ts
export interface EligianMapRoute {
  readonly name: string;
  readonly timelineUri: string;
  /** Optional in the type (action routes have none, A-3); set for every route Eligian emits */
  readonly position?: number;
  readonly location?: SourceLocation;
}
export interface EligianMap {
  … // as today (:50-57)
  /** Spec 061: one entry per config.routes[i], same order */
  readonly routes?: readonly EligianMapRoute[];
}
```

`buildEligianMap` (`:61-120`) ends with `return { version: 1, actions, ...(routes.length > 0 ? { routes } : {}) }`, where `routes = (config.routes ?? []).map((route, i) => ({ name: route.name, timelineUri: route.timelineUri, ...(route.position !== undefined ? { position: route.position } : {}), location: sourceMap.routes[i] }))`. Programs without routes get the same map as before.

`locateConfigPath(map, config, jsonPath)` (`:323-358`): first line `const route = /^routes\[(\d+)\]/.exec(jsonPath); if (route) return map.routes?.[Number(route[1])]?.location;`. `routes` alone and an index without an entry fall through to `undefined` (the action loop finds no action id). Eligius' route errors name `routes[<i>]` or `routes[<i>].<field>` (`lint.mjs:1066-1070`, `:1101-1116`), and the lint takes the path from the message (`lint.mjs:5191-5211`, `path: extractPath(message)` at `:5209`), so `lintCompiledConfig` (`compiler/eligius-lint.ts:49-69`) locates an `E001` on a route with no change (FR-019). `compiler/index.ts:28-41` exports `type EligianMapRoute`.

The CLI's `--eligian-map` writes `buildEligianMap`'s result (path from `eligianMapPath`, `packages/cli/src/cli-options.ts:51-53`), so the JSON carries `routes` with no CLI change.

### 5. Codes: `validators/codes.ts` (FR-020-FR-025, FR-037)

After the spec 060 phase 4 block (`:164-167`):

```ts
  // Validator codes added in spec 061 phase 1
  'route-name-invalid': 'validator',
  'route-name-duplicate': 'validator',
  'route-time-unknown': 'validator',
  'route-time-out-of-range': 'validator',
  'route-position-shared': 'validator',
  'route-home-not-at-start': 'validator',
```

and the same six in `NEW_CODES` of `__tests__/diagnostic-code-registry.spec.ts:41` (validator section). `unknown_label_id` / `no_labels_import` are reused (`codes.ts:114`, `:88`).

### 6. `validators/route-validator.ts` (NEW; FR-020-FR-026, FR-037, C-5)

```ts
export class RouteValidator extends BaseValidator {
  constructor(services: EligianServices, private readonly labels: LabelParameterValidator);
  checkRouteName(route: RouteDeclaration, accept: ValidationAcceptor): void;      // FR-020
  checkRouteLabelKey(route: RouteDeclaration, accept: ValidationAcceptor): void;  // FR-024
  checkProgramRoutes(program: Program, accept: ValidationAcceptor): void;         // FR-010, -021, -022, -023, -026, -037
}
```

- `checkRouteName`: skip when `route.name === undefined` (partial AST, the `checkNavigateTarget` pattern, `validators/navigate-validator.ts:44-45`); `ROUTE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/` (Eligius' own, `lint.mjs:1049`, `ef.mjs:8530`); error on `property: 'name'`, `code: diagnosticCode('route-name-invalid')`, message `Route name '<n>' is not valid: a route name starts with a letter or digit and contains only letters, digits, '.', '_', '~' and '-', so it can stand in a URL hash (#/<name>) unencoded`.
- `checkRouteLabelKey`: when `route.translationKey !== undefined`, `this.labels.checkTranslationKey(route, 'translationKey', route.translationKey, accept)` (below).
- `checkProgramRoutes`: `routes = programRoutes(program)`, return when empty. Duplicates through `BaseValidator.reportDuplicatesByName(items, messageFor, code, accept)` (`validators/base-validator.ts:52-73`) over the routes with a name, `messageFor` naming the first route's timeline from a first-by-name map built beforehand: `Route name '<n>' is already used by a route on timeline "<t>": route names must be unique in a program`. Then per timeline with routes: `resolved = resolveTimelineTimes(timeline)` once, and per route:
  - `position = resolveRouteTime(route, resolved)`; undefined → `route-time-unknown` on `property: 'time'` unless `reportedElsewhere(route.time)` (C-1); then skip the route (FR-026).
  - range (FR-022): `position < 0`, or `mapProviderToTimelineType(timeline.provider) !== 'mediaplayer'` (`compiler/transformers/config-builder.ts:566-579`) and `resolved.duration !== undefined && position > resolved.duration` → `route-time-out-of-range` on `time`: `Route '<n>' at <p>s lies outside timeline "<t>" (0s..<d>s)` / `… before the start (0s)`. `resolved.duration` is the explicit duration when there is one, else the inferred one only when every event resolved (`time-resolver.ts:154-162`), which is FR-022 / FR-026's rule.
  - shared (FR-023): a `Map<string /* timelineUri */, Map<number, RouteDeclaration>>` across the program, keyed by `timelineUri(timeline)`; a hit → `route-position-shared` on the later route's `time`: `Route '<n>' lies at <p>s on timeline "<t>", like route '<m>'[ on timeline "<t0>"]: two routes on one timeline cannot share a position` (the bracket when the timeline nodes differ, naming both timelines, Q4).
  - home (FR-037): the program's first route, when its position is defined and (`route.$container !== getTimelines(program)[0]` or `position !== 0`) → `accept('warning', …, { node: first, property: 'time', code: diagnosticCode('route-home-not-at-start') })`: `Route '<n>' is the home route (the first route of the program): with routeHistory an empty or unknown #/ hash opens it. Declare a route at 0s on the first timeline ("<t>") first, so the home route is where the presentation starts`.

**Locale key, shared state** (FR-024): `LabelParameterValidator` keeps the lazy registration state `initializedLabelDocuments` (`validators/operation-call/label-parameter-validator.ts:39`) and `ensureLabelsImportsRegistered` (`:219-270`, private). Copying it would duplicate both code and state, so the instance is shared:

```ts
// label-parameter-validator.ts: one public method
checkTranslationKey(node: AstNode, property: string, labelId: string, accept: ValidationAcceptor): void;
// = program, documentUri (as checkLabelIDParameter, :285-296); ensureLabelsImportsRegistered;
//   validateLabelID(documentUri, labelId, registry); reportLabelIDError(node, error, labelId,
//   registry.getLabelsFileUri(documentUri), extractLanguageCodes(program), accept, property)
```

`reportLabelIDError` (`:182-207`) gains an optional last parameter `property?: string` passed to `accept` (existing callers unchanged), so the diagnostic sits on the key string and carries `MissingLabelIDData` (`types/code-actions.ts:79-88`), which `createLabelEntryAction` (`eligian-code-action-provider.ts:332-362`) turns into *Create label entry '<id>'*. Reused: `validateLabelID(documentUri: string, labelId: string, registry: LabelRegistryService)` (`type-system-typir/validation/label-id-validation.ts:47`), `extractLanguageCodes` (`labels/types.ts:170`, `['en-US']` without a languages block).

`OperationCallValidator`'s constructor (`validators/operation-call-validator.ts:37-48`) becomes `constructor(services, labels = new LabelParameterValidator(services))`; it is constructed only in `eligian-validator.ts:82` (Grep `new OperationCallValidator`).

**Wiring** (`eligian-validator.ts`): `EligianValidator` gains `readonly route: RouteValidator`; the constructor builds `const labels = new LabelParameterValidator(services)` and passes it to `OperationCallValidator` and `RouteValidator`. `registerValidationChecks` (`:102`) gets, after the navigate group (`:273-285`):

```ts
  // Spec 061: routes (names, locale keys; times, duplicates, positions and the home route per program)
  const routeChecks: ValidationChecks<EligianAstType> = {
    RouteDeclaration: [v.route.checkRouteName, v.route.checkRouteLabelKey],
    Program: v.route.checkProgramRoutes,
  };
  registry.register(routeChecks, v.route);
```

(`Program` already has checks in three groups: program, dataflow, extensions, registered at `:123`, `:263`, `:271`.)

### 7. Time slot: `validators/timeline-validator.ts` (FR-034)

`isTimeSlot` (`:540-554`) gains `if (isRouteDeclaration(container)) return property === 'time';`. `checkTimeConstantReference` (`:416-434`) then takes the time-slot branch (`invalid_time_constant` for a non-time constant), and `checkPropertyChainInTime` (`:388-394`) fires for a bare chain. `checkEventTimeReference` (`:442-490`) needs no change: a route is in no event, so `referencing` is undefined and the order check is skipped (`:478-482`), while the open-range `.end` and edge checks before it still apply.

### 8. Parser message: `eligian-parser-error-provider.ts` (FR-006)

`buildMismatchTokenMessage` (`:76-99`) returns, for `rule === 'Timeline' && expected.name === '}'`, `Expected an event (at, sequence, stagger), a route, on enter / on leave, or '}' here, but found <token>.` (`:86-88`). `route 5s` reaches the generic path with expected `STRING` (`TERMINAL_WORDS`, `:45-50`): one line naming "a string". `route` in `Identifier` lands in `nameKeywords` through `NAME_RULES` (`:59-67`), so it is never "a keyword used as a name".

### 9. Outline: `lsp/eligian-document-symbol-provider.ts` (FR-027)

`timeline(timeline)` (`:99-112`) builds `children` as the lifecycle symbols followed by the events and routes merged by `$cstNode.offset`. A route symbol: `symbol(route, \`route "${route.name}"\`, SymbolKind.Key, { detail: position !== undefined ? formatSeconds(position) : text(route.time), selection: property(route, 'name') })` with `resolveRouteTime(route, times)` (`times` is already resolved at `:100`). Skipped when `name` or `time` is undefined.

**`formatSeconds`** (FR-030's shared helper): `export const formatSeconds = (seconds: number): string => \`${roundTime(seconds)}s\`;` in `compiler/transformers/time-schedule.ts` next to `roundTime` (`:38`); it is the `seconds` lambda of `eligian-document-symbol-provider.ts:66` and `eligian-inlay-hint-provider.ts:54` (`Math.round(n * 1e6) / 1e6` = `roundTime`), which both now import it. The view's `seconds` (`packages/extension/media/timeline-view-render.ts:17`, 3 decimals) is a webview display format and stays.

### 10. Formatter: `lsp/format-rules.ts` (FR-028, C-6)

`'label'`, `'route'`, `'unlisted'` inserted into `SPACED_KEYWORDS` (`:48-92`) in alphabetical order. `keywordsOf` skips keywords inside datatype rules (`:165`, `inDatatypeRule`), so `const label = 1` and a call `label(…)` are not touched. `formatBlocks` (`:257-289`) prepends a newline to each direct child of a timeline, but `formatTokens` (`:296-306`) runs later and gives the child's leading spaced keyword one space when the previous token is on the same line, which wins: today `at 1s..2s a() at 2s..3s b()` stays on one line. Ruling 2026-12-21 (T005): in the `SPACED_KEYWORDS` loop of `formatTokens`, skip the one-space prepend when the keyword starts a direct child of a timeline (`isTimeline(node.$container) && node.$cstNode?.offset === cst.offset`; `isTimeline` is already imported), so every route, event, sequence and stagger starts its own line.

### 11. Completion (FR-029, FR-036)

- Keyword: Langium's default completion offers the `'route'` keyword of `RouteDeclaration` where a body item can start; `filterKeyword` (`eligian-completion-provider.ts:106-111`) drops keywords whose rule is in `NAME_RULES`, so the `'route'` of `Identifier` / `ActionName` is never offered in a name position, and a library or program level has no `RouteDeclaration` alternative. No code change; tests pin it.
- Locale keys: `resolveStringLiteralCompletion` (`completion/controller-completion-handler.ts:29-80`) gains a branch before its `null`: `if (isAtRouteTranslationKey(document, offset)) return { items: getLabelIDCompletions(documentUri, services.labels.LabelRegistry), isIncomplete: false };` reusing `getLabelIDCompletions(documentUri, labelRegistry)` (`completion/controllers.ts:71`). `isAtRouteTranslationKey`: the leaf at `offset` (`CstUtils.findLeafNodeAtOffset`) belongs to a `RouteDeclaration` and lies inside `GrammarUtils.findNodeForProperty(route.$cstNode, 'translationKey')`; for an unterminated string at the end of a line, the line's text before the cursor matches `/\broute\s+"[^"]*"\s+at\s.*\blabel\s+key\s+"[^"]*$/`. The registry is the one validation fills (as for `addController` label ids today, `:66-73`); with no `locales` import it is empty and `getLabelIDCompletions` returns `[]`.

### 12. Hover: `hover/route-hover.ts` (NEW) + `eligian-hover-provider.ts` (FR-030)

```ts
export function buildRouteHover(route: RouteDeclaration, program: Program): Hover;
```

Lines: `### Route "<name>"`, `- **Position:** <formatSeconds(p)>` or `not known at compile time`, `- **Timeline:** "<t>"`, `- **URL:** \`#/<name>\``, `- **Menu:** <label> | key \`<key>\` | not in the menu | <name>`, and `- **Home route** (the first route of the program)` for `programRoutes(program)[0]`; built with `createMarkdownHover(markdown: string): Hover` (`utils/hover-utils.ts:48`, used by `hover/timeline-hover.ts:8`). In `getHoverContent` (`eligian-hover-provider.ts:110`), next to the timeline header branch (`:157-165`): when `isRouteDeclaration(cstNode.astNode)` and the leaf is the `route` keyword (`cstNode.text === 'route'`) or the name (`cstNode === GrammarUtils.findNodeForProperty(route.$cstNode, 'name')`), and `route.name` is defined.

### 13. Inlay hint: `lsp/eligian-inlay-hint-provider.ts` (FR-031)

`computeTimeHints` (`:163-236`) gets, after the events loop, under `this.timeHints.computedTimes`: for each route whose `time.$type !== 'TimeLiteral'` and whose `resolveRouteTime(route, times)` is defined, `after(route.time, \`‹${formatSeconds(p)}›\`)`. `times` comes from the existing `WeakMap<Timeline, ResolvedTimes>` cache (`:90`).

### 14. Timeline (Gantt) data: `lsp/timeline-gantt.ts` (FR-032)

```ts
export interface GanttRoute {
  readonly name: string;
  /** Resolved position in seconds */
  readonly position: number;
  /** The `route …` declaration */
  readonly range: Range;
}
// GanttTimeline gains: /** Routes whose position resolved, in source order */ readonly routes: readonly GanttRoute[];
```

`ganttTimeline` (`:77-104`) adds `routes: timeline.routes.flatMap(route => { const position = resolveRouteTime(route, times); const range = rangeOf(route); return position !== undefined && range && route.name !== undefined ? [{ name: route.name, position, range }] : []; })`. `duration` is unchanged (FR-032). `timelineGantt` already returns every timeline with a range (`:70-74`), hubs included. Exported through `export * from './lsp/timeline-gantt.js'` (`index.ts:86`).

### 15. Timeline view: `packages/extension/media/timeline-view-render.ts`, `timeline-view.ts`, `TimelineViewProvider.ts` (FR-032)

- `timelineHtml` (`timeline-view-render.ts:60-86`): `axisEnd = Math.max(timeline.duration, ...timeline.routes.map(r => r.position))`. The bars, axis, playhead and `data-duration` use `axisEnd` instead of `timeline.duration`. The early return "header only" (`:76-78`) now applies when there are neither bars (with a duration) nor routes. Meta: `0s..<duration>` when `duration > 0`, else `no timed events` only when there are no routes (FR-032); no route count in the meta (no FR asks for one).
- `routeHtml(route, timeline, index, axisEnd)`: `<div class="route" style="left:<percent(position, axisEnd)>%" data-timeline="<t>" data-route="<i>" title="route &quot;<name>&quot; · <s>\nClick: go to source"><span>escaped name</span></div>` inside `.lanes`. With `axisEnd = 0` (a hub with `route "hub" at 0s`), `percent` returns 0 (`:34-35`): the marker sits at the left edge.
- `timeline-view.ts` `target()` (`:68-75`) also reads `data-route`, and the click handler posts `{ type: 'reveal', range: (hit.bar ?? hit.route ?? hit.timeline).range }` (`:77-82`). Double-click stays bar-only (preview at a route is phase 3, roadmap §4 phase 3 item 3).
- `playheadPercent` (`:91-98`) is unchanged; it reads `data-duration`, which now holds `axisEnd`, so the moved playhead and the drawn one agree.
- CSS (inline in `TimelineViewProvider.ts`, next to `.bar` / `.playhead`, `:197-203`): `.route { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--vscode-charts-blue, #3794ff); cursor: pointer; } .route span { position: absolute; top: -16px; left: 3px; font-size: 0.85em; white-space: nowrap; pointer-events: none; }`.

### 16. TextMate: `packages/extension/syntaxes/eligian.tmLanguage.json` (FR-033)

A new entry in `keywords.patterns` (`:95-147`), next to the playback verbs: `{ "name": "keyword.control.timeline.eligian", "match": "(?<![\\w.])(?:route|label|unlisted)(?![\\w])(?!\\s*\\()" }` (the `(?!\\s*\\()` guard as for `play|…|key` at `:109-111` and `init|renderer` at `:125-128`).

### 17. MCP knowledge (FR-025, FR-035, A-2)

- Six overlays `packages/cli/src/mcp/knowledge/curriculum/diagnostics/route-<…>.md`, frontmatter `code: <code>`, body `**Cause:** … **Fix:** …` ≤ 120 words, the shape of `diagnostics/duplicate-init-block.md`. The generated `overlays.json` picks them up at `generate:knowledge` (every CLI build); `missing-overlays.json` stays `[]`.
- Rewrites (status lines untouched, cards ≤ 120 words): `controllers/NavigationController.md:4` card → "…it renders a menu of the configuration's routes. A program declares routes in a timeline body (route \"<name>\" at <time>), but no Eligian verb navigates to one yet, so switch timelines with the navigate interactions (on click \"<sel>\" navigate \"<timeline>\")."; `:36` → "Without routes in the configuration the menu has no entries; routes come from `route \"<name>\" at <time>` lines in timeline bodies."; `diagnostics/eligius-E330.md:5` "An Eligian program declares no routes yet, so every literal route name is reported" → "The routes are the program's `route \"<name>\" at <time>` declarations; Eligian has no verb that navigates to one yet."; `map-controllers.md:90-91` → "…configuration's routes; a program declares them in timeline bodies, but no Eligian verb navigates to one yet."; `operations/navigateToRoute.md:3` card → "…Not usable from Eligian yet: routes are declared in timeline bodies (route \"<name>\" at <time>), but a name no route has is eligius-E330, and the verb that navigates to a route comes later. Switch timelines with the navigate interactions instead: …"; `:8-9` per A-2.
- The diagnostic-code ranking (`packages/cli/src/__tests__/mcp-knowledge.spec.ts:967-974`, committed ranking file) is computed from examples that use no routes; the new codes count 0 and are not selected. If the test still fails on ties, `pnpm -C packages/cli rank:diagnostic-codes` regenerates the committed file (Risks).

## Data and generation

| Artifact | Input | Generator | Output | Drift check |
|---|---|---|---|---|
| Langium AST / grammar | `packages/language/src/eligian.langium` | `pnpm langium:generate` | `packages/language/src/generated/{ast,grammar,module}.ts` | SC-016: `sha1sum packages/language/src/generated/* > <tmp>/gen.sha1 && pnpm langium:generate && sha1sum -c --quiet <tmp>/gen.sha1` |
| MCP docs (overlays, diagnostics catalogue) | `curriculum/**`, `DIAGNOSTIC_CODES` | `pnpm -C packages/cli generate:knowledge` (part of every CLI build) | `packages/cli/dist/docs` (not committed) | `mcp-knowledge.spec.ts` ("no code lacks an overlay", word limits) |
| Config baseline | the corpus | `config-baseline.ts --write` | `compiler/__tests__/__fixtures__/configs-before/**` | **not regenerated**: it must still match (FR-011); the new fixture has no baseline file, so `BASELINES` (driven by the baseline directory, `origin.spec.ts:37-46`) does not list it |

New fixture `packages/language/src/compiler/__tests__/__fixtures__/routes/`:

```eligian
// two-timelines.eligian (spec 061 phase 1: SC-004, SC-005, SC-006, SC-013)
styles "./routes.css"
locales "./locales.json"

const ch3 = 8s

timeline "Main" in "#stage" using raf {
  route "intro" at 0s
  at 0s for 5s as opening [ selectElement("#stage") addClass("on") ] [ removeClass("on") ]
  route "chapter-2" at opening.end label "Chapter 2"
  at 5s..10s [ selectElement("#stage") addClass("two") ] [ removeClass("two") ]
  route "chapter-3" at @ch3 label key "menu.chapter3"
  route "credits" at 10s unlisted
}

timeline "Clip" in "#player" using video from "./media/intro.mp4" {
  route "clip" at 2s
  at 0s..4s [ selectElement("#player") addClass("on") ] [ removeClass("on") ]
}
```

Expected `config.routes`: `[{name:'intro',timelineUri:'Main',position:0}, {name:'chapter-2',timelineUri:'Main',position:5,label:'Chapter 2'}, {name:'chapter-3',timelineUri:'Main',position:8,translationKey:'menu.chapter3'}, {name:'credits',timelineUri:'Main',position:10,menu:false}, {name:'clip',timelineUri:'./media/intro.mp4',position:2}]`. `routes.css`: `#stage, #player { position: relative; } .on, .two { opacity: 1; }`. `locales.json`: `{ "en-US": { "menu": { "chapter3": "Chapter 3", "credits": "Credits" } } }` (nested keys, as `compiler/__tests__/__fixtures__/frame-parameters/locales.json`). No media file is shipped: `eligian check` then prints the allowed `media-file-missing` warning (SC-005). The exact operations are the implementer's to adjust so the program has no error and no lint finding; the routes are fixed.

## Test plan

| FR / SC | Spec file | describe / it | Assertion strategy |
|---|---|---|---|
| FR-001-FR-005, SC-001 | `packages/language/src/__tests__/route-declaration.spec.ts` (NEW) | `describe('route declarations: parsing')`: `it('routes interleave with events, a sequence and on enter')`, `it.each(options)('menu option %s')`, `it('a library rejects a route')`, `it.each(twoOptions)('two options are a parse error: %s')` | parse with `createTestContext().parse`; `parseResult.parserErrors.length`, `timeline.routes.length`, `timeline.events.length`; field values (`label`, `translationKey`, `unlisted`) |
| FR-007-FR-010, FR-034, SC-003 | same file | `describe('route times')`: `it.each` over the seven resolved cases (`resolveRouteTime(route)` toBe 5 / 7 / 5 / label-after / 5 / 0 / 0.3); `it.each` over the five unresolved cases | resolved: value equality; unresolved: `resolveRouteTime` undefined and the diagnostic codes via `getErrors(document).map(d => d.code ?? d.data?.code)` counted per code |
| SC-002, C-7 | `packages/language/src/__tests__/keyword-identifiers.spec.ts` | `describe('route, label and unlisted as names')`: the six SC-002 cases plus `at 5s.. label("#a", "k")`; `it('RESERVED_KEYWORDS are unchanged')` | 0 errors each; `RESERVED_KEYWORDS` from both files compared with a literal list (value equality) |
| FR-006, SC-015 | `packages/language/src/__tests__/parser-error-messages.spec.ts` | the `{ foo }` row (`:48-50`) gets the new text; a new row `timeline "t" in "#s" using raf { route 5s }` | exact string for `{ foo }`; the new row `toMatch(/^Expected a string here, but found .+\.$/)` and no `\n` |
| FR-011-FR-015, SC-004 | `packages/language/src/compiler/__tests__/routes.spec.ts` (NEW) | `describe('routes in the compiled configuration')`: `it('the fixture compiles to the expected routes')`, `it('a program without routes has no routes key')`, `it('transformAST fails with a TransformError at the route')`, `it('compile rejects a route whose time is unknown')`, `it('the optimizer and emitter keep routes')` | `compile(readFileSync(fixture), { sourceUri })` → `expect(config.routes).toStrictEqual(EXPECTED)` (`compile` returns the config object, `compiler/pipeline.ts:240-243`, and `toEqual` ignores keys whose value is `undefined`; `toStrictEqual` does not, so `label: undefined` on `route "intro" at 0s` or `action: undefined` on a position route fails FR-014 / SC-004's "no extra keys"), plus `Object.keys(route)` per route (`['name', 'timelineUri', 'position']` for `intro` and `clip`); `'routes' in config` false; `Effect.runPromise(transformAST(program))` `rejects.toMatchObject({ _tag: 'TransformError', location: { line } })` on a program parsed with `parseHelper` without validation; `Effect.runPromiseExit(compile(source))` is a failure; `optimize` / `emitJSON` on an IR with routes keep `config.routes` deep-equal |
| FR-019, SC-005 | `routes.spec.ts` | `it('the fixture passes eligius/lint')` | `lintCompiledConfig(config, map)` toEqual `[]` (through `compileWithMap`) |
| SC-005, SC-019 (CLI) | `packages/cli/src/__tests__/check-routes.spec.ts` (NEW, project `cli`) | `it('eligian check on the routes fixture: exit 0, no error, no eligius- code, no home warning')`, `it('a first route at 5s prints one route-home-not-at-start warning and exits 0')` | `runCheck([fixture], { format: 'json', warningsAsErrors: false, cwd, version: 'test', lint: true })` (`check-command.ts:63`; the options of `check-lint.spec.ts:91-97`: without `lint: true`, `runCheck` skips Eligius' lint, `lint: options.lint ?? false` at `check-command.ts:78`, and a route E001 would go unseen). `JSON.parse(outcome.output)` as `{ files: [{ file, diagnostics }] }` (as `check-lint.spec.ts:100-104`): `exitCode` 0, no diagnostic with severity `error`, no diagnostic whose `code` starts with `eligius-`, none with code `route-home-not-at-start`; second case in a temp dir, same options: exactly one diagnostic with code `route-home-not-at-start`, `exitCode` 0. The compliance stage also runs the SC's `node packages/cli/bin/cli.js check …` verbatim |
| FR-016-FR-018, SC-006 | `packages/language/src/compiler/__tests__/eligian-map.spec.ts` | `describe('routes in the map')`: `it('one entry per route, in config order, at its line')`, `it('locateConfigPath finds routes[i] and routes[i].position')`, `it('routes and an index without an entry are undefined')`, `it('an action path is located as before')`, `it('an E001 on a route lands on its line')` | `buildEligianMap` via `compileWithMap`; `location.line` against the fixture's lines; `lintCompiledConfig` on a copy of the config with `routes[0].position = 999` gives one `E001` whose `location.line` is route 0's. The `--eligian-map` bin command of SC-006 runs in the compliance stage verbatim |
| FR-020-FR-026, FR-037, A-1, SC-007, SC-019 | `packages/language/src/__tests__/route-validation.spec.ts` (NEW) | one `describe` per SC-007 bullet (`valid times`, `names`, `range`, `shared positions`, `one mistake, one diagnostic` (one case per `reportedElsewhere` branch, A-1: `keep.end` → `event-label-open-end`, `@msg` → `invalid_time_constant`, `intro.middle` → `invalid_event_edge`, `@nope` → `unresolved-reference`, each with no `route-time-unknown`), `locale keys`, `home route`, `registry`) | `createTestContext()` in `beforeAll`; documents via `ctx.parseAndValidate`; counts by code with `getErrors` / `getWarnings`; message regexes for the timeline names; quick fix through `EligianCodeActionProvider.getCodeActions` titles; locale fixtures written to a temp dir (`locales.json` with `menu.x`, and a missing path) |
| FR-025, SC-007 last bullet | `diagnostic-code-registry.spec.ts` (`NEW_CODES` +6), `packages/cli/src/__tests__/mcp-knowledge.spec.ts` (unchanged) | existing tests | green with the six overlays; `missing-overlays.json` `[]` |
| FR-027, SC-008 | `packages/language/src/lsp/__tests__/document-symbols.spec.ts` | `it('routes are children of their timeline in source order')` | child names in order; detail `0s` for `route "intro"`; `selectionRange` of `route "intro"` equals the range of its `"intro"` string (`GrammarUtils.findNodeForProperty(route.$cstNode, 'name').range`); a route `at late.end` with no label `late` has `detail` `late.end` (the time's source text, FR-027) |
| FR-028, SC-009 | `packages/language/src/lsp/__tests__/formatter.spec.ts` | `it('route lines: spacing, options, one per line, idempotent')` | format → exact text; format twice equal |
| FR-029, FR-036, SC-010, SC-018 | `packages/language/src/__tests__/route-completion.spec.ts` (NEW) | `it('route is offered in a timeline body')`, `it.each(['program level', 'library', 'const name'])('route is not offered at %s')`, `it('label key offers the locale keys')`, `it('no locales import: no keys')`, `it.each(['label text', 'route name'])('no keys in the %s')` | `expectCompletion(ctx.services.Eligian)` with `<|>` markers (`assert` on labels); the locale cases validate the document first so the registry is filled |
| FR-030, SC-011 | `packages/language/src/__tests__/hover-provider.spec.ts` | `describe('route hover (spec 061 phase 1)')`: keyword, name, key, unlisted, no option, home, unresolved | `hoverContentsText(...)` (`test-helpers.ts:1031`) `toContain` the SC strings; no option: hover on `route "intro" at 0s` `toContain('- **Menu:** intro')` (FR-030's fallback to the route's name); unresolved `not.toMatch(/\d+(\.\d+)?s\b/)` on the position line |
| FR-031, SC-012 | `packages/language/src/lsp/__tests__/signature-help-and-inlay-hints.spec.ts` | in `describe('time inlay hints (audit idea #4)')` (`:194`): `it('a computed route time gets its position')`, `it('a literal route time gets none')`, `it('computedTimes off: none')` | hint labels at the route time's end |
| FR-032, SC-013 (data) | `packages/language/src/lsp/__tests__/timeline-gantt.spec.ts` | `it('routes per timeline; unresolved left out; a hub with a route')` | `timelineGantt(program)` → `routes` `[name, position]`; hub: `routes.length` 1, `bars` `[]`, `duration` 0 |
| FR-032, SC-013 (view) | `packages/extension/media/__tests__/timeline-view.spec.ts` | `test('route markers on the axis')`, `test('a route past the duration stretches the axis and the playhead')`, `test('a hub with a route draws a track')`, `test('no bars and no routes: no timed events')`, `test('a click on a route marker reveals it')` | `renderTimelines` HTML parsed with jsdom (`left:` percentages: 100% for the marker, bar end 66.67%, playhead 100%); `MAIN` / `HUB` fixtures gain `routes: []`; click posts `{ type: 'reveal', range }` |
| FR-033, SC-014 | `packages/language/src/__tests__/textmate-grammar.spec.ts` | the "every keyword in eligian.langium is scoped" `describe` (`:132`) covers the three; `it('route, label and unlisted are keywords; label( is a call')` | `scopeOf(…)` as the `init()` case (`:150-151`) |
| FR-035, SC-017, A-2 | (gate commands) | — | the SC-017 `grep` exits 1; `mcp-knowledge.spec.ts` passes |
| FR-007 extraction | existing navigate / seek label specs | unchanged | `interactionLabelTimes` behaves as before |
| FR-011 (no routes) | `compiler/__tests__/origin.spec.ts` "config baseline" (`:160-170`) | unchanged | every corpus program compiles to its committed JSON |

Coverage: the new modules (route-times, route-transformer, route-validator, route-hover) are exercised by the specs above, both branches of each check included (valid / invalid, media / animation, same / different uri, first / later route). `pnpm -C packages/language test:coverage:ci` runs on the last task group.

## Build integration

- **package.json scripts**: none added.
- **esbuild.mjs** (`packages/cli/esbuild.mjs`, `packages/extension/esbuild.mjs`): no change; no new runtime dependency (the Eligius route types are `import type`), so `package-bin.spec.ts` is unaffected.
- **Exports**: `@eligian/language` root already re-exports `lsp/timeline-gantt.js` (`index.ts:86`), so `GanttRoute` is public; `compiler/index.ts` gains `type EligianMapRoute`. No `exports` map or `files` change.
- **CHANGELOG / README / LANGUAGE_SPEC**: none in this phase (spec "Non-goals": phase 4).
- **Gates** (SC-016), per task group and in full on the last group: `pnpm langium:generate` (after the grammar group) and the generation idempotence check; `pnpm build`; `pnpm typecheck`; `pnpm typecheck:tests` (the `SourceMap` / `GanttTimeline` literals in tests); `pnpm check` (0/0); scoped `pnpm exec vitest run <files>` per group; `pnpm effect:check:language` after the compiler group, `pnpm effect:check` on the last; `pnpm run ci`; `pnpm test`; `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm run smoke:examples:determinism` (after the grammar and formatter groups and on the last); `pnpm -C packages/language test:coverage:ci`.

Suggested task groups (tasks.md orders them): **G1** grammar + generate + keywords + parser message + TextMate (FR-001-FR-006, FR-033); **G2** times + compiler + map (FR-007-FR-019, FR-034); **G3** codes + validator + overlays + knowledge (FR-020-FR-026, FR-035, FR-037); **G4** IDE (FR-027-FR-032, FR-036; extension view); **G5** full gates and coverage.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Keyword growth** (`route`, `label`, `unlisted`): a program that uses them as names; `label` is an action in `packages/cli/src/__tests__/__fixtures__/mcp-solutions/three-chapters/main.eligian:23` | All three go into `Identifier` and `ActionName` (FR-003); SC-002 + C-7 regression cases; `check:examples` after G1; the `mcp-solutions-*.spec.ts` suites run in `pnpm test` |
| **Langium singleton / concurrency**: the compiler shares one Langium workspace (`origin.spec.ts:79`, "Sequential") | The resolver, transformer and validator keep no module-level state; the only cache stays the inlay provider's `WeakMap<Timeline, ResolvedTimes>` (AST-keyed). The locale registration state stays in the one `LabelParameterValidator` instance, keyed by document URI |
| **Validator order**: Langium runs checks in any order | `checkTranslationKey` calls `ensureLabelsImportsRegistered` first, as `checkLabelIDParameter` does (`label-parameter-validator.ts:285`, `:296`) |
| **Relinking** | No result is cached across validations; `checkProgramRoutes` resolves per run |
| **stdout pollution** (`eligian mcp` loads the compiler and validators) | No `console.*` in new code; Biome's lint and review |
| **jsdom globals** | Only the extension view test (`timeline-view.spec.ts`, already jsdom) and no new jsdom use |
| **Startup time** | No new dependency; the language bundle grows by the new modules only |
| **Windows paths** | Fixture paths through `fileURLToPath`; `timelineUri` of the video timeline is the source string as written (`./media/intro.mp4`), on both platforms |
| **Coverage thresholds** | Every new module has a dedicated spec; branch cases listed in the Test plan; `test:coverage:ci` on G5 |
| **Diagnostic ranking test** (`mcp-knowledge.spec.ts:967-974`) | New codes have no occurrences in the corpus; if the selection still changes, regenerate with `pnpm -C packages/cli rank:diagnostic-codes` and review the diff |
| **Config baseline** (`origin.spec.ts:160-170`) | A diff there means a program without routes changed: a defect in module 3, not a baseline to regenerate |
| **Gantt fixtures in other tests** (`GanttTimeline` literals) | `routes` is required; `MAIN` / `HUB` in `timeline-view.spec.ts:13-36` gain `routes: []`; `pnpm typecheck:tests` catches any other |

## Review notes

- Plan review (2026-12-21), six minors, all applied, none rejected: SC-004 asserts with `toStrictEqual` and per-route keys; `check-routes.spec.ts` runs `runCheck` with `lint: true` and reads the JSON report; A-1 / SC-007 gain the `invalid_event_edge` and unresolved-reference cases; module 15 drops the unbacked `<n> route(s)` meta entry; SC-008 pins the selection range and the unresolved detail; SC-011 hovers a route without an option for the name fallback.
