# Tasks: routes and deep links, Phase 1: routes in the DSL

**Input**: [spec.md](./spec.md) (clarified 2026-12-21, Q1-Q5), [plan.md](./plan.md) (modules 1-17, amendments A-1 to A-3, corrections C-1 to C-7), roadmap `specs/061-routes/roadmap.md` §3 (D1, D3), §4 phase 1.
**Branch**: `chore/eligius-4.5.0`. The workflow never commits.

## How to read and run these tasks

- Each task is self-contained: **Files**, **Test first** (write it, run it, see it fail for the right reason), **Implement**, **Verify** (the exact command). Then `pnpm check` (Biome autofix) on the touched files must leave 0 errors / 0 warnings.
- Paths: Windows paths (`F:\projects\eligius\eligian\...`) for the file tools, `/f/projects/eligius/eligian/...` in Bash. Below, paths are repo-relative; `language/` means `packages/language/src/`.
- Run every command from the repo root, in the foreground, with a timeout of 600000 ms, output to a log file, and read its tail (`… > <scratch>/x.log 2>&1; echo EXIT=$?; tail -40 <scratch>/x.log`).
- Never edit `language/generated/**` by hand: `pnpm langium:generate` writes it. Never import from `../eligius/src`; Eligius types come from `'eligius'` (type-only imports).
- `@eligian/language` is consumed by the CLI and its tests **from `packages/language/dist`** (`packages/language/package.json` `exports`). A CLI test or `node packages/cli/bin/cli.js` after a language change needs `pnpm -C packages/language build` (which also runs `langium:generate`) or `pnpm build` first.
- Test helpers (`language/__tests__/test-helpers.ts`): `createTestContext()` (`:337`, in `beforeAll`), `ctx.parse(code)`, `ctx.parseAndValidate(code)` → `{ document, program, diagnostics, errors, warnings }` (`:183-212`), `getErrors(document)` / `getWarnings(document)` (`:496`, `:513`), `DiagnosticSeverity` (`:248`), `hoverContentsText` (`:1031`), `minimalProgram` (`:785`). A diagnostic's code is `d.code ?? (d.data as { code?: string } | undefined)?.code` (as `__tests__/canvas-controller-placement.spec.ts:36`). Read `specs/TESTING_GUIDE.md` before the first test.
- A timeline with no events and no lifecycle block gets the existing warning `timeline-empty` (`language/type-system-typir/validation/timeline-validation.ts:54-61`); routes do not change that. Validation fixtures that assert "no errors" are unaffected (it is a warning); fixtures that count warnings count by code.
- Codes go through `diagnosticCode('<code>')` (`language/validators/codes.ts:224`): `diagnostic-code-registry.spec.ts` "validators use the registry, not string literals" fails on a bare string code.
- If a task cannot be done as written (a contradiction with the spec, a grammar ambiguity reported by `langium:generate`, a decision only the user can take), STOP with status `blocked` and the exact question.

---

## Group 1 — Spec amendments, grammar, keywords, parser message, formatter, highlighting

Sequential: every task edits an existing shared file.

### T001 Apply plan amendments A-1, A-2, A-3 to spec.md

**Files**: `specs/061-routes/phase-1-routes-in-dsl/spec.md` (only).

The plan's gate (plan.md "Spec amendments required before tasks.md") requires these before the build's compliance stage reads the FR/SC text verbatim. Copy the texts from plan.md "Spec amendments required before tasks.md (gate)" exactly:

1. **A-1** (FR-010, SC-007; C-1): in FR-010 replace "unless the time holds a property chain, which `checkPropertyChainInTime` (`timeline-validator.ts:388`) already reports under FR-034 (bare or inside arithmetic)" with "unless an existing check already reports a node inside the time: a property chain (`property_chain_in_time_expression`, under FR-034), a constant that is not a time (`invalid_time_constant`), the `.end` of an open range (`event-label-open-end`), an edge other than `start` / `end` (`invalid_event_edge`) or an unresolved reference (`unresolved-reference`)". Append to SC-007's "One mistake, one diagnostic" bullet the four cases of A-1 (`keep.end` → exactly one `event-label-open-end`; `@msg` with `const msg = "hi"` → exactly one `invalid_time_constant`; `intro.middle` → exactly one `invalid_event_edge`; `@nope` → its `unresolved-reference` and no `route-time-unknown`), each "and no `route-time-unknown`".
2. **A-2** (FR-035, SC-017; C-2): add `curriculum/operations/navigateToRoute.md:8` ("The call compiles, but the compiled configuration has no `routes`") to FR-035's file list, rewritten to say the example program declares no route of that name. Add to SC-017: "`grep -n 'has no \`routes\`' packages/cli/src/mcp/knowledge/curriculum/operations/navigateToRoute.md` finds nothing."
3. **A-3** (FR-017; C-3): "`{ name, timelineUri, position, location? }`" → "`{ name, timelineUri, position?, location? }` (`position` is optional in the type because `TRouteConfiguration` admits action routes; every entry for a route Eligian emits has it)".
4. Under "## Review notes" add one bullet per amendment: "Plan amendment A-<n> (C-<n>), 2026-12-21: <one line of what changed>". Also correct the `getTimelines` citation `utils/program-helpers.ts:61` → `:67` wherever the spec cites it (C-4; verified `language/utils/program-helpers.ts:67`).

Do not change any other FR/SC.

**Verify**: `grep -n "invalid_event_edge\|position?, location?\|has no \\\`routes\\\`\|A-1\|A-2\|A-3" specs/061-routes/phase-1-routes-in-dsl/spec.md` shows each amendment and its review note.

### T002 Grammar: `RouteDeclaration` in the timeline body (FR-001, FR-002, FR-004, FR-005; SC-001)

**Files**: `language/eligian.langium`; regenerated `language/generated/{ast,grammar,module}.ts` (by the command only); NEW `language/__tests__/route-declaration.spec.ts`.

**Test first** — `language/__tests__/route-declaration.spec.ts`, `describe('route declarations: parsing')`, `createTestContext()` in `beforeAll`, parse with `ctx.parse(code)` and read `document.parseResult`:
- `it('routes interleave with events, a sequence and on enter')`: a program `timeline "Main" in "#stage" using raf { on enter [ selectElement("#stage") ]  route "intro" at 0s  at 0s for 5s as opening [ selectElement("#stage") ] []  route "chapter-2" at opening.end label "Chapter 2"  sequence { selectElement("#stage") for 2s }  route "chapter-3" at 7s label key "menu.chapter3"  route "credits" at 9s unlisted }` (one item per line). Assert `parserErrors` and `lexerErrors` are `[]`, `timeline.routes.length === 4`, `timeline.events.length === 2`, `timeline.lifecycle.length === 1`, and the route names in order `['intro', 'chapter-2', 'chapter-3', 'credits']`.
- `it.each(...)('menu option %s')` over: no option → `label`, `translationKey` undefined, `unlisted` false; `label "Chapter 2"` → `label === 'Chapter 2'`, `translationKey` undefined; `label key "menu.x"` → `translationKey === 'menu.x'`, `label` undefined; `unlisted` → `unlisted === true`.
- `it('a library rejects a route')`: `library l\nroute "x" at 0s\naction a [ selectElement("#a") ]` → `parserErrors.length >= 1`.
- `it.each(['label "a" unlisted', 'unlisted label "a"', 'label "a" label key "b"', 'label "a" key "b"'])('two options are a parse error: %s')`: `route "x" at 5s <options>` in a raf timeline body → `parserErrors.length >= 1`.

**Implement** (plan module 1): in `language/eligian.langium`
- `Timeline` (`:612-615`): body `'{' (lifecycle += TimelineLifecycle | events += TimelineEvent | routes += RouteDeclaration)* '}'`.
- New rule after `Timeline`, with the doc comment of plan module 1:
  ```langium
  RouteDeclaration:
      'route' name=STRING 'at' time=TimeExpression
      ('label' ('key' translationKey=STRING | label=STRING) | unlisted?='unlisted')?;
  ```
