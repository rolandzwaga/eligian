# Tasks: routes and deep links, Phase 2: navigating to a route

**Input**: [spec.md](./spec.md) (clarified 2026-12-21, Q1-Q5), [plan.md](./plan.md) (modules 1-12, corrections C-1 to C-14, amendments A-1 to A-7), roadmap `specs/061-routes/roadmap.md` §3 (D1-D3), §4 phase 2, §5, §6.
**Branch**: `chore/eligius-4.5.0`. The workflow never commits.

## How to read and run these tasks

- Each task is self-contained: **Files**, **Test first** (write it, run it, see it fail for the right reason), **Implement**, **Verify** (the exact command). After the implementation, `pnpm check` (Biome autofix) must leave 0 errors / 0 warnings; Effect code additionally `pnpm effect:check:language` (or `:cli`) 0 / 0.
- Paths: Windows paths (`F:\projects\eligius\eligian\...`) for the file tools, `/f/projects/eligius/eligian/...` in Bash. Below, paths are repo-relative; `language/` means `packages/language/src/`, `cli/` means `packages/cli/src/`, `curriculum/` means `packages/cli/src/mcp/knowledge/curriculum/`.
- Run every command from the repo root, in the foreground, with a timeout of 600000 ms, output to a log file, and read its tail (`… > <scratch>/x.log 2>&1; echo EXIT=$?; tail -40 <scratch>/x.log`). Read the exit code of the command itself, never after a pipe.
- Never edit `language/generated/**` by hand: `pnpm langium:generate` writes it. Never import from `../eligius/src`; Eligius comes from `'eligius'` / `'eligius/lint'`.
- `@eligian/language` is consumed by the CLI and the extension **from `packages/language/dist`**. A CLI or extension test after a language change needs `pnpm -C packages/language build` (or `pnpm build`) first. The MCP docs (`packages/cli/dist/docs`) that `mcp-knowledge.spec.ts` reads come from `pnpm -C packages/cli build` (it runs `generate:knowledge`); run it before that spec after any curriculum change.
- Test helpers (`language/__tests__/test-helpers.ts`): `createTestContext()` (`:337`, in `beforeAll`), `createTestContextWithMockFS()` (`:431`), `setupDocuments(ctx, docs)` (`:650`, writes the mock FS and builds with validation), `ctx.parse(code, { documentUri })`, `ctx.parseAndValidate(code)` → `{ document, program, diagnostics, errors, warnings }`, `getErrors(document)` / `getWarnings(document)` (`:496`, `:513`), `DiagnosticSeverity` (`:248`), `hoverContentsText` (`:1031`). A diagnostic's code is `d.code ?? (d.data as { code?: string } | undefined)?.code`. Read `specs/TESTING_GUIDE.md` before the first test. The `createTestContext` workspace is shared within a file: give every document a unique URI.
- Codes go through `diagnosticCode('<code>')` (`language/validators/codes.ts:232`): `diagnostic-code-registry.spec.ts` "validators use the registry, not string literals" fails on a bare string code.
- jsdom specs run from the package directory (`pnpm -C packages/language exec vitest run …`), never from the root (TESTING_GUIDE "Issue 5").
- If a task cannot be done as written (a contradiction with the spec, a grammar ambiguity, a decision only the user can take), STOP with status `blocked` and the exact question.

Order rationale: the grammar first (every later test parses the verb); the compiler before the checks (the checks reuse its names); `route-unknown` for programs before libraries (libraries reuse the program check); the cross-document plumbing (`checkFiles` library entries) before the automatic-list walk (its parity test runs `checkFiles` on libraries); the lint lists last among the checks (dropping `E330` / `W331` from the lint is only correct once the validators report every case). The `navigateToRoute` card probe must declare its route in the same group that introduces `route-unknown` (Group 3), or `pnpm build` (`generate:knowledge`, `compileProbe` at `packages/cli/scripts/generate-knowledge.ts:231-245`) fails.

No task in this phase is parallel-safe in the `[P]` sense (every task edits an existing shared file or a spec file a later task in the same group extends), so every group runs sequentially.

---

## Group 1 — Spec amendments, grammar, `to` as a name, formatter, highlighting

Sequential: every task edits an existing shared file.

### T001 Apply plan amendments A-1 to A-7 to spec.md

**Files**: `specs/061-routes/phase-2-navigate-to-route/spec.md` (only).

The plan's gate (plan.md "Spec amendments required before tasks.md (gate)") requires these before the build's compliance stage reads the FR/SC text verbatim. Copy the texts from plan.md, section "Spec amendments required before tasks.md (gate)", exactly:

1. **A-1** (FR-015, FR-016, SC-011; C-1): FR-015's list of updated tests gains "`packages/cli/src/__tests__/mcp-render.spec.ts:190-209` ('is the 16 curated rules') becomes 'is the 14 curated rules', without `E330` and `W331`"; SC-011 gains "`mcp-render.spec.ts` asserts `ELIGIUS_LINT_RULES` equals the 14 rules `E001 E101 E111 E120 E130 E131 E140 E141 E160 E310 W110 W150 W151 W160`".
2. **A-2** (FR-028 b, SC-003; C-2): "reached" = an action the program imports, called or not, plus the library actions those call, transitively (the set the compiler emits, `language/compiler/transformers/library-imports.ts:225-231`); SC-003's "a second program importing the library but not calling the action" becomes "a second program that imports only another action of the library, or that declares `x`, adds nothing".
3. **A-3** (FR-029, SC-013; C-5): roots "(3) the `init` blocks, start and end"; the endable start/end rule and literal `requestAction` + `startAction` / `endAction`; the broadcast match on `eventName` **and** `eventTopic`; SC-013's four new fixtures (init end block; end block of an endable action called from an event's end block; `on event "e" topic "t"` reached by `broadcastEvent([], "e", "t")`; negative: the same event action when the broadcast has no topic), all in the parity set.
4. **A-4** (FR-024, SC-011; C-6): FR-024's bullet on `packages/cli/src/mcp/origin-rules.ts:60` (the `interaction` rule names `navigate to route` as running `navigateToRoute`, no broadcast); SC-011's "`origin-rules.ts`'s `interaction` rule contains `navigateToRoute`".
5. **A-5** (FR-004, SC-001, SC-012; C-12): the ambiguity is measured by `console.log` + `console.warn` spies over every SC-001 / SC-002 parse with the `LanguageMetaData.mode === 'development'` precondition; SC-012's `/ambigu/i` grep is secondary.
6. **A-6** (FR-028 b, SC-003; C-14): the library message text and the SC-003 regex `/^Unknown route 'x' \(this library is imported by [^)]*main\.eligian, where no route has that name\)\. Did you mean: 'y'\?$/`. Make "`<files>`" precise as: "the paths of the importing programs in which the name is unknown, relative to the library's directory (`UriUtils.relative(UriUtils.dirname(libraryUri), programUri)`, forward slashes, as `language/utils/library-renderers.ts:105-111` does), sorted, joined by `, `". (The plan's "workspace-relative" has no workspace in the test contexts; its Risks row already names `UriUtils.relative`.)
7. **A-7** (FR-024; C-13): the `navigateToRoute` probe may sit in an action started by `on click "<sel>" run <action>()`; FR-024 gains "a test validates the probe and finds no `route-navigation-reruns` and no `route-unknown` (`compileProbe` fails only on errors)".
8. Citation drift (C-11, verified with `ts_module_exports` on 2026-12-21): `resolveInteractionPosition` is at `language/compiler/transformers/navigate-operations.ts:215`, `buildInteractionOperations` at `:270`, `buildNavTargetAction` at `:312`; correct the spec's citations of those three.
9. Under "## Review notes" add one bullet per amendment: "Plan amendment A-<n> (C-<n>), 2026-12-21: <one line of what changed>".

Do not change any other FR/SC.

**Verify**: `grep -nE "14 curated|called or not|start and end|eventTopic|navigateToRoute\` \(no broadcast|console.log|imported by|run <action>|Plan amendment A-[1-7]" specs/061-routes/phase-2-navigate-to-route/spec.md` shows each amendment and seven review-note bullets.

### T002 Grammar: `navigate to route "<name>"` (FR-001, FR-002, FR-003 grammar half, FR-004, FR-019 grammar half; SC-001, SC-010 grammar half)

**Files**: `language/eligian.langium`; regenerated `language/generated/{ast,grammar,module}.ts` (by the command only); NEW `language/__tests__/navigate-to-route.spec.ts`.

**Test first** — `language/__tests__/navigate-to-route.spec.ts`. At module top, before anything parses: `const logSpy = vi.spyOn(console, 'log'); const warnSpy = vi.spyOn(console, 'warn');` (restored in `afterAll`). `createTestContext()` in `beforeAll`. A helper `program(body)` wraps a body in `styles "./s.css"\ntimeline "Main" in "#stage" using raf {\n  route "x" at 0s\n  on enter [ <body> ]\n  at 0s..2s [ selectElement("#stage") ] []\n}` (or the plain `ctx.parse` text where the case needs none). `describe('navigate to route: parsing')`, no `.concurrent`:
- `it.each` over `on click "#a" navigate to route "x"`, `on key "Home" navigate to route "x"`, `on key "n" in "#panel" navigate to route "x"`: `parseResult.parserErrors` and `lexerErrors` are `[]`; the `InteractionStatement` (found with `AstUtils.streamAllContents(...).find(isInteractionStatement)`) has `verb === 'navigate'`, `routeName === 'x'`, `target === undefined`.
- `it('navigate "<timeline>" is unchanged')`: `on click "#a" navigate "Hub"` and `on click "#a" navigate "Hub" at 2s` (a second timeline `Hub` in the program) → 0 parser errors, `target === 'Hub'`, `routeName === undefined`, `position` defined for the second.
- `it.each` over `on click "#a" navigate to route "x" at 5s`, `on click "#a" navigate to "x"`, `on click "#a" navigate to route ]` (inside `on enter [ … ]`, so the `]` follows `route`): `parserErrors.length >= 1` and `parserErrors.every(e => !e.message.includes('\n'))`.
- `it.each` over the `to`-as-a-name inputs: `action to() [ selectElement("#a") ]` with a timeline event calling `to()`; `const to = 1` used as `setOperationData({"v": @to})` in an action; `action f(to) [ selectElement(to) ]`: 0 parser errors each.
- `it('the InteractionStatement comment documents both histories')`: read `fileURLToPath(new URL('../eligian.langium', import.meta.url))`, take the `/** … */` block that ends directly before the line `InteractionStatement:`; `toContain('navigate to route')`, `toContain('replace')`, `toMatch(/push|Back/)`, `toMatch(/starts|play state/)`.
- Last, `it('no ambiguity is logged (FR-004, C-12)')`: precondition `expect(ctx.services.Eligian.LanguageMetaData.mode).toBe('development')`; then `expect([...logSpy.mock.calls, ...warnSpy.mock.calls].filter(args => args.some(a => /ambigu/i.test(String(a))))).toEqual([])`.

Run it: the valid forms fail (`routeName` does not exist, parse errors).

**Implement** (plan module 1), in `language/eligian.langium`:
- `InteractionStatement` (`:550-556`) becomes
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
- The comment above it (`:524-548`) gains the example line `on click "#next" navigate to route "chapter-2"        go to a declared route` and the paragraph of plan module 1: "`navigate "<timeline>"` switches timelines and always starts the target; the engine replaces the current history entry (no Back entry). `navigate to route "<name>"` goes to a declared route on any timeline, keeps the play state and pushes a history entry, so Back returns (Eligius navigateToRoute)."
- Append `| 'to'` after `'unlisted'` in `ActionName` (`:511-514`) and `Identifier` (`:1055-1065`); the comment above `Identifier` that lists the contextual keywords gains `to` (meaningful only after `navigate`). Do **not** touch `RESERVED_KEYWORDS` (`language/type-system-typir/types/typir-types.ts:27`, `language/validators/validation-constants.ts:18`).
- Run `pnpm langium:generate`. Confirm `language/generated/ast.ts` `InteractionStatement` has `routeName?: string` and `verb` unchanged. Any line matching `/ambigu/i` in its output: STOP (blocked) with the output.

**Verify**: `pnpm langium:generate && pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route.spec.ts`; then `pnpm build && pnpm run check:examples` (roadmap §6: check the examples after a grammar change; a grep on 2026-12-21 found `to` in the corpus only in comments and a string, spec "Edge cases").

### T003 `to` stays usable as a name (FR-003; SC-002)

**Files**: `language/__tests__/keyword-identifiers.spec.ts`.

**Test first**: a new `describe('to as a name (spec 061 phase 2)')` next to `describe('route, label and unlisted as names (spec 061)')` (`:300`), with the file's `program(...)` / `compiled(...)` helpers and `test.each` style (`:301-332`), one case each, every one compiling (`result.config` defined) or, for the import, 0 parser errors:
- `const to = 1` used as `@to` (`setOperationData({"v": @to})`);
- an object literal `setOperationData({ from: 0, to: 1 })`;
- `action to() [ selectElement("#a") ]` called as `to()` from a timeline event;
- a parameter named `to` (`action f(to) [ selectElement(to) ]`);
- a property chain `log($scope.to)` in an action;
- `import to from "./x.html"` (assert `parseResult.parserErrors` `[]` only; the missing file's asset diagnostic is not counted);
- an event label `at 0s..1s as to [ … ] [ … ]` with a later `at to.end..3s [ … ] [ … ]`.
The existing `test('RESERVED_KEYWORDS are unchanged')` (`:335`) stays as is and must pass.

These pass already after T002 if the grammar is right; if one fails, the fix is in `eligian.langium` (`Identifier` / `ActionName` / `FeatureName`, `:1072-1076`), never in the test.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/keyword-identifiers.spec.ts`.

### T004 Formatter: `to` is spaced (FR-025; SC-009 formatter half)

**Files**: `language/lsp/format-rules.ts`; `language/lsp/__tests__/formatter.spec.ts`.

**Test first**: in `formatter.spec.ts`, after `test('route lines: …')` (`:220`), `test('navigate to route spacing, idempotent (spec 061 phase 2)')`: the source `timeline "t" in "#a" using raf {\n  on enter [ on click "#a"   navigate   to   route   "x" ]\n  at 0s..1s [ selectElement("#a") ] []\n}` formatted with the file's `formatSource` has `errors` `[]` and a line containing `on click "#a" navigate to route "x"`; formatting the result again returns the identical text. Also assert `{ from: 0, to: 1 }` inside an action's `setOperationData(...)` is unchanged by formatting.

**Implement**: insert `'to'` into `SPACED_KEYWORDS` (`language/lsp/format-rules.ts:48-96`) between `'timeline'` (`:89`) and `'toggle'` (`:90`). Datatype-rule keywords are not spaced (`inDatatypeRule`, `:124-129`), so `{ to: 1 }` and `$scope.to` keep their text.

**Verify**: `pnpm -C packages/language exec vitest run src/lsp/__tests__/formatter.spec.ts && pnpm run fmt:examples`.

### T005 TextMate: `to` is a keyword after `navigate`, a call `to(` is not (FR-026; SC-009 TextMate half)

**Files**: `packages/language/syntaxes/eligian.tmLanguage.json`; `language/__tests__/textmate-grammar.spec.ts`. (Corrected: this is the only tracked grammar and the one the spec file reads. A FILES line that names `packages/extension/syntaxes/` is wrong: that folder is a gitignored copy made by the extension's `build:prepare`; do not edit it.)

**Test first**: in `textmate-grammar.spec.ts`, next to the `init()` case (`:149-151`), `test('to and route are keywords after navigate; to( is a call (spec 061 phase 2)')` with the file's `scopeOf(line, text)` (`:114`): in `on click "#a" navigate to route "x"`, `scopeOf(line, 'to')` and `scopeOf(line, 'route')` match `/^keyword\./`; `scopeOf('to("x")', 'to')` is `entity.name.function.eligian`. The existing "every grammar keyword must be scoped" test must pass with `to` now in the grammar.

**Implement**: in the pattern at `eligian.tmLanguage.json:111` (`(?<![\\w.])(?:play|pause|toggle|stop|seek|run|key)(?![\\w])(?!\\s*\\()`) add `to` to the alternation, keeping the `(?!\\s*\\()` guard.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/textmate-grammar.spec.ts`.

---

## Group 2 — Compiler: the route action, the call site, the generator, brief adoption, the real engine

Sequential. Effect code (`transformAST`, `transformOperationStatement`): `pnpm effect:check:language` 0 / 0.

### T006 `__route__<name>` actions and listeners (FR-005-FR-009, FR-018; SC-004, SC-010 compiler half)

**Files**: `language/compiler/transformers/navigate-operations.ts`; `language/compiler/transformers/operation-transformer.ts`; `language/compiler/ast-transformer.ts`; `language/utils/program-helpers.ts`; NEW `language/compiler/__tests__/route-navigation.spec.ts`; NEW fixture dir `language/compiler/__tests__/__fixtures__/route-navigation/` (`main.eligian`, `routes.css`, `lib.eligian`, `with-library.eligian`).

**Fixtures**:
- `routes.css`: `#stage {} #next {} #back {} #panel {}` (every id the selectors use).
- `main.eligian`: `styles "./routes.css"`; raf timeline `Main` in `#stage` with `route "intro" at 0s`, `on enter [ on click "#next" navigate to route "appendix"  on key "Home" navigate to route "intro" ]` (and an `on leave` that removes both listeners with `removeControllerFromElement`, as `curriculum/map-events-and-interactions.md:76-78` asks), an event `at 0s..4s [ selectElement("#panel") ] []`; raf timeline `Appendix` in `#stage` with `route "appendix" at 0s`, `on enter [ on click "#back" navigate to route "appendix" ]` (+ its `on leave`), an event `at 0s..2s …`. The first `navigate to route "appendix"` in source order is the one in `Main`.
- `lib.eligian`: `library lib` with `action goAppendix() [ on click "#next" navigate to route "appendix" ]`; `with-library.eligian`: `main.eligian`'s routes, `import { goAppendix } from "./lib.eligian"`, and `on enter [ goAppendix() ]` in `Main` instead of the direct click.

**Test first** — `route-navigation.spec.ts`, compiling with `compileWithMap(readFileSync(file, 'utf8'), { sourceUri: file })` (`language/compiler/pipeline.ts:265`) through `Effect.runPromise`:
- `it('one __route__ action per route name')`: `config.actions.filter(a => a.name.startsWith('__route__'))` has exactly the names `__route__appendix` and `__route__intro` (one each); each one's `startOperations.map(({ systemName, operationData }) => ({ systemName, operationData }))` `toEqual([{ systemName: 'navigateToRoute', operationData: { routeName: '<name>' } }])` and `endOperations` `toEqual([])`.
- `it('listeners reference it')`: walking every operation list (timeline actions' start/end, actions' start/end, init and event actions), the `addControllerToElement` operations directly after a `getControllerInstance` with `systemName: 'DOMEventListenerController'` include ones whose `operationData` has `eventName: 'click'` and `actions: ['__route__appendix']`; the one after `KeyboardController` has `keys: 'Home'` and `actions: ['__route__intro']`.
- `it('no request-timeline-uri')`: no operation in the whole config is a `broadcastEvent` with `operationData.eventName === 'request-timeline-uri'`.
- `it('the map: origin and first source line')`: `map.actions` entry for `__route__appendix` has `start.map(o => [o.systemName, o.origin])` `toEqual([['navigateToRoute', 'interaction']])` (`EligianMapOperation.origin`, `language/compiler/eligian-map.ts:33`) and `start[0].location.line` equals the 1-based line of the first `navigate to route "appendix"` in `main.eligian` (computed from the text).
- `it('a library action reached by the program emits its route action (FR-007)')`: `with-library.eligian` compiles with exactly one `__route__appendix` action.
- `it('navigate "<timeline>" is unchanged (FR-018)')`: an inline program (temp dir with the CSS) whose raf timeline `Chapter` declares `route "beat" at 2s` and another timeline has `on click "#next" navigate "Chapter" at 2s` compiles that interaction to an action with a `broadcastEvent` whose `eventName === 'request-timeline-uri'` and `eventArgs` `toEqual(['Chapter', 2])`, and to no `__route__` action.

**Implement** (plan modules 2, 3):
- `navigate-operations.ts`: export `routeActionName(routeName: string): string` (`__route__${routeName}`) and `buildRouteAction(routeName: string, sourceLocation: SourceLocation): EndableActionIR` exactly as plan module 2 (one start operation `{ id: crypto.randomUUID(), systemName: 'navigateToRoute', operationData: { routeName }, sourceLocation, origin: 'interaction' }`, `endOperations: []`). `labelTimeline` (`:202`) needs no code change (its `target === undefined` guard returns `undefined`); add "the route form has no labels" to its doc line; the module doc (`:1-27`) gains the route form ("`navigateToRoute` for `navigate to route`, no broadcast"). `interactionActionName` (`:181`) is unchanged (public via `language/mcp.ts:30-33`, C-9).
- `operation-transformer.ts` `InteractionStatement` case (`:402-417`): after `const listener = yield* listenerOf(interaction, program);` and the `run` branch, before `resolveInteractionPosition`: `if (interaction.routeName !== undefined) return buildInteractionOperations(listener, routeActionName(interaction.routeName), location);`.
- `ast-transformer.ts` loop (`:216-235`): after `if (interaction.verb === 'run') continue;` insert the plan module 3 block (dedupe on `routeActionName`, push `buildRouteAction(interaction.routeName, getSourceLocation(interaction))`, `continue`). Extend the comment above the loop (`:201-209`) with the route form.
- `utils/program-helpers.ts`: delete `getNavigateStatements` (`:173-176`; no caller, C-8; `grep -rn getNavigateStatements packages/*/src` finds nothing afterwards).

**Verify**: `pnpm -C packages/language exec vitest run src/compiler/__tests__/route-navigation.spec.ts src/compiler/__tests__/interactions-engine.spec.ts src/compiler/__tests__/origin.spec.ts` (the last two unchanged and green: FR-008); `pnpm effect:check:language` 0 / 0.

### T007 Brief adoption reads the route form (FR-009; SC-004 adopt half)

**Files**: `cli/mcp/brief/adopt.ts`; `cli/__tests__/mcp-brief-adopt.spec.ts`.

**Test first**: `it('a route key interaction reads as navigate to route')` in `mcp-brief-adopt.spec.ts`, using the file's `readCodeFacts` pattern (`:59-66`, `readCodeFacts(file, root, 'r1')`) on a temp program with `route "intro" at 0s` and `on enter [ on key "Home" navigate to route "intro" ]`: the `keys` row's action is `navigate to route "intro"`; the `navigation` facts have no row for it.

**Implement** (plan module 11): in `actionOf` (`adopt.ts:128-139`) and `interactionText` (`:142-151`), when `s.verb === 'navigate' && s.routeName !== undefined` render `navigate to route ${quoted(s.routeName)}`. The navigation row guard `s.target !== undefined` (`:182`) already excludes it.

**Verify**: `pnpm -C packages/language build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-brief-adopt.spec.ts`.

### T008 Real engine: clicks push, seeks and playback replace, Back returns (FR-027; SC-006)

**Files**: NEW `language/compiler/__tests__/routes-engine.spec.ts`.

**Test** (this exercises T006 on the installed engine; it should pass once written, and a failure is a T006 defect or a jsdom timing issue to fix, never a relaxed assertion): first line `// @vitest-environment jsdom`; the `interactions-engine.spec.ts` model (`:1-60`: `parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian)`, `transformAST → typeCheck → optimize → emitJSON`, `containerSelector: '#app'`, a `layoutTemplate` with `#stage`, `#to-b`, `#to-c`, `#to-a`). Program: raf `Main` with `route "a" at 0s`, `route "b" at 2s`, an event `at 0s..4s [ selectElement("#stage") ] []`, `on enter [ on click "#to-b" navigate to route "b"  on click "#to-c" navigate to route "c" ]` and the matching `on leave` removals; raf `Other` with `route "c" at 0s`, an event `at 0s..4s …`, `on enter [ on click "#to-a" navigate to route "a" ]` + `on leave`. Engine: `new EngineFactory(new EligiusResourceImporter(), window, { routeHistory: true }).createEngine(runnable)` (`node_modules/eligius/dist/locale-manager-c96817a0.d.mts:1884-1891`). One `test('navigate to route pushes history; seeks and playback replace; Back returns')`, the engine not started before step 5, every `vi.waitFor(…, { timeout: 3000 })`, `await engine.init()`, the listeners present (`vi.waitFor` on `#to-b`), `h0 = history.length`, then SC-006 steps 1-6 verbatim:
1. click `#to-b` → `engine.currentRoute?.name === 'b'`, `history.length === h0 + 1`, `location.hash === '#/b'`; click `#to-b` again → `history.length === h0 + 1`; click `#to-c` → `engine.currentTimelineUri === 'Other'`, `currentRoute?.name === 'c'`, `history.length === h0 + 2`, `location.hash === '#/c'`; click `#to-a` → `currentTimelineUri === 'Main'`, `currentRoute?.name === 'a'`, `history.length === h0 + 3`, `location.hash === '#/a'`.
2. `h1 = history.length`.
3. `await engine.seek(2.5)` → `currentRoute?.name === 'b'`, `history.length === h1`, `location.hash === '#/b'`.
4. `await engine.seek(1.8)` → `currentRoute?.name === 'a'`, `history.length === h1`, `location.hash === '#/a'`.
5. `await engine.start()`, `await vi.waitFor(() => expect(engine.currentRoute?.name).toBe('b'), { timeout: 3000 })`, then `history.length === h1`, `location.hash === '#/b'`; `engine.pause()`.
6. `history.back()`, `vi.waitFor` → `currentTimelineUri === 'Other'`, `currentRoute?.name === 'c'`, `location.hash === '#/c'`.
`await engine.destroy()` in a `finally`. No other engine in the file.

**Verify**: `pnpm -C packages/language exec vitest run src/compiler/__tests__/routes-engine.spec.ts` (run it three times in a row; all green).

---

## Group 3 — `route-unknown` in programs

Sequential.

### T009 The `route-unknown` code and its overlay (FR-012 for `route-unknown`)

**Files**: `language/validators/codes.ts`; `language/__tests__/diagnostic-code-registry.spec.ts`; NEW `curriculum/diagnostics/route-unknown.md`.

**Test first**: add `'route-unknown'` to `NEW_CODES` (`diagnostic-code-registry.spec.ts:41`) under a `// spec 061 phase 2` comment after `'route-home-not-at-start'` (`:114`); "the registry is exactly the baseline plus the new codes" fails.

**Implement**: in `codes.ts` after the phase 1 block (`:169-175`): `// Validator codes added in spec 061 phase 2` and `'route-unknown': 'validator',`. Overlay `route-unknown.md` in the format of `curriculum/diagnostics/route-home-not-at-start.md` (frontmatter `code: route-unknown`; `**Cause:** … **Fix:** …`, ≤ 120 words): cause: a `navigate to route` name or `navigateToRoute` argument (a literal, a constant, or one in a library action an importing program reaches) that no `route "<name>" at <time>` of the program declares; fix: use a declared route name (the message suggests close ones) or declare the route in a timeline body.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/diagnostic-code-registry.spec.ts`.

### T010 The route-name check in programs (FR-010, FR-011, FR-028 a; SC-003 program bullets) + the `navigateToRoute` card probe declares its route

**Files**: NEW `language/validators/route-references.ts`; `language/validators/route-validator.ts`; `language/eligian-validator.ts`; `language/__tests__/navigate-to-route.spec.ts`; `curriculum/operations/navigateToRoute.md` (probe and the line above it only).

**Test first** — in `navigate-to-route.spec.ts`, `describe('route-unknown')` (programs with routes `intro` and `chapter-2`, unique URIs, `ctx.parseAndValidate` or `parse` + `DocumentBuilder.build(..., { validation: true })`), counting by code:
- `navigate to route "chapter-2"` and `navigateToRoute("intro")` → no `route-unknown`;
- `navigate to route "chapter2"` → exactly one `route-unknown`, severity error, its range equal to `GrammarUtils.findNodeForProperty(statement.$cstNode, 'routeName')!.range`, message `toMatch(/Did you mean: 'chapter-2'/)`;
- `it.each` over the five places of FR-011 (a named action called from an event, a timeline event, an `on enter` block, an `init [ … ] [ … ]` block, an event action `on event "x" action go() [ … ]`) with `navigateToRoute("chapter2")` → one `route-unknown` each, its range the argument's `$cstNode.range`;
- a program without routes and `navigate to route "a"` → one `route-unknown`, message `toContain('route "<name>" at <time>')`;
- `action go(name) [ navigateToRoute(name) ]` → no `route-unknown`;
- `const r = "nope"` and `navigateToRoute(@r)` → one `route-unknown` on the `@r` argument, message `toContain("'nope'")` and `toContain('(the value of @r)')`; `const r = "intro"` → none.

**Implement** (plan module 5, program half):
- `route-references.ts` (pure, no state): `interface RouteReference { node: InteractionStatement | Expression; property?: 'routeName'; name: string | undefined; constant?: string }`; `routeReferenceOf(node: InteractionStatement | OperationCall): RouteReference | undefined` (the route form's `routeName`; argument 0 of an `OperationCall` whose `getOperationCallName(call)` (`language/utils/operation-call-utils.ts:20`) is `navigateToRoute`); `constantString(expression: Expression | undefined): string | undefined` (`isStringLiteral` → `value`; `isVariableReference` → `variable.ref` if `isVariableDeclaration`, recurse on its `value`, with a visited set as `runtimeValueIn` does, `language/validators/navigate-validator.ts:176-188`); `routeReferencesIn(root: AstNode): RouteReference[]` (stream `AstUtils.streamAst(root)`); `unknownRouteMessage(name, routes, context?: { constant?: string; importers?: readonly string[] })` assembled exactly as plan module 5, parts 1-4 (`Unknown route '<name>'`; ` (the value of @<const>)`; ` (this library is imported by <files>, where no route has that name)`; `.` then ` Did you mean: 'a', 'b'?` from `findSimilar(name, routes)` (`language/compiler/utils/string-similarity.ts:28`), or, with no routes, ` The program declares no route. Declare one in a timeline body: route "<name>" at <time>`).
- `RouteValidator.checkRouteReference(node: InteractionStatement | OperationCall, accept)`: program documents only (`this.getProgram(node)`, `language/validators/base-validator.ts:26`); skip without a reference or with `name === undefined`; error `diagnosticCode('route-unknown')` on `{ node, property }` (or the argument node) when the name is not in `programRoutes(program).map(r => r.name)` (`language/compiler/transformers/route-times.ts:31`).
- `eligian-validator.ts` (`:292-297`): `routeChecks` gains `InteractionStatement: v.route.checkRouteReference` and `OperationCall: v.route.checkRouteReference`.
- `curriculum/operations/navigateToRoute.md`: the probe (`:10-28`) gains `route "start" at 0s` and `route "appendix" at 1s` in `main`'s body (keep `on click "#box" run goToAppendix()`, plan C-13); replace the line above it (`:8`, "This program declares no route named `appendix`, so `eligian check` reports `eligius-E330`") with a true sentence ("A click runs an action that navigates to the route `appendix`."). The card and the rest of the file are rewritten in T020.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route.spec.ts src/__tests__/route-validation.spec.ts`; `pnpm build` (the `navigateToRoute` probe compiles in `generate:knowledge`).

---

## Group 4 — `route-unknown` in libraries and its plumbing (FR-028 b; C-3, C-4)

Sequential. `compiler/pipeline/check.ts` is Effect code: `pnpm effect:check:language` 0 / 0.

### T011 Library route names checked from every importing program (FR-028 b, A-2, A-6; SC-003 library bullets)

**Files**: `language/validators/route-references.ts`; `language/validators/route-validator.ts`; `language/eligian-validator.ts`; `language/__tests__/navigate-to-route.spec.ts`.

**Test first** — `describe('route-unknown in libraries')` on `createTestContextWithMockFS()` + `setupDocuments(ctx, docs)`, a unique `file:///route-lib-<n>/` directory per test; library `lib.eligian`: `library lib` with `action go() [ on click "#a" navigate to route "x"  navigateToRoute("x") ]`, `action other() [ selectElement("#a") ]`, `action outer() [ go() ]`:
- the library alone → no `route-unknown`;
- with `main.eligian` importing `{ go }`, calling it from `on enter`, declaring `route "x" at 0s` → none in the library;
- `main.eligian` declaring only `route "y" at 0s` → exactly two `route-unknown` in the library (one per literal), each on its literal, each message `toMatch(/^Unknown route 'x' \(this library is imported by [^)]*main\.eligian, where no route has that name\)\. Did you mean: 'y'\?$/)`;
- plus a second program `second.eligian` that imports only `other` (declaring `route "z" at 0s`): the library's diagnostics are the same two, and their messages do not name `second.eligian`; the same with a second program that declares `x`;
- transitive: `main.eligian` importing only `outer` (and calling it) with route `y` → the two `route-unknown` in `go`;
- a program importing `go` without calling it, with route `y` → the two `route-unknown` (A-2: imported = reached).

**Implement** (plan module 5): in `route-references.ts`, `reachedActions(program: Program, scope: EligianScopeProvider): ReadonlySet<ActionDefinition>` (`scope.getCallableActions(program)`, `language/eligian-scope-provider.ts:175`, then the calls in each action body resolved with `scope.findCallableAction(getOperationCallName(call), call)`, `:244`, transitively, a visited set; as `resolveActionScopes`, `language/compiler/transformers/library-imports.ts:225-231`, `:268-275`); `importingPrograms(library: Library, documents: LangiumDocuments, scope): Program[]` (every document of `documents.all` whose root `isProgram` and whose `reachedActions` include an action of `library`'s document; sorted by URI). `RouteValidator.checkLibraryRoutes(library: Library, accept)`: for each importing program, the `routeReferencesIn` of every reached action of this document checked against that program's `programRoutes`; group per reference node; one `route-unknown` per node with `unknownRouteMessage(name, union of those programs' route names sorted, { constant, importers })`, `importers` per A-6 as amended in T001 (`UriUtils.relative(UriUtils.dirname(libraryUri), programUri)`). `scope` is `this.services.references.ScopeProvider as EligianScopeProvider` (the cast of `language/validators/renderer-validator.ts:100`); `documents` is `this.services.shared.workspace.LangiumDocuments`. Register `Library: v.route.checkLibraryRoutes` in `routeChecks`. Export `IMPORTER_DRIVEN_CODES: ReadonlySet<string>` = `{'route-unknown'}` from `route-references.ts` (T015 adds `route-navigation-reruns`). No caching, no module-level state.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route.spec.ts src/__tests__/import-validator-audit.spec.ts`.

### T012 A program edit revalidates the libraries it imports (FR-028 b; plan module 6, C-4)

**Files**: `language/eligian-document-builder.ts`; `language/__tests__/navigate-to-route.spec.ts`.

**Test first** — four `it`s in `describe('route-unknown in libraries')`, each changing the mock FS (`ctx.mockFs.writeFile` / delete), then **only** `await ctx.services.shared.workspace.DocumentBuilder.update(changed, deleted)`, then reading the library document's `diagnostics` (no manual `validateDocument`), each asserting its precondition before the update:
- `it('a program edit revalidates the library')`: `main.eligian` with route `y` (library has one or two `route-unknown`, precondition), rewritten with route `x`, `update([mainUri], [])` → 0 `route-unknown`; and the reverse.
- `it('a program that removes its import clears the library diagnostic')`: precondition ≥ 1 `route-unknown`; program rewritten without the import and the call; `update([mainUri], [])` → 0.
- `it('a program that adds the import gives the library its route-unknown')`: program with route `y` not importing the library (library at 0); rewritten with `import { go } from "./lib.eligian"` and `go()` in `on enter`; `update([mainUri], [])` → the `route-unknown` diagnostics appear.
- `it('deleting the importing program clears the library diagnostic')`: precondition ≥ 1; delete from the mock FS; `update([], [mainUri])` → 0.

**Implement** (plan module 6): in `EligianDocumentBuilder` (`:54`), generalise `importsChangedLibrary(document, changedUris)` (`:105-133`) into `importsAny(document, uris)`; `shouldRelink` (`:98-102`) also returns true for a **library** document when a changed URI is a Program document whose (old, still parsed) AST imports it directly or transitively, or when a changed URI no longer has a document (deleted). In `buildDocuments` (`:67-89`), after the `loadedLibraries` loop and when `options.validation` is on: collect the libraries the new ASTs of the Programs in `documents` import (transitively, `getLibraryImportsOf` + `resolveLibraryPath`, as `:113-129`) that are not in `documents` and are at `DocumentState.Validated`; reset them to `DocumentState.IndexedReferences` (`document.state = …`, `document.diagnostics = undefined` per Langium's `resetToState`) and `await super.buildDocuments(libraries, options, cancelToken)`. Only Programs seed it. Honour `cancelToken`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route.spec.ts src/__tests__/import-validator-audit.spec.ts src/compiler/__tests__/check-files.spec.ts`.

### T013 `checkFiles` reports a checked program's library diagnostics (FR-028 b; plan module 7, C-3)

**Files**: `language/compiler/pipeline/check.ts`; `language/compiler/__tests__/check-files.spec.ts`.

**Test first**: in `check-files.spec.ts`, `it('a program's library gets its importer-driven route-unknown (spec 061 phase 2)')`: a temp dir with `main.eligian` (route `y`, imports and calls `go`) and `lib.eligian` (`go` calls `navigateToRoute("nope")`); `await Effect.runPromise(checkFiles([main]))` returns two results; the one whose `file` ends with `lib.eligian` has exactly one diagnostic, code `route-unknown`, severity `error`, `line` = the literal's line; the `main.eligian` result has no error. A second `it`: a program whose library has no such diagnostic returns one result only (unchanged shape).

**Implement**: `validateFiles` (`check.ts:263-286`): after the loop over `files`, for each document of `loaded.documents` whose root `isLibrary` and whose path is not in `files`, `await loaded.services.validation.DocumentValidator.validateDocument(document)`, keep the diagnostics whose code (`codeOf(diagnostic)`) is in `IMPORTER_DRIVEN_CODES` (T011), and when any remain record them (the same `CheckDiagnostic` mapping as `:276-289`) under `document.uri.fsPath` in a second map returned beside `validated`. `checkFiles` (`:91-123`) returns `[...files, ...libraryFiles].map(…)`; the compile loop iterates `files` only. A library passed in `files` keeps today's path.

**Verify**: `pnpm -C packages/language exec vitest run src/compiler/__tests__/check-files.spec.ts src/__tests__/listener-action-names.spec.ts`; `pnpm effect:check:language` 0 / 0.

---

## Group 5 — `route-navigation-reruns`: the automatic-list walk (FR-016 validator half, FR-029, A-3; SC-013)

Sequential.

### T014 The `route-navigation-reruns` code and its overlay (FR-012 for `route-navigation-reruns`)

**Files**: `language/validators/codes.ts`; `language/__tests__/diagnostic-code-registry.spec.ts`; NEW `curriculum/diagnostics/route-navigation-reruns.md`.

**Test first**: `'route-navigation-reruns'` in `NEW_CODES` after `'route-unknown'`.

**Implement**: `'route-navigation-reruns': 'validator',` in the phase 2 block of `codes.ts`. Overlay (≤ 120 words, `code: route-navigation-reruns`): cause: a `navigateToRoute` in a list the engine runs on its own (a timeline event, `on enter` / `on leave`, `init`, an event action on `timeline-time`, `timeline-route-change`, `timeline-current-timeline-change` or `timeline-firstframe`, or an action / event action those reach) runs again on every seek and deep link and overrides where the user navigated; fix: navigate from a click, `on click "<sel>" navigate to route "<name>"`, or from an event action on `timeline-complete`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/diagnostic-code-registry.spec.ts`.

### T015 `automaticNavigations` and the warning, with parity against `eligius/lint` W331

> Correction during the build: T013's `writeMain` fixture (`language/compiler/__tests__/check-files.spec.ts`) called the library action from a timeline event, which FR-029 flags. The fixture now runs it from a click; no assertion changed.

**Files**: NEW `language/utils/automatic-lists.ts`; `language/validators/route-references.ts`; `language/validators/route-validator.ts`; `language/eligian-validator.ts`; NEW `language/__tests__/route-navigation-reruns.spec.ts`.

**Test first** — `route-navigation-reruns.spec.ts`. Fixtures as `const POSITIVE: Array<[name, source]>` / `NEGATIVE` (each a complete program with `styles "./s.css"`, routes `a` at 0s and `b` at 2s, and the CSS written next to it in the temp dir), the call `navigateToRoute("a")` on a line the test locates by text:
- POSITIVE (one warning each, on the call): a timeline event's start block; an event's end block; `on enter`; `on leave`; `init` start block; `init` end block; event actions on `timeline-time`, `timeline-route-change`, `timeline-current-timeline-change`, `timeline-firstframe`; a named action called from a timeline event (the line inside the action); an action called from an action called from `on enter`; an event action on `my-event` with a timeline event running `broadcastEvent([], "my-event")`; a second event action reached by a broadcast in the first; the end block of an endable action called from an event's end block; `on event "e" topic "t" action …` reached by `broadcastEvent([], "e", "t")`.
- NEGATIVE (zero warnings): `on click "#x" navigate to route "a"` in `on enter`; `on click "#x" run go()` with `go` calling `navigateToRoute("a")`; an event action on `timeline-complete`; a named action nothing calls; an event action on an event nothing broadcasts; the `topic "t"` event action when the broadcast has no topic.
- `describe('route-navigation-reruns')`: `it.each(POSITIVE)` → exactly one diagnostic with code `route-navigation-reruns`, `severity === DiagnosticSeverity.Warning`, `range.start.line + 1` = the call's line, no error-severity diagnostic; `it.each(NEGATIVE)` → none; `it('two paths, one warning')` (an action called from a timeline event and from `on enter`) → one; `it('library call reported in the library')` (mock FS: `lib.eligian` action calling `navigateToRoute("a")`, the program's timeline event calls it) → one warning in the library document whose message names `main.eligian`.
- `describe('parity with eligius/lint W331')`: `it.each([...POSITIVE, ...NEGATIVE])`: write the fixture (and a library where the case needs one) to a temp dir; `checkFiles([file])` (real FS, libraries included through T013) → the `(file, line)` set of `route-navigation-reruns`, with a precondition of no error-severity diagnostic; `compileWithMap(source, { sourceUri: file })` → `lintConfiguration(config, {})` from `'eligius/lint'` → every `W331` finding mapped with `locateConfigPath(map, config, finding.path)` (`language/compiler/eligian-map.ts:343`) → `(file, line)` set; the two sets are equal. Await every `checkFiles` before the next (one shared workspace).
- `it('the navigateToRoute card probe has no route warning (A-7)')`: read `curriculum/operations/navigateToRoute.md`, extract the only ```` ```eligian probe ```` fence (regexes `PROBE_OPEN` / `FENCE_CLOSE` of `packages/cli/scripts/generate-knowledge.ts:246-247`; assert exactly one), precondition it contains `navigateToRoute(` and `route "appendix"`; validated with `createTestContext()` → no `route-navigation-reruns`, no `route-unknown`.

**Implement** (plan module 4, A-3): `automatic-lists.ts` exports `type ActionLookup = (name: string, context: AstNode) => ActionDefinition | undefined`, `RERUN_EVENTS: ReadonlyMap<string, string>` (the four `EVENT_REASONS` events of `node_modules/eligius/dist/lint.mjs:2213-2218`, each with a short reason, e.g. "an event action on timeline-time"), `automaticNavigations(program: Program, lookup: ActionLookup): ReadonlyMap<OperationCall, string>`: roots per the plan module 4 table (timed events with their start / end blocks and the bare call of an endable action reaching both; `InlineEndableAction`; `SequenceBlock` prelude / postlude / items; `StaggerBlock`; `TimelineLifecycle` enter = start, leave = end; `InitBlock` start and end; `EventActionDefinition` whose `eventName` is in `RERUN_EVENTS`); a queue of `(block, context)` with a visited set per `(owner, context)`; stream each block with `AstUtils.streamAst`, **pruning `InteractionStatement` subtrees**; on `navigateToRoute` record (first reason wins); on a call `lookup` resolves: enqueue `RegularActionDefinition.operations` (any context) or the `EndableActionDefinition`'s `startOperations` / `endOperations` by context; a literal (or `constantString`) `requestAction` name followed in the same list by `startAction` / `endAction`: likewise; `broadcastEvent` with a literal `eventName` and a literal `eventTopic` or none (positions from `getOperationSignature('broadcastEvent', call)?.parameters`, `language/compiler/operations/index.ts:80`): enqueue the event actions (`getEventActions(program)`, `language/utils/program-helpers.ts:154`) with equal name and topic. `timeline-complete` / `timeline-restart` are never roots. `lookup` = `scope.findCallableAction` (`eligian-scope-provider.ts:244`).
- `RouteValidator.checkAutomaticNavigations(program, accept)`: warning `diagnosticCode('route-navigation-reruns')` on each call in the program's own document, message "navigateToRoute in <reason> runs again on every seek and deep link and overrides where the user navigated. Navigate from a click (on click \"<sel>\" navigate to route \"<name>\") or from an event action on timeline-complete." `checkLibraryRoutes` (T011) also reports, per importing program, `automaticNavigations` restricted to this library document, one warning per call, naming the importing programs. Register `Program: [v.route.checkProgramRoutes, v.route.checkAutomaticNavigations]`. Add `'route-navigation-reruns'` to `IMPORTER_DRIVEN_CODES`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/route-navigation-reruns.spec.ts src/__tests__/navigate-to-route.spec.ts src/compiler/__tests__/check-files.spec.ts`. A parity mismatch is fixed in `automatic-lists.ts`, never by dropping a fixture.

---

## Group 6 — NavigationController: the warning and the menu card (FR-020-FR-023, FR-030; SC-011 controller half, SC-014)

Sequential.

### T016 `navigation-controller-without-routes` (FR-012, FR-030; SC-014 without the probe case)

**Files**: `language/validators/codes.ts`; `language/__tests__/diagnostic-code-registry.spec.ts`; NEW `curriculum/diagnostics/navigation-controller-without-routes.md`; `language/validators/route-validator.ts`; `language/eligian-validator.ts`; NEW `language/__tests__/navigation-controller-routes.spec.ts`.

**Test first**: `'navigation-controller-without-routes'` in `NEW_CODES`. `navigation-controller-routes.spec.ts`, counting `navigation-controller-without-routes` only (plan C-7: `addController(@c)` also has `invalid_controller_name_type`): `addController("NavigationController")` in `on enter` of a program without routes → exactly one, severity warning, range = argument 0's `$cstNode.range`, message `toContain('route "<name>" at <time>')`; `const c = "NavigationController"` + `addController(@c)` → one; the same program with `route "intro" at 0s` → none; `addController("LabelController")` without routes → none; a `library` with an action calling `addController("NavigationController")` → none.

**Implement**: the code in `codes.ts`'s phase 2 block; the overlay (≤ 120 words): cause: `addController("NavigationController")` in a program that declares no route, so the menu renders empty; fix: declare routes in timeline bodies (`route "<name>" at <time>`, with `label "…"`, `label key "…"` or `unlisted`). `RouteValidator.checkNavigationController(call: OperationCall, accept)`: program only; `getOperationCallName(call) === 'addController'`, `constantString(call.args[0]) === 'NavigationController'`, `programRoutes(program).length === 0` → warning on `call.args[0]`, message "NavigationController renders a menu of the program's routes, and this program declares none, so the menu is empty. Declare routes in a timeline body: route \"<name>\" at <time>." Register `OperationCall: [v.route.checkRouteReference, v.route.checkNavigationController]`.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigation-controller-routes.spec.ts src/__tests__/diagnostic-code-registry.spec.ts`.

### T017 `configFragment` shows `routes` (FR-022)

**Files**: `cli/mcp/config-fragment.ts`; `cli/__tests__/config-fragment.spec.ts`.

**Test first**: `it('routes appear only when the config has some (spec 061 phase 2)')`: `'routes' in (configFragment(compiled.config) as object)` is `false` for the existing fixture (no routes); for a config literal `{ ...compiled.config, routes: [{ name: 'intro', timelineUri: 'Main', position: 0 }] }` the fragment's `routes` `toEqual` that array.

**Implement**: in `configFragment` (`config-fragment.ts:80-96`) after `initActions`: `...(config.routes && config.routes.length > 0 ? { routes: config.routes } : {})`.

**Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/config-fragment.spec.ts`.

### T018 NavigationController `recommended`: card, probe, locales asset, `map-controllers` (FR-020, FR-021, FR-023; SC-011 controller half, SC-014 probe case)

**Files**: `curriculum/controllers/NavigationController.md`; NEW `curriculum/probe-assets/probe-locales.json`; `curriculum/map-controllers.md`; `cli/__tests__/mcp-knowledge.spec.ts`; `language/__tests__/navigation-controller-routes.spec.ts`; `cli/mcp/knowledge/render.ts` (only if the cap is exceeded).

**Test first**:
- `mcp-knowledge.spec.ts` "10 controller overlays" (`:1300-1312`): `NavigationController: 'recommended'`; new `it('the NavigationController section shows its routes (spec 061 phase 2)')`: the generated `controllers.md` section of `NavigationController` contains `STATUS: recommended` and, in its compiled block, `"routes"`, `"label"`, `"translationKey"` and `"menu": false`. The existing `entry('controllers')?.words ≤ 6000` (`:1345`) must still pass.
- `navigation-controller-routes.spec.ts`: `it('the NavigationController probe has no warning')`: the ```` ```eligian probe ```` fence of `NavigationController.md` validated (in a mock-FS context where `probe-locales.json` is written next to it, or with `checkFiles` on a temp copy with the probe assets) → no `navigation-controller-without-routes` and no error.

**Implement** (plan module 12): `NavigationController.md` frontmatter `status: recommended`, `card` (≤ 120 words): renders a `ul > li > a` menu of the program's routes in the selected element, in route order, text = `label "…"`, the translated `label key "…"`, or the name; `unlisted` routes left out; a click navigates with a history entry, like `navigate to route`; needs routes in the program. Body: the probe of plan module 12 verbatim (routes `intro` 0s, `chapter-2` 2s `label "Chapter 2"`, `chapter-3` 4s `label key "menu.chapter3"`, `credits` 6s `unlisted`; `addController("NavigationController")` in `on enter`, removed in `on leave`; a `languages` block and `locales "./probe-locales.json"`); adjust only the event lines if a route diagnostic appears (e.g. `0s..8s`). "Instead": per-chapter buttons with `on click "<sel>" navigate to route "<name>"`; "Pitfalls": no routes → empty menu (`navigation-controller-without-routes`), a `label key` route needs the `locales` import. `probe-locales.json`: `{ "en-US": { "menu": { "chapter3": "Chapter 3" } } }` (the tour's nested format, `examples/eligian-tour/locales.json`). `map-controllers.md` "Status" (`:89-98`): drop the do-not-use bullet (`:90-92`) and list `NavigationController` among the controllers without a status line, "needs routes in the program". If the measured `controllers` chunk exceeds 6000 words, add `'NavigationController'` to `FIRST_PARAGRAPH_ONLY` (`cli/mcp/knowledge/render.ts:106-109`).

**Verify**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-operations.spec.ts src/__tests__/mcp-render.spec.ts && pnpm -C packages/language exec vitest run src/__tests__/navigation-controller-routes.spec.ts`. (`mcp-operations.spec.ts:99` reads the `docs-mini` fixture's own overlays and stays `do-not-use`; leave it.)

---

## Group 7 — `E330` and `W331` handed to the validators (FR-015-FR-017, FR-024 lint half, A-1; SC-005, SC-010 overlay half, SC-011 lint half)

Sequential.

### T019 `LINT_RULES_CHECKED_BY_ELIGIAN` gains `E330`, `W331` (FR-015-FR-017; SC-005 language half)

**Files**: `language/compiler/eligius-lint.ts`; `language/compiler/__tests__/eligius-lint.spec.ts`.

**Test first**: update the two assertions (`eligius-lint.spec.ts:102`, `:194`) to `['W111', 'E320', 'E330', 'W331']`; add `it('the route-navigation program lints clean')`: the T006 fixture `main.eligian` through `compileWithMap` → `lintCompiledConfig(config, map)` `toEqual([])`; `it('E330 and W331 are left to the validator')`: configs built with `parseHelper` + `transformAST` (no validation) for `const r = "nope"` + `navigateToRoute(@r)` in a click-run action, and for a timeline event calling `navigateToRoute("a")` (with route `a`): `lintConfiguration(config, {})` from `'eligius/lint'` reports `E330` resp. `W331` (precondition), `lintCompiledConfig(config, map)` has neither.

**Implement**: `LINT_RULES_CHECKED_BY_ELIGIAN = ['W111', 'E320', 'E330', 'W331']` (`eligius-lint.ts:28`); its doc comment (`:22-27`) and the module comment (`:8-14`) name `E330` (`route-unknown`) and `W331` (`route-navigation-reruns`). `lintCompiledConfig` is unchanged (it filters by that list, `:63`).

**Verify**: `pnpm -C packages/language exec vitest run src/compiler/__tests__/eligius-lint.spec.ts`.

### T020 The curated lint list, the overlays and the `navigateToRoute` card (FR-015, FR-016, FR-019 overlay half, FR-024, A-1; SC-010 overlay half, SC-011 lint half)

**Files**: `cli/mcp/knowledge/lint-rules.ts`; DELETE `curriculum/diagnostics/eligius-E330.md`, `curriculum/diagnostics/eligius-W331.md`; `curriculum/operations/navigateToRoute.md` (card, "Instead", "Pitfalls"); `cli/__tests__/mcp-render.spec.ts`; `cli/__tests__/mcp-knowledge.spec.ts`.

**Test first**:
- `mcp-render.spec.ts:189-209`: `test('is the 14 curated rules')`, `ELIGIUS_LINT_RULES` `toEqual(['E001','E101','E111','E120','E130','E131','E140','E141','E160','E310','W110','W150','W151','W160'])`.
- `mcp-knowledge.spec.ts:329-336`: `LINT_RULES_CHECKED_BY_ELIGIAN` `toEqual(['W111', 'E320', 'E330', 'W331'])`; `eligius-E330.md` and `eligius-W331.md` do not exist under `OVERLAYS_DIR` (as `eligius-E320.md`).
- `it('no curriculum file names eligius-E330 or eligius-W331')`: every `.md` under `curriculum/` (recursive `fs.readdirSync`) `not.toMatch(/eligius-(E330|W331)/)`.
- `it('the navigateToRoute overlay states both histories')`: `navigateToRoute.md` (frontmatter and body) `toContain('navigate "')`, `toContain('navigate to route')`, `toContain('Back')`, `toContain('replace')`, `toMatch(/play state|starts/)`.

**Implement**: remove `'E330'` and `'W331'` from `ELIGIUS_LINT_RULES` (`lint-rules.ts:7-24`); its doc comment names `W111, E320, E330, W331`. Delete the two overlays. `navigateToRoute.md` card (≤ 120 words): navigates to a declared route of the program (any timeline), keeps the play state and, from user input, pushes a history entry so Back returns; `navigate to route "<name>"` is the interaction form; an unknown name is `route-unknown`; in a list the engine runs on its own it is `route-navigation-reruns`. "Instead": `navigate "<timeline>"` switches timelines and starts the target, replacing the history entry (no Back entry); `navigate to route "<name>"` pushes one. "Pitfalls" (`:36-40`): `route-navigation-reruns` instead of `eligius-W331`; it erases `routeName`. The probe keeps T010's form.

**Verify**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-render.spec.ts src/__tests__/mcp-knowledge.spec.ts`; `grep -rnE "eligius-(E330|W331)|no Eligian verb|no verb that navigates|comes later|Not usable from Eligian" packages/cli/src/mcp/knowledge/curriculum` exits 1.

### T021 The language server lint no longer carries W331 / E330 (SC-005 extension half)

**Files**: `packages/extension/src/language/__tests__/eligius-lint.spec.ts`.

**Test first / verify**: `test('W331 and E330 do not come from the lint (spec 061 phase 2)')`, in the file's temp-dir setup (`:14-30`): two programs, each with its CSS written so no error appears: (1) a timeline event calling `navigateToRoute("intro")` with `route "intro" at 0s`; (2) a program importing a library action that calls `navigateToRoute("nope")` (the program itself clean). Build with validation; preconditions per program: `document.diagnostics` has no `severity === 1`; `lintConfiguration` from `'eligius/lint'` on `tryCompileProgramWithMap(root, document.uri.fsPath)`'s config (`@eligian/language`) reports `W331` resp. `E330`. Assertion: `lintDocument(services, document)` (`packages/extension/src/language/eligius-lint.ts:28`) has no finding with code `eligius-W331` / `eligius-E330` in any file. Called on the importing program, never the library (it returns no findings for a non-Program, `:35-41`).

**Verify**: `pnpm -C packages/language build && pnpm -C packages/extension exec vitest run src/language/__tests__/eligius-lint.spec.ts`.

### T022 `eligian check` on route navigations (SC-005 CLI half)

**Files**: `cli/__tests__/check-routes.spec.ts`; NEW fixtures `cli/__tests__/__fixtures__/route-checks/` (`checks.css`, `reruns.eligian`, `typo.eligian`, `library/main.eligian`, `library/lib.eligian`, `library/checks.css`).

**Test first / verify**: `describe('eligian check: navigating to routes (phase 2)')`, each case `spawnSync(process.execPath, [CLI, 'check', file, '--format', 'json'], { cwd: dir, encoding: 'utf8' })` with `CLI = path.resolve(__dirname, '..', '..', 'bin', 'cli.js')` (the `check-renderers.spec.ts:11`, `:24-27` pattern; lint is the default), parsing `files[].diagnostics[]`:
- `it('a navigation in a timeline event warns route-navigation-reruns and exits 0')`: `reruns.eligian` (route `intro` at 0s, a timeline event calling `navigateToRoute("intro")`) → `status === 0`; exactly one diagnostic with code `route-navigation-reruns`, `line` = the call's line; no code starting `eligius-W331`.
- `it('a typo is one route-unknown, no eligius-E330')`: `typo.eligian` (routes `intro`, `chapter-2`; `on click "#a" navigate to route "chapter2"`) → exactly one diagnostic, code `route-unknown`; none starting `eligius-E330`.
- `it('a library typo is reported at the library and exits 1')`: `library/main.eligian` (clean, imports and calls a `lib.eligian` action that calls `navigateToRoute("nope")`) → `status === 1`; a `files` entry whose `file` ends with `lib.eligian`; exactly one `route-unknown` across all entries, in that entry; no code starting `eligius-E330` in any entry; precondition: the `main.eligian` entry has no error-severity diagnostic (so the lint ran).

**Verify**: `pnpm build && pnpm -C packages/cli exec vitest run src/__tests__/check-routes.spec.ts`.

---

## Group 8 — Completion and hover (FR-013, FR-014, Q5, C-10; SC-007, SC-008)

Sequential.

### T023 Route-name completion and the `to route "…"` item (FR-013; SC-007)

**Files**: NEW `language/completion/route-name-completion.ts`; `language/lsp/timeline-symbols.ts`; `language/eligian-completion-provider.ts`; NEW `language/__tests__/navigate-to-route-completion.spec.ts`.

**Test first** — `navigate-to-route-completion.spec.ts` (the provider's `getCompletion` through `expectCompletion` from `langium/test`, as `language/__tests__/route-completion.spec.ts:1-40`, or `routeNameCompletions` directly), a program with `route "intro" at 0s` on `Main` and `route "chapter-2" at 5s` on a second raf timeline `Chapter`:
- inside `navigate to route "<|>"`: labels exactly `['intro', 'chapter-2']`; each `detail` contains its timeline name and `formatSeconds(position)` (`language/compiler/transformers/time-schedule.ts:41`: `0s`, `5s`);
- after `navigate to route <|>` (no quote): the same labels, `textEdit.newText` quoted (`"intro"`);
- inside `navigateToRoute("<|>")` and `navigateToRoute(<|>)`: the same, quoted in the latter;
- none of the names in a `library` or in a program without routes;
- after `navigate <|>`: the timeline names and one item whose `textEdit.newText` starts with `to route`, in the program with routes and in one without routes; in the latter, `navigate to route "x"` validates to one `route-unknown` whose message contains `route "<name>" at <time>`;
- after `navigate to <|>`: the keyword `route` is offered;
- `it('isolation between two programs')`: two program documents in one `createTestContext()` workspace (route `x` only, route `y` only): inside `navigate to route "<|>"` of the first, `x` and not `y`; `navigate to route "y"` in the first → one `route-unknown`.

**Implement** (plan module 8): `routeNameCompletions(document: LangiumDocument, offset: number): CompletionItem[] | undefined`: program documents only; the verb case when the line before the cursor (from the last `\n`, as `timeline-symbols.ts:134`) matches `/\bnavigate\s+to\s+route\s+(?:"([^"]*))?$/` (range as `navigateTargetCompletions`, `:137-145`); the call case via `findActiveCall(document, offset)` (`language/lsp/eligian-signature-help-provider.ts:26`) with `getOperationCallName(call) === 'navigateToRoute'` and `activeParameter === 0`, quoted vs unquoted by `endsInOpenString(text.slice(argumentStart, offset))` (`language/utils/string-utils.ts:100`), as `argumentValueCompletions` (`language/completion/argument-value-completion.ts:41-58`); undefined when no route. Items in `programRoutes` order: `kind: Reference`, `detail: "<timeline> · <formatSeconds(position)>"` with `resolveRouteTime(route, resolveTimelineTimes(timeline))` once per timeline (`route-times.ts:60`, `language/compiler/transformers/time-resolver.ts:127`; "position unknown" when undefined), `sortText` by index, quoted `textEdit`. `navigateTargetCompletions` (`timeline-symbols.ts:127-156`) appends `{ label: 'to route "…"', kind: Keyword, insertTextFormat: Snippet, textEdit: { range, newText: 'to route "$1"' }, command: { title: 'Suggest', command: 'editor.action.triggerSuggest' }, sortText after the timelines }` in every program; it must not match after `navigate to ` (the regex `/\bnavigate\s+(?:"([^"]*))?$/` already does not). `getCompletion` (`eligian-completion-provider.ts:139-151`): call `routeNameCompletions` first, returning `{ items, isIncomplete: false }` when defined.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/navigate-to-route-completion.spec.ts src/__tests__/route-completion.spec.ts src/__tests__/keyword-identifiers.spec.ts`.

### T024 Hover on route references (FR-014; SC-008)

**Files**: `language/eligian-hover-provider.ts`; `language/__tests__/hover-provider.spec.ts`.

**Test first**: `describe('route reference hover (spec 061 phase 2)')`: with `route "chapter-2" at 5s` on raf `Chapter`, hovering `"chapter-2"` in `navigate to route "chapter-2"` and in `navigateToRoute("chapter-2")`: `hoverContentsText(...)` contains `#/chapter-2`, `5s` and `Chapter`; hovering `navigateToRoute` itself still shows the operation hover (its existing heading); hovering an unknown name (`"nope"`) shows no `#/`.

**Implement** (plan module 9): in `getHoverContent` (`eligian-hover-provider.ts:112`), after the route-declaration branch (`:170-178`) and before the operation-call branch (`:214`): the node under the cursor is the `routeName` CST node of an `InteractionStatement` (`GrammarUtils.findNodeForProperty(statement.$cstNode, 'routeName') === cstNode`) or a `StringLiteral` with `$container` an `OperationCall` named `navigateToRoute`, `$containerProperty === 'args'`, `$containerIndex === 0`; with `program = AstUtils.getContainerOfType(node, isProgram)` and `route = programRoutes(program).find(r => r.name === name)`, return `buildRouteHover(route, program)` (`language/hover/route-hover.ts:19`). Unknown name or library: fall through.

**Verify**: `pnpm -C packages/language exec vitest run src/__tests__/hover-provider.spec.ts`.

---

## Group 9 — Interaction knowledge and the origin rule (FR-019 map half, FR-024, A-4; SC-011 maps)

### T025 `map-events-and-interactions`, `map-program-and-config`, `origin-rules`

**Files**: `curriculum/map-events-and-interactions.md`; `curriculum/map-program-and-config.md`; `cli/mcp/origin-rules.ts`; `cli/__tests__/mcp-knowledge.spec.ts`.

**Test first**: `it('the interaction maps know navigate to route (spec 061 phase 2)')` in `mcp-knowledge.spec.ts`: `map-events-and-interactions.md` has ≥ 2 occurrences of `navigate to route` and contains `__route__`; `map-program-and-config.md` contains `__route__`; `ORIGIN_RULES.interaction.rule` contains `navigateToRoute`. The existing word caps ("curriculum bodies are 300–1500 words", `:729-736`) and probe compilation must pass.

**Implement**: `map-events-and-interactions.md`: the verb table (`:22-27`) gains `| \`navigate to route "<name>"\` | go to a declared route (any timeline), keeps the play state, pushes a history entry |`, and the `navigate "<timeline>"` row says "switch to that timeline and start it; replaces the history entry"; the sentence at `:30-32` also names `__route__...`, which runs `navigateToRoute` and broadcasts nothing; the rule at `:74` is restricted to `navigate "<timeline>"` and adds that route names must be declared routes of the program (`route-unknown` otherwise). `map-program-and-config.md:41`: `navigate to route` → `__route__<name>` (one per route name, running `navigateToRoute`). `origin-rules.ts:60`, the `interaction` rule: "… a generated action that broadcasts the engine request (navigate, play, pause, seek, …) or, for `navigate to route`, runs `navigateToRoute`; `run` names your own action."

**Verify**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-compile.spec.ts`.

---

## Group 10 — Integration gates (SC-012, SC-005, SC-011, roadmap exit)

Sequential. A red here is fixed in the file of the task that caused it, then the gate is re-run.

### T026 Generation idempotence, ambiguity, the full build

**Files**: none.

**Verify**, each exit 0 (Bash):
1. `pnpm langium:generate > <scratch>/gen.log 2>&1; test $? -eq 0 && ! grep -i ambigu <scratch>/gen.log` (secondary check, A-5).
2. `sha1sum packages/language/src/generated/* > <scratch>/gen.sha1 && pnpm langium:generate && sha1sum -c --quiet <scratch>/gen.sha1`.
3. `pnpm build`; `pnpm typecheck`; `pnpm typecheck:tests`.
4. `pnpm check` → 0 errors / 0 warnings; then `pnpm run ci`.
5. `pnpm effect:check` → 0 errors / 0 warnings.
6. `pnpm -C packages/cli generate:knowledge` (every probe compiles, the `navigateToRoute` and `NavigationController` ones included).

### T027 Tests, coverage and the examples gates

**Files**: none (add tests in the owning task's spec file if coverage drops).

**Verify**, each exit 0:
1. `pnpm test`.
2. `pnpm -C packages/language test:coverage:ci`: lines 79.8 / functions 80 / branches 69.9 / statements 79 (`packages/language/vitest.config.ts:72-77`, never lowered). If short, add cases for the uncovered branches of `automatic-lists.ts`, `route-references.ts`, `route-name-completion.ts`, `eligian-document-builder.ts`, `compiler/pipeline/check.ts`.
3. `pnpm -C packages/cli test:coverage:ci`: lines 77.1 / functions 77.6 / branches 64.5 / statements 76.6 (`packages/cli/vitest.config.ts:72-77`, never lowered). Then `pnpm test:coverage:ci` from the root.
4. `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm run smoke:examples:determinism` (~5 min).

### T028 The spec's greps and invariants, verbatim

**Files**: none.

**Verify**:
1. SC-011: `grep -rnE "no Eligian verb|no verb that navigates|comes later|Not usable from Eligian" packages/cli/src/mcp/knowledge/curriculum` exits 1; `grep -rnE "eligius-(E330|W331)" packages/cli/src/mcp/knowledge/curriculum` exits 1; `grep -c "navigate to route" packages/cli/src/mcp/knowledge/curriculum/map-events-and-interactions.md` ≥ 2; `grep -l "__route__" packages/cli/src/mcp/knowledge/curriculum/map-events-and-interactions.md packages/cli/src/mcp/knowledge/curriculum/map-program-and-config.md` lists both; `grep -n navigateToRoute packages/cli/src/mcp/origin-rules.ts` finds the `interaction` rule; `ls packages/cli/src/mcp/knowledge/curriculum/diagnostics/eligius-E330.md packages/cli/src/mcp/knowledge/curriculum/diagnostics/eligius-W331.md` fails; `cat packages/cli/src/__tests__/__fixtures__/mcp/missing-overlays.json` is `[]`.
2. FR-003: `git diff --stat -- packages/language/src/type-system-typir/types/typir-types.ts packages/language/src/validators/validation-constants.ts` is empty.
3. FR-009 / C-8: `grep -rn getNavigateStatements packages/*/src` exits 1.
4. stdout purity: `grep -nE "console\.(log|info)|process\.stdout" packages/language/src/utils/automatic-lists.ts packages/language/src/validators/route-references.ts packages/language/src/completion/route-name-completion.ts` exits 1.

### T029 Documentation scope check (no README / CHANGELOG / LANGUAGE_SPEC / AGENTS.md / brief-tree entries in phase 2)

**Files**: none.

The roadmap puts LANGUAGE_SPEC (the verb table), README, CHANGELOG, extension snippets, the `eligian_docs` "routes and deep links" chunk and the brief tree (`TREE_VERSION`, AGENTS.md checklist item 6) in phase 4 (roadmap §4 phase 4; spec "Non-goals"; plan "Build integration"; constitution XII). The roadmap lists no AGENTS.md update for phase 2.

**Verify**: `git status --short -- README.md CHANGELOG.md LANGUAGE_SPEC.md AGENTS.md packages/*/AGENTS.md packages/cli/src/mcp/brief/tree.ts packages/extension/snippets` shows no change. If one is changed, revert that file's phase-2 edits.

---

## Defects found