- Append `| 'route' | 'label' | 'unlisted'` to `ActionName` (`:511-513`) and to `Identifier` (`:1038-1046`); extend the `Identifier` comment (above `:1038`) with "`route`, `label` and `unlisted`, which mean something only in a timeline body (`route "x" at 5s label "…"`)". Do **not** touch `RESERVED_KEYWORDS` (`language/type-system-typir/types/typir-types.ts:27`, `language/validators/validation-constants.ts:18`) nor `NAME_RULES` (`language/eligian-completion-provider.ts:62`).
- Run `pnpm langium:generate`. It must report no ambiguity; if it does, STOP (blocked) with its output. Confirm `language/generated/ast.ts` has `interface RouteDeclaration` with `name: string; time: TimeExpression; label?: string; translationKey?: string; unlisted: boolean`, `isRouteDeclaration`, and `Timeline.routes: Array<RouteDeclaration>`.

**Verify**: `pnpm langium:generate && pnpm -C packages/language exec vitest run src/__tests__/route-declaration.spec.ts`; then `pnpm build && pnpm run check:examples && pnpm run fmt:examples` (roadmap §6: check the examples after each grammar change; no example uses `route` / `unlisted` as a name, `label` occurs only in comments and strings of `examples/eligian-tour/*.eligian`).

### T003 `route`, `label`, `unlisted` stay usable as names (FR-003; SC-002, C-7)

**Files**: `language/__tests__/keyword-identifiers.spec.ts` (edit).

**Test first** — add `describe('route, label and unlisted as names (spec 061)')` inside `describe('Keywords as names')`, reusing the file's `program(body)` (`:40-44`), `parseOk` (`:46-51`) and `compiled` (`:53-57`) helpers (the CSS registry has ids `a`, `root`, `:36-38`). `test.each` over, each `await compiled(source)` resolving with `result.config` defined (which also asserts 0 parse errors and 0 validation errors):
- `program('const route = 1\naction f [ selectElement("#a") setOperationData({"v": @route}) ]')`
- `program('const label = "x"\naction f [ selectElement("#a") setOperationData({"v": @label}) ]')`
- `program('const unlisted = true\naction f [ selectElement("#a") setOperationData({"v": @unlisted}) ]')`
- `program('action route [ selectElement("#a") ]')`
- `` `styles "./styles.css"\naction label(selector: string, key: string) [ selectElement(selector) log(key) ]\ntimeline "t" in "#root" using raf { at 0s..1s label("#a", "k") }` ``
- `program('action f(route) [ selectElement(route) ]')`
- C-7: `` `styles "./styles.css"\naction label(selector: string, key: string) [ selectElement(selector) log(key) ]\ntimeline "t" in "#root" using raf { at 5s.. label("#a", "k") }` ``

and `test('RESERVED_KEYWORDS are unchanged')`: import both sets (`../type-system-typir/types/typir-types.js` and `../validators/validation-constants.js`, the second under an alias) and assert `[...set].sort()` equals the literal lists: typir `['action','break','const','continue','else','endable','for','if','import','on','sequence','stagger','timeline']`; validation-constants the same plus `'false','null','true'` (sorted).

**Implement**: nothing beyond T002 should be needed. If a case fails, fix the grammar of T002 (the keyword lists), never the test.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/keyword-identifiers.spec.ts`

### T004 Timeline-body parser message names routes (FR-006; SC-015)

**Files**: `language/eligian-parser-error-provider.ts` (edit), `language/__tests__/parser-error-messages.spec.ts` (edit).

**Test first**: in the `test.each` table (`:17-60`), change the expected text of `'timeline "t" in "#s" using raf { foo }'` (`:48-50`) to exactly `Expected an event (at, sequence, stagger), a route, on enter / on leave, or '}' here, but found 'foo'.` Add a separate `test('a route without a name gets one line naming a string')`: `messages('timeline "t" in "#s" using raf { route 5s }')` → first message matches `/^Expected a string here, but found .+\.$/` and contains no `\n`.

**Implement**: `buildMismatchTokenMessage` (`language/eligian-parser-error-provider.ts:86-88`): the `rule === 'Timeline' && expected.name === '}'` branch returns `` `Expected an event (at, sequence, stagger), a route, on enter / on leave, or '}' here, but found ${this.actual(options.actual)}.` ``. The `route 5s` case goes through the generic path (expected `STRING`); if its text differs from the regex but is still one line naming "a string", STOP (blocked) rather than loosening the regex.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/parser-error-messages.spec.ts`

### T005 Formatter keywords (FR-028; SC-009, C-6)

**Files**: `language/lsp/format-rules.ts` (edit), `language/lsp/__tests__/formatter.spec.ts` (edit).

**Test first** — `test('route lines: spacing, options, one per line, idempotent (spec 061)')` using `formatSource` (imported at `:13`):
- input `timeline "t" in "#a" using raf {\n  at 0s..10s [ selectElement("#a") ] []\n  route   "x"  at  5s   label  key "k"\n}` → output contains the line `  route "x" at 5s label key "k"`;
- `route "x" at 5s   unlisted` inside a multi-line body → `  route "x" at 5s unlisted`;
- `route "a" at 1s route "b" at 2s` written on one line of a multi-line body → two lines `  route "a" at 1s` and `  route "b" at 2s`;
- `at 1s..2s selectElement("#a") at 2s..3s selectElement("#b")` on one line of a multi-line body → two indented lines (ruling 2026-12-21: every direct child of a timeline);
- `formatSource(once.text).text === once.text` for each.
The existing corpus test (`:55-67`, every `examples/**` and `language/**/__fixtures__/**` `.eligian`: whitespace only, same AST, stable) must stay green.

**Implement** (plan module 10): insert `'label'`, `'route'`, `'unlisted'` into `SPACED_KEYWORDS` (`language/lsp/format-rules.ts:48-92`) in alphabetical order. Then (ruling 2026-12-21, rewritten after the first attempt blocked): `formatBlocks` (`:257-289`) prepends a newline to each direct child of a timeline, but `formatTokens` (`:296-306`) overrides it with one space for the child's leading spaced keyword. In the `SPACED_KEYWORDS` loop of `formatTokens`, compute `const startsTimelineChild = isTimeline(node.$container) && node.$cstNode?.offset === cst.offset;` and skip the one-space prepend when it is true (`isTimeline` is already imported). This splits every direct child of a timeline (routes, events, sequences, staggers) written on one line. `keywordsOf` still skips datatype rules (`:165`).

**Verify**: `pnpm -C packages/language exec vitest run src/lsp/__tests__/formatter.spec.ts && pnpm build && pnpm run fmt:examples`

### T006 TextMate scopes (FR-033; SC-014)

**Files**: `packages/extension/syntaxes/eligian.tmLanguage.json` (edit), `language/__tests__/textmate-grammar.spec.ts` (edit).

**Test first**: the existing `describe('every keyword in eligian.langium is scoped')` (`:132-147`) now fails for `route`, `label`, `unlisted` (T002 added them). Add `test('route, label and unlisted are keywords; label( is a call')`: `scopeOf('route "x" at 5s label "y"', 'route')`, `scopeOf(…, 'label')`, `scopeOf('route "x" at 5s unlisted', 'unlisted')` each match `/^keyword\..*\.eligian$/`; `scopeOf('label("#a", "k")', 'label')` is `'entity.name.function.eligian'` (as the `init()` case, `:149-152`).

**Implement** (plan module 16): in `keywords.patterns` (`:95-147`), next to the playback verbs entry (`:109-111`), add `{ "name": "keyword.control.timeline.eligian", "match": "(?<![\\w.])(?:route|label|unlisted)(?![\\w])(?!\\s*\\()" }`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/textmate-grammar.spec.ts`

---

## Group 2 — Route times and the time slot

Sequential.

### T007 Extract `labelSpans` from `interactionLabelTimes` (FR-007, no behaviour change)

**Files**: `language/compiler/transformers/time-resolver.ts` (edit), `language/compiler/transformers/navigate-operations.ts` (edit).

**Test first**: none new; the existing navigate / seek label specs pin the behaviour. Run them first to have the green baseline: `pnpm -C packages/language exec vitest run -t "navigate|seek|interaction"`.

**Implement** (plan module 2, "Extraction"): add to `time-resolver.ts`
```ts
/** The spans of a timeline's labeled events (`at … as x`, labeled sequence items) that resolved. */
export function labelSpans(timeline: Timeline, resolved: ResolvedTimes): Map<LabeledEvent, EventSpan>
```
with the loop of `interactionLabelTimes` (`navigate-operations.ts:199-211`: `labeledEvents(timeline)`; a sequence item's span from `resolved.sequenceItems`, else `resolved.events.get(label)?.[0]`; unresolved labels left out). `interactionLabelTimes` becomes `const timeline = labelTimeline(statement); return timeline ? labelSpans(timeline, resolveTimelineTimes(timeline)) : new Map();`. Watch for an import cycle (`time-resolver.ts` must not import `navigate-operations.ts`).

**Verify**: `pnpm -C packages/language exec vitest run -t "navigate|seek|interaction" && pnpm typecheck`

### T008 `formatSeconds` shared (FR-030's helper)

**Files**: `language/compiler/transformers/time-schedule.ts`, `language/lsp/eligian-document-symbol-provider.ts`, `language/lsp/eligian-inlay-hint-provider.ts` (edits).

**Test first**: none new; `pnpm -C packages/language exec vitest run src/lsp/__tests__/document-symbols.spec.ts src/lsp/__tests__/signature-help-and-inlay-hints.spec.ts` green before and after.

**Implement** (plan module 9): `export const formatSeconds = (seconds: number): string => \`${roundTime(seconds)}s\`;` next to `roundTime` (`time-schedule.ts:38`). Replace the module-private `seconds` lambdas (`eligian-document-symbol-provider.ts:66`, `eligian-inlay-hint-provider.ts:54`, both `Math.round(n * 1e6) / 1e6`) by imports of `formatSeconds` (keep the local name `seconds` as an alias import if that keeps the diff small). The view's 3-decimal `seconds` in `packages/extension/media/timeline-view-render.ts:17` stays.

**Verify**: the two spec files above, then `pnpm typecheck`.

### T009 Route resolver `route-times.ts` (FR-007, FR-008, FR-009, FR-013; SC-003 resolved half)

**Files**: NEW `language/compiler/transformers/route-times.ts`; `language/__tests__/route-declaration.spec.ts` (edit).

**Test first** — `describe('route times')` in `route-declaration.spec.ts`; parse with `ctx.parse`, run `DocumentBuilder.build([document], { validation: false })` so references link (`ctx.services.shared.workspace.DocumentBuilder`), take the route from `program.statements` → timeline → `routes`:
- `it.each` resolved cases, `resolveRouteTime(route)` `toBe`: `at 5s` → 5; `const beat = 7s` + `at @beat` → 7; `at 0s for 5s as opening [ … ]` then `route "r" at opening.end` → 5; a label declared **after** the route (`route "r" at later.start` then `at 3s..4s as later [ … ]`) → 3; `at 0s..3s [ … ]` then `route "r" at +2s` → 5; `route "r" at +0s` before any event → 0; `at 0.1s + 0.2s` → 0.3 (exactly, rounded).
- `it.each` unresolved cases, `resolveRouteTime(route)` `toBeUndefined()`: `at $scope.x`; `at $scope.x + 1s`; `at $scope.t for 1s [ … ]` then `route "r" at +2s`; `at $scope.t for 1s as late [ … ]` then `route "r" at late.end`; `at 5s / 0`.
- `it('programRoutes is program order')`: two timelines `A` (routes `a1`, `a2`) and `B` (route `b1`) → names `['a1','a2','b1']`.
- `it('reportedElsewhere')`: true for a time containing a property chain, `@msg` (`const msg = "hi"`), `@nope` (undeclared), `keep.end` with `at 1s.. as keep [ … ]`, `intro.middle`; false for `5s`, `@beat`, `opening.end`, `5s / 0`.

**Implement** (plan module 2), pure functions, no module-level state:
- `programRoutes(program: Program): readonly RouteDeclaration[]` — `getTimelines(program)` (`language/utils/program-helpers.ts:67`) order, then `timeline.routes` source order.
- `routeBase(route, resolved): number | undefined` — walk `timeline.events` whose `$cstNode.offset < route.$cstNode.offset`, starting from 0: an open event (`isOpenEvent`, `language/utils/time-constants.ts:168`) leaves the base; a resolved closed event → `nextBase(base ?? 0, spans)` (`time-schedule.ts:85`); an unresolved closed event → `undefined` (the branches of `resolveTimelineTimes`, `time-resolver.ts:136-151`).
- `resolveRouteTime(route, resolved = resolveTimelineTimes(route.$container)): number | undefined` — `undefined` when `route.time` is undefined; else `evaluateTimeAt(route.time, routeBase(route, resolved), labelSpans(route.$container, resolved))` (`time-resolver.ts:67`), rounded with `roundTime` when defined.
- `reportedElsewhere(time: TimeExpression): boolean` — any node in `AstUtils.streamAst(time)` that is a `PropertyChainReference`; a `VariableReference` without `ref` or whose `timeConstantValue(ref).error` is set (`time-constants.ts:44`); an `EventTimeReference` without `ref`, with `!isEventEdge(edge)`, or with edge `end` on an open event.
- `export const routeTimeUnknownMessage = (name: string) => \`The time of route '${name}' is not known at compile time: use times, constants and labels of this timeline\`;`

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/route-declaration.spec.ts`

### T010 A route's time is a time slot (FR-034; FR-008)

**Files**: `language/validators/timeline-validator.ts` (edit), `language/__tests__/route-declaration.spec.ts` (edit).

**Test first** — `describe('route time slot (FR-034)')`, `ctx.parseAndValidate`, codes counted per the "How to read" rule:
- valid program (raf timeline `duration 30s`): `const beat = 7s`; `at 0s for 2s as intro [ selectElement("#a") ] []`; `route "a" at 5s`; `route "b" at @beat`; `route "c" at intro.end`; `route "d" at outro.start`; `at 20s..21s as outro [ selectElement("#a") ] []`; `route "e" at +2s` → no diagnostic with code `time_constant_misuse`, `invalid_time_constant` or `property_chain_in_time_expression`, and no error of any code (assert `errors` is `[]`; set up CSS with `setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['a'] })` and `styles "./styles.css"`).
- `const msg = "hi"` + `route "r" at @msg` → exactly one `invalid_time_constant`, no `time_constant_misuse`.
- `route "r" at $scope.x` → exactly one `property_chain_in_time_expression`; `route "r" at $scope.x + 1s` → exactly one.

**Implement** (plan module 7): `isTimeSlot` (`timeline-validator.ts:540-554`) gains `if (isRouteDeclaration(container)) return property === 'time';` (import `isRouteDeclaration` from `../generated/ast.js`). `checkEventTimeReference` needs no change (a route is in no event, `:476-482`).

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/route-declaration.spec.ts src/__tests__/validation.spec.ts`

---

## Group 3 — Compiler, source map, Eligian map, lint location

Sequential. Effect code: `pnpm effect:check:language` must report 0 errors / 0 warnings / 0 messages counted as findings.

### T011 IR types and the source map carry routes (FR-016)

**Files**: `language/compiler/types/eligius-ir.ts`, `language/compiler/transformers/config-builder.ts`, `language/compiler/__tests__/emitter.spec.ts`, `optimizer.spec.ts`, `type-checker.spec.ts` (one `SourceMap` literal each, at `:46`, `:44`, `:48`).

**Test first**: none new (types; covered by T012/T013). `pnpm typecheck:tests` must pass after the change.

**Implement** (plan module 3):
- `eligius-ir.ts`: `import type { IPositionRouteConfiguration } from 'eligius';` `export type RouteIR = IPositionRouteConfiguration & { readonly sourceLocation: SourceLocation };`; `SourceMap` (`:78-85`) gains `readonly routes: readonly SourceLocation[]; // config.routes[i] → location (spec 061)`.
- `config-builder.ts`: `buildSourceMap(rootLocation, initActions, actions, eventActions, timelines, routes: readonly RouteIR[] = [])` (`:401`) returns `routes: routes.map(route => route.sourceLocation)` too; beside `stripSourceLocation` (`:478`) add `export function stripRouteSourceLocation({ sourceLocation, ...route }: RouteIR): IPositionRouteConfiguration { return route; }`.
- The three test literals gain `routes: []`.

**Verify**: `pnpm typecheck && pnpm typecheck:tests && pnpm -C packages/language exec vitest run src/compiler/__tests__/emitter.spec.ts src/compiler/__tests__/optimizer.spec.ts src/compiler/__tests__/type-checker.spec.ts`

### T012 `transformRoutes` and `config.routes` (FR-010 compiler half, FR-011-FR-015; SC-004)

**Files**: NEW `language/compiler/transformers/route-transformer.ts`; `language/compiler/ast-transformer.ts` (edit); NEW fixture dir `language/compiler/__tests__/__fixtures__/routes/` (`two-timelines.eligian`, `routes.css`, `locales.json`); NEW `language/compiler/__tests__/routes.spec.ts`.

**Fixture** (plan "Data and generation", with the `languages` block that a `locales` import requires — `locales-without-languages` is an error without it, `language/validators/program/asset-import-validator.ts:269-278`):
```eligian
// two-timelines.eligian (spec 061 phase 1: SC-004, SC-005, SC-006, SC-013)
languages {
  * "en-US" "English"
}
locales "./locales.json"
styles "./routes.css"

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
`routes.css`: `#stage, #player { position: relative; } .on, .two { opacity: 1; }`. `locales.json`: `{ "en-US": { "menu": { "chapter3": "Chapter 3", "credits": "Credits" } } }`. The operations may be adjusted so the program has no error and no Eligius lint finding; the routes, their order and lines are fixed. It must already be formatted (`formatter.spec.ts` runs on every `__fixtures__/**/*.eligian`). No media file is shipped.

**Test first** — `routes.spec.ts`, `describe('routes in the compiled configuration')`; `FIXTURE = fileURLToPath(new URL('./__fixtures__/routes/two-timelines.eligian', import.meta.url))`:
- `it('the fixture compiles to the expected routes')`: `const config = await Effect.runPromise(compile(readFileSync(FIXTURE, 'utf8'), { sourceUri: FIXTURE }))`; `expect(config.routes).toStrictEqual([{name:'intro',timelineUri:'Main',position:0},{name:'chapter-2',timelineUri:'Main',position:5,label:'Chapter 2'},{name:'chapter-3',timelineUri:'Main',position:8,translationKey:'menu.chapter3'},{name:'credits',timelineUri:'Main',position:10,menu:false},{name:'clip',timelineUri:'./media/intro.mp4',position:2}])`, plus `Object.keys(config.routes![0])` and `[4]` equal `['name','timelineUri','position']`.
- `it('a program without routes has no routes key')`: compile a small program without routes → `'routes' in config` is `false`.
- `it('transformAST fails with a TransformError at the route')`: parse `timeline "t" in "#a" using raf {\n  at 0s..1s [ selectElement("#a") ] []\n  route "x" at 5s / 0\n}` with `parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian)` (as `compiler/__tests__/action-scoped-constants.spec.ts:20-28`, no validation); `await expect(Effect.runPromise(transformAST(program))).rejects.toMatchObject({ _tag: 'TransformError', location: { line: 3 } })`.
- `it('compile rejects a route whose time is unknown')`: `Effect.runPromiseExit(compile(<same source>))` → `Exit.isFailure(exit)` is true.
- `it('the optimizer and emitter keep routes')`: `compileWithMap(…)` of the fixture with `optimize` default and `compile(…, { sourceUri: FIXTURE, optimize: false })` give `toStrictEqual` `routes` (FR-015).

**Implement** (plan module 3):
- `route-transformer.ts`: `export const transformRoutes = (timelines: readonly Timeline[]): Effect.Effect<readonly RouteIR[], TransformError>` — `Effect.gen(function* () { … })`, per timeline with routes `resolveTimelineTimes(timeline)` once, per route `resolveRouteTime(route, resolved)`; undefined → `return yield* Effect.fail({ _tag: 'TransformError' as const, kind: 'InvalidExpression' as const, message: routeTimeUnknownMessage(route.name), location: getSourceLocation(route.time ?? route) })`; else push `{ name, timelineUri: timelineUri(timeline), position, ...(label), ...(translationKey), ...(unlisted ? { menu: false } : {}), sourceLocation: getSourceLocation(route) }` (only defined option keys; `timelineUri` from `navigate-operations.ts:130`, `getSourceLocation` from `transformers/source-location.ts:43`). No throw, no `console`.
- `ast-transformer.ts` (`transformAST`, `:95`): after the timeline loop (`:255-263`) `const routeIRs = yield* transformRoutes(timelineNodes);`; pass `routeIRs` as the last argument of `buildSourceMap` (`:286-292`); last line of the config literal (`:312-326`) `...(routeIRs.length > 0 ? { routes: routeIRs.map(stripRouteSourceLocation) } : {})`.

**Verify**: `pnpm -C packages/language exec vitest run src/compiler/__tests__/routes.spec.ts src/compiler/__tests__/origin.spec.ts src/lsp/__tests__/formatter.spec.ts && pnpm effect:check:language` (the `origin.spec.ts` config baseline proves programs without routes compile as before; a diff there is a defect here, never a baseline to regenerate).

### T013 Eligian map routes and `locateConfigPath` (FR-016-FR-019; SC-005 lint, SC-006)

**Files**: `language/compiler/eligian-map.ts`, `language/compiler/index.ts` (edits); `language/compiler/__tests__/eligian-map.spec.ts` (edit); `language/compiler/__tests__/routes.spec.ts` (edit).

**Test first**:
- `eligian-map.spec.ts`, `describe('routes in the map (spec 061)')`, the fixture through `compileWithMap(readFileSync(FIXTURE,'utf8'), { sourceUri: FIXTURE })`; route lines computed from the file (`lines.findIndex(l => l.includes('route "<name>"')) + 1`):
  - `it('one entry per route, in config order, at its line')`: `map.routes!.map(r => [r.name, r.timelineUri, r.position, r.location?.line])` equals the five routes with their lines.
  - `it('locateConfigPath finds routes[i] and routes[i].position')`: `'routes[1]'`, `'routes[1].position'`, `'routes[1].name'` → `line` of `route "chapter-2"`.
  - `it('routes and an index without an entry are undefined')`: `'routes'`, `'routes[9]'` → `undefined`.
  - `it('an action path is located as before')`: `'timelines[0].timelineActions[0]'` → the line of the raf timeline's first `at` event.
  - `it('an E001 on a route lands on its line')`: `const broken = { ...config, routes: config.routes!.map((r, i) => i === 0 ? { ...r, position: 999 } : r) }`; `lintCompiledConfig(broken, map)` (`compiler/eligius-lint.ts:49`) has exactly one finding with code containing `E001` whose `location?.line` is the line of `route "intro"` (inspect `EligiusLintFinding`'s fields with `ts_type_info` / Read before asserting).
  - `it('a program without routes has no routes in its map')`: `'routes' in map` is false.
- `routes.spec.ts`: `it('the fixture passes eligius/lint')`: `lintCompiledConfig(config, map)` from `compileWithMap` → `[]`.

**Implement** (plan module 4): `export interface EligianMapRoute { readonly name: string; readonly timelineUri: string; /** Optional in the type (action routes have none, A-3); set for every route Eligian emits */ readonly position?: number; readonly location?: SourceLocation; }`; `EligianMap` (`:50-57`) gains `/** Spec 061: one entry per config.routes[i], same order */ readonly routes?: readonly EligianMapRoute[];`; `buildEligianMap` (`:61-120`) ends `return { version: 1, actions, ...(routes.length > 0 ? { routes } : {}) }` with `routes = (config.routes ?? []).map((route, i) => ({ name, timelineUri, ...(route.position !== undefined ? { position } : {}), location: sourceMap.routes[i] }))`; `locateConfigPath` (`:323`) first lines: `const route = /^routes\[(\d+)\]/.exec(jsonPath); if (route) return map.routes?.[Number(route[1])]?.location;`. `compiler/index.ts` (`:28-41`) exports `type EligianMapRoute`. `version` stays `1`.

**Verify**: `pnpm -C packages/language exec vitest run src/compiler/__tests__/eligian-map.spec.ts src/compiler/__tests__/routes.spec.ts src/compiler/__tests__/eligius-lint.spec.ts && pnpm typecheck && pnpm effect:check:language`

---

## Group 4 — Diagnostic codes, overlays, MCP knowledge correction

Sequential (codes and overlays in one task: once the codes are in `DIAGNOSTIC_CODES`, `mcp-knowledge.spec.ts` "no code lacks an overlay" fails until the six overlay files exist).

### T014 Six codes and their overlays (FR-025; SC-007 last bullet)

**Files**: `language/validators/codes.ts`, `language/__tests__/diagnostic-code-registry.spec.ts` (edits); NEW `packages/cli/src/mcp/knowledge/curriculum/diagnostics/route-name-invalid.md`, `route-name-duplicate.md`, `route-time-unknown.md`, `route-time-out-of-range.md`, `route-position-shared.md`, `route-home-not-at-start.md`.

**Test first**: add the six codes to `NEW_CODES` (`diagnostic-code-registry.spec.ts:41`, validator section, after `'shader-file-as-html'` `:107`, under `// spec 061 phase 1`). "the registry is exactly the baseline plus the new codes" (`:299`) now fails.

**Implement**:
- `codes.ts` `SOURCES`, after the spec 060 phase 4 block (`:163-166`): `// Validator codes added in spec 061 phase 1` then `'route-name-invalid'`, `'route-name-duplicate'`, `'route-time-unknown'`, `'route-time-out-of-range'`, `'route-position-shared'`, `'route-home-not-at-start'`, all `'validator'`.
- Six overlays in the shape of `diagnostics/duplicate-init-block.md`: frontmatter `---\ncode: <code>\n---`, body `**Cause:** … **Fix:** …`, at most 120 words, saying the severity (the first five are errors, `route-home-not-at-start` a warning), Eligius' rule (name pattern `/^[A-Za-z0-9][A-Za-z0-9._~-]*$/`, unique names, `0 <= position <= duration` except on video / audio timelines, one route per position per timeline uri, the first route is the home route opened by an empty or unknown `#/` hash) and the fix. `packages/cli/src/__tests__/__fixtures__/mcp/missing-overlays.json` stays `[]`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/diagnostic-code-registry.spec.ts && pnpm -C packages/language build && pnpm -C packages/cli exec vitest run --project cli src/__tests__/mcp-knowledge.spec.ts`. If only "the ranking selection equals the script output" fails, regenerate with `pnpm -C packages/cli rank:diagnostic-codes`, review the diff (the new codes have no corpus occurrences, plan Risks), re-run.

### T015 Knowledge sentences that phase 1 makes false (FR-035 + A-2; SC-017)

**Files**: `packages/cli/src/mcp/knowledge/curriculum/controllers/NavigationController.md` (`:4`, `:36`), `curriculum/diagnostics/eligius-E330.md` (`:5`), `curriculum/map-controllers.md` (`:90-91`), `curriculum/operations/navigateToRoute.md` (`:3`, `:8-9`).

**Test first**: `grep -rnE "cannot declare routes|declares no routes|does not emit routes|emits no .routes" packages/cli/src/mcp/knowledge/curriculum` finds 5 lines today (verified 2026-12-21) and `grep -n 'has no \`routes\`' …/operations/navigateToRoute.md` finds `:8`.

**Implement**: the rewrites of plan module 17 ("Rewrites"), verbatim in meaning: routes are declared in a timeline body (`route "<name>" at <time>`), no Eligian verb navigates to one yet, switch timelines with the `navigate` interactions. `navigateToRoute.md:8-9` → "This program declares no route named `appendix`, so `eligian check` reports `eligius-E330`" (the probe program is unchanged). Leave every `status:` line as it is (`NavigationController` stays `do-not-use`), and keep cards ≤ 120 words.

**Verify**: both greps exit 1; `grep -n "^status:" packages/cli/src/mcp/knowledge/curriculum/controllers/NavigationController.md` still shows `do-not-use`; `pnpm -C packages/cli exec vitest run --project cli src/__tests__/mcp-knowledge.spec.ts`.

---

## Group 5 — Route validator

Sequential.

### T016 Share `LabelParameterValidator`; `checkTranslationKey` (FR-024 groundwork)

**Files**: `language/validators/operation-call/label-parameter-validator.ts`, `language/validators/operation-call-validator.ts` (edits).

**Test first**: none new (T017 tests it); the existing label tests stay green: `pnpm -C packages/language exec vitest run src/__tests__/controller-validation.spec.ts src/__tests__/label-id-completion.spec.ts src/__tests__/diagnostic-codes.spec.ts`.

**Implement** (plan module 6, "Locale key, shared state"):
- `reportLabelIDError` (`label-parameter-validator.ts:182-207`) gains an optional last parameter `property?: string` passed to `accept` (existing callers unchanged).
- New public `checkTranslationKey(node: AstNode, property: string, labelId: string, accept: ValidationAcceptor): void`: the program and document URI as `checkLabelIDParameter` gets them (`:285-296`), `this.ensureLabelsImportsRegistered(program, documentUri)` (`:219`), `validateLabelID(documentUri, labelId, registry)` (`type-system-typir/validation/label-id-validation.ts:47`), and on an error `reportLabelIDError(node, error, labelId, registry.getLabelsFileUri(documentUri), extractLanguageCodes(program), accept, property)` — same codes `unknown_label_id` / `no_labels_import` and `MissingLabelIDData`.
- `OperationCallValidator` constructor (`operation-call-validator.ts:37-48`): `constructor(services: EligianServices, labels: LabelParameterValidator = new LabelParameterValidator(services))`, assigning `this.labels = labels`.

**Verify**: the command above, then `pnpm typecheck`.

### T017 `RouteValidator`: names, locale keys, times, duplicates, positions, home route (FR-010, FR-020-FR-024, FR-026, FR-037, A-1; SC-003 diagnostic half, SC-007, SC-019 language half)

**Files**: NEW `language/validators/route-validator.ts`; `language/eligian-validator.ts` (edit); NEW `language/__tests__/route-validation.spec.ts`; `language/__tests__/route-declaration.spec.ts` (edit).

**Test first** — `route-validation.spec.ts`, `createTestContext()` in `beforeAll`, `setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['a'] })` in `beforeEach`, programs with `styles "./styles.css"`, every timeline with at least one event `at …[ selectElement("#a") ] []`; codes counted by `count(diagnostics, code)`. One `describe` per SC-007 bullet:
- `valid times`: the program of T010's valid case → `errors` `[]` (a `route-home-not-at-start` warning is expected: the first route is at 5s).
- `names`: `"chapter 2"`, `"-x"`, `"a/b"`, `""` → one `route-name-invalid` each (on the name); `"Chapter-2.v1_~"` → none; the same name on timelines `A` and `B` → one `route-name-duplicate` on the second, message matching `/"A"/`.
- `range`: raf `duration 30s`: `at 31s` → one `route-time-out-of-range`; `at 30s` → none; `at 0s - 1s` → one; `scroll "#a"` timeline with `duration 10s` and `at 11s` → one (write the scroll header per `eligian.langium:612-615`, `using scroll "#a" duration 10s`); a `video` timeline `from "./v.mp4"` with `at 999s` → none; raf `duration 30s` + event `at $scope.t for 2s` + `route "x" at 40s` → exactly one `route-time-out-of-range`; raf without duration + event `at $scope.t for 1s` + `route "r" at 999s` → none.
- `shared positions`: `at 5s` and `at @five` (`const five = 5s`) on one timeline → one `route-position-shared` on the second; two at `5s` on one `video` timeline → one; same times on two raf timelines → none; two `video` timelines `"V1"`, `"V2"` both `from "./media/intro.mp4"` with a route at `5s` each → one, message matching `/V1/` and `/V2/`; two `video` timelines from different sources → none.
- `one mistake, one diagnostic`: `route "a" at 1s / 0` and `route "b" at 1s / 0` → exactly one `route-time-unknown` each (two total), zero `route-position-shared` and `route-time-out-of-range`; A-1 cases, each with zero `route-time-unknown`: `at 1s.. as keep [ … ]` + `route "c" at keep.end` → exactly one `event-label-open-end`; `const msg = "hi"` + `route "d" at @msg` → exactly one `invalid_time_constant`; `at 0s for 2s as intro [ … ] []` + `route "e" at intro.middle` → exactly one `invalid_event_edge`; `route "f" at @nope` → at least one `unresolved-reference`.
- `locale keys` (the `controller-validation.spec.ts:102-140` pattern: `ctx.parse`, then `LabelRegistry.updateLabelsFile('file:///labels.json', [{ id: 'menu.x', translationCount: 1, languageCodes: ['en-US'] }])` and `registerImports(documentUri, 'file:///labels.json')`, then `DocumentBuilder.build([document], { validation: true })`; programs start `languages {\n  * "en-US" "English"\n}\nlocales "./labels.json"`): `label key "menu.x"` → no `unknown_label_id`; `label key "menu.y"` → one `unknown_label_id` with `data.labelId === 'menu.y'` and `EligianCodeActionProvider.getCodeActions` (`eligian-code-action-provider.ts:338-362`; through `ctx.services.Eligian.lsp.CodeActionProvider`, with that diagnostic in `context.diagnostics`) returns a title `Create label entry 'menu.y'`; no locales import and no languages block → one `no_labels_import`; `locales "./missing.json"` with no registration → exactly one `no_labels_import` on the key.
- `home route`: first route `at 0s` on the first timeline → no `route-home-not-at-start`; first route `at 5s` → exactly one, in `warnings`, none in `errors`; first timeline without routes, the second's first route at `0s` → one; first route at `0s` and a second timeline whose routes are all after `0s` → none; no routes → none; first route `at 1s / 0` → one `route-time-unknown`, no `route-home-not-at-start`; `compile` of a program with only the warning resolves.
- `registry`: each of the six codes `isDiagnosticCode` true.

In `route-declaration.spec.ts` `describe('route times')`, add the SC-003 diagnostic counts: `at $scope.x` → exactly one `property_chain_in_time_expression`, zero `route-time-unknown`; `at $scope.x + 1s` → the same; `at +2s` after `at $scope.t for 1s` → exactly one `route-time-unknown`; `at late.end` (span unknown) → exactly one `route-time-unknown`; `at 5s / 0` → exactly one `route-time-unknown`.

**Implement** (plan module 6, C-5):
```ts
export class RouteValidator extends BaseValidator {
  constructor(services: EligianServices, private readonly labels: LabelParameterValidator);
  checkRouteName(route: RouteDeclaration, accept: ValidationAcceptor): void;      // FR-020
  checkRouteLabelKey(route: RouteDeclaration, accept: ValidationAcceptor): void;  // FR-024
  checkProgramRoutes(program: Program, accept: ValidationAcceptor): void;         // FR-010, -021, -022, -023, -026, -037
}
```
- Skip any route whose `name` or `time` is `undefined` (partial AST, `navigate-validator.ts:44-45`).
- `checkRouteName`: `ROUTE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/`; error on `property: 'name'`, code `diagnosticCode('route-name-invalid')`, message of plan module 6.
- `checkRouteLabelKey`: `route.translationKey !== undefined` → `this.labels.checkTranslationKey(route, 'translationKey', route.translationKey, accept)`.
- `checkProgramRoutes`: `programRoutes(program)`; duplicates via `this.reportDuplicatesByName(named, messageFor, diagnosticCode('route-name-duplicate'), accept)` (`validators/base-validator.ts:52-73`) with the first route's timeline in the message; per timeline with routes `resolveTimelineTimes` once; per route `resolveRouteTime(route, resolved)`: undefined → `route-time-unknown` on `time` (message `routeTimeUnknownMessage`) unless `reportedElsewhere(route.time)`, then skip it; `position < 0`, or `mapProviderToTimelineType(timeline.provider) !== 'mediaplayer'` (`compiler/transformers/config-builder.ts:566`) and `resolved.duration !== undefined && position > resolved.duration` → `route-time-out-of-range` on `time`; a `Map<timelineUri, Map<position, RouteDeclaration>>` across the program → `route-position-shared` on the later route's `time`, naming the earlier route and, when the timeline nodes differ, both timelines; the program's first route with a defined position, not on `getTimelines(program)[0]` or at `position !== 0` → `accept('warning', …, { node, property: 'time', code: diagnosticCode('route-home-not-at-start') })` with the message of plan module 6.
- `eligian-validator.ts`: `readonly route: RouteValidator`; in the constructor `const labels = new LabelParameterValidator(services)`, passed to `new OperationCallValidator(services, labels)` (`:82`) and `new RouteValidator(services, labels)`; in `registerValidationChecks`, after the navigate group (`:273-285`): `registry.register({ RouteDeclaration: [v.route.checkRouteName, v.route.checkRouteLabelKey], Program: v.route.checkProgramRoutes }, v.route);` with the comment of plan module 6.
- No module-level state, no `console`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/route-validation.spec.ts src/__tests__/route-declaration.spec.ts src/__tests__/diagnostic-code-registry.spec.ts src/__tests__/diagnostic-codes.spec.ts src/compiler/__tests__/routes.spec.ts`

### T018 `eligian check` on routes (SC-005, SC-019 CLI half)

**Files**: NEW `packages/cli/src/__tests__/check-routes.spec.ts` (project `cli`).

**Test first** — the `check-lint.spec.ts:91-104` pattern: `runCheck(patterns, { format: 'json', warningsAsErrors: false, cwd, version: 'test', lint: true })` from `../check/check-command.js`, report `JSON.parse(outcome.output) as { files: Array<{ file: string; diagnostics: Array<Record<string, unknown>> }> }`:
- `it('eligian check on the routes fixture: exit 0, no error, no eligius- code, no home warning')`: `cwd` = the fixture dir `path.resolve(HERE, '../../../language/src/compiler/__tests__/__fixtures__/routes')` (`HERE` from `fileURLToPath(import.meta.url)`), pattern `two-timelines.eligian` → `exitCode` 0; no diagnostic with `severity === 'error'`; none whose `code` starts with `eligius-`; none with code `route-home-not-at-start` (a `media-file-missing` warning is allowed).
- `it('a first route at 5s prints one route-home-not-at-start warning and exits 0')`: in a `fs.mkdtempSync` dir write `home.css` (`#stage {} .on {}`) and `home.eligian`: `styles "./home.css"\n\ntimeline "t" in "#stage" using raf {\n  route "a" at 5s\n  at 0s..10s [ selectElement("#stage") addClass("on") ] [ removeClass("on") ]\n}\n` → exactly one diagnostic with code `route-home-not-at-start` (severity `warning`), `exitCode` 0. Remove the dir in `afterAll`.

**Implement**: nothing else (the CLI reads the language dist).

**Verify**: `pnpm -C packages/language build && pnpm -C packages/cli exec vitest run --project cli src/__tests__/check-routes.spec.ts src/__tests__/check-codes.spec.ts`

---

## Group 6 — IDE: outline, hover, inlay hint, completion, timeline data

Sequential.

### T019 Outline (FR-027; SC-008)

**Files**: `language/lsp/eligian-document-symbol-provider.ts`, `language/lsp/__tests__/document-symbols.spec.ts` (edits).

**Test first** — `test('routes are children of their timeline in source order (spec 061)')` with `symbolsOf` (`:36`): timeline with `route "intro" at 0s`, `at 0s for 5s as opening [ … ] []`, `route "chapter-2" at opening.end`, `route "late" at late.end` (no label `late`): child names in order `['route "intro"', <the event's name>, 'route "chapter-2"', 'route "late"']`; `route "intro"` has `detail` `0s` and `selectionRange` equal to `GrammarUtils.findNodeForProperty(route.$cstNode, 'name')!.range`; `route "chapter-2"` detail `5s`; `route "late"` detail `late.end`.

**Implement** (plan module 9): in `timeline(timeline)` (`:99-112`) the children are the lifecycle symbols, then events and routes merged by `$cstNode.offset`; a route symbol `symbol(route, \`route "${route.name}"\`, SymbolKind.Key, { detail: position !== undefined ? formatSeconds(position) : text(route.time), selection: property(route, 'name') })` with `resolveRouteTime(route, times)` (`times` resolved at `:100`); skip routes without `name` or `time`.

**Verify**: `pnpm -C packages/language exec vitest run src/lsp/__tests__/document-symbols.spec.ts`

### T020 Hover (FR-030; SC-011)

**Files**: NEW `language/hover/route-hover.ts`; `language/eligian-hover-provider.ts` (edit); `language/__tests__/hover-provider.spec.ts` (edit).

**Test first** — `describe('route hover (spec 061 phase 1)')` with a local `hoverAt(code, offset)` as `:432-440`. Program: `const ch3 = 8s` and a raf timeline `"Main"` `duration 100s` with `route "intro" at 0s`, `at 0s for 5s as opening [ selectElement("#a") ] []`, `route "chapter-2" at opening.end label "Chapter 2"`, `route "chapter-3" at @ch3 label key "menu.chapter3"`, `route "credits" at 90s unlisted`, `route "later" at $scope.x`:
- hover on the `route` keyword of chapter-2 and, separately, inside its `"chapter-2"` string: each contains `5s`, `#/chapter-2`, `Main`, `Chapter 2`;
- chapter-3 contains `menu.chapter3`; credits contains `not in the menu`; intro contains `home route` and `- **Menu:** intro`;
- later: contains `not known at compile time`, and its `**Position:**` line does not match `/\d+(\.\d+)?s\b/`.

**Implement** (plan module 12): `export function buildRouteHover(route: RouteDeclaration, program: Program): Hover` with `createMarkdownHover` (`utils/hover-utils.ts:48`): `### Route "<name>"`, `- **Position:** <formatSeconds(p)>` or `not known at compile time`, `- **Timeline:** "<t>"`, ``- **URL:** `#/<name>` ``, `- **Menu:** <label> | key \`<key>\` | not in the menu | <name>`, and `- **Home route** (the first route of the program)` for `programRoutes(program)[0]`. In `getHoverContent` (`eligian-hover-provider.ts:110`), next to the timeline header branch (`:157-165`): when `isRouteDeclaration(cstNode.astNode)`, `route.name` is defined, and the leaf is the `route` keyword (`cstNode.text === 'route'`) or the name (`cstNode === GrammarUtils.findNodeForProperty(route.$cstNode, 'name')`), return `buildRouteHover(route, program)`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/hover-provider.spec.ts`

### T021 Inlay hint (FR-031; SC-012)

**Files**: `language/lsp/eligian-inlay-hint-provider.ts`, `language/lsp/__tests__/signature-help-and-inlay-hints.spec.ts` (edits).

**Test first** — in `describe('time inlay hints (audit idea #4)')` (`:194`), with its `timeHints(code)` helper: `it('a computed route time gets its position')`: `at 0s for 5s as opening [ … ] []` + `route "r" at opening.end` → one hint whose label is `‹5s›` positioned after `opening.end`; `it('a literal route time gets none')`: `route "r" at 5s` → no `‹5s›` hint; `it('computedTimes off: none')`: with `computedTimes: false` → none (switch it off with `provider().setTimeHints({ sequenceTimes: true, staggerTimes: true, computedTimes: false, timelineDuration: true })` before `getInlayHints`, as the helper's `finally` at `:224-229` restores it, or `applySettings` as at `:269-274`).

**Implement** (plan module 13): in `computeTimeHints` (`:163-236`), after the events loop, when `this.timeHints.computedTimes`: for each route with `route.time?.$type !== 'TimeLiteral'` and a defined `resolveRouteTime(route, times)`, `after(route.time, \`‹${formatSeconds(p)}›\`)` (`times` from the `WeakMap` cache, `:90`).

**Verify**: `pnpm -C packages/language exec vitest run src/lsp/__tests__/signature-help-and-inlay-hints.spec.ts`

### T022 Completion: `route` keyword and locale keys (FR-029, FR-036; SC-010, SC-018)

**Files**: `language/completion/controller-completion-handler.ts` (edit); NEW `language/__tests__/route-completion.spec.ts`.

**Test first** — `route-completion.spec.ts`:
- keyword cases with `expectCompletion(ctx.services.Eligian)` (as `keyword-identifiers.spec.ts:377-395`, `<|>` marker, `assert` on `items.map(i => i.label)`): `it('route is offered in a timeline body')` — `timeline "t" in "#a" using raf {\n  at 0s..1s [ selectElement("#a") ] []\n  <|>\n}` contains `route`; `it.each(['program level', 'library', 'const name'])('route is not offered at %s')` — `<|>` at program start; `library l\n<|>`; `const <|>` → not containing `route`.
- locale-key cases with the `label-id-completion.spec.ts:25-40` `completeAt` pattern (`LabelRegistry.updateLabelsFile('file:///locales.json', [{ id: 'menu.chapter3', … }, { id: 'menu.credits', … }])` + `registerImports(documentUri, 'file:///locales.json')`, then `CompletionProvider.getCompletion`); program starts `languages {\n  * "en-US" "English"\n}\nlocales "./locales.json"`: `it('label key offers the locale keys')` — cursor in `route "x" at 5s label key "|"` → labels include both keys; `it('no locales import: no keys')` — no locales import and no registration → neither key; `it.each(['label text', 'route name'])('no keys in the %s')` — cursor in `label "|"` and in `route "|" at 5s` → neither key.

**Implement** (plan module 11): keyword completion needs no code (Langium's default + `filterKeyword`, `eligian-completion-provider.ts:106-111`); if a keyword case fails, STOP (blocked). In `resolveStringLiteralCompletion` (`controller-completion-handler.ts:29-80`), before `return null`: `if (isAtRouteTranslationKey(document, offset)) return { items: getLabelIDCompletions(document.uri.toString(), services.labels.LabelRegistry), isIncomplete: false };` with a module-private `isAtRouteTranslationKey`: the leaf at `offset` (`CstUtils.findLeafNodeAtOffset`) belongs to a `RouteDeclaration` and lies inside `GrammarUtils.findNodeForProperty(route.$cstNode, 'translationKey')`; for an unterminated string at the end of a line, the line's text before the cursor matches `/\broute\s+"[^"]*"\s+at\s.*\blabel\s+key\s+"[^"]*$/`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/route-completion.spec.ts src/__tests__/label-id-completion.spec.ts src/__tests__/keyword-identifiers.spec.ts`

### T023 Timeline (Gantt) data: `GanttRoute` (FR-032 data; SC-013 data)

**Files**: `language/lsp/timeline-gantt.ts`, `language/lsp/__tests__/timeline-gantt.spec.ts` (edits); `packages/extension/media/__tests__/timeline-view.spec.ts` (only: `MAIN` gains `routes: []`, `:14-35`; `HUB` and `open` spread it).

**Test first** — `test('routes per timeline; unresolved left out; a hub with a route (spec 061)')` with the file's `gantt(source)` (`:16-17`): a raf timeline with `at 0s for 5s as opening [ … ] []`, `route "a" at 0s`, `route "b" at opening.end`, `route "c" at $scope.x` → `routes.map(r => [r.name, r.position])` equals `[['a', 0], ['b', 5]]` and each `range` is defined; `timeline "Hub" in "#a" using raf {\n  route "hub" at 0s\n}` → returned, `routes.length === 1`, `bars` `[]`, `duration` 0.

**Implement** (plan module 14): `export interface GanttRoute { readonly name: string; /** Resolved position in seconds */ readonly position: number; /** The `route …` declaration */ readonly range: Range; }`; `GanttTimeline` (`:52-67`) gains `/** Routes whose position resolved, in source order */ readonly routes: readonly GanttRoute[];`; `ganttTimeline` (`:77-104`) fills it with `timeline.routes.flatMap(…)` (`resolveRouteTime(route, times)`, `rangeOf(route)`, defined name). `duration` unchanged.

**Verify**: `pnpm -C packages/language exec vitest run src/lsp/__tests__/timeline-gantt.spec.ts && pnpm typecheck && pnpm typecheck:tests`

---

## Group 7 — Timeline view in the extension

### T024 Route markers, axis end, hub track, click (FR-032 view; SC-013 view)

**Files**: `packages/extension/media/timeline-view-render.ts`, `packages/extension/media/timeline-view.ts`, `packages/extension/src/extension/timeline-view/TimelineViewProvider.ts` (CSS only), `packages/extension/media/__tests__/timeline-view.spec.ts` (edits).

**Test first** — in `describe('timeline view rendering')`:
- `test('route markers on the axis')`: `{ ...MAIN, routes: [{ name: 'a', position: 0, range: range(6) }, { name: 'b', position: 5, range: range(7) }] }` → two `.route` elements with `style.left` `0%` and `50%`, text `a` / `b`.
- `test('a route past the duration stretches the axis and the playhead')`: `{ ...MAIN, routes: [{ name: 'end', position: 15, range: range(8) }] }` rendered with playhead `{ timelineUri: 'Main <1>', position: 15 }` → the marker's `left` is `100%`; the `sequence 1/1` bar's `parseFloat(left) + parseFloat(width)` `toBeCloseTo(66.667, 2)`; `.playhead` `left` `100%`; `.lanes` `dataset.duration === '15'`.
- `test('a hub with a route draws a track')`: `{ ...HUB, routes: [{ name: 'hub', position: 0, range: range(1) }] }` → one `.route`, one `.lanes`, and the `.meta` text does not contain `no timed events`.
- `test('no bars and no routes: no timed events')`: `HUB` → `.meta` contains `no timed events` and there is no `.lanes`.
In `describe('timeline view webview script')`: `test('a click on a route marker reveals it')`: `send({ type: 'update', fileName: 'main.eligian', timelines: [{ ...MAIN, routes: [{ name: 'b', position: 5, range: range(7) }] }] })`, click the `.route` → `posted` contains `{ type: 'reveal', range: range(7) }`.

**Implement** (plan module 15): in `timelineHtml` (`timeline-view-render.ts:60-86`) `const axisEnd = Math.max(timeline.duration, ...timeline.routes.map(r => r.position))`; bars, axis, playhead and `data-duration` use `axisEnd`; the header-only early return (`:76-78`) applies only when there are no routes and (`duration <= 0` or no bars); meta shows `no timed events` only when there are also no routes; new `routeHtml(route, timelineIndex, routeIndex, axisEnd)` → `<div class="route" style="left:<percent>%" data-timeline="<t>" data-route="<i>" title="route &quot;<name>&quot; · <s>\nClick: go to source"><span><escaped name></span></div>` inside `.lanes`. `timeline-view.ts` `target()` (`:68-75`) also returns `route` from `data-route`; the click posts `{ type: 'reveal', range: (hit.bar ?? hit.route ?? hit.timeline).range }`; double-click stays bar-only. CSS (inline in `TimelineViewProvider.ts`, next to `.playhead`, `:203`): `.route { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--vscode-charts-blue, #3794ff); cursor: pointer; } .route span { position: absolute; top: -16px; left: 3px; font-size: 0.85em; white-space: nowrap; pointer-events: none; }`.

**Verify**: `pnpm -C packages/extension exec vitest run media/__tests__/timeline-view.spec.ts && pnpm typecheck && pnpm typecheck:tests`

---

## Group 8 — Integration gates (SC-016, SC-005, SC-006, SC-017, SC-019)

Sequential. Every command from the repo root, foreground, 600000 ms timeout, logged.

### T025 Generation idempotence and the full build

**Files**: none (a red here is fixed in the file of the task that caused it, then re-run).

**Verify**, each exit 0:
1. (Bash) `pnpm langium:generate && sha1sum packages/language/src/generated/* > <scratch>/gen.sha1 && pnpm langium:generate && sha1sum -c --quiet <scratch>/gen.sha1`
2. `pnpm build`
3. `pnpm typecheck` and `pnpm typecheck:tests`
4. `pnpm check` → 0 errors / 0 warnings; then `pnpm run ci`
5. `pnpm effect:check` → 0 errors / 0 warnings / 0 messages counted as findings

### T026 Tests, coverage and the examples gates

**Files**: none.

**Verify**, each exit 0:
1. `pnpm test`
2. `pnpm test:coverage:ci`; the language row meets lines 79.8 / functions 80 / branches 69.9 (`packages/language/vitest.config.ts` thresholds unchanged, never lowered); if a threshold drops, add tests for the uncovered branches of `route-times.ts`, `route-transformer.ts`, `route-validator.ts`, `route-hover.ts`.
3. `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm run smoke:examples:determinism` (~5 min).

### T027 The spec's bin and grep checks, verbatim

**Files**: none.

**Verify**:
1. SC-005: `node packages/cli/bin/cli.js check packages/language/src/compiler/__tests__/__fixtures__/routes/two-timelines.eligian` → exit 0, no error, no `eligius-` code, no `route-home-not-at-start` (a `media-file-missing` warning allowed).
2. SC-006: `node packages/cli/bin/cli.js compile packages/language/src/compiler/__tests__/__fixtures__/routes/two-timelines.eligian -o <scratch>/out.json --eligian-map` → exit 0; `node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).routes.length)" <scratch>/out.eligian-map.json` prints `5`.
3. SC-019: write `<scratch>/home/home.css` and `home.eligian` (T018's second case) and run `node packages/cli/bin/cli.js check <scratch>/home/home.eligian` → exit 0, one `route-home-not-at-start` warning.
4. SC-017 + A-2: `grep -rnE "cannot declare routes|declares no routes|does not emit routes|emits no .routes" packages/cli/src/mcp/knowledge/curriculum` exits 1; `grep -n 'has no \`routes\`' packages/cli/src/mcp/knowledge/curriculum/operations/navigateToRoute.md` exits 1; `NavigationController.md` keeps `status: do-not-use`.
5. FR-003: `git diff --stat -- packages/language/src/type-system-typir/types/typir-types.ts packages/language/src/validators/validation-constants.ts` is empty.

### T028 Documentation scope check (no README / CHANGELOG / LANGUAGE_SPEC / AGENTS.md entries in phase 1)

**Files**: none.

The roadmap puts LANGUAGE_SPEC, README, CHANGELOG, snippets, the `eligian_docs` chunk and the brief tree (`TREE_VERSION`, AGENTS.md checklist item 6) in phase 4 (roadmap §4 phase 4; spec "Non-goals"; plan "Build integration"; constitution XII). Phase 1 lists no AGENTS.md update.

**Verify**: `git status --short -- README.md CHANGELOG.md LANGUAGE_SPEC.md AGENTS.md packages/*/AGENTS.md packages/cli/src/mcp/brief/tree.ts` shows no change. If one is changed, revert that file's phase-1 edits.

---

## Defects found

<!-- Triage notes from the gates (group, failing command, root cause, owning task or "Red until Txxx"). Empty at the start of the build. -->
